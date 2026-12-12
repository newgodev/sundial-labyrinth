// 2.5D architectural canvas renderer for Sundial Labyrinth.
// Draws extruded stone masonry walls, brass relief sconces, sandstone flagstones, raycast lantern
// shadows, dead-end cold draft tells, unclipped world callouts, and the Sundial Exit Archway.

import { PALETTE, SCREEN, TILE, TILE_SIZE, WALL_EXTRUDE } from './config.js';
import { hashTileCoords } from './prng.js';
import { isPassableTile, tileIndex } from './mazeAnalysis.js';
import { computeVisionRadius } from './simulation.js';

let lightCanvas = null;
let lightCtx = null;

function ensureLightBuffer(width, height) {
  if (!lightCanvas) {
    lightCanvas = document.createElement('canvas');
    lightCtx = lightCanvas.getContext('2d');
  }
  if (lightCanvas.width !== width || lightCanvas.height !== height) {
    lightCanvas.width = width;
    lightCanvas.height = height;
  }
  return { canvas: lightCanvas, ctx: lightCtx };
}

/**
 * Computes softly clamped camera offset so the viewport stays richly filled with labyrinth
 * architecture instead of exposing wide empty voids along vault edges.
 */
export function computeCameraOffset(width, height, state) {
  const { vault, camera, ambientTime } = state;
  const zoom = camera.zoom || 1;
  const worldW = vault.cols * TILE_SIZE * zoom;
  const worldH = vault.rows * TILE_SIZE * zoom;
  const marginX = 48;
  const marginY = 54;

  let offsetX = width * 0.5 - camera.x * TILE_SIZE * zoom;
  let offsetY = height * 0.5 - camera.y * TILE_SIZE * zoom;

  if (worldW <= width - marginX * 2) {
    offsetX = (width - worldW) * 0.5;
  } else {
    offsetX = Math.min(marginX, Math.max(width - worldW - marginX, offsetX));
  }

  if (worldH <= height - marginY * 2) {
    offsetY = (height - worldH) * 0.5;
  } else {
    offsetY = Math.min(marginY + 12, Math.max(height - worldH - marginY, offsetY));
  }

  const shakeX = camera.shake > 0 ? Math.sin(ambientTime * 71) * camera.shake * 14 : 0;
  const shakeY = camera.shake > 0 ? Math.cos(ambientTime * 63) * camera.shake * 14 : 0;
  return { offsetX: offsetX + shakeX, offsetY: offsetY + shakeY, zoom };
}

export function screenToWorldTile(canvas, state, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  const { offsetX, offsetY, zoom } = computeCameraOffset(rect.width, rect.height, state);
  const wx = (sx - offsetX) / (TILE_SIZE * zoom);
  const wy = (sy - offsetY) / (TILE_SIZE * zoom);
  return { x: Math.floor(wx), y: Math.floor(wy), wx, wy };
}

