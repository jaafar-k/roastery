using Dapper;
using Roastery.Api.Common;
using Roastery.Api.Infrastructure.Database;

namespace Roastery.Api.Modules.Inventory;

public sealed class InventoryService(IDbConnectionFactory db, StockLedgerService ledger)
{
    private static readonly HashSet<string> ManualTypes = ["adjustment", "waste", "opening"];

    public async Task<(StockApplyResult? Result, string? Error)> AdjustAsync(
        StockAdjustmentRequest request,
        Guid? actorId,
        CancellationToken ct = default)
    {
        if (!ManualTypes.Contains(request.MovementType))
        {
            return (null, "Invalid movement type for manual adjustment.");
        }

        if (request.QuantityDeltaDisplay == 0)
        {
            return (null, "Quantity cannot be zero.");
        }

        await using var connection = await db.CreateOpenConnectionAsync(ct);

        const string productSql = """
            SELECT id, sold_by AS SoldBy, display_unit AS DisplayUnit
            FROM products
            WHERE id = @Id
            """;
        var product = await connection.QuerySingleOrDefaultAsync<ProductUnitRow>(
            new CommandDefinition(productSql, new { Id = request.ProductId }, cancellationToken: ct));
        if (product is null)
        {
            return (null, "Product not found.");
        }

        decimal storageQty;
        try
        {
            storageQty = Units.ToStorageQuantity(product.SoldBy, product.DisplayUnit, request.QuantityDeltaDisplay);
        }
        catch (ArgumentException ex)
        {
            return (null, ex.Message);
        }

        // UI enters display-unit cost ($/kg); ledger stores per storage unit ($/g)
        decimal? storageUnitCost = request.UnitCost is null
            ? null
            : Units.ToStorageUnitCost(product.SoldBy, product.DisplayUnit, request.UnitCost.Value);

        var allowNegative = await ledger.GetAllowNegativeAsync(connection, ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            var result = await ledger.ApplyAsync(
                connection,
                tx,
                request.ProductId,
                request.MovementType,
                storageQty,
                storageUnitCost,
                "manual",
                null,
                request.Notes,
                actorId,
                allowNegative,
                ct);
            await tx.CommitAsync(ct);
            return (result, null);
        }
        catch (InvalidOperationException ex)
        {
            await tx.RollbackAsync(ct);
            return (null, ex.Message);
        }
    }

    public async Task<PagedResult<InventoryLevelDto>> GetLevelsAsync(
        bool lowStockOnly,
        string? q,
        int? page,
        int? pageSize,
        CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var (p, size, offset) = Paging.Normalize(page, pageSize);
        var args = new
        {
            LowStockOnly = lowStockOnly,
            Q = q,
            Pattern = $"%{q?.Trim()}%",
            Limit = size,
            Offset = offset,
        };
        const string fromWhere = """
            FROM products p
            LEFT JOIN product_stock s ON s.product_id = p.id
            WHERE p.is_active = TRUE
              AND (
                @Q IS NULL OR @Q = ''
                OR p.name ILIKE @Pattern
                OR p.sku ILIKE @Pattern
              )
              AND (
                @LowStockOnly = FALSE
                OR COALESCE(s.quantity_on_hand, 0) <= p.min_stock
              )
            """;
        var total = await connection.ExecuteScalarAsync<int>(
            new CommandDefinition($"SELECT COUNT(*)::int {fromWhere}", args, cancellationToken: ct));
        var rows = await connection.QueryAsync<LevelRow>(
            new CommandDefinition(
                $"""
                SELECT p.id AS ProductId, p.sku, p.name, p.kind, p.sold_by AS SoldBy, p.display_unit AS DisplayUnit,
                       COALESCE(s.quantity_on_hand, 0) AS QuantityOnHand,
                       COALESCE(s.weighted_avg_cost, 0) AS WeightedAvgCost,
                       p.min_stock AS MinStock
                {fromWhere}
                ORDER BY p.name
                LIMIT @Limit OFFSET @Offset
                """,
                args,
                cancellationToken: ct));

        var items = rows.Select(row =>
        {
            var qtyDisplay = Units.ToDisplayQuantity(row.SoldBy, row.DisplayUnit, row.QuantityOnHand);
            var minDisplay = Units.ToDisplayQuantity(row.SoldBy, row.DisplayUnit, row.MinStock);
            var wacDisplay = Units.ToDisplayUnitCost(row.SoldBy, row.DisplayUnit, row.WeightedAvgCost);
            var isLow = row.QuantityOnHand <= row.MinStock;
            return new InventoryLevelDto(
                row.ProductId,
                row.Sku,
                row.Name,
                row.Kind,
                row.SoldBy,
                row.DisplayUnit,
                row.QuantityOnHand,
                qtyDisplay,
                wacDisplay,
                row.MinStock,
                minDisplay,
                Math.Round(row.QuantityOnHand * row.WeightedAvgCost, 6, MidpointRounding.AwayFromZero),
                isLow);
        }).ToList();

        return new PagedResult<InventoryLevelDto>(items, p, size, total);
    }

