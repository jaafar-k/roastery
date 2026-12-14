using Dapper;
using Npgsql;
using Roastery.Api.Infrastructure.Database;
using Roastery.Api.Modules.Settings;

namespace Roastery.Api.Modules.Money;

public sealed class TillService(IDbConnectionFactory db, AppSettingsService settings)
{
    public async Task<TillShiftDto?> GetCurrentAsync(CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var row = await connection.QuerySingleOrDefaultAsync<ShiftRow>(
            new CommandDefinition(
                """
                SELECT s.id, s.status, s.opened_at AS OpenedAt, s.opened_by AS OpenedBy, ou.display_name AS OpenedByName,
                       s.float_usd AS FloatUsd, s.float_secondary AS FloatSecondary,
                       s.closed_at AS ClosedAt, s.closed_by AS ClosedBy, cu.display_name AS ClosedByName,
                       s.counted_usd AS CountedUsd, s.counted_secondary AS CountedSecondary,
                       s.expected_usd AS ExpectedUsd, s.expected_secondary AS ExpectedSecondary,
                       s.variance_usd AS VarianceUsd, s.variance_secondary AS VarianceSecondary,
                       s.notes, s.left_usd AS LeftUsd, s.left_secondary AS LeftSecondary
                FROM cash_shifts s
                LEFT JOIN users ou ON ou.id = s.opened_by
                LEFT JOIN users cu ON cu.id = s.closed_by
                WHERE s.status = 'open'
                LIMIT 1
                """,
                cancellationToken: ct));
        if (row is null) return null;

        var money = await settings.GetMoneySettingsAsync(ct);
        var until = DateTime.UtcNow;
        var sales = await SumCashSalesAsync(connection, row.OpenedAt, until, money.Secondary.Code, ct);
        var outs = await SumCashOutAsync(connection, row.OpenedAt, until, money.Secondary.Code, ct);
        return MapLive(row, sales, outs);
    }

    public async Task<TillShiftDto?> GetLastClosedAsync(CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var row = await connection.QuerySingleOrDefaultAsync<ShiftRow>(
            new CommandDefinition(
                """
                SELECT s.id, s.status, s.opened_at AS OpenedAt, s.opened_by AS OpenedBy, ou.display_name AS OpenedByName,
                       s.float_usd AS FloatUsd, s.float_secondary AS FloatSecondary,
                       s.closed_at AS ClosedAt, s.closed_by AS ClosedBy, cu.display_name AS ClosedByName,
                       s.counted_usd AS CountedUsd, s.counted_secondary AS CountedSecondary,
                       s.expected_usd AS ExpectedUsd, s.expected_secondary AS ExpectedSecondary,
                       s.variance_usd AS VarianceUsd, s.variance_secondary AS VarianceSecondary,
                       s.notes, s.left_usd AS LeftUsd, s.left_secondary AS LeftSecondary
                FROM cash_shifts s
                LEFT JOIN users ou ON ou.id = s.opened_by
                LEFT JOIN users cu ON cu.id = s.closed_by
                WHERE s.status = 'closed'
                ORDER BY s.closed_at DESC
                LIMIT 1
                """,
                cancellationToken: ct));
        if (row is null || row.ClosedAt is null) return null;

        var money = await settings.GetMoneySettingsAsync(ct);
        var sales = await SumCashSalesAsync(connection, row.OpenedAt, row.ClosedAt.Value, money.Secondary.Code, ct);
        var outs = await SumCashOutAsync(connection, row.OpenedAt, row.ClosedAt.Value, money.Secondary.Code, ct);
        return MapStored(row, sales, outs);
    }

