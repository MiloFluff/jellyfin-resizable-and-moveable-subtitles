using System;
using System.Reflection;
using System.Text.RegularExpressions;

namespace Jellyfin.Plugin.MovableSubtitles.Services;

/// <summary>
/// Adds (or removes) the plugin's script tag in the web client's index.html markup.
/// Pure string work so that it can be used for the in-memory response and for the file on disk.
/// </summary>
public static class IndexHtmlPatcher
{
    private const string Marker = "movable-subtitles-injection";

    // Matches the tag written by any version of this plugin, including the early ones
    // that pointed at "MovableSubtitles/script.js" (which resolves to /web/... and 404s).
    private static readonly Regex ExistingTagRegex = new(
        @"<!--\s*movable-subtitles-injection[^>]*-->\s*<script\b[^>]*></script>",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);

    /// <summary>
    /// Gets the plugin version used as the cache-busting query string.
    /// </summary>
    public static string PluginVersion { get; } = ReadPluginVersion();

    /// <summary>
    /// Gets the tag that loads the client script.
    /// index.html is served from "{base}/web/", so the script lives one level up.
    /// </summary>
    public static string ScriptTag { get; } =
        $"<!-- {Marker} v{PluginVersion} -->" +
        $"<script defer src=\"../MovableSubtitles/script.js?v={PluginVersion}\"></script>";

    /// <summary>
    /// Returns the markup with exactly one up-to-date script tag before the closing body tag.
    /// </summary>
    /// <param name="html">The index.html markup.</param>
    /// <returns>The patched markup, or the input when it has no closing body tag.</returns>
    public static string Inject(string html)
    {
        var clean = Strip(html);
        var insertAt = clean.LastIndexOf("</body>", StringComparison.OrdinalIgnoreCase);
        if (insertAt < 0)
        {
            return html;
        }

        return clean.Insert(insertAt, ScriptTag);
    }

    /// <summary>
    /// Removes every script tag this plugin has ever written.
    /// </summary>
    /// <param name="html">The index.html markup.</param>
    /// <returns>The markup without the plugin's tags.</returns>
    public static string Strip(string html)
    {
        return html.Contains(Marker, StringComparison.OrdinalIgnoreCase)
            ? ExistingTagRegex.Replace(html, string.Empty)
            : html;
    }

    private static string ReadPluginVersion()
    {
        var assembly = typeof(IndexHtmlPatcher).Assembly;
        var version = assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion
            ?? assembly.GetName().Version?.ToString()
            ?? "dev";

        // Drop the "+<commit>" suffix the SDK appends.
        var plus = version.IndexOf('+', StringComparison.Ordinal);
        return plus >= 0 ? version[..plus] : version;
    }
}
