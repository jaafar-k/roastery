using System.Security.Claims;
using Roastery.Api.Common;
using Roastery.Api.Modules.Users;

namespace Roastery.Api.Modules.Inventory;

public static class InventoryEndpoints
{
    public static IEndpointRouteBuilder MapInventoryEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/inventory").RequireAuthorization();

        group.MapGet("/levels", async (
            bool? lowStockOnly,
            string? q,
            int? page,
            int? pageSize,
            InventoryService service,
            ClaimsPrincipal user,
            CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "inventory.manage") && !AuthService.HasPermission(user, "reports.view"))
            {
                return ApiResults.Forbidden();
            }

            return Results.Ok(await service.GetLevelsAsync(lowStockOnly == true, q, page, pageSize, ct));
        });

        group.MapGet("/movements", async (
            Guid? productId,
            DateTimeOffset? from,
            DateTimeOffset? to,
            int? limit,
            InventoryService service,
            ClaimsPrincipal user,
            CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "inventory.manage"))
            {
                return ApiResults.Forbidden();
            }

            return Results.Ok(await service.GetMovementsAsync(productId, from, to, limit ?? 100, ct));
        });

        group.MapPost("/adjustments", async (
            StockAdjustmentRequest request,
            InventoryService service,
            ClaimsPrincipal user,
            CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "inventory.manage"))
            {
                return ApiResults.Forbidden();
            }

            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : (Guid?)null;
            var (result, error) = await service.AdjustAsync(request, actorId, ct);
            return result is null
                ? ApiResults.BadRequest("inventory_error", error ?? "Unable to adjust stock.")
                : Results.Ok(result);
        });

        return app;
    }
}
