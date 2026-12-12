// Graph analysis for Sundial Labyrinth: BFS distance fields, dead-end pruning, A* mouse pathing,
// and exact multi-key/sluice-switch shortest-path Par solver.

import { TILE } from './config.js';

export const CARDINAL_DIRS = Object.freeze([
  Object.freeze({ dx: 0, dy: -1, name: 'N' }),
  Object.freeze({ dx: 1, dy: 0, name: 'E' }),
  Object.freeze({ dx: 0, dy: 1, name: 'S' }),
  Object.freeze({ dx: -1, dy: 0, name: 'W' }),
]);

export function tileIndex(x, y, cols) {
  return y * cols + x;
}

export function isPassableTile(tileValue) {
  return tileValue === TILE.FLOOR || tileValue === TILE.GATE_OPEN;
}

export function computeDistanceField(grid, cols, rows, startX, startY, allowTile = isPassableTile) {
  const dist = new Int16Array(cols * rows);
  dist.fill(-1);
  const startIdx = tileIndex(startX, startY, cols);
  if (!allowTile(grid[startIdx])) return dist;

  const queue = new Int32Array(cols * rows);
  let head = 0;
  let tail = 0;
  dist[startIdx] = 0;
  queue[tail++] = startIdx;

  while (head < tail) {
    const curr = queue[head++];
    const cx = curr % cols;
    const cy = (curr - cx) / cols;
    const nextDist = dist[curr] + 1;

    for (let d = 0; d < 4; d += 1) {
      const nx = cx + CARDINAL_DIRS[d].dx;
      const ny = cy + CARDINAL_DIRS[d].dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const nIdx = ny * cols + nx;
      if (dist[nIdx] !== -1 || !allowTile(grid[nIdx])) continue;
      dist[nIdx] = nextDist;
      queue[tail++] = nIdx;
    }
  }
  return dist;
}

export function findTilePath(grid, cols, rows, fromX, fromY, toX, toY, restrictMask = null) {
  if (fromX === toX && fromY === toY) return [{ x: fromX, y: fromY }];
  if (toX < 0 || toY < 0 || toX >= cols || toY >= rows) return null;
  const targetIdx = tileIndex(toX, toY, cols);
  if (!isPassableTile(grid[targetIdx])) return null;
  if (restrictMask && !restrictMask[targetIdx]) return null;

  const total = cols * rows;
  const gScore = new Int16Array(total);
  const cameFrom = new Int32Array(total);
  const closed = new Uint8Array(total);
  gScore.fill(32760);
  cameFrom.fill(-1);

  const startIdx = tileIndex(fromX, fromY, cols);
  gScore[startIdx] = 0;

  const open = [startIdx];
  const fScore = new Int16Array(total);
  fScore.fill(32760);
  fScore[startIdx] = Math.abs(toX - fromX) + Math.abs(toY - fromY);

  while (open.length > 0) {
    let bestPos = 0;
    let bestF = fScore[open[0]];
    for (let i = 1; i < open.length; i += 1) {
      const candF = fScore[open[i]];
      if (candF < bestF) {
        bestF = candF;
        bestPos = i;
      }
    }

    const curr = open[bestPos];
    open[bestPos] = open[open.length - 1];
    open.pop();

    if (curr === targetIdx) {
      const path = [];
      let trace = curr;
      while (trace !== -1) {
        const tx = trace % cols;
        const ty = (trace - tx) / cols;
        path.push({ x: tx, y: ty });
        trace = cameFrom[trace];
      }
      path.reverse();
      return path;
    }

    if (closed[curr]) continue;
    closed[curr] = 1;

    const cx = curr % cols;
    const cy = (curr - cx) / cols;
    const tentativeG = gScore[curr] + 1;

    for (let d = 0; d < 4; d += 1) {
      const nx = cx + CARDINAL_DIRS[d].dx;
      const ny = cy + CARDINAL_DIRS[d].dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const nIdx = ny * cols + nx;
      if (closed[nIdx] || !isPassableTile(grid[nIdx])) continue;
      if (restrictMask && !restrictMask[nIdx] && nIdx !== startIdx) continue;
      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = curr;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + Math.abs(toX - nx) + Math.abs(toY - ny);
        open.push(nIdx);
      }
    }
  }
  return null;
}

