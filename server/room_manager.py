import random
import string
from dataclasses import dataclass, field
from typing import Dict, Optional, Tuple


@dataclass
class PlayerSlot:
    id: str
    name: str
    team: str  # "blue" | "red"
    hero_id: str = "kien"
    ready: bool = False
    is_bot: bool = False
    online: bool = True


@dataclass
class Room:
    code: str
    host_id: str
    state: str = "lobby"  # "lobby" | "select" | "playing" | "ended"
    players: Dict[str, PlayerSlot] = field(default_factory=dict)
    engine: object = None
    select_deadline: float = 0.0
    surrender_return_at: float = 0.0
    results_saved: bool = False  # đã lưu kết quả trận vào tài khoản chưa

    def team_count(self, team: str) -> int:
        return sum(1 for p in self.players.values() if p.team == team)

    def start_error(self) -> str:
        """Lý do chưa thể chọn tướng / bắt đầu trận; chuỗi rỗng là được."""
        if not self.team_count("blue") or not self.team_count("red"):
            return "Mỗi đội cần ít nhất 1 người."
        return ""

    def to_dict(self) -> dict:
        return {
            "code": self.code,
            "hostId": self.host_id,
            "state": self.state,
            "players": [
                {
                    "id": p.id,
                    "name": p.name,
                    "team": p.team,
                    "heroId": p.hero_id,
                    "ready": p.ready,
                    "online": p.online,
                }
                for p in self.players.values()
            ],
        }


class RoomManager:
    MAX_PER_TEAM = 5

    def __init__(self):
        self.rooms: Dict[str, Room] = {}
        self.player_room: Dict[str, str] = {}

    def _gen_code(self) -> str:
        chars = string.ascii_uppercase + string.digits
        while True:
            code = "".join(random.choices(chars, k=6))
            if code not in self.rooms:
                return code

    def create_room(self, player_id: str, name: str) -> Room:
        self.leave_room(player_id)
        code = self._gen_code()
        clean_name = (name or "Player").strip()[:16] or "Player"
        room = Room(code=code, host_id=player_id)
        room.players[player_id] = PlayerSlot(id=player_id, name=clean_name, team="blue")
        self.rooms[code] = room
        self.player_room[player_id] = code
        return room

    def join_room(
        self, code: str, player_id: str, name: str, preferred_team: Optional[str] = None
    ) -> Tuple[bool, str]:
        code = (code or "").strip().upper()
        room = self.rooms.get(code)
        if not room:
            return False, "Không tìm thấy phòng với mã này."
        if room.state == "playing":
            return False, "Trận đấu đang diễn ra."
        if len(room.players) >= self.MAX_PER_TEAM * 2:
            return False, "Phòng đã đủ 10/10 người."

        self.leave_room(player_id)
        clean_name = (name or "Player").strip()[:16] or "Player"

        blue_n = room.team_count("blue")
        red_n = room.team_count("red")
        if preferred_team in ("blue", "red") and room.team_count(preferred_team) < self.MAX_PER_TEAM:
            team = preferred_team
        else:
            if blue_n <= red_n and blue_n < self.MAX_PER_TEAM:
                team = "blue"
            elif red_n < self.MAX_PER_TEAM:
                team = "red"
            else:
                team = "blue"

        room.players[player_id] = PlayerSlot(id=player_id, name=clean_name, team=team)
        self.player_room[player_id] = code
        return True, ""

    def switch_team(self, code: str, player_id: str, target_team: str) -> Tuple[bool, str]:
        room = self.rooms.get(code)
        if not room or player_id not in room.players:
            return False, "Không tìm thấy người chơi trong phòng."
        if target_team not in ("blue", "red"):
            return False, "Phe không hợp lệ."
        if room.players[player_id].team == target_team:
            return True, ""
        if room.team_count(target_team) >= self.MAX_PER_TEAM:
            return False, "Phe này đã đủ 5 người."
        room.players[player_id].team = target_team
        room.players[player_id].ready = False
        return True, ""

    def set_hero(self, player_id: str, hero_id: str) -> Optional[Room]:
        code = self.player_room.get(player_id)
        if not code or code not in self.rooms:
            return None
        room = self.rooms[code]
        if player_id in room.players:
            room.players[player_id].hero_id = hero_id
        return room

    def set_ready(self, player_id: str, ready: bool) -> Optional[Room]:
        code = self.player_room.get(player_id)
        if not code or code not in self.rooms:
            return None
        room = self.rooms[code]
        if player_id in room.players:
            room.players[player_id].ready = ready
        return room

    def get_room_by_player(self, player_id: str) -> Optional[Room]:
        code = self.player_room.get(player_id)
        return self.rooms.get(code) if code else None

    def leave_room(self, player_id: str) -> Optional[Room]:
        code = self.player_room.pop(player_id, None)
        if not code:
            return None
        room = self.rooms.get(code)
        if not room:
            return None
        room.players.pop(player_id, None)
        if not room.players:
            self.rooms.pop(code, None)
            return None
        if room.host_id == player_id:
            room.host_id = next(iter(room.players))
        if room.start_error():
            self._team_emptied(room)
        return room

    @staticmethod
    def _team_emptied(room: Room):
        """Một đội vừa hết người: đang đấu thì đội còn lại thắng, đang chọn tướng thì về sảnh."""
        if room.state == "playing" and room.engine and not room.engine.winner:
            room.engine.winner = "blue" if room.team_count("blue") else "red"
            room.engine.end_reason = "team_left"
        elif room.state == "select":
            room.state = "lobby"
            for p in room.players.values():
                p.ready = False

    def list_rooms(self):
        out = []
        for r in self.rooms.values():
            host_slot = r.players.get(r.host_id)
            host = host_slot.name if host_slot else "?"
            out.append({
                "code": r.code,
                "host": host,
                "players": len(r.players),
                "maxPlayers": self.MAX_PER_TEAM * 2,
                "state": r.state,
            })
        return sorted(out, key=lambda x: (x["state"] != "lobby", -x["players"]))
