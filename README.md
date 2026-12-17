# Grimoire

A Storyteller's companion for social deduction games played at a real table: Werewolf, Mafia, and any
script you import as JSON. Players keep their real cards; the grimoire keeps track of everything else.

- **Runs the night** in wake order: who to wake, what to say, and the true (or false) answer.
- **Runs the day:** nominations, votes, executions, and who has won.
- **Puts players' phones in the game** if you want: type a room code, wait at the door, and see your own
  character and the town.
- **Suggests balanced setups**, learned from simulated games.

How it is built, and what it gave: [ARCHITECTURE.md](ARCHITECTURE.md).

> Fan-made; not affiliated with any game's publisher.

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
