# GILB's Land

Make, preview and install themes and layouts for [GILB](https://github.com/AlanRSV/GILB), the firmware for
the SNOWSKY Echo Mini. Everything runs in your browser: open the player in Chrome or Edge on a computer and
save straight to it, or download the files and copy them over yourself.

A **bundle** is a colour theme and the layout that goes with it, made in one editor with one live preview
(the layout drawn in the theme's colours) and saved as two files of the same name:

- **Colours**: Modern (four colours make the other 21, or set all 25) or Retro (glass, ink and highlight;
  the player works out the rest). Colours from a picture. A Colour check shows every colour role.
- **Layout**: the Look's built-in one (no file), or your own: move, resize and add to what Now Playing,
  the lists, the header and the other screens show.
- **Save to player** writes both files and selects the layout; or download them.

Every preview shows the colours the player's 16-bit screen really shows. The files are read the way the
player reads them (a comment after a value, for example, makes the player skip that line, and the
site does the same).

The **Gallery** shows every bundle in its own colours and layout (GILB's built-in themes as starters; uploads
later): filters, search, a detail view of every screen, Add to player, Download and Remix.

Coming next (see [docs/PLAN.md](docs/PLAN.md)):
uploads for members of the GILB Testers Discord.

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
| `src/bundle.js` | the bundle editor: name, Look, colours, layout, save, download |
| `src/editor.js` | the editors' shared parts: colour state, colours from a picture, the layout panel and canvas |
| `src/gallery.js` | installing a bundle: what to write, and GILB/LOOK.TXT (the player switches to it) |
| `src/install.js` | installing a bundle on the open player (the editor and the gallery) |
| `src/galleryPage.js` | the Gallery: cards, filters, the detail view, Add to player, Remix |
| `src/player.js` | opening the player and writing to it |
| `server/server.js` | the server (static files now; uploads later) |
| `scripts/export-builtins.mjs` | the built-ins from the firmware source |
| `gallery/starters/` | the nine starter bundles (generated) |

## Licence

The code: MIT. Themes and layouts shared on the site: CC0 1.0.

The theme and layout editors started in [Echo Library](https://github.com/AlanRSV/musicorganizer)
(its commit 233135a).
