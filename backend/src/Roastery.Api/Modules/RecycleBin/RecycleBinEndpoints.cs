using System.Security.Claims;
using Roastery.Api.Common;
using Roastery.Api.Modules.Users;

namespace Roastery.Api.Modules.RecycleBin;

public static class RecycleBinEndpoints
{
    public static IEndpointRouteBuilder MapRecycleBinEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/recycle-bin").RequireAuthorization();

        group.MapGet("/", async (
            string? type,
            string? q,
            int? page,
            int? pageSize,
            RecycleBinService service,
            ClaimsPrincipal user,
            CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "recycle.manage")) return ApiResults.Forbidden();
            var entityType = string.IsNullOrWhiteSpace(type) ? RecycleBinTypes.Product : type.Trim().ToLowerInvariant();
            try
            {
                return Results.Ok(await service.ListAsync(entityType, q, page, pageSize, ct));
            }
            catch (ArgumentException ex)
            {
                return ApiResults.BadRequest("validation_error", ex.Message);
            }
        });

        group.MapPost("/{type}/{id:guid}/restore", async (
            string type,
            Guid id,
            RecycleBinService service,
            ClaimsPrincipal user,
            CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "recycle.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (ok, error) = await service.RestoreAsync(type.Trim().ToLowerInvariant(), id, actorId, ct);
            return ok
                ? Results.NoContent()
                : error == "Item not found in recycle bin."
                    ? ApiResults.NotFound("recycle_item_not_found", error)
                    : ApiResults.BadRequest("restore_error", error ?? "Unable to restore.");
        });

        group.MapDelete("/{type}/{id:guid}", async (
            string type,
            Guid id,
            RecycleBinService service,
            ClaimsPrincipal user,
            CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "recycle.manage")) return ApiResults.Forbidden();
            var (ok, error) = await service.HardDeleteAsync(type.Trim().ToLowerInvariant(), id, ct);
            return ok
                ? Results.NoContent()
                : error == "Item not found in recycle bin."
                    ? ApiResults.NotFound("recycle_item_not_found", error)
                    : ApiResults.BadRequest("hard_delete_error", error ?? "Unable to permanently delete.");
        });

        group.MapPost("/{type}/restore", async (
            string type,
            BulkRecycleRequest request,
            RecycleBinService service,
            ClaimsPrincipal user,
            CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "recycle.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (count, error) = await service.RestoreManyAsync(
                type.Trim().ToLowerInvariant(),
                request.Ids ?? [],
                actorId,
                ct);
            return error is null
                ? Results.Ok(new BulkRecycleResult(count))
                : ApiResults.BadRequest("restore_error", error);
        });

        group.MapPost("/{type}/hard-delete", async (
            string type,
            BulkRecycleRequest request,
            RecycleBinService service,
            ClaimsPrincipal user,
            CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "recycle.manage")) return ApiResults.Forbidden();
            var (count, error) = await service.HardDeleteManyAsync(
                type.Trim().ToLowerInvariant(),
                request.Ids ?? [],
                ct);
            return error is null
                ? Results.Ok(new BulkRecycleResult(count))
                : ApiResults.BadRequest("hard_delete_error", error);
        });

        return app;
    }
}
