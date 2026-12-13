# JellyFin Movable and Sizable Subtitles

Better subtitle control for Jellyfin: move and resize subtitles while you watch, with a
mouse on a PC or with your fingers on a phone.

The plugin adds a **move / resize subtitles** button (four arrows) to the video player's
button bar, next to the subtitle (CC) button. It opens an adjust mode on top of the video:

| Input    | Move                         | Resize                 |
| -------- | ---------------------------- | ---------------------- |
| Mouse    | drag anywhere on the video   | scroll wheel           |
| Touch    | drag with one finger         | pinch with two fingers |
| Keyboard | arrow keys (Shift = bigger steps) | `+` / `-`         |
| Toolbar  |                              | slider, `A-`, `A+`     |

`Reset` (or `0`) puts everything back, `Done` (or `Esc` / `Enter`) closes adjust mode.
The video keeps playing underneath, so you see the result immediately.

Position and size are remembered per browser / device, so a phone and a PC each keep their
own placement. They are stored relative to the screen size, so they survive fullscreen and
rotating the phone.

## What it works with

It works with every way the Jellyfin web client draws subtitles:

- text subtitles drawn by the browser (SRT / VTT in Chrome, Edge, Safari),
- text subtitles drawn by Jellyfin's own element (Firefox, iOS, "Custom" subtitle styling),
- ASS / SSA and PGS subtitles, which are painted on a canvas.

Limits worth knowing:

- **Burned-in subtitles cannot be moved** - they are part of the picture. If Jellyfin
  transcodes with burn-in, choose a different subtitle delivery or a text track.
- ASS / PGS are images, so making them much larger looks softer, and very wide lines can be
  cut off at the screen edges.
- It runs in the **web player**: browsers on desktop and phone, and the Jellyfin apps that
  use the web player. In the Android app set *Settings -> Client settings -> Video player
  type* to **Web player**; the native ExoPlayer, TV apps and Swiftfin draw subtitles
  themselves and are not affected.
- iPhone Safari switches to the system fullscreen player, which no web page can draw over;
  adjust before going fullscreen.

## Install (the same way you add any Jellyfin plugin repository)

In Jellyfin, go to **Dashboard -> Plugins -> Repositories -> + New Repository** and add:

| Field           | Value                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| Repository Name | `Movable and Sizable Subtitles`                                                                            |
| Repository URL  | `https://raw.githubusercontent.com/MiloFluff/jellyfin-resizable-and-moveable-subtitles/main/manifest.json` |

Then open the plugin catalog, install *Movable and Sizable Subtitles* and **restart Jellyfin**.
After the restart reload the web client once (close the tab / app and open it again).

Updating works the same way: install the new version from *My Plugins*, restart Jellyfin,
reload the web client.

## Manual install

1. Download the latest `movable-subtitles_*.zip` from the [Releases page](https://github.com/MiloFluff/jellyfin-resizable-and-moveable-subtitles/releases).
2. Extract it into a new folder called `MovableSubtitles` inside your Jellyfin `plugins` directory:
   - Linux: `/var/lib/jellyfin/plugins/MovableSubtitles/`
   - Windows: `%ProgramData%\Jellyfin\Server\plugins\MovableSubtitles\`
   - Docker: `/config/plugins/MovableSubtitles/` (mapped volume)
3. Restart Jellyfin.

## Configuration

**Dashboard -> Plugins -> Movable and Sizable Subtitles**:

- Enable / disable the plugin
- Remember position and size per device
- Default subtitle size (%) for devices that have not picked their own

## Troubleshooting

Open the browser console (F12) on the Jellyfin page. You should see:

```
[MovableSubtitles] script loaded v1.2.0
[MovableSubtitles] ready v1.2.0
[MovableSubtitles] button added to the player controls   <- once a video is playing
```

- **Nothing is logged**: the script tag is not in the page. Check that the plugin is listed
  as *Active* under *My Plugins* and that Jellyfin was restarted after installing. The
  server log has a line starting with `Movable Subtitles v...` that says how the script is
  being added.
- **Logged, but no button**: open
  `http://<your-server>/MovableSubtitles/config` - it should show `"Enabled":true`.
- `MovableSubtitles.open()` in the console opens adjust mode directly.

## How it works

While Jellyfin serves the web client's `index.html`, the plugin adds one `<script>` tag to
the response. Nothing on disk is modified, so it also works when the web client directory is
read-only (Docker images, distribution packages), and uninstalling the plugin leaves nothing
behind. The script itself is served by the plugin at `/MovableSubtitles/script.js`.

In the player, the position is applied with a single generated stylesheet; with the default
position and size no styles are applied at all.

## Building from source

```sh
dotnet build Jellyfin.Plugin.MovableSubtitles/Jellyfin.Plugin.MovableSubtitles.csproj -c Release
```

The compiled `Jellyfin.Plugin.MovableSubtitles.dll` under
`Jellyfin.Plugin.MovableSubtitles/bin/Release/net8.0/` is the file Jellyfin loads.

## Compatibility

- Jellyfin 10.9 and newer (target ABI `10.9.0.0`), developed against the 10.11 web client
- .NET 8.0

## License

No license yet - all rights reserved by the authors.
