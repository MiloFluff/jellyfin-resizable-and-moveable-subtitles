using System;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using Microsoft.Net.Http.Headers;

namespace Jellyfin.Plugin.MovableSubtitles.Services;

/// <summary>
/// Adds the plugin's script tag to the web client's index.html while it is being served.
/// Nothing is written to disk, so this also works when the web client directory is
/// read-only (Docker images, distribution packages) and leaves nothing behind on uninstall.
/// </summary>
public class ScriptInjectionMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ScriptInjectionMiddleware> _logger;

    /// <summary>
    /// Initializes a new instance of the <see cref="ScriptInjectionMiddleware"/> class.
    /// </summary>
    /// <param name="next">The next middleware.</param>
    /// <param name="logger">The logger.</param>
    public ScriptInjectionMiddleware(RequestDelegate next, ILogger<ScriptInjectionMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    /// <summary>
    /// Handles one request.
    /// </summary>
    /// <param name="context">The request context.</param>
    /// <returns>A task.</returns>
    public async Task InvokeAsync(HttpContext context)
    {
        if (!IsIndexRequest(context.Request) || Plugin.Instance?.Configuration.Enabled == false)
        {
            await _next(context).ConfigureAwait(false);
            return;
        }

        // We need the complete, uncompressed document: no 304, no partial content, no gzip.
        var requestHeaders = context.Request.Headers;
        requestHeaders.Remove(HeaderNames.AcceptEncoding);
        requestHeaders.Remove(HeaderNames.IfNoneMatch);
        requestHeaders.Remove(HeaderNames.IfModifiedSince);
        requestHeaders.Remove(HeaderNames.IfRange);
        requestHeaders.Remove(HeaderNames.Range);

        var originalBody = context.Response.Body;
        using var buffer = new MemoryStream();
        context.Response.Body = buffer;
        try
        {
            await _next(context).ConfigureAwait(false);
        }
        finally
        {
            context.Response.Body = originalBody;
        }

        var payload = buffer.ToArray();
        if (payload.Length == 0)
        {
            return;
        }

        var response = context.Response;
        if (response.StatusCode == StatusCodes.Status200OK
            && (response.ContentType ?? string.Empty).StartsWith("text/html", StringComparison.OrdinalIgnoreCase)
            && !response.Headers.ContainsKey(HeaderNames.ContentEncoding))
        {
            try
            {
                var html = Encoding.UTF8.GetString(payload);
                var patched = IndexHtmlPatcher.Inject(html);
                if (!ReferenceEquals(patched, html) && !string.Equals(patched, html, StringComparison.Ordinal))
                {
                    payload = Encoding.UTF8.GetBytes(patched);

                    // The validators describe the file on disk, not what we send.
                    response.Headers.Remove(HeaderNames.ETag);
                    response.Headers.Remove(HeaderNames.LastModified);
                    response.Headers.Remove(HeaderNames.AcceptRanges);
                    response.Headers.CacheControl = "no-cache";
                }
            }
            catch (Exception ex)
            {
                // Never break the web client over a subtitle button.
                _logger.LogError(ex, "Could not add the Movable Subtitles script to index.html");
            }
        }

        if (!response.HasStarted)
        {
            response.ContentLength = payload.Length;
        }

        await originalBody.WriteAsync(payload).ConfigureAwait(false);
    }

    private static bool IsIndexRequest(HttpRequest request)
    {
        if (!HttpMethods.IsGet(request.Method))
        {
            return false;
        }

        // PathBase is still empty here (this runs before Jellyfin maps its base URL),
        // so only look at how the path ends.
        var path = request.Path.Value ?? string.Empty;
        return path.EndsWith("/web/", StringComparison.OrdinalIgnoreCase)
            || path.EndsWith("/web/index.html", StringComparison.OrdinalIgnoreCase);
    }
}
