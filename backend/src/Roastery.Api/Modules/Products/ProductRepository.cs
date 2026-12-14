using System.Data;
using System.Text;
using Dapper;
using Roastery.Api.Common;

namespace Roastery.Api.Modules.Products;

public sealed class ProductRepository
{
    public async Task<IReadOnlyList<ProductCategoryDto>> ListCategoriesAsync(IDbConnection connection, CancellationToken ct = default)
    {
        const string sql = """
            SELECT id, name, sort_order AS SortOrder, is_active AS IsActive
            FROM product_categories
            ORDER BY sort_order, name
            """;
        var rows = await connection.QueryAsync<ProductCategoryDto>(new CommandDefinition(sql, cancellationToken: ct));
        return rows.AsList();
    }

    public async Task<Guid> CreateCategoryAsync(IDbConnection connection, IDbTransaction tx, string name, int sortOrder, CancellationToken ct)
    {
        const string sql = """
            INSERT INTO product_categories (name, sort_order)
            VALUES (@Name, @SortOrder)
            RETURNING id
            """;
        return await connection.ExecuteScalarAsync<Guid>(
            new CommandDefinition(sql, new { Name = name.Trim(), SortOrder = sortOrder }, tx, cancellationToken: ct));
    }

    public async Task UpdateCategoryAsync(IDbConnection connection, IDbTransaction tx, Guid id, UpdateCategoryRequest request, CancellationToken ct)
    {
        const string sql = """
            UPDATE product_categories
            SET name = @Name, sort_order = @SortOrder, is_active = @IsActive,
                updated_at = (NOW() AT TIME ZONE 'utc')
            WHERE id = @Id
            """;
        await connection.ExecuteAsync(
            new CommandDefinition(
                sql,
                new { Id = id, Name = request.Name.Trim(), request.SortOrder, request.IsActive },
                tx,
                cancellationToken: ct));
    }

    public async Task<(IReadOnlyList<ProductDto> Items, int Total)> SearchAsync(
        IDbConnection connection,
        ProductSearchQuery query,
        CancellationToken ct = default)
    {
        var page = Math.Max(1, query.Page);
        var pageSize = Math.Clamp(query.PageSize, 1, 200);
        var offset = (page - 1) * pageSize;

        var where = new StringBuilder("WHERE 1=1");
        var args = new DynamicParameters();
        args.Add("Limit", pageSize);
        args.Add("Offset", offset);

        if (query.ActiveOnly != false)
        {
            where.Append(" AND p.is_active = TRUE");
        }

        if (!string.IsNullOrWhiteSpace(query.Barcode))
        {
            where.Append(" AND p.barcode = @Barcode");
            args.Add("Barcode", query.Barcode.Trim());
        }

        if (!string.IsNullOrWhiteSpace(query.Q))
        {
            where.Append(" AND (p.name ILIKE @Q OR p.sku ILIKE @Q OR COALESCE(p.barcode, '') ILIKE @Q)");
            args.Add("Q", $"%{query.Q.Trim()}%");
        }

        if (query.CategoryId is not null)
        {
            where.Append(" AND p.category_id = @CategoryId");
            args.Add("CategoryId", query.CategoryId);
        }

        if (!string.IsNullOrWhiteSpace(query.Kind))
        {
            where.Append(" AND p.kind = @Kind");
            args.Add("Kind", query.Kind);
        }

        var sql = $"""
            SELECT COUNT(*)::int
            FROM products p
            {where};

            SELECT p.id, p.sku, p.barcode, p.name, p.description,
                   p.category_id AS CategoryId, c.name AS CategoryName,
                   p.kind, p.sold_by AS SoldBy,
                   p.purchase_cost AS PurchaseCost, p.selling_price AS SellingPrice,
                   p.min_stock AS MinStock, p.display_unit AS DisplayUnit,
                   p.image_path AS ImagePath, p.is_active AS IsActive,
                   COALESCE(s.quantity_on_hand, 0) AS QuantityOnHand,
                   COALESCE(s.weighted_avg_cost, 0) AS WeightedAvgCost
            FROM products p
            LEFT JOIN product_categories c ON c.id = p.category_id
            LEFT JOIN product_stock s ON s.product_id = p.id
            {where}
            ORDER BY p.name
            LIMIT @Limit OFFSET @Offset
            """;

        await using var multi = await connection.QueryMultipleAsync(new CommandDefinition(sql, args, cancellationToken: ct));
        var total = await multi.ReadSingleAsync<int>();
        var rows = (await multi.ReadAsync<ProductRow>()).AsList();

        var items = rows.Select(MapDto).ToList();
        return (items, total);
    }

