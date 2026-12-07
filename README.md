# EmojiCraft

An offline emoji reference and copy desk for Windows, built with Electron. Search
the full Unicode set, copy instantly, collect a string in the copy bar, and switch
between light and dark themes.

![EmojiCraft, light theme](docs/screenshots/emojicraft-light.png)

## Features

- **Full Unicode set.** 3,998 entries: 1,958 base emoji plus 2,040 skin-tone
  variants, with Emoji 18.0 data and CLDR annotations.
- **Instant copy.** Click a tile to copy it; shift-click or right-click to append
  it to the copy bar. The details panel offers both actions too.
- **Search that keeps up.** Name, keyword, and shortcode matching, with a clear
  button and `Esc` to reset.
- **Category browsing.** Ten groups with live counts and an optional skin-tone
  filter.
- **Light and dark themes.** Instant palette swap; the choice persists between
  launches.
- **Fully offline.** Emoji data and both typefaces ship inside the app. Artwork
  uses the bundled Noto Color Emoji font, so coverage and rendering are identical
  on every machine.
- **Keyboard friendly.** Arrow-key grid navigation, `Ctrl+F` to search, and
  `Ctrl+Enter` to copy the copy bar.

## Download

Get the latest Windows portable build from
[Releases](https://github.com/sonuslucis-debug/EmojiCraft/releases/latest).
`EmojiCraft-0.1.0-portable.exe` is self-contained; run it directly, no installer
or admin rights needed. It is unsigned, so SmartScreen may ask for confirmation
the first time (More info → Run anyway).

## Run in development

Requires Node.js 22.12 or newer.

```sh
npm install
npm start
```

The dataset is committed, so `npm start` works straight after install. To rebuild
it from `emojibase-data`:

```sh
npm run data
```

## Build

### Windows portable executable

```sh
npm run dist
```

Output: `release/EmojiCraft-0.1.0-portable.exe`. The portable build is a single
self-contained executable; no installer or admin rights are required.

### macOS

`npm run dist:mac` produces a `.dmg` in `release/`. Build it **on macOS** —
electron-builder cannot cross-compile a signed or notarized Mac app from Windows.
Without a Developer ID certificate the app is unsigned; recipients may need to
right-click → Open the first time. For distribution, set `CSC_LINK` and
`CSC_KEY_PASSWORD` (or use a keychain identity) and enable notarization.

## Verify

```sh
npm run smoke
```

This launches the real window and checks the grid, search, clipboard, copy bar,
category filter, skin-tone toggle, theme switch, and Emoji 18 glyph rendering.
It writes `artifacts/smoke-report.json` and fresh screenshots to `artifacts/`
(both are ignored by Git). The bundled font can be audited separately:

```sh
pip install fonttools
python scripts/check-font-coverage.py
```

## Project layout

```
src/main/          Electron main process, preferences, clipboard IPC
src/main/preload.js  Narrow contextBridge API
src/renderer/      UI markup, styles, data, bundled fonts
scripts/           Dataset generator, smoke test, font coverage check
build/             Packaging icon
docs/screenshots/  README screenshots
```

## Data and licences

Emoji annotations come from [Emojibase](https://emojibase.dev/) 18.0.0 (MIT),
which in turn draws on Unicode CLDR. Interface type is Montserrat and emoji
artwork is Noto Color Emoji; both are licensed under the SIL Open Font License
1.1. See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) for the full texts.

EmojiCraft is © Sonus Lucis. Design by
[Sonus Lucis](https://sonuslucis.com).
