namespace Roastery.Api.Modules.Products;

public sealed record ProductCategoryDto(Guid Id, string Name, int SortOrder, bool IsActive);

public sealed record CreateCategoryRequest(string Name, int SortOrder = 0);

public sealed record UpdateCategoryRequest(string Name, int SortOrder, bool IsActive);

public sealed record ProductDto(
    Guid Id,
    string Sku,
    string? Barcode,
    string Name,
    string? Description,
    Guid? CategoryId,
    string? CategoryName,
    string Kind,
    string SoldBy,
    decimal PurchaseCost,
    decimal SellingPrice,
    decimal MinStock,
    string DisplayUnit,
    string? ImagePath,
    bool IsActive,
    decimal QuantityOnHand,
    decimal WeightedAvgCost,
    decimal QuantityOnHandDisplay,
    decimal MinStockDisplay);

public sealed record CreateProductRequest(
    string Sku,
    string? Barcode,
    string Name,
    string? Description,
    Guid? CategoryId,
    string Kind,
    string SoldBy,
    decimal PurchaseCost,
    decimal SellingPrice,
    decimal MinStock,
    string? DisplayUnit,
    string? ImagePath,
    bool IsActive = true);

public sealed record UpdateProductRequest(
    string Sku,
    string? Barcode,
    string Name,
    string? Description,
    Guid? CategoryId,
    string Kind,
    string SoldBy,
    decimal PurchaseCost,
    decimal SellingPrice,
    decimal MinStock,
    string DisplayUnit,
    string? ImagePath,
    bool IsActive);

public sealed record ProductSearchQuery(
    string? Q = null,
    string? Barcode = null,
    Guid? CategoryId = null,
    string? Kind = null,
    bool? ActiveOnly = true,
    int Page = 1,
    int PageSize = 50);

