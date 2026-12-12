// Reproduce the local side-swapped comparison with the official public sample.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const sdk = resolve(process.argv[2] || "./sdk");
function checkedSource(name, expected) {
  const body = readFileSync(resolve(sdk, name));
  assert.equal(createHash("sha256").update(body).digest("hex"), expected, name + " changed");
  return body.toString("utf8");
}

checkedSource("arena-sim.mjs", "e1bb4b8845628237f9a420ae9f248d3b99ba227094936a4769385b6d78c8184a");
const starter = checkedSource("starter.js", "3751398937e00b8d5c7124b9e7aa5c7ed83abcf51c050c010fcda65597237082");
const { runMatch, verifyReplay, rulesHash } = await import(pathToFileURL(resolve(sdk, "arena-sim.mjs")));
const source = readFileSync(new URL("./controller.js", import.meta.url), "utf8");
const response = JSON.parse(readFileSync(resolve(sdk, "rules.json"), "utf8"));
const rules = response.rules ?? response;
assert.equal(rules.version, "s3.0.1");
assert.equal(rulesHash(rules), "9b40fd0b");

// The local SDK's revision table ends at s3.0.0. Carry its height clamp
// forward while using the s3.0.1 map mix from the published rules.
const options = { rules, terrain: { heightClamp: true } };
function player(script) {
  const board = {};
  Function("globalThis", script)(board);
  const original = board.controller;
  let failure;
  return {
    draft: h => original.draft?.(h),
    hello: h => original.hello(h),
    tick(o) {
      try {
        return original.tick(o);
      } catch (error) {
        failure = error;
        throw error;
      }
    },
    check() {
      if (failure) throw failure;
    },
  };
}

const games = { won: 0, lost: 0, drawn: 0 };
const sets = { won: 0, lost: 0, drawn: 0 };
for (let index = 111; index <= 130; index++) {
  const seed = (index * 2654435761) >>> 0;
  let points = 0;
  for (const side of [0, 1]) {
    const bot = player(source);
    const other = player(starter);
    const pair = side === 0 ? [bot, other] : [other, bot];
    const { final, replay } = runMatch(seed, ...pair, options);
    bot.check();
    other.check();
    assert.equal(verifyReplay(replay, options).ok, true, "Replay failed for seed " + seed);
    if (final.winner === side) {
      games.won++;
      points++;
    } else if (final.winner === 1 - side) {
      games.lost++;
    } else {
      games.drawn++;
      points += 0.5;
    }
  }
  if (points > 1) sets.won++;
  else if (points < 1) sets.lost++;
  else sets.drawn++;
}
console.log({ games, sets });
