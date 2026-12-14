using Roastery.Api.Modules.Recipes;

namespace Roastery.Api.Tests;

public class RecipeScalingTests
{
    [Fact]
    public void Scales_blend_recipe_to_10kg_batch()
    {
        // Recipe yield 1000g with 500g Brazilian
        var consumed = RecipeScaling.ScaleIngredient(500, 1000, 10000);
        Assert.Equal(5000m, consumed);
    }

    [Fact]
    public void Unit_cost_divides_total_by_output()
    {
        Assert.Equal(2.5m, RecipeScaling.UnitCost(25m, 10m));
    }
}
