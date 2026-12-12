// Procedural architectural maze generator for Sundial Labyrinth.
// Builds a braided spanning labyrinth with verified solvable seal keys, pressure-plate sluice
// gates, high-value cracked masonry shortcuts, brazier refill shrines, and patrolling Cinder Wards.

import { TILE, VAULT_SPECS } from './config.js';
import { createSeededRng, shuffleInPlace } from './prng.js';
import {
  CARDINAL_DIRS,
  analyzeDeadEnds,
  computeDistanceField,
  computeOptimalVaultRoute,
  isPassableTile,
  tileIndex,
} from './mazeAnalysis.js';

function carveSpanningMaze(cols, rows, rng) {
  const grid = new Uint8Array(cols * rows);
  grid.fill(TILE.WALL);

  const visited = new Uint8Array(cols * rows);
  const startX = 1;
  const startY = rows - 2;
  const stack = [{ x: startX, y: startY }];
  grid[tileIndex(startX, startY, cols)] = TILE.FLOOR;
  visited[tileIndex(startX, startY, cols)] = 1;

  while (stack.length > 0) {
    // 84% recursive backtracker (dramatic twisting halls) + 16% random active cell (organic branches)
    const pickIdx = rng() < 0.84 ? stack.length - 1 : Math.floor(rng() * stack.length);
    const current = stack[pickIdx];

    const candidates = [];
    for (let d = 0; d < 4; d += 1) {
      const nx = current.x + CARDINAL_DIRS[d].dx * 2;
      const ny = current.y + CARDINAL_DIRS[d].dy * 2;
      if (nx <= 0 || ny <= 0 || nx >= cols - 1 || ny >= rows - 1) continue;
      if (visited[tileIndex(nx, ny, cols)]) continue;
      candidates.push({ nx, ny, wx: current.x + CARDINAL_DIRS[d].dx, wy: current.y + CARDINAL_DIRS[d].dy });
    }

    if (candidates.length === 0) {
      stack[pickIdx] = stack[stack.length - 1];
      stack.pop();
      continue;
    }

    const chosen = candidates[Math.floor(rng() * candidates.length)];
    grid[tileIndex(chosen.wx, chosen.wy, cols)] = TILE.FLOOR;
    grid[tileIndex(chosen.nx, chosen.ny, cols)] = TILE.FLOOR;
    visited[tileIndex(chosen.nx, chosen.ny, cols)] = 1;
    stack.push({ x: chosen.nx, y: chosen.ny });
  }

  return grid;
}

function braidDeadEnds(grid, cols, rows, braidRatio, rng) {
  const deadEnds = [];
  for (let y = 1; y < rows - 1; y += 2) {
    for (let x = 1; x < cols - 1; x += 2) {
      let openCount = 0;
      const wallNeighbors = [];
      for (let d = 0; d < 4; d += 1) {
        const wx = x + CARDINAL_DIRS[d].dx;
        const wy = y + CARDINAL_DIRS[d].dy;
        const nx = x + CARDINAL_DIRS[d].dx * 2;
        const ny = y + CARDINAL_DIRS[d].dy * 2;
        if (grid[tileIndex(wx, wy, cols)] === TILE.FLOOR) {
          openCount += 1;
        } else if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && grid[tileIndex(nx, ny, cols)] === TILE.FLOOR) {
          wallNeighbors.push({ wx, wy });
        }
      }
      if (openCount === 1 && wallNeighbors.length > 0) {
        deadEnds.push({ x, y, wallNeighbors });
      }
    }
  }

  shuffleInPlace(deadEnds, rng);
  const toOpen = Math.floor(deadEnds.length * braidRatio);
  for (let i = 0; i < toOpen; i += 1) {
    const entry = deadEnds[i];
    const wall = entry.wallNeighbors[Math.floor(rng() * entry.wallNeighbors.length)];
    grid[tileIndex(wall.wx, wall.wy, cols)] = TILE.FLOOR;
  }
}

function pickFarthestExit(grid, cols, rows, start) {
  const dist = computeDistanceField(grid, cols, rows, start.x, start.y);
  let best = { x: cols - 2, y: 1, score: -1 };
  for (let y = 1; y < rows - 1; y += 1) {
    for (let x = 1; x < cols - 1; x += 1) {
      const idx = tileIndex(x, y, cols);
      if (grid[idx] !== TILE.FLOOR || dist[idx] < 6) continue;
      // Reward farthest graph distance while keeping the exit sanctum clear of the top-right minimap HUD
      const inMinimapCorner = x >= cols - 5 && y <= 4;
      const sanctumPull = (x / cols) * 3.5 + (1 - Math.abs(y / rows - 0.45)) * 4.0;
      const score = dist[idx] + sanctumPull - (inMinimapCorner ? 9 : 0);
      if (score > best.score) {
        best = { x, y, score };
      }
    }
  }
  return { x: best.x, y: best.y };
}

