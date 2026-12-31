// Cho máy đấu máy thật nhanh để đo cân bằng. Gọi từ console của trang game:
// const M = await import('./js/do-luong.js'); M.measure({ size: 3, level: 1 }); M.shotTable()
import { Match, STEP } from './sim.js';
import { think } from './ai.js';

export function measure({ size = 1, level = 1, games = 6, target = 11, maxMin = 12, levels = null } = {}) {
  const t = { games: 0, secs: 0, cap: 0, pts: 0, fga: 0, fgm: 0, two: [0, 0], mid: [0, 0], lay: [0, 0], dunk: [0, 0], oop: 0, blk: 0, stl: 0, ankle: 0, clock: 0, out: 0, reb: 0, oreb: 0, ast: 0, pass: 0, move: 0, grades: {}, bad: 0, win: [0, 0] };
  for (let g = 0; g < games; g++) {
    const m = new Match({ size, target, think, level }); m.levels = levels; let last = null, grade = null;
    const end = maxMin * 60;
    while (m.state !== 'over' && m.time < end) {
      m.step(STEP);
      for (const p of m.players) if (!Number.isFinite(p.x + p.z + p.y + p.vx + m.ball.x + m.ball.y)) { t.bad++; m.time = end; }
      for (const e of m.events) {
        if (e.k === 'shoot') { last = e.lay ? t.lay : e.two ? t.two : t.mid; last[1]++; if (!e.lay) { grade = t.grades[e.grade] ||= [0, 0]; grade[1]++; } else grade = null; }
        if (e.k === 'dunk') { last = t.dunk; grade = null; last[1]++; if (e.oop) t.oop++; }
        if (e.k === 'score' && last) { last[0]++; if (grade) grade[0]++; }
        if (e.k === 'block') t.blk++; if (e.k === 'steal' || e.k === 'poke') t.stl++;
        if (e.k === 'ankle') t.ankle++; if (e.k === 'pass') t.pass++; if (e.k === 'move') t.move++;
        if (e.k === 'dead') t[e.why]++; if (e.k === 'reb') { t.reb++; if (e.off) t.oreb++; }
      }
      m.events.length = 0;
    }
    t.games++; t.secs += m.time; if (m.winner < 0) t.cap++; else t.win[m.winner]++; t.pts += m.score[0] + m.score[1];
    for (const p of m.players) { t.fga += p.stat.fga; t.fgm += p.stat.fgm; t.ast += p.stat.ast; }
  }
  t.minPerGame = +(t.secs / t.games / 60).toFixed(2); t.fg = +(t.fgm / t.fga).toFixed(2);
  return t;
}

/** Tỉ lệ vào rổ khi ném hoàn toàn trống / bị kèm sát, theo độ lệch nhịp. */
export function shotTable({ dist = 7, near = 99, n = 300, act = 'shot', errs = [0, 0.05, 0.09, 0.15, -0.05, -0.09], up = false } = {}) {
  const out = {};
  for (const err of errs) {
    let ok = 0;
    for (let i = 0; i < n; i++) {
      const m = new Match({ size: 1 }), p = m.players[0], o = m.players[1], a = (Math.random() - 0.5) * 2;
      m.state = 'live'; m.offense = 0; m.cleared = true; Object.assign(m.ball, { state: 'held', holder: 0 });
      Object.assign(p, { x: Math.sin(a) * dist, z: Math.cos(a) * dist, act, y: act === 'layup' ? 0.75 : 0.55, t: 0.46, moving: 0, st: 100 }); p.face = Math.atan2(p.x, p.z);
      Object.assign(o, near > 20 ? { x: 7, z: 9 } : { x: Math.sin(a) * (dist - near), z: Math.cos(a) * (dist - near), y: up ? 0.6 : 0 }); o.face = p.face + Math.PI;
      Object.assign(m.ball, m.handAt(p)); m.release(p, err); o.x = 7; o.z = 9; o.y = 0; p.act = ''; p.x = -7; p.z = 9;
      for (let k = 0; k < 240 && m.state === 'live' && !(m.ball.y < 1.5); k++) m.physics(STEP);
      if (m.score[0]) ok++;
    }
    out[err] = Math.round(ok / n * 100);
  }
  return out;
}
