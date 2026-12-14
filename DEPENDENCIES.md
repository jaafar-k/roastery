# Dependency and license inventory

Prefer MIT / Apache-2.0 / BSD / PostgreSQL-compatible licenses.

## Backend

| Package | License | Purpose |
|---------|---------|---------|
| .NET / ASP.NET Core | MIT | Runtime / web host |
| Npgsql | PostgreSQL License | PostgreSQL driver |
| Dapper | Apache-2.0 | Micro-ORM / SQL mapping |
| BCrypt.Net-Next | MIT | Password hashing |
| xUnit | Apache-2.0 | Tests |
| Microsoft.AspNetCore.Mvc.Testing | MIT | Integration tests |
| Testcontainers.PostgreSql | MIT | DB integration tests (when Docker available) |

## Frontend

| Package | License | Purpose |
|---------|---------|---------|
| React | MIT | UI |
| Vite | MIT | Bundler |
| TypeScript | Apache-2.0 | Typing |
| Tailwind CSS | MIT | Styling |
| TanStack Query | MIT | Server state |
| React Router | MIT | Routing |
| i18next / react-i18next | MIT | Localization |
| lucide-react | ISC | Icons |
| clsx / tailwind-merge / cva | MIT | Class utilities |
| Vitest / Testing Library | MIT | Unit tests |
| Playwright | Apache-2.0 | E2E tests |

## Intentionally avoided (for now)

FluentValidation, MediatR, Redis, message brokers, ORM unit-of-work frameworks, cloud SDKs.
