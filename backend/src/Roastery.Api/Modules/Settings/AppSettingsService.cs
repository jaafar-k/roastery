using System.Data;
using System.Globalization;
using Dapper;
using Roastery.Api.Infrastructure.Database;

namespace Roastery.Api.Modules.Settings;

public sealed class AppSettingsService(IDbConnectionFactory db)
{
    public const string BuyRateKey = "usd_lbp_buy_rate";
    public const string SellRateKey = "usd_lbp_sell_rate";
    public const string SecCodeKey = "sec_currency_code";
    public const string SecNameKey = "sec_currency_name";
    public const string SecSymbolKey = "sec_currency_symbol";
    public const string SecSymbolArKey = "sec_currency_symbol_ar";
    public const string SecDecimalsKey = "sec_currency_decimals";
    public const string SecRoundingKey = "sec_currency_rounding";
    public const string SecMinKey = "sec_currency_min";
    public const string SecMaxKey = "sec_currency_max";

    private static readonly string[] MoneyKeys =
    [
        BuyRateKey, SellRateKey,
        SecCodeKey, SecNameKey, SecSymbolKey, SecSymbolArKey,
        SecDecimalsKey, SecRoundingKey, SecMinKey, SecMaxKey
    ];

    public async Task<FxRatesDto> GetFxRatesAsync(CancellationToken ct = default)
    {
        var money = await GetMoneySettingsAsync(ct);
        return new FxRatesDto(money.BuyRate, money.SellRate);
    }

    public async Task<FxRatesDto> GetFxRatesAsync(IDbConnection connection, CancellationToken ct = default)
    {
        var money = await GetMoneySettingsAsync(connection, ct);
        return new FxRatesDto(money.BuyRate, money.SellRate);
    }

    public async Task<MoneySettingsDto> GetMoneySettingsAsync(CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        return await GetMoneySettingsAsync(connection, ct);
    }

    public async Task<MoneySettingsDto> GetMoneySettingsAsync(IDbConnection connection, CancellationToken ct = default)
    {
        var rows = (await connection.QueryAsync<(string Key, string Value)>(
            new CommandDefinition(
                "SELECT key, value FROM app_settings WHERE key = ANY(@Keys)",
                new { Keys = MoneyKeys },
                cancellationToken: ct))).ToDictionary(r => r.Key, r => r.Value);

        var secondary = new CurrencyInfoDto(
            Code: Read(rows, SecCodeKey, "LBP"),
            Name: Read(rows, SecNameKey, "Lebanese Pound"),
            Symbol: Read(rows, SecSymbolKey, "L.L"),
            SymbolAr: NullIfEmpty(Read(rows, SecSymbolArKey, "ل.ل")),
            Decimals: ParseInt(rows.GetValueOrDefault(SecDecimalsKey), 0, 0, 6),
            Rounding: Read(rows, SecRoundingKey, "awayFromZero"),
            MinAmount: ParseDecimal(rows.GetValueOrDefault(SecMinKey), 0m),
            MaxAmount: ParseOptionalDecimal(rows.GetValueOrDefault(SecMaxKey)));

        var baseCurrency = new CurrencyInfoDto(
            Code: Currencies.Usd,
            Name: "US Dollar",
            Symbol: "$",
            SymbolAr: null,
            Decimals: 2,
            Rounding: "awayFromZero",
            MinAmount: 0m,
            MaxAmount: null);

        return new MoneySettingsDto(
            baseCurrency,
            secondary,
            ParseRate(rows.GetValueOrDefault(BuyRateKey), 89500m),
            ParseRate(rows.GetValueOrDefault(SellRateKey), 89000m));
    }

    public async Task<(FxRatesDto? Rates, string? Error)> UpdateFxRatesAsync(
        decimal buyRate,
        decimal sellRate,
        Guid? actorId,
        CancellationToken ct = default)
    {
        var current = await GetMoneySettingsAsync(ct);
        var (money, error) = await UpdateMoneySettingsAsync(
            new UpdateMoneySettingsRequest(
                current.Secondary.Code,
                current.Secondary.Name,
                current.Secondary.Symbol,
                current.Secondary.SymbolAr,
                current.Secondary.Decimals,
                current.Secondary.Rounding,
                current.Secondary.MinAmount,
                current.Secondary.MaxAmount,
                buyRate,
                sellRate),
            actorId,
            ct);
        return money is null ? (null, error) : (new FxRatesDto(money.BuyRate, money.SellRate), null);
    }

