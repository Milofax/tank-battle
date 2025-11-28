#!/usr/bin/env python3
"""
Simple Tank Battle Bot - Improved with Stuck Detection

This bot demonstrates how to control a tank via the REST API.
Features:
- Stuck detection (turns around if not moving)
- Wall avoidance (stays away from grid edges)
- Smooth chassis rotation towards targets

Usage:
    python simple_bot.py <api_key> [server_url]
"""

import requests
import time
import math
import sys
import random
from typing import Optional, Dict, Any, List
from collections import deque

GRID_SIZE = 30  # 30x30 grid


class TankBot:
    """Tank bot with stuck detection and wall avoidance."""

    def __init__(self, api_key: str, server_url: str = "http://localhost:3001"):
        self.api_key = api_key
        self.server_url = server_url.rstrip('/')
        self.headers = {"X-API-Key": api_key}

        # Position history for stuck detection
        self.position_history: deque = deque(maxlen=10)
        self.stuck_counter = 0

        # Current target for patrol
        self.patrol_target: Optional[Dict] = None

    def _post(self, endpoint: str, data: Dict = None) -> Dict[str, Any]:
        try:
            resp = requests.post(
                f"{self.server_url}/tank/{endpoint}",
                json=data or {},
                headers=self.headers,
                timeout=2
            )
            return resp.json()
        except Exception as e:
            return {"success": False, "error": str(e)}

    def _get(self, endpoint: str) -> Dict[str, Any]:
        try:
            resp = requests.get(
                f"{self.server_url}/tank/{endpoint}",
                headers=self.headers,
                timeout=2
            )
            return resp.json()
        except Exception as e:
            return {"success": False, "error": str(e)}

    def scan(self) -> Optional[Dict]:
        result = self._get("scan")
        if "position" in result:
            return {"success": True, **result}
        return None

    def get_status(self) -> Optional[Dict]:
        result = self._get("status")
        if "tankId" in result:
            return result
        return None

    def move(self, direction: str) -> bool:
        return self._post("move", {"direction": direction}).get("success", False)

    def rotate_chassis(self, direction: str) -> bool:
        return self._post("rotate", {"direction": direction}).get("success", False)

    def aim_turret(self, angle: float) -> bool:
        return self._post("turret", {"angle": angle}).get("success", False)

    def fire(self) -> bool:
        return self._post("fire").get("success", False)

    def calculate_angle(self, my_x: float, my_y: float, target_x: float, target_y: float) -> float:
        """Calculate angle from my position to target (0=North, clockwise)."""
        dx = target_x - my_x
        dy = target_y - my_y
        angle_rad = math.atan2(dx, -dy)
        return (math.degrees(angle_rad) + 360) % 360

    def angle_difference(self, angle1: float, angle2: float) -> float:
        """Calculate shortest difference between two angles (-180 to 180)."""
        diff = (angle2 - angle1 + 180) % 360 - 180
        return diff

    def is_stuck(self, current_pos: Dict) -> bool:
        """Check if tank is stuck by looking at position history."""
        self.position_history.append((current_pos["x"], current_pos["y"]))

        if len(self.position_history) < 5:
            return False

        # Check if we've moved significantly in last 5 positions
        positions = list(self.position_history)
        first = positions[0]
        last = positions[-1]
        distance = math.sqrt((last[0] - first[0])**2 + (last[1] - first[1])**2)

        # If moved less than 0.5 cells in 5 ticks, we're stuck
        return distance < 0.5

    def is_near_wall(self, x: float, y: float, margin: float = 2.0) -> Dict[str, bool]:
        """Check which walls are near."""
        return {
            "north": y < margin,
            "south": y > GRID_SIZE - margin,
            "west": x < margin,
            "east": x > GRID_SIZE - margin,
        }

    def get_safe_direction(self, x: float, y: float, chassis_angle: float) -> Optional[str]:
        """Get a safe direction to turn if near walls."""
        walls = self.is_near_wall(x, y)

        # Calculate which direction we're facing
        # 0 = North, 90 = East, 180 = South, 270 = West
        facing_north = 315 <= chassis_angle or chassis_angle < 45
        facing_east = 45 <= chassis_angle < 135
        facing_south = 135 <= chassis_angle < 225
        facing_west = 225 <= chassis_angle < 315

        # If facing a wall, turn away
        if facing_north and walls["north"]:
            return "right" if x < GRID_SIZE / 2 else "left"
        if facing_south and walls["south"]:
            return "right" if x > GRID_SIZE / 2 else "left"
        if facing_east and walls["east"]:
            return "right" if y > GRID_SIZE / 2 else "left"
        if facing_west and walls["west"]:
            return "right" if y < GRID_SIZE / 2 else "left"

        return None

    def pick_patrol_target(self, my_x: float, my_y: float) -> Dict[str, float]:
        """Pick a random target point away from current position and walls."""
        margin = 5
        for _ in range(10):
            tx = random.uniform(margin, GRID_SIZE - margin)
            ty = random.uniform(margin, GRID_SIZE - margin)
            dist = math.sqrt((tx - my_x)**2 + (ty - my_y)**2)
            if dist > 8:  # At least 8 cells away
                return {"x": tx, "y": ty}

        # Fallback: center area
        return {"x": GRID_SIZE / 2, "y": GRID_SIZE / 2}

    def rotate_towards(self, chassis_angle: float, target_angle: float) -> bool:
        """Rotate chassis towards target angle. Returns True if roughly aligned."""
        diff = self.angle_difference(chassis_angle, target_angle)

        if abs(diff) < 15:  # Close enough
            return True

        if diff > 0:
            self.rotate_chassis("right")
        else:
            self.rotate_chassis("left")
        return False


