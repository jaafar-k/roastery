namespace Roastery.Api.Modules.Dashboard;

public sealed record DashboardSummaryDto(
    int TodaySaleCount,
    decimal TodaySaleTotal,
    int ReceivablesCount,
    decimal ReceivablesTotal,
    int OpenSalesCount,
    decimal OpenSalesBalance);

public sealed record DashboardDailySalesDto(
    DateOnly Date,
    int SaleCount,
    decimal Total,
    decimal Profit);

public sealed record DashboardSalesSeriesDto(
    DateOnly From,
    DateOnly To,
    IReadOnlyList<DashboardDailySalesDto> Days);