function placeCrackedShortcuts(grid, cols, rows, count, rng) {
  const candidates = [];
  for (let y = 1; y < rows - 1; y += 1) {
    for (let x = 1; x < cols - 1; x += 1) {
      const idx = tileIndex(x, y, cols);
      if (grid[idx] !== TILE.WALL) continue;

      const hOpen = grid[tileIndex(x - 1, y, cols)] === TILE.FLOOR && grid[tileIndex(x + 1, y, cols)] === TILE.FLOOR
        && grid[tileIndex(x, y - 1, cols)] === TILE.WALL && grid[tileIndex(x, y + 1, cols)] === TILE.WALL;
      const vOpen = grid[tileIndex(x, y - 1, cols)] === TILE.FLOOR && grid[tileIndex(x, y + 1, cols)] === TILE.FLOOR
        && grid[tileIndex(x - 1, y, cols)] === TILE.WALL && grid[tileIndex(x + 1, y, cols)] === TILE.WALL;

      if (!hOpen && !vOpen) continue;
      const ax = hOpen ? x - 1 : x;
      const ay = hOpen ? y : y - 1;
      const bx = hOpen ? x + 1 : x;
      const by = hOpen ? y : y + 1;
      const distFromA = computeDistanceField(grid, cols, rows, ax, ay);
      const detour = distFromA[tileIndex(bx, by, cols)];
      if (detour >= 6) {
        candidates.push({ x, y, detour });
      }
    }
  }

  candidates.sort((a, b) => b.detour - a.detour);
  const topBand = candidates.slice(0, Math.min(candidates.length, count * 4 + 4));
  shuffleInPlace(topBand, rng);

  const placed = [];
  for (const cand of topBand) {
    if (placed.length >= count) break;
    const tooClose = placed.some((p) => Math.abs(p.x - cand.x) + Math.abs(p.y - cand.y) < 4);
    if (tooClose) continue;
    grid[tileIndex(cand.x, cand.y, cols)] = TILE.CRACKED;
    placed.push({ x: cand.x, y: cand.y, detourSaved: cand.detour, breached: false });
  }
  return placed;
}

function selectSpacedFloorTiles(grid, cols, rows, distFromStart, reservedSet, desiredCount, minSpacing, minStartDist, preferHighDist, rng) {
  const pool = [];
  for (let y = 1; y < rows - 1; y += 1) {
    for (let x = 1; x < cols - 1; x += 1) {
      const idx = tileIndex(x, y, cols);
      if (grid[idx] !== TILE.FLOOR || reservedSet.has(idx)) continue;
      const d = distFromStart[idx];
      if (d < minStartDist) continue;
      pool.push({ x, y, idx, dist: d });
    }
  }

  if (preferHighDist) {
    pool.sort((a, b) => b.dist - a.dist);
  } else {
    shuffleInPlace(pool, rng);
  }

  const chosen = [];
  const sliceLen = preferHighDist ? Math.min(pool.length, Math.max(12, desiredCount * 8)) : pool.length;
  const subPool = pool.slice(0, sliceLen);
  if (preferHighDist) shuffleInPlace(subPool, rng);

  const ordered = preferHighDist ? subPool.concat(pool.slice(sliceLen)) : subPool;
  for (const cand of ordered) {
    if (chosen.length >= desiredCount) break;
    const farEnough = chosen.every((c) => Math.abs(c.x - cand.x) + Math.abs(c.y - cand.y) >= minSpacing);
    if (!farEnough) continue;
    chosen.push(cand);
    reservedSet.add(cand.idx);
  }
  return chosen;
}