    public async Task<(MoneySettingsDto? Settings, string? Error)> UpdateMoneySettingsAsync(
        UpdateMoneySettingsRequest request,
        Guid? actorId,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Code) || request.Code.Length > 8)
            return (null, "Currency code is required (max 8 characters).");
        if (string.IsNullOrWhiteSpace(request.Name))
            return (null, "Currency name is required.");
        if (string.IsNullOrWhiteSpace(request.Symbol))
            return (null, "Currency symbol is required.");
        if (request.Decimals is < 0 or > 6)
            return (null, "Decimals must be between 0 and 6.");
        if (request.BuyRate <= 0 || request.SellRate <= 0)
            return (null, "Exchange rates must be greater than zero.");
        if (request.MinAmount < 0)
            return (null, "Minimum amount cannot be negative.");
        if (request.MaxAmount is decimal max && max < request.MinAmount)
            return (null, "Maximum amount must be greater than or equal to minimum.");

        var rounding = request.Rounding?.Trim() is { Length: > 0 } r ? r : "awayFromZero";
        var code = request.Code.Trim().ToUpperInvariant();

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            await UpsertAsync(connection, tx, SecCodeKey, code, actorId, ct);
            await UpsertAsync(connection, tx, SecNameKey, request.Name.Trim(), actorId, ct);
            await UpsertAsync(connection, tx, SecSymbolKey, request.Symbol.Trim(), actorId, ct);
            await UpsertAsync(connection, tx, SecSymbolArKey, request.SymbolAr?.Trim() ?? "", actorId, ct);
            await UpsertAsync(connection, tx, SecDecimalsKey, request.Decimals.ToString(CultureInfo.InvariantCulture), actorId, ct);
            await UpsertAsync(connection, tx, SecRoundingKey, rounding, actorId, ct);
            await UpsertAsync(connection, tx, SecMinKey, FormatDec(request.MinAmount), actorId, ct);
            await UpsertAsync(connection, tx, SecMaxKey, request.MaxAmount is decimal m ? FormatDec(m) : "", actorId, ct);
            await UpsertAsync(connection, tx, BuyRateKey, FormatDec(request.BuyRate), actorId, ct);
            await UpsertAsync(connection, tx, SellRateKey, FormatDec(request.SellRate), actorId, ct);
            await tx.CommitAsync(ct);
            return (await GetMoneySettingsAsync(ct), null);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    private static async Task UpsertAsync(
        IDbConnection connection,
        IDbTransaction tx,
        string key,
        string value,
        Guid? actorId,
        CancellationToken ct)
    {
        await connection.ExecuteAsync(
            new CommandDefinition(
                """
                INSERT INTO app_settings (key, value, updated_at, updated_by)
                VALUES (@Key, @Value, NOW() AT TIME ZONE 'utc', @UpdatedBy)
                ON CONFLICT (key) DO UPDATE
                SET value = EXCLUDED.value,
                    updated_at = EXCLUDED.updated_at,
                    updated_by = EXCLUDED.updated_by
                """,
                new { Key = key, Value = value, UpdatedBy = actorId },
                tx,
                cancellationToken: ct));
    }

    private static string Read(Dictionary<string, string> rows, string key, string fallback) =>
        rows.TryGetValue(key, out var v) && !string.IsNullOrWhiteSpace(v) ? v : fallback;

    private static string? NullIfEmpty(string value) =>
        string.IsNullOrWhiteSpace(value) ? null : value;

    private static decimal ParseRate(string? raw, decimal fallback) =>
        ParseDecimal(raw, fallback) is var v && v > 0 ? v : fallback;

    private static decimal ParseDecimal(string? raw, decimal fallback)
    {
        if (string.IsNullOrWhiteSpace(raw)) return fallback;
        return decimal.TryParse(raw, NumberStyles.Number, CultureInfo.InvariantCulture, out var v)
            ? v
            : fallback;
    }

    private static decimal? ParseOptionalDecimal(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        return decimal.TryParse(raw, NumberStyles.Number, CultureInfo.InvariantCulture, out var v) ? v : null;
    }

    private static int ParseInt(string? raw, int fallback, int min, int max)
    {
        if (!int.TryParse(raw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var v)) return fallback;
        return Math.Clamp(v, min, max);
    }

    private static string FormatDec(decimal value) =>
        value.ToString(CultureInfo.InvariantCulture);
}

public sealed record UpdateMoneySettingsRequest(
    string Code,
    string Name,
    string Symbol,
    string? SymbolAr,
    int Decimals,
    string? Rounding,
    decimal MinAmount,
    decimal? MaxAmount,
    decimal BuyRate,
    decimal SellRate);
