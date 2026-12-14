using System.Security.Claims;
using Roastery.Api.Common;
using Roastery.Api.Modules.Users;

namespace Roastery.Api.Modules.Purchases;

public static class PurchaseEndpoints
{
    public static IEndpointRouteBuilder MapPurchaseEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/purchases").RequireAuthorization();

        group.MapGet("/", async (string? q, int? page, int? pageSize, PurchaseService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "purchases.manage")) return ApiResults.Forbidden();
            return Results.Ok(await service.ListAsync(q, page, pageSize, ct));
        });

        group.MapGet("/{id:guid}", async (Guid id, PurchaseService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "purchases.manage")) return ApiResults.Forbidden();
            var purchase = await service.GetAsync(id, ct);
            return purchase is null
                ? ApiResults.NotFound("purchase_not_found", "Purchase not found.")
                : Results.Ok(purchase);
        });

        group.MapPost("/", async (CreatePurchaseRequest request, PurchaseService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "purchases.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : (Guid?)null;
            try
            {
                var (purchase, error) = await service.ReceiveAsync(request, actorId, ct);
                return purchase is null
                    ? ApiResults.BadRequest("validation_error", error ?? "Unable to receive purchase.")
                    : Results.Created($"/api/purchases/{purchase.Id}", purchase);
            }
            catch (InvalidOperationException ex)
            {
                return ApiResults.BadRequest("purchase_error", ex.Message);
            }
        });

        return app;
    }
}
