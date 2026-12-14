namespace Roastery.Api.Modules.Sales;

public sealed record SaleItemRequest(Guid ProductId, decimal QuantityDisplay, decimal? UnitPrice = null);

public sealed record CheckoutRequest(
    Guid? CustomerId,
    decimal DiscountAmount,
    decimal CashPaid,
    bool ChargeAccount,
    string? Notes,
    string? IdempotencyKey,
    IReadOnlyList<SaleItemRequest> Items,
    /// <summary>USD or LBP. CashPaid is in this currency.</summary>
    string? CashCurrency = null);

public sealed record SaleItemDto(
    Guid Id,
    Guid ProductId,
    string ProductSku,
    string ProductName,
    decimal Quantity,
    decimal QuantityDisplay,
    decimal UnitPrice,
    decimal LineTotal,
    string DisplayUnit);

// Class (not record) so Dapper can map Npgsql DateTime → DateTimeOffset via setters.
public sealed class SalePaymentDto
{
    public Guid Id { get; init; }
    public string Method { get; init; } = "";
    public decimal Amount { get; init; }
    public string Currency { get; init; } = "USD";
    public decimal? AmountTendered { get; init; }
    public decimal? ExchangeRate { get; init; }
    public DateTimeOffset PaidAt { get; init; }
}

/// <summary>paid = nothing owed; partial = some paid; unpaid = nothing paid yet.</summary>
public sealed record SaleDto(
    Guid Id,
    Guid? CustomerId,
    string? CustomerName,
    string Status,
    string PaymentStatus,
    decimal Subtotal,
    decimal DiscountAmount,
    decimal Total,
    decimal AmountPaid,
    decimal AmountOnAccount,
    decimal BalanceDue,
    string? Notes,
    DateTimeOffset SoldAt,
    IReadOnlyList<SaleItemDto> Items,
    IReadOnlyList<SalePaymentDto> Payments);

public static class SalePaymentStatuses
{
    public const string Paid = "paid";
    public const string Partial = "partial";
    public const string Unpaid = "unpaid";

    public static string FromAmounts(decimal amountPaid, decimal amountOnAccount) =>
        amountOnAccount <= 0 ? Paid : amountPaid <= 0 ? Unpaid : Partial;
}