function buildWardPatrol(grid, cols, rows, anchor, rng) {
  const route = [{ x: anchor.x, y: anchor.y }];
  let cx = anchor.x;
  let cy = anchor.y;
  let prevIdx = -1;

  for (let step = 0; step < 7; step += 1) {
    const nexts = [];
    for (let d = 0; d < 4; d += 1) {
      const nx = cx + CARDINAL_DIRS[d].dx;
      const ny = cy + CARDINAL_DIRS[d].dy;
      if (nx <= 0 || ny <= 0 || nx >= cols - 1 || ny >= rows - 1) continue;
      const nIdx = tileIndex(nx, ny, cols);
      if (grid[nIdx] !== TILE.FLOOR) continue;
      nexts.push({ x: nx, y: ny, idx: nIdx });
    }
    if (nexts.length === 0) break;
    const forward = nexts.filter((n) => n.idx !== prevIdx);
    const pool = forward.length > 0 ? forward : nexts;
    const pick = pool[Math.floor(rng() * pool.length)];
    prevIdx = tileIndex(cx, cy, cols);
    cx = pick.x;
    cy = pick.y;
    route.push({ x: cx, y: cy });
  }

  // Ping-pong patrol loop cleanly back to origin
  if (route.length > 2) {
    for (let i = route.length - 2; i >= 1; i -= 1) {
      route.push({ x: route[i].x, y: route[i].y });
    }
  }
  return route;
}

function placeSwitchesAndGates(grid, cols, rows, start, exit, keys, switchCount, reservedSet, rng) {
  const switches = [];
  const gates = [];
  if (switchCount <= 0) return { switches, gates };

  const distFromStart = computeDistanceField(grid, cols, rows, start.x, start.y);
  const corridorGates = [];

  for (let y = 1; y < rows - 1; y += 1) {
    for (let x = 1; x < cols - 1; x += 1) {
      const idx = tileIndex(x, y, cols);
      if (grid[idx] !== TILE.FLOOR || reservedSet.has(idx)) continue;
      if (distFromStart[idx] < 5) continue;

      // Only place sluice gates inside narrow 2-wall choke passages (reads instantly!)
      const hChoke = grid[tileIndex(x - 1, y, cols)] === TILE.FLOOR && grid[tileIndex(x + 1, y, cols)] === TILE.FLOOR
        && grid[tileIndex(x, y - 1, cols)] === TILE.WALL && grid[tileIndex(x, y + 1, cols)] === TILE.WALL;
      const vChoke = grid[tileIndex(x, y - 1, cols)] === TILE.FLOOR && grid[tileIndex(x, y + 1, cols)] === TILE.FLOOR
        && grid[tileIndex(x - 1, y, cols)] === TILE.WALL && grid[tileIndex(x + 1, y, cols)] === TILE.WALL;
      if (!hChoke && !vChoke) continue;
      corridorGates.push({ x, y, idx, orientation: hChoke ? 'v' : 'h', dist: distFromStart[idx] });
    }
  }

  shuffleInPlace(corridorGates, rng);

  for (let sId = 0; sId < switchCount; sId += 1) {
    let placedGate = null;
    for (const cand of corridorGates) {
      if (reservedSet.has(cand.idx)) continue;
      const tooClose = gates.some((g) => Math.abs(g.x - cand.x) + Math.abs(g.y - cand.y) < 5);
      if (tooClose) continue;

      // Temporarily close candidate gate and check what cells remain reachable from start
      grid[cand.idx] = TILE.GATE_CLOSED;
      const reachableWithoutGate = computeDistanceField(grid, cols, rows, start.x, start.y);

      // Find a pressure plate strictly on the reachable side, spaced nicely from start & gate
      const plateCandidates = [];
      for (let py = 1; py < rows - 1; py += 1) {
        for (let px = 1; px < cols - 1; px += 1) {
          const pIdx = tileIndex(px, py, cols);
          if (grid[pIdx] !== TILE.FLOOR || reservedSet.has(pIdx)) continue;
          const dStart = reachableWithoutGate[pIdx];
          if (dStart < 3 || dStart > 18) continue;
          const manhattanToGate = Math.abs(px - cand.x) + Math.abs(py - cand.y);
          if (manhattanToGate < 2 || manhattanToGate > 10) continue;
          plateCandidates.push({ x: px, y: py, idx: pIdx });
        }
      }

      if (plateCandidates.length === 0) {
        grid[cand.idx] = TILE.FLOOR;
        continue;
      }

      const plate = plateCandidates[Math.floor(rng() * plateCandidates.length)];
      const switchObj = { id: sId, x: plate.x, y: plate.y, pressed: false, toggleCount: 0 };
      const gateObj = {
        id: gates.length,
        switchId: sId,
        x: cand.x,
        y: cand.y,
        orientation: cand.orientation,
        initialOpen: false,
        isOpen: false,
      };

      switches.push(switchObj);
      gates.push(gateObj);
      const verify = computeOptimalVaultRoute({ cols, rows, grid, start, exit, keys, switches, gates });
      if (verify.solvable) {
        reservedSet.add(cand.idx);
        reservedSet.add(plate.idx);
        placedGate = gateObj;
        break;
      }

      // Roll back if gate + switch ever harmed exact solvability
      switches.pop();
      gates.pop();
      grid[cand.idx] = TILE.FLOOR;
    }

    if (!placedGate) break;
  }

  return { switches, gates };
}

