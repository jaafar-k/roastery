using Dapper;
using Roastery.Api.Common;
using Roastery.Api.Infrastructure.Database;
using Roastery.Api.Modules.Inventory;
using Roastery.Api.Modules.Settings;
using Roastery.Api.Modules.Suppliers;

namespace Roastery.Api.Modules.Purchases;

public sealed class PurchaseService(
    IDbConnectionFactory db,
    StockLedgerService ledger,
    SupplierService suppliers,
    AppSettingsService settings)
{
    public async Task<(PurchaseDto? Purchase, string? Error)> ReceiveAsync(
        CreatePurchaseRequest request,
        Guid? actorId,
        CancellationToken ct = default)
    {
        if (request.Items is null || request.Items.Count == 0)
        {
            return (null, "At least one purchase item is required.");
        }

        if (request.AmountPaid < 0)
        {
            return (null, "Amount paid cannot be negative.");
        }

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var money = await settings.GetMoneySettingsAsync(connection, ct);
        if (!string.IsNullOrWhiteSpace(request.PaymentCurrency)
            && !Currencies.IsValid(request.PaymentCurrency, money.Secondary.Code))
            return (null, $"Payment currency must be USD or {money.Secondary.Code}.");


        if (!string.IsNullOrWhiteSpace(request.IdempotencyKey))
        {
            var existingId = await connection.QuerySingleOrDefaultAsync<Guid?>(
                new CommandDefinition(
                    "SELECT id FROM purchases WHERE idempotency_key = @Key",
                    new { Key = request.IdempotencyKey },
                    cancellationToken: ct));
            if (existingId is not null)
            {
                var existing = await GetAsync(existingId.Value, ct);
                return (existing, null);
            }
        }

        var productIds = request.Items.Select(i => i.ProductId).Distinct().ToArray();
        var products = (await connection.QueryAsync<ProductUnitRow>(
            new CommandDefinition(
                """
                SELECT id, sku, name, sold_by AS SoldBy, display_unit AS DisplayUnit
                FROM products
                WHERE id = ANY(@Ids) AND is_active = TRUE
                """,
                new { Ids = productIds },
                cancellationToken: ct))).ToDictionary(p => p.Id);

        if (products.Count != productIds.Length)
        {
            return (null, "One or more products were not found or are inactive.");
        }

        var lines = new List<(PurchaseItemRequest Item, ProductUnitRow Product, decimal QtyStorage, decimal LineTotal)>();
        decimal subtotal = 0;
        foreach (var item in request.Items)
        {
            if (item.QuantityDisplay <= 0) return (null, "Item quantities must be greater than zero.");
            if (item.UnitCost < 0) return (null, "Unit cost cannot be negative.");
            var product = products[item.ProductId];
            decimal qtyStorage;
            try
            {
                qtyStorage = Units.ToStorageQuantity(product.SoldBy, product.DisplayUnit, item.QuantityDisplay);
            }
            catch (ArgumentException ex)
            {
                return (null, ex.Message);
            }

            var lineTotal = Math.Round(item.QuantityDisplay * item.UnitCost, 6, MidpointRounding.AwayFromZero);
            subtotal += lineTotal;
            lines.Add((item, product, qtyStorage, lineTotal));
        }

        // Paying suppliers in secondary → convert with buy rate.
        var payCurrency = Currencies.Normalize(request.PaymentCurrency, money.Secondary.Code);
        decimal amountPaidUsd;
        try
        {
            amountPaidUsd = Fx.ToUsd(request.AmountPaid, payCurrency, money.BuyRate, money.Secondary.Code);
        }
        catch (InvalidOperationException ex)
        {
            return (null, ex.Message);
        }

        if (amountPaidUsd > subtotal)
        {
            return (null, "Amount paid cannot exceed purchase total.");
        }

        var rateUsed = Currencies.IsSecondary(payCurrency, money.Secondary.Code) ? money.BuyRate : (decimal?)null;
        var allowNegative = await ledger.GetAllowNegativeAsync(connection, ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            var purchaseId = await connection.ExecuteScalarAsync<Guid>(
                new CommandDefinition(
                    """
                    INSERT INTO purchases (
                        supplier_id, invoice_number, status, subtotal, total, amount_paid, notes, created_by, idempotency_key
                    )
                    VALUES (
                        @SupplierId, @InvoiceNumber, 'received', @Subtotal, @Subtotal, @AmountPaid, @Notes, @CreatedBy, @IdempotencyKey
                    )
                    RETURNING id
                    """,
                    new
                    {
                        request.SupplierId,
                        request.InvoiceNumber,
                        Subtotal = subtotal,
                        AmountPaid = amountPaidUsd,
                        request.Notes,
                        CreatedBy = actorId,
                        IdempotencyKey = string.IsNullOrWhiteSpace(request.IdempotencyKey) ? null : request.IdempotencyKey
                    },
                    tx,
                    cancellationToken: ct));

            foreach (var line in lines)
            {
                await connection.ExecuteAsync(
                    new CommandDefinition(
                        """
                        INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, line_total)
                        VALUES (@PurchaseId, @ProductId, @Quantity, @UnitCost, @LineTotal)
                        """,
                        new
                        {
                            PurchaseId = purchaseId,
                            ProductId = line.Item.ProductId,
                            Quantity = line.QtyStorage,
                            line.Item.UnitCost,
                            LineTotal = line.LineTotal
                        },
                        tx,
                        cancellationToken: ct));

                // Ledger WAC is per storage unit ($/g or $/pc)
                var storageUnitCost = Units.ToStorageUnitCost(
                    line.Product.SoldBy, line.Product.DisplayUnit, line.Item.UnitCost);

                await ledger.ApplyAsync(
                    connection,
                    tx,
                    line.Item.ProductId,
                    "purchase",
                    line.QtyStorage,
                    storageUnitCost,
                    "purchase",
                    purchaseId,
                    null,
                    actorId,
                    allowNegative,
                    ct);
            }

            // Supplier balance increases by unpaid amount (what we owe) — USD.
            var unpaid = subtotal - amountPaidUsd;
            if (unpaid > 0)
            {
                await suppliers.ApplyBalanceChangeAsync(
                    connection, tx, request.SupplierId, "purchase", unpaid, "purchase", purchaseId, null, actorId, ct);
            }

            if (amountPaidUsd > 0)
            {
                var tendered = Currencies.IsSecondary(payCurrency, money.Secondary.Code)
                    ? Fx.ToSecondary(amountPaidUsd, money.BuyRate, money.Secondary.Decimals, money.Secondary.Rounding)
                    : amountPaidUsd;
                await connection.ExecuteAsync(
                    new CommandDefinition(
                        """
                        INSERT INTO purchase_payments (purchase_id, amount, method, currency, amount_tendered, exchange_rate, created_by)
                        VALUES (@PurchaseId, @Amount, 'cash', @Currency, @AmountTendered, @ExchangeRate, @CreatedBy)
                        """,
                        new
                        {
                            PurchaseId = purchaseId,
                            Amount = amountPaidUsd,
                            Currency = payCurrency,
                            AmountTendered = tendered,
                            ExchangeRate = rateUsed,
                            CreatedBy = actorId
                        },
                        tx,
                        cancellationToken: ct));
            }

            await tx.CommitAsync(ct);
            var created = await GetAsync(purchaseId, ct);
            return (created, null);
        }
        catch (Exception)
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<PurchaseDto?> GetAsync(Guid id, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        const string headerSql = """
            SELECT p.id, p.supplier_id AS SupplierId, s.name AS SupplierName,
                   p.invoice_number AS InvoiceNumber, p.status,
                   p.subtotal, p.total, p.amount_paid AS AmountPaid,
                   p.notes, p.purchased_at AS PurchasedAt
            FROM purchases p
            INNER JOIN suppliers s ON s.id = p.supplier_id
            WHERE p.id = @Id
            """;
        var header = await connection.QuerySingleOrDefaultAsync<PurchaseHeaderRow>(
            new CommandDefinition(headerSql, new { Id = id }, cancellationToken: ct));
        if (header is null) return null;

        const string itemsSql = """
            SELECT i.id, i.product_id AS ProductId, pr.sku AS ProductSku, pr.name AS ProductName,
                   i.quantity, i.unit_cost AS UnitCost, i.line_total AS LineTotal,
                   pr.display_unit AS DisplayUnit, pr.sold_by AS SoldBy
            FROM purchase_items i
            INNER JOIN products pr ON pr.id = i.product_id
            WHERE i.purchase_id = @Id
            ORDER BY pr.name
            """;
        var itemRows = await connection.QueryAsync<PurchaseItemRow>(
            new CommandDefinition(itemsSql, new { Id = id }, cancellationToken: ct));

        var items = itemRows.Select(i => new PurchaseItemDto(
            i.Id,
            i.ProductId,
            i.ProductSku,
            i.ProductName,
            i.Quantity,
            Units.ToDisplayQuantity(i.SoldBy, i.DisplayUnit, i.Quantity),
            i.UnitCost,
            i.LineTotal,
            i.DisplayUnit)).ToList();

        return new PurchaseDto(
            header.Id,
            header.SupplierId,
            header.SupplierName,
            header.InvoiceNumber,
            header.Status,
            header.Subtotal,
            header.Total,
            header.AmountPaid,
            header.Total - header.AmountPaid,
            header.Notes,
            header.PurchasedAt,
            items);
    }

    public async Task<PagedResult<PurchaseDto>> ListAsync(string? q, int? page, int? pageSize, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var (p, size, offset) = Paging.Normalize(page, pageSize);
        var args = new { Q = q, Pattern = $"%{q?.Trim()}%", Limit = size, Offset = offset };
        const string where = """
            WHERE (
              @Q IS NULL OR @Q = ''
              OR s.name ILIKE @Pattern
              OR COALESCE(p.invoice_number, '') ILIKE @Pattern
              OR p.status ILIKE @Pattern
            )
            """;
        var total = await connection.ExecuteScalarAsync<int>(
            new CommandDefinition(
                $"""
                SELECT COUNT(*)::int
                FROM purchases p
                INNER JOIN suppliers s ON s.id = p.supplier_id
                {where}
                """,
                args,
                cancellationToken: ct));
        var headers = await connection.QueryAsync<PurchaseHeaderRow>(
            new CommandDefinition(
                $"""
                SELECT p.id, p.supplier_id AS SupplierId, s.name AS SupplierName,
                       p.invoice_number AS InvoiceNumber, p.status,
                       p.subtotal, p.total, p.amount_paid AS AmountPaid,
                       p.notes, p.purchased_at AS PurchasedAt
                FROM purchases p
                INNER JOIN suppliers s ON s.id = p.supplier_id
                {where}
                ORDER BY p.purchased_at DESC
                LIMIT @Limit OFFSET @Offset
                """,
                args,
                cancellationToken: ct));

        var items = headers.Select(h => new PurchaseDto(
            h.Id, h.SupplierId, h.SupplierName, h.InvoiceNumber, h.Status,
            h.Subtotal, h.Total, h.AmountPaid, h.Total - h.AmountPaid, h.Notes, h.PurchasedAt,
            Array.Empty<PurchaseItemDto>())).ToList();
        return new PagedResult<PurchaseDto>(items, p, size, total);
    }

    private sealed class ProductUnitRow
    {
        public Guid Id { get; init; }
        public string Sku { get; init; } = "";
        public string Name { get; init; } = "";
        public string SoldBy { get; init; } = "";
        public string DisplayUnit { get; init; } = "";
    }

    private sealed class PurchaseHeaderRow
    {
        public Guid Id { get; init; }
        public Guid SupplierId { get; init; }
        public string SupplierName { get; init; } = "";
        public string? InvoiceNumber { get; init; }
        public string Status { get; init; } = "";
        public decimal Subtotal { get; init; }
        public decimal Total { get; init; }
        public decimal AmountPaid { get; init; }
        public string? Notes { get; init; }
        public DateTimeOffset PurchasedAt { get; init; }
    }

    private sealed class PurchaseItemRow
    {
        public Guid Id { get; init; }
        public Guid ProductId { get; init; }
        public string ProductSku { get; init; } = "";
        public string ProductName { get; init; } = "";
        public decimal Quantity { get; init; }
        public decimal UnitCost { get; init; }
        public decimal LineTotal { get; init; }
        public string DisplayUnit { get; init; } = "";
        public string SoldBy { get; init; } = "";
    }
}
