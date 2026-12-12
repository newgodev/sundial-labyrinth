// Core Sundial Labyrinth simulation state machine: vault progression, lantern stakes,
// dead-end detection feedback, Cinder Ward patrols, sluice switches, particles & escape grading.

import { PALETTE, PLAYER_CONFIG, SCREEN, TILE, VAULT_SPECS } from './config.js';
import {
  analyzeDeadEnds,
  findTilePath,
  isPassableTile,
  tileIndex,
} from './mazeAnalysis.js';
import { generateVaultMaze } from './mazeGenerator.js';
import {
  advancePlayerMotion,
  findBreachTarget,
  resolveMovementIntent,
} from './playerController.js';
import {
  createFogState,
  decaySonarTimers,
  revealSonarRing,
  updateVisibilityAndFog,
} from './visibility.js';

function spawnParticles(state, x, y, count, color, speedMin, speedMax, life = 0.75, size = 3.2) {
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = speedMin + Math.random() * (speedMax - speedMin);
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life,
      maxLife: life,
      color,
      size: size * (0.7 + Math.random() * 0.65),
    });
  }
}

function pushBannerNotice(state, text, tone = 'gold', duration = 2.4) {
  state.notice = { text, tone, timer: duration, maxTimer: duration };
}

function recomputeDynamicDeadEnds(state) {
  const { vault } = state;
  // Keep all architectural objective chambers permanently anchored so exiting a collected key,
  // switch, or shrine alcove never triggers a false wrong-turn penalty while breaches/gates update live.
  const anchors = [
    tileIndex(vault.start.x, vault.start.y, vault.cols),
    tileIndex(vault.exit.x, vault.exit.y, vault.cols),
    ...vault.keys.map((k) => tileIndex(k.x, k.y, vault.cols)),
    ...vault.switches.map((s) => tileIndex(s.x, s.y, vault.cols)),
    ...vault.shrines.map((sh) => tileIndex(sh.x, sh.y, vault.cols)),
  ];
  const info = analyzeDeadEnds(vault.grid, vault.cols, vault.rows, anchors);
  vault.deadEndDepth = info.depth;
  vault.deadEndDraftDx = info.draftDx;
  vault.deadEndDraftDy = info.draftDy;
}

function findNearestPassableTile(vault, gx, gy) {
  if (isPassableTile(vault.grid[tileIndex(gx, gy, vault.cols)])) return { x: gx, y: gy };
  for (let r = 1; r <= 3; r += 1) {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (Math.abs(dx) + Math.abs(dy) !== r) continue;
        const nx = gx + dx;
        const ny = gy + dy;
        if (nx <= 0 || ny <= 0 || nx >= vault.cols - 1 || ny >= vault.rows - 1) continue;
        if (isPassableTile(vault.grid[tileIndex(nx, ny, vault.cols)])) return { x: nx, y: ny };
      }
    }
  }
  return { x: vault.start.x, y: vault.start.y };
}

export function createVaultRun(vaultIndex, seed, cumulative = null) {
  const vault = generateVaultMaze(vaultIndex, seed);
  const fog = createFogState(vault.cols, vault.rows);

  const player = {
    x: vault.start.x + 0.5,
    y: vault.start.y + 0.5,
    tileX: vault.start.x,
    tileY: vault.start.y,
    facingAngle: -Math.PI * 0.25,
    moving: false,
    walkCycle: 0,
    lantern: 100,
    breachCharges: vault.spec.breachCharges,
    sonarCooldown: 0,
    invulnTimer: 0,
    inDeadEnd: false,
    deadEndDepth: 0,
  };

  const state = {
    screen: SCREEN.PLAYING,
    vault,
    fog,
    player,
    camera: {
      x: player.x,
      y: player.y,
      shake: 0,
      zoom: 1,
    },
    timeSec: 0,
    steps: 0,
    wrongTurns: 0,
    toolsUsed: 0,
    breachesMade: 0,
    keysCollected: 0,
    exitUnlocked: vault.keys.length === 0,
    waystone: null,
    sonarWaves: [],
    trail: [{ x: vault.start.x, y: vault.start.y }],
    visitedCount: new Uint8Array(vault.cols * vault.rows),
    waypointPath: [],
    hoverTile: null,
    breachCandidate: null,
    particles: [],
    notice: null,
    victoryDelay: 0,
    escapeSummary: null,
    atlasOpen: false,
    breachedTiles: [],
    cumulative: cumulative || {
      totalTimeSec: 0,
      totalSteps: 0,
      vaultsCleared: 0,
      clearedVaultIds: [],
    },
    ambientTime: 0,
  };

  state.visitedCount[tileIndex(vault.start.x, vault.start.y, vault.cols)] = 1;
  updateVisibilityAndFog(fog, vault, player.x, player.y, computeVisionRadius(player.lantern));
  state.breachCandidate = findBreachTarget(state);
  return state;
}

