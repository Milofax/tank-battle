    // === CONFIG ===
    const GRID_SIZE = 20;
    const CELL_SIZE = 28;  // Smaller for 30x30 grid
    const CANVAS_PADDING = 5;

    const COLORS = {
      background: '#2a3a2a',      // Dark green-gray base
      gridLine: '#3a4a3a',        // Subtle grid
      gridDot: '#4a5a4a',         // Muted dots
      obstacle: '#5a6a7a',        // Lighter obstacles
      obstacleBorder: '#7a8a9a',  // Brighter borders

      tank1Body: '#4ecca3',
      tank1Dark: '#2d8a6e',
      tank1Light: '#7fffd4',
      tank1Vision: 'rgba(78, 204, 163, 0.12)',
      tank1VisionBorder: 'rgba(78, 204, 163, 0.4)',

      tank2Body: '#e94560',
      tank2Dark: '#a33045',
      tank2Light: '#ff6b8a',
      tank2Vision: 'rgba(233, 69, 96, 0.12)',
      tank2VisionBorder: 'rgba(233, 69, 96, 0.4)',

      bothVision: 'rgba(168, 85, 247, 0.15)',
      fog: 'rgba(0, 0, 0, 0.7)',

      powerupHealth: '#4ecca3',
      powerupShield: '#00bfff',
      powerupSpeed: '#a855f7',
      powerupRapidfire: '#ffd93d',
      powerupEmp: '#ff4444',

      projectile: '#ffffff',
      explosion: '#ff6b35',
      muzzleFlash: '#ffff00',
    };

    // === STATE ===
    let gameState = null;
    let prevGameState = null;
    let lastUpdateTime = 0;
    let particles = [];
    let confetti = [];
    let screenShake = 0;
    let viewMode = 0;  // 0 = All (both cones), 1 = Alpha only, 2 = Omega only
    let confettiTriggered = false;  // Track if confetti has been triggered for this game

    const canvas = document.getElementById('game-canvas');
    const ctx = canvas.getContext('2d');

    // Keyboard handler for view mode switching
    document.addEventListener('keydown', (e) => {
      const viewModeEl = document.getElementById('view-mode');
      if (e.key === '1') {
        viewMode = 0;
        viewModeEl.textContent = 'ALL';
        viewModeEl.style.color = '#a855f7';
      } else if (e.key === '2') {
        viewMode = 1;
        viewModeEl.textContent = 'ALPHA';
        viewModeEl.style.color = '#4ecca3';
      } else if (e.key === '3') {
        viewMode = 2;
        viewModeEl.textContent = 'OMEGA';
        viewModeEl.style.color = '#e94560';
      }
    });

    // NEW GAME button handler
    document.getElementById('new-game-btn').addEventListener('click', async () => {
      try {
        // Stop demo mode if active
        if (gameState?.demoMode) {
          await fetch('http://localhost:3001/game/demo/stop', { method: 'POST' });
        }

        const response = await fetch('http://localhost:3001/game/new', { method: 'POST' });
        const data = await response.json();

        // Show new API keys in a styled alert
        const msg = `🎮 NEW GAME CREATED!\n\n` +
                    `ALPHA API Key:\n${data.tank1.apiKey}\n\n` +
                    `OMEGA API Key:\n${data.tank2.apiKey}\n\n` +
                    `Restart your bots with the new keys!`;
        alert(msg);
      } catch (err) {
        alert('Failed to create new game: ' + err.message);
      }
    });

    // Demo overlay click handler - exit demo and create new game
    document.getElementById('demo-overlay').addEventListener('click', async () => {
      try {
        // Stop demo mode
        await fetch('http://localhost:3001/game/demo/stop', { method: 'POST' });

        // Create new game
        const response = await fetch('http://localhost:3001/game/new', { method: 'POST' });
        const data = await response.json();

        // Show new API keys
        const msg = `🎮 NEW GAME CREATED!\n\n` +
                    `ALPHA API Key:\n${data.tank1.apiKey}\n\n` +
                    `OMEGA API Key:\n${data.tank2.apiKey}\n\n` +
                    `Restart your bots with the new keys!`;
        alert(msg);
      } catch (err) {
        alert('Failed to exit demo: ' + err.message);
      }
    });

    // STOP button handler
    document.getElementById('stop-btn').addEventListener('click', async () => {
      try {
        await fetch('http://localhost:3001/game/stop', { method: 'POST' });
      } catch (err) {
        alert('Failed to stop game: ' + err.message);
      }
    });

    // START button handler - resumes if stopped, starts if waiting
    document.getElementById('start-btn').addEventListener('click', async () => {
      try {
        // Parse time from input
        const timeInputEl = document.getElementById('time-input');
        const [mins, secs] = timeInputEl.value.split(':').map(Number);
        const totalSeconds = (mins || 0) * 60 + (secs || 0);

        // Parse score limit from input
        const scoreInputEl = document.getElementById('score-input');
        const scoreLimit = parseInt(scoreInputEl.value) || 5;

        // Set time and score limit
        await fetch('http://localhost:3001/game/setConfig', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ time: totalSeconds, scoreLimit: scoreLimit })
        });

        // Then start or resume based on current status
        const currentStatus = gameState?.status || 'waiting';
        if (currentStatus === 'stopped') {
          await fetch('http://localhost:3001/game/resume', { method: 'POST' });
        } else {
          await fetch('http://localhost:3001/game/start', { method: 'POST' });
        }
      } catch (err) {
        alert('Failed to start game: ' + err.message);
      }
    });

    // Update button visibility and edit mode based on game status
    function updateGameControls(status) {
      const stopBtn = document.getElementById('stop-btn');
      const startBtn = document.getElementById('start-btn');
      const newGameBtn = document.getElementById('new-game-btn');
      const timeDisplay = document.getElementById('time-remaining');
      const timeInput = document.getElementById('time-input');
      const scoreDisplay = document.getElementById('score-limit');
      const scoreInput = document.getElementById('score-input');

      // Determine if editable (not running)
      const editable = status !== 'running';

      if (status === 'running') {
        // Game running - only STOP button, read-only mode
        // Exception: In demo mode, show NEW GAME button and allow editing
        stopBtn.style.display = gameState.demoMode ? 'none' : 'inline-block';
        startBtn.style.display = 'none';
        newGameBtn.style.display = gameState.demoMode ? 'inline-block' : 'none';
        // Time: read-only normally, but editable in demo mode
        if (gameState.demoMode) {
          timeDisplay.style.display = 'none';
          timeInput.style.display = 'inline';
          timeInput.value = timeDisplay.textContent;
          scoreDisplay.style.display = 'none';
          scoreInput.style.display = 'inline';
        } else {
          timeDisplay.style.display = 'inline';
          timeInput.style.display = 'none';
          scoreDisplay.style.display = 'inline';
          scoreInput.style.display = 'none';
        }
      } else if (status === 'stopped') {
        // Game paused - RESUME and NEW GAME, editable
        stopBtn.style.display = 'none';
        startBtn.style.display = 'inline-block';
        startBtn.textContent = 'RESUME';
        newGameBtn.style.display = 'inline-block';
        // Time: editable
        timeDisplay.style.display = 'none';
        timeInput.style.display = 'inline';
        timeInput.value = timeDisplay.textContent;
        // Score: editable
        scoreDisplay.style.display = 'none';
        scoreInput.style.display = 'inline';
      } else if (status === 'finished') {
        // Game finished - only NEW GAME button, read-only
        stopBtn.style.display = 'none';
        startBtn.style.display = 'none';
        newGameBtn.style.display = 'inline-block';
        // Time: read-only
        timeDisplay.style.display = 'inline';
        timeInput.style.display = 'none';
        // Score: read-only
        scoreDisplay.style.display = 'inline';
        scoreInput.style.display = 'none';
      } else {
        // waiting - START button, editable
        stopBtn.style.display = 'none';
        startBtn.style.display = 'inline-block';
        startBtn.textContent = 'START';
        newGameBtn.style.display = 'none';
        // Time: editable
        timeDisplay.style.display = 'none';
        timeInput.style.display = 'inline';
        timeInput.value = timeDisplay.textContent;
        // Score: editable
        scoreDisplay.style.display = 'none';
        scoreInput.style.display = 'inline';
      }
    }

    // Winner overlay click to dismiss - track dismissal state
    let overlayDismissed = false;
    let hasSeenRunningGame = false; // Track if client has seen a running game this session
    document.getElementById('winner-overlay').addEventListener('click', () => {
      document.getElementById('winner-overlay').classList.remove('show');
      overlayDismissed = true;
    });

    // === SOCKET CONNECTION ===
    const socket = io('http://localhost:3001');

    socket.on('connect', () => console.log('Connected to server'));
    socket.on('gameState', (state) => {
      prevGameState = gameState;
      gameState = state;
      lastUpdateTime = performance.now();

      // Check for events that need effects
      if (state.events) {
        state.events.forEach(event => {
          if (event.type === 'hit') {
            createExplosion(event.data.position.x, event.data.position.y, 'hit');
            // Create floating damage number
            createDamageNumber(
              event.data.position.x,
              event.data.position.y,
              event.data.damage || 20,
              event.data.blocked || false
            );
            screenShake = event.data.blocked ? 3 : 5;
          }
          if (event.type === 'kill') {
            const victimTank = state.tanks.find(t => t.id === event.data.victim);
            const vx = victimTank?.x || 10;
            const vy = victimTank?.y || 10;
            createExplosion(vx, vy, 'kill');
            // Big DESTROYED text
            damageNumbers.push({
              x: vx * CELL_SIZE + CELL_SIZE / 2,
              y: vy * CELL_SIZE,
              damage: 'DESTROYED',
              life: 1.5,
              color: '#ff4444',
            });
            screenShake = 15;
          }
        });
      }

      updateUI();
    });

    // === AAA PARTICLE SYSTEM ===
    function createExplosion(x, y, type) {
      const cx = x * CELL_SIZE + CELL_SIZE / 2;
      const cy = y * CELL_SIZE + CELL_SIZE / 2;
      const isKill = type === 'kill';

      // === SHOCKWAVE RING ===
      particles.push({
        type: 'shockwave',
        x: cx,
        y: cy,
        radius: 5,
        maxRadius: isKill ? 80 : 50,
        life: 1,
        decay: isKill ? 0.03 : 0.05,
        color: isKill ? '#e94560' : '#ff6b35',
      });

      // Second shockwave for kills
      if (isKill) {
        setTimeout(() => {
          particles.push({
            type: 'shockwave',
            x: cx,
            y: cy,
            radius: 5,
            maxRadius: 60,
            life: 1,
            decay: 0.04,
            color: '#ffd93d',
          });
        }, 50);
      }

      // === FIRE CORE ===
      const fireCount = isKill ? 30 : 15;
      const fireColors = ['#ff6b35', '#ff4500', '#ffa500', '#ffd93d', '#ffffff'];
      for (let i = 0; i < fireCount; i++) {
        const angle = (Math.PI * 2 * i) / fireCount + Math.random() * 0.5;
        const velocity = (isKill ? 6 : 3) * (0.5 + Math.random() * 0.5);
        particles.push({
          type: 'fire',
          x: cx + (Math.random() - 0.5) * 10,
          y: cy + (Math.random() - 0.5) * 10,
          vx: Math.cos(angle) * velocity,
          vy: Math.sin(angle) * velocity,
          life: 1,
          decay: 0.03 + Math.random() * 0.02,
          size: isKill ? 6 + Math.random() * 8 : 3 + Math.random() * 5,
          color: fireColors[Math.floor(Math.random() * fireColors.length)],
        });
      }

      // === SPARKS ===
      const sparkCount = isKill ? 25 : 12;
      for (let i = 0; i < sparkCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const velocity = (isKill ? 10 : 6) * (0.3 + Math.random() * 0.7);
        particles.push({
          type: 'spark',
          x: cx,
          y: cy,
          vx: Math.cos(angle) * velocity,
          vy: Math.sin(angle) * velocity,
          life: 1,
          decay: 0.04 + Math.random() * 0.03,
          size: 2 + Math.random() * 2,
          color: Math.random() > 0.5 ? '#ffffff' : '#ffd93d',
        });
      }

      // === DEBRIS (only for kills) ===
      if (isKill) {
        const debrisCount = 15;
        const debrisColors = ['#2a2a2a', '#3a3a3a', '#4a4a4a', '#333'];
        for (let i = 0; i < debrisCount; i++) {
          const angle = Math.random() * Math.PI * 2;
          const velocity = 4 + Math.random() * 6;
          particles.push({
            type: 'debris',
            x: cx + (Math.random() - 0.5) * 20,
            y: cy + (Math.random() - 0.5) * 20,
            vx: Math.cos(angle) * velocity,
            vy: Math.sin(angle) * velocity - 3, // Initial upward velocity
            life: 1,
            decay: 0.015 + Math.random() * 0.01,
            size: 3 + Math.random() * 5,
            rotation: Math.random() * Math.PI * 2,
            rotationSpeed: (Math.random() - 0.5) * 0.3,
            color: debrisColors[Math.floor(Math.random() * debrisColors.length)],
          });
        }
      }

      // === SMOKE ===
      const smokeCount = isKill ? 12 : 6;
      for (let i = 0; i < smokeCount; i++) {
        const delay = i * 30;
        setTimeout(() => {
          const angle = Math.random() * Math.PI * 2;
          const velocity = 0.5 + Math.random() * 1;
          particles.push({
            type: 'smoke',
            x: cx + (Math.random() - 0.5) * 30,
            y: cy + (Math.random() - 0.5) * 30,
            vx: Math.cos(angle) * velocity,
            vy: Math.sin(angle) * velocity - 0.5, // Rise slightly
            life: 1,
            decay: 0.01 + Math.random() * 0.005,
            size: 15 + Math.random() * 20,
            color: `rgba(60, 60, 60, 0.6)`,
          });
        }, delay);
      }
    }

    // === DAMAGE NUMBER SYSTEM ===
    let damageNumbers = [];

    function createDamageNumber(x, y, damage, blocked = false) {
      damageNumbers.push({
        x: x * CELL_SIZE + CELL_SIZE / 2,
        y: y * CELL_SIZE,
        damage: blocked ? 'BLOCKED' : `-${damage}`,
        life: 1,
        color: blocked ? '#00d4ff' : '#ff4444',
      });
    }

    // === CONFETTI SYSTEM ===
    function createConfetti(winner) {
      // Colors based on winner
      let colors;
      if (winner === 'tank1') {
        colors = ['#4ecca3', '#7fffd4', '#2d8a6e', '#ffd93d', '#ffffff'];
      } else if (winner === 'tank2') {
        colors = ['#e94560', '#ff6b8a', '#a33045', '#ffd93d', '#ffffff'];
      } else {
        // Draw - mix of both + gold
        colors = ['#4ecca3', '#e94560', '#ffd93d', '#a855f7', '#ffffff'];
      }

      // Create many confetti pieces
      for (let i = 0; i < 150; i++) {
        confetti.push({
          x: Math.random() * window.innerWidth,
          y: -20 - Math.random() * 200,
          vx: (Math.random() - 0.5) * 4,
          vy: 2 + Math.random() * 3,
          width: 8 + Math.random() * 8,
          height: 6 + Math.random() * 6,
          rotation: Math.random() * Math.PI * 2,
          rotationSpeed: (Math.random() - 0.5) * 0.3,
          color: colors[Math.floor(Math.random() * colors.length)],
          life: 1,
          decay: 0.002 + Math.random() * 0.002,
        });
      }
    }

    function updateConfetti() {
      confetti = confetti.filter(c => {
        c.x += c.vx;
        c.y += c.vy;
        c.vy += 0.05;  // Gravity
        c.vx *= 0.99;  // Air resistance
        c.rotation += c.rotationSpeed;
        c.life -= c.decay;

        // Wind effect
        c.vx += Math.sin(c.y * 0.01) * 0.1;

        return c.life > 0 && c.y < window.innerHeight + 50;
      });
    }

    // Confetti canvas setup
    const confettiCanvas = document.getElementById('confetti-canvas');
    const confettiCtx = confettiCanvas ? confettiCanvas.getContext('2d') : null;

    function resizeConfettiCanvas() {
      if (confettiCanvas) {
        confettiCanvas.width = window.innerWidth;
        confettiCanvas.height = window.innerHeight;
      }
    }
    window.addEventListener('resize', resizeConfettiCanvas);
    resizeConfettiCanvas();

    function renderConfetti() {
      if (!confettiCtx || confetti.length === 0) return;

      confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);

      confetti.forEach(c => {
        confettiCtx.save();
        confettiCtx.translate(c.x, c.y);
        confettiCtx.rotate(c.rotation);
        confettiCtx.globalAlpha = c.life;

        // Draw confetti piece (rectangle with slight 3D effect)
        confettiCtx.fillStyle = c.color;
        confettiCtx.fillRect(-c.width / 2, -c.height / 2, c.width, c.height);

        // Highlight
        confettiCtx.fillStyle = 'rgba(255, 255, 255, 0.3)';
        confettiCtx.fillRect(-c.width / 2, -c.height / 2, c.width, c.height / 3);

        confettiCtx.restore();
      });
    }

    // Confetti animation loop
    function confettiLoop() {
      updateConfetti();
      renderConfetti();
      if (confetti.length > 0) {
        requestAnimationFrame(confettiLoop);
      } else if (confettiCtx) {
        confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
      }
    }

    function updateParticles() {
      particles = particles.filter(p => {
        switch (p.type) {
          case 'shockwave':
            p.radius += (p.maxRadius - p.radius) * 0.15;
            p.life -= p.decay;
            break;

          case 'fire':
            p.x += p.vx;
            p.y += p.vy;
            p.vx *= 0.92;
            p.vy *= 0.92;
            p.size *= 0.95;
            p.life -= p.decay;
            break;

          case 'spark':
            p.x += p.vx;
            p.y += p.vy;
            p.vx *= 0.98;
            p.vy *= 0.98;
            p.life -= p.decay;
            break;

          case 'debris':
            p.x += p.vx;
            p.y += p.vy;
            p.vx *= 0.98;
            p.vy += 0.3; // Gravity
            p.rotation += p.rotationSpeed;
            p.life -= p.decay;
            break;

          case 'smoke':
            p.x += p.vx;
            p.y += p.vy;
            p.vy -= 0.02; // Slowly rise
            p.size *= 1.02; // Expand
            p.life -= p.decay;
            break;

          default:
            // Legacy particles
            p.x += p.vx;
            p.y += p.vy;
            p.vx *= 0.96;
            p.vy *= 0.96;
            p.life -= p.decay;
        }
        return p.life > 0;
      });

      // Update damage numbers
      damageNumbers = damageNumbers.filter(d => {
        d.y -= 1.5; // Float up
        d.life -= 0.02;
        return d.life > 0;
      });

      if (screenShake > 0) screenShake *= 0.9;
    }

    // === UI UPDATES ===
    function updateUI() {
      if (!gameState) return;

      // Update scores with pulse animation on change
      const score1El = document.getElementById('score1');
      const score2El = document.getElementById('score2');
      const newScore1 = gameState.score.tank1 || 0;
      const newScore2 = gameState.score.tank2 || 0;

      if (score1El.textContent != newScore1) {
        score1El.textContent = newScore1;
        score1El.classList.add('pulse');
        setTimeout(() => score1El.classList.remove('pulse'), 400);
      }
      if (score2El.textContent != newScore2) {
        score2El.textContent = newScore2;
        score2El.classList.add('pulse');
        setTimeout(() => score2El.classList.remove('pulse'), 400);
      }

      // Update health bars
      const tank1 = gameState.tanks.find(t => t.id === 'tank1');
      const tank2 = gameState.tanks.find(t => t.id === 'tank2');

      if (tank1) {
        const hp1Percent = Math.max(0, (tank1.hp / 100) * 100);
        const health1El = document.getElementById('health1');
        const hp1Text = document.getElementById('hp1');
        health1El.style.width = hp1Percent + '%';
        hp1Text.textContent = Math.round(tank1.hp) + ' HP';
        // Color based on health
        if (hp1Percent > 60) health1El.style.background = 'linear-gradient(90deg, #4ecca3, #7fffd4)';
        else if (hp1Percent > 30) health1El.style.background = 'linear-gradient(90deg, #fbbf24, #fcd34d)';
        else health1El.style.background = 'linear-gradient(90deg, #e94560, #ff6b8a)';
      }
      if (tank2) {
        const hp2Percent = Math.max(0, (tank2.hp / 100) * 100);
        const health2El = document.getElementById('health2');
        const hp2Text = document.getElementById('hp2');
        health2El.style.width = hp2Percent + '%';
        hp2Text.textContent = Math.round(tank2.hp) + ' HP';
        if (hp2Percent > 60) health2El.style.background = 'linear-gradient(90deg, #ff6b8a, #e94560)';
        else if (hp2Percent > 30) health2El.style.background = 'linear-gradient(90deg, #fbbf24, #fcd34d)';
        else health2El.style.background = 'linear-gradient(90deg, #e94560, #ff6b8a)';
      }

      const statusEl = document.getElementById('game-status');
      // Show "DEMO" instead of "RUNNING" when in demo mode
      if (gameState.demoMode) {
        statusEl.textContent = 'DEMO';
        statusEl.className = 'status demo';
      } else {
        statusEl.textContent = gameState.status.toUpperCase();
        statusEl.className = 'status ' + gameState.status;
      }

      // Update game control buttons based on status
      updateGameControls(gameState.status);

      const minutes = Math.floor(gameState.timeRemaining / 60);
      const seconds = Math.floor(gameState.timeRemaining % 60);
      const timeStr = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
      document.getElementById('time-remaining').textContent = timeStr;

      // Update score limit display from server state
      const scoreLimitEl = document.getElementById('score-limit');
      const scoreInputEl = document.getElementById('score-input');
      if (gameState.scoreLimit !== undefined) {
        scoreLimitEl.textContent = gameState.scoreLimit;
        // Only update input if not currently editing
        if (document.activeElement !== scoreInputEl) {
          scoreInputEl.value = gameState.scoreLimit;
        }
      }

      // Events log (filter out internal events like spawn)
      if (gameState.events && gameState.events.length > 0) {
        const log = document.getElementById('events-log');
        gameState.events
          .filter(event => event.type !== 'spawn')  // Skip spawn events
          .forEach(event => {
            const div = document.createElement('div');
            div.className = 'event ' + event.type;
            div.textContent = formatEvent(event);
            log.insertBefore(div, log.firstChild);
          });
        while (log.children.length > 30) {
          log.removeChild(log.lastChild);
        }
      }

      // Track if we've seen a running game this session
      if (gameState.status === 'running') {
        hasSeenRunningGame = true;
      }

      // Demo overlay - show/hide based on demoMode
      const demoOverlay = document.getElementById('demo-overlay');
      if (gameState.demoMode) {
        demoOverlay.classList.add('show');
      } else {
        demoOverlay.classList.remove('show');
      }

      // Winner overlay - HIDE when game is not finished (new game started)
      // Also don't show winner overlay during demo mode
      const overlay = document.getElementById('winner-overlay');
      if (gameState.status === 'finished' && !gameState.demoMode) {
        // Only show overlay if user hasn't dismissed it AND has seen a running game this session
        if (!overlayDismissed && hasSeenRunningGame) {
          const winnerText = document.getElementById('winner-text');
          const finalScore = document.getElementById('final-score');

          overlay.classList.add('show');

          if (gameState.winner === 'tank1') {
            winnerText.textContent = 'ALPHA WINS!';
            winnerText.className = 'winner-text tank1';
          } else if (gameState.winner === 'tank2') {
            winnerText.textContent = 'OMEGA WINS!';
            winnerText.className = 'winner-text tank2';
          } else {
            winnerText.textContent = 'DRAW!';
            winnerText.className = 'winner-text tie';
          }

          finalScore.textContent = `${gameState.score.tank1 || 0} - ${gameState.score.tank2 || 0}`;

          // Trigger confetti celebration (only once per game end)
          if (!confettiTriggered) {
            confettiTriggered = true;
            createConfetti(gameState.winner);
            confettiLoop();
          }
        }
      } else {
        // Hide overlay and reset dismissed state when new game starts
        overlay.classList.remove('show');
        overlayDismissed = false;
        confettiTriggered = false;  // Reset for next game
        confetti = [];  // Clear any remaining confetti
      }
    }

    function formatEvent(event) {
      switch (event.type) {
        case 'hit':
          if (event.data.blocked) {
            return `🛡️ ${event.data.shooter.toUpperCase()}'s shot BLOCKED by ${event.data.target.toUpperCase()}'s shield!`;
          }
          return `💥 ${event.data.shooter.toUpperCase()} hit ${event.data.target.toUpperCase()} for ${event.data.damage} damage!`;
        case 'kill':
          return `☠️ ${event.data.killer.toUpperCase()} DESTROYED ${event.data.victim.toUpperCase()}!`;
        case 'powerup':
          if (event.data.action === 'collect') {
            const icons = {
              health: '❤️',
              shield: '🛡️',
              speed: '💨',
              rapidfire: '🔥',
              emp: '⚡'
            };
            const icon = icons[event.data.powerUp.type] || '✨';
            return `${icon} ${event.data.tankId.toUpperCase()} collected ${event.data.powerUp.type.toUpperCase()}!`;
          }
          if (event.data.action === 'emp_hit') {
            return `⚡ ${event.data.tankId.toUpperCase()} EMP'd ${event.data.targetId.toUpperCase()} for ${event.data.duration}s!`;
          }
          return `✨ ${event.data.powerUp?.type?.toUpperCase() || 'POWERUP'} spawned`;
        case 'gameover':
          if (event.data.winner) {
            return `🏆 GAME OVER! Winner: ${event.data.winner.toUpperCase()}`;
          }
          return `⚖️ GAME OVER! It's a DRAW!`;
        default:
          return `[${event.tick}] ${event.type}`;
      }
    }

    // === RENDERING ===
    function render() {
      updateParticles();

      // Apply screen shake
      ctx.save();
      if (screenShake > 0.5) {
        ctx.translate(
          (Math.random() - 0.5) * screenShake,
          (Math.random() - 0.5) * screenShake
        );
      }

      // Clear
      ctx.fillStyle = COLORS.background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      if (!gameState) {
        ctx.restore();
        requestAnimationFrame(render);
        return;
      }

      const { grid, tanks, projectiles, visibility } = gameState;

      // === IMPROVED TERRAIN RENDERING ===
      // Draw base terrain with noise texture
      const terrainTime = performance.now() * 0.0001;

      if (grid.elevation) {
        for (let y = 0; y < grid.height; y++) {
          for (let x = 0; x < grid.width; x++) {
            const elev = grid.elevation[y]?.[x] ?? 1;
            const px = x * CELL_SIZE;
            const py = y * CELL_SIZE;

            // Create pseudo-random noise for texture
            const noise = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453 % 1;
            const noiseOffset = noise * 10;

            if (elev === 0) {
              // VALLEY - Darker, lower terrain (subtle difference)
              ctx.fillStyle = '#1a2a1a';  // Darker green
              ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE);

              // Subtle border at edges
              const rightElev = grid.elevation[y]?.[x + 1] ?? 1;
              const bottomElev = grid.elevation[y + 1]?.[x] ?? 1;
              const leftElev = grid.elevation[y]?.[x - 1] ?? 1;
              const topElev = grid.elevation[y - 1]?.[x] ?? 1;

              ctx.strokeStyle = 'rgba(40, 80, 40, 0.5)';
              ctx.lineWidth = 1;
              if (rightElev !== 0) {
                ctx.beginPath();
                ctx.moveTo(px + CELL_SIZE, py);
                ctx.lineTo(px + CELL_SIZE, py + CELL_SIZE);
                ctx.stroke();
              }
              if (bottomElev !== 0) {
                ctx.beginPath();
                ctx.moveTo(px, py + CELL_SIZE);
                ctx.lineTo(px + CELL_SIZE, py + CELL_SIZE);
                ctx.stroke();
              }
              if (leftElev !== 0) {
                ctx.beginPath();
                ctx.moveTo(px, py);
                ctx.lineTo(px, py + CELL_SIZE);
                ctx.stroke();
              }
              if (topElev !== 0) {
                ctx.beginPath();
                ctx.moveTo(px, py);
                ctx.lineTo(px + CELL_SIZE, py);
                ctx.stroke();
              }

            } else if (elev === 2) {
              // HILL - Lighter, elevated terrain (simple solid color)
              ctx.fillStyle = '#4a5a4a';  // Lighter gray-green
              ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE);

              // Subtle border at edges
              const rightElev = grid.elevation[y]?.[x + 1] ?? 1;
              const bottomElev = grid.elevation[y + 1]?.[x] ?? 1;
              const leftElev = grid.elevation[y]?.[x - 1] ?? 1;
              const topElev = grid.elevation[y - 1]?.[x] ?? 1;

              ctx.strokeStyle = 'rgba(100, 120, 100, 0.5)';
              ctx.lineWidth = 1;
              if (rightElev !== 2) {
                ctx.beginPath();
                ctx.moveTo(px + CELL_SIZE, py);
                ctx.lineTo(px + CELL_SIZE, py + CELL_SIZE);
                ctx.stroke();
              }
              if (bottomElev !== 2) {
                ctx.beginPath();
                ctx.moveTo(px, py + CELL_SIZE);
                ctx.lineTo(px + CELL_SIZE, py + CELL_SIZE);
                ctx.stroke();
              }
              if (leftElev !== 2) {
                ctx.beginPath();
                ctx.moveTo(px, py);
                ctx.lineTo(px, py + CELL_SIZE);
                ctx.stroke();
              }
              if (topElev !== 2) {
                ctx.beginPath();
                ctx.moveTo(px, py);
                ctx.lineTo(px + CELL_SIZE, py);
                ctx.stroke();
              }
            }
          }
        }
      }

      // Draw grid dots
      ctx.fillStyle = COLORS.gridDot;
      for (let x = 0; x <= grid.width; x++) {
        for (let y = 0; y <= grid.height; y++) {
          ctx.beginPath();
          ctx.arc(x * CELL_SIZE, y * CELL_SIZE, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Calculate visible cells
      const tank1Cells = new Set(visibility.tank1?.visibleCells || []);
      const tank2Cells = new Set(visibility.tank2?.visibleCells || []);

      // === SIMPLE STATIC VIEW CONE RENDERING (no animations) ===
      const tank1 = tanks.find(t => t.id === 'tank1');
      const tank2 = tanks.find(t => t.id === 'tank2');

      // Draw Alpha's view cone (simple static fill)
      if (viewMode === 0 || viewMode === 1) {
        ctx.fillStyle = 'rgba(78, 204, 163, 0.15)';
        tank1Cells.forEach(cell => {
          const [x, y] = cell.split(',').map(Number);
          const px = x * CELL_SIZE;
          const py = y * CELL_SIZE;
          const isBoth = tank2Cells.has(cell) && viewMode === 0;

          if (isBoth) {
            ctx.fillStyle = 'rgba(138, 85, 247, 0.18)';
          } else {
            ctx.fillStyle = 'rgba(78, 204, 163, 0.15)';
          }
          ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE);
        });

        // Draw simple static border for Alpha (only outer edge)
        if (tank1 && tank1.alive) {
          ctx.strokeStyle = 'rgba(78, 204, 163, 0.5)';
          ctx.lineWidth = 2;
          tank1Cells.forEach(cell => {
            const [x, y] = cell.split(',').map(Number);
            const px = x * CELL_SIZE;
            const py = y * CELL_SIZE;
            // Only draw border on cells at the edge of vision
            if (!tank1Cells.has(`${x+1},${y}`)) {
              ctx.beginPath();
              ctx.moveTo(px + CELL_SIZE, py);
              ctx.lineTo(px + CELL_SIZE, py + CELL_SIZE);
              ctx.stroke();
            }
            if (!tank1Cells.has(`${x-1},${y}`)) {
              ctx.beginPath();
              ctx.moveTo(px, py);
              ctx.lineTo(px, py + CELL_SIZE);
              ctx.stroke();
            }
            if (!tank1Cells.has(`${x},${y+1}`)) {
              ctx.beginPath();
              ctx.moveTo(px, py + CELL_SIZE);
              ctx.lineTo(px + CELL_SIZE, py + CELL_SIZE);
              ctx.stroke();
            }
            if (!tank1Cells.has(`${x},${y-1}`)) {
              ctx.beginPath();
              ctx.moveTo(px, py);
              ctx.lineTo(px + CELL_SIZE, py);
              ctx.stroke();
            }
          });
        }
      }

      // Draw Omega's view cone (simple static fill)
      if (viewMode === 0 || viewMode === 2) {
        tank2Cells.forEach(cell => {
          if (viewMode === 2 || !tank1Cells.has(cell)) {
            const [x, y] = cell.split(',').map(Number);
            const px = x * CELL_SIZE;
            const py = y * CELL_SIZE;
            ctx.fillStyle = 'rgba(233, 69, 96, 0.15)';
            ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE);
          }
        });

        // Draw simple static border for Omega (only outer edge)
        if (tank2 && tank2.alive) {
          ctx.strokeStyle = 'rgba(233, 69, 96, 0.5)';
          ctx.lineWidth = 2;
          tank2Cells.forEach(cell => {
            const [x, y] = cell.split(',').map(Number);
            if (viewMode === 2 || !tank1Cells.has(cell)) {
              const px = x * CELL_SIZE;
              const py = y * CELL_SIZE;
              if (!tank2Cells.has(`${x+1},${y}`)) {
                ctx.beginPath();
                ctx.moveTo(px + CELL_SIZE, py);
                ctx.lineTo(px + CELL_SIZE, py + CELL_SIZE);
                ctx.stroke();
              }
              if (!tank2Cells.has(`${x-1},${y}`)) {
                ctx.beginPath();
                ctx.moveTo(px, py);
                ctx.lineTo(px, py + CELL_SIZE);
                ctx.stroke();
              }
              if (!tank2Cells.has(`${x},${y+1}`)) {
                ctx.beginPath();
                ctx.moveTo(px, py + CELL_SIZE);
                ctx.lineTo(px + CELL_SIZE, py + CELL_SIZE);
                ctx.stroke();
              }
              if (!tank2Cells.has(`${x},${y-1}`)) {
                ctx.beginPath();
                ctx.moveTo(px, py);
                ctx.lineTo(px + CELL_SIZE, py);
                ctx.stroke();
              }
            }
          });
        }
      }

      // === IMPROVED OBSTACLE RENDERING ===
      // Bunker/building style with metallic texture
      for (let y = 0; y < grid.height; y++) {
        for (let x = 0; x < grid.width; x++) {
          if (grid.cells[y][x] === 1) {
            const ox = x * CELL_SIZE + 2;
            const oy = y * CELL_SIZE + 2;
            const ow = CELL_SIZE - 4;
            const oh = CELL_SIZE - 4;

            // Deep shadow
            ctx.fillStyle = 'rgba(0,0,0,0.6)';
            ctx.fillRect(ox + 4, oy + 4, ow, oh);

            // Base - dark metallic
            const baseGrad = ctx.createLinearGradient(ox, oy, ox + ow, oy + oh);
            baseGrad.addColorStop(0, '#4a5568');
            baseGrad.addColorStop(0.3, '#2d3748');
            baseGrad.addColorStop(0.7, '#1a202c');
            baseGrad.addColorStop(1, '#0d1117');
            ctx.fillStyle = baseGrad;
            ctx.fillRect(ox, oy, ow, oh);

            // Top highlight (metal reflection)
            const topGrad = ctx.createLinearGradient(ox, oy, ox, oy + oh * 0.4);
            topGrad.addColorStop(0, 'rgba(160, 180, 200, 0.4)');
            topGrad.addColorStop(1, 'rgba(100, 120, 140, 0)');
            ctx.fillStyle = topGrad;
            ctx.fillRect(ox, oy, ow, oh * 0.4);

            // Left edge highlight
            ctx.fillStyle = 'rgba(130, 150, 170, 0.3)';
            ctx.fillRect(ox, oy, 3, oh);

            // Bottom/right shadow
            ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
            ctx.fillRect(ox + ow - 3, oy, 3, oh);
            ctx.fillRect(ox, oy + oh - 3, ow, 3);

            // Rivets/detail pattern
            ctx.fillStyle = 'rgba(80, 100, 120, 0.5)';
            const rivetSize = 2;
            // Corner rivets
            ctx.beginPath();
            ctx.arc(ox + 5, oy + 5, rivetSize, 0, Math.PI * 2);
            ctx.arc(ox + ow - 5, oy + 5, rivetSize, 0, Math.PI * 2);
            ctx.arc(ox + 5, oy + oh - 5, rivetSize, 0, Math.PI * 2);
            ctx.arc(ox + ow - 5, oy + oh - 5, rivetSize, 0, Math.PI * 2);
            ctx.fill();

            // Warning stripe (optional on some blocks)
            const blockNoise = Math.sin(x * 7.3 + y * 11.7) * 43758.5453 % 1;
            if (blockNoise > 0.7) {
              ctx.fillStyle = 'rgba(233, 69, 96, 0.15)';
              for (let i = 0; i < 3; i++) {
                ctx.fillRect(ox + i * 8, oy + oh - 6, 4, 4);
              }
            }

            // Border outline
            ctx.strokeStyle = 'rgba(100, 120, 140, 0.5)';
            ctx.lineWidth = 1;
            ctx.strokeRect(ox + 0.5, oy + 0.5, ow - 1, oh - 1);
          }
        }
      }

      // === IMPROVED POWER-UP RENDERING ===
      // Hexagonal floating pickups with particle effects
      grid.powerUps.forEach((powerUp, idx) => {
        const px = powerUp.x * CELL_SIZE + CELL_SIZE / 2;
        const py = powerUp.y * CELL_SIZE + CELL_SIZE / 2;
        const time = performance.now() * 0.001;

        // Color schemes for each type
        let primaryColor, secondaryColor, glowColor, icon;
        // UX-optimized: Clear icons + text labels
        let label = '';
        switch (powerUp.type) {
          case 'health':
            primaryColor = '#4ecca3';
            secondaryColor = '#2d8a6e';
            glowColor = 'rgba(78, 204, 163, 0.6)';
            icon = '+';  // Medical plus - universally understood
            label = 'HEAL';
            break;
          case 'shield':
            primaryColor = '#00d4ff';
            secondaryColor = '#0099cc';
            glowColor = 'rgba(0, 212, 255, 0.6)';
            icon = '▣';  // Shield/armor block
            label = 'SHIELD';
            break;
          case 'speed':
            primaryColor = '#a855f7';
            secondaryColor = '#7c3aed';
            glowColor = 'rgba(168, 85, 247, 0.6)';
            icon = '▶';  // Arrow = speed/movement
            label = 'SPEED';
            break;
          case 'rapidfire':
            primaryColor = '#fbbf24';
            secondaryColor = '#d97706';
            glowColor = 'rgba(251, 191, 36, 0.6)';
            icon = '●●';  // Multiple bullets
            label = 'RAPID';
            break;
          case 'emp':
            primaryColor = '#ef4444';
            secondaryColor = '#b91c1c';
            glowColor = 'rgba(239, 68, 68, 0.6)';
            icon = '⚡';  // Lightning = stun/disable
            label = 'STUN';
            break;
          default:
            primaryColor = '#fff';
            secondaryColor = '#ccc';
            glowColor = 'rgba(255, 255, 255, 0.6)';
            icon = '?';
            label = '???';
        }

        // Floating animation
        const floatY = Math.sin(time * 2 + idx) * 3;
        const rotation = time * 0.5 + idx * 0.7;
        const pulse = 1 + Math.sin(time * 3 + idx) * 0.1;
        const actualY = py + floatY;

        // Outer glow (pulsing)
        const outerGlow = ctx.createRadialGradient(px, actualY, 0, px, actualY, 25 * pulse);
        outerGlow.addColorStop(0, glowColor);
        outerGlow.addColorStop(0.5, glowColor.replace('0.6', '0.2'));
        outerGlow.addColorStop(1, 'transparent');
        ctx.fillStyle = outerGlow;
        ctx.beginPath();
        ctx.arc(px, actualY, 25 * pulse, 0, Math.PI * 2);
        ctx.fill();

        // Draw hexagon shape
        ctx.save();
        ctx.translate(px, actualY);
        ctx.rotate(rotation);

        const hexSize = 12 * pulse;

        // Hexagon path
        function drawHex(size) {
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const angle = (Math.PI / 3) * i - Math.PI / 2;
            const hx = Math.cos(angle) * size;
            const hy = Math.sin(angle) * size;
            if (i === 0) ctx.moveTo(hx, hy);
            else ctx.lineTo(hx, hy);
          }
          ctx.closePath();
        }

        // Shadow
        ctx.save();
        ctx.translate(2, 2);
        drawHex(hexSize);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
        ctx.fill();
        ctx.restore();

        // Main hexagon with gradient
        drawHex(hexSize);
        const hexGrad = ctx.createLinearGradient(-hexSize, -hexSize, hexSize, hexSize);
        hexGrad.addColorStop(0, primaryColor);
        hexGrad.addColorStop(0.5, secondaryColor);
        hexGrad.addColorStop(1, primaryColor);
        ctx.fillStyle = hexGrad;
        ctx.fill();

        // Inner highlight
        drawHex(hexSize * 0.7);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.fill();

        // Border
        drawHex(hexSize);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.restore();

        // Icon (non-rotated)
        ctx.fillStyle = '#000';
        ctx.font = 'bold 12px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(icon, px, actualY);

        // Text label below (for clarity)
        ctx.fillStyle = primaryColor;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
        ctx.lineWidth = 3;
        ctx.font = 'bold 9px Orbitron, sans-serif';
        ctx.strokeText(label, px, actualY + 22);
        ctx.fillText(label, px, actualY + 22);

        // Sparkle particles around
        for (let i = 0; i < 3; i++) {
          const sparkleAngle = time * 2 + (Math.PI * 2 / 3) * i;
          const sparkleRadius = 18 + Math.sin(time * 4 + i) * 3;
          const sx = px + Math.cos(sparkleAngle) * sparkleRadius;
          const sy = actualY + Math.sin(sparkleAngle) * sparkleRadius;
          const sparkleSize = 2 + Math.sin(time * 5 + i) * 1;

          ctx.fillStyle = primaryColor;
          ctx.globalAlpha = 0.6 + Math.sin(time * 3 + i) * 0.4;
          ctx.beginPath();
          ctx.arc(sx, sy, sparkleSize, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      });

      // Draw projectiles with AAA plasma/energy effect
      const projTime = performance.now() * 0.005;

      projectiles.forEach(proj => {
        if (proj.path.length < 2) return;

        const startX = proj.path[0].x * CELL_SIZE;
        const startY = proj.path[0].y * CELL_SIZE;
        const endX = proj.path[proj.path.length - 1].x * CELL_SIZE;
        const endY = proj.path[proj.path.length - 1].y * CELL_SIZE;

        // Determine shooter color
        const isFromTank1 = proj.tankId === 'tank1';
        const coreColor = isFromTank1 ? '#7fffd4' : '#ff6b8a';
        const glowColor = isFromTank1 ? 'rgba(78, 204, 163, 0.6)' : 'rgba(233, 69, 96, 0.6)';
        const trailColor = isFromTank1 ? 'rgba(78, 204, 163, 0.3)' : 'rgba(233, 69, 96, 0.3)';

        // === ENERGY TRAIL (fading segments) ===
        ctx.lineCap = 'round';
        for (let i = 0; i < proj.path.length - 1; i++) {
          const p1 = proj.path[i];
          const p2 = proj.path[i + 1];
          const alpha = (i / proj.path.length) * 0.8; // Fade in towards projectile

          // Outer glow
          ctx.strokeStyle = trailColor.replace('0.3', (alpha * 0.4).toFixed(2));
          ctx.lineWidth = 12;
          ctx.beginPath();
          ctx.moveTo(p1.x * CELL_SIZE, p1.y * CELL_SIZE);
          ctx.lineTo(p2.x * CELL_SIZE, p2.y * CELL_SIZE);
          ctx.stroke();

          // Inner trail
          ctx.strokeStyle = glowColor.replace('0.6', (alpha * 0.8).toFixed(2));
          ctx.lineWidth = 6;
          ctx.stroke();

          // Core
          ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.6})`;
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // === PLASMA BOLT (at projectile head) ===
        // Outer glow pulse
        const glowPulse = 1 + Math.sin(projTime * 10) * 0.3;
        const boltGlow = ctx.createRadialGradient(endX, endY, 0, endX, endY, 15 * glowPulse);
        boltGlow.addColorStop(0, glowColor);
        boltGlow.addColorStop(0.5, trailColor);
        boltGlow.addColorStop(1, 'transparent');
        ctx.fillStyle = boltGlow;
        ctx.beginPath();
        ctx.arc(endX, endY, 15 * glowPulse, 0, Math.PI * 2);
        ctx.fill();

        // Core bolt
        ctx.fillStyle = coreColor;
        ctx.shadowColor = coreColor;
        ctx.shadowBlur = 15;
        ctx.beginPath();
        ctx.arc(endX, endY, 4, 0, Math.PI * 2);
        ctx.fill();

        // White hot center
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(endX, endY, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        // === MUZZLE FLASH (at start) ===
        // Multi-layer flash
        const flashIntensity = Math.max(0, 1 - (proj.path.length * 0.15));
        if (flashIntensity > 0) {
          // Outer flash glow
          const flashGlow = ctx.createRadialGradient(startX, startY, 0, startX, startY, 25);
          flashGlow.addColorStop(0, `rgba(255, 255, 200, ${flashIntensity * 0.8})`);
          flashGlow.addColorStop(0.3, `rgba(255, 200, 100, ${flashIntensity * 0.5})`);
          flashGlow.addColorStop(0.6, `rgba(255, 150, 50, ${flashIntensity * 0.3})`);
          flashGlow.addColorStop(1, 'transparent');
          ctx.fillStyle = flashGlow;
          ctx.beginPath();
          ctx.arc(startX, startY, 25, 0, Math.PI * 2);
          ctx.fill();

          // Core flash
          ctx.fillStyle = `rgba(255, 255, 255, ${flashIntensity})`;
          ctx.beginPath();
          ctx.arc(startX, startY, 6, 0, Math.PI * 2);
          ctx.fill();

          // Flash spikes
          ctx.strokeStyle = `rgba(255, 255, 150, ${flashIntensity * 0.7})`;
          ctx.lineWidth = 2;
          for (let i = 0; i < 6; i++) {
            const angle = (Math.PI / 3) * i + projTime;
            const spikeLen = 12 + Math.sin(projTime * 20 + i) * 4;
            ctx.beginPath();
            ctx.moveTo(startX, startY);
            ctx.lineTo(
              startX + Math.cos(angle) * spikeLen,
              startY + Math.sin(angle) * spikeLen
            );
            ctx.stroke();
          }
        }
      });

      // Draw tanks with AAA detail
      const tankTime = performance.now() * 0.001;

      tanks.forEach(tank => {
        if (!tank.alive) return;

        const tx = tank.x * CELL_SIZE;
        const ty = tank.y * CELL_SIZE;
        const isTank1 = tank.id === 'tank1';
        const colors = isTank1
          ? { body: COLORS.tank1Body, dark: COLORS.tank1Dark, light: COLORS.tank1Light }
          : { body: COLORS.tank2Body, dark: COLORS.tank2Dark, light: COLORS.tank2Light };

        ctx.save();
        ctx.translate(tx, ty);

        // === GROUND SHADOW ===
        ctx.save();
        ctx.rotate((tank.chassisRotation - 90) * Math.PI / 180);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
        ctx.beginPath();
        ctx.ellipse(3, 3, 22, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // === CHASSIS ===
        ctx.save();
        ctx.rotate((tank.chassisRotation - 90) * Math.PI / 180);

        // Track animation offset - negative so tracks move backward (realistic)
        const trackOffset = (tankTime * -20) % 6;

        // === TRACKS (Left) ===
        // Track base
        ctx.fillStyle = '#1a1a1a';
        ctx.fillRect(-19, -16, 38, 7);

        // Track segments (animated) - move backward relative to tank direction
        ctx.fillStyle = '#2d2d2d';
        for (let i = -18; i < 19; i += 6) {
          const segX = i + (isTank1 ? trackOffset : -trackOffset);
          ctx.fillRect(segX, -15, 4, 5);
        }

        // Track highlight
        ctx.fillStyle = '#3a3a3a';
        ctx.fillRect(-18, -16, 36, 2);

        // Drive wheel (front)
        ctx.fillStyle = '#252525';
        ctx.beginPath();
        ctx.arc(-15, -12, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3a3a3a';
        ctx.beginPath();
        ctx.arc(-15, -12, 2, 0, Math.PI * 2);
        ctx.fill();

        // Drive wheel (rear)
        ctx.fillStyle = '#252525';
        ctx.beginPath();
        ctx.arc(15, -12, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3a3a3a';
        ctx.beginPath();
        ctx.arc(15, -12, 2, 0, Math.PI * 2);
        ctx.fill();

        // === TRACKS (Right) ===
        ctx.fillStyle = '#1a1a1a';
        ctx.fillRect(-19, 9, 38, 7);

        ctx.fillStyle = '#2d2d2d';
        for (let i = -18; i < 19; i += 6) {
          const segX = i + (isTank1 ? trackOffset : -trackOffset);
          ctx.fillRect(segX, 10, 4, 5);
        }

        ctx.fillStyle = '#3a3a3a';
        ctx.fillRect(-18, 9, 36, 2);

        // Drive wheels right side
        ctx.fillStyle = '#252525';
        ctx.beginPath();
        ctx.arc(-15, 12, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(15, 12, 4, 0, Math.PI * 2);
        ctx.fill();

        // === HULL ===
        // Hull shadow
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.moveTo(-14, -10);
        ctx.lineTo(16, -10);
        ctx.lineTo(14, 10);
        ctx.lineTo(-14, 10);
        ctx.closePath();
        ctx.fill();

        // Hull base (angled front)
        const hullGrad = ctx.createLinearGradient(-14, -8, 14, 8);
        hullGrad.addColorStop(0, colors.dark);
        hullGrad.addColorStop(0.3, colors.body);
        hullGrad.addColorStop(0.7, colors.body);
        hullGrad.addColorStop(1, colors.dark);
        ctx.fillStyle = hullGrad;
        ctx.beginPath();
        ctx.moveTo(-12, -8);
        ctx.lineTo(14, -8);
        ctx.lineTo(12, 8);
        ctx.lineTo(-12, 8);
        ctx.closePath();
        ctx.fill();

        // Hull top highlight
        ctx.fillStyle = colors.light;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.moveTo(-12, -8);
        ctx.lineTo(14, -8);
        ctx.lineTo(12, -4);
        ctx.lineTo(-12, -4);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;

        // Reactive armor blocks
        ctx.fillStyle = colors.dark;
        ctx.fillRect(-10, -6, 5, 4);
        ctx.fillRect(0, -6, 5, 4);
        ctx.fillRect(8, -6, 4, 4);

        // Armor block highlights
        ctx.fillStyle = colors.light;
        ctx.globalAlpha = 0.4;
        ctx.fillRect(-10, -6, 5, 1);
        ctx.fillRect(0, -6, 5, 1);
        ctx.fillRect(8, -6, 4, 1);
        ctx.globalAlpha = 1;

        // Engine deck (rear)
        ctx.fillStyle = '#2a2a2a';
        ctx.fillRect(-10, 2, 8, 5);
        // Engine grille
        ctx.strokeStyle = '#1a1a1a';
        ctx.lineWidth = 1;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(-9 + i * 2, 3);
          ctx.lineTo(-9 + i * 2, 6);
          ctx.stroke();
        }

        // Hull edge details
        ctx.strokeStyle = colors.dark;
        ctx.lineWidth = 1;
        ctx.strokeRect(-12, -8, 26, 16);

        ctx.restore();

        // === TURRET ===
        ctx.save();
        const absoluteTurretAngle = tank.chassisRotation + tank.turretRotation;
        ctx.rotate((absoluteTurretAngle - 90) * Math.PI / 180);

        // Barrel shadow
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(3, -2.5, 26, 5);

        // Main barrel
        const barrelGrad = ctx.createLinearGradient(0, -3, 0, 3);
        barrelGrad.addColorStop(0, '#5a5a5a');
        barrelGrad.addColorStop(0.3, '#4a4a4a');
        barrelGrad.addColorStop(0.7, '#3a3a3a');
        barrelGrad.addColorStop(1, '#2a2a2a');
        ctx.fillStyle = barrelGrad;
        ctx.fillRect(8, -2, 18, 4);

        // Barrel base (thicker part)
        ctx.fillStyle = '#3a3a3a';
        ctx.fillRect(6, -3, 6, 6);

        // Muzzle brake
        ctx.fillStyle = '#4a4a4a';
        ctx.fillRect(24, -3, 4, 6);
        // Muzzle brake holes
        ctx.fillStyle = '#2a2a2a';
        ctx.fillRect(25, -2, 2, 1);
        ctx.fillRect(25, 1, 2, 1);

        // Barrel highlight
        ctx.fillStyle = 'rgba(255,255,255,0.15)';
        ctx.fillRect(8, -2, 18, 1);

        // Turret base shadow
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.beginPath();
        ctx.ellipse(2, 2, 11, 10, 0, 0, Math.PI * 2);
        ctx.fill();

        // Turret ring
        ctx.fillStyle = '#2a2a2a';
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.fill();

        // Turret body
        const turretGrad = ctx.createRadialGradient(-2, -2, 0, 0, 0, 10);
        turretGrad.addColorStop(0, colors.light);
        turretGrad.addColorStop(0.4, colors.body);
        turretGrad.addColorStop(1, colors.dark);
        ctx.fillStyle = turretGrad;
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fill();

        // Turret top hatch
        ctx.fillStyle = colors.dark;
        ctx.beginPath();
        ctx.ellipse(-2, 0, 4, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = colors.body;
        ctx.beginPath();
        ctx.ellipse(-2, 0, 3, 2, 0, 0, Math.PI * 2);
        ctx.fill();

        // Hatch handle
        ctx.strokeStyle = '#4a4a4a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.lineTo(0, 0);
        ctx.stroke();

        // Antenna
        ctx.strokeStyle = '#5a5a5a';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-6, -2);
        ctx.lineTo(-8, -14);
        ctx.stroke();
        // Antenna tip
        ctx.fillStyle = isTank1 ? '#4ecca3' : '#e94560';
        ctx.beginPath();
        ctx.arc(-8, -14, 2, 0, Math.PI * 2);
        ctx.fill();

        // Turret side detail (storage box)
        ctx.fillStyle = colors.dark;
        ctx.fillRect(2, 4, 6, 4);
        ctx.strokeStyle = 'rgba(0,0,0,0.3)';
        ctx.lineWidth = 0.5;
        ctx.strokeRect(2, 4, 6, 4);

        // Team emblem on turret
        ctx.fillStyle = isTank1 ? 'rgba(78, 204, 163, 0.6)' : 'rgba(233, 69, 96, 0.6)';
        ctx.font = 'bold 6px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isTank1 ? 'α' : 'Ω', 0, 5);

        ctx.restore();

        // === HEALTH BAR ===
        const hpPercent = tank.hp / 100;
        const barWidth = 36;
        const barHeight = 6;
        const barX = -barWidth / 2;
        const barY = -28;

        // Background
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillRect(barX - 1, barY - 1, barWidth + 2, barHeight + 2);

        // Health
        const hpColor = hpPercent > 0.6 ? '#4ecca3' : hpPercent > 0.3 ? '#ffd93d' : '#e94560';
        ctx.fillStyle = hpColor;
        ctx.fillRect(barX, barY, barWidth * hpPercent, barHeight);

        // Border
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1;
        ctx.strokeRect(barX, barY, barWidth, barHeight);

        // === ACTIVE EFFECTS ===
        const effects = tank.effects || {};

        // Shield effect - blue rotating ring
        if (effects.shield > 0) {
          ctx.strokeStyle = COLORS.powerupShield;
          ctx.lineWidth = 3;
          ctx.shadowColor = COLORS.powerupShield;
          ctx.shadowBlur = 15;

          const shieldAngle = performance.now() / 500;
          ctx.beginPath();
          ctx.arc(0, 0, 28, shieldAngle, shieldAngle + Math.PI * 1.5);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, 0, 28, shieldAngle + Math.PI, shieldAngle + Math.PI * 2.5);
          ctx.stroke();
          ctx.shadowBlur = 0;
        }

        // Speed boost effect - purple trail/glow
        if (effects.speedBoost > 0) {
          ctx.shadowColor = COLORS.powerupSpeed;
          ctx.shadowBlur = 20;
          ctx.fillStyle = 'rgba(168, 85, 247, 0.3)';
          ctx.beginPath();
          ctx.arc(0, 0, 25, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }

        // Rapid fire effect - yellow sparks
        if (effects.rapidFire > 0) {
          ctx.fillStyle = COLORS.powerupRapidfire;
          for (let i = 0; i < 4; i++) {
            const sparkAngle = performance.now() / 100 + (i * Math.PI / 2);
            const sparkX = Math.cos(sparkAngle) * 22;
            const sparkY = Math.sin(sparkAngle) * 22;
            ctx.beginPath();
            ctx.arc(sparkX, sparkY, 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // EMP disabled effect - red flicker
        if (effects.empDisabled > 0) {
          const flicker = Math.sin(performance.now() / 50) > 0;
          if (flicker) {
            ctx.fillStyle = 'rgba(255, 68, 68, 0.4)';
            ctx.beginPath();
            ctx.arc(0, 0, 30, 0, Math.PI * 2);
            ctx.fill();
          }
          // "DISABLED" indicator
          ctx.fillStyle = '#ff4444';
          ctx.font = 'bold 8px Arial';
          ctx.textAlign = 'center';
          ctx.fillText('EMP', 0, 35);
        }

        // Team indicator glow
        ctx.shadowColor = colors.body;
        ctx.shadowBlur = 15;
        ctx.fillStyle = colors.body;
        ctx.beginPath();
        ctx.arc(0, 0, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.restore();
      });

      // Draw particles with AAA effects
      particles.forEach(p => {
        ctx.globalAlpha = p.life;

        switch (p.type) {
          case 'shockwave':
            // Expanding ring
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 4 * p.life;
            ctx.shadowColor = p.color;
            ctx.shadowBlur = 20 * p.life;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctx.stroke();
            ctx.shadowBlur = 0;
            break;

          case 'fire':
            // Glowing fire particle
            ctx.shadowColor = p.color;
            ctx.shadowBlur = 10;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;
            break;

          case 'spark':
            // Small bright spark with trail
            ctx.fillStyle = p.color;
            ctx.shadowColor = p.color;
            ctx.shadowBlur = 8;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
            // Trail
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 1;
            ctx.globalAlpha = p.life * 0.5;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - p.vx * 3, p.y - p.vy * 3);
            ctx.stroke();
            ctx.shadowBlur = 0;
            break;

          case 'debris':
            // Rotating chunk
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rotation);
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
            // Highlight
            ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
            ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.15);
            ctx.restore();
            break;

          case 'smoke':
            // Soft expanding smoke
            const smokeGrad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
            smokeGrad.addColorStop(0, `rgba(50, 50, 50, ${p.life * 0.4})`);
            smokeGrad.addColorStop(0.5, `rgba(40, 40, 40, ${p.life * 0.2})`);
            smokeGrad.addColorStop(1, `rgba(30, 30, 30, 0)`);
            ctx.fillStyle = smokeGrad;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
            break;

          default:
            // Legacy/generic particles
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
            ctx.fill();
        }
      });
      ctx.globalAlpha = 1;

      // Draw damage numbers
      damageNumbers.forEach(d => {
        ctx.globalAlpha = d.life;
        ctx.font = 'bold 16px Orbitron, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
        ctx.fillText(d.damage, d.x + 2, d.y + 2);

        // Main text
        ctx.fillStyle = d.color;
        ctx.shadowColor = d.color;
        ctx.shadowBlur = 10;
        ctx.fillText(d.damage, d.x, d.y);
        ctx.shadowBlur = 0;
      });
      ctx.globalAlpha = 1;

      ctx.restore(); // End screen shake

      requestAnimationFrame(render);
    }

    // Start render loop
    render();
