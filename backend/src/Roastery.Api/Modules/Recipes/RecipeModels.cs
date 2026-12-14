namespace Roastery.Api.Modules.Recipes;

public sealed record RecipeIngredientRequest(Guid ProductId, decimal QuantityDisplay);

public sealed record CreateRecipeRequest(
    Guid ProductId,
    string Name,
    decimal YieldQuantityDisplay,
    string? Notes,
    IReadOnlyList<RecipeIngredientRequest> Ingredients);

public sealed record UpdateRecipeRequest(
    string Name,
    decimal YieldQuantityDisplay,
    string? Notes,
    bool IsActive,
    IReadOnlyList<RecipeIngredientRequest> Ingredients);

public sealed record RecipeIngredientDto(
    Guid ProductId,
    string ProductSku,
    string ProductName,
    decimal Quantity,
    decimal QuantityDisplay,
    string DisplayUnit);

public sealed record RecipeVersionDto(
    Guid Id,
    int VersionNumber,
    decimal YieldQuantity,
    decimal YieldQuantityDisplay,
    string DisplayUnit,
    string? Notes,
    DateTimeOffset CreatedAt,
    IReadOnlyList<RecipeIngredientDto> Ingredients);

public sealed record RecipeDto(
    Guid Id,
    Guid ProductId,
    string ProductSku,
    string ProductName,
    string Name,
    string? Notes,
    bool IsActive,
    Guid? CurrentVersionId,
    RecipeVersionDto? CurrentVersion);

public sealed record ProduceBatchRequest(
    Guid RecipeId,
    decimal OutputQuantityDisplay,
    decimal WasteQuantityDisplay = 0,
    string? Notes = null,
    string? IdempotencyKey = null);

public sealed record ProductionBatchDto(
    Guid Id,
    Guid RecipeId,
    Guid RecipeVersionId,
    int RecipeVersionNumber,
    Guid ProductId,
    string ProductName,
    decimal OutputQuantity,
    decimal OutputQuantityDisplay,
    decimal WasteQuantity,
    decimal TotalIngredientCost,
    decimal UnitCost,
    string? Notes,
    DateTimeOffset ProducedAt);