    public async Task<ProductDto?> GetByIdAsync(IDbConnection connection, Guid id, CancellationToken ct = default)
    {
        const string sql = """
            SELECT p.id, p.sku, p.barcode, p.name, p.description,
                   p.category_id AS CategoryId, c.name AS CategoryName,
                   p.kind, p.sold_by AS SoldBy,
                   p.purchase_cost AS PurchaseCost, p.selling_price AS SellingPrice,
                   p.min_stock AS MinStock, p.display_unit AS DisplayUnit,
                   p.image_path AS ImagePath, p.is_active AS IsActive,
                   COALESCE(s.quantity_on_hand, 0) AS QuantityOnHand,
                   COALESCE(s.weighted_avg_cost, 0) AS WeightedAvgCost
            FROM products p
            LEFT JOIN product_categories c ON c.id = p.category_id
            LEFT JOIN product_stock s ON s.product_id = p.id
            WHERE p.id = @Id
            """;
        var row = await connection.QuerySingleOrDefaultAsync<ProductRow>(
            new CommandDefinition(sql, new { Id = id }, cancellationToken: ct));
        return row is null ? null : MapDto(row);
    }

    public async Task<ProductDto?> GetByBarcodeAsync(IDbConnection connection, string barcode, CancellationToken ct = default)
    {
        const string sql = """
            SELECT p.id, p.sku, p.barcode, p.name, p.description,
                   p.category_id AS CategoryId, c.name AS CategoryName,
                   p.kind, p.sold_by AS SoldBy,
                   p.purchase_cost AS PurchaseCost, p.selling_price AS SellingPrice,
                   p.min_stock AS MinStock, p.display_unit AS DisplayUnit,
                   p.image_path AS ImagePath, p.is_active AS IsActive,
                   COALESCE(s.quantity_on_hand, 0) AS QuantityOnHand,
                   COALESCE(s.weighted_avg_cost, 0) AS WeightedAvgCost
            FROM products p
            LEFT JOIN product_categories c ON c.id = p.category_id
            LEFT JOIN product_stock s ON s.product_id = p.id
            WHERE p.barcode = @Barcode AND p.is_active = TRUE
            """;
        var row = await connection.QuerySingleOrDefaultAsync<ProductRow>(
            new CommandDefinition(sql, new { Barcode = barcode.Trim() }, cancellationToken: ct));
        return row is null ? null : MapDto(row);
    }

    public async Task<Guid> CreateAsync(
        IDbConnection connection,
        IDbTransaction tx,
        CreateProductRequest request,
        string displayUnit,
        decimal minStockStorage,
        Guid? actorId,
        CancellationToken ct)
    {
        const string sql = """
            INSERT INTO products (
                sku, barcode, name, description, category_id, kind, sold_by,
                purchase_cost, selling_price, min_stock, display_unit, image_path, is_active,
                created_by, updated_by
            )
            VALUES (
                @Sku, @Barcode, @Name, @Description, @CategoryId, @Kind, @SoldBy,
                @PurchaseCost, @SellingPrice, @MinStock, @DisplayUnit, @ImagePath, @IsActive,
                @ActorId, @ActorId
            )
            RETURNING id
            """;

        var id = await connection.ExecuteScalarAsync<Guid>(
            new CommandDefinition(
                sql,
                new
                {
                    Sku = request.Sku.Trim(),
                    Barcode = string.IsNullOrWhiteSpace(request.Barcode) ? null : request.Barcode.Trim(),
                    Name = request.Name.Trim(),
                    Description = request.Description,
                    request.CategoryId,
                    request.Kind,
                    request.SoldBy,
                    request.PurchaseCost,
                    request.SellingPrice,
                    MinStock = minStockStorage,
                    DisplayUnit = displayUnit,
                    request.ImagePath,
                    request.IsActive,
                    ActorId = actorId
                },
                tx,
                cancellationToken: ct));

        // purchase_cost is $/display-unit; ledger WAC is $/storage-unit ($/g for kg products)
        var storageUnitCost = Units.ToStorageUnitCost(request.SoldBy, displayUnit, request.PurchaseCost);
        await connection.ExecuteAsync(
            new CommandDefinition(
                """
                INSERT INTO product_stock (product_id, quantity_on_hand, weighted_avg_cost)
                VALUES (@Id, 0, @Cost)
                """,
                new { Id = id, Cost = storageUnitCost },
                tx,
                cancellationToken: ct));

        return id;
    }

