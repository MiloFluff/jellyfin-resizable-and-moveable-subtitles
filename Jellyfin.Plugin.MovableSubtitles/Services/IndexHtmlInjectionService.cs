using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using MediaBrowser.Controller;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.MovableSubtitles.Services;

/// <summary>
/// Looks after the copy of index.html on disk once the server is up.
///
/// Normally <see cref="ScriptInjectionMiddleware"/> adds the script tag while the page is
/// served, and this service only removes tags that earlier plugin versions wrote into the
/// file. If the middleware is not part of the pipeline (an unexpected server version), it
/// falls back to writing the tag into the file.
/// </summary>
public class IndexHtmlInjectionService : IHostedService
{
    private readonly IServerApplicationPaths _appPaths;
    private readonly IHostApplicationLifetime _lifetime;
    private readonly ILogger<IndexHtmlInjectionService> _logger;

    /// <summary>
    /// Initializes a new instance of the <see cref="IndexHtmlInjectionService"/> class.
    /// </summary>
    /// <param name="appPaths">Server application paths.</param>
    /// <param name="lifetime">Application lifetime.</param>
    /// <param name="logger">Logger.</param>
    public IndexHtmlInjectionService(
        IServerApplicationPaths appPaths,
        IHostApplicationLifetime lifetime,
        ILogger<IndexHtmlInjectionService> logger)
    {
        _appPaths = appPaths;
        _lifetime = lifetime;
        _logger = logger;
    }

    /// <inheritdoc />
    public Task StartAsync(CancellationToken cancellationToken)
    {
        // The request pipeline is only built while the host starts, so wait until it is up
        // before deciding whether the fallback is needed.
        _lifetime.ApplicationStarted.Register(SyncIndexHtmlOnDisk);
        return Task.CompletedTask;
    }

    /// <inheritdoc />
    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    private void SyncIndexHtmlOnDisk()
    {
        try
        {
            var indexPath = ResolveIndexHtmlPath();
            var middlewareActive = ScriptInjectionStartupFilter.Active;
            _logger.LogInformation(
                "Movable Subtitles v{Version}: script is added to the web client {Mode}",
                IndexHtmlPatcher.PluginVersion,
                middlewareActive ? "while it is served" : "by patching index.html on disk");

            if (indexPath is null)
            {
                if (!middlewareActive)
                {
                    _logger.LogWarning("Could not locate the web client's index.html; the subtitle button will not appear");
                }

                return;
            }

            var content = File.ReadAllText(indexPath);
            var wanted = middlewareActive ? IndexHtmlPatcher.Strip(content) : IndexHtmlPatcher.Inject(content);
            if (string.Equals(wanted, content, StringComparison.Ordinal))
            {
                return;
            }

            File.WriteAllText(indexPath, wanted);
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or IOException)
        {
            if (ScriptInjectionStartupFilter.Active)
            {
                // Only a leftover tag from an older version; the middleware replaces it on the way out.
                _logger.LogDebug(ex, "Could not tidy up index.html on disk");
            }
            else
            {
                _logger.LogWarning(ex, "No write access to the web client's index.html; the subtitle button will not appear");
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Movable Subtitles could not check index.html");
        }
    }

    private string? ResolveIndexHtmlPath()
    {
        var candidates = new[]
        {
            _appPaths.WebPath,
            Path.Combine(AppContext.BaseDirectory, "jellyfin-web"),
            Path.Combine(_appPaths.ProgramSystemPath, "jellyfin-web")
        };

        foreach (var dir in candidates)
        {
            if (string.IsNullOrEmpty(dir))
            {
                continue;
            }

            var candidate = Path.Combine(dir, "index.html");
            if (File.Exists(candidate))
            {
                return candidate;
            }
        }

        return null;
    }
}