export function computeVisionRadius(lanternPct) {
  const t = Math.max(0, Math.min(1, lanternPct / 100));
  return PLAYER_CONFIG.minVisionTiles + (PLAYER_CONFIG.baseVisionTiles - PLAYER_CONFIG.minVisionTiles) * Math.pow(t, 0.65);
}

export function getExploredPercent(state) {
  const denom = Math.max(1, state.vault.totalFloorTiles);
  return Math.min(100, Math.round((state.fog.exploredFloors / denom) * 100));
}

export function triggerSonarPulse(state, audio) {
  if (state.screen !== SCREEN.PLAYING) return false;
  const { player, vault, fog } = state;
  if (player.sonarCooldown > 0) {
    pushBannerNotice(state, `Sonar recharging (${player.sonarCooldown.toFixed(1)}s)`, 'slate', 1.2);
    return false;
  }
  player.sonarCooldown = PLAYER_CONFIG.sonarCooldown;
  player.lantern = Math.max(4, player.lantern - PLAYER_CONFIG.sonarLanternCost);
  state.toolsUsed += 1;

  revealSonarRing(fog, vault, player.x, player.y, PLAYER_CONFIG.sonarMaxRadius, PLAYER_CONFIG.sonarDuration);
  state.sonarWaves.push({
    x: player.x,
    y: player.y,
    radius: 0.3,
    maxRadius: PLAYER_CONFIG.sonarMaxRadius,
    life: 1.15,
    maxLife: 1.15,
  });

  // Also ping exit sector direction on fog for 2.2s so sonar reveals the bearing to the way out
  const exitIdx = tileIndex(vault.exit.x, vault.exit.y, vault.cols);
  fog.sonarTimer[exitIdx] = Math.max(fog.sonarTimer[exitIdx], 3.2);

  spawnParticles(state, player.x, player.y, 18, PALETTE.exitTeal, 1.4, 3.8, 0.7, 3.4);
  pushBannerNotice(state, 'SONAR PULSE — Hidden passages & exit bearing echoed', 'teal', 2.2);
  audio.playSonarPulse();
  return true;
}

export function triggerBreachCharge(state, audio) {
  if (state.screen !== SCREEN.PLAYING) return false;
  const { player, vault } = state;
  if (player.breachCharges <= 0) {
    pushBannerNotice(state, 'No Breach Charges left on this vault', 'coral', 1.6);
    return false;
  }

  const target = findBreachTarget(state);
  if (!target) {
    pushBannerNotice(state, 'Move beside a Cracked Wall or thin partition to Breach [E]', 'slate', 1.8);
    return false;
  }

  const idx = tileIndex(target.x, target.y, vault.cols);
  vault.grid[idx] = TILE.FLOOR;
  vault.totalFloorTiles += 1;
  state.fog.explored[idx] = 1;
  state.fog.exploredFloors += 1;

  for (const cw of vault.crackedWalls) {
    if (cw.x === target.x && cw.y === target.y) cw.breached = true;
  }
  state.breachedTiles.push({ x: target.x, y: target.y, isCracked: target.isCracked });

  player.breachCharges -= 1;
  state.toolsUsed += 1;
  state.breachesMade += 1;
  state.camera.shake = 0.28;

  spawnParticles(state, target.x + 0.5, target.y + 0.5, 28, PALETTE.crackedGlow, 1.2, 4.6, 0.85, 4.4);
  spawnParticles(state, target.x + 0.5, target.y + 0.5, 16, '#8b99b5', 0.8, 3.2, 0.75, 3.6);
  recomputeDynamicDeadEnds(state);
  updateVisibilityAndFog(state.fog, vault, player.x, player.y, computeVisionRadius(player.lantern));
  state.breachCandidate = findBreachTarget(state);

  pushBannerNotice(
    state,
    target.isCracked ? 'SHORTCUT BREACHED — New corridor opened!' : 'MASONRY SHATTERED — Route reshaped!',
    'gold',
    2.4,
  );
  audio.playWallBreach();
  return true;
}

