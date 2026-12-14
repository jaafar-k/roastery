using Dapper;
using Roastery.Api.Infrastructure.Database;

namespace Roastery.Api.Modules.Dashboard;

public sealed class DashboardService(IDbConnectionFactory db)
{
    public async Task<DashboardSummaryDto> GetSummaryAsync(CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var todayStart = DateTime.UtcNow.Date;
        var tomorrowStart = todayStart.AddDays(1);

        return await connection.QuerySingleAsync<DashboardSummaryDto>(
            new CommandDefinition(
                """
                SELECT
                  (SELECT COUNT(*)::int
                   FROM sales
                   WHERE status = 'completed'
                     AND sold_at >= @TodayStart
                     AND sold_at < @TomorrowStart) AS TodaySaleCount,
                  (SELECT COALESCE(SUM(total), 0)
                   FROM sales
                   WHERE status = 'completed'
                     AND sold_at >= @TodayStart
                     AND sold_at < @TomorrowStart) AS TodaySaleTotal,
                  (SELECT COUNT(*)::int
                   FROM customers
                   WHERE is_active = TRUE AND balance > 0) AS ReceivablesCount,
                  (SELECT COALESCE(SUM(balance), 0)
                   FROM customers
                   WHERE is_active = TRUE AND balance > 0) AS ReceivablesTotal,
                  (SELECT COUNT(*)::int
                   FROM sales
                   WHERE status = 'completed' AND amount_on_account > 0) AS OpenSalesCount,
                  (SELECT COALESCE(SUM(amount_on_account), 0)
                   FROM sales
                   WHERE status = 'completed' AND amount_on_account > 0) AS OpenSalesBalance
                """,
                new { TodayStart = todayStart, TomorrowStart = tomorrowStart },
                cancellationToken: ct));
    }

    public async Task<DashboardSalesSeriesDto> GetDailySalesAsync(int days, CancellationToken ct = default)
    {
        days = Math.Clamp(days, 7, 30);
        var to = DateOnly.FromDateTime(DateTime.UtcNow);
        var from = to.AddDays(-(days - 1));
        var start = from.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var endExclusive = to.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var rows = (await connection.QueryAsync<DashboardDailySalesDto>(
            new CommandDefinition(
                """
                WITH days AS (
                  SELECT generate_series(@From::date, @To::date, '1 day'::interval)::date AS date
                ),
                agg AS (
                  SELECT
                    (s.sold_at AT TIME ZONE 'utc')::date AS date,
                    COUNT(*)::int AS SaleCount,
                    COALESCE(SUM(s.total), 0) AS Total,
                    COALESCE(SUM(s.total), 0) - COALESCE(SUM(cogs.cogs), 0) AS Profit
                  FROM sales s
                  LEFT JOIN (
                    SELECT sale_id, SUM(quantity * unit_cost) AS cogs
                    FROM sale_items
                    GROUP BY sale_id
                  ) cogs ON cogs.sale_id = s.id
                  WHERE s.status = 'completed'
                    AND s.sold_at >= @Start
                    AND s.sold_at < @EndExclusive
                  GROUP BY 1
                )
                SELECT
                  days.date AS Date,
                  COALESCE(agg.SaleCount, 0) AS SaleCount,
                  COALESCE(agg.Total, 0) AS Total,
                  COALESCE(agg.Profit, 0) AS Profit
                FROM days
                LEFT JOIN agg ON agg.date = days.date
                ORDER BY days.date
                """,
                new
                {
                    From = from,
                    To = to,
                    Start = start,
                    EndExclusive = endExclusive,
                },
                cancellationToken: ct))).ToList();

        return new DashboardSalesSeriesDto(from, to, rows);
    }
}
