// Sundial Labyrinth entry bootstrapper, fixed-timestep game loop, and UI wiring.

import { FIXED_DT, SCREEN, VAULT_SPECS } from './config.js';
import { createAudioEngine } from './audioEngine.js';
import { createHudController } from './hudRenderer.js';
import { createInputManager } from './inputManager.js';
import { renderCartographerMap } from './minimapRenderer.js';
import { computeDailySeed } from './prng.js';
import {
  createVaultRun,
  requestMouseMoveToTile,
  stepVaultSimulation,
  triggerBreachCharge,
  triggerSonarPulse,
  triggerWaystone,
} from './simulation.js';
import { renderLabyrinthScene } from './worldRenderer.js';

function bootSundialLabyrinth() {
  const worldCanvas = document.getElementById('worldCanvas');
  const minimapCanvas = document.getElementById('minimapCanvas');
  const atlasCanvas = document.getElementById('atlasCanvas');
  const seedInput = document.getElementById('seedInput');
  const vaultSelect = document.getElementById('vaultSelect');

  const audio = createAudioEngine();
  const hud = createHudController();

  let selectedSeed = 1042;
  let selectedVault = 0;

  // Initialize title diorama with a living sunlit maze behind the architectural crest
  let state = createVaultRun(0, selectedSeed);
  state.screen = SCREEN.TITLE;

  function startRun(vaultIdx, seed, cumulative = null) {
    selectedVault = Math.max(0, Math.min(VAULT_SPECS.length - 1, vaultIdx));
    selectedSeed = Number(seed) || 1042;
    if (seedInput) seedInput.value = String(selectedSeed);
    if (vaultSelect) vaultSelect.value = String(selectedVault);
    state = createVaultRun(selectedVault, selectedSeed, cumulative);
    state.screen = SCREEN.PLAYING;
    hud.update(state);
  }

  const controls = createInputManager(worldCanvas, minimapCanvas, atlasCanvas, {
    getState: () => state,
    getScreen: () => state.screen,
    onUserGesture: () => audio.unlock(),
    onStartGame: () => {
      const s = Number(seedInput?.value) || selectedSeed;
      const v = Number(vaultSelect?.value) || 0;
      startRun(v, s, null);
    },
    onNextVault: () => {
      if (state.vault.vaultIndex + 1 < VAULT_SPECS.length) {
        startRun(state.vault.vaultIndex + 1, state.vault.seed, state.cumulative);
      } else {
        startRun(0, state.vault.seed + 17, null);
      }
    },
    onRestartVault: () => {
      startRun(state.vault.vaultIndex, state.vault.seed, state.cumulative);
    },
    onSonar: () => triggerSonarPulse(state, audio),
    onBreach: () => triggerBreachCharge(state, audio),
    onWaystone: () => triggerWaystone(state, audio),
    onToggleAtlas: () => {
      if (state.screen === SCREEN.PLAYING) {
        state.atlasOpen = !state.atlasOpen;
      }
    },
    onTogglePause: () => {
      if (state.atlasOpen) {
        state.atlasOpen = false;
        return;
      }
      if (state.screen === SCREEN.PLAYING) state.screen = SCREEN.PAUSED;
      else if (state.screen === SCREEN.PAUSED) state.screen = SCREEN.PLAYING;
    },
    onCanvasTileClick: (tx, ty) => {
      // Clicking an adjacent breachable wall triggers breach immediately
      if (
        state.breachCandidate
        && state.breachCandidate.x === tx
        && state.breachCandidate.y === ty
        && state.player.breachCharges > 0
      ) {
        triggerBreachCharge(state, audio);
        return;
      }
      requestMouseMoveToTile(state, tx, ty);
    },
    onMinimapTileClick: (tx, ty) => {
      requestMouseMoveToTile(state, tx, ty);
    },
    onAtlasTileClick: (tx, ty) => {
      if (requestMouseMoveToTile(state, tx, ty)) {
        state.atlasOpen = false;
      }
    },
  });

  // Title controls
  document.getElementById('startPlayBtn')?.addEventListener('click', () => {
    audio.unlock();
    const s = Number(seedInput?.value) || selectedSeed;
    const v = Number(vaultSelect?.value) || 0;
    startRun(v, s, null);
  });

  document.getElementById('dailySeedBtn')?.addEventListener('click', () => {
    audio.unlock();
    const daily = computeDailySeed();
    if (seedInput) seedInput.value = String(daily);
    startRun(Number(vaultSelect?.value) || 0, daily, null);
  });

  document.getElementById('randomSeedBtn')?.addEventListener('click', () => {
    const fresh = 1000 + Math.floor(Math.random() * 8999);
    if (seedInput) seedInput.value = String(fresh);
    selectedSeed = fresh;
    state = createVaultRun(Number(vaultSelect?.value) || 0, fresh);
    state.screen = SCREEN.TITLE;
  });

  vaultSelect?.addEventListener('change', () => {
    const v = Number(vaultSelect.value) || 0;
    state = createVaultRun(v, Number(seedInput?.value) || selectedSeed);
    state.screen = SCREEN.TITLE;
  });

  // HUD tool dock & utility buttons
  document.getElementById('toolSonarBtn')?.addEventListener('click', () => {
    audio.unlock();
    triggerSonarPulse(state, audio);
  });
  document.getElementById('toolBreachBtn')?.addEventListener('click', () => {
    audio.unlock();
    triggerBreachCharge(state, audio);
  });
  document.getElementById('toolWaystoneBtn')?.addEventListener('click', () => {
    audio.unlock();
    triggerWaystone(state, audio);
  });
  document.getElementById('utilAtlasBtn')?.addEventListener('click', () => {
    if (state.screen === SCREEN.PLAYING) state.atlasOpen = !state.atlasOpen;
  });
  document.getElementById('atlasCloseBtn')?.addEventListener('click', () => {
    state.atlasOpen = false;
  });
  document.getElementById('utilResetBtn')?.addEventListener('click', () => {
    startRun(state.vault.vaultIndex, state.vault.seed, state.cumulative);
  });
  document.getElementById('utilMuteBtn')?.addEventListener('click', () => {
    const muted = audio.toggleMute();
    hud.syncMuteLabel(muted);
  });
  document.getElementById('utilMenuBtn')?.addEventListener('click', () => {
    state.screen = SCREEN.TITLE;
    state.atlasOpen = false;
  });

  // Pause / Victory / Extinguished actions
  document.getElementById('pauseResumeBtn')?.addEventListener('click', () => {
    state.screen = SCREEN.PLAYING;
  });
  document.getElementById('pauseRestartBtn')?.addEventListener('click', () => {
    startRun(state.vault.vaultIndex, state.vault.seed, state.cumulative);
  });
  document.getElementById('pauseTitleBtn')?.addEventListener('click', () => {
    state.screen = SCREEN.TITLE;
  });

  document.getElementById('victoryNextBtn')?.addEventListener('click', () => {
    if (state.vault.vaultIndex + 1 < VAULT_SPECS.length) {
      startRun(state.vault.vaultIndex + 1, state.vault.seed, state.cumulative);
    } else {
      startRun(0, state.vault.seed + 17, null);
    }
  });
  document.getElementById('victoryReplayBtn')?.addEventListener('click', () => {
    startRun(state.vault.vaultIndex, state.vault.seed, null);
  });

  document.getElementById('extinguishedRetryBtn')?.addEventListener('click', () => {
    startRun(state.vault.vaultIndex, state.vault.seed, state.cumulative);
  });
  document.getElementById('extinguishedTitleBtn')?.addEventListener('click', () => {
    state.screen = SCREEN.TITLE;
  });

  // Expose read-only inspection handle for automated QA verification
  window.__SUNDIAL_GAME__ = {
    getState: () => state,
    startVault: (vaultIdx, seed) => startRun(vaultIdx, seed, null),
  };

  let lastTs = performance.now();
  let accumulator = 0;

  function frame(now) {
    const rawDt = Math.min(0.1, (now - lastTs) / 1000);
    lastTs = now;
    accumulator += rawDt;

    while (accumulator >= FIXED_DT) {
      stepVaultSimulation(state, controls.input, FIXED_DT, audio);
      accumulator -= FIXED_DT;
    }

    renderLabyrinthScene(worldCanvas, state);
    if (state.screen !== SCREEN.TITLE) {
      renderCartographerMap(minimapCanvas, state);
    }
    hud.update(state);

    requestAnimationFrame(frame);
  }

  hud.syncMuteLabel(audio.isMuted());
  requestAnimationFrame(frame);
}

bootSundialLabyrinth();
