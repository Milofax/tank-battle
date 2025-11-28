/**
 * GameEngine - Main game orchestrator
 *
 * Responsibilities:
 * - Tick loop (10 ticks/second)
 * - Tank management
 * - Projectile processing
 * - Power-up collection
 * - Score tracking
 * - State broadcasting
 */

import { Tank, TankState, FireEvent, MoveDirection, RotateDirection } from './Tank';
import { Grid, GridState, PowerUp, VisibleEntity } from './Grid';
import { ProjectileState, createProjectile } from './Projectile';

export interface GameConfig {
  tickRate: number; // Ticks per second
  projectileDamage: number;
  projectileRange: number;
  respawnTime: number; // Seconds before respawn (0 = no respawn)
  winScore: number; // Score to win (0 = no win condition)
  matchDuration: number; // Seconds (0 = infinite)
}

export const DEFAULT_GAME_CONFIG: GameConfig = {
  tickRate: 10,
  projectileDamage: 25,
  projectileRange: 15,
  respawnTime: 5,
  winScore: 5,
  matchDuration: 180, // 3 minutes
};

export interface Score {
  [tankId: string]: number;
}

export interface GameState {
  tick: number;
  timeRemaining: number;
  scoreLimit: number;
  status: 'waiting' | 'running' | 'stopped' | 'finished';
  demoMode: boolean;
  winner: string | null;
  tanks: TankState[];
  grid: GridState;
  projectiles: ProjectileState[];
  score: Score;
  events: GameEvent[];
}

export interface GameEvent {
  type: 'hit' | 'kill' | 'powerup' | 'spawn' | 'gameover';
  tick: number;
  data: any;
}

export interface SpectatorState extends GameState {
  visibility: {
    [tankId: string]: {
      visibleCells: string[];
    };
  };
}

type StateUpdateCallback = (state: SpectatorState) => void;

export class GameEngine {
  private config: GameConfig;
  private grid: Grid;
  private tanks: Map<string, Tank> = new Map();
  private projectiles: ProjectileState[] = [];
  private score: Score = {};
  private events: GameEvent[] = [];
  private tick: number = 0;
  private timeRemaining: number;
  private status: 'waiting' | 'running' | 'stopped' | 'finished' = 'waiting';
  private winner: string | null = null;
  private tickInterval: NodeJS.Timeout | null = null;
  private onStateUpdate: StateUpdateCallback | null = null;
  private respawnTimers: Map<string, number> = new Map();
  private demoMode: boolean = false;
  private onDemoRestart: (() => void) | null = null;

  constructor(config: Partial<GameConfig> = {}) {
    this.config = { ...DEFAULT_GAME_CONFIG, ...config };
    this.grid = new Grid();
    this.timeRemaining = this.config.matchDuration;
  }

  // --- Setup ---

  /**
   * Initialize a new game with two tanks
   */
  setup(tank1Id: string = 'tank1', tank2Id: string = 'tank2'): void {
    // Get spawn positions
    const [spawn1, spawn2] = this.grid.getSpawnPositions();

    // Generate obstacles avoiding spawn zones
    this.grid.generateObstacles([spawn1, spawn2]);

    // Create tanks
    const tank1 = new Tank(tank1Id, spawn1.x, spawn1.y);
    tank1.chassisRotation = 135; // Face center
    const tank2 = new Tank(tank2Id, spawn2.x, spawn2.y);
    tank2.chassisRotation = 315; // Face center

    this.tanks.set(tank1Id, tank1);
    this.tanks.set(tank2Id, tank2);

    // Initialize scores
    this.score[tank1Id] = 0;
    this.score[tank2Id] = 0;

    this.events.push({
      type: 'spawn',
      tick: this.tick,
      data: { tanks: [tank1Id, tank2Id] },
    });
  }

  /**
   * Set callback for state updates
   */
  onUpdate(callback: StateUpdateCallback): void {
    this.onStateUpdate = callback;
  }

  // --- Game Control ---

  start(): void {
    if (this.status !== 'waiting') return;
    this.status = 'running';
    this.tickInterval = setInterval(() => this.processTick(), 1000 / this.config.tickRate);
  }

