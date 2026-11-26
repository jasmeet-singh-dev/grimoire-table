# Architecture: what we built and what it gave

## The big picture

```text
 Storyteller's browser                         Players' phones
 ┌──────────────────────┐                      ┌────────────────┐
 │ React app (src/)     │                      │ Player page    │
 │  game rules          │   WebSocket          │ (src/player)   │
 │  game state (store)  │◄──────┐      ┌──────►│                │
 └──────────────────────┘       │      │       └────────────────┘
                              ┌─┴──────┴─┐
                              │ Room     │  laptop: server/
                              │ server   │  online: cloudflare/
                              └──────────┘
```

- **The app** runs in the browser: a single-page app (React + TypeScript, built with Vite). The game's
  state lives in a store (Zustand) and is saved in the browser (localStorage), so a refresh loses nothing.
- **The rules** are plain functions: the game so far plus an action gives the next state. No screen code
  is mixed in, so they are easy to test.
- **Characters** are written in a small rule language (JSON "blocks", `src/rules/blocks.json`). An
  imported script's ability text is read into those blocks, so new characters work without new code.
- **Players' phones** are optional. They connect to a room through a WebSocket. The room is a relay: it
  passes each phone only what that player may see.

## The parts

| Folder | What it does |
| --- | --- |
| `src/app` | Which screen is showing (welcome, grimoire, player page) |
| `src/components` | The Storyteller's screens: seat circle, side panel, night and day steps |
| `src/game` | The rules: phases, night order, voting, deaths, win checks, the end-of-game report |
| `src/rules` | The rule language and its reader |
| `src/scripts` | Importing a script and reading each character's ability |
| `src/balance` | Setup counts and the setup advisor (a small trained model) |
| `src/store` | Game state and browser saving |
| `src/net` | Rooms: message format, room logic, seating, the Storyteller's connection |
| `src/player` | A player's own screen |
| `src/entry` | The 3D welcome table (three.js) |
| `server/` | The room server for a laptop on home Wi-Fi |
| `cloudflare/` | The same rooms online: one Worker, one Durable Object per room |
| `packs/` | Werewolf and Mafia characters in the rule language |
| `tests/` | Tests (Vitest), laid out like `src/` |

## What we did, and the result of each

- **Rule language and reader.** Werewolf and Mafia are written in it; imported scripts are read into it,
  and the script sheet names any character whose night steps had to be guessed.
- **Setup advisor.** Trained on simulated games played by learning agents (the simulation itself is not
  part of this copy). In the simulation, the agents' Mafia town wins 29.5% against 11.8% for lynching at
  random (Braverman, Etesami & Mossel 2008); against real online Werewolf games (Wu et al. 2024) town
  wins are 37% against 49%, so the advisor gives a rough guide, not exact odds.
- **Players' phones.** A room per game with a typed code (QR as an extra). Players wait until the
  Storyteller lets them in, sit down by themselves, and see only the public view and their own private
  view. The same room logic (`src/net/rooms.ts`) runs on the laptop and on Cloudflare. Result: a full
  10-player game ran through the real buttons with no errors, and attack checks (36 on the laptop server,
  45 on Cloudflare) all passed.
- **Game history and sharing.** Finished games are saved in the browser with an end-of-game report.
  "Share this game" sends one finished game without names, only when you press Send.

## How a game with phones flows

1. The Storyteller opens a room and gets a code.
2. Players type the code and wait at the door.
3. The Storyteller lets them in; they take seats.
4. Each change is sent as a public view (everyone) and a private view (one per player).
5. When the game ends the room is deleted; online, an idle room is also deleted after 12 hours.
