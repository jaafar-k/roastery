using System.Security.Claims;
using Roastery.Api.Common;
using Roastery.Api.Modules.Users;

namespace Roastery.Api.Modules.Recipes;

public static class RecipeEndpoints
{
    public static IEndpointRouteBuilder MapRecipeEndpoints(this IEndpointRouteBuilder app)
    {
        var recipes = app.MapGroup("/api/recipes").RequireAuthorization();

        recipes.MapGet("/", async (string? q, int? page, int? pageSize, RecipeService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "recipes.manage")) return ApiResults.Forbidden();
            return Results.Ok(await service.ListAsync(q, page, pageSize, ct));
        });

        recipes.MapGet("/{id:guid}", async (Guid id, RecipeService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "recipes.manage")) return ApiResults.Forbidden();
            var recipe = await service.GetAsync(id, ct);
            return recipe is null
                ? ApiResults.NotFound("recipe_not_found", "Recipe not found.")
                : Results.Ok(recipe);
        });

        recipes.MapPost("/", async (CreateRecipeRequest request, RecipeService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "recipes.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : (Guid?)null;
            var (recipe, error) = await service.CreateAsync(request, actorId, ct);
            return recipe is null
                ? ApiResults.BadRequest("validation_error", error ?? "Unable to create recipe.")
                : Results.Created($"/api/recipes/{recipe.Id}", recipe);
        });

        recipes.MapPut("/{id:guid}", async (Guid id, UpdateRecipeRequest request, RecipeService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "recipes.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (recipe, error) = await service.UpdateAsync(id, request, actorId, ct);
            if (recipe is null)
            {
                return error == "Recipe not found."
                    ? ApiResults.NotFound("recipe_not_found", error)
                    : ApiResults.BadRequest("validation_error", error ?? "Unable to update recipe.");
            }

            return Results.Ok(recipe);
        });

        recipes.MapDelete("/{id:guid}", async (Guid id, RecipeService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "recipes.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (ok, error) = await service.DeactivateAsync(id, actorId, ct);
            return ok ? Results.NoContent() : ApiResults.NotFound("recipe_not_found", error ?? "Recipe not found.");
        });

        recipes.MapPost("/bulk-deactivate", async (BulkIdsRequest request, RecipeService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "recipes.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (count, error) = await service.DeactivateManyAsync(request.Ids ?? [], actorId, ct);
            return error is null
                ? Results.Ok(new BulkDeactivateResult(count))
                : ApiResults.BadRequest("validation_error", error);
        });

        var production = app.MapGroup("/api/production").RequireAuthorization();

        production.MapGet("/batches", async (int? page, int? pageSize, ProductionService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "recipes.manage")) return ApiResults.Forbidden();
            return Results.Ok(await service.ListAsync(page, pageSize, ct));
        });

        production.MapPost("/batches", async (ProduceBatchRequest request, ProductionService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "recipes.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : (Guid?)null;
            var (batch, error) = await service.ProduceAsync(request, actorId, ct);
            return batch is null
                ? ApiResults.BadRequest("production_error", error ?? "Unable to produce batch.")
                : Results.Created($"/api/production/batches/{batch.Id}", batch);
        });

        return app;
    }
}
