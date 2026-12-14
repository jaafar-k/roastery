using Dapper;
using Roastery.Api.Common;
using Roastery.Api.Infrastructure.Database;
using Roastery.Api.Modules.Customers;
using Roastery.Api.Modules.Inventory;
using Roastery.Api.Modules.Settings;

namespace Roastery.Api.Modules.Sales;

public sealed class SaleService(
    IDbConnectionFactory db,
    StockLedgerService ledger,
    CustomerService customers,
    AppSettingsService settings)
{
    public async Task<(SaleDto? Sale, string? Error)> CheckoutAsync(CheckoutRequest request, Guid? actorId, CancellationToken ct = default)
    {
        if (request.Items is null || request.Items.Count == 0) return (null, "Cart is empty.");
        if (request.DiscountAmount < 0) return (null, "Discount cannot be negative.");
        if (request.CashPaid < 0) return (null, "Cash paid cannot be negative.");
        if (request.ChargeAccount && request.CustomerId is null) return (null, "Customer is required for account sales.");
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var money = await settings.GetMoneySettingsAsync(connection, ct);
        if (!string.IsNullOrWhiteSpace(request.CashCurrency)
            && !Currencies.IsValid(request.CashCurrency, money.Secondary.Code))
            return (null, $"Cash currency must be USD or {money.Secondary.Code}.");


        if (!string.IsNullOrWhiteSpace(request.IdempotencyKey))
        {
            var existingId = await connection.QuerySingleOrDefaultAsync<Guid?>(
                new CommandDefinition(
                    "SELECT id FROM sales WHERE idempotency_key = @Key",
                    new { Key = request.IdempotencyKey },
                    cancellationToken: ct));
            if (existingId is not null) return (await GetAsync(existingId.Value, ct), null);
        }

        var productIds = request.Items.Select(i => i.ProductId).Distinct().ToArray();
        var products = (await connection.QueryAsync<ProductSaleRow>(
            new CommandDefinition(
                """
                SELECT p.id, p.sku, p.name, p.sold_by AS SoldBy, p.display_unit AS DisplayUnit,
                       p.selling_price AS SellingPrice, COALESCE(s.weighted_avg_cost, 0) AS WeightedAvgCost
                FROM products p
                LEFT JOIN product_stock s ON s.product_id = p.id
                WHERE p.id = ANY(@Ids) AND p.is_active = TRUE
                """,
                new { Ids = productIds },
                cancellationToken: ct))).ToDictionary(p => p.Id);

        if (products.Count != productIds.Length) return (null, "One or more products were not found or are inactive.");

        var lines = new List<(SaleItemRequest Item, ProductSaleRow Product, decimal QtyStorage, decimal UnitPrice, decimal LineTotal)>();
        decimal subtotal = 0;
        foreach (var item in request.Items)
        {
            if (item.QuantityDisplay <= 0) return (null, "Quantities must be greater than zero.");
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

            var unitPrice = item.UnitPrice ?? product.SellingPrice;
            if (unitPrice < 0) return (null, "Unit price cannot be negative.");
            var lineTotal = Math.Round(item.QuantityDisplay * unitPrice, 6, MidpointRounding.AwayFromZero);
            subtotal += lineTotal;
            lines.Add((item, product, qtyStorage, unitPrice, lineTotal));
        }

        if (request.DiscountAmount > subtotal) return (null, "Discount cannot exceed subtotal.");
        var total = subtotal - request.DiscountAmount;

        // Customer pays secondary → convert with sell rate (shop sells USD / accepts LBP).
        var cashCurrency = Currencies.Normalize(request.CashCurrency, money.Secondary.Code);
        var rateUsed = Currencies.IsSecondary(cashCurrency, money.Secondary.Code) ? money.SellRate : (decimal?)null;
        decimal cashTenderedUsd;
        try
        {
            cashTenderedUsd = Fx.ToUsd(request.CashPaid, cashCurrency, money.SellRate, money.Secondary.Code);
        }
        catch (InvalidOperationException ex)
        {
            return (null, ex.Message);
        }

        var cashPaid = Math.Min(cashTenderedUsd, total);
        var onAccount = request.ChargeAccount ? total - cashPaid : 0;
        if (!request.ChargeAccount && cashTenderedUsd < total)
        {
            return (null, "Insufficient payment.");
        }

        var allowNegative = await ledger.GetAllowNegativeAsync(connection, ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            var saleId = await connection.ExecuteScalarAsync<Guid>(
                new CommandDefinition(
                    """
                    INSERT INTO sales (
                        customer_id, status, subtotal, discount_amount, total,
                        amount_paid, amount_on_account, notes, created_by, idempotency_key
                    )
                    VALUES (
                        @CustomerId, 'completed', @Subtotal, @DiscountAmount, @Total,
                        @AmountPaid, @AmountOnAccount, @Notes, @CreatedBy, @IdempotencyKey
                    )
                    RETURNING id
                    """,
                    new
                    {
                        request.CustomerId,
                        Subtotal = subtotal,
                        request.DiscountAmount,
                        Total = total,
                        AmountPaid = cashPaid,
                        AmountOnAccount = onAccount,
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
                        INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, line_total, unit_cost)
                        VALUES (@SaleId, @ProductId, @Quantity, @UnitPrice, @LineTotal, @UnitCost)
                        """,
                        new
                        {
                            SaleId = saleId,
                            ProductId = line.Item.ProductId,
                            Quantity = line.QtyStorage,
                            UnitPrice = line.UnitPrice,
                            LineTotal = line.LineTotal,
                            UnitCost = line.Product.WeightedAvgCost
                        },
                        tx,
                        cancellationToken: ct));

                await ledger.ApplyAsync(
                    connection, tx, line.Item.ProductId, "sale", -line.QtyStorage, null,
                    "sale", saleId, null, actorId, allowNegative, ct);
            }

            if (cashPaid > 0)
            {
                var tendered = Currencies.IsSecondary(cashCurrency, money.Secondary.Code)
                    ? Fx.ToSecondary(cashPaid, money.SellRate, money.Secondary.Decimals, money.Secondary.Rounding)
                    : cashPaid;
                await connection.ExecuteAsync(
                    new CommandDefinition(
                        """
                        INSERT INTO sale_payments (sale_id, method, amount, currency, amount_tendered, exchange_rate, created_by)
                        VALUES (@SaleId, 'cash', @Amount, @Currency, @AmountTendered, @ExchangeRate, @CreatedBy)
                        """,
                        new
                        {
                            SaleId = saleId,
                            Amount = cashPaid,
                            Currency = cashCurrency,
                            AmountTendered = tendered,
                            ExchangeRate = rateUsed,
                            CreatedBy = actorId
                        },
                        tx,
                        cancellationToken: ct));
            }

            if (onAccount > 0 && request.CustomerId is not null)
            {
                await connection.ExecuteAsync(
                    new CommandDefinition(
                        """
                        INSERT INTO sale_payments (sale_id, method, amount, currency, amount_tendered, exchange_rate, created_by)
                        VALUES (@SaleId, 'account', @Amount, 'USD', @Amount, NULL, @CreatedBy)
                        """,
                        new { SaleId = saleId, Amount = onAccount, CreatedBy = actorId },
                        tx,
                        cancellationToken: ct));

                await customers.ApplyBalanceChangeAsync(
                    connection, tx, request.CustomerId.Value, "sale", onAccount, "sale", saleId, null, actorId, ct);
            }

            await tx.CommitAsync(ct);
            return (await GetAsync(saleId, ct), null);
        }
        catch (InvalidOperationException ex)
        {
            await tx.RollbackAsync(ct);
            return (null, ex.Message);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<(SaleDto? Sale, string? Error)> CancelAsync(Guid saleId, string? reason, Guid? actorId, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var sale = await connection.QuerySingleOrDefaultAsync<SaleHeaderRow>(
            new CommandDefinition(
                """
                SELECT id, customer_id AS CustomerId, status, amount_on_account AS AmountOnAccount
                FROM sales WHERE id = @Id
                """,
                new { Id = saleId },
                cancellationToken: ct));
        if (sale is null) return (null, "Sale not found.");
        if (sale.Status == "cancelled") return (await GetAsync(saleId, ct), null);

        var items = (await connection.QueryAsync<SaleItemCancelRow>(
            new CommandDefinition(
                "SELECT product_id AS ProductId, quantity, unit_cost AS UnitCost FROM sale_items WHERE sale_id = @Id",
                new { Id = saleId },
                cancellationToken: ct))).AsList();

        var allowNegative = await ledger.GetAllowNegativeAsync(connection, ct);
        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            foreach (var item in items)
            {
                await ledger.ApplyAsync(
                    connection, tx, item.ProductId, "sale_reversal", item.Quantity, item.UnitCost,
                    "sale", saleId, "Sale cancellation", actorId, allowNegative, ct);
            }

            if (sale.AmountOnAccount > 0 && sale.CustomerId is not null)
            {
                await customers.ApplyBalanceChangeAsync(
                    connection, tx, sale.CustomerId.Value, "sale_reversal", -sale.AmountOnAccount,
                    "sale", saleId, "Sale cancellation", actorId, ct);
            }

            await connection.ExecuteAsync(
                new CommandDefinition(
                    """
                    UPDATE sales
                    SET status = 'cancelled',
                        cancelled_at = (NOW() AT TIME ZONE 'utc'),
                        cancelled_by = @ActorId,
                        cancel_reason = @Reason
                    WHERE id = @Id
                    """,
                    new { Id = saleId, ActorId = actorId, Reason = reason },
                    tx,
                    cancellationToken: ct));

            await tx.CommitAsync(ct);
            return (await GetAsync(saleId, ct), null);
        }
        catch (InvalidOperationException ex)
        {
            await tx.RollbackAsync(ct);
            return (null, ex.Message);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<SaleDto?> GetAsync(Guid id, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var header = await connection.QuerySingleOrDefaultAsync<SaleGetRow>(
            new CommandDefinition(
                """
                SELECT s.id, s.customer_id AS CustomerId, c.name AS CustomerName, s.status,
                       s.subtotal, s.discount_amount AS DiscountAmount, s.total,
                       s.amount_paid AS AmountPaid, s.amount_on_account AS AmountOnAccount,
                       s.notes, s.sold_at AS SoldAt
                FROM sales s
                LEFT JOIN customers c ON c.id = s.customer_id
                WHERE s.id = @Id
                """,
                new { Id = id },
                cancellationToken: ct));
        if (header is null) return null;

        var items = await connection.QueryAsync<SaleItemGetRow>(
            new CommandDefinition(
                """
                SELECT i.id, i.product_id AS ProductId, p.sku AS ProductSku, p.name AS ProductName,
                       i.quantity, i.unit_price AS UnitPrice, i.line_total AS LineTotal,
                       p.display_unit AS DisplayUnit, p.sold_by AS SoldBy
                FROM sale_items i
                INNER JOIN products p ON p.id = i.product_id
                WHERE i.sale_id = @Id
                ORDER BY p.name
                """,
                new { Id = id },
                cancellationToken: ct));

        var payments = await connection.QueryAsync<SalePaymentDto>(
            new CommandDefinition(
                """
                SELECT id, method, amount,
                       currency AS Currency,
                       amount_tendered AS AmountTendered,
                       exchange_rate AS ExchangeRate,
                       paid_at AS PaidAt
                FROM sale_payments
                WHERE sale_id = @Id
                ORDER BY paid_at
                """,
                new { Id = id },
                cancellationToken: ct));

        return MapSale(
            header,
            items.Select(i => new SaleItemDto(
                i.Id, i.ProductId, i.ProductSku, i.ProductName,
                i.Quantity, Units.ToDisplayQuantity(i.SoldBy, i.DisplayUnit, i.Quantity),
                i.UnitPrice, i.LineTotal, i.DisplayUnit)).ToList(),
            payments.AsList());
    }

    public async Task<PagedResult<SaleDto>> ListAsync(
        string? q,
        Guid? customerId,
        string? paymentStatus,
        int? page,
        int? pageSize,
        CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var (p, size, offset) = Paging.Normalize(page, pageSize);
        var status = paymentStatus?.Trim().ToLowerInvariant();
        if (status is not null and not (SalePaymentStatuses.Paid or SalePaymentStatuses.Partial or SalePaymentStatuses.Unpaid))
        {
            status = null;
        }

        var args = new
        {
            Q = q,
            Pattern = $"%{q?.Trim()}%",
            CustomerId = customerId,
            PaymentStatus = status,
            Limit = size,
            Offset = offset,
        };

        var where = """
            WHERE s.status = 'completed'
              AND (@CustomerId IS NULL OR s.customer_id = @CustomerId)
              AND (
                @Q IS NULL OR @Q = ''
                OR COALESCE(c.name, '') ILIKE @Pattern
                OR COALESCE(s.notes, '') ILIKE @Pattern
              )
              AND (
                @PaymentStatus IS NULL
                OR (@PaymentStatus = 'paid' AND s.amount_on_account <= 0)
                OR (@PaymentStatus = 'unpaid' AND s.amount_paid <= 0 AND s.amount_on_account > 0)
                OR (@PaymentStatus = 'partial' AND s.amount_paid > 0 AND s.amount_on_account > 0)
              )
            """;

        var total = await connection.ExecuteScalarAsync<int>(
            new CommandDefinition(
                $"""
                SELECT COUNT(*)::int
                FROM sales s
                LEFT JOIN customers c ON c.id = s.customer_id
                {where}
                """,
                args,
                cancellationToken: ct));

        var rows = await connection.QueryAsync<SaleGetRow>(
            new CommandDefinition(
                $"""
                SELECT s.id, s.customer_id AS CustomerId, c.name AS CustomerName, s.status,
                       s.subtotal, s.discount_amount AS DiscountAmount, s.total,
                       s.amount_paid AS AmountPaid, s.amount_on_account AS AmountOnAccount,
                       s.notes, s.sold_at AS SoldAt
                FROM sales s
                LEFT JOIN customers c ON c.id = s.customer_id
                {where}
                ORDER BY s.sold_at DESC
                LIMIT @Limit OFFSET @Offset
                """,
                args,
                cancellationToken: ct));

        var items = rows.Select(h => MapSale(h, Array.Empty<SaleItemDto>(), Array.Empty<SalePaymentDto>())).ToList();
        return new PagedResult<SaleDto>(items, p, size, total);
    }

    private static SaleDto MapSale(
        SaleGetRow h,
        IReadOnlyList<SaleItemDto> items,
        IReadOnlyList<SalePaymentDto> payments) =>
        new(
            h.Id,
            h.CustomerId,
            h.CustomerName,
            h.Status,
            SalePaymentStatuses.FromAmounts(h.AmountPaid, h.AmountOnAccount),
            h.Subtotal,
            h.DiscountAmount,
            h.Total,
            h.AmountPaid,
            h.AmountOnAccount,
            h.AmountOnAccount,
            h.Notes,
            h.SoldAt,
            items,
            payments);

    private sealed class ProductSaleRow
    {
        public Guid Id { get; init; }
        public string Sku { get; init; } = "";
        public string Name { get; init; } = "";
        public string SoldBy { get; init; } = "";
        public string DisplayUnit { get; init; } = "";
        public decimal SellingPrice { get; init; }
        public decimal WeightedAvgCost { get; init; }
    }

    private sealed class SaleHeaderRow
    {
        public Guid Id { get; init; }
        public Guid? CustomerId { get; init; }
        public string Status { get; init; } = "";
        public decimal AmountOnAccount { get; init; }
    }

    private sealed class SaleItemCancelRow
    {
        public Guid ProductId { get; init; }
        public decimal Quantity { get; init; }
        public decimal UnitCost { get; init; }
    }

    private sealed class SaleGetRow
    {
        public Guid Id { get; init; }
        public Guid? CustomerId { get; init; }
        public string? CustomerName { get; init; }
        public string Status { get; init; } = "";
        public decimal Subtotal { get; init; }
        public decimal DiscountAmount { get; init; }
        public decimal Total { get; init; }
        public decimal AmountPaid { get; init; }
        public decimal AmountOnAccount { get; init; }
        public string? Notes { get; init; }
        public DateTimeOffset SoldAt { get; init; }
    }

    private sealed class SaleItemGetRow
    {
        public Guid Id { get; init; }
        public Guid ProductId { get; init; }
        public string ProductSku { get; init; } = "";
        public string ProductName { get; init; } = "";
        public decimal Quantity { get; init; }
        public decimal UnitPrice { get; init; }
        public decimal LineTotal { get; init; }
        public string DisplayUnit { get; init; } = "";
        public string SoldBy { get; init; } = "";
    }
}
