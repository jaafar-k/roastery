using Dapper;
using Roastery.Api.Infrastructure.Database;

namespace Roastery.Api.Modules.Money;

public sealed class ExpenseService(IDbConnectionFactory db)
{
    private const string SelectCols =
        """
        id, expense_date AS ExpenseDate, amount, category, notes,
        paid_from_till AS PaidFromTill, created_at AS CreatedAt
        """;

    public async Task<ExpenseDto?> GetAsync(Guid id, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        return await connection.QuerySingleOrDefaultAsync<ExpenseDto>(
            new CommandDefinition(
                $"SELECT {SelectCols} FROM expenses WHERE id = @Id",
                new { Id = id },
                cancellationToken: ct));
    }

    public async Task<(ExpenseDto? Expense, string? Error)> CreateAsync(
        CreateExpenseRequest request,
        Guid? actorId,
        CancellationToken ct = default)
    {
        if (request.Amount <= 0) return (null, "Amount must be greater than zero.");
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var created = await connection.QuerySingleAsync<ExpenseDto>(
            new CommandDefinition(
                $"""
                INSERT INTO expenses (expense_date, amount, category, notes, paid_from_till, created_by)
                VALUES (@ExpenseDate, @Amount, @Category, @Notes, @PaidFromTill, @ActorId)
                RETURNING {SelectCols}
                """,
                new
                {
                    request.ExpenseDate,
                    request.Amount,
                    Category = ExpenseCategories.Normalize(request.Category),
                    Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim(),
                    request.PaidFromTill,
                    ActorId = actorId,
                },
                cancellationToken: ct));
        return (created, null);
    }

    public async Task<(ExpenseDto? Expense, string? Error)> UpdateAsync(
        Guid id,
        UpdateExpenseRequest request,
        Guid? actorId,
        CancellationToken ct = default)
    {
        if (request.Amount <= 0) return (null, "Amount must be greater than zero.");
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var updated = await connection.QuerySingleOrDefaultAsync<ExpenseDto>(
            new CommandDefinition(
                $"""
                UPDATE expenses
                SET expense_date = @ExpenseDate,
                    amount = @Amount,
                    category = @Category,
                    notes = @Notes,
                    paid_from_till = @PaidFromTill,
                    updated_at = (NOW() AT TIME ZONE 'utc'),
                    updated_by = @ActorId
                WHERE id = @Id
                RETURNING {SelectCols}
                """,
                new
                {
                    Id = id,
                    request.ExpenseDate,
                    request.Amount,
                    Category = ExpenseCategories.Normalize(request.Category),
                    Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim(),
                    request.PaidFromTill,
                    ActorId = actorId,
                },
                cancellationToken: ct));
        return updated is null ? (null, "Expense not found.") : (updated, null);
    }

    public async Task<(bool Ok, string? Error)> DeleteAsync(Guid id, CancellationToken ct = default)
    {
        await using var connection = await db.CreateOpenConnectionAsync(ct);
        var n = await connection.ExecuteAsync(
            new CommandDefinition("DELETE FROM expenses WHERE id = @Id", new { Id = id }, cancellationToken: ct));
        return n > 0 ? (true, null) : (false, "Expense not found.");
    }
}
