using System.Reflection;
using Dapper;

namespace Roastery.Api.Infrastructure.Database;

public sealed class MigrationRunner(IDbConnectionFactory connectionFactory, ILogger<MigrationRunner> logger)
{
    private static readonly Assembly Assembly = typeof(MigrationRunner).Assembly;

    public async Task ApplyAsync(CancellationToken cancellationToken = default)
    {
        await using var connection = (Npgsql.NpgsqlConnection)await connectionFactory.CreateOpenConnectionAsync(cancellationToken);

        await connection.ExecuteAsync("""
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version     INTEGER PRIMARY KEY,
                name        TEXT NOT NULL,
                applied_at  TIMESTAMPTZ NOT NULL DEFAULT (NOW() AT TIME ZONE 'utc')
            );
            """);

        var applied = (await connection.QueryAsync<int>("SELECT version FROM schema_migrations ORDER BY version"))
            .ToHashSet();

        var migrations = Assembly
            .GetManifestResourceNames()
            .Where(n => n.Contains(".Migrations.", StringComparison.Ordinal) && n.EndsWith(".sql", StringComparison.Ordinal))
            .Select(n =>
            {
                var fileName = n[(n.LastIndexOf(".Migrations.", StringComparison.Ordinal) + ".Migrations.".Length)..];
                var versionText = fileName.Split('_', 2)[0];
                if (!int.TryParse(versionText, out var version))
                {
                    throw new InvalidOperationException($"Invalid migration resource name: {n}");
                }

                return (Version: version, Name: fileName, Resource: n);
            })
            .OrderBy(m => m.Version)
            .ToList();

        foreach (var migration in migrations)
        {
            if (applied.Contains(migration.Version))
            {
                continue;
            }

            await using var stream = Assembly.GetManifestResourceStream(migration.Resource)
                ?? throw new InvalidOperationException($"Missing migration resource: {migration.Resource}");
            using var reader = new StreamReader(stream);
            var sql = await reader.ReadToEndAsync(cancellationToken);

            await using var tx = await connection.BeginTransactionAsync(cancellationToken);
            try
            {
                await connection.ExecuteAsync(new CommandDefinition(sql, transaction: tx, cancellationToken: cancellationToken));
                await connection.ExecuteAsync(
                    new CommandDefinition(
                        "INSERT INTO schema_migrations (version, name) VALUES (@Version, @Name)",
                        new { migration.Version, migration.Name },
                        tx,
                        cancellationToken: cancellationToken));
                await tx.CommitAsync(cancellationToken);
                logger.LogInformation("Applied migration {Version}: {Name}", migration.Version, migration.Name);
            }
            catch
            {
                await tx.RollbackAsync(cancellationToken);
                throw;
            }
        }
    }
}
