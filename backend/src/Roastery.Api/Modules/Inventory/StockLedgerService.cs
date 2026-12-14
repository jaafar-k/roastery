using System.Data;
using Dapper;
using Roastery.Api.Common;

namespace Roastery.Api.Modules.Inventory;

/// <summary>
/// Weighted-average inventory costing. Incoming stock updates WAC;
/// outgoing stock consumes at current WAC. Never overwrite qty without a movement.
/// </summary>
public sealed class StockLedgerService
{
    public async Task<StockApplyResult> ApplyAsync(
        IDbConnection connection,
        IDbTransaction transaction,
        Guid productId,
        string movementType,
        decimal quantityDeltaStorage,
        decimal? incomingUnitCost,
        string? referenceType,
        Guid? referenceId,
        string? notes,
        Guid? actorId,
        bool allowNegative,
        CancellationToken ct = default)
    {
        if (quantityDeltaStorage == 0)
        {
            throw new InvalidOperationException("Stock movement quantity cannot be zero.");
        }

        // Lock stock row for this product
        const string lockSql = """
            SELECT quantity_on_hand AS QuantityOnHand, weighted_avg_cost AS WeightedAvgCost
            FROM product_stock
            WHERE product_id = @ProductId
            FOR UPDATE
            """;

        var stock = await connection.QuerySingleOrDefaultAsync<StockRow>(
            new CommandDefinition(lockSql, new { ProductId = productId }, transaction, cancellationToken: ct));

        if (stock is null)
        {
            await connection.ExecuteAsync(
                new CommandDefinition(
                    """
                    INSERT INTO product_stock (product_id, quantity_on_hand, weighted_avg_cost)
                    VALUES (@ProductId, 0, 0)
                    ON CONFLICT (product_id) DO NOTHING
                    """,
                    new { ProductId = productId },
                    transaction,
                    cancellationToken: ct));

            stock = await connection.QuerySingleAsync<StockRow>(
                new CommandDefinition(lockSql, new { ProductId = productId }, transaction, cancellationToken: ct));
        }

        var qtyBefore = stock.QuantityOnHand;
        var wacBefore = stock.WeightedAvgCost;
        var qtyAfter = qtyBefore + quantityDeltaStorage;

        if (qtyAfter < 0 && !allowNegative)
        {
            throw new InvalidOperationException("Insufficient stock for this operation.");
        }

        decimal wacAfter;
        decimal movementUnitCost;

        if (quantityDeltaStorage > 0)
        {
            movementUnitCost = incomingUnitCost ?? wacBefore;
            if (movementUnitCost < 0)
            {
                throw new InvalidOperationException("Unit cost cannot be negative.");
            }

            wacAfter = WeightedAverageCost.AfterInbound(qtyBefore, wacBefore, quantityDeltaStorage, movementUnitCost);
        }
        else
        {
            movementUnitCost = wacBefore;
            wacAfter = qtyAfter == 0 ? 0 : wacBefore;
        }

        const string insertSql = """
            INSERT INTO stock_movements (
                product_id, movement_type, quantity_delta, unit_cost,
                quantity_after, weighted_avg_cost_after,
                reference_type, reference_id, notes, created_by
            )
            VALUES (
                @ProductId, @MovementType, @QuantityDelta, @UnitCost,
                @QuantityAfter, @WeightedAvgCostAfter,
                @ReferenceType, @ReferenceId, @Notes, @CreatedBy
            )
            RETURNING id
            """;

        var movementId = await connection.ExecuteScalarAsync<Guid>(
            new CommandDefinition(
                insertSql,
                new
                {
                    ProductId = productId,
                    MovementType = movementType,
                    QuantityDelta = quantityDeltaStorage,
                    UnitCost = RoundMoney(movementUnitCost),
                    QuantityAfter = qtyAfter,
                    WeightedAvgCostAfter = RoundMoney(wacAfter),
                    ReferenceType = referenceType,
                    ReferenceId = referenceId,
                    Notes = notes,
                    CreatedBy = actorId
                },
                transaction,
                cancellationToken: ct));

        await connection.ExecuteAsync(
            new CommandDefinition(
                """
                UPDATE product_stock
                SET quantity_on_hand = @QuantityAfter,
                    weighted_avg_cost = @WeightedAvgCost,
                    updated_at = (NOW() AT TIME ZONE 'utc')
                WHERE product_id = @ProductId
                """,
                new
                {
                    ProductId = productId,
                    QuantityAfter = qtyAfter,
                    WeightedAvgCost = RoundMoney(wacAfter)
                },
                transaction,
                cancellationToken: ct));

        return new StockApplyResult
        {
            MovementId = movementId,
            QuantityAfter = qtyAfter,
            WeightedAvgCostAfter = RoundMoney(wacAfter)
        };
    }

    public async Task<bool> GetAllowNegativeAsync(IDbConnection connection, CancellationToken ct = default)
    {
        const string sql = "SELECT value FROM app_settings WHERE key = 'allow_negative_stock'";
        var value = await connection.ExecuteScalarAsync<string?>(new CommandDefinition(sql, cancellationToken: ct));
        return string.Equals(value, "true", StringComparison.OrdinalIgnoreCase);
    }

    private static decimal RoundMoney(decimal value) => Math.Round(value, 6, MidpointRounding.AwayFromZero);

    private sealed class StockRow
    {
        public decimal QuantityOnHand { get; init; }
        public decimal WeightedAvgCost { get; init; }
    }
}
