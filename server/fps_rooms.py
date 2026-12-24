"""Phòng đấu cho chế độ Valorant (UB Tactical): tạo phòng, vào phòng bằng mã,
chia 2 đội, chọn nhân vật (chỉ lấy ngoại hình), rồi đấu Đặt bom / Gỡ bom
trên map THPT Uông Bí. Đội nào thắng 8 hiệp trước thì thắng trận.
"""
import random
import string

from server.fps_match import FpsMatch, MAX_TEAM

SELECT_TIME = 30.0
WIN_ROUNDS = 8
HALF_ROUNDS = 7  # đổi phe sau hiệp 7
MATCH_MAP = "campus"


class FpsRoom:
    def __init__(self, code: str, host: str):
        self.code = code
        self.host = host
        self.members = {}  # pid -> {"name", "squad", "hero", "locked", "online"}
        self.order = []
        self.state = "lobby"  # lobby | select | playing
        self.select_end = 0.0
        self.match = None
        self.started_at = 0.0  # lúc vào trận, để tính trận dài bao lâu
        self.last_result = None

    def squad_count(self, squad: int) -> int:
        return sum(1 for m in self.members.values() if m["squad"] == squad)


class FpsRooms:
    def __init__(self, hero_ids):
        self.hero_ids = list(hero_ids)
        self.rooms = {}
        self.by_player = {}

    # ------------------------------------------------------------------ tra cứu
    def room_of(self, pid: str):
        code = self.by_player.get(pid)
        return self.rooms.get(code) if code else None

    def _new_code(self) -> str:
        while True:
            code = "".join(random.choices(string.ascii_uppercase.replace("O", "").replace("I", "") + "23456789", k=5))
            if code not in self.rooms:
                return code

    def list_rooms(self):
        out = []
        for r in self.rooms.values():
            host = r.members.get(r.host, {}).get("name", "?")
            out.append({"code": r.code, "host": host, "players": len(r.members), "state": r.state,
                        "score": dict(r.match.score) if r.match else None})
        return sorted(out, key=lambda x: (x["state"] != "lobby", -x["players"]))

    # ------------------------------------------------------------------ vào / ra
    def create(self, pid: str, name: str):
        if self.room_of(pid):
            raise ValueError("Bạn đang ở trong một phòng khác.")
        room = FpsRoom(self._new_code(), pid)
        self.rooms[room.code] = room
        self._add(room, pid, name)
        return room

    def join(self, pid: str, name: str, code: str):
        code = (code or "").strip().upper()
        room = self.rooms.get(code)
        if not room:
            raise ValueError("Không tìm thấy phòng với mã này.")
        cur = self.room_of(pid)
        if cur is room:
            return room
        if cur:
            raise ValueError("Bạn đang ở trong một phòng khác.")
        if room.state != "lobby":
            raise ValueError("Phòng đang chọn nhân vật hoặc đang đấu, hãy chờ hết trận.")
        if len(room.members) >= MAX_TEAM * 2:
            raise ValueError("Phòng đã đủ 10 người.")
        self._add(room, pid, name)
        return room

    def _add(self, room, pid, name):
        squad = 1 if room.squad_count(1) <= room.squad_count(2) else 2
        room.members[pid] = {"name": name, "squad": squad, "hero": None, "locked": False, "online": True}
        room.order.append(pid)
        self.by_player[pid] = room.code

    def leave(self, pid: str, now: float):
        """Trả về (phòng, sự kiện trận) — phòng None nếu đã bị xoá."""
        room = self.room_of(pid)
        if not room:
            return None, []
        self.by_player.pop(pid, None)
        room.members.pop(pid, None)
        if pid in room.order:
            room.order.remove(pid)
        events = []
        if room.match and pid in room.match.players:
            events = room.match.leave(pid, now)
        if not room.members:
            self.rooms.pop(room.code, None)
            return None, events
        if room.host == pid:
            room.host = room.order[0]
        if room.state == "select" and (not room.squad_count(1) or not room.squad_count(2)):
            room.state = "lobby"
            for m in room.members.values():
                m["hero"], m["locked"] = None, False
        return room, events

    def set_online(self, pid: str, online: bool, now: float):
        """Rớt mạng (chỗ vẫn được giữ) hoặc đã vào lại. Trả về (phòng, sự kiện trận)."""
        room = self.room_of(pid)
        if not room:
            return None, []
        room.members[pid]["online"] = online
        return room, room.match.set_online(pid, online) if room.match else []

    def rename(self, pid: str, name: str):
        room = self.room_of(pid)
        if room and pid in room.members:
            room.members[pid]["name"] = name

    # ------------------------------------------------------------------ sảnh phòng
    def set_team(self, pid: str, squad: int):
        room = self.room_of(pid)
        if not room or room.state != "lobby":
            return "Chỉ đổi đội được khi đang ở sảnh phòng."
        if squad not in (1, 2):
            return "Đội không hợp lệ."
        if room.members[pid]["squad"] == squad:
            return None
        if room.squad_count(squad) >= MAX_TEAM:
            return "Đội đó đã đủ 5 người."
        room.members[pid]["squad"] = squad
        return None

    def start(self, pid: str, now: float):
        room = self.room_of(pid)
        if not room:
            return "Bạn chưa ở trong phòng."
        if room.host != pid:
            return "Chỉ chủ phòng mới được bắt đầu."
        if room.state != "lobby":
            return None
        if not room.squad_count(1) or not room.squad_count(2):
            return "Mỗi đội cần ít nhất 1 người."
        room.state = "select"
        room.select_end = now + SELECT_TIME
        room.last_result = None
        for m in room.members.values():
            m["hero"], m["locked"] = None, False
        return None

    def pick(self, pid: str, hero: str):
        room = self.room_of(pid)
        if not room or room.state != "select":
            return "Chưa tới lượt chọn nhân vật."
        me = room.members[pid]
        if me["locked"]:
            return "Bạn đã khoá nhân vật."
        if hero not in self.hero_ids:
            return "Nhân vật không hợp lệ."
        for opid, m in room.members.items():
            if opid != pid and m["squad"] == me["squad"] and m["hero"] == hero:
                return "Đồng đội đã chọn nhân vật này."
        me["hero"] = hero
        return None

    def lock(self, pid: str, now: float):
        room = self.room_of(pid)
        if not room or room.state != "select":
            return "Chưa tới lượt chọn nhân vật.", []
        me = room.members[pid]
        if not me["hero"]:
            return "Hãy chọn một nhân vật trước.", []
        me["locked"] = True
        if all(m["locked"] for m in room.members.values()):
            return None, self._begin_match(room, now)
        return None, []

    def _begin_match(self, room, now):
        # Ai chưa chọn thì được chọn ngẫu nhiên (không trùng đồng đội)
        for squad in (1, 2):
            taken = {m["hero"] for m in room.members.values() if m["squad"] == squad and m["hero"]}
            for m in room.members.values():
                if m["squad"] == squad and not m["hero"]:
                    free = [h for h in self.hero_ids if h not in taken] or self.hero_ids
                    m["hero"] = random.choice(free)
                    taken.add(m["hero"])
                m["locked"] = True
        room.state = "playing"
        room.started_at = now
        room.match = FpsMatch(now, MATCH_MAP, win_rounds=WIN_ROUNDS, half_rounds=HALF_ROUNDS, warmup=False)
        for pid in room.order:
            m = room.members[pid]
            room.match.join(pid, m["name"], now, squad=m["squad"], hero=m["hero"])
            room.match.players[pid]["online"] = m["online"]
        return room.match.start(now)

    # ------------------------------------------------------------------ vòng lặp
    def tick(self, now: float, dt: float):
        """Trả về [(phòng, sự kiện trận, phòng_đổi_trạng_thái)]."""
        out = []
        for room in list(self.rooms.values()):
            changed = False
            events = []
            if room.state == "select" and now >= room.select_end:
                events = self._begin_match(room, now)
                changed = True
            elif room.state == "playing" and room.match:
                events = room.match.tick(now, dt)
                m = room.match
                if m.phase == "gameover" and now >= m.phase_end:
                    room.last_result = {**(m.result or {}), "players": [
                        {"name": p["name"], "squad": p["squad"], "hero": p.get("hero"), "kills": p["kills"], "deaths": p["deaths"]}
                        for p in m.players.values()]}
                    room.match = None
                    room.state = "lobby"
                    for mem in room.members.values():
                        mem["hero"], mem["locked"] = None, False
                    changed = True
            if events or changed:
                out.append((room, events, changed))
        return out

    # ------------------------------------------------------------------ trạng thái gửi client
    def room_state(self, room, now: float):
        return {
            "code": room.code, "host": room.host, "state": room.state,
            "selectLeft": round(max(0.0, room.select_end - now), 1) if room.state == "select" else 0,
            "members": [{"id": pid, **room.members[pid]} for pid in room.order if pid in room.members],
            "heroes": self.hero_ids, "winRounds": WIN_ROUNDS, "map": MATCH_MAP,
            "lastResult": room.last_result,
        }
