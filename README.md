# Grimoire

A Storyteller's tracker for in-person social deduction games: Werewolf, Mafia, and scripts you import as
JSON. Players keep their real cards; the app keeps track of the game. How it is built and what it gave:
`ARCHITECTURE.md`.

Fan-made; not affiliated with any game's publisher.

## Needs

Node.js 22.12 or later (tested on 26), with npm.

## Set up and run

```bash
npm install
npm run dev     # the app, at http://localhost:5173
npm run play    # the app plus game rooms for players' phones on the same Wi-Fi
```

## Put it online

| Where | What works | How |
| --- | --- | --- |
| Netlify, GitHub Pages, any static host | The app only (no players' phones) | `npm run build`, publish `dist/` (`netlify.toml` is set up) |
| Cloudflare | The app, players' phones and game sharing | `npm run deploy` |

## Check

```bash
npx tsc -b && npm run lint && npm test
```

## Licence

No licence chosen yet: all rights reserved. The welcome screen's models, textures and sounds are CC0 or
CC-BY, credited in `public/entry/CREDITS.txt`.
