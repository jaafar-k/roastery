using System.Security.Claims;
using Roastery.Api.Common;
using Roastery.Api.Modules.Users;

namespace Roastery.Api.Modules.Settings;

public static class SettingsEndpoints
{
    public static IEndpointRouteBuilder MapSettingsEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/settings").RequireAuthorization();

        group.MapGet("/currency", async (AppSettingsService settings, CancellationToken ct) =>
            Results.Ok(await settings.GetMoneySettingsAsync(ct)));

        group.MapPut("/currency", async (
            UpdateMoneySettingsRequest request,
            AppSettingsService settings,
            ClaimsPrincipal user,
            CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "settings.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : (Guid?)null;
            var (money, error) = await settings.UpdateMoneySettingsAsync(request, actorId, ct);
            return money is null
                ? ApiResults.BadRequest("currency_invalid", error ?? "Unable to update currency settings.")
                : Results.Ok(money);
        });

        // Compat: rates-only endpoints used by POS / money display.
        group.MapGet("/fx", async (AppSettingsService settings, CancellationToken ct) =>
            Results.Ok(await settings.GetFxRatesAsync(ct)));

        group.MapPut("/fx", async (UpdateFxRatesRequest request, AppSettingsService settings, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "settings.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : (Guid?)null;
            var (rates, error) = await settings.UpdateFxRatesAsync(request.BuyRate, request.SellRate, actorId, ct);
            return rates is null
                ? ApiResults.BadRequest("fx_invalid", error ?? "Unable to update exchange rates.")
                : Results.Ok(rates);
        });

        return app;
    }
}

public sealed record UpdateFxRatesRequest(decimal BuyRate, decimal SellRate);
