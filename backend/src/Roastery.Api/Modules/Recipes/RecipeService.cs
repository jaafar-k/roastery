using Dapper;
using Roastery.Api.Common;
using Roastery.Api.Infrastructure.Database;

namespace Roastery.Api.Modules.Recipes;

public sealed class RecipeService(IDbConnectionFactory db)
{
    public async Task<PagedResult<RecipeDto>> ListAsync(string? q, int? page, int? pageSize, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var (p, size, offset) = Paging.Normalize(page, pageSize);
        var args = new { Q = q, Pattern = $"%{q?.Trim()}%", Limit = size, Offset = offset };
        const string where = """
            WHERE r.is_active = TRUE
              AND (
                @Q IS NULL OR @Q = ''
                OR r.name ILIKE @Pattern
                OR p.name ILIKE @Pattern
                OR p.sku ILIKE @Pattern
              )
            """;
        var total = await connection.ExecuteScalarAsync<int>(
            new CommandDefinition(
                $"""
                SELECT COUNT(*)::int
                FROM recipes r
                INNER JOIN products p ON p.id = r.product_id
                {where}
                """,
                args,
                cancellationToken: ct));
        var rows = await connection.QueryAsync<RecipeListRow>(
            new CommandDefinition(
                $"""
                SELECT r.id, r.product_id AS ProductId, p.sku AS ProductSku, p.name AS ProductName,
                       r.name, r.notes, r.is_active AS IsActive, r.current_version_id AS CurrentVersionId
                FROM recipes r
                INNER JOIN products p ON p.id = r.product_id
                {where}
                ORDER BY r.name
                LIMIT @Limit OFFSET @Offset
                """,
                args,
                cancellationToken: ct));
        var result = new List<RecipeDto>();
        foreach (var row in rows)
        {
            RecipeVersionDto? version = null;
            if (row.CurrentVersionId is not null)
            {
                version = await LoadVersionAsync(connection, row.CurrentVersionId.Value, ct);
            }

            result.Add(new RecipeDto(
                row.Id, row.ProductId, row.ProductSku, row.ProductName,
                row.Name, row.Notes, row.IsActive, row.CurrentVersionId, version));
        }

        return new PagedResult<RecipeDto>(result, p, size, total);
    }

    public async Task<(RecipeDto? Recipe, string? Error)> CreateAsync(CreateRecipeRequest request, Guid? actorId, CancellationToken ct = default)
    {
        var validation = ValidateIngredients(request.Ingredients, request.YieldQuantityDisplay);
        if (validation is not null) return (null, validation);

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var product = await connection.QuerySingleOrDefaultAsync<ProductUnitRow>(
            new CommandDefinition(
                "SELECT id, sold_by AS SoldBy, display_unit AS DisplayUnit, kind FROM products WHERE id = @Id AND is_active = TRUE",
                new { Id = request.ProductId },
                cancellationToken: ct));
        if (product is null) return (null, "Finished product not found.");
        if (product.Kind is not ("finished" or "merchandise"))
        {
            return (null, "Recipes must target a finished or merchandise product.");
        }

        decimal yieldStorage;
        try
        {
            yieldStorage = Units.ToStorageQuantity(product.SoldBy, product.DisplayUnit, request.YieldQuantityDisplay);
        }
        catch (ArgumentException ex)
        {
            return (null, ex.Message);
        }

        var ingredientRows = await ResolveIngredientsAsync(connection, request.Ingredients, ct);
        if (ingredientRows.Error is not null) return (null, ingredientRows.Error);

        await using var tx = await connection.BeginTransactionAsync(ct);
        var recipeId = await connection.ExecuteScalarAsync<Guid>(
            new CommandDefinition(
                """
                INSERT INTO recipes (product_id, name, notes, created_by, updated_by)
                VALUES (@ProductId, @Name, @Notes, @ActorId, @ActorId)
                RETURNING id
                """,
                new { request.ProductId, Name = request.Name.Trim(), request.Notes, ActorId = actorId },
                tx,
                cancellationToken: ct));

        var versionId = await InsertVersionAsync(
            connection, tx, recipeId, 1, yieldStorage, request.Notes, ingredientRows.Items!, actorId, ct);

        await connection.ExecuteAsync(
            new CommandDefinition(
                "UPDATE recipes SET current_version_id = @VersionId WHERE id = @RecipeId",
                new { VersionId = versionId, RecipeId = recipeId },
                tx,
                cancellationToken: ct));

        await tx.CommitAsync(ct);
        var created = await GetAsync(recipeId, ct);
        return (created, null);
    }