    public async Task<(TillShiftDto? Shift, string? Error, string? ErrorCode)> OpenAsync(
        OpenTillRequest request,
        Guid? actorId,
        CancellationToken ct = default)
    {
        if (request.FloatUsd < 0 || request.FloatSecondary < 0)
            return (null, "Float cannot be negative.", "validation_error");

        await using var connection = await db.CreateOpenConnectionAsync(ct);

        var openKey = NormalizeKey(request.IdempotencyKey);
        if (openKey is not null)
        {
            var existingId = await connection.QuerySingleOrDefaultAsync<Guid?>(
                new CommandDefinition(
                    "SELECT id FROM cash_shifts WHERE open_idempotency_key = @Key",
                    new { Key = openKey },
                    cancellationToken: ct));
            if (existingId is not null) return (await GetByIdAsync(connection, existingId.Value, ct), null, null);
        }

        var existing = await connection.ExecuteScalarAsync<int>(
            new CommandDefinition(
                "SELECT COUNT(*)::int FROM cash_shifts WHERE status = 'open'",
                cancellationToken: ct));
        if (existing > 0) return (null, "A till shift is already open.", "till_already_open");

        try
        {
            var id = await connection.ExecuteScalarAsync<Guid>(
                new CommandDefinition(
                    """
                    INSERT INTO cash_shifts (opened_by, float_usd, float_secondary, open_idempotency_key)
                    VALUES (@ActorId, @FloatUsd, @FloatSecondary, @OpenKey)
                    RETURNING id
                    """,
                    new
                    {
                        ActorId = actorId,
                        request.FloatUsd,
                        request.FloatSecondary,
                        OpenKey = openKey,
                    },
                    cancellationToken: ct));

            return (await GetByIdAsync(connection, id, ct), null, null);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            // Concurrent open with same key, or another shift opened first.
            if (openKey is not null)
            {
                var raced = await connection.QuerySingleOrDefaultAsync<Guid?>(
                    new CommandDefinition(
                        "SELECT id FROM cash_shifts WHERE open_idempotency_key = @Key",
                        new { Key = openKey },
                        cancellationToken: ct));
                if (raced is not null) return (await GetByIdAsync(connection, raced.Value, ct), null, null);
            }

            return (null, "A till shift is already open.", "till_already_open");
        }
    }

