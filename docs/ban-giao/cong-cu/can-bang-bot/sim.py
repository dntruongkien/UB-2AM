"""Mô phỏng đấu bằng chính GameEngine, bot có độ trễ phản xạ và sai số ngắm."""
import math, random, json, sys, collections
sys.path.insert(0, __import__('os').environ.get('GAME','/tmp/w/cur'))
from server.game_engine import GameEngine, dist
DT = 1/60; THINK = 5            # bot nghĩ mỗi 5 tick (12 lần/giây)
import os; DELAY = float(os.environ.get("DELAY",.17))
AIM = float(os.environ.get("AIMN",.05))
RANGED = {'bach','kai','minh','minh_anh'}
SUP = {'minh','minh_anh'}
CARRY = {'bach','kai'}
FRONT = {'the_anh'} | (set() if not os.environ.get('DANGOLD') else {'dang'})

def add_levels(e, h, lvl):
    tbl = e.config['expTable']
    if lvl > 1: e.grant_exp(h['id'], tbl[lvl-1])
    spend(e, h)
    h['hp'], h['mana'] = h['maxHp'], h['maxMana']

ORDER = {'dang':'EQ','kien':'EQ','bach':'QE','the_anh':'QE','dung':'EQ','minh':'QE','minh_anh':'QE','dat_trinh':'QE','vanh':'QE','kai':'QE'}
def spend(e, h):
    sk = e.config['heroes'][h['heroId']].get('skills') or {}
    if not sk: return
    while h['skillPoints'] > 0:
        o = ORDER.get(h['heroId'], 'QE'); l = h['skillLevels']
        opts = ['R']
        # mỗi chiêu 1 điểm trước, rồi ưu tiên theo ORDER
        opts += [k for k in o if l[k] == 0] + list(o)
        for k in opts:
            if e.upgrade_skill(h['id'], k): break
        else: break

