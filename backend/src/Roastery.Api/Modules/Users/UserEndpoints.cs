using System.Security.Claims;
using Roastery.Api.Common;

namespace Roastery.Api.Modules.Users;

public static class UserEndpoints
{
    public static RouteGroupBuilder MapUserEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/users").RequireAuthorization();

        group.MapGet("/", async (UserService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "users.manage"))
            {
                return ApiResults.Forbidden();
            }

            var users = await service.ListAsync(ct);
            return Results.Ok(users);
        });

        group.MapPost("/", async (CreateUserRequest request, UserService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "users.manage"))
            {
                return ApiResults.Forbidden();
            }

            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : (Guid?)null;
            var (created, error) = await service.CreateAsync(request, actorId, ct);
            if (created is null)
            {
                return ApiResults.BadRequest("validation_error", error ?? "Unable to create user.");
            }

            return Results.Created($"/api/users/{created.Id}", created);
        });

        group.MapPut("/{id:guid}", async (Guid id, UpdateUserRequest request, UserService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "users.manage"))
            {
                return ApiResults.Forbidden();
            }

            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (updated, error) = await service.UpdateAsync(id, request, actorId, ct);
            if (updated is null)
            {
                return error == "User not found."
                    ? ApiResults.NotFound("user_not_found", error)
                    : ApiResults.BadRequest("validation_error", error ?? "Unable to update user.");
            }

            return Results.Ok(updated);
        });

        return group;
    }
}
