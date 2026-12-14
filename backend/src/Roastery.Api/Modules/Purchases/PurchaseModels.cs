namespace Roastery.Api.Modules.Purchases;

public sealed record PurchaseItemRequest(Guid ProductId, decimal QuantityDisplay, decimal UnitCost);

public sealed record CreatePurchaseRequest(
    Guid SupplierId,
    string? InvoiceNumber,
    string? Notes,
    string? IdempotencyKey,
    decimal AmountPaid,
    IReadOnlyList<PurchaseItemRequest> Items,
    /// <summary>USD or LBP. AmountPaid is in this currency; purchase totals stay USD.</summary>
    string? PaymentCurrency = null);

public sealed record PurchaseItemDto(
    Guid Id,
    Guid ProductId,
    string ProductSku,
    string ProductName,
    decimal Quantity,
    decimal QuantityDisplay,
    decimal UnitCost,
    decimal LineTotal,
    string DisplayUnit);

public sealed record PurchaseDto(
    Guid Id,
    Guid SupplierId,
    string SupplierName,
    string? InvoiceNumber,
    string Status,
    decimal Subtotal,
    decimal Total,
    decimal AmountPaid,
    decimal BalanceDue,
    string? Notes,
    DateTimeOffset PurchasedAt,
    IReadOnlyList<PurchaseItemDto> Items);
