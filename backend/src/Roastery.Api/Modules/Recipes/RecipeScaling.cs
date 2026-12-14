namespace Roastery.Api.Modules.Recipes;

public static class RecipeScaling
{
    /// <summary>
    /// Scale a recipe ingredient from the recipe yield to a production output quantity.
    /// Both quantities must be in the same storage unit (grams or pieces).
    /// </summary>
    public static decimal ScaleIngredient(decimal recipeIngredientQty, decimal recipeYieldQty, decimal outputQty)
    {
        if (recipeYieldQty <= 0) throw new ArgumentOutOfRangeException(nameof(recipeYieldQty));
        if (recipeIngredientQty <= 0) throw new ArgumentOutOfRangeException(nameof(recipeIngredientQty));
        if (outputQty <= 0) throw new ArgumentOutOfRangeException(nameof(outputQty));

        return Math.Round(recipeIngredientQty * (outputQty / recipeYieldQty), 6, MidpointRounding.AwayFromZero);
    }

    public static decimal UnitCost(decimal totalIngredientCost, decimal netOutputQty)
    {
        if (netOutputQty <= 0) throw new ArgumentOutOfRangeException(nameof(netOutputQty));
        return Math.Round(totalIngredientCost / netOutputQty, 6, MidpointRounding.AwayFromZero);
    }
}
