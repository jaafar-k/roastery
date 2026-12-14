using System.Security.Claims;
using Roastery.Api.Common;
using Roastery.Api.Modules.Users;

namespace Roastery.Api.Modules.Suppliers;

public static class SupplierEndpoints
{
    public static IEndpointRouteBuilder MapSupplierEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/suppliers").RequireAuthorization();

        group.MapGet("/", async (bool? activeOnly, string? q, int? page, int? pageSize, SupplierService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "suppliers.manage") && !AuthService.HasPermission(user, "purchases.manage"))
            {
                return ApiResults.Forbidden();
            }

            return Results.Ok(await service.ListAsync(activeOnly ?? true, q, page, pageSize, ct));
        });

        group.MapGet("/{id:guid}", async (Guid id, SupplierService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "suppliers.manage") && !AuthService.HasPermission(user, "purchases.manage"))
            {
                return ApiResults.Forbidden();
            }

            var supplier = await service.GetAsync(id, ct);
            return supplier is null
                ? ApiResults.NotFound("supplier_not_found", "Supplier not found.")
                : Results.Ok(supplier);
        });

        group.MapPost("/", async (CreateSupplierRequest request, SupplierService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "suppliers.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : (Guid?)null;
            var (supplier, error) = await service.CreateAsync(request, actorId, ct);
            return supplier is null
                ? ApiResults.BadRequest("validation_error", error ?? "Unable to create supplier.")
                : Results.Created($"/api/suppliers/{supplier.Id}", supplier);
        });

        group.MapPut("/{id:guid}", async (Guid id, UpdateSupplierRequest request, SupplierService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "suppliers.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (supplier, error) = await service.UpdateAsync(id, request, actorId, ct);
            if (supplier is null)
            {
                return error == "Supplier not found."
                    ? ApiResults.NotFound("supplier_not_found", error)
                    : ApiResults.BadRequest("validation_error", error ?? "Unable to update supplier.");
            }

            return Results.Ok(supplier);
        });

        group.MapDelete("/{id:guid}", async (Guid id, SupplierService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "suppliers.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (ok, error) = await service.DeactivateAsync(id, actorId, ct);
            return ok ? Results.NoContent() : ApiResults.NotFound("supplier_not_found", error ?? "Supplier not found.");
        });

        group.MapPost("/bulk-deactivate", async (BulkIdsRequest request, SupplierService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "suppliers.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (count, error) = await service.DeactivateManyAsync(request.Ids ?? [], actorId, ct);
            return error is null
                ? Results.Ok(new BulkDeactivateResult(count))
                : ApiResults.BadRequest("validation_error", error);
        });

        return app;
    }
}