  stop(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  pause(): void {
    if (this.status !== 'running') return;
    this.stop();
    this.status = 'stopped';
  }

  resume(): void {
    if (this.status !== 'stopped') return;
    this.status = 'running';
    this.tickInterval = setInterval(() => this.processTick(), 1000 / this.config.tickRate);
  }

  setTime(seconds: number): void {
    if (this.status === 'waiting' || this.status === 'stopped') {
      this.timeRemaining = Math.max(0, Math.min(seconds, 3600)); // Max 1 hour
    }
  }

  setScoreLimit(limit: number): void {
    if (this.status === 'waiting' || this.status === 'stopped') {
      this.config.winScore = Math.max(1, Math.min(limit, 99)); // 1-99
    }
  }

  getScoreLimit(): number {
    return this.config.winScore;
  }

  reset(): void {
    this.stop();
    this.tanks.clear();
    this.projectiles = [];
    this.score = {};
    this.events = [];
    this.tick = 0;
    this.timeRemaining = this.config.matchDuration;
    this.status = 'waiting';
    this.winner = null;
    this.respawnTimers.clear();
    this.grid = new Grid();
  }

  // --- Tank Commands (API Interface) ---

  tankMove(tankId: string, direction: MoveDirection): boolean {
    const tank = this.tanks.get(tankId);
    if (!tank || !tank.alive) return false;
    tank.queueMove(direction);
    return true;
  }

  tankRotateChassis(tankId: string, direction: RotateDirection): boolean {
    const tank = this.tanks.get(tankId);
    if (!tank || !tank.alive) return false;
    tank.queueChassisRotate(direction);
    return true;
  }

  tankRotateTurret(tankId: string, targetAngle: number): boolean {
    const tank = this.tanks.get(tankId);
    if (!tank || !tank.alive) return false;
    tank.queueTurretRotate(targetAngle);
    return true;
  }

  tankFire(tankId: string): boolean {
    const tank = this.tanks.get(tankId);
    if (!tank || !tank.alive) return false;
    return tank.queueFire();
  }

  /**
   * Get what a tank can currently see
   */
  tankScan(tankId: string): { visible: VisibleEntity[]; position: { x: number; y: number } } | null {
    const tank = this.tanks.get(tankId);
    if (!tank || !tank.alive) return null;

    const otherTanks = Array.from(this.tanks.values())
      .filter((t) => t.id !== tankId)
      .map((t) => ({ id: t.id, x: t.x, y: t.y, alive: t.alive }));

    const { visibleEntities } = this.grid.calculateVisibility(
      tank.x,
      tank.y,
      tank.getAbsoluteTurretAngle(),
      tank.getViewRange(),
      tank.getViewAngle(),
      otherTanks
    );

    return {
      visible: visibleEntities,
      position: { x: tank.x, y: tank.y },
    };
  }

  // --- Tick Processing ---

  private processTick(): void {
    if (this.status !== 'running') return;

    const deltaTime = 1 / this.config.tickRate;
    this.tick++;
    this.events = []; // Clear events from last tick

    // Update time (but not in demo mode - demo runs forever)
    if (this.config.matchDuration > 0 && !this.demoMode) {
      this.timeRemaining -= deltaTime;
      if (this.timeRemaining <= 0) {
        this.endGame();
        return;
      }
    }

    // Process respawn timers
    this.processRespawns(deltaTime);

    // Run demo bot AI if in demo mode
    this.processDemoBots();

    // Tick all tanks
    const fireEvents: FireEvent[] = [];
    for (const tank of this.tanks.values()) {
      const fireEvent = tank.tick(deltaTime);
      if (fireEvent) {
        fireEvents.push(fireEvent);
      }

      // Validate and apply movement
      const pending = tank.getPendingPosition();
      if (pending) {
        const result = this.grid.validateMove(tank.x, tank.y, pending.newX, pending.newY);
        if (result.valid) {
          tank.applyMove(result.x, result.y);
        }
        tank.clearPendingPosition();
      }

      // Check power-up collection
      if (tank.alive) {
        const powerUp = this.grid.getPowerUpAt(tank.x, tank.y);
        if (powerUp) {
          this.collectPowerUp(tank, powerUp);
        }
      }
    }

    // Process fire events
    for (const fireEvent of fireEvents) {
      this.processFireEvent(fireEvent);
    }

    // Tick projectiles (visual decay)
    this.projectiles = this.projectiles
      .map((p) => ({ ...p, ticksRemaining: p.ticksRemaining - 1 }))
      .filter((p) => p.ticksRemaining > 0);

    // Tick power-up spawning
    const newPowerUp = this.grid.tickPowerUps(deltaTime);
    if (newPowerUp) {
      this.events.push({
        type: 'powerup',
        tick: this.tick,
        data: { action: 'spawn', powerUp: newPowerUp },
      });
    }

    // Check win condition
    if (this.config.winScore > 0) {
      for (const [tankId, score] of Object.entries(this.score)) {
        if (score >= this.config.winScore) {
          this.winner = tankId;
          this.endGame();
          return;
        }
      }
    }

    // Broadcast state
    this.broadcastState();
  }

  private processFireEvent(event: FireEvent): void {
    const shootingTank = this.tanks.get(event.tankId);
    if (!shootingTank) return;

    const otherTanks = Array.from(this.tanks.values())
      .filter((t) => t.id !== event.tankId)
      .map((t) => ({ id: t.id, x: t.x, y: t.y, alive: t.alive }));

    const result = this.grid.traceProjectile(
      event.x,
      event.y,
      event.angle,
      this.config.projectileRange,
      otherTanks
    );

    // Create visual projectile
    const projectile = createProjectile(event.tankId, result.path, result.hitPosition, result.hitType);
    this.projectiles.push(projectile);

    // Process hit (skip damage in demo mode - tanks are invulnerable)
    if (result.hit && result.hitType === 'tank' && result.hitTankId && !this.demoMode) {
      const hitTank = this.tanks.get(result.hitTankId);
      if (hitTank && hitTank.alive) {
        const damageResult = hitTank.takeDamage(this.config.projectileDamage);

        if (damageResult.shieldBlocked) {
          // Shield blocked the hit!
          this.events.push({
            type: 'hit',
            tick: this.tick,
            data: {
              shooter: event.tankId,
              target: result.hitTankId,
              damage: 0,
              blocked: true,
              position: result.hitPosition,
            },
          });
        } else if (damageResult.damaged) {
          this.events.push({
            type: 'hit',
            tick: this.tick,
            data: {
              shooter: event.tankId,
              target: result.hitTankId,
              damage: this.config.projectileDamage,
              blocked: false,
              position: result.hitPosition,
            },
          });

          // Check for kill
          if (!hitTank.alive) {
            this.score[event.tankId]++;
            this.events.push({
              type: 'kill',
              tick: this.tick,
              data: { killer: event.tankId, victim: result.hitTankId },
            });

            // Start respawn timer
            if (this.config.respawnTime > 0) {
              this.respawnTimers.set(result.hitTankId, this.config.respawnTime);
            }
          }
        }
      }
    }
  }

  private processRespawns(deltaTime: number): void {
    for (const [tankId, timeLeft] of this.respawnTimers.entries()) {
      const newTime = timeLeft - deltaTime;
      if (newTime <= 0) {
        this.respawnTank(tankId);
        this.respawnTimers.delete(tankId);
      } else {
        this.respawnTimers.set(tankId, newTime);
      }
    }
  }

  private respawnTank(tankId: string): void {
    const tank = this.tanks.get(tankId);
    if (!tank) return;

    const [spawn1, spawn2] = this.grid.getSpawnPositions();
    const spawnPos = tankId === 'tank1' ? spawn1 : spawn2;

    tank.x = spawnPos.x;
    tank.y = spawnPos.y;
    tank.hp = 100;
    tank.alive = true;
    tank.chassisRotation = tankId === 'tank1' ? 135 : 315;
    tank.turretRotation = 0;

    this.events.push({
      type: 'spawn',
      tick: this.tick,
      data: { tank: tankId },
    });
  }

  private collectPowerUp(tank: Tank, powerUp: PowerUp): void {
    const collected = this.grid.collectPowerUp(powerUp.id);
    if (!collected) return;

    switch (powerUp.type) {
      case 'health':
        tank.heal(powerUp.amount);
        break;
      case 'shield':
        tank.applyShield(powerUp.amount);
        break;
      case 'speed':
        tank.applySpeedBoost(powerUp.amount);
        break;
      case 'rapidfire':
        tank.applyRapidFire(powerUp.amount);
        break;
      case 'emp':
        // EMP applies to the OTHER tank!
        for (const otherTank of this.tanks.values()) {
          if (otherTank.id !== tank.id && otherTank.alive) {
            otherTank.applyEmp(powerUp.amount);
            this.events.push({
              type: 'powerup',
              tick: this.tick,
              data: { action: 'emp_hit', tankId: tank.id, targetId: otherTank.id, duration: powerUp.amount },
            });
          }
        }
        break;
    }

    this.events.push({
      type: 'powerup',
      tick: this.tick,
      data: { action: 'collect', tankId: tank.id, powerUp },
    });
  }

  private endGame(): void {
    this.status = 'finished';
    this.stop();

    // Determine winner if not already set
    if (!this.winner) {
      let highScore = -1;
      for (const [tankId, score] of Object.entries(this.score)) {
        if (score > highScore) {
          highScore = score;
          this.winner = tankId;
        } else if (score === highScore) {
          this.winner = null; // Tie
        }
      }
    }

    this.events.push({
      type: 'gameover',
      tick: this.tick,
      data: { winner: this.winner, score: this.score },
    });

    this.broadcastState();

    // Auto-restart in demo mode after a delay
    if (this.demoMode && this.onDemoRestart) {
      setTimeout(() => {
        if (this.demoMode) {
          this.onDemoRestart?.();
        }
      }, 5000); // 5 second delay before restart
    }
  }

  // --- State Export ---

  private broadcastState(): void {
    if (this.onStateUpdate) {
      this.onStateUpdate(this.getSpectatorState());
    }
  }

  getState(): GameState {
    return {
      tick: this.tick,
      timeRemaining: Math.max(0, this.timeRemaining),
      scoreLimit: this.config.winScore,
      status: this.status,
      demoMode: this.demoMode,
      winner: this.winner,
      tanks: Array.from(this.tanks.values()).map((t) => t.getState()),
      grid: this.grid.getState(),
      projectiles: [...this.projectiles],
      score: { ...this.score },
      events: [...this.events],
    };
  }

  getSpectatorState(): SpectatorState {
    const baseState = this.getState();

    // Calculate visibility for each tank
    const visibility: { [tankId: string]: { visibleCells: string[] } } = {};

    for (const tank of this.tanks.values()) {
      if (!tank.alive) {
        visibility[tank.id] = { visibleCells: [] };
        continue;
      }

      const otherTanks = Array.from(this.tanks.values())
        .filter((t) => t.id !== tank.id)
        .map((t) => ({ id: t.id, x: t.x, y: t.y, alive: t.alive }));

      const { visibleCells } = this.grid.calculateVisibility(
        tank.x,
        tank.y,
        tank.getAbsoluteTurretAngle(),
        tank.getViewRange(),
        tank.getViewAngle(),
        otherTanks
      );

      visibility[tank.id] = { visibleCells: Array.from(visibleCells) };
    }

    return {
      ...baseState,
      visibility,
    };
  }

  getTankIds(): string[] {
    return Array.from(this.tanks.keys());
  }

  // --- Demo Mode ---

  /**
   * Start demo mode with AI-controlled tanks
   */
  startDemo(): void {
    this.demoMode = true;
  }

  /**
   * Stop demo mode
   */
  stopDemo(): void {
    this.demoMode = false;
    this.stop();
  }

  /**
   * Check if demo mode is active
   */
  isDemoMode(): boolean {
    return this.demoMode;
  }

  /**
   * Set callback for demo restart (called when game ends in demo mode)
   */
  setDemoRestartCallback(callback: () => void): void {
    this.onDemoRestart = callback;
  }

  /**
   * Run demo bot AI for a tank
   * Simple behavior: move toward enemy, rotate turret to aim, fire when in sight
   */
  private runDemoBotTick(tankId: string): void {
    const tank = this.tanks.get(tankId);
    if (!tank || !tank.alive) return;

    // Find enemy tank
    const enemyId = tankId === 'tank1' ? 'tank2' : 'tank1';
    const enemy = this.tanks.get(enemyId);
    if (!enemy) return;

    // Calculate angle to enemy
    const dx = enemy.x - tank.x;
    const dy = enemy.y - tank.y;
    const angleToEnemy = (Math.atan2(dy, dx) * 180 / Math.PI + 90 + 360) % 360;
    const distance = Math.sqrt(dx * dx + dy * dy);

    // Scan to see if enemy is visible
    const scanResult = this.tankScan(tankId);
    const canSeeEnemy = scanResult?.visible.some(v => v.type === 'tank' && v.data?.id === enemyId) || false;

    // Random decision making (every few ticks to avoid jitter)
    const shouldAct = this.tick % 3 === 0;

    if (shouldAct) {
      // Rotate turret toward enemy
      tank.queueTurretRotate(angleToEnemy);

      // If enemy visible and close enough, fire!
      if (canSeeEnemy && distance < 12) {
        tank.queueFire();
      }

      // Movement: approach enemy but with some randomness
      const random = Math.random();
      if (distance > 8) {
        // Move toward enemy
        const chassisAngle = tank.chassisRotation;
        const angleDiff = ((angleToEnemy - chassisAngle + 540) % 360) - 180;

        if (Math.abs(angleDiff) > 30) {
          // Need to rotate chassis first
          tank.queueChassisRotate(angleDiff > 0 ? 'right' : 'left');
        } else {
          // Facing roughly right direction, move forward
          tank.queueMove('forward');
        }
      } else if (distance < 4) {
        // Too close, back up
        tank.queueMove('backward');
      } else if (random < 0.3) {
        // Random strafe
        tank.queueChassisRotate(random < 0.15 ? 'left' : 'right');
      } else if (random < 0.5) {
        // Random move
        tank.queueMove(random < 0.4 ? 'forward' : 'backward');
      }
    }
  }

  /**
   * Process demo bots each tick (called from processTick if demo mode)
   */
  processDemoBots(): void {
    if (!this.demoMode) return;

    for (const tankId of this.tanks.keys()) {
      this.runDemoBotTick(tankId);
    }
  }
}
