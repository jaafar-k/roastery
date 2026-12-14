using System.Security.Claims;
using Roastery.Api.Common;
using Roastery.Api.Modules.Users;

namespace Roastery.Api.Modules.Sales;

public static class SaleEndpoints
{
    public static IEndpointRouteBuilder MapSaleEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/sales").RequireAuthorization();

        group.MapGet("/", async (
            string? q,
            Guid? customerId,
            string? paymentStatus,
            int? page,
            int? pageSize,
            SaleService service,
            ClaimsPrincipal user,
            CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "sales.view") && !AuthService.HasPermission(user, "pos.use"))
            {
                return ApiResults.Forbidden();
            }

            return Results.Ok(await service.ListAsync(q, customerId, paymentStatus, page, pageSize, ct));
        });

        group.MapGet("/{id:guid}", async (Guid id, SaleService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "sales.view") && !AuthService.HasPermission(user, "pos.use"))
            {
                return ApiResults.Forbidden();
            }

            var sale = await service.GetAsync(id, ct);
            return sale is null ? ApiResults.NotFound("sale_not_found", "Sale not found.") : Results.Ok(sale);
        });

        group.MapPost("/checkout", async (CheckoutRequest request, SaleService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "pos.use")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : (Guid?)null;
            var (sale, error) = await service.CheckoutAsync(request, actorId, ct);
            return sale is null
                ? ApiResults.BadRequest("checkout_error", error ?? "Unable to complete sale.")
                : Results.Created($"/api/sales/{sale.Id}", sale);
        });

        group.MapPost("/{id:guid}/cancel", async (Guid id, CancelSaleRequest? request, SaleService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "sales.cancel")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (sale, error) = await service.CancelAsync(id, request?.Reason, actorId, ct);
            if (sale is null)
            {
                return error == "Sale not found."
                    ? ApiResults.NotFound("sale_not_found", error)
                    : ApiResults.BadRequest("cancel_error", error ?? "Unable to cancel sale.");
            }

            return Results.Ok(sale);
        });

        return app;
    }
}

public sealed record CancelSaleRequest(string? Reason);