export function triggerWaystone(state, audio) {
  if (state.screen !== SCREEN.PLAYING) return false;
  const { player, vault } = state;

  if (!state.waystone) {
    const onGate = vault.gates.some((g) => g.x === player.tileX && g.y === player.tileY);
    if (onGate) {
      pushBannerNotice(state, 'Step off the Sluice Grate before anchoring a Waystone', 'slate', 1.8);
      return false;
    }
    state.waystone = { x: player.tileX, y: player.tileY, placedAt: state.timeSec };
    state.toolsUsed += 1;
    spawnParticles(state, player.x, player.y, 16, PALETTE.waystoneViolet, 0.9, 2.7, 0.7, 3.3);
    pushBannerNotice(state, 'WAYSTONE ANCHORED — Press [F] again to recall instantly', 'violet', 2.4);
    audio.playWaystoneDrop();
    return true;
  }

  // Recall instantaneously to anchored waystone (guarding against any dynamic gate closure)
  const safeDest = findNearestPassableTile(vault, state.waystone.x, state.waystone.y);
  spawnParticles(state, player.x, player.y, 20, PALETTE.waystoneViolet, 1.0, 3.5, 0.65, 3.6);
  player.x = safeDest.x + 0.5;
  player.y = safeDest.y + 0.5;
  player.tileX = safeDest.x;
  player.tileY = safeDest.y;
  const destDepth = vault.deadEndDepth[tileIndex(safeDest.x, safeDest.y, vault.cols)];
  player.inDeadEnd = destDepth > 0;
  player.deadEndDepth = destDepth;
  player.lantern = Math.max(4, player.lantern - PLAYER_CONFIG.waystoneRecallCost);
  state.waypointPath = [];
  state.waystone = null;
  state.toolsUsed += 1;
  state.trail.push({ x: safeDest.x, y: safeDest.y, warp: true });

  spawnParticles(state, player.x, player.y, 22, PALETTE.exitTeal, 1.1, 3.8, 0.7, 3.8);
  updateVisibilityAndFog(state.fog, vault, player.x, player.y, computeVisionRadius(player.lantern));
  state.breachCandidate = findBreachTarget(state);
  pushBannerNotice(state, 'RECALLED TO WAYSTONE — Escaped branch cleanly!', 'violet', 2.2);
  audio.playWaystoneRecall();
  return true;
}

export function requestMouseMoveToTile(state, tx, ty) {
  if (state.screen !== SCREEN.PLAYING) return false;
  const { vault, fog, player } = state;
  if (tx < 0 || ty < 0 || tx >= vault.cols || ty >= vault.rows) return false;
  const idx = tileIndex(tx, ty, vault.cols);
  if (!fog.explored[idx] && fog.sonarTimer[idx] <= 0) return false;
  if (!isPassableTile(vault.grid[idx])) return false;

  const path = findTilePath(vault.grid, vault.cols, vault.rows, player.tileX, player.tileY, tx, ty, fog.explored);
  if (!path || path.length <= 1) return false;
  state.waypointPath = path.slice(1);
  return true;
}

