# dsh-launch-screen

A full-screen startup animation for the [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) Web GUI. Drop in your own clip and the app opens with it — once per launch, always skippable.

![Launch screen](assets/screenshot-1.png)

## Features

- **Once per launch**: the Host publishes a launch id; the browser remembers the last id it played. Refreshing or opening another tab does not replay the clip. Restarting DeepSeek Harness starts a new launch, so the clip plays again.
- **Always dismissible**: click anywhere, press Esc, or use the "skip" pill. A failed video closes itself immediately; blocked sound falls back to muted.
- **Sound adjustable, with preview**: the default is sound-off. Turn on **Settings → General → Boot animation sound** to start with sound, and use **Preview** to see and hear the change immediately. Browsers may still block sound-on autoplay; the animation then falls back to muted instead of closing.
- **Self-contained media**: the clip lives in `media/main.mp4` and is served by this plugin's Host half over HTTP, with byte-range support for seeking. Nothing outside the package is read at runtime.
- **Theme-aware controls**: skip and sound buttons inherit the app's font and use neutral overlay styling.

## Install

From npm:

```sh
dsh plugin add dsh-launch-screen
```

From GitHub:

```sh
dsh plugin add Neil-Lowden/dsh-launch-screen
```

From a local checkout:

```sh
dsh plugin add /path/to/dsh-launch-screen
```

Then enable **Launch screen** in Settings → Plugins (or `dsh plugin enable dsh-launch-screen`) and restart DeepSeek Harness.

## Settings and preview

Open **Settings → General** and find **Boot animation sound**:

- **Preview** plays the real clip full-screen with the current choice; the preview does not use up this launch's animation, so the next real launch still plays.
- The switch decides whether the clip starts with sound on the next launch. The speaker button inside the animation still toggles sound for that playback.
- The preference is stored in the browser (`localStorage`), so it is per browser profile, not per machine.

## Replace the animation

Replace `media/main.mp4` with another H.264/AAC MP4 and reload. The clip is read from disk per request, so a local link install needs no reinstall. Keep the file reasonably small — it is downloaded in full by the browser on first play (the route supports single byte ranges, so seeking works).

## Files

| Path | Purpose |
| --- | --- |
| `index.js` | Host half: `/boot-animation/launch.json` and `/boot-animation/media/main.mp4` (GET/HEAD, byte ranges) |
| `client.js` | Client half: launch gate, overlay, skip/sound controls, Settings → General row and preview |
| `media/main.mp4` | The clip (1280×720, H.264/AAC, 24 fps, 8.04 s) |
| `cordis.patch.yml` | Registers the bundle |
| `locale/*.json` | Plugin title/description |
| `icon.svg` / `icon.png` | Loader icon |
| `screenshots.json` | Storefront screenshots |
| `assets/` | Screenshot images |

## Notes and limits

- Requires the Web GUI over HTTP with this plugin's Host half running. If the page is ever loaded from `file://`, relative media URLs cannot resolve and the animation is skipped.
- The animation appears after React mounts, so it does not cover the pre-React boot screen.
- The clip is not transcoded: it is exactly the file at `media/main.mp4`.
- Removing or moving this package directory breaks a link install; a normal install is unaffected.
- The bundled clip is third-party artwork — replace it with your own if you redistribute this plugin without permission.

## License

[MIT](LICENSE)
