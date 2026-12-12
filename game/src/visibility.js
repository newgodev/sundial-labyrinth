// Real-time 2D raycast visibility polygon and Cartographer Fog-of-War exploration state.

import { TILE } from './config.js';
import { isPassableTile, tileIndex } from './mazeAnalysis.js';

const RAY_COUNT = 200;

function blocksLight(tileValue) {
  return tileValue === TILE.WALL || tileValue === TILE.CRACKED || tileValue === TILE.GATE_CLOSED;
}

/**
 * DDA grid raymarch from continuous tile coordinates (ox, oy) along unit direction (dx, dy)
 * up to maxRange tiles. Returns exact hit distance in tile units.
 */
function castVisibilityRay(grid, cols, rows, ox, oy, dx, dy, maxRange) {
  let mapX = Math.floor(ox);
  let mapY = Math.floor(oy);

  const deltaDistX = dx === 0 ? 1e9 : Math.abs(1 / dx);
  const deltaDistY = dy === 0 ? 1e9 : Math.abs(1 / dy);

  let stepX = 1;
  let sideDistX = 0;
  if (dx < 0) {
    stepX = -1;
    sideDistX = (ox - mapX) * deltaDistX;
  } else {
    stepX = 1;
    sideDistX = (mapX + 1.0 - ox) * deltaDistX;
  }

  let stepY = 1;
  let sideDistY = 0;
  if (dy < 0) {
    stepY = -1;
    sideDistY = (oy - mapY) * deltaDistY;
  } else {
    stepY = 1;
    sideDistY = (mapY + 1.0 - oy) * deltaDistY;
  }

  let dist = 0;
  for (let iter = 0; iter < 40; iter += 1) {
    if (sideDistX < sideDistY) {
      dist = sideDistX;
      sideDistX += deltaDistX;
      mapX += stepX;
    } else {
      dist = sideDistY;
      sideDistY += deltaDistY;
      mapY += stepY;
    }

    if (dist >= maxRange) return maxRange;
    if (mapX < 0 || mapY < 0 || mapX >= cols || mapY >= rows) return dist;
    if (blocksLight(grid[tileIndex(mapX, mapY, cols)])) {
      // Slight 0.08 tile bleed into hit wall edge so masonry faces catch warm torchlight
      return Math.min(maxRange, dist + 0.08);
    }
  }
  return maxRange;
}

export function createFogState(cols, rows) {
  const total = cols * rows;
  return {
    cols,
    rows,
    explored: new Uint8Array(total),
    visibleNow: new Uint8Array(total),
    sonarTimer: new Float32Array(total),
    exploredFloors: 0,
    polygon: [],
  };
}

export function updateVisibilityAndFog(fog, vault, originX, originY, visionRadius) {
  const { cols, rows, grid } = vault;
  fog.visibleNow.fill(0);

  const polygon = [];
  const stepAngle = (Math.PI * 2) / RAY_COUNT;

  for (let i = 0; i < RAY_COUNT; i += 1) {
    const angle = i * stepAngle;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const hitDist = castVisibilityRay(grid, cols, rows, originX, originY, dx, dy, visionRadius);
    polygon.push({ x: originX + dx * hitDist, y: originY + dy * hitDist });

    // Mark tiles along visible ray as currently illuminated and permanently explored
    const samples = Math.ceil(hitDist * 3);
    for (let s = 0; s <= samples; s += 1) {
      const t = (s / Math.max(1, samples)) * hitDist;
      const gx = Math.floor(originX + dx * t);
      const gy = Math.floor(originY + dy * t);
      if (gx < 0 || gy < 0 || gx >= cols || gy >= rows) continue;
      const idx = gy * cols + gx;
      fog.visibleNow[idx] = 1;
      if (!fog.explored[idx]) {
        fog.explored[idx] = 1;
        if (isPassableTile(grid[idx]) || grid[idx] === TILE.GATE_CLOSED) {
          fog.exploredFloors += 1;
        }
      }
    }
  }

  // Reveal immediate 1-tile architectural walls surrounding every newly lit floor tile
  const minX = Math.max(0, Math.floor(originX - visionRadius - 1));
  const maxX = Math.min(cols - 1, Math.ceil(originX + visionRadius + 1));
  const minY = Math.max(0, Math.floor(originY - visionRadius - 1));
  const maxY = Math.min(rows - 1, Math.ceil(originY + visionRadius + 1));

  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const idx = y * cols + x;
      if (!fog.visibleNow[idx]) continue;
      for (let oy = -1; oy <= 1; oy += 1) {
        for (let ox = -1; ox <= 1; ox += 1) {
          const nx = x + ox;
          const ny = y + oy;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          const nIdx = ny * cols + nx;
          if (!fog.explored[nIdx] && blocksLight(grid[nIdx])) {
            fog.explored[nIdx] = 1;
          }
        }
      }
    }
  }

  fog.polygon = polygon;
}

export function revealSonarRing(fog, vault, centerX, centerY, radius, durationSec) {
  const { cols, rows, grid } = vault;
  const r2 = radius * radius;
  const minX = Math.max(0, Math.floor(centerX - radius));
  const maxX = Math.min(cols - 1, Math.ceil(centerX + radius));
  const minY = Math.max(0, Math.floor(centerY - radius));
  const maxY = Math.min(rows - 1, Math.ceil(centerY + radius));

  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const dx = x + 0.5 - centerX;
      const dy = y + 0.5 - centerY;
      if (dx * dx + dy * dy > r2) continue;
      const idx = y * cols + x;
      fog.sonarTimer[idx] = Math.max(fog.sonarTimer[idx], durationSec);
      if (!fog.explored[idx]) {
        fog.explored[idx] = 1;
        if (isPassableTile(grid[idx]) || grid[idx] === TILE.GATE_CLOSED) {
          fog.exploredFloors += 1;
        }
      }
    }
  }
}

export function decaySonarTimers(fog, dt) {
  const timers = fog.sonarTimer;
  for (let i = 0; i < timers.length; i += 1) {
    if (timers[i] > 0) {
      timers[i] = Math.max(0, timers[i] - dt);
    }
  }
}
