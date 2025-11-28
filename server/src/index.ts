/**
 * Tank Battle Server
 *
 * REST API for tank control + WebSocket for spectators
 */

import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { Server as SocketIO } from 'socket.io';
import { v4 as uuid } from 'uuid';
import { GameEngine, SpectatorState } from './game/GameEngine';

const app = express();
const httpServer = createServer(app);
const io = new SocketIO(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

app.use(cors());
app.use(express.json());

// --- Game State ---
let game = new GameEngine();
const tankApiKeys: Map<string, string> = new Map(); // apiKey -> tankId

// --- Helper ---
function getTankIdFromApiKey(apiKey: string): string | null {
  return tankApiKeys.get(apiKey) || null;
}

// --- REST API ---

/**
 * GET /status
 * Server status and game info
 */
app.get('/status', (req, res) => {
  res.json({
    status: 'ok',
    game: {
      status: game.getState().status,
      tanks: game.getTankIds(),
      tick: game.getState().tick,
    },
  });
});

/**
 * POST /game/new
 * Create a new game
 */
app.post('/game/new', (req, res) => {
  // Stop demo mode if active
  if (game.isDemoMode()) {
    game.stopDemo();
  }
  game.reset();
  tankApiKeys.clear();

  // Generate API keys for tanks
  const tank1Key = uuid();
  const tank2Key = uuid();
  tankApiKeys.set(tank1Key, 'tank1');
  tankApiKeys.set(tank2Key, 'tank2');

  game.setup('tank1', 'tank2');

  res.json({
    success: true,
    message: 'Game created. Share API keys with players.',
    tank1: {
      id: 'tank1',
      apiKey: tank1Key,
    },
    tank2: {
      id: 'tank2',
      apiKey: tank2Key,
    },
  });
});

/**
 * POST /game/start
 * Start the game
 */
app.post('/game/start', (req, res) => {
  const state = game.getState();
  if (state.status !== 'waiting') {
    return res.status(400).json({ error: 'Game already started or finished' });
  }

  game.onUpdate((state: SpectatorState) => {
    io.emit('gameState', state);
  });

  game.start();
  res.json({ success: true, message: 'Game started!' });
});

/**
 * POST /game/stop
 * Pause the game (can be resumed)
 */
app.post('/game/stop', (req, res) => {
  game.pause();
  io.emit('gameState', game.getSpectatorState());
  res.json({ success: true, message: 'Game paused' });
});

/**
 * POST /game/resume
 * Resume a paused game
 */
app.post('/game/resume', (req, res) => {
  game.resume();
  io.emit('gameState', game.getSpectatorState());
  res.json({ success: true, message: 'Game resumed' });
});

/**
 * POST /game/setTime
 * Set the remaining time (only when paused or waiting)
 */
app.post('/game/setTime', (req, res) => {
  const { time } = req.body;
  if (typeof time !== 'number' || time < 0) {
    return res.status(400).json({ error: 'Invalid time value' });
  }
  game.setTime(time);
  io.emit('gameState', game.getSpectatorState());
  res.json({ success: true, message: 'Time set to ' + time + ' seconds' });
});

/**
 * POST /game/setConfig
 * Set time and score limit (only when paused or waiting)
 */
app.post('/game/setConfig', (req, res) => {
  const { time, scoreLimit } = req.body;
  if (typeof time === 'number' && time >= 0) {
    game.setTime(time);
  }
  if (typeof scoreLimit === 'number' && scoreLimit > 0) {
    game.setScoreLimit(scoreLimit);
  }
  io.emit('gameState', game.getSpectatorState());
  res.json({ success: true, message: 'Config updated' });
});

/**
 * GET /game/state
 * Get current game state (for spectators or debugging)
 */
app.get('/game/state', (req, res) => {
  res.json(game.getSpectatorState());
});

// --- Demo Mode ---

/**
 * Helper to start a demo game
 */
function startDemoGame() {
  game.reset();
  game.startDemo();
  game.setup('tank1', 'tank2');

  // Set demo restart callback
  game.setDemoRestartCallback(() => {
    if (game.isDemoMode()) {
      console.log('Demo: Auto-restarting game...');
      startDemoGame();
    }
  });

  game.onUpdate((state) => {
    io.emit('gameState', state);
  });

  game.start();
  io.emit('gameState', game.getSpectatorState());
  console.log('Demo mode started');
}

/**
 * POST /game/demo/start
 * Start demo mode with AI-controlled tanks
 */
app.post('/game/demo/start', (req, res) => {
  startDemoGame();
  res.json({ success: true, message: 'Demo mode started' });
});

/**
 * POST /game/demo/stop
 * Stop demo mode
 */
app.post('/game/demo/stop', (req, res) => {
  game.stopDemo();
  io.emit('gameState', game.getSpectatorState());
  res.json({ success: true, message: 'Demo mode stopped' });
});

// --- Tank API (requires API key) ---

/**
 * Middleware to validate API key
 */
function requireTankAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const apiKey = req.headers['x-api-key'] as string || req.query.apiKey as string;
  if (!apiKey) {
    return res.status(401).json({ error: 'Missing API key. Use X-API-Key header or ?apiKey=' });
  }

  const tankId = getTankIdFromApiKey(apiKey);
  if (!tankId) {
    return res.status(403).json({ error: 'Invalid API key' });
  }

  (req as any).tankId = tankId;
  next();
}

