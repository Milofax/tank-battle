// === CONTROLS MODULE ===
// Game controls and keyboard handlers

import { state, setViewMode, dismissOverlay, resetOverlay, resetConfettiTrigger } from './state.js';
import { getTankColors } from './config.js';
import * as api from './api.js';
import { showLobbyModal } from './lobby.js';

export function initControls() {
  // Keyboard handler for view mode switching
  document.addEventListener('keydown', handleKeydown);

  // NEW GAME button - opens lobby
  document.getElementById('new-game-btn').addEventListener('click', handleNewGame);

  // Demo overlay click - exit demo and open lobby
  document.getElementById('demo-overlay').addEventListener('click', handleDemoClick);

  // STOP button
  document.getElementById('stop-btn').addEventListener('click', handleStop);

  // START/RESUME button
  document.getElementById('start-btn').addEventListener('click', handleStart);

  // Winner overlay click to dismiss
  document.getElementById('winner-overlay').addEventListener('click', handleWinnerClick);
}

function handleKeydown(e) {
  const viewModeEl = document.getElementById('view-mode');
  const keyNum = parseInt(e.key);

  if (keyNum >= 1 && keyNum <= 7) {
    if (keyNum === 1) {
      setViewMode(0);
      viewModeEl.textContent = 'ALL';
      viewModeEl.style.color = '#a855f7';
    } else {
      const tankIndex = keyNum - 2; // key 2 = tank 0, key 3 = tank 1, etc.
      const tank = state.gameState?.tanks?.[tankIndex];
      if (tank) {
        setViewMode(tankIndex + 1);
        const colors = getTankColors(tank);
        viewModeEl.textContent = tank.name || `TANK ${tankIndex + 1}`;
        viewModeEl.style.color = colors.body;
      }
    }
  }
}

async function handleNewGame() {
  try {
    // Stop demo mode if active
    if (state.gameState?.demoMode) {
      await api.stopDemoMode();
    }
    showLobbyModal();
  } catch (err) {
    alert('Failed to open lobby: ' + err.message);
  }
}

async function handleDemoClick() {
  try {
    await api.stopDemoMode();
    showLobbyModal();
  } catch (err) {
    alert('Failed to exit demo: ' + err.message);
  }
}

async function handleStop() {
  try {
    await api.stopGame();
  } catch (err) {
    alert('Failed to stop game: ' + err.message);
  }
}

async function handleStart() {
  try {
    const currentStatus = state.gameState?.status || 'waiting';
    if (currentStatus === 'stopped') {
      await api.resumeGame();
    } else {
      await api.startGame();
    }
  } catch (err) {
    alert('Failed to start game: ' + err.message);
  }
}

async function handleWinnerClick() {
  document.getElementById('winner-overlay').classList.remove('show');
  dismissOverlay();
  // Start demo mode after dismissing winner overlay
  try {
    await api.startDemoMode();
  } catch (err) {
    console.error('Failed to start demo:', err);
  }
}

export function updateGameControls(status) {
  const stopBtn = document.getElementById('stop-btn');
  const startBtn = document.getElementById('start-btn');
  const newGameBtn = document.getElementById('new-game-btn');
  const demoMode = state.gameState?.demoMode;

  if (status === 'running') {
    // Game running - only STOP button (or NEW GAME in demo mode)
    stopBtn.style.display = demoMode ? 'none' : 'inline-block';
    startBtn.style.display = 'none';
    newGameBtn.style.display = demoMode ? 'inline-block' : 'none';
  } else if (status === 'stopped') {
    // Game paused - RESUME and NEW GAME
    stopBtn.style.display = 'none';
    startBtn.style.display = 'inline-block';
    startBtn.textContent = 'RESUME';
    newGameBtn.style.display = 'inline-block';
  } else if (status === 'finished') {
    // Game finished - only NEW GAME button
    stopBtn.style.display = 'none';
    startBtn.style.display = 'none';
    newGameBtn.style.display = 'inline-block';
  } else {
    // waiting - only NEW GAME button
    stopBtn.style.display = 'none';
    startBtn.style.display = 'none';
    newGameBtn.style.display = 'inline-block';
  }
}

export function handleGameStateChange() {
  const gameState = state.gameState;
  if (!gameState) return;

  // Track if we've seen a running game
  if (gameState.status === 'running') {
    state.hasSeenRunningGame = true;
  }

  // Reset overlay state when new game starts
  if (gameState.status !== 'finished') {
    resetOverlay();
    resetConfettiTrigger();
  }
}