    public async Task<(RecipeDto? Recipe, string? Error)> UpdateAsync(Guid id, UpdateRecipeRequest request, Guid? actorId, CancellationToken ct = default)
    {
        var validation = ValidateIngredients(request.Ingredients, request.YieldQuantityDisplay);
        if (validation is not null) return (null, validation);

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var recipe = await connection.QuerySingleOrDefaultAsync<RecipeListRow>(
            new CommandDefinition(
                """
                SELECT r.id, r.product_id AS ProductId, p.sku AS ProductSku, p.name AS ProductName,
                       r.name, r.notes, r.is_active AS IsActive, r.current_version_id AS CurrentVersionId,
                       p.sold_by AS SoldBy, p.display_unit AS DisplayUnit
                FROM recipes r
                INNER JOIN products p ON p.id = r.product_id
                WHERE r.id = @Id
                """,
                new { Id = id },
                cancellationToken: ct));
        if (recipe is null) return (null, "Recipe not found.");

        decimal yieldStorage;
        try
        {
            yieldStorage = Units.ToStorageQuantity(recipe.SoldBy!, recipe.DisplayUnit!, request.YieldQuantityDisplay);
        }
        catch (ArgumentException ex)
        {
            return (null, ex.Message);
        }

        var ingredientRows = await ResolveIngredientsAsync(connection, request.Ingredients, ct);
        if (ingredientRows.Error is not null) return (null, ingredientRows.Error);

        var nextVersion = await connection.ExecuteScalarAsync<int>(
            new CommandDefinition(
                "SELECT COALESCE(MAX(version_number), 0) + 1 FROM recipe_versions WHERE recipe_id = @Id",
                new { Id = id },
                cancellationToken: ct));

        await using var tx = await connection.BeginTransactionAsync(ct);
        await connection.ExecuteAsync(
            new CommandDefinition(
                """
                UPDATE recipes
                SET name = @Name, notes = @Notes, is_active = @IsActive,
                    updated_at = (NOW() AT TIME ZONE 'utc'), updated_by = @ActorId
                WHERE id = @Id
                """,
                new { Id = id, Name = request.Name.Trim(), request.Notes, request.IsActive, ActorId = actorId },
                tx,
                cancellationToken: ct));

        // New version preserves history; prior versions remain unchanged.
        var versionId = await InsertVersionAsync(
            connection, tx, id, nextVersion, yieldStorage, request.Notes, ingredientRows.Items!, actorId, ct);

        await connection.ExecuteAsync(
            new CommandDefinition(
                "UPDATE recipes SET current_version_id = @VersionId WHERE id = @Id",
                new { VersionId = versionId, Id = id },
                tx,
                cancellationToken: ct));

        await tx.CommitAsync(ct);
        var updated = await GetAsync(id, ct);
        return (updated, null);
    }

    public async Task<RecipeDto?> GetAsync(Guid id, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var row = await connection.QuerySingleOrDefaultAsync<RecipeListRow>(
            new CommandDefinition(
                """
                SELECT r.id, r.product_id AS ProductId, p.sku AS ProductSku, p.name AS ProductName,
                       r.name, r.notes, r.is_active AS IsActive, r.current_version_id AS CurrentVersionId
                FROM recipes r
                INNER JOIN products p ON p.id = r.product_id
                WHERE r.id = @Id
                """,
                new { Id = id },
                cancellationToken: ct));
        if (row is null) return null;

        RecipeVersionDto? version = null;
        if (row.CurrentVersionId is not null)
        {
            version = await LoadVersionAsync(connection, row.CurrentVersionId.Value, ct);
        }

        return new RecipeDto(
            row.Id, row.ProductId, row.ProductSku, row.ProductName,
            row.Name, row.Notes, row.IsActive, row.CurrentVersionId, version);
    }

