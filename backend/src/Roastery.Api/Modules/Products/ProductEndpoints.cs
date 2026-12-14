using System.Security.Claims;
using Roastery.Api.Common;
using Roastery.Api.Modules.Users;

namespace Roastery.Api.Modules.Products;

public static class ProductEndpoints
{
    public static IEndpointRouteBuilder MapProductEndpoints(this IEndpointRouteBuilder app)
    {
        var categories = app.MapGroup("/api/categories").RequireAuthorization();
        categories.MapGet("/", async (ProductService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!CanReadProducts(user)) return ApiResults.Forbidden();
            return Results.Ok(await service.ListCategoriesAsync(ct));
        });
        categories.MapPost("/", async (CreateCategoryRequest request, ProductService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "products.manage")) return ApiResults.Forbidden();
            var (category, error) = await service.CreateCategoryAsync(request, ct);
            return category is null
                ? ApiResults.BadRequest("validation_error", error ?? "Unable to create category.")
                : Results.Created($"/api/categories/{category.Id}", category);
        });
        categories.MapPut("/{id:guid}", async (Guid id, UpdateCategoryRequest request, ProductService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "products.manage")) return ApiResults.Forbidden();
            var (ok, error) = await service.UpdateCategoryAsync(id, request, ct);
            return ok ? Results.NoContent() : ApiResults.BadRequest("validation_error", error ?? "Unable to update category.");
        });

        var products = app.MapGroup("/api/products").RequireAuthorization();
        products.MapGet("/", async (
            string? q,
            string? barcode,
            Guid? categoryId,
            string? kind,
            bool? activeOnly,
            int? page,
            int? pageSize,
            ProductService service,
            ClaimsPrincipal user,
            CancellationToken ct) =>
        {
            if (!CanReadProducts(user)) return ApiResults.Forbidden();
            var result = await service.SearchAsync(
                new ProductSearchQuery(q, barcode, categoryId, kind, activeOnly ?? true, page ?? 1, pageSize ?? 12),
                ct);
            return Results.Ok(result);
        });

        products.MapGet("/barcode/{barcode}", async (string barcode, ProductService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!CanReadProducts(user) && !AuthService.HasPermission(user, "pos.use")) return ApiResults.Forbidden();
            var product = await service.GetByBarcodeAsync(barcode, ct);
            return product is null ? ApiResults.NotFound("product_not_found", "Product not found.") : Results.Ok(product);
        });

        products.MapGet("/{id:guid}", async (Guid id, ProductService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!CanReadProducts(user)) return ApiResults.Forbidden();
            var product = await service.GetAsync(id, ct);
            return product is null ? ApiResults.NotFound("product_not_found", "Product not found.") : Results.Ok(product);
        });

        products.MapPost("/", async (CreateProductRequest request, ProductService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "products.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : (Guid?)null;
            var (product, error) = await service.CreateAsync(request, actorId, ct);
            return product is null
                ? ApiResults.BadRequest("validation_error", error ?? "Unable to create product.")
                : Results.Created($"/api/products/{product.Id}", product);
        });

        products.MapPut("/{id:guid}", async (Guid id, UpdateProductRequest request, ProductService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "products.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (product, error) = await service.UpdateAsync(id, request, actorId, ct);
            if (product is null)
            {
                return error == "Product not found."
                    ? ApiResults.NotFound("product_not_found", error)
                    : ApiResults.BadRequest("validation_error", error ?? "Unable to update product.");
            }

            return Results.Ok(product);
        });

        products.MapDelete("/{id:guid}", async (Guid id, ProductService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "products.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (ok, error) = await service.DeactivateAsync(id, actorId, ct);
            return ok
                ? Results.NoContent()
                : error == "Product not found."
                    ? ApiResults.NotFound("product_not_found", error)
                    : ApiResults.BadRequest("validation_error", error ?? "Unable to delete product.");
        });

        products.MapPost("/bulk-deactivate", async (BulkIdsRequest request, ProductService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!AuthService.HasPermission(user, "products.manage")) return ApiResults.Forbidden();
            var actorId = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) ? actor : (Guid?)null;
            var (count, error) = await service.DeactivateManyAsync(request.Ids ?? [], actorId, ct);
            return error is null
                ? Results.Ok(new BulkDeactivateResult(count))
                : ApiResults.BadRequest("validation_error", error);
        });

        return app;
    }

    private static bool CanReadProducts(ClaimsPrincipal user)
        => AuthService.HasPermission(user, "products.manage")
           || AuthService.HasPermission(user, "inventory.manage")
           || AuthService.HasPermission(user, "pos.use");
}
