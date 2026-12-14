using Dapper;
using Npgsql;
using Roastery.Api.Common;
using Roastery.Api.Infrastructure.Database;

namespace Roastery.Api.Modules.RecycleBin;

public sealed class RecycleBinService(IDbConnectionFactory db)
{
    public async Task<PagedResult<RecycleBinItemDto>> ListAsync(
        string type,
        string? q,
        int? page,
        int? pageSize,
        CancellationToken ct = default)
    {
        if (!RecycleBinTypes.All.Contains(type))
        {
            throw new ArgumentException("Invalid recycle bin type.", nameof(type));
        }

        var (p, size, offset) = Paging.Normalize(page, pageSize);
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var args = new { Q = q, Pattern = $"%{q?.Trim()}%", Limit = size, Offset = offset };

        return type switch
        {
            RecycleBinTypes.Product => await QueryAsync(
                connection,
                """
                SELECT COUNT(*)::int FROM products
                WHERE is_active = FALSE
                  AND (@Q IS NULL OR @Q = '' OR name ILIKE @Pattern OR sku ILIKE @Pattern)
                """,
                """
                SELECT id, 'product' AS Type, name, sku AS Detail, updated_at AS UpdatedAt
                FROM products
                WHERE is_active = FALSE
                  AND (@Q IS NULL OR @Q = '' OR name ILIKE @Pattern OR sku ILIKE @Pattern)
                ORDER BY updated_at DESC
                LIMIT @Limit OFFSET @Offset
                """,
                args, p, size, ct),
            RecycleBinTypes.Customer => await QueryAsync(
                connection,
                """
                SELECT COUNT(*)::int FROM customers
                WHERE is_active = FALSE
                  AND (@Q IS NULL OR @Q = '' OR name ILIKE @Pattern OR COALESCE(phone, '') ILIKE @Pattern)
                """,
                """
                SELECT id, 'customer' AS Type, name, phone AS Detail, updated_at AS UpdatedAt
                FROM customers
                WHERE is_active = FALSE
                  AND (@Q IS NULL OR @Q = '' OR name ILIKE @Pattern OR COALESCE(phone, '') ILIKE @Pattern)
                ORDER BY updated_at DESC
                LIMIT @Limit OFFSET @Offset
                """,
                args, p, size, ct),
            RecycleBinTypes.Supplier => await QueryAsync(
                connection,
                """
                SELECT COUNT(*)::int FROM suppliers
                WHERE is_active = FALSE
                  AND (@Q IS NULL OR @Q = '' OR name ILIKE @Pattern OR COALESCE(phone, '') ILIKE @Pattern)
                """,
                """
                SELECT id, 'supplier' AS Type, name, phone AS Detail, updated_at AS UpdatedAt
                FROM suppliers
                WHERE is_active = FALSE
                  AND (@Q IS NULL OR @Q = '' OR name ILIKE @Pattern OR COALESCE(phone, '') ILIKE @Pattern)
                ORDER BY updated_at DESC
                LIMIT @Limit OFFSET @Offset
                """,
                args, p, size, ct),
            RecycleBinTypes.Recipe => await QueryAsync(
                connection,
                """
                SELECT COUNT(*)::int
                FROM recipes r
                INNER JOIN products p ON p.id = r.product_id
                WHERE r.is_active = FALSE
                  AND (@Q IS NULL OR @Q = '' OR r.name ILIKE @Pattern OR p.name ILIKE @Pattern)
                """,
                """
                SELECT r.id, 'recipe' AS Type, r.name, p.name AS Detail, r.updated_at AS UpdatedAt
                FROM recipes r
                INNER JOIN products p ON p.id = r.product_id
                WHERE r.is_active = FALSE
                  AND (@Q IS NULL OR @Q = '' OR r.name ILIKE @Pattern OR p.name ILIKE @Pattern)
                ORDER BY r.updated_at DESC
                LIMIT @Limit OFFSET @Offset
                """,
                args, p, size, ct),
            _ => throw new ArgumentException("Invalid recycle bin type.", nameof(type)),
        };
    }

