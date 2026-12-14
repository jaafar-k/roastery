namespace Roastery.Api.Modules.Customers;

public sealed record CustomerDto(
    Guid Id,
    string Name,
    string? Phone,
    string? Email,
    string? Notes,
    decimal Balance,
    bool IsActive);

public sealed record CreateCustomerRequest(string Name, string? Phone, string? Email, string? Notes);

public sealed record UpdateCustomerRequest(string Name, string? Phone, string? Email, string? Notes, bool IsActive);

/// <param name="SaleId">Optional: apply payment to this sale first; remainder goes FIFO to older open sales.</param>
/// <param name="Currency">USD or LBP. Amount is in this currency; ledger stays USD.</param>
public sealed record CustomerPaymentRequest(decimal Amount, string? Notes, Guid? SaleId = null, string? Currency = null);

// Class (not record) so Dapper can map Npgsql timestamps via setters.
public sealed class CustomerPaymentDto
{
    public Guid Id { get; init; }
    public string TxType { get; init; } = "";
    public decimal Amount { get; init; }
    public decimal BalanceAfter { get; init; }
    public string? Notes { get; init; }
    public DateTimeOffset CreatedAt { get; init; }
    public Guid? ReferenceId { get; init; }
}
