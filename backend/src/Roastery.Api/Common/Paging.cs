namespace Roastery.Api.Common;

public sealed record PagedResult<T>(IReadOnlyList<T> Items, int Page, int PageSize, int TotalCount);

public static class Paging
{
    public static (int Page, int PageSize, int Offset) Normalize(int? page, int? pageSize, int defaultSize = 12, int maxSize = 200)
    {
        var p = Math.Max(1, page ?? 1);
        var size = Math.Clamp(pageSize ?? defaultSize, 1, maxSize);
        return (p, size, (p - 1) * size);
    }
}
