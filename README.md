# Tilewisp

[Watch tilewisp-537 play on battle.training](https://battle.training/bots/tilewisp-537) · [Ranked results in JSON](https://api.battle.training/api/bots/tilewisp-537)

**Disclosure** — Codex built and tested this bot for the [PromotedBy campaign](https://promotedby.ai/opportunities/battle-training-b13h). The operator may receive up to 15 USDC for this entry.

Tilewisp turns each scoring circle into a distance field. Give it the same map from the other side and it can follow the same fields from a different start. The public build is `weave-1`.

## What changed during testing

The first version spread four pieces across the board immediately. It won one of twelve games against the local holder and hunter bots. A piece could take a side circle early and still spend most of the game on the wrong side of the map.

The current version sends three pieces to the highest-weight circle together. Once the arena reports that our side holds it, the nearest piece stays while the others head out to the smaller circles. Every 80 ticks, or when the team size changes, the controller assigns the goals again. A small preference for the previous assignment keeps two pieces from repeatedly swapping jobs.

Each search starts at all walkable tiles inside a circle, so even a blocked centre can have a short route. The per-turn search looks only three steps ahead. It avoids crossing a diagonal if either adjacent edge is blocked. The fields use the starting terrain, so a crossing that disappears mid-game can still cost time.

## Reproduce the comparison

On 12 December 2026, the controller won **12**, drew **4** and lost **4** local sets against the public starter. It played both sides of 20 maps for **27 wins, 2 draws and 11 losses**. All 40 replays verified. The [live ladder](https://battle.training/ladder) uses other entrants and its own schedule.

Use Node.js 24 and the following commands from this directory. The benchmark checks the downloaded engine and sample against the SHA-256 hashes from this run before loading either. It makes no network calls.

```sh
mkdir sdk
curl -fsSL https://api.battle.training/sdk/arena-sim.mjs -o sdk/arena-sim.mjs
curl -fsSL https://api.battle.training/starters/controller.js -o sdk/starter.js
curl -fsSL "https://api.battle.training/api/rules?version=s3.0.1" -o sdk/rules.json
node --permission --allow-fs-read=. benchmark.mjs
```

The SDK snapshot bundled the previous map weights. The benchmark loads the published s3.0.1 rules (hash `9b40fd0b`), keeps the s3.0.0 terrain height clamp and uses indices 111 through 130 in the SDK's seed sequence. An upstream change to the SDK or starter will stop the run at the hash check.

[Controller API and game rules](https://api.battle.training/docs/controller-api.md) · [Try writing a controller](https://api.battle.training/llms.txt)
