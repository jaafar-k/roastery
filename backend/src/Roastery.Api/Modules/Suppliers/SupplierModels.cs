namespace Roastery.Api.Modules.Suppliers;

public sealed record SupplierDto(
    Guid Id,
    string Name,
    string? ContactName,
    string? Phone,
    string? Email,
    string? Notes,
    decimal Balance,
    bool IsActive);

public sealed record CreateSupplierRequest(
    string Name,
    string? ContactName,
    string? Phone,
    string? Email,
    string? Notes);

public sealed record UpdateSupplierRequest(
    string Name,
    string? ContactName,
    string? Phone,
    string? Email,
    string? Notes,
    bool IsActive);

public sealed record SupplierPaymentRequest(decimal Amount, string? Notes);