    public async Task<(bool Ok, string? Error)> RestoreAsync(string type, Guid id, Guid? actorId, CancellationToken ct = default)
    {
        if (!RecycleBinTypes.All.Contains(type)) return (false, "Invalid type.");
        await using var connection = await db.CreateOpenConnectionAsync(ct);

        try
        {
            var sql = type switch
            {
                RecycleBinTypes.Product => """
                    UPDATE products
                    SET is_active = TRUE, updated_at = (NOW() AT TIME ZONE 'utc'), updated_by = @ActorId
                    WHERE id = @Id AND is_active = FALSE
                    """,
                RecycleBinTypes.Customer => """
                    UPDATE customers
                    SET is_active = TRUE, updated_at = (NOW() AT TIME ZONE 'utc'), updated_by = @ActorId
                    WHERE id = @Id AND is_active = FALSE
                    """,
                RecycleBinTypes.Supplier => """
                    UPDATE suppliers
                    SET is_active = TRUE, updated_at = (NOW() AT TIME ZONE 'utc'), updated_by = @ActorId
                    WHERE id = @Id AND is_active = FALSE
                    """,
                RecycleBinTypes.Recipe => """
                    UPDATE recipes
                    SET is_active = TRUE, updated_at = (NOW() AT TIME ZONE 'utc'), updated_by = @ActorId
                    WHERE id = @Id AND is_active = FALSE
                    """,
                _ => null,
            };
            if (sql is null) return (false, "Invalid type.");

            var rows = await connection.ExecuteAsync(
                new CommandDefinition(sql, new { Id = id, ActorId = actorId }, cancellationToken: ct));
            return rows == 0 ? (false, "Item not found in recycle bin.") : (true, null);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            return (false, "Cannot restore — an active record with the same unique key already exists.");
        }
    }

    public async Task<(bool Ok, string? Error)> HardDeleteAsync(string type, Guid id, CancellationToken ct = default)
    {
        if (!RecycleBinTypes.All.Contains(type)) return (false, "Invalid type.");
        await using var connection = await db.CreateOpenConnectionAsync(ct);

        var inactive = await IsInactiveAsync(connection, type, id, ct);
        if (!inactive) return (false, "Item not found in recycle bin.");

        return type switch
        {
            RecycleBinTypes.Product => await HardDeleteProductAsync(connection, id, ct),
            RecycleBinTypes.Customer => await HardDeleteCustomerAsync(connection, id, ct),
            RecycleBinTypes.Supplier => await HardDeleteSupplierAsync(connection, id, ct),
            RecycleBinTypes.Recipe => await HardDeleteRecipeAsync(connection, id, ct),
            _ => (false, "Invalid type."),
        };
    }

    public async Task<(int Restored, string? Error)> RestoreManyAsync(
        string type,
        IReadOnlyList<Guid> ids,
        Guid? actorId,
        CancellationToken ct = default)
    {
        if (ids.Count == 0) return (0, "No items selected.");
        var count = 0;
        foreach (var id in ids.Distinct())
        {
            var (ok, error) = await RestoreAsync(type, id, actorId, ct);
            if (!ok && error is not null && error != "Item not found in recycle bin.") return (count, error);
            if (ok) count++;
        }
        return (count, null);
    }

    public async Task<(int Deleted, string? Error)> HardDeleteManyAsync(
        string type,
        IReadOnlyList<Guid> ids,
        CancellationToken ct = default)
    {
        if (ids.Count == 0) return (0, "No items selected.");
        var count = 0;
        foreach (var id in ids.Distinct())
        {
            var (ok, error) = await HardDeleteAsync(type, id, ct);
            if (!ok && error is not null && error != "Item not found in recycle bin.") return (count, error);
            if (ok) count++;
        }
        return (count, null);
    }

    private static async Task<PagedResult<RecycleBinItemDto>> QueryAsync(
        NpgsqlConnection connection,
        string countSql,
        string listSql,
        object args,
        int page,
        int pageSize,
        CancellationToken ct)
    {
        var total = await connection.ExecuteScalarAsync<int>(new CommandDefinition(countSql, args, cancellationToken: ct));
        var rows = await connection.QueryAsync<RecycleBinItemDto>(new CommandDefinition(listSql, args, cancellationToken: ct));
        return new PagedResult<RecycleBinItemDto>(rows.AsList(), page, pageSize, total);
    }

    private static async Task<bool> IsInactiveAsync(NpgsqlConnection connection, string type, Guid id, CancellationToken ct)
    {
        var table = type switch
        {
            RecycleBinTypes.Product => "products",
            RecycleBinTypes.Customer => "customers",
            RecycleBinTypes.Supplier => "suppliers",
            RecycleBinTypes.Recipe => "recipes",
            _ => null,
        };
        if (table is null) return false;
        return await connection.ExecuteScalarAsync<bool>(
            new CommandDefinition(
                $"SELECT EXISTS(SELECT 1 FROM {table} WHERE id = @Id AND is_active = FALSE)",
                new { Id = id },
                cancellationToken: ct));
    }

