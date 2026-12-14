using Dapper;
using Roastery.Api.Infrastructure.Database;

namespace Roastery.Api.Modules.Money;

public sealed class MoneyService(IDbConnectionFactory db)
{
    public async Task<MoneyCalendarDto> GetCalendarAsync(int year, int month, CancellationToken ct = default)
    {
        if (month is < 1 or > 12) throw new ArgumentOutOfRangeException(nameof(month));
        var from = new DateOnly(year, month, 1);
        var to = from.AddMonths(1).AddDays(-1);
        var days = await AggregateDaysAsync(from, to, ct);
        return new MoneyCalendarDto(year, month, days);
    }

    public async Task<MoneySummaryDto> GetSummaryAsync(DateOnly from, DateOnly to, CancellationToken ct = default)
    {
        if (to < from) (from, to) = (to, from);
        var days = await AggregateDaysAsync(from, to, ct);
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var balances = await connection.QuerySingleAsync<(decimal Receivables, decimal Payables)>(
            new CommandDefinition(
                """
                SELECT
                  (SELECT COALESCE(SUM(balance), 0) FROM customers WHERE is_active = TRUE AND balance > 0) AS Receivables,
                  (SELECT COALESCE(SUM(balance), 0) FROM suppliers WHERE is_active = TRUE AND balance > 0) AS Payables
                """,
                cancellationToken: ct));

        var income = days.Sum(d => d.Income);
        var cashIn = days.Sum(d => d.CashIn);
        var spent = days.Sum(d => d.Spent);
        return new MoneySummaryDto(
            from,
            to,
            income,
            cashIn,
            spent,
            cashIn - spent,
            balances.Receivables,
            balances.Payables);
    }

