using System.Security.Claims;
using Roastery.Api.Common;
using Roastery.Api.Modules.Users;

namespace Roastery.Api.Modules.Customers;

public static class CustomerEndpoints
{
    public static IEndpointRouteBuilder MapCustomerEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/customers").RequireAuthorization();

        group.MapGet("/", async (string? q, bool? owedOnly, int? page, int? pageSize, CustomerService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "customers.manage") && !AuthService.HasPermission(user, "pos.use"))
            {
                return ApiResults.Forbidden();
            }

            return Results.Ok(await service.SearchAsync(q, owedOnly, page, pageSize, ct));
        });

        group.MapGet("/{id:guid}", async (Guid id, CustomerService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "customers.manage") && !AuthService.HasPermission(user, "pos.use"))
            {
                return ApiResults.Forbidden();
            }

            var customer = await service.GetAsync(id, ct);
            return customer is null
                ? ApiResults.NotFound("customer_not_found", "Customer not found.")
                : Results.Ok(customer);
        });

        group.MapPost("/", async (CreateCustomerRequest request, CustomerService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "customers.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : (Guid?)null;
            var (customer, error) = await service.CreateAsync(request, actorId, ct);
            return customer is null
                ? ApiResults.BadRequest("validation_error", error ?? "Unable to create customer.")
                : Results.Created($"/api/customers/{customer.Id}", customer);
        });

        group.MapPut("/{id:guid}", async (Guid id, UpdateCustomerRequest request, CustomerService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "customers.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (customer, error) = await service.UpdateAsync(id, request, actorId, ct);
            if (customer is null)
            {
                return error == "Customer not found."
                    ? ApiResults.NotFound("customer_not_found", error)
                    : ApiResults.BadRequest("validation_error", error ?? "Unable to update customer.");
            }

            return Results.Ok(customer);
        });

        group.MapDelete("/{id:guid}", async (Guid id, CustomerService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "customers.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (ok, error) = await service.DeactivateAsync(id, actorId, ct);
            return ok ? Results.NoContent() : ApiResults.NotFound("customer_not_found", error ?? "Customer not found.");
        });

        group.MapPost("/bulk-deactivate", async (BulkIdsRequest request, CustomerService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "customers.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (count, error) = await service.DeactivateManyAsync(request.Ids ?? [], actorId, ct);
            return error is null
                ? Results.Ok(new BulkDeactivateResult(count))
                : ApiResults.BadRequest("validation_error", error);
        });

        group.MapPost("/{id:guid}/payments", async (Guid id, CustomerPaymentRequest request, CustomerService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "customers.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (ok, error) = await service.RecordPaymentAsync(id, request, actorId, ct);
            return ok ? Results.NoContent() : ApiResults.BadRequest("payment_error", error ?? "Unable to record payment.");
        });

        group.MapGet("/{id:guid}/ledger", async (Guid id, CustomerService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "customers.manage") && !AuthService.HasPermission(user, "pos.use"))
            {
                return ApiResults.Forbidden();
            }

            var customer = await service.GetAsync(id, ct);
            if (customer is null) return ApiResults.NotFound("customer_not_found", "Customer not found.");
            return Results.Ok(await service.ListPaymentsAsync(id, ct));
        });

        return app;
    }
}