    public async Task<(bool Ok, string? Error)> DeactivateAsync(Guid id, Guid? actorId, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var rows = await connection.ExecuteAsync(
            new CommandDefinition(
                """
                UPDATE recipes
                SET is_active = FALSE, updated_at = (NOW() AT TIME ZONE 'utc'), updated_by = @ActorId
                WHERE id = @Id AND is_active = TRUE
                """,
                new { Id = id, ActorId = actorId },
                cancellationToken: ct));
        return rows == 0 ? (false, "Recipe not found.") : (true, null);
    }

    public async Task<(int Deactivated, string? Error)> DeactivateManyAsync(IReadOnlyList<Guid> ids, Guid? actorId, CancellationToken ct = default)
    {
        if (ids.Count == 0) return (0, "No recipes selected.");
        var unique = ids.Distinct().ToArray();
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var count = await connection.ExecuteAsync(
            new CommandDefinition(
                """
                UPDATE recipes
                SET is_active = FALSE, updated_at = (NOW() AT TIME ZONE 'utc'), updated_by = @ActorId
                WHERE id = ANY(@Ids) AND is_active = TRUE
                """,
                new { Ids = unique, ActorId = actorId },
                cancellationToken: ct));
        return (count, null);
    }

    private static string? ValidateIngredients(IReadOnlyList<RecipeIngredientRequest>? ingredients, decimal yieldDisplay)
    {
        if (string.IsNullOrWhiteSpace(yieldDisplay.ToString()) || yieldDisplay <= 0) return "Yield must be greater than zero.";
        if (ingredients is null || ingredients.Count == 0) return "At least one ingredient is required.";
        if (ingredients.Any(i => i.QuantityDisplay <= 0)) return "Ingredient quantities must be greater than zero.";
        if (ingredients.Select(i => i.ProductId).Distinct().Count() != ingredients.Count)
        {
            return "Duplicate ingredients are not allowed.";
        }

        return null;
    }

    private static async Task<(List<ResolvedIngredient>? Items, string? Error)> ResolveIngredientsAsync(
        Npgsql.NpgsqlConnection connection,
        IReadOnlyList<RecipeIngredientRequest> ingredients,
        CancellationToken ct)
    {
        var ids = ingredients.Select(i => i.ProductId).ToArray();
        var products = (await connection.QueryAsync<ProductUnitRow>(
            new CommandDefinition(
                """
                SELECT id, sku, name, sold_by AS SoldBy, display_unit AS DisplayUnit, kind
                FROM products
                WHERE id = ANY(@Ids) AND is_active = TRUE
                """,
                new { Ids = ids },
                cancellationToken: ct))).ToDictionary(p => p.Id);

        if (products.Count != ids.Length) return (null, "One or more ingredients were not found or are inactive.");

        var resolved = new List<ResolvedIngredient>();
        foreach (var item in ingredients)
        {
            var product = products[item.ProductId];
            try
            {
                var qty = Units.ToStorageQuantity(product.SoldBy, product.DisplayUnit, item.QuantityDisplay);
                resolved.Add(new ResolvedIngredient(product, qty));
            }
            catch (ArgumentException ex)
            {
                return (null, ex.Message);
            }
        }

        return (resolved, null);
    }

    private static async Task<Guid> InsertVersionAsync(
        Npgsql.NpgsqlConnection connection,
        Npgsql.NpgsqlTransaction tx,
        Guid recipeId,
        int versionNumber,
        decimal yieldStorage,
        string? notes,
        List<ResolvedIngredient> ingredients,
        Guid? actorId,
        CancellationToken ct)
    {
        var versionId = await connection.ExecuteScalarAsync<Guid>(
            new CommandDefinition(
                """
                INSERT INTO recipe_versions (recipe_id, version_number, yield_quantity, notes, created_by)
                VALUES (@RecipeId, @VersionNumber, @YieldQuantity, @Notes, @CreatedBy)
                RETURNING id
                """,
                new { RecipeId = recipeId, VersionNumber = versionNumber, YieldQuantity = yieldStorage, Notes = notes, CreatedBy = actorId },
                tx,
                cancellationToken: ct));

        foreach (var ingredient in ingredients)
        {
            await connection.ExecuteAsync(
                new CommandDefinition(
                    """
                    INSERT INTO recipe_ingredients (recipe_version_id, product_id, quantity)
                    VALUES (@VersionId, @ProductId, @Quantity)
                    """,
                    new { VersionId = versionId, ProductId = ingredient.Product.Id, Quantity = ingredient.QuantityStorage },
                    tx,
                    cancellationToken: ct));
        }

        return versionId;
    }

