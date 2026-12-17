# Architecture: what we built and what it gave

Grimoire runs in the browser. The Storyteller holds the grimoire; players can follow on their phones
through a small room server. Nothing about the game leaves the table unless the Storyteller chooses to
share a finished one.

## How the parts fit together

```mermaid
flowchart LR
    subgraph app["Storyteller's browser"]
        UI["Screens<br/>src/components"]
        G["Game rules<br/>src/game"]
        ST["Game state<br/>Zustand store"]
        ADV["Setup advisor<br/>src/balance"]
    end

    subgraph rooms["Game rooms"]
        R["Room logic<br/>src/net/rooms.ts"]
        L["Laptop server<br/>server/"]
        CF["Cloudflare Worker<br/>one Durable Object per room"]
    end

    B[("Rule language<br/>src/rules/blocks.json")]
    S[("Browser storage<br/>localStorage")]
    J["Imported script<br/>JSON"]
    P1["Player's phone<br/>src/player"]
    P2["Player's phone"]

    UI --> G --> ST --> UI
    ST --> S
    ADV --> UI
    J -->|ability text read into blocks| B
    B --> G
    ST <-->|WebSocket| R
    R <-->|WebSocket| P1
    R <-->|WebSocket| P2
    R --- L
    R --- CF
```

- **The rules are plain functions:** the game so far plus an action gives the next state. No screen code is
  mixed in, so they are easy to test.
- **Characters are data, not code.** Each ability is written as JSON "blocks". An imported script's
  ability text is read into blocks, so new characters work without new code.
- **One room logic for both servers.** The laptop and Cloudflare run the same `rooms.ts`; only the
  network around it differs.
- **Nothing is lost on a refresh:** the game is saved in the browser after every change.

## A game with players' phones

```mermaid
sequenceDiagram
    participant ST as Storyteller
    participant R as Room
    participant P as Player's phone

    ST->>R: open a room
    R-->>ST: room code, for example EMBER-52-K7QM
    P->>R: join with the code and a name
    R-->>ST: someone is waiting at the door
    ST->>R: let them in
    R-->>P: you are in
    Note over ST,R: the player sits down by themselves<br/>at the seat with their name, or the first free one
    loop every change in the game
        ST->>R: public view + one private view per player
        R-->>P: the public view + only this player's private view
    end
    ST->>R: end the game
    R-->>P: the game is over
    Note over R: the room is deleted<br/>(online, also after 12 idle hours)
```

Nobody sees anything before they are let in, and no phone ever gets another player's private view.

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
| `cloudflare/` | The same rooms online |
| `packs/` | Werewolf and Mafia characters in the rule language |
| `tests/` | Tests (Vitest), laid out like `src/` |

## What we did, and what it gave

### The rule language and its reader

Werewolf and Mafia are written in it, and imported scripts are read into it. The script sheet names any
character whose night steps had to be guessed, so the Storyteller knows what to double-check.

### The setup advisor

It was trained on simulated games played by learning agents (the simulation itself is not part of this
copy).

| Check | Agents | Comparison |
| --- | --- | --- |
| Mafia town wins | 29.5% | 11.8% lynching at random (Braverman, Etesami & Mossel 2008) |
| Werewolf town wins | 37% | 49% in 18,847 real online games (Wu et al. 2024) |
| Evil caught on day 1 (Werewolf) | 10% | 37% in real games |

The agents beat random play by far but read the table worse than people do, so the advisor is a rough
guide, not exact odds.

### Players' phones

Rooms with a typed code (the QR code is only a shortcut), a door the Storyteller opens, automatic seating,
and a separate private view for each player.

**Result:** a full 10-player game ran through the real buttons with no errors, and every attack check
passed: 36 on the laptop server and 45 on Cloudflare.

### Game history and sharing

Finished games are saved in the browser with an end-of-game report. "Share this game" sends one finished
game, without names, only when the Storyteller presses Send.
