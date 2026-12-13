using System;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;

namespace Jellyfin.Plugin.MovableSubtitles.Services;

/// <summary>
/// Puts <see cref="ScriptInjectionMiddleware"/> at the front of Jellyfin's request pipeline.
/// </summary>
public class ScriptInjectionStartupFilter : IStartupFilter
{
    /// <summary>
    /// Gets a value indicating whether the middleware is part of the running pipeline.
    /// </summary>
    public static bool Active { get; private set; }

    /// <inheritdoc />
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next)
    {
        return app =>
        {
            app.UseMiddleware<ScriptInjectionMiddleware>();
            Active = true;
            next(app);
        };
    }
}