/**
 * POST /tank/move
 * Move tank forward or backward
 * Body: { direction: "forward" | "backward" }
 */
app.post('/tank/move', requireTankAuth, (req, res) => {
  const tankId = (req as any).tankId;
  const { direction } = req.body;

  if (!['forward', 'backward'].includes(direction)) {
    return res.status(400).json({ error: 'Invalid direction. Use "forward" or "backward"' });
  }

  const success = game.tankMove(tankId, direction);
  res.json({ success, tankId, action: 'move', direction });
});

/**
 * POST /tank/rotate
 * Rotate tank chassis
 * Body: { direction: "left" | "right" }
 */
app.post('/tank/rotate', requireTankAuth, (req, res) => {
  const tankId = (req as any).tankId;
  const { direction } = req.body;

  if (!['left', 'right'].includes(direction)) {
    return res.status(400).json({ error: 'Invalid direction. Use "left" or "right"' });
  }

  const success = game.tankRotateChassis(tankId, direction);
  res.json({ success, tankId, action: 'rotate', direction });
});

/**
 * POST /tank/turret
 * Rotate tank turret to absolute angle
 * Body: { angle: number (0-360, 0 = North) }
 */
app.post('/tank/turret', requireTankAuth, (req, res) => {
  const tankId = (req as any).tankId;
  const { angle } = req.body;

  if (typeof angle !== 'number') {
    return res.status(400).json({ error: 'Invalid angle. Provide a number 0-360' });
  }

  const success = game.tankRotateTurret(tankId, angle);
  res.json({ success, tankId, action: 'turret', angle });
});

/**
 * POST /tank/fire
 * Fire the tank's cannon
 */
app.post('/tank/fire', requireTankAuth, (req, res) => {
  const tankId = (req as any).tankId;
  const success = game.tankFire(tankId);

  if (!success) {
    return res.json({ success: false, tankId, action: 'fire', reason: 'Cooldown active or tank dead' });
  }

  res.json({ success, tankId, action: 'fire' });
});

/**
 * GET /tank/scan
 * Get what the tank can currently see
 */
app.get('/tank/scan', requireTankAuth, (req, res) => {
  const tankId = (req as any).tankId;
  const result = game.tankScan(tankId);

  if (!result) {
    return res.status(400).json({ error: 'Tank not found or dead' });
  }

  res.json({
    tankId,
    position: result.position,
    visible: result.visible,
  });
});

/**
 * GET /tank/status
 * Get tank's own status
 */
app.get('/tank/status', requireTankAuth, (req, res) => {
  const tankId = (req as any).tankId;
  const state = game.getState();
  const tankState = state.tanks.find((t) => t.id === tankId);

  if (!tankState) {
    return res.status(404).json({ error: 'Tank not found' });
  }

  res.json({
    tankId,
    ...tankState,
    score: state.score[tankId] || 0,
  });
});

// --- WebSocket for Spectators ---

io.on('connection', (socket) => {
  console.log(`Spectator connected: ${socket.id}`);

  // Send current state immediately
  socket.emit('gameState', game.getSpectatorState());

  socket.on('disconnect', () => {
    console.log(`Spectator disconnected: ${socket.id}`);
  });
});

// --- Start Server ---

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════════╗
║         TANK BATTLE SERVER v0.1.0          ║
╠════════════════════════════════════════════╣
║  REST API:    http://localhost:${PORT}         ║
║  WebSocket:   ws://localhost:${PORT}           ║
╠════════════════════════════════════════════╣
║  1. POST /game/new    - Create game        ║
║  2. POST /game/start  - Start battle       ║
║  3. Open spectator UI in browser           ║
╚════════════════════════════════════════════╝
  `);
});