    public async Task<(TillShiftDto? Shift, string? Error, string? ErrorCode)> CloseAsync(
        CloseTillRequest request,
        Guid? actorId,
        bool canOverrideOwnership,
        CancellationToken ct = default)
    {
        if (request.CountedUsd < 0 || request.CountedSecondary < 0)
            return (null, "Counted cash cannot be negative.", "validation_error");
        if (request.LeaveUsd < 0 || request.LeaveSecondary < 0)
            return (null, "Leave float cannot be negative.", "validation_error");
        if (request.LeaveUsd > request.CountedUsd || request.LeaveSecondary > request.CountedSecondary)
            return (null, "Leave float cannot exceed counted cash.", "validation_error");

        await using var connection = await db.CreateOpenConnectionAsync(ct);

        var closeKey = NormalizeKey(request.IdempotencyKey);
        if (closeKey is not null)
        {
            var existingId = await connection.QuerySingleOrDefaultAsync<Guid?>(
                new CommandDefinition(
                    "SELECT id FROM cash_shifts WHERE close_idempotency_key = @Key",
                    new { Key = closeKey },
                    cancellationToken: ct));
            if (existingId is not null)
                return (await GetByIdAsync(connection, existingId.Value, ct), null, null);
        }

        await using var tx = await connection.BeginTransactionAsync(ct);

        var open = await connection.QuerySingleOrDefaultAsync<ShiftRow>(
            new CommandDefinition(
                """
                SELECT id, status, opened_at AS OpenedAt, opened_by AS OpenedBy, NULL::text AS OpenedByName,
                       float_usd AS FloatUsd, float_secondary AS FloatSecondary,
                       closed_at AS ClosedAt, closed_by AS ClosedBy, NULL::text AS ClosedByName,
                       counted_usd AS CountedUsd, counted_secondary AS CountedSecondary,
                       expected_usd AS ExpectedUsd, expected_secondary AS ExpectedSecondary,
                       variance_usd AS VarianceUsd, variance_secondary AS VarianceSecondary,
                       notes, left_usd AS LeftUsd, left_secondary AS LeftSecondary
                FROM cash_shifts
                WHERE status = 'open'
                FOR UPDATE
                """,
                transaction: tx,
                cancellationToken: ct));
        if (open is null)
        {
            // First close may have committed; retry with same key should have hit the lookup above.
            return (null, "No open till shift.", "till_already_closed");
        }

        // Opener owns the shift; settings.manage (admin) may close for them.
        if (open.OpenedBy is Guid opener
            && actorId != opener
            && !canOverrideOwnership)
        {
            return (null, "Only the cashier who opened this till can close it.", "till_not_owner");
        }

        var money = await settings.GetMoneySettingsAsync(ct);
        var closedAt = DateTime.UtcNow;
        var sales = await SumCashSalesAsync(connection, open.OpenedAt, closedAt, money.Secondary.Code, ct, tx);
        var outs = await SumCashOutAsync(connection, open.OpenedAt, closedAt, money.Secondary.Code, ct, tx);
        var expectedUsd = open.FloatUsd + sales.Usd - outs.Usd;
        var expectedSecondary = open.FloatSecondary + sales.Secondary - outs.Secondary;
        var varianceUsd = request.CountedUsd - expectedUsd;
        var varianceSecondary = request.CountedSecondary - expectedSecondary;

        try
        {
            await connection.ExecuteAsync(
                new CommandDefinition(
                    """
                    UPDATE cash_shifts
                    SET status = 'closed',
                        closed_at = @ClosedAt,
                        closed_by = @ActorId,
                        counted_usd = @CountedUsd,
                        counted_secondary = @CountedSecondary,
                        expected_usd = @ExpectedUsd,
                        expected_secondary = @ExpectedSecondary,
                        variance_usd = @VarianceUsd,
                        variance_secondary = @VarianceSecondary,
                        left_usd = @LeaveUsd,
                        left_secondary = @LeaveSecondary,
                        notes = @Notes,
                        close_idempotency_key = @CloseKey
                    WHERE id = @Id
                    """,
                    new
                    {
                        Id = open.Id,
                        ClosedAt = closedAt,
                        ActorId = actorId,
                        request.CountedUsd,
                        request.CountedSecondary,
                        ExpectedUsd = expectedUsd,
                        ExpectedSecondary = expectedSecondary,
                        VarianceUsd = varianceUsd,
                        VarianceSecondary = varianceSecondary,
                        request.LeaveUsd,
                        request.LeaveSecondary,
                        Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim(),
                        CloseKey = closeKey,
                    },
                    tx,
                    cancellationToken: ct));

            await tx.CommitAsync(ct);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation && closeKey is not null)
        {
            await tx.RollbackAsync(ct);
            var raced = await connection.QuerySingleOrDefaultAsync<Guid?>(
                new CommandDefinition(
                    "SELECT id FROM cash_shifts WHERE close_idempotency_key = @Key",
                    new { Key = closeKey },
                    cancellationToken: ct));
            if (raced is not null)
                return (await GetByIdAsync(connection, raced.Value, ct), null, null);
            return (null, "Unable to close till.", "till_error");
        }

        return (await GetByIdAsync(connection, open.Id, ct), null, null);
    }

    private static string? NormalizeKey(string? key)
    {
        var v = key?.Trim();
        return string.IsNullOrEmpty(v) ? null : v;
    }

    private async Task<TillShiftDto?> GetByIdAsync(
        System.Data.IDbConnection connection,
        Guid id,
        CancellationToken ct)
    {
        var row = await connection.QuerySingleOrDefaultAsync<ShiftRow>(
            new CommandDefinition(
                """
                SELECT s.id, s.status, s.opened_at AS OpenedAt, s.opened_by AS OpenedBy, ou.display_name AS OpenedByName,
                       s.float_usd AS FloatUsd, s.float_secondary AS FloatSecondary,
                       s.closed_at AS ClosedAt, s.closed_by AS ClosedBy, cu.display_name AS ClosedByName,
                       s.counted_usd AS CountedUsd, s.counted_secondary AS CountedSecondary,
                       s.expected_usd AS ExpectedUsd, s.expected_secondary AS ExpectedSecondary,
                       s.variance_usd AS VarianceUsd, s.variance_secondary AS VarianceSecondary,
                       s.notes, s.left_usd AS LeftUsd, s.left_secondary AS LeftSecondary
                FROM cash_shifts s
                LEFT JOIN users ou ON ou.id = s.opened_by
                LEFT JOIN users cu ON cu.id = s.closed_by
                WHERE s.id = @Id
                """,
                new { Id = id },
                cancellationToken: ct));
        if (row is null) return null;

        var money = await settings.GetMoneySettingsAsync(ct);
        var until = row.Status == "open" || row.ClosedAt is null ? DateTime.UtcNow : row.ClosedAt.Value;
        var sales = await SumCashSalesAsync(connection, row.OpenedAt, until, money.Secondary.Code, ct);
        var outs = await SumCashOutAsync(connection, row.OpenedAt, until, money.Secondary.Code, ct);

        return row.Status == "open"
            ? MapLive(row, sales, outs)
            : MapStored(row, sales, outs);
    }