    public async Task<MoneyDayDto> GetDayAsync(DateOnly date, CancellationToken ct = default)
    {
        var start = date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var end = start.AddDays(1);

        await using var connection = await db.CreateOpenConnectionAsync(ct);

        var shiftRows = (await connection.QueryAsync<DayShiftRow>(
            new CommandDefinition(
                """
                SELECT s.id, s.status, s.opened_at AS OpenedAt, s.closed_at AS ClosedAt,
                       u.display_name AS OpenedByName,
                       s.float_usd AS FloatUsd, s.float_secondary AS FloatSecondary,
                       s.variance_usd AS VarianceUsd, s.variance_secondary AS VarianceSecondary,
                       s.left_usd AS LeftUsd, s.left_secondary AS LeftSecondary
                FROM cash_shifts s
                LEFT JOIN users u ON u.id = s.opened_by
                WHERE s.opened_at < @End
                  AND (s.closed_at IS NULL OR s.closed_at > @Start)
                ORDER BY s.opened_at
                """,
                new { Start = start, End = end },
                cancellationToken: ct))).ToList();

        var rows = (await connection.QueryAsync<MoneyTxnRow>(
            new CommandDefinition(
                """
                SELECT * FROM (
                  SELECT
                    sp.id::text AS Id,
                    'cash_in' AS Kind,
                    sp.paid_at AS At,
                    sp.paid_at AS ShiftAt,
                    sp.amount AS Amount,
                    COALESCE('Cash · ' || c.name, 'Cash sale') AS Label,
                    s.id::text AS ReferenceId,
                    NULL::text AS Category,
                    NULL::text AS Notes,
                    NULL::boolean AS PaidFromTill
                  FROM sale_payments sp
                  JOIN sales s ON s.id = sp.sale_id
                  LEFT JOIN customers c ON c.id = s.customer_id
                  WHERE sp.method = 'cash'
                    AND s.status = 'completed'
                    AND sp.paid_at >= @Start AND sp.paid_at < @End

                  UNION ALL

                  SELECT
                    d.id::text AS Id,
                    'cash_in' AS Kind,
                    d.created_at AS At,
                    d.created_at AS ShiftAt,
                    d.amount AS Amount,
                    COALESCE('Prepay · ' || c.name, 'Customer prepay') AS Label,
                    d.source_id::text AS ReferenceId,
                    NULL::text AS Category,
                    d.notes AS Notes,
                    NULL::boolean AS PaidFromTill
                  FROM cash_drawer_entries d
                  LEFT JOIN customers c ON c.id = d.source_id AND d.source_type = 'customer_prepay'
                  WHERE d.direction = 'in'
                    AND d.created_at >= @Start AND d.created_at < @End

                  UNION ALL

                  SELECT
                    sp.id::text,
                    'on_account',
                    sp.paid_at,
                    sp.paid_at,
                    sp.amount,
                    COALESCE('On account · ' || c.name, 'On account sale'),
                    s.id::text,
                    NULL,
                    NULL,
                    NULL
                  FROM sale_payments sp
                  JOIN sales s ON s.id = sp.sale_id
                  LEFT JOIN customers c ON c.id = s.customer_id
                  WHERE sp.method = 'account'
                    AND s.status = 'completed'
                    AND sp.paid_at >= @Start AND sp.paid_at < @End

                  UNION ALL

                  SELECT
                    s.id::text,
                    'income',
                    s.sold_at,
                    s.sold_at,
                    s.total,
                    COALESCE('Sale · ' || c.name, 'Sale'),
                    s.id::text,
                    NULL,
                    NULL,
                    NULL
                  FROM sales s
                  LEFT JOIN customers c ON c.id = s.customer_id
                  WHERE s.status = 'completed'
                    AND s.sold_at >= @Start AND s.sold_at < @End

                  UNION ALL

                  SELECT
                    pp.id::text,
                    'purchase',
                    pp.paid_at,
                    pp.paid_at,
                    pp.amount,
                    COALESCE('Purchase · ' || sup.name, 'Purchase payment'),
                    p.id::text,
                    NULL,
                    NULL,
                    NULL
                  FROM purchase_payments pp
                  JOIN purchases p ON p.id = pp.purchase_id
                  LEFT JOIN suppliers sup ON sup.id = p.supplier_id
                  WHERE p.status = 'received'
                    AND pp.paid_at >= @Start AND pp.paid_at < @End

                  UNION ALL

                  SELECT
                    e.id::text,
                    'expense',
                    (e.expense_date::timestamp AT TIME ZONE 'utc'),
                    e.created_at,
                    e.amount,
                    COALESCE(NULLIF(trim(e.notes), ''), initcap(e.category)),
                    e.id::text,
                    e.category,
                    e.notes,
                    e.paid_from_till
                  FROM expenses e
                  WHERE e.expense_date = @Date
                ) x
                ORDER BY At DESC, Kind
                """,
                new { Start = start, End = end, Date = date },
                cancellationToken: ct))).ToList();

        var shifts = shiftRows.Select(s => new MoneyDayShiftDto(
            s.Id,
            s.Status,
            ToDtoTime(s.OpenedAt),
            s.ClosedAt is null ? null : ToDtoTime(s.ClosedAt.Value),
            s.OpenedByName,
            s.FloatUsd,
            s.FloatSecondary,
            s.VarianceUsd,
            s.VarianceSecondary,
            s.LeftUsd,
            s.LeftSecondary)).ToList();

        var txns = rows.Select(r =>
        {
            var shiftAt = DateTime.SpecifyKind(r.ShiftAt, DateTimeKind.Utc);
            Guid? shiftId = null;
            // Till expenses only; other kinds match whichever shift was open at the event time.
            var assignTill = r.Kind != "expense" || r.PaidFromTill == true;
            if (assignTill)
            {
                shiftId = shiftRows
                    .FirstOrDefault(s =>
                        shiftAt >= s.OpenedAt
                        && (s.ClosedAt is null || shiftAt < s.ClosedAt.Value))
                    ?.Id;
            }

            return new MoneyTxnDto(
                r.Id,
                r.Kind,
                ToDtoTime(r.At),
                r.Amount,
                r.Label,
                r.ReferenceId,
                r.Category,
                r.Notes,
                r.PaidFromTill,
                shiftId);
        }).ToList();

        return new MoneyDayDto(date, shifts, txns);
    }

    private static DateTimeOffset ToDtoTime(DateTime value)
        => new(DateTime.SpecifyKind(value, DateTimeKind.Utc));