function handleTileEntry(state, newX, newY, audio) {
  const { vault, player } = state;
  const idx = tileIndex(newX, newY, vault.cols);
  player.tileX = newX;
  player.tileY = newY;
  state.steps += 1;
  state.trail.push({ x: newX, y: newY });
  state.visitedCount[idx] = Math.min(255, state.visitedCount[idx] + 1);

  const depth = vault.deadEndDepth[idx];
  const prevDepth = player.deadEndDepth;
  const wasDeadEnd = player.inDeadEnd;
  player.inDeadEnd = depth > 0;
  player.deadEndDepth = depth;
  audio.playFootstep(player.inDeadEnd);

  // Wrong turns cost lantern oil when pushing into a barren dead end, never while retreating out
  if (depth > 0 && depth >= prevDepth) {
    player.lantern = Math.max(0, player.lantern - vault.spec.deadEndStepCost);
    if (!wasDeadEnd) {
      state.wrongTurns += 1;
      pushBannerNotice(state, 'COLD DRAFT — Dead end ahead, wrong turns drain lantern!', 'slate', 1.8);
    }
  }

  // Seal Keys
  for (const key of vault.keys) {
    if (!key.collected && key.x === newX && key.y === newY) {
      key.collected = true;
      state.keysCollected += 1;
      const unlockedNow = state.keysCollected >= vault.keys.length;
      if (unlockedNow) state.exitUnlocked = true;
      spawnParticles(state, newX + 0.5, newY + 0.5, 24, PALETTE.keyGold, 1.2, 4.1, 0.85, 4.0);
      recomputeDynamicDeadEnds(state);
      pushBannerNotice(
        state,
        unlockedNow
          ? 'ALL SEALS CLAIMED — Sundial Exit Archway UNLOCKED!'
          : `SEAL KEY ${state.keysCollected}/${vault.keys.length} CLAIMED`,
        unlockedNow ? 'teal' : 'gold',
        2.8,
      );
      audio.playKeyCollect(unlockedNow);
    }
  }

  // Bronze Pressure Plates -> toggle linked Sluice Gates
  for (const sw of vault.switches) {
    if (sw.x === newX && sw.y === newY) {
      sw.pressed = !sw.pressed;
      sw.toggleCount += 1;
      let opened = 0;
      for (const gate of vault.gates) {
        if (gate.switchId !== sw.id) continue;
        gate.isOpen = !gate.isOpen;
        vault.grid[tileIndex(gate.x, gate.y, vault.cols)] = gate.isOpen ? TILE.GATE_OPEN : TILE.GATE_CLOSED;
        if (gate.isOpen) opened += 1;
        spawnParticles(state, gate.x + 0.5, gate.y + 0.5, 18, PALETTE.switchTeal, 0.9, 3.0, 0.7, 3.5);
      }
      state.camera.shake = Math.max(state.camera.shake, 0.14);
      recomputeDynamicDeadEnds(state);
      if (state.waypointPath.some((n) => !isPassableTile(vault.grid[tileIndex(n.x, n.y, vault.cols)]))) {
        const goal = state.waypointPath[state.waypointPath.length - 1];
        if (!requestMouseMoveToTile(state, goal.x, goal.y)) state.waypointPath = [];
      }
      pushBannerNotice(
        state,
        opened > 0 ? 'PRESSURE PLATE ENGAGED — Sluice Gate unsealed!' : 'SLUICE GATE SHIFTED',
        'teal',
        2.3,
      );
      audio.playSwitchToggle();
    }
  }

  // Brazier Refill Shrines
  for (const shrine of vault.shrines) {
    if (!shrine.used && shrine.x === newX && shrine.y === newY) {
      shrine.used = true;
      player.lantern = Math.min(100, player.lantern + PLAYER_CONFIG.shrineRestore);
      spawnParticles(state, newX + 0.5, newY + 0.5, 26, '#ffb85c', 1.1, 3.9, 0.85, 4.2);
      recomputeDynamicDeadEnds(state);
      pushBannerNotice(state, `BRAZIER REKINDLED (+${PLAYER_CONFIG.shrineRestore}% Lantern Flame)`, 'gold', 2.2);
      audio.playShrineRefill();
    }
  }

  // Sundial Exit Archway check
  if (newX === vault.exit.x && newY === vault.exit.y) {
    if (state.exitUnlocked) {
      triggerVaultVictory(state, audio);
    } else {
      const rem = vault.keys.length - state.keysCollected;
      pushBannerNotice(state, `SUNDIAL SEALED — Find ${rem} more Seal Key${rem > 1 ? 's' : ''} to open`, 'gold', 2.4);
    }
  }
}

