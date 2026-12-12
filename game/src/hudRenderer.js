// DOM HUD synchronizer and modal overlay controller for Sundial Labyrinth.
// Keeps live run telemetry, Cartographer tool dock, Title card, Atlas map, and Victory Ledger crisp.

import { SCREEN, VAULT_SPECS } from './config.js';
import { renderCartographerMap, renderVictoryRouteReplay } from './minimapRenderer.js';
import { getExploredPercent } from './simulation.js';

export function formatRunTime(sec) {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
}

export function createHudController() {
  const el = {
    hudShell: document.getElementById('hudShell'),
    vaultTitle: document.getElementById('hudVaultTitle'),
    vaultSeed: document.getElementById('hudSeedLabel'),
    timeVal: document.getElementById('statTime'),
    stepsVal: document.getElementById('statSteps'),
    keysVal: document.getElementById('statKeys'),
    exploredVal: document.getElementById('statExplored'),
    lanternFill: document.getElementById('lanternBarFill'),
    lanternText: document.getElementById('lanternBarText'),
    mapFooter: document.getElementById('minimapFooterText'),
    noticeBanner: document.getElementById('noticeBanner'),
    deadEndPill: document.getElementById('deadEndIndicator'),
    btnSonar: document.getElementById('toolSonarBtn'),
    sonarMeta: document.getElementById('toolSonarMeta'),
    btnBreach: document.getElementById('toolBreachBtn'),
    breachMeta: document.getElementById('toolBreachMeta'),
    btnWaystone: document.getElementById('toolWaystoneBtn'),
    waystoneMeta: document.getElementById('toolWaystoneMeta'),
    btnMute: document.getElementById('utilMuteBtn'),
    titleOverlay: document.getElementById('titleOverlay'),
    pauseOverlay: document.getElementById('pauseOverlay'),
    atlasOverlay: document.getElementById('atlasOverlay'),
    atlasCanvas: document.getElementById('atlasCanvas'),
    victoryOverlay: document.getElementById('victoryOverlay'),
    extinguishedOverlay: document.getElementById('extinguishedOverlay'),
    victoryHeading: document.getElementById('victoryHeading'),
    victorySub: document.getElementById('victorySub'),
    victoryGrade: document.getElementById('victoryGradeSeal'),
    victoryStats: document.getElementById('victoryStatsGrid'),
    victoryReplayCanvas: document.getElementById('victoryReplayCanvas'),
    btnNextVault: document.getElementById('victoryNextBtn'),
    extinguishedStats: document.getElementById('extinguishedStats'),
  };

  let lastScreen = null;
  let victoryRendered = false;

  function syncVictoryCard(state) {
    const s = state.escapeSummary;
    if (!s) return;
    el.victoryHeading.textContent = s.finalExpeditionComplete
      ? 'GRAND LABYRINTH CONQUERED'
      : `VAULT ${s.vaultRoman} ESCAPED`;
    el.victorySub.textContent = `${s.vaultName} · Seed #${state.vault.seed} · Optimal Par ${s.parSteps} Steps`;
    el.victoryGrade.textContent = s.grade;
    el.victoryGrade.dataset.grade = s.grade;

    const metrics = [
      ['Run Time', formatRunTime(s.timeSec)],
      ['Steps / Par', `${s.steps} / ${s.parSteps}`],
      ['Route Efficiency', `${s.efficiencyPct}%`],
      ['Map Explored', `${s.exploredPct}%`],
      ['Wrong Turns', String(s.wrongTurns)],
      ['Tools / Breaches', `${s.toolsUsed} (${s.breachesMade} breached)`],
      ['Lantern Left', `${s.lanternRemaining}%`],
      ['Vaults Cleared', `${state.cumulative.vaultsCleared} / 4`],
    ];
    el.victoryStats.innerHTML = metrics
      .map(([k, v]) => `<div class="ledger-stat"><span>${k}</span><strong>${v}</strong></div>`)
      .join('');

    const nextSpec = VAULT_SPECS[state.vault.vaultIndex + 1];
    el.btnNextVault.textContent = nextSpec
      ? `Descend to Vault ${nextSpec.roman}`
      : 'Begin Fresh Expedition';

    requestAnimationFrame(() => {
      renderVictoryRouteReplay(el.victoryReplayCanvas, state);
    });
  }

  return {
    syncMuteLabel(isMuted) {
      el.btnMute.textContent = isMuted ? 'Sound Off' : 'Sound On';
      el.btnMute.classList.toggle('is-muted', isMuted);
    },

    update(state) {
      const { vault, player, screen } = state;
      const exploredPct = getExploredPercent(state);

      if (screen !== lastScreen) {
        lastScreen = screen;
        el.hudShell.classList.toggle('is-hidden', screen === SCREEN.TITLE);
        el.titleOverlay.classList.toggle('is-visible', screen === SCREEN.TITLE);
        el.pauseOverlay.classList.toggle('is-visible', screen === SCREEN.PAUSED);
        el.victoryOverlay.classList.toggle('is-visible', screen === SCREEN.VICTORY);
        el.extinguishedOverlay.classList.toggle('is-visible', screen === SCREEN.EXTINGUISHED);

        if (screen === SCREEN.VICTORY) {
          victoryRendered = true;
          syncVictoryCard(state);
        } else {
          victoryRendered = false;
        }

        if (screen === SCREEN.EXTINGUISHED) {
          el.extinguishedStats.textContent = `Vault ${vault.spec.roman} (${vault.spec.name}) · ${formatRunTime(state.timeSec)} · ${state.steps} Steps · ${exploredPct}% Explored`;
        }
      }

      if (screen === SCREEN.VICTORY && !victoryRendered) {
        victoryRendered = true;
        syncVictoryCard(state);
      }

      el.atlasOverlay.classList.toggle('is-visible', state.atlasOpen && screen === SCREEN.PLAYING);
      if (state.atlasOpen && screen === SCREEN.PLAYING) {
        renderCartographerMap(el.atlasCanvas, state, { padding: 20 });
      }

      if (screen === SCREEN.TITLE) return;

      el.vaultTitle.textContent = `VAULT ${vault.spec.roman} · ${vault.spec.name.toUpperCase()}`;
      el.vaultSeed.textContent = `SEED #${vault.seed} · ${vault.cols}x${vault.rows}`;
      el.timeVal.textContent = formatRunTime(state.timeSec);
      el.stepsVal.textContent = `${state.steps} / ${vault.parSteps}`;
      el.keysVal.textContent = state.exitUnlocked
        ? 'EXIT OPEN'
        : `${state.keysCollected} / ${vault.keys.length}`;
      el.keysVal.classList.toggle('is-unlocked', state.exitUnlocked);
      el.exploredVal.textContent = `${exploredPct}%`;
      el.mapFooter.textContent = `CHARTED ${exploredPct}% · CLICK TO PATH`;

      const pct = Math.max(0, Math.min(100, Math.round(player.lantern)));
      el.lanternFill.style.width = `${pct}%`;
      el.lanternFill.classList.toggle('is-low', pct <= 28);
      el.lanternText.textContent = `${pct}%`;

      el.deadEndPill.classList.toggle('is-visible', player.inDeadEnd && screen === SCREEN.PLAYING);

      const sonarReady = player.sonarCooldown <= 0;
      el.btnSonar.classList.toggle('is-ready', sonarReady);
      el.sonarMeta.textContent = sonarReady ? 'READY' : `${player.sonarCooldown.toFixed(1)}s`;

      const canBreach = player.breachCharges > 0 && Boolean(state.breachCandidate);
      el.btnBreach.classList.toggle('is-ready', canBreach);
      el.btnBreach.classList.toggle('is-empty', player.breachCharges <= 0);
      el.breachMeta.textContent = canBreach
        ? `BREACH (${player.breachCharges})`
        : `${player.breachCharges} LEFT`;

      const hasAnchor = Boolean(state.waystone);
      el.btnWaystone.classList.toggle('is-active', hasAnchor);
      el.waystoneMeta.textContent = hasAnchor ? 'RECALL' : 'ANCHOR';

      if (state.notice && screen === SCREEN.PLAYING) {
        el.noticeBanner.textContent = state.notice.text;
        el.noticeBanner.dataset.tone = state.notice.tone;
        el.noticeBanner.classList.add('is-visible');
      } else {
        el.noticeBanner.classList.remove('is-visible');
      }
    },
  };
}