    private async Task<IReadOnlyList<MoneyDayTotalsDto>> AggregateDaysAsync(
        DateOnly from,
        DateOnly to,
        CancellationToken ct)
    {
        var start = from.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var endExclusive = to.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var rows = await connection.QueryAsync<DayAggRow>(
            new CommandDefinition(
                """
                WITH days AS (
                  SELECT generate_series(@From::date, @To::date, '1 day'::interval)::date AS d
                ),
                income AS (
                  SELECT (s.sold_at AT TIME ZONE 'utc')::date AS d, SUM(s.total) AS amount
                  FROM sales s
                  WHERE s.status = 'completed'
                    AND s.sold_at >= @Start AND s.sold_at < @EndExclusive
                  GROUP BY 1
                ),
                cash_in AS (
                  SELECT d, SUM(amount) AS amount
                  FROM (
                    SELECT (sp.paid_at AT TIME ZONE 'utc')::date AS d, sp.amount
                    FROM sale_payments sp
                    JOIN sales s ON s.id = sp.sale_id
                    WHERE sp.method = 'cash'
                      AND s.status = 'completed'
                      AND sp.paid_at >= @Start AND sp.paid_at < @EndExclusive
                    UNION ALL
                    SELECT (e.created_at AT TIME ZONE 'utc')::date, e.amount
                    FROM cash_drawer_entries e
                    WHERE e.direction = 'in'
                      AND e.created_at >= @Start AND e.created_at < @EndExclusive
                  ) x
                  GROUP BY 1
                ),
                purchases AS (
                  SELECT (pp.paid_at AT TIME ZONE 'utc')::date AS d, SUM(pp.amount) AS amount
                  FROM purchase_payments pp
                  JOIN purchases p ON p.id = pp.purchase_id
                  WHERE p.status = 'received'
                    AND pp.paid_at >= @Start AND pp.paid_at < @EndExclusive
                  GROUP BY 1
                ),
                expenses AS (
                  SELECT e.expense_date AS d, SUM(e.amount) AS amount
                  FROM expenses e
                  WHERE e.expense_date >= @From AND e.expense_date <= @To
                  GROUP BY 1
                )
                SELECT
                  days.d AS Date,
                  COALESCE(income.amount, 0) AS Income,
                  COALESCE(cash_in.amount, 0) AS CashIn,
                  COALESCE(purchases.amount, 0) + COALESCE(expenses.amount, 0) AS Spent
                FROM days
                LEFT JOIN income ON income.d = days.d
                LEFT JOIN cash_in ON cash_in.d = days.d
                LEFT JOIN purchases ON purchases.d = days.d
                LEFT JOIN expenses ON expenses.d = days.d
                ORDER BY days.d
                """,
                new
                {
                    From = from,
                    To = to,
                    Start = start,
                    EndExclusive = endExclusive,
                },
                cancellationToken: ct));

        return rows.Select(r => new MoneyDayTotalsDto(r.Date, r.Income, r.CashIn, r.Spent, r.CashIn - r.Spent)).ToList();
    }

    private sealed class DayAggRow
    {
        public DateOnly Date { get; init; }
        public decimal Income { get; init; }
        public decimal CashIn { get; init; }
        public decimal Spent { get; init; }
    }

    private sealed class MoneyTxnRow
    {
        public string Id { get; init; } = "";
        public string Kind { get; init; } = "";
        public DateTime At { get; init; }
        public DateTime ShiftAt { get; init; }
        public decimal Amount { get; init; }
        public string Label { get; init; } = "";
        public string? ReferenceId { get; init; }
        public string? Category { get; init; }
        public string? Notes { get; init; }
        public bool? PaidFromTill { get; init; }
    }

    private sealed class DayShiftRow
    {
        public Guid Id { get; init; }
        public string Status { get; init; } = "";
        public DateTime OpenedAt { get; init; }
        public DateTime? ClosedAt { get; init; }
        public string? OpenedByName { get; init; }
        public decimal FloatUsd { get; init; }
        public decimal FloatSecondary { get; init; }
        public decimal? VarianceUsd { get; init; }
        public decimal? VarianceSecondary { get; init; }
        public decimal? LeftUsd { get; init; }
        public decimal? LeftSecondary { get; init; }
    }
}