/**
 * Iterative leaf-peeling dead-end detector.
 * Returns { depth: Uint8Array, draftDx: Int8Array, draftDy: Int8Array } where depth > 0 marks
 * corridor cells belonging to a fruitless dead-end branch (containing no anchor cell), and
 * (draftDx, draftDy) points outward from the sealed wall toward the main labyrinth.
 */
export function analyzeDeadEnds(grid, cols, rows, anchorIndices) {
  const total = cols * rows;
  const degree = new Int8Array(total);
  const peeled = new Uint8Array(total);
  const depth = new Uint8Array(total);
  const draftDx = new Int8Array(total);
  const draftDy = new Int8Array(total);
  const anchors = new Uint8Array(total);

  for (const idx of anchorIndices) {
    if (idx >= 0 && idx < total) anchors[idx] = 1;
  }

  const queue = [];
  for (let y = 1; y < rows - 1; y += 1) {
    for (let x = 1; x < cols - 1; x += 1) {
      const idx = y * cols + x;
      if (!isPassableTile(grid[idx])) continue;
      let deg = 0;
      for (let d = 0; d < 4; d += 1) {
        const nIdx = (y + CARDINAL_DIRS[d].dy) * cols + (x + CARDINAL_DIRS[d].dx);
        if (isPassableTile(grid[nIdx])) deg += 1;
      }
      degree[idx] = deg;
      if (deg <= 1 && !anchors[idx]) {
        queue.push(idx);
      }
    }
  }

  const peelOrder = [];
  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    if (peeled[idx] || anchors[idx]) continue;
    peeled[idx] = 1;
    peelOrder.push(idx);

    const cx = idx % cols;
    const cy = (idx - cx) / cols;
    for (let d = 0; d < 4; d += 1) {
      const nx = cx + CARDINAL_DIRS[d].dx;
      const ny = cy + CARDINAL_DIRS[d].dy;
      const nIdx = ny * cols + nx;
      if (!isPassableTile(grid[nIdx]) || peeled[nIdx]) continue;
      draftDx[idx] = CARDINAL_DIRS[d].dx;
      draftDy[idx] = CARDINAL_DIRS[d].dy;
      degree[nIdx] -= 1;
      if (degree[nIdx] === 1 && !anchors[nIdx]) {
        queue.push(nIdx);
      }
    }
  }

  // Compute depth inward from junction (1 = mouth of dead end, higher = closer to sealed tip)
  for (let i = peelOrder.length - 1; i >= 0; i -= 1) {
    const idx = peelOrder[i];
    const cx = idx % cols;
    const cy = (idx - cx) / cols;
    const ox = cx + draftDx[idx];
    const oy = cy + draftDy[idx];
    const outIdx = oy * cols + ox;
    const parentDepth = outIdx >= 0 && outIdx < total ? depth[outIdx] : 0;
    depth[idx] = Math.min(255, parentDepth + 1);
  }

  return { depth, draftDx, draftDy };
}

/**
 * Exact state-space BFS solver over (tileIdx, keyMask, switchMask) to prove vault solvability
 * without requiring Breach Charges and compute the true Optimal Par Steps + Optimal Replay Path.
 */
