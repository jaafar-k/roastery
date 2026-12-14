namespace Roastery.Api.Modules.Inventory;

public sealed record StockMovementDto(
    Guid Id,
    Guid ProductId,
    string ProductName,
    string ProductSku,
    string MovementType,
    decimal QuantityDelta,
    decimal QuantityDeltaDisplay,
    decimal UnitCost,
    decimal QuantityAfter,
    decimal QuantityAfterDisplay,
    decimal WeightedAvgCostAfter,
    string? ReferenceType,
    Guid? ReferenceId,
    string? Notes,
    DateTimeOffset CreatedAt,
    string DisplayUnit,
    string SoldBy);

public sealed record StockAdjustmentRequest(
    Guid ProductId,
    decimal QuantityDeltaDisplay,
    decimal? UnitCost,
    string MovementType,
    string? Notes);

public sealed record InventoryLevelDto(
    Guid ProductId,
    string Sku,
    string Name,
    string Kind,
    string SoldBy,
    string DisplayUnit,
    decimal QuantityOnHand,
    decimal QuantityOnHandDisplay,
    decimal WeightedAvgCost,
    decimal MinStock,
    decimal MinStockDisplay,
    decimal InventoryValue,
    bool IsLowStock);

public sealed class StockApplyResult
{
    public required Guid MovementId { get; init; }
    public required decimal QuantityAfter { get; init; }
    public required decimal WeightedAvgCostAfter { get; init; }
}
