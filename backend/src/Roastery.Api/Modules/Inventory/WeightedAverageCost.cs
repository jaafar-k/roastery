namespace Roastery.Api.Modules.Inventory;

public static class WeightedAverageCost
{
    /// <summary>Compute new WAC after receiving inbound stock.</summary>
    public static decimal AfterInbound(decimal qtyBefore, decimal wacBefore, decimal inboundQty, decimal inboundUnitCost)
    {
        if (inboundQty <= 0) throw new ArgumentOutOfRangeException(nameof(inboundQty));
        if (inboundUnitCost < 0) throw new ArgumentOutOfRangeException(nameof(inboundUnitCost));

        var qtyAfter = qtyBefore + inboundQty;
        if (qtyBefore <= 0)
        {
            return Round(inboundUnitCost);
        }

        return Round(((qtyBefore * wacBefore) + (inboundQty * inboundUnitCost)) / qtyAfter);
    }

    public static decimal Round(decimal value)
        => Math.Round(value, 6, MidpointRounding.AwayFromZero);
}
