using Roastery.Api.Modules.Inventory;

namespace Roastery.Api.Tests;

public class WeightedAverageCostTests
{
    [Fact]
    public void First_receipt_sets_cost()
    {
        var wac = WeightedAverageCost.AfterInbound(0, 0, 10, 5.5m);
        Assert.Equal(5.5m, wac);
    }

    [Fact]
    public void Blends_existing_and_new_cost()
    {
        // 10 @ 4 + 10 @ 6 = 20 @ 5
        var wac = WeightedAverageCost.AfterInbound(10, 4m, 10, 6m);
        Assert.Equal(5m, wac);
    }
}
