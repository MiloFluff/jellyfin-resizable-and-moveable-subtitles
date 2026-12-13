using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.MovableSubtitles.Configuration;

/// <summary>
/// Plugin configuration for Movable and Sizable Subtitles.
/// </summary>
public class PluginConfiguration : BasePluginConfiguration
{
    /// <summary>
    /// Initializes a new instance of the <see cref="PluginConfiguration"/> class.
    /// </summary>
    public PluginConfiguration()
    {
        Enabled = true;
        RememberPosition = true;
        DefaultFontSize = 100;
    }

    /// <summary>
    /// Gets or sets a value indicating whether the subtitle button is added to the web client.
    /// </summary>
    public bool Enabled { get; set; }

    /// <summary>
    /// Gets or sets a value indicating whether each device remembers its last position and size.
    /// </summary>
    public bool RememberPosition { get; set; }

    /// <summary>
    /// Gets or sets the starting subtitle size as a percentage (50-300).
    /// </summary>
    public int DefaultFontSize { get; set; }
}