class Bot:
    def __init__(s, e, hid, rng, macro=False):
        s.e, s.id, s.r, s.macro = e, hid, rng, macro
        s.h = e.heroes[hid]; s.hero = s.h['heroId']
        s.hist = collections.defaultdict(lambda: collections.deque(maxlen=8))
        s.strafe = rng.choice([-1, 1]); s.next_strafe = 0; s.recast_at = 0; s.seen = {}
        s.role = 'ranged' if s.hero in RANGED else 'melee'
        s.sk = e.config['heroes'][s.hero].get('skills') or {}
        s.phase = rng.randrange(THINK); s.target = None; s.lastR = -99
    def pos(s, o):
        """vị trí địch theo mắt người chơi (trễ DELAY) + vận tốc ước lượng"""
        q = s.hist[o['id']]
        if not q: return o['x'], o['y'], 0, 0
        t0, x0, y0 = q[0]; t1, x1, y1 = q[-1]
        dt = max(1e-3, t1-t0); vx, vy = (x1-x0)/dt, (y1-y0)/dt
        v = math.hypot(vx, vy)
        if v > 260: vx, vy = vx*200/v, vy*200/v
        k = [p for p in q if p[0] <= s.e.time-DELAY] or [q[0]]
        return k[-1][1], k[-1][2], vx, vy
    def predict(s, o, t):
        x, y, vx, vy = s.pos(o); t += DELAY
        if s.e.time < o['stunUntil'] or s.e.time < o['rootUntil']: return o['x'], o['y']
        return x+vx*t*0.8, y+vy*t*0.8
    def enemies(s):
        e, h = s.e, s.h; out = []
        for o in e.heroes.values():
            if o['team'] != h['team'] and o['alive'] and o.get('prisonId') == h.get('prisonId'):
                if e.time < o['stealthUntil']: continue
                out.append(o)
        return out
    def think(s):
        e, h, r = s.e, s.h, s.r; T = e.time
        for o in e.heroes.values():
            s.hist[o['id']].append((T, o['x'], o['y']))
        if not h['alive']: return
        if h['skillPoints'] > 0: spend(e, h)
        inp = {}
        en = s.enemies()
        blind = T < h['blindUntil']
        al = [a for a in e.heroes.values() if a['team'] == h['team'] and a['alive'] and a.get('prisonId') == h.get('prisonId')]
        near = min(en, key=lambda o: dist(h['x'], h['y'], o['x'], o['y'])) if en else None
        nd = dist(h['x'], h['y'], near['x'], near['y']) if near else 9e9
        if s.macro and (not near or nd > 620) or not near:
            s.lane(inp, en, al) if s.macro else None
            if not s.macro and near is None:  # địch tàng hình: lùi/đi ngang
                s.move(inp, s.strafe*e.nx, s.strafe*e.ny)
            e.set_input(s.id, inp); return
        t = s.pick(en, near, nd); d = dist(h['x'], h['y'], t['x'], t['y'])
        s.target = t
        if T > s.next_strafe:
            s.strafe = -s.strafe if r.random() < .6 else s.strafe; s.next_strafe = T + r.uniform(.25, .8)
        rngA = h['attackRange']
        if T < h['batonUntil']: rngA = h['batonRange']
        if h['kunaiCharges']: rngA = h['kunaiRange'] - 60
        ps = h['kunaiSpeed'] if h['kunaiCharges'] else h['projectileSpeed']
        px, py = s.predict(t, d/ps)
        noise = r.gauss(0, AIM if not blind else .7)
        ang = math.atan2(py-h['y'], px-h['x']) + noise
        inp.update(aimAngle=ang, aimX=px, aimY=py)
        reach = rngA + 25 + t['radius']
        if d <= reach - 5: inp['attack'] = True
        if not blind: s.skills(inp, t, d, near, nd, en, al)
        s.steer(inp, t, d, near, nd, en, al, rngA, blind)
        e.set_input(s.id, inp)
    def pick(s, en, near, nd):
        h = s.h
        def score(o):
            d = dist(h['x'], h['y'], o['x'], o['y'])
            v = d + 160*o['hp']/o['maxHp']
            if s.role == 'melee' and o['heroId'] in CARRY|SUP: v -= 110
            if o['heroId'] in FRONT: v += 60
            if s.role == 'ranged' and d > h['attackRange']+30: v += 250
            if o is s.target: v -= 40
            return v
        return min(en, key=score)
    def move(s, inp, x, y):
        m = math.hypot(x, y)
        if m < 1e-6: return
        a = round(math.atan2(y, x)/(math.pi/4))*(math.pi/4)
        x, y = round(math.cos(a), 2), round(math.sin(a), 2)
        inp['right'], inp['left'], inp['down'], inp['up'] = x > .3, x < -.3, y > .3, y < -.3
    def home(s):
        k = 1 if s.h['team'] == 'blue' else -1
        return -s.e.ux*k, -s.e.uy*k
    def wall(s, vx, vy):
        """đẩy khỏi mép cầu khi lùi"""
        e, h = s.e, s.h
        if h.get('prisonId'):
            p = e.prisons.get(h['prisonId'])
            if p:
                f = p['halfSize']
                return vx-((h['x']-p['cx'])/f)**3*1.6, vy-((h['y']-p['cy'])/f)**3*1.6
            return vx, vy
        ac = (h['x']-e.bridge_start['x'])*e.nx + (h['y']-e.bridge_start['y'])*e.ny
        k = -(ac/e.bridge_half_w)**3*1.6
        return vx+e.nx*k, vy+e.ny*k
    def steer(s, inp, t, d, near, nd, en, al, rngA, blind):
        e, h, r = s.e, s.h, s.r; hpr = h['hp']/h['maxHp']; T = e.time
        ux, uy = (t['x']-h['x'])/max(d, 1), (t['y']-h['y'])/max(d, 1)
        sx, sy = -uy*s.strafe, ux*s.strafe
        ax, ay = (h['x']-near['x'])/max(nd, 1), (h['y']-near['y'])/max(nd, 1)
        hx, hy = s.home()
        meleeThreat = near['heroId'] not in RANGED
        team = len(al) > 1 or len(en) > 1
        if blind: vx, vy = ax+sx, ay+sy
        elif team and hpr < .22 and nd < 420 and len(al) > 1 and T > h['susanooUntil']:
            vx, vy = ax+hx*.8+sx*.3, ay+hy*.8+sy*.3
        elif s.role == 'ranged':
            safe = (rngA*.88 if meleeThreat else rngA*.55) if s.hero in CARRY else (rngA*.8 if meleeThreat else rngA*.6)
            if nd < safe: vx, vy = ax+hx*.35+sx*.45, ay+hy*.35+sy*.45
            elif d > rngA+10: vx, vy = ux+sx*.4, uy+sy*.4
            else: vx, vy = sx, sy
            if s.hero in SUP and team and al:  # hỗ trợ bám đồng minh gần nhất phía trước
                o = [a for a in al if a is not h]
                if o:
                    a = min(o, key=lambda a: a['hp']/a['maxHp']); da = dist(h['x'], h['y'], a['x'], a['y'])
                    if da > 230 and nd > safe: vx += (a['x']-h['x'])/da*.9; vy += (a['y']-h['y'])/da*.9
        else:
            if d > rngA*.75: vx, vy = ux+sx*.35, uy+sy*.35
            elif d < 55: vx, vy = sx-ux*.3, sy-uy*.3
            else: vx, vy = ux*.25+sx, uy*.25+sy
        if s.macro and not h.get('prisonId') and t['hp']/t['maxHp'] > .3:  # không lao vào trụ khi chưa có lính che
            for st in e.structures.values():
                if st['team'] != h['team'] and st['hp'] > 0 and st['damage'] > 0:
                    q = dist(h['x'], h['y'], st['x'], st['y'])
                    if q < st['range']+45 and not any(m['team'] == h['team'] and dist(m['x'], m['y'], st['x'], st['y']) < st['range'] for m in e.minions.values()):
                        vx, vy = hx, hy; break
        vx, vy = s.wall(vx, vy); s.move(inp, vx, vy)
        # Tốc biến
        if h['cdFlash'] <= 0 and T >= h['rootUntil'] and not inp.get('attackSkill'):
            if s.role == 'ranged' and meleeThreat and nd < 150 and hpr < .55:
                fx, fy = s.wall(ax+hx*.4, ay+hy*.4); inp['aimAngle'] = math.atan2(fy, fx); inp['flash'] = True; inp.pop('attack', None)
                for k in ('skillQ', 'skillE', 'skillR'): inp.pop(k, None)
            elif s.role == 'melee' and 230 < d < 400 and t['hp']/t['maxHp'] < .5 and hpr > .3:
                inp['flash'] = True
    # ---------------------------------------------------------------- chiêu
    def ready(s, k): return s.h['skillLevels'][k] > 0 and s.h['cd'+k] <= 0 and s.h['mana'] >= s.sk[k]['mana']
    def aim(s, inp, x, y, n=1.0):
        h = s.h; a = math.atan2(y-h['y'], x-h['x']) + s.r.gauss(0, AIM*n); d = dist(h['x'], h['y'], x, y)
        inp['aimAngle'] = a; inp['aimX'] = h['x']+math.cos(a)*d; inp['aimY'] = h['y']+math.sin(a)*d
    def skills(s, inp, t, d, near, nd, en, al):
        f = getattr(s, 'sk_'+s.hero, None)
        if f and s.sk and s.r.random() < .55: f(inp, t, d, near, nd, en, al)   # ~0.15s trễ thêm ngẫu nhiên
    def sk_kien(s, inp, t, d, near, nd, en, al):
        h, T = s.h, s.e.time
        if h['counterTarget'] and T < h['counterUntil']: inp['skillQ'] = True; return
        if h['indraReady'] and T < h['susanooUntil']:
            left = h['susanooUntil']-T
            if d < 470 and (T < t['stunUntil'] or T < t['slowUntil'] or left < 4):
                s.aim(inp, *s.predict(t, .8)); inp['skillR'] = True; return
        elif s.ready('R') and sum(dist(h['x'], h['y'], o['x'], o['y']) < 195 for o in en): inp['skillR'] = True; return
        if s.ready('E') and T > h['chidoriChargeUntil'] and d < 300: s.aim(inp, *s.predict(t, .5)); inp['skillE'] = True; return
        if h['chidoriChargeUntil'] > T: s.aim(inp, *s.predict(t, .1)); return
        if s.ready('Q') and not h['qPendingCd'] and nd < near['attackRange']+60: inp['skillQ'] = True
    def sk_bach(s, inp, t, d, near, nd, en, al):
        h, T = s.h, s.e.time; mt = near['heroId'] not in RANGED
        if T < h['windUntil'] and T >= h['windPrepUntil']:
            if (mt and nd < 230) or h['windUntil']-T < .5:
                ax, ay = (h['x']-near['x']), (h['y']-near['y']); hx, hy = s.home(); m = max(nd, 1)
                vx, vy = s.wall(ax/m+hx*.4, ay/m+hy*.4); inp['aimAngle'] = math.atan2(vy, vx); inp['skillE'] = True; inp.pop('attack', None); return
        if s.ready('E') and T >= h['windUntil'] and mt and nd < 330: inp['skillE'] = True; return
        if s.ready('R') and not h['kunaiCharges'] and d < 560: inp['skillR'] = True; return
        if s.ready('Q') and d < 440: s.aim(inp, *s.predict(t, d/620+.3)); inp['skillQ'] = True
    def sk_dang(s, inp, t, d, near, nd, en, al):
        h, T = s.h, s.e.time
        if h['dangRStage'] or h['dangDashUntil']: return
        tn = [o for o in en if o['tauntBy'] == h['id'] and T < o['tauntUntil']-.1 and dist(h['x'], h['y'], o['x'], o['y']) < 250]
        if tn and s.ready('E'):
            o = min(tn, key=lambda o: o['hp']); s.aim(inp, o['x'], o['y']); inp['skillE'] = True; return
        if s.ready('Q') and nd < 175 and T > near['stunUntil']: inp['skillQ'] = True; return
        rng = s.sk['R']['range']; er = s.sk['E']['range']; soft = t['heroId'] in RANGED
        if s.ready('E') and 140 < d < er+25 and (soft or h['cdQ'] > 2): s.aim(inp, *s.predict(t, .12)); inp['skillE'] = True; return
        if s.ready('R') and d < rng and T > t['stunUntil']-.2 and (h['rage'] > 45 or T < h['bloodUntil'] or t['hp']/t['maxHp'] < .5 or soft and d > 120): s.aim(inp, t['x'], t['y']); inp['skillR'] = True
    def sk_the_anh(s, inp, t, d, near, nd, en, al):
        h, T = s.h, s.e.time
        if T < h['shRideUntil']: return
        cnt = sum(dist(h['x'], h['y'], o['x'], o['y']) < 105 for o in en)
        if s.ready('R') and cnt and (T < h['benchBuffUntil']-1 or T < t['slowUntil'] or T < t['stunUntil']+.1 or t['heroId'] not in RANGED):
            hx, hy = s.home(); inp['aimAngle'] = math.atan2(hy, hx); inp['aimX'], inp['aimY'] = h['x']+hx*200, h['y']+hy*200; inp['skillR'] = True; return
        if h['rChargeUntil'] > T:
            hx, hy = s.home(); inp['aimX'], inp['aimY'] = h['x']+hx*200, h['y']+hy*200; return
        if s.ready('Q') and nd < 420 and T > h['benchBuffUntil']: inp['skillQ'] = True; return
        if s.ready('E') and 110 < d < 520: inp['skillE'] = True
    def sk_dung(s, inp, t, d, near, nd, en, al):
        h, T = s.h, s.e.time
        if s.ready('R') and d < 380 and h['hp']/h['maxHp'] < .45 and not h.get('prisonId'): s.aim(inp, *s.predict(t, d/760)); inp['skillR'] = True; return
        if s.ready('E') and 120 < d < 350: s.aim(inp, *s.predict(t, .3+.3*d/360)); inp['skillE'] = True; return
        if s.ready('Q') and d < 170: inp['skillQ'] = True
    def sk_minh(s, inp, t, d, near, nd, en, al):
        h, T = s.h, s.e.time; low = min(al, key=lambda a: a['hp']/a['maxHp']); lr = low['hp']/low['maxHp']
        inA = [a for a in al if dist(a['x'], a['y'], h['x'], h['y']) < 170]
        if s.ready('R') and any(a['hp']/a['maxHp'] < .6 for a in inA) and T > h['minhAuraUntil']: inp['skillR'] = True; return
        if s.ready('E') and lr < .55:
            if low is h:
                m = max(nd, 1); hx, hy = s.home(); vx, vy = s.wall((h['x']-near['x'])/m+hx*.4, (h['y']-near['y'])/m+hy*.4); m = math.hypot(vx, vy) or 1
                s.aim(inp, h['x']+vx/m*260, h['y']+vy/m*260); inp['skillE'] = True; return
            if dist(low['x'], low['y'], h['x'], h['y']) < 470: s.aim(inp, low['x'], low['y']); inp['skillE'] = True; return
        if s.ready('Q'):
            dl = dist(low['x'], low['y'], h['x'], h['y'])
            if low is not h and lr < .65 and dl < 600: s.aim(inp, *s.predict(low, dl/400)); inp['skillQ'] = True; return
            if d < 480: s.aim(inp, *s.predict(t, d/400)); inp['skillQ'] = True
    def sk_minh_anh(s, inp, t, d, near, nd, en, al):
        h, T = s.h, s.e.time
        rooted = [o for o in en if T < o['rootUntil']]
        cl = max(en, key=lambda o: sum(dist(o['x'], o['y'], q['x'], q['y']) < 200 for q in en)); n = sum(dist(cl['x'], cl['y'], q['x'], q['y']) < 200 for q in en)
        if s.ready('R') and T > h['maZoneUntil']:
            if rooted and dist(rooted[0]['x'], rooted[0]['y'], h['x'], h['y']) < 640: s.aim(inp, rooted[0]['x'], rooted[0]['y']); inp['skillR'] = True; return
            if n >= 2 and dist(cl['x'], cl['y'], h['x'], h['y']) < 600 and nd > 200: s.aim(inp, *s.predict(cl, .3)); inp['skillR'] = True; return
        if s.ready('Q') and d < 500: s.aim(inp, *s.predict(t, .55)); inp['skillQ'] = True; return
        if s.ready('E') and nd < 215 and T >= near['rootUntil']: s.aim(inp, *s.predict(near, .05)); inp['skillE'] = True
    def sk_dat_trinh(s, inp, t, d, near, nd, en, al):
        h, T = s.h, s.e.time
        if T < h['eightBallUntil']:
            b = next((p for p in s.e.projectiles if p.get('kind') == 'eight_ball' and p['ownerId'] == h['id']), None)
            if b and (dist(b['x'], b['y'], t['x'], t['y']) < 58 or h['eightBallUntil']-T < .25 and dist(b['x'], b['y'], t['x'], t['y']) < d): inp['skillE'] = True; return
        elif s.ready('E') and d < 500: s.aim(inp, *s.predict(t, d/380)); inp['skillE'] = True; return
        if h['cueFormNext'] >= 2 and T < h['cueFormUntil']:
            if T >= h['cueFormLock'] and d < (250 if h['cueFormNext'] == 2 else 290):
                s.aim(inp, *s.predict(t, .02 if h['cueFormNext'] == 2 else .3+d/520)); inp['skillR'] = True; return
        elif s.ready('R') and d < 215: s.aim(inp, *s.predict(t, 0)); inp['skillR'] = True; return
        if s.ready('Q') and nd < 150: inp['skillQ'] = True
    def sk_vanh(s, inp, t, d, near, nd, en, al):
        h, T = s.h, s.e.time
        if T < h['catUntil']:  # quay về mèo khi yếu máu, bị đông vây hoặc đã cào xong mà mục tiêu chạy mất
            many = sum(dist(h['x'], h['y'], o['x'], o['y']) < 260 for o in en) > sum(dist(h['x'], h['y'], a['x'], a['y']) < 350 for a in al)
            safe = dist(near['x'], near['y'], h['catX'], h['catY']) > nd+60
            if safe and T > h['datDashUntil'] and (h['hp']/h['maxHp'] < .35 or many and h['cdQ'] > 0 and h['hp']/h['maxHp'] < .6): inp['skillE'] = True; return
        elif s.ready('E') and 150 < d < 330: s.aim(inp, *s.predict(t, .1)); inp['skillE'] = True; return
        if s.ready('R') and T > h['frenzyUntil'] and d < 260: inp['skillR'] = True; return
        if s.ready('Q') and d < 195: inp['skillQ'] = True
    def sk_kai(s, inp, t, d, near, nd, en, al):
        h, T = s.h, s.e.time; mt = near['heroId'] not in RANGED
        if s.ready('E') and T > h['tripleUntil'] and (mt and nd < 220 or t['hp']/t['maxHp'] < .4 and d < 330):
            if mt and nd < 220:
                hx, hy = s.home(); m = max(nd, 1); vx, vy = s.wall((h['x']-near['x'])/m+hx*.4, (h['y']-near['y'])/m+hy*.4)
                inp['aimAngle'] = math.atan2(vy, vx); inp.pop('attack', None)
            inp['skillE'] = True; return
        if s.ready('R') and d < 480 and t['hp']/t['maxHp'] < (.75 if len(al) > 1 else .65): s.aim(inp, t['x'], t['y'], 0); inp['skillR'] = True; return
        if s.ready('Q') and d < 470: s.aim(inp, *s.predict(t, d/760+.3)); inp['skillQ'] = True
    # ---------------------------------------------------------------- đi đường (trận đầy đủ)
    def lane(s, inp, en, al):
        e, h = s.e, s.h; k = 1 if h['team'] == 'blue' else -1
        al_ = lambda o: ((o['x']-e.bridge_start['x'])*e.ux+(o['y']-e.bridge_start['y'])*e.uy)*k
        me = al_(h); lines = [m for m in e.minions.values() if m['team'] == h['team']]
        front = max((al_(m) for m in lines), default=-9e9)
        T = e.time; tgt = None; rngA = h['attackRange']
        cand = [m for m in e.minions.values() if m['team'] != h['team'] and dist(h['x'], h['y'], m['x'], m['y']) < 560]
        sts = [st for st in e.structures.values() if st['team'] != h['team'] and e._is_structure_vulnerable(st)]
        st = min(sts, key=lambda q: dist(h['x'], h['y'], q['x'], q['y'])) if sts else None
        if h['hp']/h['maxHp'] < .3 and T > h['shieldUntil']: # về bệ hồi máu / hộp máu
            hx, hy = s.home(); s.move(inp, *s.wall(hx, hy)); return
        cover = st and any(m for m in lines if dist(m['x'], m['y'], st['x'], st['y']) < max(st['range'], 100)+30)
        if cand: tgt = min(cand, key=lambda m: m['hp']+dist(h['x'], h['y'], m['x'], m['y'])*.5)
        elif st and (cover or st['range'] == 0): tgt = st
        if tgt:
            d = dist(h['x'], h['y'], tgt['x'], tgt['y']); a = math.atan2(tgt['y']-h['y'], tgt['x']-h['x'])
            inp.update(aimAngle=a+s.r.gauss(0, .03), aimX=tgt['x'], aimY=tgt['y'])
            R = rngA+15+tgt['radius']
            if d < R: inp['attack'] = True
            else:
                danger = st and not cover and dist(h['x'], h['y'], st['x'], st['y']) < st['range']+60
                if danger: hx, hy = s.home(); s.move(inp, hx, hy)
                else: s.move(inp, *s.wall(math.cos(a), math.sin(a)))
            if tgt is not st and h['mana']/h['maxMana'] > .75 and len(cand) >= 3 and d < 200:
                for q in ('Q', 'E'):
                    if s.hero in ('dat_trinh', 'kien', 'minh_anh') and s.sk and s.ready(q) and s.r.random() < .1: inp['skill'+q] = True; break
            return
        goal = front-40 if front > 0 else 700
        if s.hero not in FRONT and s.role == 'ranged': goal -= 90
        if st: goal = min(goal, al_(st)-st['range']-110) if not cover else goal
        if me < goal-20: s.move(inp, *s.wall(e.ux*k, e.uy*k))
        elif me > goal+60: s.move(inp, *s.wall(-e.ux*k, -e.uy*k))

