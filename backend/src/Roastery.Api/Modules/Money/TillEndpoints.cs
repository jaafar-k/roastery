using System.Security.Claims;
using Roastery.Api.Common;
using Roastery.Api.Modules.Users;

namespace Roastery.Api.Modules.Money;

public static class TillEndpoints
{
    public static IEndpointRouteBuilder MapTillEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/till").RequireAuthorization();

        group.MapGet("/current", async (TillService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!CanUse(user)) return ApiResults.Forbidden();
            return Results.Ok(await service.GetCurrentAsync(ct));
        });

        group.MapGet("/last-closed", async (TillService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!CanUse(user)) return ApiResults.Forbidden();
            return Results.Ok(await service.GetLastClosedAsync(ct));
        });

        group.MapPost("/open", async (OpenTillRequest request, TillService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!CanUse(user)) return ApiResults.Forbidden();
            var (shift, error, errorCode) = await service.OpenAsync(request, ActorId(user), ct);
            return shift is null
                ? ApiResults.BadRequest(errorCode ?? "till_error", error ?? "Unable to open till.")
                : Results.Ok(shift);
        });

        group.MapPost("/close", async (CloseTillRequest request, TillService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!CanUse(user)) return ApiResults.Forbidden();
            var canOverride = AuthService.HasPermission(user, "settings.manage");
            var (shift, error, errorCode) = await service.CloseAsync(request, ActorId(user), canOverride, ct);
            return shift is null
                ? ApiResults.BadRequest(errorCode ?? "till_error", error ?? "Unable to close till.")
                : Results.Ok(shift);
        });

        return app;
    }

    private static bool CanUse(ClaimsPrincipal user)
        => AuthService.HasPermission(user, "pos.use")
           || AuthService.HasPermission(user, "reports.view")
           || AuthService.HasPermission(user, "dashboard.view");

    private static Guid? ActorId(ClaimsPrincipal user)
        => Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}
