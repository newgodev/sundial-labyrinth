// Ornate Cartographer's Parchment-and-Brass live minimap, Expanded Atlas overlay,
// and Victory Ledger Route Replay comparison renderer.

import { PALETTE, TILE } from './config.js';
import { isPassableTile, tileIndex } from './mazeAnalysis.js';

function computeMapTransform(width, height, cols, rows, padding = 14) {
  const usableW = Math.max(10, width - padding * 2);
  const usableH = Math.max(10, height - padding * 2);
  const cell = Math.min(usableW / cols, usableH / rows);
  const mapW = cell * cols;
  const mapH = cell * rows;
  const ox = (width - mapW) * 0.5;
  const oy = (height - mapH) * 0.5;
  return { cell, ox, oy, mapW, mapH };
}

export function minimapPointToTile(canvas, state, clientX, clientY, padding = 12) {
  const rect = canvas.getBoundingClientRect();
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  const { cols, rows } = state.vault;
  const { cell, ox, oy } = computeMapTransform(rect.width, rect.height, cols, rows, padding);
  const gx = Math.floor((sx - ox) / cell);
  const gy = Math.floor((sy - oy) / cell);
  if (gx < 0 || gy < 0 || gx >= cols || gy >= rows) return null;
  return { x: gx, y: gy };
}

function drawRouteTrail(ctx, trail, ox, oy, cell, stroke, lineW, warpStroke, warpW) {
  if (trail.length <= 1) return;
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < trail.length; i += 1) {
    const tx = ox + (trail[i].x + 0.5) * cell;
    const ty = oy + (trail[i].y + 0.5) * cell;
    if (i === 0 || trail[i].warp) ctx.moveTo(tx, ty);
    else ctx.lineTo(tx, ty);
  }
  ctx.stroke();
  ctx.strokeStyle = warpStroke;
  ctx.lineWidth = warpW;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  for (let i = 1; i < trail.length; i += 1) {
    if (!trail[i].warp) continue;
    ctx.moveTo(ox + (trail[i - 1].x + 0.5) * cell, oy + (trail[i - 1].y + 0.5) * cell);
    ctx.lineTo(ox + (trail[i].x + 0.5) * cell, oy + (trail[i].y + 0.5) * cell);
  }
  ctx.stroke();
  ctx.restore();
}

function drawCompassRose(ctx, cx, cy, r) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(232, 194, 114, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(242, 206, 126, 0.85)';
  ctx.beginPath();
  ctx.moveTo(0, -r - 2);
  ctx.lineTo(2.6, 0);
  ctx.lineTo(0, r * 0.55);
  ctx.lineTo(-2.6, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#e8cf94';
  ctx.font = 'bold 8px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', 0, -r - 7);
  ctx.restore();
}