export function generateVaultMaze(vaultIndex, seedInput) {
  const spec = VAULT_SPECS[Math.max(0, Math.min(VAULT_SPECS.length - 1, vaultIndex))];
  const effectiveSeed = ((Number(seedInput) || 1042) + spec.id * 7919) >>> 0;
  const rng = createSeededRng(effectiveSeed);
  const { cols, rows } = spec;

  const grid = carveSpanningMaze(cols, rows, rng);
  braidDeadEnds(grid, cols, rows, spec.braidRatio, rng);

  const start = { x: 1, y: rows - 2 };
  const exit = pickFarthestExit(grid, cols, rows, start);
  const distFromStart = computeDistanceField(grid, cols, rows, start.x, start.y);

  const reserved = new Set([
    tileIndex(start.x, start.y, cols),
    tileIndex(exit.x, exit.y, cols),
  ]);

  const keyTiles = selectSpacedFloorTiles(
    grid,
    cols,
    rows,
    distFromStart,
    reserved,
    spec.keyCount,
    5,
    Math.min(7, Math.floor(cols * 0.4)),
    true,
    rng,
  );
  const keys = keyTiles.map((k, idx) => ({ id: idx, x: k.x, y: k.y, collected: false }));

  const crackedWalls = placeCrackedShortcuts(grid, cols, rows, spec.crackedCount, rng);

  const { switches, gates } = placeSwitchesAndGates(
    grid,
    cols,
    rows,
    start,
    exit,
    keys,
    spec.switchCount,
    reserved,
    rng,
  );

  const shrineTiles = selectSpacedFloorTiles(
    grid,
    cols,
    rows,
    distFromStart,
    reserved,
    spec.shrineCount,
    5,
    4,
    false,
    rng,
  );
  const shrines = shrineTiles.map((s, idx) => ({ id: idx, x: s.x, y: s.y, used: false }));

  const wardAnchors = selectSpacedFloorTiles(
    grid,
    cols,
    rows,
    distFromStart,
    reserved,
    spec.wardCount,
    6,
    6,
    false,
    rng,
  );
  const wards = wardAnchors.map((w, idx) => {
    const patrol = buildWardPatrol(grid, cols, rows, w, rng);
    return {
      id: idx,
      x: w.x + 0.5,
      y: w.y + 0.5,
      patrol,
      waypointIdx: patrol.length > 1 ? 1 : 0,
      speed: 1.55 + spec.id * 0.14,
      phase: rng() * Math.PI * 2,
    };
  });

  const routeInfo = computeOptimalVaultRoute({ cols, rows, grid, start, exit, keys, switches, gates });
  const parSteps = routeInfo.solvable
    ? routeInfo.parSteps
    : Math.max(18, distFromStart[tileIndex(exit.x, exit.y, cols)] + keys.length * 8);

  const anchorSet = [
    tileIndex(start.x, start.y, cols),
    tileIndex(exit.x, exit.y, cols),
    ...keys.map((k) => tileIndex(k.x, k.y, cols)),
    ...switches.map((s) => tileIndex(s.x, s.y, cols)),
    ...shrines.map((s) => tileIndex(s.x, s.y, cols)),
  ];
  const deadEndInfo = analyzeDeadEnds(grid, cols, rows, anchorSet);

  let totalFloorTiles = 0;
  for (let i = 0; i < grid.length; i += 1) {
    if (isPassableTile(grid[i]) || grid[i] === TILE.GATE_CLOSED) totalFloorTiles += 1;
  }

  return {
    spec,
    vaultIndex,
    seed: Number(seedInput) || 1042,
    cols,
    rows,
    grid,
    start,
    exit,
    keys,
    crackedWalls,
    switches,
    gates,
    shrines,
    wards,
    parSteps,
    optimalPath: routeInfo.optimalPath,
    deadEndDepth: deadEndInfo.depth,
    deadEndDraftDx: deadEndInfo.draftDx,
    deadEndDraftDy: deadEndInfo.draftDy,
    totalFloorTiles,
  };
}