    private static async Task<(decimal Usd, decimal Secondary)> SumCashSalesAsync(
        System.Data.IDbConnection connection,
        DateTime openedAt,
        DateTime until,
        string secondaryCode,
        CancellationToken ct,
        System.Data.IDbTransaction? tx = null)
    {
        // Physical drawer: USD tenders + secondary tenders (amount is always USD ledger).
        var row = await connection.QuerySingleAsync<(decimal Usd, decimal Secondary)>(
            new CommandDefinition(
                """
                SELECT
                  COALESCE(SUM(
                    CASE
                      WHEN UPPER(COALESCE(sp.currency, 'USD')) = 'USD'
                        THEN COALESCE(sp.amount_tendered, sp.amount)
                      ELSE 0
                    END
                  ), 0) AS Usd,
                  COALESCE(SUM(
                    CASE
                      WHEN UPPER(COALESCE(sp.currency, 'USD')) = UPPER(@SecondaryCode)
                        THEN COALESCE(sp.amount_tendered, 0)
                      ELSE 0
                    END
                  ), 0) AS Secondary
                FROM sale_payments sp
                JOIN sales s ON s.id = sp.sale_id
                WHERE sp.method = 'cash'
                  AND s.status = 'completed'
                  AND sp.paid_at >= @OpenedAt
                  AND sp.paid_at < @Until
                """,
                new { OpenedAt = openedAt, Until = until, SecondaryCode = secondaryCode },
                tx,
                cancellationToken: ct));

        // Customer prepays / store credit cash (not tied to a sale line)
        var drawer = await connection.QuerySingleAsync<(decimal Usd, decimal Secondary)>(
            new CommandDefinition(
                """
                SELECT
                  COALESCE(SUM(
                    CASE
                      WHEN UPPER(currency) = 'USD' THEN amount_tendered
                      ELSE 0
                    END
                  ), 0) AS Usd,
                  COALESCE(SUM(
                    CASE
                      WHEN UPPER(currency) = UPPER(@SecondaryCode) THEN amount_tendered
                      ELSE 0
                    END
                  ), 0) AS Secondary
                FROM cash_drawer_entries
                WHERE direction = 'in'
                  AND created_at >= @OpenedAt
                  AND created_at < @Until
                """,
                new { OpenedAt = openedAt, Until = until, SecondaryCode = secondaryCode },
                tx,
                cancellationToken: ct));

        return (row.Usd + drawer.Usd, row.Secondary + drawer.Secondary);
    }

    /// <summary>
    /// Cash that left the drawer: cash purchase payments + expenses marked paid_from_till.
    /// Expenses are USD-only; purchase payments use tender currency like sales.
    /// </summary>
    private static async Task<(decimal Usd, decimal Secondary)> SumCashOutAsync(
        System.Data.IDbConnection connection,
        DateTime openedAt,
        DateTime until,
        string secondaryCode,
        CancellationToken ct,
        System.Data.IDbTransaction? tx = null)
    {
        var row = await connection.QuerySingleAsync<(decimal Usd, decimal Secondary)>(
            new CommandDefinition(
                """
                SELECT
                  COALESCE((
                    SELECT SUM(
                      CASE
                        WHEN UPPER(COALESCE(pp.currency, 'USD')) = 'USD'
                          THEN COALESCE(pp.amount_tendered, pp.amount)
                        ELSE 0
                      END
                    )
                    FROM purchase_payments pp
                    JOIN purchases p ON p.id = pp.purchase_id
                    WHERE pp.method = 'cash'
                      AND p.status = 'received'
                      AND pp.paid_at >= @OpenedAt
                      AND pp.paid_at < @Until
                  ), 0)
                  +
                  COALESCE((
                    SELECT SUM(e.amount)
                    FROM expenses e
                    WHERE e.paid_from_till = TRUE
                      AND e.created_at >= @OpenedAt
                      AND e.created_at < @Until
                  ), 0) AS Usd,
                  COALESCE((
                    SELECT SUM(
                      CASE
                        WHEN UPPER(COALESCE(pp.currency, 'USD')) = UPPER(@SecondaryCode)
                          THEN COALESCE(pp.amount_tendered, 0)
                        ELSE 0
                      END
                    )
                    FROM purchase_payments pp
                    JOIN purchases p ON p.id = pp.purchase_id
                    WHERE pp.method = 'cash'
                      AND p.status = 'received'
                      AND pp.paid_at >= @OpenedAt
                      AND pp.paid_at < @Until
                  ), 0) AS Secondary
                """,
                new { OpenedAt = openedAt, Until = until, SecondaryCode = secondaryCode },
                tx,
                cancellationToken: ct));
        return row;
    }