    public async Task UpdateAsync(
        IDbConnection connection,
        IDbTransaction tx,
        Guid id,
        UpdateProductRequest request,
        decimal minStockStorage,
        Guid? actorId,
        CancellationToken ct)
    {
        const string sql = """
            UPDATE products
            SET sku = @Sku,
                barcode = @Barcode,
                name = @Name,
                description = @Description,
                category_id = @CategoryId,
                kind = @Kind,
                sold_by = @SoldBy,
                purchase_cost = @PurchaseCost,
                selling_price = @SellingPrice,
                min_stock = @MinStock,
                display_unit = @DisplayUnit,
                image_path = @ImagePath,
                is_active = @IsActive,
                updated_at = (NOW() AT TIME ZONE 'utc'),
                updated_by = @ActorId
            WHERE id = @Id
            """;

        await connection.ExecuteAsync(
            new CommandDefinition(
                sql,
                new
                {
                    Id = id,
                    Sku = request.Sku.Trim(),
                    Barcode = string.IsNullOrWhiteSpace(request.Barcode) ? null : request.Barcode.Trim(),
                    Name = request.Name.Trim(),
                    request.Description,
                    request.CategoryId,
                    request.Kind,
                    request.SoldBy,
                    request.PurchaseCost,
                    request.SellingPrice,
                    MinStock = minStockStorage,
                    request.DisplayUnit,
                    request.ImagePath,
                    request.IsActive,
                    ActorId = actorId
                },
                tx,
                cancellationToken: ct));

        // Keep empty-stock WAC aligned with catalog purchase cost (display → storage)
        var storageUnitCost = Units.ToStorageUnitCost(request.SoldBy, request.DisplayUnit, request.PurchaseCost);
        await connection.ExecuteAsync(
            new CommandDefinition(
                """
                UPDATE product_stock
                SET weighted_avg_cost = @Cost,
                    updated_at = (NOW() AT TIME ZONE 'utc')
                WHERE product_id = @Id
                  AND quantity_on_hand = 0
                """,
                new { Id = id, Cost = storageUnitCost },
                tx,
                cancellationToken: ct));
    }

    private static ProductDto MapDto(ProductRow row)
    {
        return new ProductDto(
            row.Id,
            row.Sku,
            row.Barcode,
            row.Name,
            row.Description,
            row.CategoryId,
            row.CategoryName,
            row.Kind,
            row.SoldBy,
            row.PurchaseCost,
            row.SellingPrice,
            row.MinStock,
            row.DisplayUnit,
            row.ImagePath,
            row.IsActive,
            row.QuantityOnHand,
            Units.ToDisplayUnitCost(row.SoldBy, row.DisplayUnit, row.WeightedAvgCost),
            Units.ToDisplayQuantity(row.SoldBy, row.DisplayUnit, row.QuantityOnHand),
            Units.ToDisplayQuantity(row.SoldBy, row.DisplayUnit, row.MinStock));
    }

    private sealed class ProductRow
    {
        public Guid Id { get; init; }
        public string Sku { get; init; } = "";
        public string? Barcode { get; init; }
        public string Name { get; init; } = "";
        public string? Description { get; init; }
        public Guid? CategoryId { get; init; }
        public string? CategoryName { get; init; }
        public string Kind { get; init; } = "";
        public string SoldBy { get; init; } = "";
        public decimal PurchaseCost { get; init; }
        public decimal SellingPrice { get; init; }
        public decimal MinStock { get; init; }
        public string DisplayUnit { get; init; } = "";
        public string? ImagePath { get; init; }
        public bool IsActive { get; init; }
        public decimal QuantityOnHand { get; init; }
        public decimal WeightedAvgCost { get; init; }
    }
}
