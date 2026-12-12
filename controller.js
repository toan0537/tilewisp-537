// Tilewisp for battle.training. Each point gets a reusable distance field.
// The arena loads this file as a script and calls hello once per game.
const TILE = 65536;
const TURN = 4096;
const UNREACHABLE = 65535;
let board, rules, sites, walkable, routes;
let assignments, drivers;

function tileOf(position) {
  return (position.y >> 16) * board.width + (position.x >> 16);
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function difference(angle, current) {
  return ((angle - current + TURN * 1.5) % TURN) - TURN / 2;
}

function makeField(site) {
  const width = board.width;
  const size = board.terrain.length;
  const cost = new Uint16Array(size).fill(UNREACHABLE);
  const queue = new Int32Array(size);
  const steps = [-width, 1, width, -1];
  let head = 0;
  let tail = 0;

  // Aim for the interior of the scoring circle. Its exact centre may be blocked.
  const reach = Math.floor(site.radius / TILE) - 1;
  const cx = site.x >> 16;
  const cy = site.y >> 16;
  for (let y = Math.max(0, cy - reach); y <= Math.min(board.height - 1, cy + reach); y++) {
    for (let x = Math.max(0, cx - reach); x <= Math.min(width - 1, cx + reach); x++) {
      const tile = y * width + x;
      if (walkable[tile] && Math.hypot(x + 0.5 - site.x / TILE, y + 0.5 - site.y / TILE) <= reach) {
        cost[tile] = 0;
        queue[tail++] = tile;
      }
    }
  }
  while (head < tail) {
    const tile = queue[head++];
    const x = tile % width;
    for (let k = 0; k < steps.length; k++) {
      if ((k === 1 && x === width - 1) || (k === 3 && x === 0)) continue;
      const next = tile + steps[k];
      if (walkable[next] && cost[next] === UNREACHABLE) {
        cost[next] = cost[tile] + 1;
        queue[tail++] = next;
      }
    }
  }
  return cost;
}

function assign(live, points, side) {
  const centre = sites.reduce((best, site, i) => site.weight > sites[best].weight ? i : best, 0);
  const pool = live.slice();
  const jobs = new Map();

  function giveNearest(goal) {
    let best = -1;
    let shortest = UNREACHABLE;
    for (let i = 0; i < pool.length; i++) {
      const unit = pool[i];
      const steps = routes[goal][tileOf(unit)];
      if (steps === UNREACHABLE) continue;
      const cost = steps - (assignments.get(unit.id) === goal ? 8 : 0);
      if (cost < shortest) {
        best = i;
        shortest = cost;
      }
    }
    if (best >= 0) jobs.set(pool.splice(best, 1)[0].id, goal);
  }

  // Visit the smaller circles only once we own the largest one.
  giveNearest(centre);
  if (pool.length && points[centre].owner === side && points[centre].state === "held") {
    const flanks = sites.map((_, i) => i).filter(i => i !== centre);
    const nearby = i => Math.min(...pool.map(u => routes[i][tileOf(u)]));
    flanks.sort((a, b) => nearby(a) - nearby(b));
    for (const index of flanks) giveNearest(index);
  }
  while (pool.length) jobs.set(pool.pop().id, centre);
  assignments = jobs;
}

// Descend the field locally. A diagonal needs both adjacent edge tiles.
function waypoint(unit, goal) {
  const field = routes[goal];
  const width = board.width;
  let tile = tileOf(unit);
  if (field[tile] === 0) return sites[goal];
  for (let step = 0; step < 3 && field[tile] > 0; step++) {
    let best = tile;
    let cost = field[tile];
    const x = tile % width;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (x + dx < 0 || x + dx >= width) continue;
        const next = tile + dy * width + dx;
        if (!walkable[next] || field[next] >= field[tile]) continue;
        if (dx && dy && (!walkable[tile + dx] || !walkable[tile + dy * width])) continue;
        const rank = field[next] - 0.2 * rules.terrainSpeed[board.terrain[next]] / TILE;
        if (rank < cost) {
          best = next;
          cost = rank;
        }
      }
    }
    if (best === tile) break;
    tile = best;
  }
  return { x: (tile % width + 0.5) * TILE, y: (Math.floor(tile / width) + 0.5) * TILE };
}

function move(unit, goal, tick) {
  const driver = drivers.get(unit.id);
  const site = sites[goal];
  if (distance(unit, site) <= site.radius - TILE * 0.65) return {};
  driver.stuck = unit.blocked ? driver.stuck + 1 : 0;
  if (driver.stuck === 6) {
    driver.backUntil = tick + 14 + unit.id % 7;
    driver.turn *= -1;
  }
  if (tick < driver.backUntil) return { throttle: -TILE, steer: driver.turn * TILE };

  const next = waypoint(unit, goal);
  const angle = Math.atan2(next.y - unit.y, next.x - unit.x) * TURN / (2 * Math.PI);
  const delta = difference(angle, unit.heading);
  const turn = rules.units[unit.kind].turnRate;
  const steer = Math.round(Math.max(-1, Math.min(1, delta / turn)) * TILE);
  const throttle = Math.abs(delta) > 700 ? 0 : Math.abs(delta) > 300 ? TILE / 2 : TILE;
  return { steer, throttle };
}

function play(unit, contacts, tick) {
  const order = { id: unit.id, ...move(unit, assignments.get(unit.id), tick) };
  let closest = null;
  let best = Infinity;
  for (const c of contacts) {
    if (!c.seenBy.includes(unit.id)) continue;
    const priority = distance(c, unit) / TILE + 5 * c.hpFrac / TILE;
    if (priority < best) {
      best = priority;
      closest = c;
    }
  }
  if (closest) {
    order.aimAt = [closest.x, closest.y];
    const angle = Math.atan2(closest.y - unit.y, closest.x - unit.x) * TURN / (2 * Math.PI);
    if (unit.reload === 0 && unit.ammo !== 0 && Math.abs(difference(angle, unit.turret)) < 16) {
      order.fire = order.aimAt;
    }
  }
  return order;
}

globalThis.controller = {
  draft() {
    return ["mbt", "mbt", "mbt"];
  },
  hello(h) {
    board = h.map;
    rules = h.rules;
    sites = h.objectives;
    walkable = Uint8Array.from(board.terrain, kind => rules.terrainSpeed[kind] > 0);
    routes = sites.map(makeField);
    assignments = new Map();
    drivers = new Map();
    for (const unit of h.units) {
      drivers.set(unit.id, { stuck: 0, backUntil: 0, turn: unit.id % 2 ? 1 : -1 });
    }
  },
  tick(o) {
    if (!o.canMove) return { units: [] };
    const live = o.units.filter(unit => unit.alive);
    if (live.length !== assignments.size || o.tick % 80 === 0) assign(live, o.objectives, o.side);
    return { units: live.map(unit => play(unit, o.contacts, o.tick)) };
  },
};