    private static async Task<RecipeVersionDto> LoadVersionAsync(Npgsql.NpgsqlConnection connection, Guid versionId, CancellationToken ct)
    {
        const string versionSql = """
            SELECT v.id, v.version_number AS VersionNumber, v.yield_quantity AS YieldQuantity,
                   v.notes, v.created_at AS CreatedAt,
                   p.sold_by AS SoldBy, p.display_unit AS DisplayUnit
            FROM recipe_versions v
            INNER JOIN recipes r ON r.id = v.recipe_id
            INNER JOIN products p ON p.id = r.product_id
            WHERE v.id = @Id
            """;
        var version = await connection.QuerySingleAsync<VersionRow>(
            new CommandDefinition(versionSql, new { Id = versionId }, cancellationToken: ct));

        const string ingredientsSql = """
            SELECT i.product_id AS ProductId, p.sku AS ProductSku, p.name AS ProductName,
                   i.quantity, p.display_unit AS DisplayUnit, p.sold_by AS SoldBy
            FROM recipe_ingredients i
            INNER JOIN products p ON p.id = i.product_id
            WHERE i.recipe_version_id = @Id
            ORDER BY p.name
            """;
        var ingredients = await connection.QueryAsync<IngredientRow>(
            new CommandDefinition(ingredientsSql, new { Id = versionId }, cancellationToken: ct));

        return new RecipeVersionDto(
            version.Id,
            version.VersionNumber,
            version.YieldQuantity,
            Units.ToDisplayQuantity(version.SoldBy, version.DisplayUnit, version.YieldQuantity),
            version.DisplayUnit,
            version.Notes,
            version.CreatedAt,
            ingredients.Select(i => new RecipeIngredientDto(
                i.ProductId,
                i.ProductSku,
                i.ProductName,
                i.Quantity,
                Units.ToDisplayQuantity(i.SoldBy, i.DisplayUnit, i.Quantity),
                i.DisplayUnit)).ToList());
    }

    private sealed class RecipeListRow
    {
        public Guid Id { get; init; }
        public Guid ProductId { get; init; }
        public string ProductSku { get; init; } = "";
        public string ProductName { get; init; } = "";
        public string Name { get; init; } = "";
        public string? Notes { get; init; }
        public bool IsActive { get; init; }
        public Guid? CurrentVersionId { get; init; }
        public string? SoldBy { get; init; }
        public string? DisplayUnit { get; init; }
    }

    private sealed class ProductUnitRow
    {
        public Guid Id { get; init; }
        public string Sku { get; init; } = "";
        public string Name { get; init; } = "";
        public string SoldBy { get; init; } = "";
        public string DisplayUnit { get; init; } = "";
        public string Kind { get; init; } = "";
    }

    private sealed class VersionRow
    {
        public Guid Id { get; init; }
        public int VersionNumber { get; init; }
        public decimal YieldQuantity { get; init; }
        public string? Notes { get; init; }
        public DateTimeOffset CreatedAt { get; init; }
        public string SoldBy { get; init; } = "";
        public string DisplayUnit { get; init; } = "";
    }

    private sealed class IngredientRow
    {
        public Guid ProductId { get; init; }
        public string ProductSku { get; init; } = "";
        public string ProductName { get; init; } = "";
        public decimal Quantity { get; init; }
        public string DisplayUnit { get; init; } = "";
        public string SoldBy { get; init; } = "";
    }

    private sealed record ResolvedIngredient(ProductUnitRow Product, decimal QuantityStorage);
}
