using Roastery.Api.Common;

namespace Roastery.Api.Tests;

public class UnitsTests
{
    [Theory]
    [InlineData("weight", "kg", 1.5, 1500)]
    [InlineData("weight", "g", 250, 250)]
    [InlineData("piece", "pcs", 12, 12)]
    public void ToStorageQuantity_converts_display_units(string soldBy, string displayUnit, decimal display, decimal expected)
    {
        Assert.Equal(expected, Units.ToStorageQuantity(soldBy, displayUnit, display));
    }

    [Fact]
    public void ToDisplayQuantity_round_trips_kilograms()
    {
        var storage = Units.ToStorageQuantity("weight", "kg", 2.5m);
        Assert.Equal(2.5m, Units.ToDisplayQuantity("weight", "kg", storage));
    }

    [Fact]
    public void Piece_products_reject_weight_units()
    {
        Assert.Throws<ArgumentException>(() => Units.ToStorageQuantity("piece", "kg", 1));
    }

    [Fact]
    public void ToStorageUnitCost_converts_per_kg_to_per_gram()
    {
        Assert.Equal(0.0085m, Units.ToStorageUnitCost("weight", "kg", 8.5m));
        Assert.Equal(4.5m, Units.ToStorageUnitCost("piece", "pcs", 4.5m));
    }

    [Fact]
    public void ToDisplayUnitCost_round_trips_kilograms()
    {
        var storage = Units.ToStorageUnitCost("weight", "kg", 11.2m);
        Assert.Equal(11.2m, Units.ToDisplayUnitCost("weight", "kg", storage));
    }
}
