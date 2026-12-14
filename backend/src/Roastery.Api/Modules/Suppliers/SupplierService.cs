using System.Data;
using Dapper;
using Npgsql;
using Roastery.Api.Common;
using Roastery.Api.Infrastructure.Database;

namespace Roastery.Api.Modules.Suppliers;

public sealed class SupplierService(IDbConnectionFactory db)
{
    public async Task<PagedResult<SupplierDto>> ListAsync(
        bool activeOnly,
        string? q,
        int? page,
        int? pageSize,
        CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var (p, size, offset) = Paging.Normalize(page, pageSize);
        var args = new { ActiveOnly = activeOnly, Q = q, Pattern = $"%{q?.Trim()}%", Limit = size, Offset = offset };
        const string where = """
            WHERE (@ActiveOnly = FALSE OR is_active = TRUE)
              AND (
                @Q IS NULL OR @Q = ''
                OR name ILIKE @Pattern
                OR COALESCE(phone, '') ILIKE @Pattern
                OR COALESCE(contact_name, '') ILIKE @Pattern
              )
            """;
        var total = await connection.ExecuteScalarAsync<int>(
            new CommandDefinition($"SELECT COUNT(*)::int FROM suppliers {where}", args, cancellationToken: ct));
        var rows = await connection.QueryAsync<SupplierDto>(
            new CommandDefinition(
                $"""
                SELECT id, name, contact_name AS ContactName, phone, email, notes, balance, is_active AS IsActive
                FROM suppliers
                {where}
                ORDER BY name
                LIMIT @Limit OFFSET @Offset
                """,
                args,
                cancellationToken: ct));
        return new PagedResult<SupplierDto>(rows.AsList(), p, size, total);
    }

    public async Task<SupplierDto?> GetAsync(Guid id, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        return await connection.QuerySingleOrDefaultAsync<SupplierDto>(
            new CommandDefinition(
                """
                SELECT id, name, contact_name AS ContactName, phone, email, notes, balance, is_active AS IsActive
                FROM suppliers
                WHERE id = @Id
                """,
                new { Id = id },
                cancellationToken: ct));
    }

    public async Task<(SupplierDto? Supplier, string? Error)> CreateAsync(CreateSupplierRequest request, Guid? actorId, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Name)) return (null, "Supplier name is required.");

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        try
        {
            const string sql = """
                INSERT INTO suppliers (name, contact_name, phone, email, notes, created_by, updated_by)
                VALUES (@Name, @ContactName, @Phone, @Email, @Notes, @ActorId, @ActorId)
                RETURNING id, name, contact_name AS ContactName, phone, email, notes, balance, is_active AS IsActive
                """;
            var created = await connection.QuerySingleAsync<SupplierDto>(
                new CommandDefinition(
                    sql,
                    new
                    {
                        Name = request.Name.Trim(),
                        request.ContactName,
                        request.Phone,
                        request.Email,
                        request.Notes,
                        ActorId = actorId
                    },
                    cancellationToken: ct));
            return (created, null);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            return (null, "A supplier with this name already exists.");
        }
    }

    public async Task<(SupplierDto? Supplier, string? Error)> UpdateAsync(Guid id, UpdateSupplierRequest request, Guid? actorId, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Name)) return (null, "Supplier name is required.");

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        const string sql = """
            UPDATE suppliers
            SET name = @Name, contact_name = @ContactName, phone = @Phone, email = @Email,
                notes = @Notes, is_active = @IsActive,
                updated_at = (NOW() AT TIME ZONE 'utc'), updated_by = @ActorId
            WHERE id = @Id
            RETURNING id, name, contact_name AS ContactName, phone, email, notes, balance, is_active AS IsActive
            """;
        try
        {
            var updated = await connection.QuerySingleOrDefaultAsync<SupplierDto>(
                new CommandDefinition(
                    sql,
                    new
                    {
                        Id = id,
                        Name = request.Name.Trim(),
                        request.ContactName,
                        request.Phone,
                        request.Email,
                        request.Notes,
                        request.IsActive,
                        ActorId = actorId
                    },
                    cancellationToken: ct));
            return updated is null ? (null, "Supplier not found.") : (updated, null);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            return (null, "A supplier with this name already exists.");
        }
    }

    public async Task<(bool Ok, string? Error)> DeactivateAsync(Guid id, Guid? actorId, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var rows = await connection.ExecuteAsync(
            new CommandDefinition(
                """
                UPDATE suppliers
                SET is_active = FALSE, updated_at = (NOW() AT TIME ZONE 'utc'), updated_by = @ActorId
                WHERE id = @Id AND is_active = TRUE
                """,
                new { Id = id, ActorId = actorId },
                cancellationToken: ct));
        return rows == 0 ? (false, "Supplier not found.") : (true, null);
    }

    public async Task<(int Deactivated, string? Error)> DeactivateManyAsync(IReadOnlyList<Guid> ids, Guid? actorId, CancellationToken ct = default)
    {
        if (ids.Count == 0) return (0, "No suppliers selected.");
        var unique = ids.Distinct().ToArray();
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var count = await connection.ExecuteAsync(
            new CommandDefinition(
                """
                UPDATE suppliers
                SET is_active = FALSE, updated_at = (NOW() AT TIME ZONE 'utc'), updated_by = @ActorId
                WHERE id = ANY(@Ids) AND is_active = TRUE
                """,
                new { Ids = unique, ActorId = actorId },
                cancellationToken: ct));
        return (count, null);
    }

    public async Task ApplyBalanceChangeAsync(
        IDbConnection connection,
        IDbTransaction tx,
        Guid supplierId,
        string txType,
        decimal amount,
        string? referenceType,
        Guid? referenceId,
        string? notes,
        Guid? actorId,
        CancellationToken ct)
    {
        const string lockSql = "SELECT balance FROM suppliers WHERE id = @Id FOR UPDATE";
        var balance = await connection.QuerySingleOrDefaultAsync<decimal?>(
            new CommandDefinition(lockSql, new { Id = supplierId }, tx, cancellationToken: ct));
        if (balance is null)
        {
            throw new InvalidOperationException("Supplier not found.");
        }

        var balanceAfter = balance.Value + amount;
        await connection.ExecuteAsync(
            new CommandDefinition(
                "UPDATE suppliers SET balance = @Balance, updated_at = (NOW() AT TIME ZONE 'utc') WHERE id = @Id",
                new { Id = supplierId, Balance = balanceAfter },
                tx,
                cancellationToken: ct));

        await connection.ExecuteAsync(
            new CommandDefinition(
                """
                INSERT INTO supplier_transactions (supplier_id, tx_type, amount, balance_after, reference_type, reference_id, notes, created_by)
                VALUES (@SupplierId, @TxType, @Amount, @BalanceAfter, @ReferenceType, @ReferenceId, @Notes, @CreatedBy)
                """,
                new
                {
                    SupplierId = supplierId,
                    TxType = txType,
                    Amount = amount,
                    BalanceAfter = balanceAfter,
                    ReferenceType = referenceType,
                    ReferenceId = referenceId,
                    Notes = notes,
                    CreatedBy = actorId
                },
                tx,
                cancellationToken: ct));
    }
}
