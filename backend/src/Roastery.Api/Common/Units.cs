namespace Roastery.Api.Common;

/// <summary>Weight is stored in grams; pieces are stored as piece counts.</summary>
public static class Units
{
    public const string SoldByWeight = "weight";
    public const string SoldByPiece = "piece";

    public static decimal ToStorageQuantity(string soldBy, string displayUnit, decimal displayQuantity)
    {
        if (soldBy == SoldByPiece)
        {
            if (displayUnit != "pcs")
            {
                throw new ArgumentException("Piece products must use display unit 'pcs'.");
            }

            return displayQuantity;
        }

        return displayUnit switch
        {
            "g" => displayQuantity,
            "kg" => displayQuantity * 1000m,
            _ => throw new ArgumentException($"Unsupported weight display unit '{displayUnit}'.")
        };
    }

    public static decimal ToDisplayQuantity(string soldBy, string displayUnit, decimal storageQuantity)
    {
        if (soldBy == SoldByPiece)
        {
            return storageQuantity;
        }

        return displayUnit switch
        {
            "g" => storageQuantity,
            "kg" => storageQuantity / 1000m,
            _ => throw new ArgumentException($"Unsupported weight display unit '{displayUnit}'.")
        };
    }

    public static string DefaultDisplayUnit(string soldBy) => soldBy == SoldByPiece ? "pcs" : "kg";

    /// <summary>Display unit cost ($/kg or $/pc) → storage unit cost ($/g or $/pc).</summary>
    public static decimal ToStorageUnitCost(string soldBy, string displayUnit, decimal displayUnitCost)
    {
        if (soldBy == SoldByWeight && displayUnit == "kg")
        {
            return displayUnitCost / 1000m;
        }

        return displayUnitCost;
    }

    /// <summary>Storage unit cost ($/g or $/pc) → display unit cost ($/kg or $/pc).</summary>
    public static decimal ToDisplayUnitCost(string soldBy, string displayUnit, decimal storageUnitCost)
    {
        if (soldBy == SoldByWeight && displayUnit == "kg")
        {
            return storageUnitCost * 1000m;
        }

        return storageUnitCost;
    }
}
