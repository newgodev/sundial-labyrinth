// Responsive player movement with corner-slide assist, A* mouse waypoint guidance,
// and route-changing Cartographer tool triggers (Sonar Pulse, Breach Charge, Astral Waystone).

import { PLAYER_CONFIG, TILE } from './config.js';
import { CARDINAL_DIRS, isPassableTile, tileIndex } from './mazeAnalysis.js';

function tileIsSolid(vault, gx, gy) {
  if (gx < 0 || gy < 0 || gx >= vault.cols || gy >= vault.rows) return true;
  return !isPassableTile(vault.grid[tileIndex(gx, gy, vault.cols)]);
}

function collidesAt(vault, x, y, radius) {
  const minX = Math.floor(x - radius);
  const maxX = Math.floor(x + radius);
  const minY = Math.floor(y - radius);
  const maxY = Math.floor(y + radius);
  for (let gy = minY; gy <= maxY; gy += 1) {
    for (let gx = minX; gx <= maxX; gx += 1) {
      if (tileIsSolid(vault, gx, gy)) return true;
    }
  }
  return false;
}

/**
 * Computes desired movement unit vector from active keyboard input or mouse A* waypoint queue.
 */
export function resolveMovementIntent(state, input) {
  let ix = 0;
  let iy = 0;
  if (input.left) ix -= 1;
  if (input.right) ix += 1;
  if (input.up) iy -= 1;
  if (input.down) iy += 1;

  if (ix !== 0 || iy !== 0) {
    // Manual keyboard immediately overrides active mouse path
    if (state.waypointPath.length > 0) state.waypointPath = [];
    const mag = Math.hypot(ix, iy);
    return { vx: ix / mag, vy: iy / mag, manual: true };
  }

  while (state.waypointPath.length > 0) {
    const target = state.waypointPath[0];
    if (tileIsSolid(state.vault, target.x, target.y)) {
      state.waypointPath = [];
      break;
    }
    const tx = target.x + 0.5;
    const ty = target.y + 0.5;
    const dx = tx - state.player.x;
    const dy = ty - state.player.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.11) {
      state.waypointPath.shift();
      continue;
    }
    return { vx: dx / dist, vy: dy / dist, manual: false };
  }

  return { vx: 0, vy: 0, manual: false };
}

/**
 * Moves the player with smooth corner-rounding nudge so doorway edges never snag.
 */
export function advancePlayerMotion(state, intent, dt) {
  const { vault, player } = state;
  const r = PLAYER_CONFIG.radius;
  const speed = PLAYER_CONFIG.speedTiles;
  const stepX = intent.vx * speed * dt;
  const stepY = intent.vy * speed * dt;

  if (intent.vx !== 0 || intent.vy !== 0) {
    player.facingAngle = Math.atan2(intent.vy, intent.vx);
    player.moving = true;
    player.walkCycle += dt * 9.5;
  } else {
    player.moving = false;
  }

  // Horizontal axis with vertical corner-slide assist
  if (stepX !== 0) {
    const nextX = player.x + stepX;
    if (!collidesAt(vault, nextX, player.y, r)) {
      player.x = nextX;
    } else if (Math.abs(intent.vy) < 0.25) {
      const cellCenterY = Math.floor(player.y) + 0.5;
      const offset = cellCenterY - player.y;
      if (Math.abs(offset) <= PLAYER_CONFIG.cornerSlideAssist) {
        const nudge = Math.sign(offset) * Math.min(Math.abs(offset), speed * dt * 0.9);
        if (!collidesAt(vault, player.x, player.y + nudge, r)) {
          player.y += nudge;
        }
      }
    }
  }

  // Vertical axis with horizontal corner-slide assist
  if (stepY !== 0) {
    const nextY = player.y + stepY;
    if (!collidesAt(vault, player.x, nextY, r)) {
      player.y = nextY;
    } else if (Math.abs(intent.vx) < 0.25) {
      const cellCenterX = Math.floor(player.x) + 0.5;
      const offset = cellCenterX - player.x;
      if (Math.abs(offset) <= PLAYER_CONFIG.cornerSlideAssist) {
        const nudge = Math.sign(offset) * Math.min(Math.abs(offset), speed * dt * 0.9);
        if (!collidesAt(vault, player.x + nudge, player.y, r)) {
          player.x += nudge;
        }
      }
    }
  }
}

/**
 * Finds the best adjacent breachable wall (prioritizing glowing Cracked Masonry Walls, then
 * interior non-border thin walls facing player's heading).
 */
export function findBreachTarget(state) {
  const { vault, player } = state;
  const px = Math.floor(player.x);
  const py = Math.floor(player.y);
  const fx = Math.cos(player.facingAngle);
  const fy = Math.sin(player.facingAngle);

  let bestCracked = null;
  let bestCrackedDot = -2;
  let bestStone = null;
  let bestStoneDot = -2;

  for (let d = 0; d < 4; d += 1) {
    const nx = px + CARDINAL_DIRS[d].dx;
    const ny = py + CARDINAL_DIRS[d].dy;
    if (nx <= 0 || ny <= 0 || nx >= vault.cols - 1 || ny >= vault.rows - 1) continue;
    const tile = vault.grid[tileIndex(nx, ny, vault.cols)];
    const dot = CARDINAL_DIRS[d].dx * fx + CARDINAL_DIRS[d].dy * fy;

    if (tile === TILE.CRACKED && dot > bestCrackedDot) {
      bestCrackedDot = dot;
      bestCracked = { x: nx, y: ny, isCracked: true };
    } else if (tile === TILE.WALL) {
      // Allow breaching a thin interior stone wall separating two corridors
      const beyondX = nx + CARDINAL_DIRS[d].dx;
      const beyondY = ny + CARDINAL_DIRS[d].dy;
      if (
        beyondX > 0 && beyondY > 0 && beyondX < vault.cols - 1 && beyondY < vault.rows - 1
        && isPassableTile(vault.grid[tileIndex(beyondX, beyondY, vault.cols)])
        && dot > bestStoneDot
      ) {
        bestStoneDot = dot;
        bestStone = { x: nx, y: ny, isCracked: false };
      }
    }
  }

  return bestCracked || bestStone;
}