function triggerVaultVictory(state, audio) {
  state.screen = SCREEN.VICTORY;
  state.waypointPath = [];
  state.camera.shake = 0.2;
  spawnParticles(state, state.player.x, state.player.y, 44, PALETTE.exitGold, 1.5, 5.2, 1.25, 4.8);
  spawnParticles(state, state.player.x, state.player.y, 28, PALETTE.exitTeal, 1.0, 4.2, 1.15, 4.2);
  audio.playVictory();

  const ratio = state.vault.parSteps / Math.max(1, state.steps);
  const efficiencyPct = Math.min(125, Math.round(ratio * 100));
  let grade = 'B';
  if (efficiencyPct >= 95 && state.player.lantern >= 35) grade = 'S';
  else if (efficiencyPct >= 76 && state.player.lantern >= 20) grade = 'A';
  else if (efficiencyPct < 55) grade = 'C';

  const nextVaultAvailable = state.vault.vaultIndex + 1 < VAULT_SPECS.length;
  const prevCleared = Array.isArray(state.cumulative.clearedVaultIds) ? state.cumulative.clearedVaultIds : [];
  const clearedVaultIds = prevCleared.includes(state.vault.spec.id)
    ? prevCleared
    : [...prevCleared, state.vault.spec.id];
  state.cumulative = {
    totalTimeSec: state.cumulative.totalTimeSec + state.timeSec,
    totalSteps: state.cumulative.totalSteps + state.steps,
    vaultsCleared: Math.min(VAULT_SPECS.length, clearedVaultIds.length),
    clearedVaultIds,
  };

  state.escapeSummary = {
    vaultRoman: state.vault.spec.roman,
    vaultName: state.vault.spec.name,
    timeSec: state.timeSec,
    steps: state.steps,
    parSteps: state.vault.parSteps,
    efficiencyPct,
    wrongTurns: state.wrongTurns,
    toolsUsed: state.toolsUsed,
    breachesMade: state.breachesMade,
    exploredPct: getExploredPercent(state),
    lanternRemaining: Math.round(state.player.lantern),
    grade,
    nextVaultAvailable,
    finalExpeditionComplete: !nextVaultAvailable,
  };
}

function stepWards(state, dt, audio) {
  const { vault, player } = state;
  for (const ward of vault.wards) {
    ward.phase += dt * 4.2;
    if (ward.patrol.length > 1) {
      const target = ward.patrol[ward.waypointIdx];
      const tx = target.x + 0.5;
      const ty = target.y + 0.5;
      const dx = tx - ward.x;
      const dy = ty - ward.y;
      const dist = Math.hypot(dx, dy);
      const step = ward.speed * dt;
      if (dist <= step) {
        ward.x = tx;
        ward.y = ty;
        ward.waypointIdx = (ward.waypointIdx + 1) % ward.patrol.length;
      } else {
        ward.x += (dx / dist) * step;
        ward.y += (dy / dist) * step;
      }
    }

    if (player.invulnTimer <= 0) {
      const pd = Math.hypot(player.x - ward.x, player.y - ward.y);
      if (pd < 0.56) {
        player.lantern = Math.max(0, player.lantern - PLAYER_CONFIG.wardHitDamage);
        player.invulnTimer = PLAYER_CONFIG.wardInvulnDuration;
        state.camera.shake = 0.34;
        state.wrongTurns += 1;
        spawnParticles(state, player.x, player.y, 22, PALETTE.wardCrimson, 1.4, 4.4, 0.75, 4.0);
        pushBannerNotice(state, `CINDER WARD STRIKE (-${PLAYER_CONFIG.wardHitDamage}% Lantern)`, 'coral', 2.2);
        audio.playWardHit();
      }
    }
  }
}