def find_closest_entity(position: Dict, entities: List[Dict], entity_type: str) -> Optional[Dict]:
    my_x, my_y = position["x"], position["y"]
    closest = None
    min_dist = float("inf")

    for entity in entities:
        if entity["type"] != entity_type:
            continue
        dx = entity["x"] - my_x
        dy = entity["y"] - my_y
        dist = math.sqrt(dx*dx + dy*dy)
        if dist < min_dist:
            min_dist = dist
            closest = entity.copy()
            closest["distance"] = dist

    return closest


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)

    api_key = sys.argv[1]
    server_url = sys.argv[2] if len(sys.argv) > 2 else "http://localhost:3001"

    print(f"Tank Bot starting...")
    print(f"Server: {server_url}")
    print(f"API Key: {api_key[:8]}...")

    bot = TankBot(api_key, server_url)

    last_fire_time = 0
    fire_cooldown = 0.4

    print("\nBattle mode! Press Ctrl+C to stop.\n")

    while True:
        try:
            # 1. SCAN
            scan_result = bot.scan()
            if not scan_result:
                print("Tank dead - waiting...")
                time.sleep(1)
                continue

            my_pos = scan_result["position"]
            visible = scan_result.get("visible", [])

            # Get chassis angle from status
            status = bot.get_status()
            chassis_angle = status.get("chassisRotation", 0) if status else 0

            # 2. CHECK IF STUCK
            if bot.is_stuck(my_pos):
                bot.stuck_counter += 1
                if bot.stuck_counter > 3:
                    print("STUCK! Reversing and turning...")
                    bot.move("backward")
                    time.sleep(0.1)
                    bot.rotate_chassis(random.choice(["left", "right"]))
                    time.sleep(0.1)
                    bot.patrol_target = None  # Pick new target
                    bot.stuck_counter = 0
                    continue
            else:
                bot.stuck_counter = 0

            # 3. FIND TARGETS
            enemy = find_closest_entity(my_pos, visible, "tank")
            powerup = find_closest_entity(my_pos, visible, "powerup")

            current_time = time.time()

            if enemy:
                # COMBAT MODE
                target_angle = bot.calculate_angle(my_pos["x"], my_pos["y"], enemy["x"], enemy["y"])
                bot.aim_turret(target_angle)

                if current_time - last_fire_time > fire_cooldown:
                    if bot.fire():
                        print(f"FIRE! Enemy at ({enemy['x']:.0f}, {enemy['y']:.0f}) dist={enemy['distance']:.1f}")
                        last_fire_time = current_time

                # Move towards/away based on distance
                if enemy["distance"] > 6:
                    # Rotate chassis towards enemy and advance
                    if bot.rotate_towards(chassis_angle, target_angle):
                        bot.move("forward")
                elif enemy["distance"] < 3:
                    bot.move("backward")
                else:
                    # Good distance - circle strafe
                    bot.rotate_chassis(random.choice(["left", "right"]))
                    bot.move("forward")

            elif powerup:
                # Go for power-up
                target_angle = bot.calculate_angle(my_pos["x"], my_pos["y"], powerup["x"], powerup["y"])
                bot.aim_turret(target_angle)

                if bot.rotate_towards(chassis_angle, target_angle):
                    bot.move("forward")
                    ptype = powerup.get("data", {}).get("type", "?")
                    print(f"Collecting {ptype}...")

            else:
                # PATROL MODE
                # Check wall avoidance first
                safe_turn = bot.get_safe_direction(my_pos["x"], my_pos["y"], chassis_angle)
                if safe_turn:
                    print(f"Wall ahead! Turning {safe_turn}")
                    bot.rotate_chassis(safe_turn)
                    bot.move("forward")
                else:
                    # Pick or follow patrol target
                    if not bot.patrol_target:
                        bot.patrol_target = bot.pick_patrol_target(my_pos["x"], my_pos["y"])
                        print(f"New patrol target: ({bot.patrol_target['x']:.0f}, {bot.patrol_target['y']:.0f})")

                    # Check if reached target
                    dist_to_target = math.sqrt(
                        (bot.patrol_target["x"] - my_pos["x"])**2 +
                        (bot.patrol_target["y"] - my_pos["y"])**2
                    )

                    if dist_to_target < 3:
                        bot.patrol_target = None  # Pick new target
                    else:
                        # Move towards patrol target
                        target_angle = bot.calculate_angle(
                            my_pos["x"], my_pos["y"],
                            bot.patrol_target["x"], bot.patrol_target["y"]
                        )
                        bot.aim_turret(target_angle)  # Scan ahead

                        if bot.rotate_towards(chassis_angle, target_angle):
                            bot.move("forward")

            time.sleep(0.1)

        except KeyboardInterrupt:
            print("\n\nBot shutting down. GG!")
            break
        except Exception as e:
            print(f"Error: {e}")
            time.sleep(1)


if __name__ == "__main__":
    main()
