import { InputHandler } from './input.js';
import { GameRenderer } from './renderer.js';
import { SoundFX } from './audio.js';

const screens = {
  home: document.getElementById('screen-home'),
  lobby: document.getElementById('screen-lobby'),
  select: document.getElementById('screen-select'),
  game: document.getElementById('screen-game'),
};

function showScreen(name) {
  Object.entries(screens).forEach(([k, el]) => {
    el.classList.toggle('active', k === name);
  });
}

let ws = null;
let myId = null;
let config = null;
let currentRoom = null;
let prevSnap = null;
let currSnap = null;
let lastSnapTime = 0;
let lastLevel = 1;
let lastAttackTime = 0;

const canvas = document.getElementById('game-canvas');
const sound = new SoundFX();
const input = new InputHandler(canvas);
let renderer = null;

async function init() {
  const res = await fetch('/shared/game_config.json');
  config = await res.json();
  renderer = new GameRenderer(canvas, config);
  renderer.resize();
  window.addEventListener('resize', () => renderer.resize());

  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get('room');
  if (urlRoom) {
    document.getElementById('room-code-input').value = urlRoom.toUpperCase();
  }

  connectWS();
  bindUI();
  requestAnimationFrame(renderLoop);
}

function connectWS() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}/ws`);
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'welcome') {
      myId = msg.playerId;
    } else if (msg.type === 'error') {
      document.getElementById('home-error').textContent = msg.message;
    } else if (msg.type === 'room_state') {
      handleRoomState(msg.room);
    } else if (msg.type === 'chat') {
      appendChat(msg);
    } else if (msg.type === 'state') {
      prevSnap = currSnap;
      currSnap = msg.state;
      lastSnapTime = performance.now();
    }
  };
}

function send(payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function bindUI() {
  document.getElementById('btn-create-room').onclick = () => {
    document.getElementById('home-error').textContent = '';
    const name = document.getElementById('player-name').value;
    send({ type: 'create_room', name });
  };
  document.getElementById('btn-join-room').onclick = () => {
    document.getElementById('home-error').textContent = '';
    const name = document.getElementById('player-name').value;
    const code = document.getElementById('room-code-input').value;
    send({ type: 'join_room', code, name });
  };
  document.getElementById('btn-copy-link').onclick = () => {
    if (!currentRoom) return;
    const url = `${location.origin}/?room=${currentRoom.code}`;
    navigator.clipboard.writeText(url).catch(() => {});
    const btn = document.getElementById('btn-copy-link');
    btn.textContent = 'Đã copy link!';
    setTimeout(() => (btn.textContent = 'Copy link mời'), 1500);
  };
  document.getElementById('btn-join-blue').onclick = () => send({ type: 'switch_team', team: 'blue' });
  document.getElementById('btn-join-red').onclick = () => send({ type: 'switch_team', team: 'red' });
  document.getElementById('btn-goto-select').onclick = () => send({ type: 'goto_select' });
  document.getElementById('btn-ready').onclick = () => {
    const me = currentRoom?.players.find((p) => p.id === myId);
    send({ type: 'set_ready', ready: !(me && me.ready) });
  };
  document.getElementById('btn-start-match').onclick = () => send({ type: 'start_match' });
  document.getElementById('btn-back-lobby').onclick = () => send({ type: 'back_to_lobby' });

  const sendChat = () => {
    const inp = document.getElementById('lobby-chat-input');
    if (inp.value.trim()) {
      send({ type: 'chat', text: inp.value.trim() });
      inp.value = '';
    }
  };
  document.getElementById('btn-lobby-send').onclick = sendChat;
  document.getElementById('lobby-chat-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendChat();
  });

  document.getElementById('btn-mute').onclick = () => {
    const muted = sound.toggleMute();
    document.getElementById('btn-mute').textContent = muted ? '🔇' : '🔊';
  };
}

function appendChat(msg) {
  const log = document.getElementById('lobby-chat-log');
  const div = document.createElement('div');
  div.innerHTML = `<b style="color:${msg.team === 'blue' ? '#60a5fa' : '#f87171'}">${msg.name}:</b> ${msg.text}`;
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
}

function handleRoomState(room) {
  currentRoom = room;
  const isHost = room.hostId === myId;

  if (room.state === 'lobby') {
    prevSnap = null;
    currSnap = null;
    document.getElementById('end-overlay').classList.add('hidden');
    showScreen('lobby');
    document.getElementById('lobby-code').textContent = room.code;
    document.getElementById('btn-goto-select').classList.toggle('hidden', !isHost);

    const blueList = document.getElementById('blue-list');
    const redList = document.getElementById('red-list');
    blueList.innerHTML = '';
    redList.innerHTML = '';

    const blues = room.players.filter((p) => p.team === 'blue');
    const reds = room.players.filter((p) => p.team === 'red');
    document.getElementById('blue-count').textContent = blues.length;
    document.getElementById('red-count').textContent = reds.length;

    for (const p of blues) {
      const li = document.createElement('li');
      li.textContent = `${p.name}${p.id === room.hostId ? ' 👑' : ''}${p.id === myId ? ' (Bạn)' : ''}`;
      blueList.appendChild(li);
    }
    for (const p of reds) {
      const li = document.createElement('li');
      li.textContent = `${p.name}${p.id === room.hostId ? ' 👑' : ''}${p.id === myId ? ' (Bạn)' : ''}`;
      redList.appendChild(li);
    }
  } else if (room.state === 'select') {
    showScreen('select');
    document.getElementById('select-code').textContent = room.code;
    document.getElementById('btn-start-match').classList.toggle('hidden', !isHost);

    const me = room.players.find((p) => p.id === myId);
    document.getElementById('btn-ready').textContent = me?.ready ? 'Hủy sẵn sàng' : 'Sẵn sàng';

    const grid = document.getElementById('hero-grid');
    grid.innerHTML = '';
    Object.values(config.heroes).forEach((h) => {
      const card = document.createElement('div');
      card.className = `hero-card ${me?.heroId === h.id ? 'selected' : ''}`;
      card.innerHTML = `
        <h3>${h.name} — ${h.title}</h3>
        <div class="hero-role">${h.role}</div>
        <div class="hero-skills-mini">
          <b>Q:</b> ${h.skills.Q.name}<br/>
          <b>E:</b> ${h.skills.E.name}<br/>
          <b>R:</b> ${h.skills.R.name}
        </div>
      `;
      card.onclick = () => send({ type: 'select_hero', heroId: h.id });
      grid.appendChild(card);
    });

    const sp = document.getElementById('select-players');
    sp.innerHTML = '';
    room.players.forEach((p) => {
      const chip = document.createElement('div');
      chip.className = `select-chip ${p.team}`;
      const hName = config.heroes[p.heroId]?.name || p.heroId;
      chip.textContent = `${p.name}: ${hName} ${p.ready ? '✅' : '⏳'}`;
      sp.appendChild(chip);
    });
  } else if (room.state === 'playing') {
    showScreen('game');
    lastLevel = 1;
  }
}

// Gửi input 60Hz lên server
setInterval(() => {
  if (currentRoom?.state === 'playing' && currSnap && renderer) {
    const me = currSnap.heroes.find((h) => h.id === myId);
    if (me) {
      const pkt = input.buildInputPacket(renderer.cameraX, renderer.cameraY, me.x, me.y);
      send({ type: 'input', input: pkt });
      const now = performance.now();
      if (pkt.attack && now - lastAttackTime > 380 && me.alive) {
        sound.attack();
        lastAttackTime = now;
      }
      if (pkt.skillQ || pkt.skillE || pkt.skillR || pkt.flash) {
        if (me.alive) sound.skill();
      }
    }
  }
}, 1000 / 60);

// Vòng lặp vẽ mở khóa FPS theo màn hình (60/120/144+fps)
let fpsFrames = 0;
let fpsLast = performance.now();
function renderLoop(now) {
  requestAnimationFrame(renderLoop);
  fpsFrames++;
  if (now - fpsLast >= 500) {
    const fps = Math.round((fpsFrames * 1000) / (now - fpsLast));
    document.getElementById('hud-fps').textContent = `${fps} FPS`;
    fpsFrames = 0;
    fpsLast = now;
  }

  if (currentRoom?.state !== 'playing' || !currSnap || !renderer) return;

  // Nội suy mượt giữa prevSnap và currSnap
  const tickMs = 1000 / (config.map.tickRate || 60);
  const alpha = prevSnap ? Math.min(1, (now - lastSnapTime) / tickMs) : 1;

  const interpSnap = {
    ...currSnap,
    heroes: currSnap.heroes.map((h) => {
      const ph = prevSnap?.heroes.find((x) => x.id === h.id);
      if (!ph) return h;
      return {
        ...h,
        x: ph.x + (h.x - ph.x) * alpha,
        y: ph.y + (h.y - ph.y) * alpha,
      };
    }),
    minions: currSnap.minions.map((m) => {
      const pm = prevSnap?.minions.find((x) => x.id === m.id);
      if (!pm) return m;
      return {
        ...m,
        x: pm.x + (m.x - pm.x) * alpha,
        y: pm.y + (m.y - pm.y) * alpha,
      };
    }),
  };

  renderer.render(interpSnap, myId, now / 1000);
  updateHUD(currSnap);
}

function updateHUD(snap) {
  const mins = String(Math.floor(snap.t / 60)).padStart(2, '0');
  const secs = String(Math.floor(snap.t % 60)).padStart(2, '0');
  document.getElementById('hud-time').textContent = `${mins}:${secs}`;

  const me = snap.heroes.find((h) => h.id === myId);
  if (me) {
    if (me.level > lastLevel) {
      lastLevel = me.level;
      sound.levelUp();
    }
    document.getElementById('hud-level').textContent = me.level;
    document.getElementById('hud-kda').textContent = `${me.kills} / ${me.deaths} / ${me.assists}`;
    document.getElementById('hud-hp-fill').style.width = `${(me.hp / me.maxHp) * 100}%`;
    document.getElementById('hud-hp-text').textContent = `${Math.ceil(me.hp)}/${Math.ceil(me.maxHp)}`;
    document.getElementById('hud-mana-fill').style.width = `${(me.mana / me.maxMana) * 100}%`;
    document.getElementById('hud-mana-text').textContent = `${Math.ceil(me.mana)}/${Math.ceil(me.maxMana)}`;

    const curBaseExp = config.expTable[me.level - 1] || 0;
    const nextExp = config.expTable[me.level] || curBaseExp + 1;
    const expPct = me.level >= 15 ? 100 : Math.min(100, ((me.exp - curBaseExp) / (nextExp - curBaseExp)) * 100);
    document.getElementById('hud-exp-fill').style.width = `${expPct}%`;

    setCd('cd-Q', me.cdQ);
    setCd('cd-E', me.cdE);
    setCd('cd-R', me.cdR);
    setCd('cd-Flash', me.cdFlash);

    const rb = document.getElementById('respawn-banner');
    rb.classList.toggle('hidden', me.alive);
    if (!me.alive) document.getElementById('respawn-sec').textContent = Math.ceil(me.respawn);
  }

  // Bảng Tab
  const sb = document.getElementById('scoreboard');
  sb.classList.toggle('hidden', !input.showScoreboard);
  if (input.showScoreboard) {
    const tbody = document.querySelector('#scoreboard-table tbody');
    tbody.innerHTML = snap.heroes
      .map((h) => `<tr><td>${h.name}</td><td style="color:${h.team === 'blue' ? '#60a5fa' : '#f87171'}">${h.team.toUpperCase()}</td><td>${h.heroId}</td><td>${h.level}</td><td>${h.kills}/${h.deaths}/${h.assists}</td></tr>`)
      .join('');
  }

  // Kết thúc trận
  const endOv = document.getElementById('end-overlay');
  if (snap.winner) {
    endOv.classList.remove('hidden');
    const won = me && snap.winner === me.team;
    document.getElementById('end-title').textContent = won ? 'CHIẾN THẮNG!' : 'THẤT BẠI!';
    document.getElementById('end-subtitle').textContent = `Đội ${snap.winner === 'blue' ? 'Xanh' : 'Đỏ'} đã phá hủy Nhà chính.`;
    document.getElementById('btn-back-lobby').classList.toggle('hidden', currentRoom?.hostId !== myId);
  }
}

function setCd(id, val) {
  const el = document.getElementById(id);
  if (val > 0.05) {
    el.textContent = val.toFixed(1);
    el.classList.add('active');
  } else {
    el.classList.remove('active');
  }
}

init();
