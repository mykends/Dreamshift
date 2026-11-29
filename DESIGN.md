# Dream Shift: design

Our entry for [Game Off 2026](https://itch.io/jam/game-off-2026), theme **SHIFT**.

> **You are the dreamer.** Walk freely through a house that rearranges itself. Hold Shift to slide the row or column you're standing in, and ride it to where you need to be. Every dream is seen from a different perspective.

## Current direction: free-roam (changed Nov 4)

After playing the turn-based demo, mm17 changed direction:
- **Free movement.** The player controls the dreamer directly with WASD or the arrow keys, in real time.
- **Shifting is a power used while moving.** **Hold Shift + a direction** to slide the row (left/right) or column (up/down) of the room you're standing in, and you ride along with it. Holding Shift shows which lines you can move, and you keep moving while you hold it. You also keep moving while the house slides: your room carries its own collision along (`ride` in `DreamScene.ts`), so you can walk, jump and climb inside it mid-shift. Its doorways stay shut until it settles. Pinned rooms lock their row and column.
- **Every level is a different dream with a different perspective.**
- **Every dream is procedurally generated (changed Nov 4).** See "Procedural dreams" below.

### Procedural dreams

Each of the 15 dreams is a **recipe**: fixed rules (perspective, board size, darkness, the Shade, how many pinned rooms, how hard it must be). A **seed** from 1 to 1000 turns the recipe into one arrangement of rooms. Every seed of a dream follows the same rules but has a different board, start, waking door, fragment and Shade position. That gives 15 × 1000 = 15,000 boards, and **the solver has checked every one of them ahead of time**.

Code: `src/procgen/` (pure, tested). Recipes are in `recipes.ts`.

| # | Dream | Act | View | Board | Pattern | Rule | Wake in (shifts) |
|---|---|---|---|---|---|---|---|
| 1 | The Stairwell | whimsy | side | 3×3 | staircase | (tutorial) | 1–2 |
| 2 | The Floor Plan | whimsy | top | 4×3 | ring | | 2–3 |
| 3 | Falling Up | whimsy | upside down | 4×3 | shafts | | 2–3 |
| 4 | Something Follows | whimsy | top, dark | 5×3 | corridor | **the Shade** hunts you | 3 |
| 5 | The Long Hall | whimsy | side, scrolls | 8×3 | hall | **only rows slide** | 3–4 |
| 6 | The Attic Below | surreal | upside down | 4×3 | zigzag | **linked rows**: same-colour rows slide together | 3–4 |
| 7 | Guest Rooms | surreal | top | 5×3 | hotel | **key and lock** | 3–4 |
| 8 | Lights Out | surreal | side, dark | 4×3 | staircase | **lightning**: sudden strikes every 6.5–9.5 s, thunder after; visited rooms stay faint | 3–4 |
| 9 | The Ceiling Garden | surreal | upside down | 5×3 | cascade | **one-way drops** (arrows), one is a trap | 3–4 |
| 10 | A House of Doors | surreal | top | 5×3 | islands | **numbered doors** join rooms anywhere | 3–5 |
| 11 | It Knows the House | nightmare | side, Shade | 5×3 | lamplit | **lamplight**: the Shade can't enter lit rooms | 3–4 |
| 12 | Crawlspace | nightmare | upside down, dark, Shade | 5×3 | tunnels | **candles**: the dark thickens with every shift; with none left only the door and the memory glow | 3–4 |
| 13 | Hide and Seek | nightmare | top, dark, Shade | 5×3 | loop | **hide**: it seeks you by sight; every room has a wardrobe, safe unless it saw you get in | 3–4 |
| 14 | The Long Fall | nightmare | side, Shade, scrolls | 5×5 | descent | **the descent**: only rows slide, each floor one step out of line | 4–5 |
| 15 | Waking Hour | nightmare | all three, Shade | 5×3 | zigzag | **every view**: side → above → upside down with each shift | 3–4 |

From dream 2 on, the fragment costs 1–2 extra shifts. The memory lines are final (see "Story"); dream names may still change.

### Pattern dreams (changed Nov 7)

mm17 played all 15 and found the random boards felt random, and dreams 5–15 felt like repeats of 1–4. The rules now:
- **Every dream has its own approach to level design.**
- **Players solve with logic and by following patterns.** Nothing hidden, no chained side effects to predict. Memorising is fine if it's easy.
- **Boards feel deliberate, not random.**

So a pattern dream starts as a **tidy house** with a shape you can read, and the dream knocks a few lines out of place (`scramble`). You repair it. Rooms that aren't part of the pattern are solid, so every room is the route, the fragment's alcove, the Shade's lair, or a wall. Code: `src/procgen/patterns.ts`.

| Pattern | Tidy house | What you read off the board |
|---|---|---|
| staircase | one staircase from a bottom corner to the opposite top corner, a landing with the fragment | a step out of place |
| ring | a ring hallway, start and waking door on opposite sides | two ways round: fix the cheaper one |
| shafts | a spine along the top or bottom, shafts off it, door at the end of the full-height one | which shaft leads to the door |
| corridor | one long winding corridor, the fragment's alcove and the Shade's lair off it | follow the corridor, mind the lair |
| hall | three floors of identical segments, a ladder at the same spot in each; only rows slide | line up the ladders (the repetition is easy to keep in mind off-screen) |
| zigzag | a Z: top bar, middle bar, bottom bar | which bar is out of line (in dream 6, top and bottom move as one) |
| hotel | a corridor along the middle, guest rooms above and below | which guest room has the key |
| cascade | three floors, a drop from each to the next, one trap drop | which drop is the right one; you can't go back |
| islands | three islands joined by numbered doors | where each numbered door comes out |
| lamplit | the corridor with two lit rooms | where the lit rooms can wall the Shade off |
| tunnels | a long tunnel at the top and bottom, joined by one or two shafts | the cheapest way across, with few candles |
| loop | a rectangle loop in the middle (the Shade starts on it), a corridor in from the left and out to the right | where to cross, and where to hide |
| descent | a tall house, one short hall per floor; floor k is knocked k steps | the first floor tells you every other floor |

`npm run measure -- <dream ids>` shows how often a dream's generator passes the solver and how many distinct boards it can make (each needs over 1000).

### Every dream its own rule (built Nov 7)

From dream 5 on, every dream adds one rule, stated in a line under the board and named on the dream list. Every rule is visible and consistent: nothing hidden, nothing chained.

| Rule | Where it lives | How it shows |
|---|---|---|
| only rows slide | `GameState.slides`, `isLineLocked` | lock icons on columns |
| linked rows | `GameState.linked`, `linesOf`, `shift` | coloured bars with a link at both ends; Shift lights both rows |
| key and lock | `Room.key` (`k`); solver tracks "has held the key" | key in a guest room, lock over the door, key in the HUD |
| lightning | `LevelFile.lightning` (scene only) | a strike every 6.5–9.5 s: flash, flicker, flash, fade (~1 s), then a thunder shake; visited rooms stay faint |
| one-way drops | lowercase door letter = in-only; `canPass` | no ladder back, arrows at the hatch |
| numbered doors | `Room.portal` (`1`–`9`); `reachableRooms` | numbered pads; step on one, come out of its twin |
| lamplight | `Room.lamp` (`L`); the generator's Shade check | warm rooms; the Shade stops at the threshold, it can't catch you inside |
| candles | `LevelFile.candles` (scene only), budget = max(par + 2, fragment par + 1) | candles in the HUD; the light shrinks and the dark thickens, undo gives a candle back; at zero you can barely see yourself |
| hide | `DreamRecipe.seek` (scene only) | it sees you in its room or one open doorway away; when it loses you it checks where it last saw you, then searches room to room. A wardrobe in every room hides you, unless it saw you get in ("it saw you hide") |
| the descent | a pattern that knocks every floor one step further | tall house, the camera follows you down |
| every view | `LevelFile.cycle` (scene only) | the view changes after each shift; "next shift:" in the HUD |

**How a seed becomes a board:**
1. Candidate boards for (dream, seed) are built (from the pattern, or from random rooms for dreams without one) in a fixed order (attempt 0, 1, 2, …) from a seeded integer RNG. The same seed gives the same board in every browser.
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

Reworked Nov 7 (mm17: it should make navigating the house harder and add urgency to your choices, never force you to mash keys). Code: brain in `DreamScene.shadeBrain`, body in `src/dream/Shade.ts`, pathfinding `findWeightedPath` in `src/dream/path.ts`.

- **It hunts by sight and sound.** You only see it when it's in your field of vision: your room, a room joined to yours by an open doorway, or close enough to touch. It fades in and out. A faint red tint warns you when it's near but out of sight.
- **Every shift and every undo makes a sound.** It comes to where it heard you (22 px/s). While you stand and think, it wanders nearby rooms (14 px/s). Planned shifts are safe; spamming them brings it to you.
- **When it first sees you, it stops and stares for 1.1 s** (the camera twitches), then comes for you at 30 px/s. You walk at 70-74, so you always have time to react. It doesn't stop again if you dodge in and out of view (4 s memory).
- **It drifts through walls, slowly:** a third of its speed inside a wall, and its pathfinding prefers doorways when they're near. Lit rooms (dream 11) stay closed to it.
- **It rides along** when its room shifts, like everything else.
- **If it catches you, the dream starts over** (same arrangement). Undo doesn't freeze or move it.
- Tuning lives in `SHADE` in `Shade.ts`.

### No luck (Nov 7)

Every board must be solved by reading it, not by shifting at random. The generator plays each candidate 200 times as a random player (walk anywhere you can, slide that row or column either way, for twice the fewest shifts) and rejects it if luck wakes you too often: 30% for the tutorial, 15% for The Floor Plan, 10% for the rest of act 1, 8% after that. The HUD shows how many shifts it takes ("wake in 3 shifts"), so you work out which lines are out of place instead of guessing.

**Dark dreams** (`"dark": true`) are lit only around the player, at the waking door, and a faint glimmer at the fragment. The Shade's eyes glow above the darkness. It's deliberately dim rather than black, so you can still plan shifts. The open doorways of the room you're in glow softly and flare up for a moment after every shift or undo, so you can tell whether a shift opened a way through or left you facing a wall. No glow means a wall (`findDoorways` in `DreamScene.ts`).

**What stays the same:** the room grid, doorway matching, wraparound and riding along, anchors, the waking door, fragments and memories, and the level file format. A level adds `"perspective": "side" | "top" | "flipped"`.

**Doorway rule in free-roam:** an opening only works if the room on the other side has a matching one. Otherwise it is sealed, drawn as boards nailed across the gap. This is the same rule as `canPass` in the logic.

**Player controls.** Two layouts, picked on the dream list (C toggles, saved in `dreamshift.settings.v1`, see `src/view/settings.ts`):
- **Classic (default):** WASD or arrows move; Shift + WASD or arrows shifts.
- **Split:** IJKL or arrows move; Shift + WASD shifts. One hand moves while the other shifts, for chases.
- In both, holding Shift doesn't stop you: you can run and shift at the same time. Shift + a movement key in the split layout just moves.
- **Side and upside-down:** left/right move, Space jumps. The "away from floor" key also jumps: up (W or I) in normal gravity, down (S or K) upside down.
- **On ladders:** up/down climb.
- **Top-down:** all four directions, eight-way.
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

## Story (rewritten Nov 7)

Inspired by Jung's *Man and His Symbols*. Code: `src/story.ts` (pure, tested); the shard lines are `memory` on each recipe in `src/procgen/recipes.ts`.

**Premise.** The dreamer stopped answering an older sibling's calls. For years the sibling called every Sunday at seven, and always called first. Then came a bad joke, a silence that got easier each week, and a draft that starts with "I'm sorry." Tonight the dreamer dreads the call they should make.

**What the symbols mean.**
- **The house is the dreamer's mind.** In Jung's own house dream, each floor down was an older layer of the psyche.
- **The Shade is the dreamer's shadow,** the part they run from. Von Franz: the shadow "may be base or evil… It may, however, be an impulse toward growth" (p. 216).
- **The twist:** the Shade has been carrying the dreamer's phone all along. It isn't chasing them away, it's bringing them back. Source: the dream on p. 193, where the burglars tormenting a woman turn out to be "disguised artists" who drop their threat once she sees their gift.
- **SHIFT also means a change of attitude.** Jung reads crossing water as "a fundamental change of attitude" (p. 199). The ending is about turning toward the Shade, not away.
- **The dream repeats.** A recurring dream comes back until its message gets through (Henry, p. 281). That is the story reason for new seeds: **N** dreams the house again on another night.

The sibling is never named or gendered ("they"), and neither is the dreamer.

### Hints without any shards

Players should see that there is a story before they understand it.

| Hint | What players see | Explained by | Status |
|---|---|---|---|
| Night clock | each dream card shows a time, from 1:12 at dream 1 to 7:00 at Waking Hour (`NIGHT_CLOCK`) | shard 5: "Every Sunday, seven sharp" | built |
| The phone | one phone in every dream (`phoneRoom`, `PHONE` in `house.ts`), never in the start room, the waking door, the shard's room, the key's room or the Shade's lair. Still in act 1, buzzes now and then in act 2, rings in act 3. No longer a random act 3 oddity | shards 14 and 15 | built |
| Torn memory | a missed shard shows on the wake screen with every word of 4+ letters blanked: "the _____ is ____ ____ on the __________." (`tear`) | collecting it | built |
| The real bedroom | the dream list is the dreamer's bedroom, dim and empty; each shard puts an object back (the sweater on the chair, the bunk-bed photo, the key) | the shard each object belongs to | **todo (art + scene)** |
| The Shade's shape | in act 3 its silhouette matches the dreamer's, with something small glowing in its hands | shards 14 and 15 | **todo (art)** |

### The 15 shards

Each line ties to the rule of its dream. Keep every line under 80 characters (a test checks this).

| # | Dream | Rule it echoes | Shard |
|---|---|---|---|
| 1 | The Stairwell | tutorial | The phone is face down on the nightstand. |
| 2 | The Floor Plan | ring hallway | They drew this house on a napkin: your room, my room, the good stairs. |
| 3 | Falling Up | upside down | You slept head to foot in the top bunk. Upside down, on purpose. |
| 4 | Something Follows | the Shade appears | There was something in the hall at night. They said it was the boiler. |
| 5 | The Long Hall | identical segments | Every Sunday, seven sharp. They always called first. |
| 6 | The Attic Below | linked rows | When they moved out, their things went up to the attic. |
| 7 | Guest Rooms | key and lock (Bluebeard's room) | You still have a key to their flat. You never used it. |
| 8 | Lights Out | lightning, visited rooms stay faint | One Sunday you watched it ring until it stopped. |
| 9 | The Ceiling Garden | one-way drops | Your last message was a joke. You can't take it back. |
| 10 | A House of Doors | doors that join distant rooms | There is a draft that starts with "I'm sorry." |
| 11 | It Knows the House | lamplight | The Shade speaks in your voice. |
| 12 | Crawlspace | candles run out | Twelve missed calls. The last one was this morning. |
| 13 | Hide and Seek | wardrobes | You always hid in the wardrobe. They always came looking. |
| 14 | The Long Fall | the descent | Its hands are full. It has been holding your phone. |
| 15 | Waking Hour | every view | It was never chasing you away. It was bringing you back. |

Act 1 is how it was, act 2 is what went wrong, act 3 is what the Shade is. Shard 12 adds dread (has something happened to them?), and only the true ending answers it.

### Between acts

The wake screen of each act's last dream (5, 10, 15) shows the act's line (`INTERLUDES`). Each line has five parts, one per dream of the act; a part shows torn until that dream's shard is collected.

1. You had / someone / who always / called / first.
2. You stopped / picking up, / and then / you didn't know / how to start.
3. The thing in the house / is the part of you / that still / wants / to call.

### Endings (`ENDING`)

- **Fewer than 15 shards:** "You wake at seven. The phone buzzes, face down." / "1 missed call." / "You'll dream the house again tonight."
- **All 15:** "You wake at seven and turn the phone over." / "It rings once. Someone picks up."
- **Stretch, only if there's time before the freeze:** with 14 shards going into Waking Hour, the Shade waits by the door holding the phone instead of chasing, and you walk to it. This needs a passive-Shade recipe flag, and that breaks the generator's check that the Shade can reach you on the way out.

## The house (Nov 7)

Every dream happens in **your house**. Each room on a board is one of its rooms, and each dream is made of the rooms that fit it (Guest Rooms: bedrooms; Crawlspace: the cellar). Code: `src/dream/house.ts`.

| Room | Wallpaper | Furniture (side) | On the wall |
|---|---|---|---|
| bedroom | lavender | bed, dresser, wardrobe, teddy | window, picture, photo, mirror |
| kitchen | mint | fridge, stove, sink | calendar, window, wall phone |
| bathroom | sky | tub, toilet | mirror |
| living room | rose | sofa, TV, plant, bookcase | picture, photo, window |
| study | peach | desk (with the phone), bookcase, chair | calendar, wall phone |
| hall | peach | coat rack, clock, plant | mirror, photo, wall phone |
| attic | planks | boxes, trunk, teddy | |
| cellar | stone | boxes, pipes, trunk | |

**The dream puts odd things in the house**, more often and stranger each act (40% / 60% / 80% of rooms):
- **Act 1:** a floating teacup, a fish swimming through the air, a tiny door, a cloud under the ceiling, an upside-down picture.
- **Act 2:** a melting clock, stairs into the wall, a door on the wall, an eye in the wallpaper that follows you, a chair on the ceiling.
- **Act 3:** the phone, ringing, everywhere; phone cords hanging like vines; handprints; faceless portraits; a figure in the window; a dripping ceiling.

Rooms that aren't there tonight are the inside of the house's walls (studs and lath), not sky. Acts 2 and 3 tint the house greyer.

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
- **Audio (Nov 22):** human-made CC0 music and sound effects, picked by mm17 from OpenGameArt, Freesound and Kenney instead of composing in BeepBox. Every file is credited in `CREDITS.md`. Code is in `src/audio.ts`:
  - **Music:** one track per dream (`DREAM_TRACKS`). Act 1 has lullabies, except dream 4, which gets the spooky music-box waltz as a first glimpse of the Shade. Act 2 uses the surreal pack and act 3 the nightmare tracks. The wake screen after dream 15 plays the sad music box. Music loads lazily and crossfades. The same track keeps playing through a restart.
  - **The house gets heavier:** shifting sounds like a drawer in act 1, a chest in act 2 and stone in act 3. Sound effects are pitched down 0, 150 and 300 cents by act. The shard note and the waking chime are never detuned.
  - **The Shade:** your heartbeat gets louder and faster as it closes in. Being caught is a low boom.
  - **Rules:** thunder follows lightning, rain falls in Lights Out, a match strikes when the candles are lit, numbered doors whoosh, wardrobes creak, the key jingles and unlocks the door, and in act 3 the phone rings the first time you enter its room. On the true ending it rings once.
  - **Even levels (Nov 22):** every file is levelled when it's encoded (`tools/encode-audio.sh`). One-shot sounds all match in loudness, footsteps sit 5 dB lower, and loops and music are levelled by LUFS. The code plays everything at one volume. The few deliberate differences (buttons a little softer, the heartbeat following the Shade, a wardrobe door eased shut) are in `MIX` and at the call site.
  - **Settings:** the dream select screen has separate music and sound levels (−/+ in steps of 10%, default 80%). They're remembered per browser and apply at once. M mutes everything on any screen. No low-pass filter yet.
- **Art is made with generative AI; music and sound are human-made CC0.** Credit every asset on the itch page. Code is MIT.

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

Each cell is a token: **doors** (`N` `E` `S` `W` in any order, or `-` for no doors; lowercase = a drop you can come in through but never leave by), then optional **markers**:

| Marker | Meaning |
|---|---|
| `@` | Sleeper starts here (exactly one) |
| `X` | Waking door (at least one) |
| `*` | Anchored room |
| `m` | Memory fragment (at most one) |
| `!` | The Shade starts here |
| `k` | The key: the waking door is locked until you've held it |
| `L` | A lamp: the Shade can't enter this room |
| `1`–`9` | Joined to the other room with the same number |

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