function drawChartBackdrop(ctx, width, height, camX, camY, time) {
  const grad = ctx.createRadialGradient(width * 0.5, height * 0.45, width * 0.08, width * 0.5, height * 0.5, Math.max(width, height) * 0.72);
  grad.addColorStop(0, '#141e33'); grad.addColorStop(1, '#080d18');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.strokeStyle = 'rgba(138, 172, 224, 0.06)'; ctx.lineWidth = 1;
  const ox = width * 0.5 - ((camX * 8) % 240);
  const oy = height * 0.5 - ((camY * 8) % 240);
  for (let r = 140; r <= 560; r += 140) { ctx.beginPath(); ctx.arc(ox, oy, r, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = 'rgba(242, 214, 148, 0.15)';
  for (let i = 0; i < 34; i += 1) {
    const px = ((i * 197.3 + time * 4) % (width + 40)) - 20;
    const py = ((i * 131.7 + Math.sin(time * 0.5 + i) * 14) % (height + 40)) - 20;
    ctx.beginPath(); ctx.arc(px, py, i % 3 === 0 ? 1.5 : 1.0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawFloorTile(ctx, state, gx, gy, revealAll) {
  const { vault, fog, ambientTime } = state;
  const idx = tileIndex(gx, gy, vault.cols);
  const explored = revealAll || fog.explored[idx] === 1;
  const sonar = fog.sonarTimer[idx];
  if (!explored && sonar <= 0) return;

  const px = gx * TILE_SIZE;
  const py = gy * TILE_SIZE;
  const palette = vault.spec.floorWarm;
  const h = hashTileCoords(gx, gy, 11);
  ctx.fillStyle = palette[Math.floor(h * palette.length) % palette.length];
  ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

  // Carved sandstone flagstone border & warm bevel highlight
  ctx.strokeStyle = 'rgba(72, 54, 34, 0.25)';
  ctx.lineWidth = 1.25;
  ctx.strokeRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);

  if (h > 0.5) {
    ctx.strokeStyle = 'rgba(255, 248, 224, 0.28)';
    ctx.beginPath();
    ctx.moveTo(px + 4, py + 4);
    ctx.lineTo(px + TILE_SIZE - 5, py + 4);
    ctx.stroke();
  }
  if (h < 0.26) {
    ctx.fillStyle = 'rgba(84, 68, 46, 0.16)';
    ctx.beginPath();
    ctx.arc(px + 18 + h * 36, py + 22 + h * 28, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle brass compass diamond inlay at multi-way intersections
  let openNeighbors = 0;
  if (gy > 0 && isPassableTile(vault.grid[tileIndex(gx, gy - 1, vault.cols)])) openNeighbors += 1;
  if (gy + 1 < vault.rows && isPassableTile(vault.grid[tileIndex(gx, gy + 1, vault.cols)])) openNeighbors += 1;
  if (gx > 0 && isPassableTile(vault.grid[tileIndex(gx - 1, gy, vault.cols)])) openNeighbors += 1;
  if (gx + 1 < vault.cols && isPassableTile(vault.grid[tileIndex(gx + 1, gy, vault.cols)])) openNeighbors += 1;
  if (openNeighbors >= 3) {
    const cx = px + TILE_SIZE * 0.5;
    const cy = py + TILE_SIZE * 0.5;
    ctx.strokeStyle = 'rgba(138, 102, 48, 0.34)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(cx, cy - 11); ctx.lineTo(cx + 11, cy); ctx.lineTo(cx, cy + 11); ctx.lineTo(cx - 11, cy); ctx.closePath(); ctx.stroke();
  }
  if (gy > 0 && !isPassableTile(vault.grid[tileIndex(gx, gy - 1, vault.cols)])) {
    const sh = ctx.createLinearGradient(px, py, px, py + 17);
    sh.addColorStop(0, 'rgba(10, 14, 28, 0.44)'); sh.addColorStop(1, 'rgba(10, 14, 28, 0)');
    ctx.fillStyle = sh; ctx.fillRect(px, py, TILE_SIZE, 17);
  }
  if (gx > 0 && !isPassableTile(vault.grid[tileIndex(gx - 1, gy, vault.cols)])) {
    const sh = ctx.createLinearGradient(px, py, px + 12, py);
    sh.addColorStop(0, 'rgba(10, 14, 28, 0.28)'); sh.addColorStop(1, 'rgba(10, 14, 28, 0)');
    ctx.fillStyle = sh; ctx.fillRect(px, py, 12, TILE_SIZE);
  }
  if (vault.grid[idx] === TILE.GATE_OPEN) {
    ctx.fillStyle = 'rgba(24, 46, 54, 0.46)'; ctx.fillRect(px + 6, py + 6, TILE_SIZE - 12, TILE_SIZE - 12);
    ctx.strokeStyle = 'rgba(84, 226, 207, 0.62)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let k = 12; k < TILE_SIZE - 10; k += 10) { ctx.moveTo(px + k, py + 7); ctx.lineTo(px + k, py + TILE_SIZE - 7); }
    ctx.stroke();
  }

  // Dead-end cold draft tell
  const deadDepth = vault.deadEndDepth[idx];
  if (deadDepth > 0 && explored) {
    const intensity = Math.min(0.28, 0.08 + deadDepth * 0.055);
    ctx.fillStyle = `rgba(74, 126, 190, ${intensity})`;
    ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

    const ddx = vault.deadEndDraftDx[idx];
    const ddy = vault.deadEndDraftDy[idx];
    if (ddx !== 0 || ddy !== 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(160, 212, 255, ${0.25 + Math.min(0.28, deadDepth * 0.06)})`;
      ctx.lineWidth = 1.5;
      for (let w = 0; w < 2; w += 1) {
        const flow = (ambientTime * 1.15 + w * 0.5 + h) % 1;
        const sx = px + TILE_SIZE * 0.5 - ddx * 16 + ddy * (w === 0 ? -12 : 12);
        const sy = py + TILE_SIZE * 0.5 - ddy * 16 + ddx * (w === 0 ? -12 : 12);
        const cx = sx + ddx * flow * 28;
        const cy = sy + ddy * flow * 28;
        const wave = Math.sin(ambientTime * 5 + w * 2.1 + gx + gy) * 3.5;
        ctx.beginPath();
        ctx.moveTo(cx - ddx * 8, cy - ddy * 8);
        ctx.quadraticCurveTo(cx + ddy * wave, cy + ddx * wave, cx + ddx * 8, cy + ddy * 8);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Scattered stone rubble on breached shortcut tiles
  if (state.breachedTiles?.some((b) => b.x === gx && b.y === gy)) {
    ctx.save();
    ctx.fillStyle = 'rgba(62, 52, 46, 0.62)';
    ctx.fillRect(px + 9, py + 12, 9, 6);
    ctx.fillRect(px + 42, py + 44, 11, 7);
    ctx.fillStyle = 'rgba(255, 162, 74, 0.48)';
    ctx.fillRect(px + 14, py + 46, 7, 5);
    ctx.fillRect(px + 45, py + 14, 6, 5);
    ctx.restore();
  }

  if (gx === vault.start.x && gy === vault.start.y) {
    ctx.save();
    ctx.strokeStyle = 'rgba(130, 96, 44, 0.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px + 32, py + 32, 20, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(110, 78, 34, 0.72)'; ctx.font = 'bold 10px Georgia, serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('START', px + 32, py + 32);
    ctx.restore();
  }

  if (sonar > 0) {
    const alpha = Math.min(0.55, sonar * 0.25);
    ctx.strokeStyle = `rgba(92, 232, 212, ${alpha})`;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
  }
}

function drawWallBlock(ctx, state, gx, gy, tileValue, revealAll) {
  const { vault, fog, player, ambientTime } = state;
  const idx = tileIndex(gx, gy, vault.cols);
  const explored = revealAll || fog.explored[idx] === 1;
  const sonar = fog.sonarTimer[idx];
  if (!explored && sonar <= 0) return;

  const px = gx * TILE_SIZE;
  const py = gy * TILE_SIZE;
  const topY = py - WALL_EXTRUDE;
  const h = hashTileCoords(gx, gy, 37);
  const distToPlayer = Math.hypot(gx + 0.5 - player.x, gy + 0.5 - player.y);
  const warmth = Math.max(0, 1 - distToPlayer / 6.4);
  const belowOpen = gy + 1 >= vault.rows || isPassableTile(vault.grid[tileIndex(gx, gy + 1, vault.cols)]);

  // South-facing vertical masonry facade
  if (belowOpen) {
    const faceGrad = ctx.createLinearGradient(px, py + TILE_SIZE - WALL_EXTRUDE, px, py + TILE_SIZE);
    if (tileValue === TILE.CRACKED) {
      faceGrad.addColorStop(0, '#553f32');
      faceGrad.addColorStop(1, '#2b1f1a');
    } else if (tileValue === TILE.GATE_CLOSED) {
      faceGrad.addColorStop(0, '#2a525c');
      faceGrad.addColorStop(1, '#142c36');
    } else {
      faceGrad.addColorStop(0, warmth > 0.32 ? '#546484' : '#384869');
      faceGrad.addColorStop(1, '#1e283e');
    }
    ctx.fillStyle = faceGrad;
    ctx.fillRect(px, py + TILE_SIZE - WALL_EXTRUDE, TILE_SIZE, WALL_EXTRUDE);

    ctx.strokeStyle = 'rgba(11, 17, 30, 0.56)';
    ctx.lineWidth = 1;
    const midFaceY = py + TILE_SIZE - WALL_EXTRUDE * 0.5;
    ctx.beginPath();
    ctx.moveTo(px, midFaceY);
    ctx.lineTo(px + TILE_SIZE, midFaceY);
    ctx.moveTo(px + TILE_SIZE * 0.33, py + TILE_SIZE - WALL_EXTRUDE);
    ctx.lineTo(px + TILE_SIZE * 0.33, midFaceY);
    ctx.moveTo(px + TILE_SIZE * 0.68, midFaceY);
    ctx.lineTo(px + TILE_SIZE * 0.68, py + TILE_SIZE);
    ctx.stroke();

    if (tileValue === TILE.WALL && h > 0.78 && gy < vault.rows - 1) {
      const sx = px + TILE_SIZE * 0.5;
      const sy = py + TILE_SIZE - WALL_EXTRUDE * 0.54;
      const flick = 0.8 + 0.2 * Math.sin(ambientTime * 9 + gx * 3 + gy);
      drawRadialGlow(ctx, sx, sy, 1, 22, [[0, `rgba(255, 212, 118, ${0.62 * flick})`], [1, 'rgba(255, 170, 68, 0)']]);
      ctx.fillStyle = '#ffdf88'; ctx.beginPath(); ctx.arc(sx, sy, 2.8, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Closed Sluice Gate block
  if (tileValue === TILE.GATE_CLOSED) {
    ctx.fillStyle = '#1b3844';
    ctx.fillRect(px, topY, TILE_SIZE, TILE_SIZE);
    const pulse = 0.68 + 0.32 * Math.sin(ambientTime * 4.2);
    ctx.strokeStyle = `rgba(84, 226, 207, ${pulse})`;
    ctx.lineWidth = 3;
    for (let b = 10; b < TILE_SIZE - 6; b += 12) {
      ctx.beginPath();
      ctx.moveTo(px + b, topY + 6);
      ctx.lineTo(px + b, topY + TILE_SIZE - 6);
      ctx.stroke();
    }
    ctx.strokeStyle = '#e0b662';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(px + 4, topY + 4, TILE_SIZE - 8, TILE_SIZE - 8);
    return;
  }

  // Extruded Stone Wall Top Cap
  ctx.fillStyle = tileValue === TILE.CRACKED ? '#2e2321' : (h > 0.5 ? PALETTE.wallTopMid : PALETTE.wallTopDark);
  ctx.fillRect(px, topY, TILE_SIZE, TILE_SIZE);

  // Hand-carved architectural panel & brass corner filigree on wall top caps
  ctx.strokeStyle = tileValue === TILE.CRACKED
    ? 'rgba(255, 152, 70, 0.36)'
    : 'rgba(78, 102, 146, 0.24)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 6, topY + 6, TILE_SIZE - 12, TILE_SIZE - 12);

  if (tileValue === TILE.WALL && h > 0.62) {
    const cx = px + TILE_SIZE * 0.5;
    const cy = topY + TILE_SIZE * 0.5;
    ctx.strokeStyle = 'rgba(217, 174, 92, 0.14)';
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(217, 174, 92, 0.22)';
    ctx.fillRect(cx - 2, cy - 2, 4, 4);
  }

  // Crisp illuminated bevel rims along open corridor borders
  ctx.strokeStyle = tileValue === TILE.CRACKED ? '#ffa24d' : (warmth > 0.24 ? PALETTE.wallTopLitRim : PALETTE.wallTopRim);
  ctx.lineWidth = 2.3;
  ctx.beginPath();
  if (gy > 0 && isPassableTile(vault.grid[tileIndex(gx, gy - 1, vault.cols)])) {
    ctx.moveTo(px + 1, topY + 1); ctx.lineTo(px + TILE_SIZE - 1, topY + 1);
  }
  if (belowOpen) {
    ctx.moveTo(px + 1, topY + TILE_SIZE - 1); ctx.lineTo(px + TILE_SIZE - 1, topY + TILE_SIZE - 1);
  }
  if (gx > 0 && isPassableTile(vault.grid[tileIndex(gx - 1, gy, vault.cols)])) {
    ctx.moveTo(px + 1, topY + 1); ctx.lineTo(px + 1, topY + TILE_SIZE - 1);
  }
  if (gx + 1 < vault.cols && isPassableTile(vault.grid[tileIndex(gx + 1, gy, vault.cols)])) {
    ctx.moveTo(px + TILE_SIZE - 1, topY + 1); ctx.lineTo(px + TILE_SIZE - 1, topY + TILE_SIZE - 1);
  }
  ctx.stroke();

  // Glowing amber fractures on Cracked Masonry Shortcut Walls
  if (tileValue === TILE.CRACKED) {
    const glow = 0.75 + 0.25 * Math.sin(ambientTime * 4.5 + gx * 2 + gy);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 168, 72, ${glow})`;
    ctx.lineWidth = 2.8;
    ctx.shadowColor = '#ff8c32';
    ctx.shadowBlur = 11;
    ctx.beginPath();
    ctx.moveTo(px + 10, topY + 12);
    ctx.lineTo(px + 29, topY + 27);
    ctx.lineTo(px + 23, topY + 44);
    ctx.lineTo(px + 50, topY + 54);
    ctx.moveTo(px + 29, topY + 27);
    ctx.lineTo(px + 51, topY + 18);
    ctx.stroke();
    ctx.restore();
  }
}

function drawBreadcrumbAndPath(ctx, state) {
  const { trail, waypointPath, ambientTime } = state;

  if (trail.length > 1) {
    ctx.save();
    ctx.strokeStyle = PALETTE.breadcrumbGold;
    ctx.lineWidth = 3.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < trail.length; i += 1) {
      const tx = (trail[i].x + 0.5) * TILE_SIZE;
      const ty = (trail[i].y + 0.5) * TILE_SIZE;
      if (i === 0 || trail[i].warp) ctx.moveTo(tx, ty);
      else ctx.lineTo(tx, ty);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(182, 155, 255, 0.72)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    for (let i = 1; i < trail.length; i += 1) {
      if (!trail[i].warp) continue;
      ctx.moveTo((trail[i - 1].x + 0.5) * TILE_SIZE, (trail[i - 1].y + 0.5) * TILE_SIZE);
      ctx.lineTo((trail[i].x + 0.5) * TILE_SIZE, (trail[i].y + 0.5) * TILE_SIZE);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(255, 232, 148, 0.72)';
    for (let i = 0; i < trail.length; i += 2) {
      ctx.beginPath();
      ctx.arc((trail[i].x + 0.5) * TILE_SIZE, (trail[i].y + 0.5) * TILE_SIZE, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (waypointPath.length > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(84, 240, 214, 0.88)';
    ctx.lineWidth = 3.2;
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -ambientTime * 36;
    ctx.beginPath();
    ctx.moveTo(state.player.x * TILE_SIZE, state.player.y * TILE_SIZE);
    for (const node of waypointPath) {
      ctx.lineTo((node.x + 0.5) * TILE_SIZE, (node.y + 0.5) * TILE_SIZE);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    const goal = waypointPath[waypointPath.length - 1];
    const gx = (goal.x + 0.5) * TILE_SIZE;
    const gy = (goal.y + 0.5) * TILE_SIZE;
    ctx.strokeStyle = '#62f2da';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(gx, gy, 11 + Math.sin(ambientTime * 6) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawFloorInteractives(ctx, state, revealAll) {
  const { vault, fog, ambientTime } = state;

  // Bronze Pressure Plates & floor conduits to linked Sluice Gates
  for (const sw of vault.switches) {
    const sIdx = tileIndex(sw.x, sw.y, vault.cols);
    if (!revealAll && !fog.explored[sIdx] && fog.sonarTimer[sIdx] <= 0) continue;

    for (const gate of vault.gates) {
      if (gate.switchId !== sw.id) continue;
      ctx.save();
      ctx.strokeStyle = gate.isOpen ? 'rgba(84, 226, 207, 0.4)' : 'rgba(240, 186, 92, 0.28)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo((sw.x + 0.5) * TILE_SIZE, (sw.y + 0.5) * TILE_SIZE);
      ctx.lineTo((gate.x + 0.5) * TILE_SIZE, (gate.y + 0.5) * TILE_SIZE);
      ctx.stroke();
      ctx.restore();
    }

    const cx = (sw.x + 0.5) * TILE_SIZE;
    const cy = (sw.y + 0.5) * TILE_SIZE;
    ctx.save();
    ctx.fillStyle = sw.pressed ? '#245c59' : '#5e482c';
    ctx.strokeStyle = sw.pressed ? '#5df2dc' : '#f0be67'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx, cy, 18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  // Astral Waystone anchor crystal
  if (state.waystone) {
    const wx = (state.waystone.x + 0.5) * TILE_SIZE;
    const wy = (state.waystone.y + 0.5) * TILE_SIZE;
    const hover = Math.sin(ambientTime * 4.5) * 3;
    ctx.save();
    drawRadialGlow(ctx, wx, wy, 3, 28, [[0, 'rgba(167, 139, 250, 0.72)'], [1, 'rgba(167, 139, 250, 0)']]);
    ctx.fillStyle = '#c4b5fd'; ctx.strokeStyle = '#5b21b6'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(wx, wy - 16 + hover); ctx.lineTo(wx + 9, wy - 2 + hover);
    ctx.lineTo(wx, wy + 10 + hover); ctx.lineTo(wx - 9, wy - 2 + hover);
    ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }

  // Sundial Exit Archway floor mosaic & rotating astrolabe rings
  const eIdx = tileIndex(vault.exit.x, vault.exit.y, vault.cols);
  if (revealAll || fog.explored[eIdx] || fog.sonarTimer[eIdx] > 0) {
    const ex = (vault.exit.x + 0.5) * TILE_SIZE;
    const ey = (vault.exit.y + 0.5) * TILE_SIZE;
    const unlocked = state.exitUnlocked;
    const pulse = 0.78 + 0.22 * Math.sin(ambientTime * 4.0);
    ctx.save();
    drawRadialGlow(ctx, ex, ey, 6, unlocked ? 72 : 48, [
      [0, unlocked ? 'rgba(94, 248, 218, 0.82)' : 'rgba(246, 198, 92, 0.54)'],
      [0.55, unlocked ? 'rgba(248, 214, 108, 0.36)' : 'rgba(246, 170, 72, 0.18)'],
      [1, 'rgba(0, 0, 0, 0)'],
    ]);

    ctx.translate(ex, ey);
    ctx.rotate(ambientTime * (unlocked ? 1.15 : 0.35));
    ctx.strokeStyle = unlocked ? '#5cf2d6' : '#e8bd62';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 0, 23, 0, Math.PI * 2);
    ctx.stroke();
    for (let s = 0; s < 8; s += 1) {
      const a = (s * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 14, Math.sin(a) * 14);
      ctx.lineTo(Math.cos(a) * 25, Math.sin(a) * 25);
      ctx.stroke();
    }
    ctx.rotate(-ambientTime * (unlocked ? 2.1 : 0.65));
    ctx.fillStyle = unlocked ? `rgba(116, 255, 228, ${0.48 * pulse})` : 'rgba(202, 138, 52, 0.34)';
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Sculpted bronze twin archway pillars + solar light spire
    ctx.save();
    ctx.strokeStyle = unlocked ? '#f8d882' : '#b88a42';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(ex, ey - 10, 22, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    if (unlocked) {
      const beam = ctx.createLinearGradient(ex, ey - 90, ex, ey + 10);
      beam.addColorStop(0, 'rgba(104, 250, 220, 0)');
      beam.addColorStop(0.55, 'rgba(248, 224, 134, 0.34)');
      beam.addColorStop(1, 'rgba(92, 244, 212, 0.62)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(ex - 16, ey);
      ctx.lineTo(ex - 27, ey - 90);
      ctx.lineTo(ex + 27, ey - 90);
      ctx.lineTo(ex + 16, ey);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawRadialGlow(ctx, x, y, r0, r1, stops) {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r1, 0, Math.PI * 2);
  ctx.fill();
}

function drawKeyEntity(ctx, key, time) {
  const cx = (key.x + 0.5) * TILE_SIZE;
  const cy = (key.y + 0.5) * TILE_SIZE - 4 + Math.sin(time * 4 + key.id * 1.8) * 3.5;
  ctx.save();
  drawRadialGlow(ctx, cx, cy + 4, 2, 26, [[0, 'rgba(255, 224, 114, 0.72)'], [1, 'rgba(255, 224, 114, 0)']]);
  ctx.translate(cx, cy);
  ctx.rotate(Math.sin(time * 2.2 + key.id) * 0.14);
  ctx.strokeStyle = '#fff2ba';
  ctx.fillStyle = '#f6c453';
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(0, -6, 7.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#2d2010';
  ctx.beginPath(); ctx.arc(0, -6, 3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f6c453';
  ctx.fillRect(-2.2, 1, 4.4, 13); ctx.fillRect(2, 6, 5.5, 2.8); ctx.fillRect(2, 10.5, 4.2, 2.8);
  ctx.restore();
}

function drawShrineEntity(ctx, shrine, time) {
  const cx = (shrine.x + 0.5) * TILE_SIZE;
  const cy = (shrine.y + 0.5) * TILE_SIZE;
  ctx.save();
  ctx.fillStyle = '#3a2d24';
  ctx.strokeStyle = shrine.used ? '#6c7484' : '#e4ae52';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(cx, cy + 6, 15, 9, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (!shrine.used) {
    const f = Math.sin(time * 11 + shrine.id * 3) * 2.2;
    drawRadialGlow(ctx, cx, cy - 3, 3, 34, [[0, 'rgba(255, 202, 98, 0.78)'], [1, 'rgba(255, 140, 48, 0)']]);
    ctx.fillStyle = '#ff8a3d';
    ctx.beginPath();
    ctx.moveTo(cx - 9, cy + 3);
    ctx.quadraticCurveTo(cx - 4, cy - 16 + f, cx, cy - 19 + f);
    ctx.quadraticCurveTo(cx + 5, cy - 15 - f * 0.5, cx + 9, cy + 3);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe999';
    ctx.beginPath(); ctx.moveTo(cx - 4.5, cy + 3); ctx.quadraticCurveTo(cx, cy - 11 + f, cx + 4.5, cy + 3); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawWardEntity(ctx, ward, time) {
  const wx = ward.x * TILE_SIZE;
  const wy = ward.y * TILE_SIZE;
  const pulse = 0.75 + 0.25 * Math.sin(time * 6 + ward.phase);
  ctx.save();
  drawRadialGlow(ctx, wx, wy, 4, 36, [[0, `rgba(255, 94, 68, ${0.72 * pulse})`], [0.6, 'rgba(235, 58, 44, 0.24)'], [1, 'rgba(235, 58, 44, 0)']]);
  ctx.translate(wx, wy - 4);
  ctx.rotate(time * 2.1 + ward.phase);
  ctx.strokeStyle = '#ff9c7e'; ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? 15.5 : 9;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath(); ctx.stroke();
  ctx.fillStyle = '#ff573d'; ctx.beginPath(); ctx.arc(0, 0, 8.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff0b8'; ctx.beginPath(); ctx.arc(0, 0, 3.8, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawPlayerCartographer(ctx, state) {
  const { player, ambientTime } = state;
  const px = player.x * TILE_SIZE;
  const py = player.y * TILE_SIZE;
  const bob = player.moving ? Math.abs(Math.sin(player.walkCycle)) * 3.5 : Math.sin(ambientTime * 2.5) * 1.2;

  ctx.save();
  if (player.invulnTimer > 0 && Math.floor(ambientTime * 14) % 2 === 0) {
    ctx.globalAlpha = 0.55;
  }

  // Golden compass footing ring so the Cartographer reads cleanly at any zoom
  ctx.strokeStyle = 'rgba(248, 214, 120, 0.62)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(px, py + 11, 17, 9, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(8, 11, 22, 0.5)';
  ctx.beginPath();
  ctx.ellipse(px, py + 11, 14, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Royal cobalt cloak with gold brass trim
  ctx.fillStyle = '#1f4f8c';
  ctx.strokeStyle = '#f8d57e';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(px - 13, py + 9 - bob * 0.4);
  ctx.quadraticCurveTo(px - 11, py - 10 - bob, px, py - 14 - bob);
  ctx.quadraticCurveTo(px + 11, py - 10 - bob, px + 13, py + 9 - bob * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Broad-brimmed Cartographer hat + gilded clasp
  ctx.fillStyle = '#192d4f';
  ctx.beginPath();
  ctx.ellipse(px, py - 12 - bob, 13.5, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f8d57e';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.fillStyle = '#243f6b';
  ctx.beginPath();
  ctx.arc(px, py - 15 - bob, 7.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffe6a3';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  const lx = px + Math.cos(player.facingAngle) * 16;
  const ly = py - 2 + Math.sin(player.facingAngle) * 13 - bob * 0.7;
  drawRadialGlow(ctx, lx, ly, 1, 24, [[0, 'rgba(255, 248, 200, 0.98)'], [0.45, 'rgba(255, 194, 78, 0.56)'], [1, 'rgba(248, 186, 76, 0)']]);
  ctx.fillStyle = '#fff9db'; ctx.strokeStyle = '#b88024'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(lx, ly, 4.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawPillTag(ctx, cx, cy, text, bg, border, fg, maxW = 0) {
  ctx.save();
  ctx.font = 'bold 10px Georgia, serif';
  const tw = ctx.measureText(text).width + 14;
  const th = 19;
  const safeX = maxW > 0 ? Math.max(tw * 0.5 + 10, Math.min(maxW - tw * 0.5 - 10, cx)) : cx;
  ctx.fillStyle = bg;
  ctx.fillRect(safeX - tw * 0.5, cy - th * 0.5, tw, th);
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.3;
  ctx.strokeRect(safeX - tw * 0.5, cy - th * 0.5, tw, th);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, safeX, cy + 0.5);
  ctx.restore();
}

/**
 * Pass 5: Draws floating world callouts in screen space AFTER walls & shadow lighting,
 * skipping off-edge anchors so badges NEVER clip or collide with the offscreen EXIT compass.
 */
function drawWorldCallouts(ctx, state, revealAll, width, height, offsetX, offsetY, zoom) {
  const { vault, fog, ambientTime } = state;
  const toScreen = (wx, wy) => ({ x: wx * zoom + offsetX, y: wy * zoom + offsetY });
  const inSafeFrame = (sx, sy, padX = 52) => sx > padX && sx < width - padX && sy > 74 && sy < height - 88;

  // Sundial Exit Archway badge (only when exit itself is comfortably onscreen)
  const eIdx = tileIndex(vault.exit.x, vault.exit.y, vault.cols);
  if (revealAll || fog.explored[eIdx] || fog.sonarTimer[eIdx] > 0) {
    const exitPos = toScreen((vault.exit.x + 0.5) * TILE_SIZE, (vault.exit.y + 0.5) * TILE_SIZE);
    const exitOnscreen = exitPos.x > 68 && exitPos.x < width - 68 && exitPos.y > 84 && exitPos.y < height - 104;
    if (exitOnscreen) {
      const unlocked = state.exitUnlocked;
      const label = unlocked ? 'SUNDIAL EXIT' : `SEALED ${state.keysCollected}/${vault.keys.length}`;
      drawPillTag(
        ctx,
        exitPos.x,
        exitPos.y - 42 * zoom,
        label,
        unlocked ? 'rgba(9, 32, 34, 0.94)' : 'rgba(26, 19, 13, 0.92)',
        unlocked ? '#5cf2d6' : '#f2c15e',
        unlocked ? '#c2fff3' : '#ffe6a8',
        width,
      );
    }
  }

  // Closed Sluice Gate tags
  for (const gate of vault.gates) {
    if (gate.isOpen) continue;
    const gIdx = tileIndex(gate.x, gate.y, vault.cols);
    if (!revealAll && !fog.explored[gIdx] && fog.sonarTimer[gIdx] <= 0) continue;
    const pos = toScreen((gate.x + 0.5) * TILE_SIZE, gate.y * TILE_SIZE - WALL_EXTRUDE + TILE_SIZE * 0.5);
    if (!inSafeFrame(pos.x, pos.y)) continue;
    drawPillTag(ctx, pos.x, pos.y, 'SLUICE', 'rgba(14, 34, 42, 0.9)', '#54e2cf', '#d2fff7', width);
  }

  // Pressure plate tags
  for (const sw of vault.switches) {
    const sIdx = tileIndex(sw.x, sw.y, vault.cols);
    if (!revealAll && !fog.explored[sIdx] && fog.sonarTimer[sIdx] <= 0) continue;
    const pos = toScreen((sw.x + 0.5) * TILE_SIZE, (sw.y + 0.5) * TILE_SIZE + 26);
    if (!inSafeFrame(pos.x, pos.y)) continue;
    drawPillTag(
      ctx,
      pos.x,
      pos.y,
      sw.pressed ? 'ENGAGED' : 'PLATE',
      'rgba(18, 22, 34, 0.88)',
      sw.pressed ? '#5df2dc' : '#e6b85c',
      sw.pressed ? '#b8fff3' : '#ffe6a8',
      width,
    );
  }

  // Waystone label
  if (state.waystone) {
    const pos = toScreen((state.waystone.x + 0.5) * TILE_SIZE, (state.waystone.y + 0.5) * TILE_SIZE + 24);
    if (inSafeFrame(pos.x, pos.y)) {
      drawPillTag(ctx, pos.x, pos.y, 'WAYSTONE [F]', 'rgba(24, 16, 44, 0.92)', '#b69bff', '#efe8ff', width);
    }
  }

  // Active Breach Wall dashed outline & crisp floating prompt
  if (state.breachCandidate && state.player.breachCharges > 0 && state.screen === SCREEN.PLAYING) {
    const gx = state.breachCandidate.x;
    const gy = state.breachCandidate.y;
    const tl = toScreen(gx * TILE_SIZE, gy * TILE_SIZE - WALL_EXTRUDE);
    const sz = TILE_SIZE * zoom;
    const pulse = 0.72 + 0.28 * Math.sin(ambientTime * 7);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 210, 102, ${pulse})`;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(tl.x + 2, tl.y + 2, sz - 4, sz - 4);
    ctx.setLineDash([]);
    ctx.restore();
    drawPillTag(
      ctx,
      tl.x + sz * 0.5,
      tl.y - 12,
      'BREACH [E]',
      'rgba(28, 17, 11, 0.94)',
      '#ffad52',
      '#ffe59e',
      width,
    );
  }
}

function drawOffscreenExitCompass(ctx, width, height, state, offsetX, offsetY, zoom) {
  const { vault, ambientTime } = state;
  const ex = (vault.exit.x + 0.5) * TILE_SIZE * zoom + offsetX;
  const ey = (vault.exit.y + 0.5) * TILE_SIZE * zoom + offsetY;
  const pad = 68;
  if (ex > pad && ex < width - pad && ey > 84 && ey < height - 104) return;

  const cx = width * 0.5;
  const cy = height * 0.5;
  const angle = Math.atan2(ey - cy, ex - cx);
  const edgeX = Math.max(pad, Math.min(width - pad, cx + Math.cos(angle) * (width * 0.43)));
  const edgeY = Math.max(92, Math.min(height - 106, cy + Math.sin(angle) * (height * 0.39)));
  const pulse = 0.75 + 0.25 * Math.sin(ambientTime * 4.5);
  const accent = state.exitUnlocked ? '#5cf2d6' : '#f2c15e';

  ctx.save();
  ctx.translate(edgeX, edgeY);
  ctx.fillStyle = 'rgba(12, 18, 32, 0.88)'; ctx.strokeStyle = accent; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 21, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.save();
  ctx.rotate(angle); ctx.fillStyle = accent; ctx.globalAlpha = pulse;
  ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(4, -6.5); ctx.lineTo(7, 0); ctx.lineTo(4, 6.5); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#f8f0d8'; ctx.font = 'bold 9px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('EXIT', 0, 0.5);
  ctx.restore();
}

export function renderLabyrinthScene(canvas, state) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth || 1280;
  const height = canvas.clientHeight || 800;
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const { vault, fog, player, camera, ambientTime } = state;
  const revealAll = state.screen === SCREEN.TITLE || state.screen === SCREEN.VICTORY;
  const { offsetX, offsetY, zoom } = computeCameraOffset(width, height, state);

  drawChartBackdrop(ctx, width, height, camera.x, camera.y, ambientTime);

  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(zoom, zoom);

  const minX = Math.max(0, Math.floor((-offsetX) / (TILE_SIZE * zoom)) - 1);
  const maxX = Math.min(vault.cols - 1, Math.ceil((width - offsetX) / (TILE_SIZE * zoom)) + 1);
  const minY = Math.max(0, Math.floor((-offsetY) / (TILE_SIZE * zoom)) - 1);
  const maxY = Math.min(vault.rows - 1, Math.ceil((height - offsetY) / (TILE_SIZE * zoom)) + 2);

  // Pass 1: Walkable flagstones
  for (let gy = minY; gy <= maxY; gy += 1) {
    for (let gx = minX; gx <= maxX; gx += 1) {
      const tile = vault.grid[tileIndex(gx, gy, vault.cols)];
      if (isPassableTile(tile)) {
        drawFloorTile(ctx, state, gx, gy, revealAll);
      }
    }
  }

  // Hover highlight
  if (state.hoverTile && state.screen === SCREEN.PLAYING) {
    const hx = state.hoverTile.x;
    const hy = state.hoverTile.y;
    if (hx >= 0 && hy >= 0 && hx < vault.cols && hy < vault.rows) {
      const hIdx = tileIndex(hx, hy, vault.cols);
      if (fog.explored[hIdx] && isPassableTile(vault.grid[hIdx])) {
        ctx.strokeStyle = 'rgba(110, 245, 224, 0.72)';
        ctx.lineWidth = 2;
        ctx.strokeRect(hx * TILE_SIZE + 3, hy * TILE_SIZE + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      }
    }
  }

  // Pass 2: Breadcrumb trail, active mouse A* ribbon & floor interactives
  drawBreadcrumbAndPath(ctx, state);
  drawFloorInteractives(ctx, state, revealAll);

  // Pass 3: Y-sorted 2.5D extruded walls, shrines, keys, wards & Cartographer
  const playerRow = Math.floor(player.y);
  for (let gy = minY; gy <= maxY; gy += 1) {
    for (let gx = minX; gx <= maxX; gx += 1) {
      const tile = vault.grid[tileIndex(gx, gy, vault.cols)];
      if (!isPassableTile(tile)) {
        drawWallBlock(ctx, state, gx, gy, tile, revealAll);
      }
    }

    for (const shrine of vault.shrines) {
      if (shrine.y !== gy) continue;
      const sIdx = tileIndex(shrine.x, shrine.y, vault.cols);
      if (revealAll || fog.explored[sIdx] || fog.sonarTimer[sIdx] > 0) {
        drawShrineEntity(ctx, shrine, ambientTime);
      }
    }

    for (const key of vault.keys) {
      if (key.collected || key.y !== gy) continue;
      const kIdx = tileIndex(key.x, key.y, vault.cols);
      if (revealAll || fog.explored[kIdx] || fog.sonarTimer[kIdx] > 0) {
        drawKeyEntity(ctx, key, ambientTime);
      }
    }

    for (const ward of vault.wards) {
      if (Math.floor(ward.y) !== gy) continue;
      const wIdx = tileIndex(Math.floor(ward.x), Math.floor(ward.y), vault.cols);
      if (revealAll || fog.visibleNow[wIdx] || fog.sonarTimer[wIdx] > 0) {
        drawWardEntity(ctx, ward, ambientTime);
      }
    }

    if (playerRow === gy && state.screen !== SCREEN.TITLE) {
      drawPlayerCartographer(ctx, state);
    }
  }

  for (const wave of state.sonarWaves) {
    const a = Math.max(0, wave.life / wave.maxLife);
    ctx.save();
    ctx.strokeStyle = `rgba(92, 240, 218, ${a * 0.88})`; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.arc(wave.x * TILE_SIZE, wave.y * TILE_SIZE, wave.radius * TILE_SIZE, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = `rgba(248, 210, 104, ${a * 0.48})`; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(wave.x * TILE_SIZE, wave.y * TILE_SIZE, Math.max(4, (wave.radius - 0.35) * TILE_SIZE), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  for (const p of state.particles) {
    ctx.save(); ctx.globalAlpha = Math.max(0, p.life / p.maxLife); ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x * TILE_SIZE, p.y * TILE_SIZE, p.size, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }

  // Pass 4 (in-world shadow lighting BEFORE callouts so labels stay razor crisp!)
  ctx.restore();

  if (!revealAll) {
    const { canvas: lCanvas, ctx: lCtx } = ensureLightBuffer(width, height);
    lCtx.globalCompositeOperation = 'source-over';
    lCtx.clearRect(0, 0, width, height);
    lCtx.fillStyle = PALETTE.memoryTint;
    lCtx.fillRect(0, 0, width, height);

    const clipPoly = (targetCtx) => {
      targetCtx.beginPath();
      for (let i = 0; i < fog.polygon.length; i += 1) {
        const vx = fog.polygon[i].x * TILE_SIZE * zoom + offsetX;
        const vy = fog.polygon[i].y * TILE_SIZE * zoom + offsetY;
        if (i === 0) targetCtx.moveTo(vx, vy);
        else targetCtx.lineTo(vx, vy);
      }
      targetCtx.closePath();
      targetCtx.clip();
    };
    const cutLight = (cx, cy, r0, r1, a0) => {
      lCtx.save();
      lCtx.globalCompositeOperation = 'destination-out';
      const g = lCtx.createRadialGradient(cx, cy, r0, cx, cy, r1);
      g.addColorStop(0, `rgba(0,0,0,${a0})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lCtx.fillStyle = g;
      lCtx.fillRect(cx - r1, cy - r1, r1 * 2, r1 * 2);
      lCtx.restore();
    };

    if (fog.polygon.length > 2) {
      const px = player.x * TILE_SIZE * zoom + offsetX;
      const py = player.y * TILE_SIZE * zoom + offsetY;
      const flicker = 1 + Math.sin(ambientTime * 7.8) * 0.024 + Math.cos(ambientTime * 13.1) * 0.014;
      const visPx = computeVisionRadius(player.lantern) * TILE_SIZE * zoom * flicker;
      lCtx.save();
      clipPoly(lCtx);
      cutLight(px, py, visPx * 0.25, visPx, 1);
      lCtx.restore();
    }

    for (const sh of vault.shrines) {
      if (sh.used) continue;
      const sIdx = tileIndex(sh.x, sh.y, vault.cols);
      if (fog.explored[sIdx] || fog.sonarTimer[sIdx] > 0) {
        cutLight((sh.x + 0.5) * TILE_SIZE * zoom + offsetX, (sh.y + 0.5) * TILE_SIZE * zoom + offsetY, 6, 92 * zoom, 0.88);
      }
    }

    const eIdx = tileIndex(vault.exit.x, vault.exit.y, vault.cols);
    if (fog.explored[eIdx] || fog.sonarTimer[eIdx] > 0) {
      cutLight((vault.exit.x + 0.5) * TILE_SIZE * zoom + offsetX, (vault.exit.y + 0.5) * TILE_SIZE * zoom + offsetY, 8, 128, 0.96);
    }

    ctx.drawImage(lCanvas, 0, 0, width, height);

    if (fog.polygon.length > 2) {
      const px = player.x * TILE_SIZE * zoom + offsetX;
      const py = player.y * TILE_SIZE * zoom + offsetY;
      const warmR = computeVisionRadius(player.lantern) * TILE_SIZE * zoom * 0.88;
      ctx.save();
      clipPoly(ctx);
      const warmBloom = ctx.createRadialGradient(px, py, 8, px, py, warmR);
      warmBloom.addColorStop(0, 'rgba(255, 224, 134, 0.28)');
      warmBloom.addColorStop(0.55, 'rgba(244, 170, 68, 0.11)');
      warmBloom.addColorStop(1, 'rgba(244, 170, 68, 0)');
      ctx.fillStyle = warmBloom;
      ctx.fillRect(px - warmR, py - warmR, warmR * 2, warmR * 2);
      ctx.restore();
    }

    if (player.inDeadEnd) {
      const deadGrad = ctx.createRadialGradient(width * 0.5, height * 0.5, width * 0.28, width * 0.5, height * 0.5, width * 0.65);
      deadGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      deadGrad.addColorStop(1, 'rgba(66, 118, 186, 0.24)');
      ctx.fillStyle = deadGrad;
      ctx.fillRect(0, 0, width, height);
    }
  } else if (state.screen === SCREEN.TITLE) {
    const spot = ctx.createRadialGradient(width * 0.5, height * 0.5, 110, width * 0.5, height * 0.5, width * 0.66);
    spot.addColorStop(0, 'rgba(248, 212, 123, 0.08)');
    spot.addColorStop(0.6, 'rgba(14, 20, 36, 0.26)');
    spot.addColorStop(1, 'rgba(7, 11, 22, 0.68)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, width, height);
  }

  // Pass 5: Viewport-safe unclipped crisp world callout badges over everything
  drawWorldCallouts(ctx, state, revealAll, width, height, offsetX, offsetY, zoom);

  if (!revealAll) {
    drawOffscreenExitCompass(ctx, width, height, state, offsetX, offsetY, zoom);
  }
}
