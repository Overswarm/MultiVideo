# MultiVideo

A browser-based multi-video player that displays multiple videos simultaneously with customizable layouts.

## Quick Start

**Local videos (no server needed):** double-click `index.html` to open it in Chrome or Edge. Local files, random folder mode, layouts and presets all work straight from the file.

**YouTube / Twitch:** their embeds refuse to run from a `file://` page, so the page has to be served over `http(s)`. Either:

- run `start.bat` (Windows) or `start.sh` (macOS / Linux), which serves the folder on `http://localhost:8080` and opens it, or
- host the folder once (for example with GitHub Pages) and bookmark the URL. Local videos are still read straight from your disk; nothing is uploaded.

## Features

- **Multiple simultaneous videos** — local files (drag & drop or file picker) and URLs (YouTube, Twitch, direct video links). Note: Twitch doesn't play nice with multiple embed. If you have more than one, it is advised you download the file and run it locally.
- **Random from folder** — choose (or drop) a folder and the layout is filled with random videos from it: 1 for 1×1, 4 for 2×2, 16 for 4×4, and so on. When a video ends, another random one takes its place; nothing repeats until the whole folder has been shown. Changing layout adds or removes videos to match, files the browser can't play are skipped, and each video has a "Next" button on hover. The last folder can be reopened in one click.
- **13 layout presets** — 1×1 through 4×4 grids, theater modes, picture-in-picture, 1-top + N-bottom, center + surround
- **Auto-cycle** — when more videos are loaded than the layout has slots, automatically rotates through them on a configurable interval with ±N second jitter
- **Global controls** — Play all, Pause all, Mute all, Unmute all, Restart all
- **Per-video controls** — hover overlay with Solo Audio and Play/Pause
- **Fullscreen mode** — hides all UI so videos fill the entire screen with no borders
- **Presets** — save/load your video lists and layout settings; export/import as JSON for backup or sharing
- **Dark theme** — easy on the eyes

## Keyboard Shortcuts

| Key     | Action                       |
|---------|------------------------------|
| Space   | Toggle Play / Pause all      |
| M       | Toggle Mute / Unmute all     |
| L       | Next layout                  |
| F       | Toggle fullscreen            |
| C       | Toggle sidebar               |
| R       | Shuffle all (folder mode)    |
| Escape  | Exit fullscreen              |

## Supported URL Formats

| Service  | URL patterns                                                                 |
|----------|------------------------------------------------------------------------------|
| YouTube  | `youtube.com/watch?v=ID`, `youtu.be/ID`, `/live/ID`, `/shorts/ID`, `/embed/ID` |
| Twitch   | `twitch.tv/CHANNEL`, `twitch.tv/videos/ID`, `clips.twitch.tv/SLUG`          |
| Direct   | Any URL ending in `.mp4`, `.webm`, `.ogg`, `.mov`, `.m4v`                    |

## Notes

- **Local files** are the primary focus. YouTube and Twitch embeds work but have limited control (YouTube supports play/pause/mute via postMessage; Twitch control is more limited due to iframe restrictions).
- **Duplicate videos** are allowed — you can add the same video multiple times.
- **Presets with local files** persist across sessions in Chrome and Edge (the browser re-asks for file permission once per session). A preset saved in random folder mode remembers the folder, not the particular videos.
- **Formats**: whatever the browser can decode. MP4, WebM and most MKV/MOV files play; WMV and most AVI files do not and need converting.
- **Auto-cycle jitter**: setting interval to 90s with ±10s jitter means each swap happens after a random delay between 80–100 seconds.

## Browser Support

Designed for and tested in **Google Chrome**. Other Chromium browsers (Edge, Brave) should also work. Firefox and Safari have partial support (no File System Access API, so no persistent file presets).
