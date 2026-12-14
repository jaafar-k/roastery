namespace Roastery.Api.Modules.Money;

public static class ExpenseCategories
{
    public const string Rent = "rent";
    public const string Utilities = "utilities";
    public const string Wages = "wages";
    public const string Supplies = "supplies";
    public const string Other = "other";

    public static readonly HashSet<string> All = new(StringComparer.OrdinalIgnoreCase)
    {
        Rent, Utilities, Wages, Supplies, Other,
    };

    public static string Normalize(string? value)
    {
        var v = value?.Trim().ToLowerInvariant();
        return v is not null && All.Contains(v) ? v : Other;
    }
}

public sealed record ExpenseDto(
    Guid Id,
    DateOnly ExpenseDate,
    decimal Amount,
    string Category,
    string? Notes,
    bool PaidFromTill,
    DateTimeOffset CreatedAt);

public sealed record CreateExpenseRequest(
    DateOnly ExpenseDate,
    decimal Amount,
    string? Category,
    string? Notes,
    bool PaidFromTill = true);

public sealed record UpdateExpenseRequest(
    DateOnly ExpenseDate,
    decimal Amount,
    string? Category,
    string? Notes,
    bool PaidFromTill = true);

public sealed record MoneyDayTotalsDto(
    DateOnly Date,
    decimal Income,
    decimal CashIn,
    decimal Spent,
    decimal NetCash);

public sealed record MoneyCalendarDto(
    int Year,
    int Month,
    IReadOnlyList<MoneyDayTotalsDto> Days);

public sealed record MoneySummaryDto(
    DateOnly From,
    DateOnly To,
    decimal Income,
    decimal CashIn,
    decimal Spent,
    decimal NetCash,
    decimal ReceivablesTotal,
    decimal PayablesTotal);

public sealed record MoneyTxnDto(
    string Id,
    string Kind,
    DateTimeOffset At,
    decimal Amount,
    string Label,
    string? ReferenceId,
    string? Category,
    string? Notes,
    bool? PaidFromTill = null,
    Guid? ShiftId = null);

public sealed record MoneyDayShiftDto(
    Guid Id,
    string Status,
    DateTimeOffset OpenedAt,
    DateTimeOffset? ClosedAt,
    string? OpenedByName,
    decimal FloatUsd,
    decimal FloatSecondary,
    decimal? VarianceUsd,
    decimal? VarianceSecondary,
    decimal? LeftUsd,
    decimal? LeftSecondary);

public sealed record MoneyDayDto(
    DateOnly Date,
    IReadOnlyList<MoneyDayShiftDto> Shifts,
    IReadOnlyList<MoneyTxnDto> Transactions);