export function computeOptimalVaultRoute(vault) {
  const { cols, rows, grid, start, exit, keys, switches, gates } = vault;
  const totalCells = cols * rows;
  const keyBits = keys.length;
  const switchBits = switches.length;
  const keyStates = 1 << keyBits;
  const switchStates = 1 << switchBits;
  const fullKeyMask = keyStates - 1;

  const keyAtCell = new Int8Array(totalCells);
  keyAtCell.fill(-1);
  for (let i = 0; i < keys.length; i += 1) {
    keyAtCell[tileIndex(keys[i].x, keys[i].y, cols)] = i;
  }

  const switchAtCell = new Int8Array(totalCells);
  switchAtCell.fill(-1);
  for (let i = 0; i < switches.length; i += 1) {
    switchAtCell[tileIndex(switches[i].x, switches[i].y, cols)] = i;
  }

  const gateAtCell = new Int8Array(totalCells);
  const gateDefaultOpen = new Uint8Array(totalCells);
  gateAtCell.fill(-1);
  for (let i = 0; i < gates.length; i += 1) {
    const gIdx = tileIndex(gates[i].x, gates[i].y, cols);
    gateAtCell[gIdx] = gates[i].switchId;
    gateDefaultOpen[gIdx] = gates[i].initialOpen ? 1 : 0;
  }

  const stateStride = keyStates * switchStates;
  const totalStates = totalCells * stateStride;
  const visited = new Uint8Array(totalStates);
  const parentState = new Int32Array(totalStates);
  parentState.fill(-1);

  const encodeState = (cellIdx, kMask, sMask) => (cellIdx * stateStride) + (kMask * switchStates) + sMask;

  const startCell = tileIndex(start.x, start.y, cols);
  const exitCell = tileIndex(exit.x, exit.y, cols);
  let initK = 0;
  if (keyAtCell[startCell] >= 0) initK |= (1 << keyAtCell[startCell]);
  const startState = encodeState(startCell, initK, 0);

  const queue = new Int32Array(totalStates);
  const steps = new Int16Array(totalStates);
  let head = 0;
  let tail = 0;
  visited[startState] = 1;
  queue[tail++] = startState;

  let goalState = -1;
  while (head < tail) {
    const state = queue[head++];
    const cellIdx = Math.floor(state / stateStride);
    const rem = state - cellIdx * stateStride;
    const kMask = Math.floor(rem / switchStates);
    const sMask = rem - kMask * switchStates;

    if (cellIdx === exitCell && kMask === fullKeyMask) {
      goalState = state;
      break;
    }

    const cx = cellIdx % cols;
    const cy = (cellIdx - cx) / cols;
    const nextStep = steps[state] + 1;

    for (let d = 0; d < 4; d += 1) {
      const nx = cx + CARDINAL_DIRS[d].dx;
      const ny = cy + CARDINAL_DIRS[d].dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const nCell = ny * cols + nx;
      const tile = grid[nCell];
      if (tile === TILE.WALL || tile === TILE.CRACKED) continue;

      const gSwitch = gateAtCell[nCell];
      if (gSwitch >= 0) {
        const toggled = ((sMask >> gSwitch) & 1) === 1;
        const isOpen = gateDefaultOpen[nCell] === 1 ? !toggled : toggled;
        if (!isOpen) continue;
      }

      let nk = kMask;
      if (keyAtCell[nCell] >= 0) nk |= (1 << keyAtCell[nCell]);
      let ns = sMask;
      if (switchAtCell[nCell] >= 0) ns ^= (1 << switchAtCell[nCell]);

      const nextState = encodeState(nCell, nk, ns);
      if (visited[nextState]) continue;
      visited[nextState] = 1;
      parentState[nextState] = state;
      steps[nextState] = nextStep;
      queue[tail++] = nextState;
    }
  }

  if (goalState === -1) {
    return { solvable: false, parSteps: 0, optimalPath: [] };
  }

  const optimalPath = [];
  let cursor = goalState;
  while (cursor !== -1) {
    const cellIdx = Math.floor(cursor / stateStride);
    const x = cellIdx % cols;
    const y = (cellIdx - x) / cols;
    optimalPath.push({ x, y });
    cursor = parentState[cursor];
  }
  optimalPath.reverse();

  return {
    solvable: true,
    parSteps: steps[goalState],
    optimalPath,
  };
}
