namespace Roastery.Api.Modules.Money;

public sealed record TillShiftDto(
    Guid Id,
    string Status,
    DateTimeOffset OpenedAt,
    Guid? OpenedBy,
    string? OpenedByName,
    decimal FloatUsd,
    decimal FloatSecondary,
    DateTimeOffset? ClosedAt,
    Guid? ClosedBy,
    string? ClosedByName,
    decimal? CountedUsd,
    decimal? CountedSecondary,
    decimal ExpectedUsd,
    decimal ExpectedSecondary,
    decimal? VarianceUsd,
    decimal? VarianceSecondary,
    string? Notes,
    decimal CashSalesUsd,
    decimal CashSalesSecondary,
    decimal CashOutUsd,
    decimal CashOutSecondary,
    decimal? LeftUsd,
    decimal? LeftSecondary);

public sealed record OpenTillRequest(
    decimal FloatUsd,
    decimal FloatSecondary,
    string? IdempotencyKey);

public sealed record CloseTillRequest(
    decimal CountedUsd,
    decimal CountedSecondary,
    decimal LeaveUsd,
    decimal LeaveSecondary,
    string? Notes,
    string? IdempotencyKey);
