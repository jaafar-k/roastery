using System.Security.Claims;
using Roastery.Api.Common;
using Roastery.Api.Modules.Users;

namespace Roastery.Api.Modules.Money;

public static class MoneyEndpoints
{
    public static IEndpointRouteBuilder MapMoneyEndpoints(this IEndpointRouteBuilder app)
    {
        var money = app.MapGroup("/api/money").RequireAuthorization();
        var expenses = app.MapGroup("/api/expenses").RequireAuthorization();

        money.MapGet("/calendar", async (int year, int month, MoneyService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!CanView(user)) return ApiResults.Forbidden();
            if (month is < 1 or > 12) return ApiResults.BadRequest("validation_error", "Month must be 1–12.");
            if (year is < 2000 or > 2100) return ApiResults.BadRequest("validation_error", "Year out of range.");
            return Results.Ok(await service.GetCalendarAsync(year, month, ct));
        });

        money.MapGet("/summary", async (DateOnly from, DateOnly to, MoneyService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!CanView(user)) return ApiResults.Forbidden();
            return Results.Ok(await service.GetSummaryAsync(from, to, ct));
        });

        money.MapGet("/day", async (DateOnly date, MoneyService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!CanView(user)) return ApiResults.Forbidden();
            return Results.Ok(await service.GetDayAsync(date, ct));
        });

        expenses.MapGet("/{id:guid}", async (Guid id, ExpenseService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!CanView(user)) return ApiResults.Forbidden();
            var expense = await service.GetAsync(id, ct);
            return expense is null
                ? ApiResults.NotFound("expense_not_found", "Expense not found.")
                : Results.Ok(expense);
        });

        expenses.MapPost("/", async (CreateExpenseRequest request, ExpenseService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!CanManage(user)) return ApiResults.Forbidden();
            var actorId = ActorId(user);
            var (expense, error) = await service.CreateAsync(request, actorId, ct);
            return expense is null
                ? ApiResults.BadRequest("validation_error", error ?? "Unable to create expense.")
                : Results.Created($"/api/expenses/{expense.Id}", expense);
        });

        expenses.MapPut("/{id:guid}", async (Guid id, UpdateExpenseRequest request, ExpenseService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!CanManage(user)) return ApiResults.Forbidden();
            var (expense, error) = await service.UpdateAsync(id, request, ActorId(user), ct);
            if (expense is null)
            {
                return error == "Expense not found."
                    ? ApiResults.NotFound("expense_not_found", error)
                    : ApiResults.BadRequest("validation_error", error ?? "Unable to update expense.");
            }

            return Results.Ok(expense);
        });

        expenses.MapDelete("/{id:guid}", async (Guid id, ExpenseService service, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!CanManage(user)) return ApiResults.Forbidden();
            var (ok, error) = await service.DeleteAsync(id, ct);
            return ok ? Results.NoContent() : ApiResults.NotFound("expense_not_found", error ?? "Expense not found.");
        });

        return app;
    }

    private static bool CanView(ClaimsPrincipal user)
        => AuthService.HasPermission(user, "reports.view") || AuthService.HasPermission(user, "dashboard.view");

    private static bool CanManage(ClaimsPrincipal user)
        => AuthService.HasPermission(user, "reports.view") || AuthService.HasPermission(user, "settings.manage");

    private static Guid? ActorId(ClaimsPrincipal user)
        => Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}