def run(e, bots, tmax, stop):
    n = 0
    while e.time < tmax and not e.winner:
        for i, b in enumerate(bots):
            if (n+b.phase) % THINK == 0: b.think()
        e.step(DT); n += 1
        if n % 10 == 0:
            e.effects.clear()
            if stop and stop(): break

def arena(cfg, specs, lvl, rng):
    random.seed(rng.random())
    e = GameEngine(specs, cfg)
    e._next_wave_time = 1e9; e._next_passive_exp = 1e9
    for r in e.relics: r['active'] = False; r['timer'] = 1e9
    for st in e.structures.values(): st['damage'] = 0; st['range'] = 0
    for h in e.heroes.values(): add_levels(e, h, lvl)
    for h in e.heroes.values(): h['cdFlash'] = 0
    return e

def outcome(e):
    a = {t: sum(h['hp']/h['maxHp'] for h in e.heroes.values() if h['team'] == t and h['deaths'] == 0) for t in ('blue', 'red')}
    if abs(a['blue']-a['red']) < 1e-9: return .5
    return 1. if a['blue'] > a['red'] else 0.

def duel(cfg, a, b, lvl, d0, seed, tmax=45, flash=False):
    rng = random.Random(seed)
    e = arena(cfg, [{'id': 'A', 'name': 'A', 'team': 'blue', 'hero_id': a}, {'id': 'B', 'name': 'B', 'team': 'red', 'hero_id': b}], lvl, rng)
    A, B = e.heroes['A'], e.heroes['B']; mx, my = 1800, 1400
    A['x'], A['y'] = mx-e.ux*d0/2, my-e.uy*d0/2; B['x'], B['y'] = mx+e.ux*d0/2, my+e.uy*d0/2
    if not flash: A['cdFlash'] = B['cdFlash'] = 1e9
    run(e, [Bot(e, 'A', rng), Bot(e, 'B', rng)], tmax, lambda: A['deaths'] or B['deaths'])
    return outcome(e), e.time

