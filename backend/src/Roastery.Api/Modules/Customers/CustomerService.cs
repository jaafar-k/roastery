using System.Data;
using Dapper;
using Roastery.Api.Common;
using Roastery.Api.Infrastructure.Database;
using Roastery.Api.Modules.Settings;

namespace Roastery.Api.Modules.Customers;

public sealed class CustomerService(IDbConnectionFactory db, AppSettingsService settings)
{
    public async Task<PagedResult<CustomerDto>> SearchAsync(
        string? q,
        bool? owedOnly,
        int? page,
        int? pageSize,
        CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var (p, size, offset) = Paging.Normalize(page, pageSize);
        var args = new { Q = q, Pattern = $"%{q?.Trim()}%", OwedOnly = owedOnly == true, Limit = size, Offset = offset };
        const string where = """
            WHERE is_active = TRUE
              AND (
                @Q IS NULL OR @Q = ''
                OR name ILIKE @Pattern
                OR COALESCE(phone, '') ILIKE @Pattern
              )
              AND (@OwedOnly = FALSE OR balance > 0)
            """;
        var total = await connection.ExecuteScalarAsync<int>(
            new CommandDefinition($"SELECT COUNT(*)::int FROM customers {where}", args, cancellationToken: ct));
        // Owed list: highest balance first; otherwise alphabetical.
        var orderBy = owedOnly == true ? "balance DESC, name" : "name";
        var rows = await connection.QueryAsync<CustomerDto>(
            new CommandDefinition(
                $"""
                SELECT id, name, phone, email, notes, balance, is_active AS IsActive
                FROM customers
                {where}
                ORDER BY {orderBy}
                LIMIT @Limit OFFSET @Offset
                """,
                args,
                cancellationToken: ct));
        return new PagedResult<CustomerDto>(rows.AsList(), p, size, total);
    }

    public async Task<CustomerDto?> GetAsync(Guid id, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        return await connection.QuerySingleOrDefaultAsync<CustomerDto>(
            new CommandDefinition(
                """
                SELECT id, name, phone, email, notes, balance, is_active AS IsActive
                FROM customers
                WHERE id = @Id
                """,
                new { Id = id },
                cancellationToken: ct));
    }

