// === API MODULE ===
// All HTTP calls to the server

const API_BASE = 'http://localhost:3001';

// === LOBBY API ===

export async function fetchLobbyState() {
  const response = await fetch(`${API_BASE}/lobby`);
  return response.json();
}

export async function assignBotToSlot(slotIndex, botId) {
  await fetch(`${API_BASE}/lobby/assign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slotIndex, botId }),
  });
}

export async function changeSlotColor(slotIndex, colorId) {
  await fetch(`${API_BASE}/lobby/color`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slotIndex, colorId }),
  });
}

export async function addSlot() {
  await fetch(`${API_BASE}/lobby/slot/add`, { method: 'POST' });
}

export async function removeSlot(slotIndex) {
  await fetch(`${API_BASE}/lobby/slot/remove`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slotIndex }),
  });
}

export async function setLobbyConfig(config) {
  await fetch(`${API_BASE}/lobby/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
}

export async function startBattle() {
  const response = await fetch(`${API_BASE}/lobby/start`, { method: 'POST' });
  return response.json();
}

// === GAME CONTROL API ===

export async function stopGame() {
  await fetch(`${API_BASE}/game/stop`, { method: 'POST' });
}

export async function resumeGame() {
  await fetch(`${API_BASE}/game/resume`, { method: 'POST' });
}

export async function startGame() {
  await fetch(`${API_BASE}/game/start`, { method: 'POST' });
}

export async function startDemoMode() {
  await fetch(`${API_BASE}/game/demo/start`, { method: 'POST' });
}

export async function stopDemoMode() {
  await fetch(`${API_BASE}/game/demo/stop`, { method: 'POST' });
}