def team(cfg, X, Y, lvl, seed, tmax=60):
    rng = random.Random(seed)
    sp = [{'id': f'b{i}', 'name': 'b', 'team': 'blue', 'hero_id': c} for i, c in enumerate(X)]+[{'id': f'r{i}', 'name': 'r', 'team': 'red', 'hero_id': c} for i, c in enumerate(Y)]
    e = arena(cfg, sp, lvl, rng); H = list(e.heroes.values())
    for k, T in ((-1, 'blue'), (1, 'red')):
        hs = [h for h in H if h['team'] == T]; rng.shuffle(hs)
        for i, h in enumerate(hs):
            back = 420 if h['heroId'] in RANGED else 290
            off = (i-(len(hs)-1)/2)*90
            h['x'], h['y'] = 1800+k*e.ux*back+e.nx*off, 1400+k*e.uy*back+e.ny*off
    # người đã chết không hồi sinh trong giao tranh
    dmg = collections.Counter(); 
    def stop():
        for h in H:
            if not h['alive']: h['respawnTimer'] = 1e9
        return any(all(not h['alive'] for h in H if h['team'] == t) for t in ('blue', 'red'))
    run(e, [Bot(e, h['id'], rng) for h in H], tmax, stop)
    return outcome(e), e.time

def match(cfg, X, Y, seed, tmax=1500):
    rng = random.Random(seed); random.seed(seed)
    sp = [{'id': f'b{i}', 'name': 'b', 'team': 'blue', 'hero_id': c} for i, c in enumerate(X)]+[{'id': f'r{i}', 'name': 'r', 'team': 'red', 'hero_id': c} for i, c in enumerate(Y)]
    e = GameEngine(sp, cfg); H = list(e.heroes.values())
    lv = {}
    def stop():
        m = int(e.time//60)
        if m not in lv: lv[m] = sum(h['level'] for h in H)/len(H)
    run(e, [Bot(e, h['id'], rng, True) for h in H], tmax, stop)
    if e.winner: w = 1. if e.winner == 'blue' else 0.
    else:
        s = {t: sum(st['hp'] for st in e.structures.values() if st['team'] == t) for t in ('blue', 'red')}; w = .5 if s['blue'] == s['red'] else float(s['blue'] > s['red'])
    return w, e.time, {h['id']: (h['heroId'], h['kills'], h['deaths'], h['assists'], h['level']) for h in H}, lv
