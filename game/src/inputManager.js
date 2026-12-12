// Unified Keyboard + Mouse input manager for Sundial Labyrinth.
// Supports instant WASD / Arrow navigation, hotkey tools (1/2/3, Space, E, F, M, R, P),
// click-to-path on the main 2.5D canvas, and direct click-to-path on the Cartographer's Minimap.

import { SCREEN } from './config.js';
import { minimapPointToTile } from './minimapRenderer.js';
import { screenToWorldTile } from './worldRenderer.js';

export function createInputManager(canvas, minimapCanvas, atlasCanvas, handlers) {
  const input = {
    up: false,
    down: false,
    left: false,
    right: false,
  };

  function clearDirections() {
    input.up = false;
    input.down = false;
    input.left = false;
    input.right = false;
  }

  function handleKeyDown(event) {
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT') return;
    handlers.onUserGesture();

    const code = event.code;
    const screen = handlers.getScreen();
    if (tag === 'BUTTON' && (code === 'Enter' || code === 'Space')) return;

    if (
      code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight'
      || code === 'Space'
    ) {
      event.preventDefault();
    }

    if (screen === SCREEN.TITLE) {
      if (code === 'Enter' || code === 'Space') handlers.onStartGame();
      return;
    }

    if (screen === SCREEN.VICTORY) {
      if (code === 'Enter' || code === 'Space') handlers.onNextVault();
      else if (code === 'KeyR') handlers.onRestartVault();
      return;
    }

    if (screen === SCREEN.EXTINGUISHED) {
      if (code === 'Enter' || code === 'Space' || code === 'KeyR') handlers.onRestartVault();
      return;
    }

    if (screen === SCREEN.PAUSED) {
      if (code === 'KeyP' || code === 'Escape') handlers.onTogglePause();
      else if (code === 'KeyR') handlers.onRestartVault();
      return;
    }

    switch (code) {
      case 'KeyW':
      case 'ArrowUp':
        input.up = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        input.down = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        input.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        input.right = true;
        break;
      case 'Digit1':
      case 'Space':
      case 'KeyQ':
        handlers.onSonar();
        break;
      case 'Digit2':
      case 'KeyE':
        handlers.onBreach();
        break;
      case 'Digit3':
      case 'KeyF':
        handlers.onWaystone();
        break;
      case 'KeyM':
      case 'Tab':
        event.preventDefault();
        handlers.onToggleAtlas();
        break;
      case 'KeyR':
        handlers.onRestartVault();
        break;
      case 'KeyP':
      case 'Escape':
        clearDirections();
        handlers.onTogglePause();
        break;
      default:
        break;
    }
  }

  function handleKeyUp(event) {
    switch (event.code) {
      case 'KeyW':
      case 'ArrowUp':
        input.up = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        input.down = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        input.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        input.right = false;
        break;
      default:
        break;
    }
  }

  function handleCanvasMove(event) {
    const state = handlers.getState();
    if (!state || state.screen !== SCREEN.PLAYING) return;
    const hit = screenToWorldTile(canvas, state, event.clientX, event.clientY);
    state.hoverTile = { x: hit.x, y: hit.y };
  }

  function handleCanvasClick(event) {
    handlers.onUserGesture();
    const state = handlers.getState();
    if (!state || state.screen !== SCREEN.PLAYING) return;
    const hit = screenToWorldTile(canvas, state, event.clientX, event.clientY);
    handlers.onCanvasTileClick(hit.x, hit.y);
  }

  function handleMinimapClick(event) {
    handlers.onUserGesture();
    const state = handlers.getState();
    if (!state || state.screen !== SCREEN.PLAYING) return;
    const hit = minimapPointToTile(minimapCanvas, state, event.clientX, event.clientY, 12);
    if (hit) handlers.onMinimapTileClick(hit.x, hit.y);
  }

  function handleAtlasClick(event) {
    handlers.onUserGesture();
    const state = handlers.getState();
    if (!state || state.screen !== SCREEN.PLAYING || !state.atlasOpen) return;
    const hit = minimapPointToTile(atlasCanvas, state, event.clientX, event.clientY, 20);
    if (hit && handlers.onAtlasTileClick) handlers.onAtlasTileClick(hit.x, hit.y);
  }

  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', clearDirections);
  canvas.addEventListener('mousemove', handleCanvasMove);
  canvas.addEventListener('mouseleave', () => {
    const state = handlers.getState();
    if (state) state.hoverTile = null;
  });
  canvas.addEventListener('click', handleCanvasClick);
  minimapCanvas.addEventListener('click', handleMinimapClick);
  if (atlasCanvas) atlasCanvas.addEventListener('click', handleAtlasClick);

  return {
    input,
    clearDirections,
  };
}