    public async Task<IReadOnlyList<StockMovementDto>> GetMovementsAsync(
        Guid? productId,
        DateTimeOffset? fromUtc,
        DateTimeOffset? toUtc,
        int limit,
        CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        limit = Math.Clamp(limit, 1, 500);

        const string sql = """
            SELECT m.id, m.product_id AS ProductId, p.name AS ProductName, p.sku AS ProductSku,
                   m.movement_type AS MovementType, m.quantity_delta AS QuantityDelta,
                   m.unit_cost AS UnitCost, m.quantity_after AS QuantityAfter,
                   m.weighted_avg_cost_after AS WeightedAvgCostAfter,
                   m.reference_type AS ReferenceType, m.reference_id AS ReferenceId,
                   m.notes, m.created_at AS CreatedAt,
                   p.display_unit AS DisplayUnit, p.sold_by AS SoldBy
            FROM stock_movements m
            INNER JOIN products p ON p.id = m.product_id
            WHERE (@ProductId IS NULL OR m.product_id = @ProductId)
              AND (@FromUtc IS NULL OR m.created_at >= @FromUtc)
              AND (@ToUtc IS NULL OR m.created_at < @ToUtc)
            ORDER BY m.created_at DESC
            LIMIT @Limit
            """;

        var rows = await connection.QueryAsync<MovementRow>(
            new CommandDefinition(
                sql,
                new { ProductId = productId, FromUtc = fromUtc, ToUtc = toUtc, Limit = limit },
                cancellationToken: ct));

        return rows.Select(r => new StockMovementDto(
            r.Id,
            r.ProductId,
            r.ProductName,
            r.ProductSku,
            r.MovementType,
            r.QuantityDelta,
            Units.ToDisplayQuantity(r.SoldBy, r.DisplayUnit, r.QuantityDelta),
            Units.ToDisplayUnitCost(r.SoldBy, r.DisplayUnit, r.UnitCost),
            r.QuantityAfter,
            Units.ToDisplayQuantity(r.SoldBy, r.DisplayUnit, r.QuantityAfter),
            Units.ToDisplayUnitCost(r.SoldBy, r.DisplayUnit, r.WeightedAvgCostAfter),
            r.ReferenceType,
            r.ReferenceId,
            r.Notes,
            r.CreatedAt,
            r.DisplayUnit,
            r.SoldBy)).ToList();
    }

    private sealed class ProductUnitRow
    {
        public Guid Id { get; init; }
        public string SoldBy { get; init; } = "";
        public string DisplayUnit { get; init; } = "";
    }

    private sealed class LevelRow
    {
        public Guid ProductId { get; init; }
        public string Sku { get; init; } = "";
        public string Name { get; init; } = "";
        public string Kind { get; init; } = "";
        public string SoldBy { get; init; } = "";
        public string DisplayUnit { get; init; } = "";
        public decimal QuantityOnHand { get; init; }
        public decimal WeightedAvgCost { get; init; }
        public decimal MinStock { get; init; }
    }

    private sealed class MovementRow
    {
        public Guid Id { get; init; }
        public Guid ProductId { get; init; }
        public string ProductName { get; init; } = "";
        public string ProductSku { get; init; } = "";
        public string MovementType { get; init; } = "";
        public decimal QuantityDelta { get; init; }
        public decimal UnitCost { get; init; }
        public decimal QuantityAfter { get; init; }
        public decimal WeightedAvgCostAfter { get; init; }
        public string? ReferenceType { get; init; }
        public Guid? ReferenceId { get; init; }
        public string? Notes { get; init; }
        public DateTimeOffset CreatedAt { get; init; }
        public string DisplayUnit { get; init; } = "";
        public string SoldBy { get; init; } = "";
    }
}
