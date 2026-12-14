namespace Roastery.Api.Common;

public sealed record BulkIdsRequest(IReadOnlyList<Guid>? Ids);

public sealed record BulkDeactivateResult(int Deactivated);