    public async Task<(CustomerDto? Customer, string? Error)> CreateAsync(CreateCustomerRequest request, Guid? actorId, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Name)) return (null, "Customer name is required.");
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        const string sql = """
            INSERT INTO customers (name, phone, email, notes, created_by, updated_by)
            VALUES (@Name, @Phone, @Email, @Notes, @ActorId, @ActorId)
            RETURNING id, name, phone, email, notes, balance, is_active AS IsActive
            """;
        var created = await connection.QuerySingleAsync<CustomerDto>(
            new CommandDefinition(
                sql,
                new
                {
                    Name = request.Name.Trim(),
                    request.Phone,
                    request.Email,
                    request.Notes,
                    ActorId = actorId
                },
                cancellationToken: ct));
        return (created, null);
    }

    public async Task<(CustomerDto? Customer, string? Error)> UpdateAsync(Guid id, UpdateCustomerRequest request, Guid? actorId, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Name)) return (null, "Customer name is required.");
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var updated = await connection.QuerySingleOrDefaultAsync<CustomerDto>(
            new CommandDefinition(
                """
                UPDATE customers
                SET name = @Name, phone = @Phone, email = @Email, notes = @Notes, is_active = @IsActive,
                    updated_at = (NOW() AT TIME ZONE 'utc'), updated_by = @ActorId
                WHERE id = @Id
                RETURNING id, name, phone, email, notes, balance, is_active AS IsActive
                """,
                new
                {
                    Id = id,
                    Name = request.Name.Trim(),
                    request.Phone,
                    request.Email,
                    request.Notes,
                    request.IsActive,
                    ActorId = actorId
                },
                cancellationToken: ct));
        return updated is null ? (null, "Customer not found.") : (updated, null);
    }

    public async Task<(bool Ok, string? Error)> DeactivateAsync(Guid id, Guid? actorId, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var rows = await connection.ExecuteAsync(
            new CommandDefinition(
                """
                UPDATE customers
                SET is_active = FALSE, updated_at = (NOW() AT TIME ZONE 'utc'), updated_by = @ActorId
                WHERE id = @Id AND is_active = TRUE
                """,
                new { Id = id, ActorId = actorId },
                cancellationToken: ct));
        return rows == 0 ? (false, "Customer not found.") : (true, null);
    }

    public async Task<(int Deactivated, string? Error)> DeactivateManyAsync(IReadOnlyList<Guid> ids, Guid? actorId, CancellationToken ct = default)
    {
        if (ids.Count == 0) return (0, "No customers selected.");
        var unique = ids.Distinct().ToArray();
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var count = await connection.ExecuteAsync(
            new CommandDefinition(
                """
                UPDATE customers
                SET is_active = FALSE, updated_at = (NOW() AT TIME ZONE 'utc'), updated_by = @ActorId
                WHERE id = ANY(@Ids) AND is_active = TRUE
                """,
                new { Ids = unique, ActorId = actorId },
                cancellationToken: ct));
        return (count, null);
    }

    public async Task ApplyBalanceChangeAsync(
        IDbConnection connection,
        IDbTransaction tx,
        Guid customerId,
        string txType,
        decimal amount,
        string? referenceType,
        Guid? referenceId,
        string? notes,
        Guid? actorId,
        CancellationToken ct)
    {
        var balance = await connection.QuerySingleOrDefaultAsync<decimal?>(
            new CommandDefinition(
                "SELECT balance FROM customers WHERE id = @Id FOR UPDATE",
                new { Id = customerId },
                tx,
                cancellationToken: ct));
        if (balance is null) throw new InvalidOperationException("Customer not found.");

        var balanceAfter = balance.Value + amount;
        await connection.ExecuteAsync(
            new CommandDefinition(
                "UPDATE customers SET balance = @Balance, updated_at = (NOW() AT TIME ZONE 'utc') WHERE id = @Id",
                new { Id = customerId, Balance = balanceAfter },
                tx,
                cancellationToken: ct));

        await connection.ExecuteAsync(
            new CommandDefinition(
                """
                INSERT INTO customer_transactions (customer_id, tx_type, amount, balance_after, reference_type, reference_id, notes, created_by)
                VALUES (@CustomerId, @TxType, @Amount, @BalanceAfter, @ReferenceType, @ReferenceId, @Notes, @CreatedBy)
                """,
                new
                {
                    CustomerId = customerId,
                    TxType = txType,
                    Amount = amount,
                    BalanceAfter = balanceAfter,
                    ReferenceType = referenceType,
                    ReferenceId = referenceId,
                    Notes = notes,
                    CreatedBy = actorId
                },
                tx,
                cancellationToken: ct));
    }

    public async Task<(bool Ok, string? Error)> RecordPaymentAsync(Guid customerId, CustomerPaymentRequest request, Guid? actorId, CancellationToken ct = default)
    {
        if (request.Amount <= 0) return (false, "Payment amount must be greater than zero.");

        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var money = await settings.GetMoneySettingsAsync(connection, ct);
        if (!string.IsNullOrWhiteSpace(request.Currency)
            && !Currencies.IsValid(request.Currency, money.Secondary.Code))
            return (false, $"Currency must be USD or {money.Secondary.Code}.");

        var currency = Currencies.Normalize(request.Currency, money.Secondary.Code);
        decimal amountUsd;
        try
        {
            amountUsd = Fx.ToUsd(request.Amount, currency, money.SellRate, money.Secondary.Code);
        }
        catch (InvalidOperationException ex)
        {
            return (false, ex.Message);
        }

        var rateUsed = Currencies.IsSecondary(currency, money.Secondary.Code) ? money.SellRate : (decimal?)null;
        var sec = money.Secondary;

        await using var tx = await connection.BeginTransactionAsync(ct);
        try
        {
            var exists = await connection.ExecuteScalarAsync<bool>(
                new CommandDefinition(
                    "SELECT EXISTS(SELECT 1 FROM customers WHERE id = @Id AND is_active = TRUE)",
                    new { Id = customerId },
                    tx,
                    cancellationToken: ct));
            if (!exists)
            {
                await tx.RollbackAsync(ct);
                return (false, "Customer not found.");
            }

            // Apply cash to open sales (specific sale first, then oldest unpaid — FIFO) in USD.
            var remaining = amountUsd;
            if (request.SaleId is Guid preferredSaleId)
            {
                remaining = await ApplyCashToSaleAsync(
                    connection, tx, customerId, preferredSaleId, remaining, currency, rateUsed, sec, actorId, ct);
            }

            if (remaining > 0)
            {
                var openSales = (await connection.QueryAsync<OpenSaleRow>(
                    new CommandDefinition(
                        """
                        SELECT id, amount_on_account AS AmountOnAccount
                        FROM sales
                        WHERE customer_id = @CustomerId
                          AND status = 'completed'
                          AND amount_on_account > 0
                          AND (@Preferred IS NULL OR id <> @Preferred)
                        ORDER BY sold_at ASC
                        FOR UPDATE
                        """,
                        new { CustomerId = customerId, Preferred = request.SaleId },
                        tx,
                        cancellationToken: ct))).AsList();

                foreach (var sale in openSales)
                {
                    if (remaining <= 0) break;
                    remaining = await ApplyCashToSaleAsync(
                        connection, tx, customerId, sale.Id, remaining, currency, rateUsed, sec, actorId, ct);
                }
            }

            // Cash left after paying open sales = prepay / store credit — still hits the till.
            if (remaining > 0)
            {
                var tendered = Currencies.IsSecondary(currency, sec.Code) && rateUsed is decimal rate
                    ? Fx.ToSecondary(remaining, rate, sec.Decimals, sec.Rounding)
                    : remaining;
                await connection.ExecuteAsync(
                    new CommandDefinition(
                        """
                        INSERT INTO cash_drawer_entries (
                            direction, amount, currency, amount_tendered, exchange_rate,
                            source_type, source_id, notes, created_by
                        )
                        VALUES (
                            'in', @Amount, @Currency, @AmountTendered, @ExchangeRate,
                            'customer_prepay', @CustomerId, @Notes, @CreatedBy
                        )
                        """,
                        new
                        {
                            Amount = remaining,
                            Currency = currency,
                            AmountTendered = tendered,
                            ExchangeRate = rateUsed,
                            CustomerId = customerId,
                            Notes = request.Notes,
                            CreatedBy = actorId,
                        },
                        tx,
                        cancellationToken: ct));
            }

            // Customer balance is the running "what they owe" — always reduce by full USD payment.
            await ApplyBalanceChangeAsync(
                connection, tx, customerId, "payment", -amountUsd, "payment", request.SaleId, request.Notes, actorId, ct);
            await tx.CommitAsync(ct);
            return (true, null);
        }
        catch (InvalidOperationException ex)
        {
            await tx.RollbackAsync(ct);
            return (false, ex.Message);
        }
    }

    public async Task<IReadOnlyList<CustomerPaymentDto>> ListPaymentsAsync(Guid customerId, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var rows = await connection.QueryAsync<CustomerPaymentDto>(
            new CommandDefinition(
                """
                SELECT id, tx_type AS TxType, amount, balance_after AS BalanceAfter,
                       notes, created_at AS CreatedAt, reference_id AS ReferenceId
                FROM customer_transactions
                WHERE customer_id = @CustomerId
                  AND tx_type IN ('payment', 'sale', 'sale_reversal', 'adjustment')
                ORDER BY created_at DESC
                LIMIT 100
                """,
                new { CustomerId = customerId },
                cancellationToken: ct));
        return rows.AsList();
    }

    /// <summary>Apply up to <paramref name="amountUsd"/> cash to one open sale; returns leftover USD.</summary>
    private static async Task<decimal> ApplyCashToSaleAsync(
        IDbConnection connection,
        IDbTransaction tx,
        Guid customerId,
        Guid saleId,
        decimal amountUsd,
        string currency,
        decimal? exchangeRate,
        CurrencyInfoDto secondary,
        Guid? actorId,
        CancellationToken ct)
    {
        if (amountUsd <= 0) return amountUsd;

        var sale = await connection.QuerySingleOrDefaultAsync<OpenSaleRow>(
            new CommandDefinition(
                """
                SELECT id, amount_paid AS AmountPaid, amount_on_account AS AmountOnAccount
                FROM sales
                WHERE id = @Id AND customer_id = @CustomerId AND status = 'completed'
                FOR UPDATE
                """,
                new { Id = saleId, CustomerId = customerId },
                tx,
                cancellationToken: ct));
        if (sale is null || sale.AmountOnAccount <= 0) return amountUsd;

        var apply = Math.Min(amountUsd, sale.AmountOnAccount);
        await connection.ExecuteAsync(
            new CommandDefinition(
                """
                UPDATE sales
                SET amount_paid = amount_paid + @Apply,
                    amount_on_account = amount_on_account - @Apply
                WHERE id = @Id
                """,
                new { Id = saleId, Apply = apply },
                tx,
                cancellationToken: ct));

        var tendered = Currencies.IsSecondary(currency, secondary.Code) && exchangeRate is decimal rate
            ? Fx.ToSecondary(apply, rate, secondary.Decimals, secondary.Rounding)
            : apply;

        await connection.ExecuteAsync(
            new CommandDefinition(
                """
                INSERT INTO sale_payments (sale_id, method, amount, currency, amount_tendered, exchange_rate, created_by)
                VALUES (@SaleId, 'cash', @Amount, @Currency, @AmountTendered, @ExchangeRate, @CreatedBy)
                """,
                new
                {
                    SaleId = saleId,
                    Amount = apply,
                    Currency = currency,
                    AmountTendered = tendered,
                    ExchangeRate = exchangeRate,
                    CreatedBy = actorId
                },
                tx,
                cancellationToken: ct));

        return amountUsd - apply;
    }

    private sealed class OpenSaleRow
    {
        public Guid Id { get; init; }
        public decimal AmountPaid { get; init; }
        public decimal AmountOnAccount { get; init; }
    }
}
