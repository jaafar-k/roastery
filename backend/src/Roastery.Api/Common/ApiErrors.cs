namespace Roastery.Api.Common;

public sealed record ApiError(string Code, string Message, IDictionary<string, string[]>? Errors = null);

public static class ApiResults
{
    public static IResult BadRequest(string code, string message, IDictionary<string, string[]>? errors = null)
        => Results.Json(new ApiError(code, message, errors), statusCode: StatusCodes.Status400BadRequest);

    public static IResult Unauthorized(string message = "Authentication required.")
        => Results.Json(new ApiError("unauthorized", message), statusCode: StatusCodes.Status401Unauthorized);

    public static IResult Forbidden(string message = "You do not have permission to perform this action.")
        => Results.Json(new ApiError("forbidden", message), statusCode: StatusCodes.Status403Forbidden);

    public static IResult NotFound(string code, string message)
        => Results.Json(new ApiError(code, message), statusCode: StatusCodes.Status404NotFound);

    public static IResult Conflict(string code, string message)
        => Results.Json(new ApiError(code, message), statusCode: StatusCodes.Status409Conflict);
}
