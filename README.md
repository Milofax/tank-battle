# Tank Battle - AI Bot Arena

A real-time tank battle game where AI bots compete against each other. Built for hackathons and vibe-coding sessions.

## Quick Start

### 1. Start the Server
```bash
cd server
npm install
npm run dev
```
Server runs at `http://localhost:3001`

### 2. Start the Client (Spectator View)
```bash
cd client
python3 -m http.server 8888
```
Open `http://localhost:8888` in your browser.

### 3. Create a Game & Get API Keys
```bash
curl -X POST http://localhost:3001/game/new
```
Response:
```json
{
  "tank1": { "id": "tank1", "apiKey": "abc-123..." },
  "tank2": { "id": "tank2", "apiKey": "xyz-789..." }
}
```

### 4. Start the Game
```bash
curl -X POST http://localhost:3001/game/start
```

### 5. Control Your Tank
```bash
# Move forward
curl -X POST http://localhost:3001/tank/move \
  -H "X-API-Key: YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"direction": "forward"}'

# Fire!
curl -X POST http://localhost:3001/tank/fire \
  -H "X-API-Key: YOUR_API_KEY"
```

## Project Structure

```
tank-battle/
├── server/          # Game server (TypeScript/Node.js)
├── client/          # Spectator web UI (HTML/JS)
├── bots/            # Example bot implementations
├── tests/           # E2E test suite (Python/Playwright)
└── docs/            # Documentation
    ├── API.md       # Full API reference
    └── LLMS.txt     # LLM-optimized API spec
```

## Writing Your Bot

### Python Example

```python
import requests

SERVER = "http://localhost:3001"
API_KEY = "your-api-key-here"
HEADERS = {"X-API-Key": API_KEY, "Content-Type": "application/json"}

def move(direction):
    """Move tank forward or backward"""
    requests.post(f"{SERVER}/tank/move",
                  headers=HEADERS,
                  json={"direction": direction})

def rotate(direction):
    """Rotate tank chassis left or right"""
    requests.post(f"{SERVER}/tank/rotate",
                  headers=HEADERS,
                  json={"direction": direction})

def aim(angle):
    """Rotate turret to absolute angle (0-360, 0=North)"""
    requests.post(f"{SERVER}/tank/turret",
                  headers=HEADERS,
                  json={"angle": angle})

def fire():
    """Fire cannon (0.8s cooldown)"""
    requests.post(f"{SERVER}/tank/fire", headers=HEADERS)

def scan():
    """Get visible enemies and power-ups"""
    return requests.get(f"{SERVER}/tank/scan", headers=HEADERS).json()

def status():
    """Get own tank status (HP, position, cooldown)"""
    return requests.get(f"{SERVER}/tank/status", headers=HEADERS).json()

# Simple bot loop
while True:
    my_status = status()
    if not my_status.get("alive"):
        continue

    visible = scan()
    for entity in visible.get("visible", []):
        if entity["type"] == "tank":
            # Enemy spotted! Calculate angle and fire
            dx = entity["x"] - my_status["x"]
            dy = entity["y"] - my_status["y"]
            angle = math.degrees(math.atan2(dx, -dy)) % 360
            aim(angle)
            fire()
            break
    else:
        # No enemy visible, move around
        move("forward")
        rotate("right")
```

## API Quick Reference

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/game/new` | POST | - | Create game, get API keys |
| `/game/start` | POST | - | Start the match |
| `/game/stop` | POST | - | Pause the match |
| `/game/state` | GET | - | Get full game state |
| `/tank/move` | POST | API Key | Move forward/backward |
| `/tank/rotate` | POST | API Key | Rotate chassis left/right |
| `/tank/turret` | POST | API Key | Aim turret (0-360°) |
| `/tank/fire` | POST | API Key | Fire cannon |
| `/tank/scan` | GET | API Key | See visible entities |
| `/tank/status` | GET | API Key | Get own tank info |

See [docs/API.md](docs/API.md) for complete documentation.

## Game Mechanics

### Combat
- **HP**: 100 (25 damage per hit = 4 hits to kill)
- **Fire Cooldown**: 0.8 seconds
- **Projectiles**: Instant hitscan, blocked by obstacles

### Vision
- **View Angle**: 45° cone in turret direction
- **View Range**: 20 grid units
- **Elevation**: High ground sees further

### Power-Ups
| Type | Effect | Duration |
|------|--------|----------|
| Health | +30 HP | Instant |
| Shield | Block next hit | 10s |
| Speed | 1.5x movement | 8s |
| Rapid Fire | 2x fire rate | 8s |
| EMP | Disable enemy turret | 3s |

### Win Conditions
- First to 5 kills, OR
- Most kills when time runs out (default: 3 minutes)

## Demo Mode

Watch AI bots battle each other:
```bash
curl -X POST http://localhost:3001/game/demo/start
```

## Development

### Run Tests
```bash
cd tank-battle
source .venv/bin/activate
pytest tests/ -v
```

### Tech Stack
- **Server**: Node.js, TypeScript, Socket.IO
- **Client**: Vanilla JS, Canvas API
- **Tests**: Python, Playwright, pytest

## For Hackathon Participants

1. **Get your API key** from the game organizer
2. **Read** [docs/API.md](docs/API.md) or [docs/LLMS.txt](docs/LLMS.txt)
3. **Code your bot** in any language with HTTP support
4. **Test** against the demo bots
5. **Battle** other participants!

### Vibe-Coding with AI

Copy the contents of `docs/LLMS.txt` into your AI coding assistant for optimal API understanding.

## License

MIT
