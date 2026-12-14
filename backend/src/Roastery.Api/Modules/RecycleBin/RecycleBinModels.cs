namespace Roastery.Api.Modules.RecycleBin;

public static class RecycleBinTypes
{
    public const string Product = "product";
    public const string Customer = "customer";
    public const string Supplier = "supplier";
    public const string Recipe = "recipe";

    public static readonly HashSet<string> All = [Product, Customer, Supplier, Recipe];
}

public sealed class RecycleBinItemDto
{
    public Guid Id { get; init; }
    public string Type { get; init; } = "";
    public string Name { get; init; } = "";
    public string? Detail { get; init; }
    public DateTimeOffset UpdatedAt { get; init; }
}

public sealed record BulkRecycleRequest(IReadOnlyList<Guid>? Ids);

public sealed record BulkRecycleResult(int Affected);
