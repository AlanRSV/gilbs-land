# GILB's Land

Make, preview and install themes and layouts for [GILB](https://github.com/AlanRSV/GILB), the firmware for
the SNOWSKY Echo Mini. Everything runs in your browser: open the player in Chrome or Edge on a computer and
save straight to it, or download the files and copy them over yourself.

- **Modern themes**: four colours make the other 21, or set all 25 yourself. Colours from a picture.
- **Retro themes**: glass, ink and highlight; the player works out the rest.
- **Layouts**: move, resize and add to what Now Playing, the lists, the header and the other screens show.

Every preview shows the colours the player's 16-bit screen really shows. The files are read the way the
player reads them (a comment after a value, for example, makes the player skip that line, and the
site does the same).

Coming next (see [docs/PLAN.md](docs/PLAN.md)): one editor for a theme and its layout together, a gallery of
bundles starting with GILB's built-in themes, and uploads for members of the GILB Testers Discord.

## Develop

Node 20 or newer.

```bash
npm install
npm run dev          # the site, with live reload
npm test             # the tests
npm run build        # the site into dist/
npm start            # serves dist/ (PORT, default 3000), as on Railway
```

The built-in themes and layouts come from the firmware: with a GILB checkout next to this one
(`../ReChord`), `npm run builtins` regenerates `src/builtins.gen.js` and `gallery/starters/`, and
`npm test` fails when they no longer match.

## Layout of the repo

| Path | What |
| --- | --- |
| `src/themes.js` | the 25 colours, RGB565, the built-ins, reading and writing theme files as the player does |
| `src/layouts.js` | layout files: read, write, draw |
| `src/themepreview.js` | the preview screens |
| `src/gallerylint.js` | the strict checks for shared files (editor, server, tests) |
| `src/editor.js` | the Modern, Retro and layout editors |
| `src/player.js` | opening the player and writing to it |
| `server/server.js` | the server (static files now; uploads later) |
| `scripts/export-builtins.mjs` | the built-ins from the firmware source |
| `gallery/starters/` | the nine starter bundles (generated) |

## Licence

The code: MIT. Themes and layouts shared on the site: CC0 1.0.

The theme and layout editors started in [Echo Library](https://github.com/AlanRSV/musicorganizer)
(its commit 233135a).
