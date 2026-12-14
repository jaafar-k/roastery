using Dapper;
using Npgsql;
using Roastery.Api.Common;
using Roastery.Api.Infrastructure.Database;

namespace Roastery.Api.Modules.Products;

public sealed class ProductService(IDbConnectionFactory db, ProductRepository products)
{
    private static readonly HashSet<string> Kinds = ["raw_material", "finished", "merchandise"];
    private static readonly HashSet<string> SoldByValues = [Units.SoldByWeight, Units.SoldByPiece];

    public Task<IReadOnlyList<ProductCategoryDto>> ListCategoriesAsync(CancellationToken ct = default)
        => WithConnection(c => products.ListCategoriesAsync(c, ct));

    public async Task<(ProductCategoryDto? Category, string? Error)> CreateCategoryAsync(CreateCategoryRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
        {
            return (null, "Category name is required.");
        }

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            var id = await products.CreateCategoryAsync(connection, tx, request.Name, request.SortOrder, ct);
            await tx.CommitAsync(ct);
            var list = await products.ListCategoriesAsync(connection, ct);
            return (list.First(c => c.Id == id), null);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            return (null, "A category with this name already exists.");
        }
    }

    public async Task<(bool Ok, string? Error)> UpdateCategoryAsync(Guid id, UpdateCategoryRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
        {
            return (false, "Category name is required.");
        }

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        await products.UpdateCategoryAsync(connection, tx, id, request, ct);
        await tx.CommitAsync(ct);
        return (true, null);
    }

    public async Task<PagedResult<ProductDto>> SearchAsync(ProductSearchQuery query, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var (items, total) = await products.SearchAsync(connection, query, ct);
        return new PagedResult<ProductDto>(items, Math.Max(1, query.Page), Math.Clamp(query.PageSize, 1, 200), total);
    }

    public Task<ProductDto?> GetAsync(Guid id, CancellationToken ct = default)
        => WithConnection(c => products.GetByIdAsync(c, id, ct));

    public Task<ProductDto?> GetByBarcodeAsync(string barcode, CancellationToken ct = default)
        => WithConnection(c => products.GetByBarcodeAsync(c, barcode, ct));

    public async Task<(ProductDto? Product, string? Error)> CreateAsync(CreateProductRequest request, Guid? actorId, CancellationToken ct = default)
    {
        var error = Validate(request.Sku, request.Name, request.Kind, request.SoldBy, request.PurchaseCost, request.SellingPrice, request.MinStock, request.DisplayUnit);
        if (error is not null)
        {
            return (null, error);
        }

        var displayUnit = string.IsNullOrWhiteSpace(request.DisplayUnit)
            ? Units.DefaultDisplayUnit(request.SoldBy)
            : request.DisplayUnit!;

        decimal minStockStorage;
        try
        {
            minStockStorage = Units.ToStorageQuantity(request.SoldBy, displayUnit, request.MinStock);
        }
        catch (ArgumentException ex)
        {
            return (null, ex.Message);
        }

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            var id = await products.CreateAsync(connection, tx, request, displayUnit, minStockStorage, actorId, ct);
            await tx.CommitAsync(ct);
            var created = await products.GetByIdAsync(connection, id, ct);
            return (created, null);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            return (null, "SKU or barcode already exists.");
        }
    }

    public async Task<(ProductDto? Product, string? Error)> UpdateAsync(Guid id, UpdateProductRequest request, Guid? actorId, CancellationToken ct = default)
    {
        var error = Validate(request.Sku, request.Name, request.Kind, request.SoldBy, request.PurchaseCost, request.SellingPrice, request.MinStock, request.DisplayUnit);
        if (error is not null)
        {
            return (null, error);
        }

        decimal minStockStorage;
        try
        {
            minStockStorage = Units.ToStorageQuantity(request.SoldBy, request.DisplayUnit, request.MinStock);
        }
        catch (ArgumentException ex)
        {
            return (null, ex.Message);
        }

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var existing = await products.GetByIdAsync(connection, id, ct);
        if (existing is null)
        {
            return (null, "Product not found.");
        }

        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            await products.UpdateAsync(connection, tx, id, request, minStockStorage, actorId, ct);
            await tx.CommitAsync(ct);
            var updated = await products.GetByIdAsync(connection, id, ct);
            return (updated, null);
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            return (null, "SKU or barcode already exists.");
        }
    }

    public async Task<(bool Ok, string? Error)> DeactivateAsync(Guid id, Guid? actorId, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var existing = await products.GetByIdAsync(connection, id, ct);
        if (existing is null) return (false, "Product not found.");

        var request = new UpdateProductRequest(
            existing.Sku,
            existing.Barcode,
            existing.Name,
            existing.Description,
            existing.CategoryId,
            existing.Kind,
            existing.SoldBy,
            existing.PurchaseCost,
            existing.SellingPrice,
            existing.MinStockDisplay,
            existing.DisplayUnit,
            existing.ImagePath,
            IsActive: false);

        var (updated, error) = await UpdateAsync(id, request, actorId, ct);
        return updated is null ? (false, error ?? "Unable to deactivate product.") : (true, null);
    }

    public async Task<(int Deactivated, string? Error)> DeactivateManyAsync(IReadOnlyList<Guid> ids, Guid? actorId, CancellationToken ct = default)
    {
        if (ids.Count == 0) return (0, "No products selected.");
        var unique = ids.Distinct().ToArray();
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var count = await connection.ExecuteAsync(
            new CommandDefinition(
                """
                UPDATE products
                SET is_active = FALSE, updated_at = (NOW() AT TIME ZONE 'utc'), updated_by = @ActorId
                WHERE id = ANY(@Ids) AND is_active = TRUE
                """,
                new { Ids = unique, ActorId = actorId },
                cancellationToken: ct));
        return (count, null);
    }

    private static string? Validate(
        string sku,
        string name,
        string kind,
        string soldBy,
        decimal purchaseCost,
        decimal sellingPrice,
        decimal minStock,
        string? displayUnit)
    {
        if (string.IsNullOrWhiteSpace(sku)) return "SKU is required.";
        if (string.IsNullOrWhiteSpace(name)) return "Name is required.";
        if (!Kinds.Contains(kind)) return "Invalid product kind.";
        if (!SoldByValues.Contains(soldBy)) return "Invalid sold-by value.";
        if (purchaseCost < 0 || sellingPrice < 0 || minStock < 0) return "Costs and stock thresholds cannot be negative.";
        if (!string.IsNullOrWhiteSpace(displayUnit))
        {
            if (soldBy == Units.SoldByPiece && displayUnit != "pcs") return "Piece products must use display unit 'pcs'.";
            if (soldBy == Units.SoldByWeight && displayUnit is not ("g" or "kg")) return "Weight products must use 'g' or 'kg'.";
        }

        return null;
    }

    private async Task<T> WithConnection<T>(Func<NpgsqlConnection, Task<T>> action)
    {
        await using var connection = await db.CreateOpenConnectionAsync();
        return await action(connection);
    }
}
