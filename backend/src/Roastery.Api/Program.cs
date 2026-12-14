using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Roastery.Api.Infrastructure;
using Roastery.Api.Infrastructure.Authentication;
using Roastery.Api.Infrastructure.Database;
using Roastery.Api.Infrastructure.RateLimiting;
using Roastery.Api.Modules.Customers;
using Roastery.Api.Modules.Dashboard;
using Roastery.Api.Modules.Inventory;
using Roastery.Api.Modules.Money;
using Roastery.Api.Modules.Products;
using Roastery.Api.Modules.Purchases;
using Roastery.Api.Modules.Recipes;
using Roastery.Api.Modules.RecycleBin;
using Roastery.Api.Modules.Sales;
using Roastery.Api.Modules.Settings;
using Roastery.Api.Modules.Suppliers;
using Roastery.Api.Modules.Users;

// Use the exe folder as content root so wwwroot/appsettings resolve when started as a service.
var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    ContentRootPath = AppContext.BaseDirectory,
});


var connectionString = builder.Configuration.GetConnectionString("Default")
    ?? throw new InvalidOperationException("Connection string 'Default' is required.");

builder.Services.AddSingleton<IDbConnectionFactory>(_ => new DbConnectionFactory(connectionString));
builder.Services.AddSingleton<MigrationRunner>();
builder.Services.AddSingleton<UserRepository>();
builder.Services.AddSingleton<AuthService>();
builder.Services.AddSingleton<UserService>();
builder.Services.AddSingleton<ProductRepository>();
builder.Services.AddSingleton<ProductService>();
builder.Services.AddSingleton<StockLedgerService>();
builder.Services.AddSingleton<InventoryService>();
builder.Services.AddSingleton<SupplierService>();
builder.Services.AddSingleton<PurchaseService>();
builder.Services.AddSingleton<RecipeService>();
builder.Services.AddSingleton<ProductionService>();
builder.Services.AddSingleton<AppSettingsService>();
builder.Services.AddSingleton<CustomerService>();
builder.Services.AddSingleton<SaleService>();
builder.Services.AddSingleton<DashboardService>();
builder.Services.AddSingleton<MoneyService>();
builder.Services.AddSingleton<ExpenseService>();
builder.Services.AddSingleton<TillService>();
builder.Services.AddSingleton<RecycleBinService>();

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
    options.SerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
});

// Local LAN installs often run plain HTTP; require HTTPS cookies only when configured.
var requireHttpsCookies = builder.Configuration.GetValue(
    "Hosting:RequireHttpsCookies",
    !builder.Environment.IsDevelopment());

builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options =>
    {
        options.Cookie.Name = "roastery.auth";
        options.Cookie.HttpOnly = true;
        options.Cookie.SameSite = SameSiteMode.Lax;
        options.Cookie.SecurePolicy = requireHttpsCookies
            ? CookieSecurePolicy.Always
            : CookieSecurePolicy.SameAsRequest;
        options.SlidingExpiration = true;
        options.ExpireTimeSpan = TimeSpan.FromHours(12);
        options.Events.OnRedirectToLogin = context =>
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return Task.CompletedTask;
        };
        options.Events.OnRedirectToAccessDenied = context =>
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        };
    });

builder.Services.AddAuthorization();
builder.Services.AddRoasteryRateLimiting();
builder.Services.AddAntiforgery(options =>
{
    options.HeaderName = "X-CSRF-TOKEN";
    options.Cookie.Name = "roastery.csrf";
    options.Cookie.HttpOnly = false;
    options.Cookie.SameSite = SameSiteMode.Lax;
});

builder.Services.AddCors(options =>
{
    options.AddPolicy("DevFrontend", policy =>
    {
        policy.WithOrigins(
                "http://localhost:5173",
                "http://127.0.0.1:5173")
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
});

builder.Services.AddHealthChecks();
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
});

var app = builder.Build();

app.UseForwardedHeaders();

if (app.Environment.IsDevelopment())
{
    app.UseCors("DevFrontend");
}

app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

// Validate antiforgery on unsafe API methods when authenticated cookie auth is used.
app.Use(async (context, next) =>
{
    if (IsUnsafeMethod(context.Request.Method)
        && context.Request.Path.StartsWithSegments("/api")
        && !context.Request.Path.StartsWithSegments("/api/auth/login")
        && !context.Request.Path.StartsWithSegments("/api/auth/csrf"))
    {
        var antiforgery = context.RequestServices.GetRequiredService<Microsoft.AspNetCore.Antiforgery.IAntiforgery>();
        try
        {
            await antiforgery.ValidateRequestAsync(context);
        }
        catch (Microsoft.AspNetCore.Antiforgery.AntiforgeryValidationException)
        {
            context.Response.StatusCode = StatusCodes.Status400BadRequest;
            await context.Response.WriteAsJsonAsync(new { code = "csrf_invalid", message = "Invalid CSRF token." });
            return;
        }
    }

    await next();
});

app.MapHealthChecks("/health").DisableRateLimiting();
app.MapVersionEndpoints();
app.MapAntiforgeryEndpoints();
app.MapAuthEndpoints();
app.MapUserEndpoints();
app.MapProductEndpoints();
app.MapInventoryEndpoints();
app.MapSupplierEndpoints();
app.MapPurchaseEndpoints();
app.MapRecipeEndpoints();
app.MapCustomerEndpoints();
app.MapSaleEndpoints();
app.MapDashboardEndpoints();
app.MapMoneyEndpoints();
app.MapTillEndpoints();
app.MapSettingsEndpoints();
app.MapRecycleBinEndpoints();

var webRoot = Path.Combine(app.Environment.ContentRootPath, "wwwroot");
if (Directory.Exists(webRoot))
{
    app.UseDefaultFiles();
    app.UseStaticFiles();
    app.MapFallbackToFile("index.html");
}

await InitializeDatabaseAsync(app);

app.Run();

static bool IsUnsafeMethod(string method)
    => HttpMethods.IsPost(method)
       || HttpMethods.IsPut(method)
       || HttpMethods.IsPatch(method)
       || HttpMethods.IsDelete(method);

static async Task InitializeDatabaseAsync(WebApplication app)
{
    using var scope = app.Services.CreateScope();
    var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("Startup");
    var skip = app.Configuration.GetValue("Database:SkipMigrationOnStartup", false);
    if (skip)
    {
        logger.LogWarning("Skipping database migrations (Database:SkipMigrationOnStartup=true).");
        return;
    }

    try
    {
        var migrations = scope.ServiceProvider.GetRequiredService<MigrationRunner>();
        await migrations.ApplyAsync();

        var db = scope.ServiceProvider.GetRequiredService<IDbConnectionFactory>();
        var users = scope.ServiceProvider.GetRequiredService<UserRepository>();
        var adminPassword = app.Configuration["Seed:AdminPassword"] ?? "Admin123!";
        var hash = BCrypt.Net.BCrypt.HashPassword(adminPassword, workFactor: 12);
        await using var connection = await db.CreateOpenConnectionAsync();
        await users.EnsureDefaultAdminAsync(connection, hash);
    }
    catch (Exception ex)
    {
        logger.LogError(ex, "Database initialization failed. Ensure PostgreSQL is running and the connection string is correct.");
        if (!app.Environment.IsDevelopment())
        {
            throw;
        }
    }
}

public partial class Program;
