using Dapper;
using Roastery.Api.Common;
using Roastery.Api.Infrastructure.Database;
using Roastery.Api.Modules.Inventory;

namespace Roastery.Api.Modules.Recipes;

public sealed class ProductionService(IDbConnectionFactory db, StockLedgerService ledger)
{
    public async Task<(ProductionBatchDto? Batch, string? Error)> ProduceAsync(
        ProduceBatchRequest request,
        Guid? actorId,
        CancellationToken ct = default)
    {
        if (request.OutputQuantityDisplay <= 0) return (null, "Output quantity must be greater than zero.");
        if (request.WasteQuantityDisplay < 0) return (null, "Waste cannot be negative.");
        if (request.WasteQuantityDisplay >= request.OutputQuantityDisplay)
        {
            return (null, "Waste must be less than output quantity.");
        }

        await using var connection = await db.CreateOpenConnectionAsync(ct);

        if (!string.IsNullOrWhiteSpace(request.IdempotencyKey))
        {
            var existingId = await connection.QuerySingleOrDefaultAsync<Guid?>(
                new CommandDefinition(
                    "SELECT id FROM production_batches WHERE idempotency_key = @Key",
                    new { Key = request.IdempotencyKey },
                    cancellationToken: ct));
            if (existingId is not null)
            {
                return (await GetAsync(existingId.Value, ct), null);
            }
        }

        var recipe = await connection.QuerySingleOrDefaultAsync<RecipeProdRow>(
            new CommandDefinition(
                """
                SELECT r.id AS RecipeId, r.product_id AS ProductId, r.current_version_id AS VersionId,
                       r.is_active AS IsActive, p.sold_by AS SoldBy, p.display_unit AS DisplayUnit,
                       p.name AS ProductName
                FROM recipes r
                INNER JOIN products p ON p.id = r.product_id
                WHERE r.id = @Id
                """,
                new { Id = request.RecipeId },
                cancellationToken: ct));

        if (recipe is null) return (null, "Recipe not found.");
        if (!recipe.IsActive) return (null, "Recipe is inactive.");
        if (recipe.VersionId is null) return (null, "Recipe has no current version.");

        var version = await connection.QuerySingleAsync<VersionProdRow>(
            new CommandDefinition(
                """
                SELECT id, version_number AS VersionNumber, yield_quantity AS YieldQuantity
                FROM recipe_versions
                WHERE id = @Id
                """,
                new { Id = recipe.VersionId },
                cancellationToken: ct));

        decimal outputStorage;
        decimal wasteStorage;
        try
        {
            outputStorage = Units.ToStorageQuantity(recipe.SoldBy, recipe.DisplayUnit, request.OutputQuantityDisplay);
            wasteStorage = Units.ToStorageQuantity(recipe.SoldBy, recipe.DisplayUnit, request.WasteQuantityDisplay);
        }
        catch (ArgumentException ex)
        {
            return (null, ex.Message);
        }

        var ingredients = (await connection.QueryAsync<IngredientProdRow>(
            new CommandDefinition(
                """
                SELECT i.product_id AS ProductId, i.quantity AS RecipeQuantity, p.name AS ProductName
                FROM recipe_ingredients i
                INNER JOIN products p ON p.id = i.product_id
                WHERE i.recipe_version_id = @VersionId
                """,
                new { VersionId = recipe.VersionId },
                cancellationToken: ct))).AsList();

        if (ingredients.Count == 0) return (null, "Recipe version has no ingredients.");

        var scaled = ingredients.Select(i => (
            i.ProductId,
            i.ProductName,
            Quantity: RecipeScaling.ScaleIngredient(i.RecipeQuantity, version.YieldQuantity, outputStorage)
        )).ToList();

        var allowNegative = await ledger.GetAllowNegativeAsync(connection, ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            var batchId = await connection.ExecuteScalarAsync<Guid>(
                new CommandDefinition(
                    """
                    INSERT INTO production_batches (
                        recipe_id, recipe_version_id, product_id,
                        output_quantity, waste_quantity, total_ingredient_cost, unit_cost,
                        notes, created_by, idempotency_key
                    )
                    VALUES (
                        @RecipeId, @VersionId, @ProductId,
                        @OutputQuantity, @WasteQuantity, 0, 0,
                        @Notes, @CreatedBy, @IdempotencyKey
                    )
                    RETURNING id
                    """,
                    new
                    {
                        RecipeId = recipe.RecipeId,
                        VersionId = recipe.VersionId,
                        recipe.ProductId,
                        OutputQuantity = outputStorage,
                        WasteQuantity = wasteStorage,
                        request.Notes,
                        CreatedBy = actorId,
                        IdempotencyKey = string.IsNullOrWhiteSpace(request.IdempotencyKey) ? null : request.IdempotencyKey
                    },
                    tx,
                    cancellationToken: ct));

            decimal totalCost = 0;
            foreach (var line in scaled)
            {
                var stock = await connection.QuerySingleOrDefaultAsync<StockCostRow>(
                    new CommandDefinition(
                        """
                        SELECT quantity_on_hand AS QuantityOnHand, weighted_avg_cost AS WeightedAvgCost
                        FROM product_stock
                        WHERE product_id = @ProductId
                        FOR UPDATE
                        """,
                        new { line.ProductId },
                        tx,
                        cancellationToken: ct));

                var unitCost = stock?.WeightedAvgCost ?? 0;
                var lineCost = Math.Round(line.Quantity * unitCost, 6, MidpointRounding.AwayFromZero);
                totalCost += lineCost;

                await ledger.ApplyAsync(
                    connection, tx, line.ProductId, "production_out", -line.Quantity, null,
                    "production", batchId, $"Consume for {recipe.ProductName}", actorId, allowNegative, ct);

                await connection.ExecuteAsync(
                    new CommandDefinition(
                        """
                        INSERT INTO production_batch_ingredients (
                            production_batch_id, product_id, quantity_consumed, unit_cost, line_cost
                        )
                        VALUES (@BatchId, @ProductId, @Qty, @UnitCost, @LineCost)
                        """,
                        new { BatchId = batchId, line.ProductId, Qty = line.Quantity, UnitCost = unitCost, LineCost = lineCost },
                        tx,
                        cancellationToken: ct));
            }

            // Capitalize full ingredient cost into sellable net yield (roast shrink stays in unit cost)
            var netStorage = outputStorage - wasteStorage;
            var unitCostOut = RecipeScaling.UnitCost(totalCost, netStorage);

            await connection.ExecuteAsync(
                new CommandDefinition(
                    """
                    UPDATE production_batches
                    SET total_ingredient_cost = @TotalCost, unit_cost = @UnitCost
                    WHERE id = @BatchId
                    """,
                    new { BatchId = batchId, TotalCost = totalCost, UnitCost = unitCostOut },
                    tx,
                    cancellationToken: ct));

            await ledger.ApplyAsync(
                connection, tx, recipe.ProductId, "production_in", netStorage, unitCostOut,
                "production", batchId, request.Notes, actorId, allowNegative, ct);

            await tx.CommitAsync(ct);
            return (await GetAsync(batchId, ct), null);
        }
        catch (InvalidOperationException ex)
        {
            await tx.RollbackAsync(ct);
            return (null, ex.Message);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<ProductionBatchDto?> GetAsync(Guid id, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        const string sql = """
            SELECT b.id, b.recipe_id AS RecipeId, b.recipe_version_id AS RecipeVersionId,
                   v.version_number AS RecipeVersionNumber, b.product_id AS ProductId,
                   p.name AS ProductName, b.output_quantity AS OutputQuantity,
                   b.waste_quantity AS WasteQuantity, b.total_ingredient_cost AS TotalIngredientCost,
                   b.unit_cost AS UnitCost, b.notes, b.produced_at AS ProducedAt,
                   p.sold_by AS SoldBy, p.display_unit AS DisplayUnit
            FROM production_batches b
            INNER JOIN products p ON p.id = b.product_id
            INNER JOIN recipe_versions v ON v.id = b.recipe_version_id
            WHERE b.id = @Id
            """;
        var row = await connection.QuerySingleOrDefaultAsync<BatchRow>(
            new CommandDefinition(sql, new { Id = id }, cancellationToken: ct));
        if (row is null) return null;

        return Map(row);
    }

    public async Task<PagedResult<ProductionBatchDto>> ListAsync(int? page, int? pageSize, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var (p, size, offset) = Paging.Normalize(page, pageSize);
        var total = await connection.ExecuteScalarAsync<int>(
            new CommandDefinition("SELECT COUNT(*)::int FROM production_batches", cancellationToken: ct));
        var rows = await connection.QueryAsync<BatchRow>(
            new CommandDefinition(
                """
                SELECT b.id, b.recipe_id AS RecipeId, b.recipe_version_id AS RecipeVersionId,
                       v.version_number AS RecipeVersionNumber, b.product_id AS ProductId,
                       p.name AS ProductName, b.output_quantity AS OutputQuantity,
                       b.waste_quantity AS WasteQuantity, b.total_ingredient_cost AS TotalIngredientCost,
                       b.unit_cost AS UnitCost, b.notes, b.produced_at AS ProducedAt,
                       p.sold_by AS SoldBy, p.display_unit AS DisplayUnit
                FROM production_batches b
                INNER JOIN products p ON p.id = b.product_id
                INNER JOIN recipe_versions v ON v.id = b.recipe_version_id
                ORDER BY b.produced_at DESC
                LIMIT @Limit OFFSET @Offset
                """,
                new { Limit = size, Offset = offset },
                cancellationToken: ct));

        return new PagedResult<ProductionBatchDto>(rows.Select(Map).ToList(), p, size, total);
    }

    private static ProductionBatchDto Map(BatchRow row) => new(
        row.Id, row.RecipeId, row.RecipeVersionId, row.RecipeVersionNumber, row.ProductId, row.ProductName,
        row.OutputQuantity, Units.ToDisplayQuantity(row.SoldBy, row.DisplayUnit, row.OutputQuantity),
        row.WasteQuantity, row.TotalIngredientCost,
        Units.ToDisplayUnitCost(row.SoldBy, row.DisplayUnit, row.UnitCost),
        row.Notes, row.ProducedAt);

    private sealed class RecipeProdRow
    {
        public Guid RecipeId { get; init; }
        public Guid ProductId { get; init; }
        public Guid? VersionId { get; init; }
        public bool IsActive { get; init; }
        public string SoldBy { get; init; } = "";
        public string DisplayUnit { get; init; } = "";
        public string ProductName { get; init; } = "";
    }

    private sealed class VersionProdRow
    {
        public Guid Id { get; init; }
        public int VersionNumber { get; init; }
        public decimal YieldQuantity { get; init; }
    }

    private sealed class IngredientProdRow
    {
        public Guid ProductId { get; init; }
        public decimal RecipeQuantity { get; init; }
        public string ProductName { get; init; } = "";
    }

    private sealed class StockCostRow
    {
        public decimal QuantityOnHand { get; init; }
        public decimal WeightedAvgCost { get; init; }
    }

    private sealed class BatchRow
    {
        public Guid Id { get; init; }
        public Guid RecipeId { get; init; }
        public Guid RecipeVersionId { get; init; }
        public int RecipeVersionNumber { get; init; }
        public Guid ProductId { get; init; }
        public string ProductName { get; init; } = "";
        public decimal OutputQuantity { get; init; }
        public decimal WasteQuantity { get; init; }
        public decimal TotalIngredientCost { get; init; }
        public decimal UnitCost { get; init; }
        public string? Notes { get; init; }
        public DateTimeOffset ProducedAt { get; init; }
        public string SoldBy { get; init; } = "";
        public string DisplayUnit { get; init; } = "";
    }
}
