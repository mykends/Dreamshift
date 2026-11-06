# Dream Shift: design

Our entry for [Game Off 2026](https://itch.io/jam/game-off-2026), theme **SHIFT**.

> **You are the dreamer.** Walk freely through a house that rearranges itself. Hold Shift to slide the row or column you're standing in, and ride it to where you need to be. Every dream is seen from a different perspective.

## Current direction: free-roam (changed Nov 4)

After playing the turn-based demo, mm17 changed direction:
- **Free movement.** The player controls the dreamer directly with WASD or the arrow keys, in real time.
- **Shifting is a power used while moving.** **Hold Shift + a direction** to slide the row (left/right) or column (up/down) of the room you're standing in, and you ride along with it. Holding Shift shows which lines you can move. Pinned rooms lock their row and column.
- **Every level is a different dream with a different perspective.**
- **Every dream is procedurally generated (changed Nov 4).** See "Procedural dreams" below.

### Procedural dreams

Each of the 15 dreams is a **recipe**: fixed rules (perspective, board size, darkness, the Shade, how many pinned rooms, how hard it must be). A **seed** from 1 to 1000 turns the recipe into one arrangement of rooms. Every seed of a dream follows the same rules but has a different board, start, waking door, fragment and Shade position. That gives 15 × 1000 = 15,000 boards, and **the solver has checked every one of them ahead of time**.

Code: `src/procgen/` (pure, tested). Recipes are in `recipes.ts`.

| # | Dream | Act | View | Board | Wake in (shifts) |
|---|---|---|---|---|---|
| 1 | The Stairwell | whimsy | side | 3×3 | 1–2 (tutorial) |
| 2 | The Floor Plan | whimsy | top | 4×3 | 2 |
| 3 | Falling Up | whimsy | upside down | 4×3 | 2–3 |
| 4 | Something Follows | whimsy | top, dark, **Shade** | 5×3 | 3 |
| 5 | The Long Hall | whimsy | side | 5×3 | 3–4 |
| 6 | The Attic Below | surreal | upside down | 4×3 | 3–4 |
| 7 | Guest Rooms | surreal | top | 5×3 | 3–4 |
| 8 | Lights Out | surreal | side, dark | 4×3 | 3–4 |
| 9 | The Ceiling Garden | surreal | upside down | 5×3 | 4 |
| 10 | A House of Doors | surreal | top | 5×3 | 4–5 |
| 11 | It Knows the House | nightmare | side, **Shade** | 4×3 | 3–4 |
| 12 | Crawlspace | nightmare | upside down, dark, **Shade** | 4×3 | 3–4 |
| 13 | Hide and Seek | nightmare | top, dark, **Shade** | 5×3 | 4–5 |
| 14 | The Long Fall | nightmare | upside down, dark, **Shade** | 5×3 | 4–5 |
| 15 | Waking Hour | nightmare | side, dark, **Shade** | 5×3 | 5–6 |

From dream 2 on, the fragment costs 1–2 extra shifts. Dream names and memory lines past dream 4 are **placeholders** for us to rewrite.

**How a seed becomes a board:**
1. Candidate boards for (dream, seed) are built in a fixed order (attempt 0, 1, 2, …) from a seeded integer RNG. The same seed gives the same board in every browser.
2. A candidate is only kept if it passes every rule:
   - the waking door, the fragment and the Shade start out of reach
   - the Shade starts at least 2 rooms away (wraparound counted)
   - the solver finds the way out within the dream's par range
   - the fragment costs the right detour
   - on the shortest way out, the Shade can reach you at some point, so it matters
3. Within a dream, no two seeds share a board.
4. `npm run seeds` does this for all 15,000 on every CPU core (a few minutes) and writes the winning attempt numbers, the par of each seed and a checksum to `src/procgen/seeds.json` (about 130 KB). **The game never solves anything:** it rebuilds the board from the stored attempt number in well under a millisecond.

**In the game:**
- Entering a dream rolls a random seed and keeps it until you wake, so leaving and coming back gives the same board.
- **R** replays the same seed. **N** dreams it differently (a new seed).
- The seed shows top right and on the dream list.
- The wake screen compares your shifts with the fewest possible.
- `?seed=417` in the URL puts every dream on seed 417, for sharing and testing.

**Checks:**
- `npm test` rebuilds all 15,000 boards and compares them with the checksums, checks uniqueness, the par ranges and the starting rules, and re-solves a sample.
- `npm run seeds:check` re-solves all 15,000 with the solver.
- Change a recipe or the generator, and the tests fail until you run `npm run seeds` again.

### The Shade (the source of the nightmare)

Added Nov 4. Code: `src/dream/Shade.ts`; pathfinding in `src/dream/path.ts` (pure, tested).
- **It hunts the dreamer**, following a path tile by tile through open doorways only. Sealed openings stop it too.
- **It moves at 44 px/s**, against the player's 70–74, so you can outrun it but never lose it.
- **It floats.** It ignores gravity, shelves and ladder tops, so it also works in side views.
- **It rides along** when its row or column shifts, wrapping included. Your power is your defence: seal it off, or carry it away.
- **When there's no path to you, it waits in the dark** and drifts slowly toward you against the walls.
- **If it catches you**, the dream jolts with a red flash and "it found you", then **rewinds to just after your last shift**. The Shade freezes for 1.4 s and you get 2 s of grace. Z (undo) also freezes it briefly.
- **The screen reddens as it closes in.**
- **Level marker:** `!` sets the Shade's starting room.
- **Partly modelled by the solver:** it doesn't simulate the chase, but the generator requires that the Shade starts sealed off and out of reach, at least 2 rooms away, and that it can reach you at some point on the shortest way out.

**Dark dreams** (`"dark": true`) are lit only around the player, at the waking door, and a faint glimmer at the fragment. The Shade's eyes glow above the darkness. It's deliberately dim rather than black, so you can still plan shifts.

**What stays the same:** the room grid, doorway matching, wraparound and riding along, anchors, the waking door, fragments and memories, and the level file format. A level adds `"perspective": "side" | "top" | "flipped"`.

**Doorway rule in free-roam:** an opening only works if the room on the other side has a matching one. Otherwise it is sealed, drawn as boards nailed across the gap. This is the same rule as `canPass` in the logic.

**Player controls:**
- **Side and upside-down:** A/D move, Space jump. The "away from floor" key also jumps: W in normal gravity, S when upside down.
- **On ladders:** W/S climb.
- **Top-down:** WASD in eight directions.
- **Everywhere:** Z undoes the last shift, R restarts, Esc goes back to the dream list.

**Platforming feel:** jump buffer 130 ms, coyote time 90 ms, variable jump height (let go early for a hop). All values are in `FEEL` in `DreamScene.ts`.

**Room interiors:** each room is 10×8 tiles of 8 px. They're generated from the room's doors in `src/dream/layout.ts`, a pure module with tests. Collision is an invisible tilemap that's rebuilt after every shift.

**Level tools:**
- `npm run solve -- dream 7 417` prints dream 7 on seed 417 with its solution. Walking costs nothing, so it counts the shifts needed to wake and to collect the fragment.
- `npm run seeds` / `npm run seeds:check`: see "Procedural dreams".

**The earlier turn-based demo is still available at `?mode=turn`**, for comparison. The sections below describe the original plan. Where they conflict with this section, this section wins.

## Jam facts

- **Hard deadline:** Dec 1, 13:37 PST. **We submit Nov 30.**
- Source code must be in a **public GitHub repo**. Any engine is allowed.
- Rated on: Overall, Gameplay, Graphics, Audio, Innovation, Theme Interpretation.
- **Goal:** a finished, polished 10–15 minute game. Placing in Innovation or Theme is a bonus, not the target.

## Team

| Who | Time | Owns |
|---|---|---|
| mm17 | 5–6 h/day | Game logic (`src/logic`, pure TypeScript, unit tested), level solver, all level design |
| Colleague | 2–3 h/day | Everything in Phaser: rendering, animation, input, menus and level select, audio, effects, web build, itch page |

**The boundary:** `src/logic` never imports Phaser. Scenes read `GameState` and call `Session.act()`, `undo()` and `restart()`. Every rule lives in the logic layer, and only the presentation lives in scenes.

## Stack

Phaser 3.90, TypeScript, Vite, Vitest. The game is web only and played in the browser on itch.

```
npm run dev        # local dev server
npm test           # logic tests
npm run build      # typecheck + production build into dist/ (zip it for itch)
```

## Core loop

The level is a grid of **rooms**. Each room has 0–4 **doorways**. The player never controls the sleeper directly. They **slide a whole row or column one step**, and rooms that fall off one edge **wrap around** to the other.

Anything inside a moved room **rides along**: the sleeper, the Shade, the memory fragment and the waking door all move with it.

### One turn

1. The player slides one row or column, or **waits** (Space).
2. The **sleepwalker steps once.** It can only pass where both rooms have doors facing each other. It tries directions in this order: **straight, then right, then left, then back**. Grid edges are walls, and the walker never wraps around. If no way is open, it stays put.
3. *(Act 3)* **The Shade** steps one room toward the sleeper along open doorways.
4. Check the result: win, loss, or fragment collected.

### Win and lose

- **Win:** the sleeper enters the **waking door**. The door is a normal room, so it slides too, unless it is also anchored.
- **Lose:** the sleeper and the Shade end up in the same room, or the sleeper walks into a nightmare room. There is no game-over screen. The screen jolts for about a second, then **one undo rewinds the turn**.
- **Getting stuck is not a loss.** The player keeps sliding or undoes.
- There is no move limit, timer or par.
- Undo is unlimited (Z), restart is instant (R), and both also have buttons on screen.

### Memory fragments (optional challenge)

- One per level, **except tutorials**, so 15 in the full game and 3 in the demo. In a level that only teaches the basics, every spot we tried put the fragment on the shortest route, where it costs no detour.
- It sits in a room and rides along with it, and the sleeper collects it by passing through.
- It only counts if the sleeper also wakes up in the same run. Progress is saved in the browser's local storage, and the level select shows which fragments the player has.
- **Design rule:** never put the fragment on the easy route. Reaching it should cost a detour, a risky pass near the Shade, or a slide that isn't obvious.
- Each act's fragments unlock one line of story between acts. Collecting all 15 changes the ending.

## Room types and acts

| Act | Mood | Introduces |
|---|---|---|
| 1 | Whimsical: pastel, soft, floaty | Basic rooms (straight, corner, T, cross), **anchored rooms** (lock their row *and* column), the waking door. 2 tutorial levels + 5 levels |
| 2 | Surreal: colors drift, geometry feels off | **Spiral rooms**: rotate 90° clockwise every turn. 5 levels |
| 3 | Nightmare: desaturated, jitter, chromatic aberration | **Twin rooms**: swap places when either one is slid. **The Shade**: chases the sleeper, rides along like everything else. Optional nightmare rooms. 5 levels |

Each act follows the same pattern: one easy level introduces the new room type, about 3 levels combine it with earlier ideas, and one hard level closes the act.

**Grids grow from 3×3 to 6×6.**

**If we run late, cut levels, never acts.** The slide into nightmare is the whole point.

## Story

The dreamer is an adult avoiding a phone call they need to make. We never say exactly what it's about. The Shade is the dread. Fragments are short memories that slowly reveal it, and one line of text plays between acts. Waking up at the end means finally making the call.

Keep every text short: one line per fragment, one line per act break.

## Look and sound

*Updated Nov 4: the view changed from top-down to side-on, and the art style is now pixel art.*

- **2D pixel art, seen side-on, like a dollhouse.** Each room is a cut-away seen from the side.
  - East and west doorways are gaps in the side walls.
  - North and south doorways are hatches with ladders.
  - Empty cells are drifting dream fog in the night sky.
- **Mood reference:** [lenidev's Horror Pixel Art Assets](https://lenidev.itch.io/horror-pixel-art-assets). We take inspiration only and use none of its files, because the pack has no license. What we borrow:
  - chunky low-res characters
  - one warm light source per room (hanging bulbs with soft light)
  - furniture shapes
  - a dark night outside
- **Act 1 is pastel.** Rooms have pastel wallpapers and warm lamplight, set in a dusky indigo night. Acts 2–3 drift toward the reference's darker, desaturated horror palette.
- **Resolution:** 480×270, scaled up with nearest-neighbour filtering. Rooms are 36×36 px and the sleeper is 12×16 px.
- **Font:** Silkscreen (SIL Open Font License, `public/fonts/OFL.txt`). Use sizes 8, 16 or 24 px only.
- **Doorways must be readable by shape, not color**, so colorblind players can play.
- **Audio:** none in the demo. Later: CC0 sound effects (freesound.org) and one music track per act made in BeepBox or Bosca Ceoil, increasingly low-passed and pitched down, plus a mute button.
- **No generative AI** for art or music in the final game. Credit every asset on the itch page. Code is MIT.

### Art pipeline (placeholder → hand-drawn)

**Everything in `public/assets/` is placeholder art**, drawn in code by `tools/art/make_placeholder_art.py`. It must be redrawn by hand before submission.

To replace a placeholder:
1. Open the PNG in Aseprite or LibreSprite.
2. Redraw it at the **same size and file name**.
3. Stop running the script, because it overwrites `public/assets/`.

Each room is assembled from stacked layers, from back to front:
1. `wallpaper_*` (36×36)
2. wall decor (`prop_window`, `prop_picture`, `prop_frame_round`)
3. floor furniture (`prop_bed`, `prop_dresser`, …): sits on y = 32 and stays out of the centre lane, x 13–22
4. `prop_lamp` + `light_cone`, drawn with additive blending
5. `exit_door` + `exit_glow`, in the waking room only
6. `ladder_up` / `ladder_down`
7. `wall_w_*`, `wall_e_*`, `ceiling_*`, `floor_*` (open or closed)
8. `anchor_overlay`
9. `fragment`

Spritesheets:
- `sleeper.png`: 8 frames of 12×16. Idle 0–1, walk 2–5, climb or wake 6–7.
- `fragment.png`: 4 frames of 7×7.

## Controls

- **Arrow buttons** on both ends of every row and column. Click to slide one step. Arrows on locked lines are dimmed.
- **Z** undo, **R** restart, **Space** wait, each also a button on screen.
- Touch works without extra code. The layout scales to fit the screen.

## Level format

Levels live in `src/levels/*.json` and are registered in `src/levels/index.ts`.

```json
{
  "name": "Wake Up",
  "hint": "Click the arrows to slide the dream.",
  "walkerFacing": "E",
  "grid": [
    "-   EW  -",
    "E@  NS  WX",
    "-   NS  -"
  ]
}
```

Each cell is a token: **doors** (`N` `E` `S` `W` in any order, or `-` for no doors), followed by optional **markers**:

| Marker | Meaning |
|---|---|
| `@` | Sleeper starts here (exactly one) |
| `X` | Waking door (at least one) |
| `*` | Anchored room |
| `m` | Memory fragment (at most one) |

Optional fields:
- `hint`: one line under the board.
- `memory`: the line of story shown when the fragment is collected.

Add `?unlock` to the URL to open every level for playtesting.

Markers for spiral rooms, twin rooms, the Shade and nightmare rooms get added when those mechanics are built (Nov 13–20).

## Level tools

Both tools are terminal scripts and never ship with the game. They use the same logic code as the game.

**Solver.** It searches every possible sequence of moves, up to a depth limit, and reports:
- whether the level is solvable
- the shortest solution
- whether the fragment can be reached, and the shortest route that collects it
- warnings for levels that can be won just by waiting, unreachable fragments, and fragments on the shortest route

`npm test` also fails if any shipped level can't be solved.

```
npm run solve                      # every registered level
npm run solve -- pinned            # levels whose name contains "pinned"
npm run solve -- drafts/x.json     # a draft that isn't registered yet
```

**Generator.** It makes random layouts and keeps the ones the solver rates as interesting. Treat its output as raw material: a person still picks, edits and names each level. Levels 3–5 of the demo are generator picks.

```
npm run gen -- --w 4 --h 3 --min 4 --max 6 --pin-ends 1 --count 5 --seed 303
```

### What the solver taught us (Nov 4)

**Wraparound plus riding along is very strong.** If the sleeper's row or column can slide, sliding it "backwards" wraps the sleeper straight to the far side of the grid, often right next to the exit. Unconstrained levels collapse to 1–2 moves.

Design levels with this in mind:
- **Pin the ends.** Anchor the start room and the waking door (`--pin-ends 1`) so the player has to build a route instead of carrying the sleeper to the door.
- **Use anchors as pillars.** Anchored rooms, including anchored empty cells (`-*`), lock whole lines. They're the main tool for shaping a puzzle.
- **Check every level with the solver.** Our intuition about move counts was wrong every time.

## Schedule

| Dates | Milestone |
|---|---|
| Nov 4–6 | Repo, skeleton deployed to a private itch draft page, logic core. ✅ Done Nov 4: logic, solver, generator, and the Act 1 demo (title, level select, 5 levels, placeholder pixel art, saved progress, no audio). Not done: repo and itch draft |
| Nov 7–12 | Greybox with 5 levels, solver. **First outside playtest Nov 12.** If sliding rooms isn't fun, we find out here. |
| Nov 13–20 | Spiral rooms, twin rooms, the Shade, all 17 levels, level select, act transitions, fragment saving |
| Nov 21–24 | Art, audio, palette shift, animation polish. **Feature freeze Nov 24** |
| Nov 25–30 | Bug fixes only, second playtest, itch page (GIF, screenshots, description, credits), **submit Nov 30** |

**Playtest rule:** watch silently and don't explain. Every time you want to explain something, write it down. That's a design bug.