export function stepVaultSimulation(state, input, dt, audio) {
  state.ambientTime += dt;

  // Always animate particles, sonar waves, and camera settle cleanly
  for (let i = state.particles.length - 1; i >= 0; i -= 1) {
    const p = state.particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.94;
    p.vy *= 0.94;
    if (p.life <= 0) state.particles.splice(i, 1);
  }

  for (let i = state.sonarWaves.length - 1; i >= 0; i -= 1) {
    const w = state.sonarWaves[i];
    w.life -= dt;
    const progress = 1 - Math.max(0, w.life / w.maxLife);
    w.radius = 0.25 + progress * w.maxRadius;
    if (w.life <= 0) state.sonarWaves.splice(i, 1);
  }

  if (state.notice) {
    state.notice.timer -= dt;
    if (state.notice.timer <= 0) state.notice = null;
  }

  state.camera.shake = Math.max(0, state.camera.shake - dt * 1.4);

  if (state.screen === SCREEN.TITLE) {
    // Gentle diorama orbit over the starting labyrinth while on the title screen
    const cx = state.vault.cols * 0.5 + Math.cos(state.ambientTime * 0.25) * 1.6;
    const cy = state.vault.rows * 0.5 + Math.sin(state.ambientTime * 0.2) * 1.1;
    state.camera.x += (cx - state.camera.x) * Math.min(1, dt * 2.5);
    state.camera.y += (cy - state.camera.y) * Math.min(1, dt * 2.5);
    return;
  }

  if (state.screen === SCREEN.VICTORY) {
    state.camera.x += (state.vault.exit.x + 0.5 - state.camera.x) * Math.min(1, dt * 4.5);
    state.camera.y += (state.vault.exit.y + 0.5 - state.camera.y) * Math.min(1, dt * 4.5);
    state.camera.zoom += (1.14 - state.camera.zoom) * Math.min(1, dt * 2.6);
    return;
  }

  if (state.screen !== SCREEN.PLAYING) return;

  state.timeSec += dt;
  const { player, vault, fog } = state;
  player.sonarCooldown = Math.max(0, player.sonarCooldown - dt);
  player.invulnTimer = Math.max(0, player.invulnTimer - dt);

  const intent = resolveMovementIntent(state, input);
  advancePlayerMotion(state, intent, dt);

  // Subtle footstep dust while running
  if (player.moving && Math.random() < dt * 7.5) {
    spawnParticles(state, player.x, player.y + 0.14, 1, '#d8c296', 0.15, 0.55, 0.38, 2.2);
  }

  const newTileX = Math.floor(player.x);
  const newTileY = Math.floor(player.y);
  if (newTileX !== player.tileX || newTileY !== player.tileY) {
    handleTileEntry(state, newTileX, newTileY, audio);
    if (state.screen !== SCREEN.PLAYING) return;
  }

  // Lantern oil ticks down slowly so wandering aimlessly has real stakes
  const drainMult = player.inDeadEnd ? 1.45 : 1.0;
  player.lantern = Math.max(0, player.lantern - vault.spec.lanternDrainPerSec * drainMult * dt);

  stepWards(state, dt, audio);
  decaySonarTimers(fog, dt);
  updateVisibilityAndFog(fog, vault, player.x, player.y, computeVisionRadius(player.lantern));
  state.breachCandidate = findBreachTarget(state);

  // Smooth spring camera with gentle directional look-ahead
  const targetCamX = player.x + intent.vx * 0.48;
  const targetCamY = player.y + intent.vy * 0.42;
  state.camera.x += (targetCamX - state.camera.x) * Math.min(1, dt * 7.2);
  state.camera.y += (targetCamY - state.camera.y) * Math.min(1, dt * 7.2);
  state.camera.zoom += (1.0 - state.camera.zoom) * Math.min(1, dt * 5);

  if (player.lantern <= 0) {
    state.screen = SCREEN.EXTINGUISHED;
    state.waypointPath = [];
    audio.playWardHit();
  }
}