export function renderCartographerMap(canvas, state, options = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth || 252;
  const height = canvas.clientHeight || 196;
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const { vault, fog, player, trail, ambientTime } = state;
  const { cols, rows, grid } = vault;
  const pad = options.padding ?? 12;
  const { cell, ox, oy, mapW, mapH } = computeMapTransform(width, height, cols, rows, pad);

  // Antique dark obsidian-vellum cartography chart backing
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, width, height);

  // Subtle parchment hairline grid across unexplored fog
  ctx.strokeStyle = 'rgba(218, 188, 124, 0.08)';
  ctx.lineWidth = 1;
  for (let gx = ox; gx <= ox + mapW + 1; gx += cell * 2) {
    ctx.beginPath();
    ctx.moveTo(gx, oy);
    ctx.lineTo(gx, oy + mapH);
    ctx.stroke();
  }
  for (let gy = oy; gy <= oy + mapH + 1; gy += cell * 2) {
    ctx.beginPath();
    ctx.moveTo(ox, gy);
    ctx.lineTo(ox + mapW, gy);
    ctx.stroke();
  }

  // Draw explored and sonar-echoed cells
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const idx = tileIndex(x, y, cols);
      const explored = fog.explored[idx] === 1;
      const sonar = fog.sonarTimer[idx];
      const rx = ox + x * cell;
      const ry = oy + y * cell;

      if (!explored && sonar <= 0) {
        // Uncharted fog cell — distinctly darker hatched ink texture
        ctx.fillStyle = (x + y) % 2 === 0 ? '#162036' : '#131c30';
        ctx.fillRect(rx, ry, cell + 0.4, cell + 0.4);
        continue;
      }

      const tile = grid[idx];
      if (tile === TILE.WALL) {
        ctx.fillStyle = explored ? '#2b3959' : 'rgba(56, 98, 120, 0.72)';
        ctx.fillRect(rx, ry, cell + 0.4, cell + 0.4);
      } else if (tile === TILE.CRACKED) {
        ctx.fillStyle = '#d97736';
        ctx.fillRect(rx, ry, cell + 0.4, cell + 0.4);
      } else if (tile === TILE.GATE_CLOSED) {
        ctx.fillStyle = '#3cb7a8';
        ctx.fillRect(rx, ry, cell + 0.4, cell + 0.4);
      } else {
        // Warm illuminated parchment floor vs muted terracotta tint for dead-end stubs
        const dead = vault.deadEndDepth[idx] > 0;
        if (!explored && sonar > 0) {
          ctx.fillStyle = 'rgba(92, 232, 212, 0.48)';
        } else if (dead && state.visitedCount[idx] > 0) {
          ctx.fillStyle = '#b99b86';
        } else {
          ctx.fillStyle = PALETTE.parchmentMap;
        }
        ctx.fillRect(rx, ry, cell + 0.4, cell + 0.4);
      }
    }
  }

  drawRouteTrail(ctx, trail, ox, oy, cell, 'rgba(218, 142, 32, 0.88)', Math.max(1.6, cell * 0.22), 'rgba(182, 155, 255, 0.82)', Math.max(1.2, cell * 0.16));

  // Active mouse A* path preview on minimap
  if (state.waypointPath.length > 0) {
    ctx.save();
    ctx.strokeStyle = '#4be8c8';
    ctx.lineWidth = Math.max(1.4, cell * 0.2);
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(ox + player.x * cell, oy + player.y * cell);
    for (const node of state.waypointPath) {
      ctx.lineTo(ox + (node.x + 0.5) * cell, oy + (node.y + 0.5) * cell);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Pressure plates
  for (const sw of vault.switches) {
    const idx = tileIndex(sw.x, sw.y, cols);
    if (!fog.explored[idx] && fog.sonarTimer[idx] <= 0) continue;
    ctx.fillStyle = sw.pressed ? '#5df2dc' : '#f2be5c';
    ctx.beginPath();
    ctx.arc(ox + (sw.x + 0.5) * cell, oy + (sw.y + 0.5) * cell, Math.max(2.6, cell * 0.28), 0, Math.PI * 2);
    ctx.fill();
  }

  // Unlit Shrines
  for (const sh of vault.shrines) {
    if (sh.used) continue;
    const idx = tileIndex(sh.x, sh.y, cols);
    if (!fog.explored[idx] && fog.sonarTimer[idx] <= 0) continue;
    ctx.fillStyle = '#ff9642';
    ctx.fillRect(
      ox + (sh.x + 0.26) * cell,
      oy + (sh.y + 0.26) * cell,
      Math.max(3, cell * 0.48),
      Math.max(3, cell * 0.48),
    );
  }

  // Uncollected Seal Keys (crisp gold diamonds)
  for (const key of vault.keys) {
    if (key.collected) continue;
    const idx = tileIndex(key.x, key.y, cols);
    if (!fog.explored[idx] && fog.sonarTimer[idx] <= 0) continue;
    const kx = ox + (key.x + 0.5) * cell;
    const ky = oy + (key.y + 0.5) * cell;
    const r = Math.max(3.4, cell * 0.38);
    ctx.fillStyle = '#ffe066';
    ctx.strokeStyle = '#3b2406';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(kx, ky - r);
    ctx.lineTo(kx + r, ky);
    ctx.lineTo(kx, ky + r);
    ctx.lineTo(kx - r, ky);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Waystone marker
  if (state.waystone) {
    const wx = ox + (state.waystone.x + 0.5) * cell;
    const wy = oy + (state.waystone.y + 0.5) * cell;
    ctx.fillStyle = '#c4b5fd';
    ctx.beginPath();
    ctx.arc(wx, wy, Math.max(3.2, cell * 0.34), 0, Math.PI * 2);
    ctx.fill();
  }

  // Patrolling Cinder Wards (when currently visible or pinged by sonar)
  for (const ward of vault.wards) {
    const idx = tileIndex(Math.floor(ward.x), Math.floor(ward.y), cols);
    if (!fog.visibleNow[idx] && fog.sonarTimer[idx] <= 0) continue;
    ctx.fillStyle = '#ff523b';
    ctx.beginPath();
    ctx.arc(ox + ward.x * cell, oy + ward.y * cell, Math.max(3, cell * 0.32), 0, Math.PI * 2);
    ctx.fill();
  }

  // Exit Archway beacon (shown when discovered, pinged by sonar, OR unlocked!)
  const exitIdx = tileIndex(vault.exit.x, vault.exit.y, cols);
  const showExitExact = fog.explored[exitIdx] || fog.sonarTimer[exitIdx] > 0 || state.exitUnlocked;
  if (showExitExact) {
    const ex = ox + (vault.exit.x + 0.5) * cell;
    const ey = oy + (vault.exit.y + 0.5) * cell;
    const pulse = 1 + Math.sin(ambientTime * 5) * 0.18;
    const er = Math.max(4.5, cell * 0.48) * pulse;
    ctx.save();
    ctx.fillStyle = state.exitUnlocked ? '#4ff5d5' : '#f8cf68';
    ctx.strokeStyle = '#0c2124';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? er : er * 0.48;
      if (i === 0) ctx.moveTo(ex + Math.cos(a) * rad, ey + Math.sin(a) * rad);
      else ctx.lineTo(ex + Math.cos(a) * rad, ey + Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Player directional brass pointer arrow
  const px = ox + player.x * cell;
  const py = oy + player.y * cell;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(player.facingAngle);
  const pr = Math.max(4.5, cell * 0.45);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#18243e';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pr * 1.15, 0);
  ctx.lineTo(-pr * 0.75, -pr * 0.72);
  ctx.lineTo(-pr * 0.35, 0);
  ctx.lineTo(-pr * 0.75, pr * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Ornate brass frame border & corner compass rose
  ctx.strokeStyle = 'rgba(226, 186, 106, 0.5)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(ox - 2, oy - 2, mapW + 4, mapH + 4);
  drawCompassRose(ctx, width - 19, 22, 7.5);
}

/**
 * Renders the complete architectural Route Replay comparison on the Vault Victory Ledger:
 * full labyrinth + dashed cyan Optimal Par Route vs solid gold Player Route.
 */
export function renderVictoryRouteReplay(canvas, state) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth || 380;
  const height = canvas.clientHeight || 250;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const { vault, trail } = state;
  const { cols, rows, grid, optimalPath } = vault;
  const { cell, ox, oy, mapW, mapH } = computeMapTransform(width, height, cols, rows, 16);

  ctx.fillStyle = '#101726';
  ctx.fillRect(0, 0, width, height);

  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const tile = grid[tileIndex(x, y, cols)];
      const rx = ox + x * cell;
      const ry = oy + y * cell;
      if (isPassableTile(tile)) {
        ctx.fillStyle = '#dfd0ad';
      } else if (tile === TILE.CRACKED) {
        ctx.fillStyle = '#c87336';
      } else {
        ctx.fillStyle = '#24314d';
      }
      ctx.fillRect(rx, ry, cell + 0.4, cell + 0.4);
    }
  }

  // Highlight any breached shortcut tiles on the replay map
  for (const bt of state.breachedTiles || []) {
    const bx = ox + bt.x * cell;
    const by = oy + bt.y * cell;
    ctx.fillStyle = 'rgba(255, 148, 64, 0.78)';
    ctx.fillRect(bx + 1, by + 1, cell - 2, cell - 2);
  }

  drawRouteTrail(ctx, trail, ox, oy, cell, '#f2a92c', Math.max(3.0, cell * 0.32), '#c4b5fd', Math.max(1.8, cell * 0.18));

  // Optimal shortest standard route (dashed glowing cyan layered cleanly on top)
  if (optimalPath && optimalPath.length > 1) {
    ctx.save();
    ctx.strokeStyle = '#3ef0d8';
    ctx.lineWidth = Math.max(2.0, cell * 0.21);
    ctx.setLineDash([5, 4]);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < optimalPath.length; i += 1) {
      const tx = ox + (optimalPath[i].x + 0.5) * cell;
      const ty = oy + (optimalPath[i].y + 0.5) * cell;
      if (i === 0) ctx.moveTo(tx, ty);
      else ctx.lineTo(tx, ty);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Start & Exit landmarks
  const sx = ox + (vault.start.x + 0.5) * cell;
  const sy = oy + (vault.start.y + 0.5) * cell;
  ctx.fillStyle = '#2a5699';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(sx, sy, Math.max(4.5, cell * 0.4), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const ex = ox + (vault.exit.x + 0.5) * cell;
  const ey = oy + (vault.exit.y + 0.5) * cell;
  ctx.fillStyle = '#54f5d6';
  ctx.strokeStyle = '#0e2929';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(ex, ey, Math.max(5.5, cell * 0.46), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(232, 194, 114, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(ox - 2, oy - 2, mapW + 4, mapH + 4);
}
