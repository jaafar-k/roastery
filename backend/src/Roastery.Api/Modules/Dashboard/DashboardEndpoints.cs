using System.Security.Claims;
using Roastery.Api.Common;
using Roastery.Api.Modules.Users;

namespace Roastery.Api.Modules.Dashboard;

public static class DashboardEndpoints
{
    public static IEndpointRouteBuilder MapDashboardEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/dashboard").RequireAuthorization();

        group.MapGet("/summary", async (DashboardService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "dashboard.view")) return ApiResults.Forbidden();
            return Results.Ok(await service.GetSummaryAsync(ct));
        });

        group.MapGet("/sales-daily", async (int? days, DashboardService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "dashboard.view")) return ApiResults.Forbidden();
            return Results.Ok(await service.GetDailySalesAsync(days ?? 14, ct));
        });

        return app;
    }
}
