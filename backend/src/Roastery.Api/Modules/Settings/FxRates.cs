namespace Roastery.Api.Modules.Settings;

public static class Currencies
{
    public const string Usd = "USD";
    public const string Lbp = "LBP";

    public static bool IsValid(string? currency, string secondaryCode) =>
        string.Equals(currency, Usd, StringComparison.OrdinalIgnoreCase)
        || string.Equals(currency, secondaryCode, StringComparison.OrdinalIgnoreCase);

    public static bool IsValid(string? currency) =>
        string.Equals(currency, Usd, StringComparison.OrdinalIgnoreCase)
        || string.Equals(currency, Lbp, StringComparison.OrdinalIgnoreCase);

    public static string Normalize(string? currency, string secondaryCode = Lbp) =>
        string.Equals(currency, secondaryCode, StringComparison.OrdinalIgnoreCase) ? secondaryCode : Usd;

    public static bool IsSecondary(string? currency, string secondaryCode) =>
        string.Equals(currency, secondaryCode, StringComparison.OrdinalIgnoreCase);
}

public sealed record CurrencyInfoDto(
    string Code,
    string Name,
    string Symbol,
    string? SymbolAr,
    int Decimals,
    string Rounding,
    decimal MinAmount,
    decimal? MaxAmount);

/// <summary>Base (USD) + secondary currency + buy/sell rates (secondary units per 1 base).</summary>
public sealed record MoneySettingsDto(
    CurrencyInfoDto Base,
    CurrencyInfoDto Secondary,
    decimal BuyRate,
    decimal SellRate);

/// <summary>Buy/sell rates as secondary currency per 1 USD.</summary>
public sealed record FxRatesDto(decimal BuyRate, decimal SellRate);

public static class Fx
{
    public static MidpointRounding ParseRounding(string? rounding) =>
        rounding?.Trim().ToLowerInvariant() switch
        {
            "toeven" or "bankers" => MidpointRounding.ToEven,
            "down" or "tozero" => MidpointRounding.ToZero,
            "up" or "awayfromzero" => MidpointRounding.AwayFromZero,
            _ => MidpointRounding.AwayFromZero
        };

    public static decimal RoundAmount(decimal value, int decimals, string? rounding) =>
        Math.Round(value, Math.Clamp(decimals, 0, 6), ParseRounding(rounding));

    /// <summary>Convert tendered amount into USD base. rate = secondary per 1 USD.</summary>
    public static decimal ToUsd(decimal amount, string currency, decimal ratePerUsd, string secondaryCode = Currencies.Lbp)
    {
        if (!IsSecondary(currency, secondaryCode))
            return RoundUsd(amount);
        if (ratePerUsd <= 0) throw new InvalidOperationException("Exchange rate must be greater than zero.");
        return RoundUsd(amount / ratePerUsd);
    }

    /// <summary>USD → secondary using rate + currency decimals/rounding.</summary>
    public static decimal ToSecondary(
        decimal usd,
        decimal ratePerUsd,
        int decimals = 0,
        string? rounding = "awayFromZero")
    {
        if (ratePerUsd <= 0) throw new InvalidOperationException("Exchange rate must be greater than zero.");
        return RoundAmount(usd * ratePerUsd, decimals, rounding);
    }

    /// <summary>Legacy helper: USD → LBP whole pounds.</summary>
    public static decimal ToLbp(decimal usd, decimal rateLbpPerUsd) =>
        ToSecondary(usd, rateLbpPerUsd, 0, "awayFromZero");

    public static decimal RoundUsd(decimal value) =>
        Math.Round(value, 6, MidpointRounding.AwayFromZero);

    private static bool IsSecondary(string? currency, string secondaryCode) =>
        Currencies.IsSecondary(currency, secondaryCode);
}