    private static TillShiftDto MapLive(
        ShiftRow row,
        (decimal Usd, decimal Secondary) sales,
        (decimal Usd, decimal Secondary) outs)
    {
        var expectedUsd = row.FloatUsd + sales.Usd - outs.Usd;
        var expectedSecondary = row.FloatSecondary + sales.Secondary - outs.Secondary;
        return new TillShiftDto(
            row.Id,
            row.Status,
            ToDtoTime(row.OpenedAt),
            row.OpenedBy,
            row.OpenedByName,
            row.FloatUsd,
            row.FloatSecondary,
            row.ClosedAt is null ? null : ToDtoTime(row.ClosedAt.Value),
            row.ClosedBy,
            row.ClosedByName,
            row.CountedUsd,
            row.CountedSecondary,
            expectedUsd,
            expectedSecondary,
            row.VarianceUsd,
            row.VarianceSecondary,
            row.Notes,
            sales.Usd,
            sales.Secondary,
            outs.Usd,
            outs.Secondary,
            row.LeftUsd,
            row.LeftSecondary);
    }

    private static TillShiftDto MapStored(
        ShiftRow row,
        (decimal Usd, decimal Secondary) sales,
        (decimal Usd, decimal Secondary) outs) =>
        new(
            row.Id,
            row.Status,
            ToDtoTime(row.OpenedAt),
            row.OpenedBy,
            row.OpenedByName,
            row.FloatUsd,
            row.FloatSecondary,
            row.ClosedAt is null ? null : ToDtoTime(row.ClosedAt.Value),
            row.ClosedBy,
            row.ClosedByName,
            row.CountedUsd,
            row.CountedSecondary,
            row.ExpectedUsd ?? 0,
            row.ExpectedSecondary ?? 0,
            row.VarianceUsd,
            row.VarianceSecondary,
            row.Notes,
            sales.Usd,
            sales.Secondary,
            outs.Usd,
            outs.Secondary,
            row.LeftUsd,
            row.LeftSecondary);

    private static DateTimeOffset ToDtoTime(DateTime value)
        => new(DateTime.SpecifyKind(value, DateTimeKind.Utc));

    private sealed class ShiftRow
    {
        public Guid Id { get; init; }
        public string Status { get; init; } = "";
        public DateTime OpenedAt { get; init; }
        public Guid? OpenedBy { get; init; }
        public string? OpenedByName { get; init; }
        public decimal FloatUsd { get; init; }
        public decimal FloatSecondary { get; init; }
        public DateTime? ClosedAt { get; init; }
        public Guid? ClosedBy { get; init; }
        public string? ClosedByName { get; init; }
        public decimal? CountedUsd { get; init; }
        public decimal? CountedSecondary { get; init; }
        public decimal? ExpectedUsd { get; init; }
        public decimal? ExpectedSecondary { get; init; }
        public decimal? VarianceUsd { get; init; }
        public decimal? VarianceSecondary { get; init; }
        public string? Notes { get; init; }
        public decimal? LeftUsd { get; init; }
        public decimal? LeftSecondary { get; init; }
    }
}
