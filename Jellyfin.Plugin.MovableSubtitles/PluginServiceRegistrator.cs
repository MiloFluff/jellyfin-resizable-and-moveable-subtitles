using Jellyfin.Plugin.MovableSubtitles.Services;
using MediaBrowser.Controller;
using MediaBrowser.Controller.Plugins;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;

namespace Jellyfin.Plugin.MovableSubtitles;

/// <summary>
/// Registers the services that get the client script into the web client.
/// </summary>
public class PluginServiceRegistrator : IPluginServiceRegistrator
{
    /// <inheritdoc />
    public void RegisterServices(IServiceCollection serviceCollection, IServerApplicationHost applicationHost)
    {
        serviceCollection.TryAddEnumerable(
            ServiceDescriptor.Transient<IStartupFilter, ScriptInjectionStartupFilter>());
        serviceCollection.TryAddEnumerable(
            ServiceDescriptor.Singleton<IHostedService, IndexHtmlInjectionService>());
    }
}