    private static async Task<(bool Ok, string? Error)> HardDeleteProductAsync(
        NpgsqlConnection connection,
        Guid id,
        CancellationToken ct)
    {
        var blocked = await connection.ExecuteScalarAsync<bool>(
            new CommandDefinition(
                """
                SELECT EXISTS(SELECT 1 FROM sale_items WHERE product_id = @Id)
                    OR EXISTS(SELECT 1 FROM purchase_items WHERE product_id = @Id)
                    OR EXISTS(SELECT 1 FROM stock_movements WHERE product_id = @Id)
                    OR EXISTS(SELECT 1 FROM recipe_ingredients WHERE product_id = @Id)
                    OR EXISTS(SELECT 1 FROM recipes WHERE product_id = @Id)
                    OR EXISTS(SELECT 1 FROM production_batches WHERE product_id = @Id)
                    OR EXISTS(SELECT 1 FROM production_batch_ingredients WHERE product_id = @Id)
                """,
                new { Id = id },
                cancellationToken: ct));
        if (blocked) return (false, "Cannot permanently delete — this product is referenced by history (sales, purchases, stock, or recipes).");

        await using var tx = await connection.BeginTransactionAsync(ct);
        await connection.ExecuteAsync(
            new CommandDefinition("DELETE FROM product_stock WHERE product_id = @Id", new { Id = id }, tx, cancellationToken: ct));
        var rows = await connection.ExecuteAsync(
            new CommandDefinition(
                "DELETE FROM products WHERE id = @Id AND is_active = FALSE",
                new { Id = id },
                tx,
                cancellationToken: ct));
        await tx.CommitAsync(ct);
        return rows == 0 ? (false, "Item not found in recycle bin.") : (true, null);
    }

    private static async Task<(bool Ok, string? Error)> HardDeleteCustomerAsync(
        NpgsqlConnection connection,
        Guid id,
        CancellationToken ct)
    {
        var blocked = await connection.ExecuteScalarAsync<bool>(
            new CommandDefinition(
                """
                SELECT EXISTS(SELECT 1 FROM sales WHERE customer_id = @Id)
                    OR EXISTS(SELECT 1 FROM customer_transactions WHERE customer_id = @Id)
                """,
                new { Id = id },
                cancellationToken: ct));
        if (blocked) return (false, "Cannot permanently delete — this customer has sales or balance history.");

        var rows = await connection.ExecuteAsync(
            new CommandDefinition(
                "DELETE FROM customers WHERE id = @Id AND is_active = FALSE",
                new { Id = id },
                cancellationToken: ct));
        return rows == 0 ? (false, "Item not found in recycle bin.") : (true, null);
    }

    private static async Task<(bool Ok, string? Error)> HardDeleteSupplierAsync(
        NpgsqlConnection connection,
        Guid id,
        CancellationToken ct)
    {
        var blocked = await connection.ExecuteScalarAsync<bool>(
            new CommandDefinition(
                """
                SELECT EXISTS(SELECT 1 FROM purchases WHERE supplier_id = @Id)
                    OR EXISTS(SELECT 1 FROM supplier_transactions WHERE supplier_id = @Id)
                """,
                new { Id = id },
                cancellationToken: ct));
        if (blocked) return (false, "Cannot permanently delete — this supplier has purchases or balance history.");

        var rows = await connection.ExecuteAsync(
            new CommandDefinition(
                "DELETE FROM suppliers WHERE id = @Id AND is_active = FALSE",
                new { Id = id },
                cancellationToken: ct));
        return rows == 0 ? (false, "Item not found in recycle bin.") : (true, null);
    }

    private static async Task<(bool Ok, string? Error)> HardDeleteRecipeAsync(
        NpgsqlConnection connection,
        Guid id,
        CancellationToken ct)
    {
        var blocked = await connection.ExecuteScalarAsync<bool>(
            new CommandDefinition(
                "SELECT EXISTS(SELECT 1 FROM production_batches WHERE recipe_id = @Id)",
                new { Id = id },
                cancellationToken: ct));
        if (blocked) return (false, "Cannot permanently delete — this recipe has production history.");

        await using var tx = await connection.BeginTransactionAsync(ct);
        await connection.ExecuteAsync(
            new CommandDefinition(
                "UPDATE recipes SET current_version_id = NULL WHERE id = @Id AND is_active = FALSE",
                new { Id = id },
                tx,
                cancellationToken: ct));
        await connection.ExecuteAsync(
            new CommandDefinition(
                "DELETE FROM recipe_versions WHERE recipe_id = @Id",
                new { Id = id },
                tx,
                cancellationToken: ct));
        var rows = await connection.ExecuteAsync(
            new CommandDefinition(
                "DELETE FROM recipes WHERE id = @Id AND is_active = FALSE",
                new { Id = id },
                tx,
                cancellationToken: ct));
        await tx.CommitAsync(ct);
        return rows == 0 ? (false, "Item not found in recycle bin.") : (true, null);
    }
}
