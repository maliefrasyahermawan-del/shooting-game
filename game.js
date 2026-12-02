'use strict';

/* ============================================================
   ARENA SHOOTER — by Muhammad Alif Rasya Hermawan
   Vanilla JS + Canvas2D top-down arena shooter.
   ============================================================ */

const PILOT_NAME = 'Muhammad Alif Rasya Hermawan';
const HIGHSCORE_KEY = 'arenaShooter_highscore_alifRasyaHermawan';
const STORY_PROGRESS_KEY = 'arenaShooter_storyProgress_alifRasyaHermawan';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

let W = 0, H = 0;
function resize() {
  W = canvas.width = window.innerWidth;
  H = canvas.height = window.innerHeight;
  if (currentMapTheme === 'desert') generateDesertProps();
}
window.addEventListener('resize', resize);

// ---------- Utility ----------
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist2 = (ax, ay, bx, by) => (ax - bx) ** 2 + (ay - by) ** 2;
const angleTo = (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax);

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

// ---------- Audio (WebAudio synth, no external assets) ----------
const AudioSys = (() => {
  let ctxAudio = null;
  function ensure() {
    if (!ctxAudio) ctxAudio = new (window.AudioContext || window.webkitAudioContext)();
    return ctxAudio;
  }
  function tone(freq, dur, type = 'sine', vol = 0.15, sweep = 0) {
    try {
      const ac = ensure();
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ac.currentTime);
      if (sweep) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + sweep), ac.currentTime + dur);
      gain.gain.setValueAtTime(vol, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
      osc.connect(gain).connect(ac.destination);
      osc.start();
      osc.stop(ac.currentTime + dur);
    } catch (e) { /* audio not available */ }
  }
  return {
    shoot: () => tone(rand(520, 620), 0.06, 'square', 0.05),
    hit: () => tone(180, 0.08, 'sawtooth', 0.08, -100),
    explosion: () => tone(90, 0.35, 'sawtooth', 0.12, -70),
    playerHurt: () => tone(140, 0.25, 'triangle', 0.15, -60),
    pickup: () => tone(700, 0.12, 'sine', 0.1, 300),
    wave: () => tone(300, 0.5, 'triangle', 0.12, 200),
    victory: () => tone(440, 0.7, 'triangle', 0.14, 260),
    gameover: () => tone(160, 0.9, 'sawtooth', 0.15, -120),
  };
})();

// ---------- Input ----------
const keys = {};
const mouse = { x: 0, y: 0, down: false };
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Escape') togglePause();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
canvas.addEventListener('mousedown', (e) => { if (e.button === 0) mouse.down = true; });
window.addEventListener('mouseup', (e) => { if (e.button === 0) mouse.down = false; });

// ---------- Story / Level Content ----------
const LEVELS = [
  {
    id: 1,
    title: 'LEVEL 1 — Pendaratan di Zona Merah',
    waveGoal: 3,
    briefing: [
      'Sersan Muhammad Alif baru saja mendarat di pinggiran gurun setelah pesawat pengangkutnya dipaksa mendarat darurat akibat serangan mendadak.',
      'Radio rusak, tim terpencar, dan gelombang pertama pasukan musuh sudah mendeteksi keberadaannya di antara reruntuhan.',
      'Satu-satunya cara bertahan: hadapi mereka dan amankan zona pendaratan sampai bantuan datang.',
    ],
    objective: 'MISI: Bertahan dari 3 gelombang musuh untuk mengamankan zona pendaratan.',
    victory: [
      'Zona berhasil diamankan. Dari reruntuhan radio yang rusak, Alif menangkap sinyal lemah — koordinat markas musuh di kedalaman gurun.',
      'Perjalanan baru saja dimulai.',
    ],
  },
  {
    id: 2,
    title: 'LEVEL 2 — Jejak di Pasir',
    waveGoal: 4,
    briefing: [
      'Berbekal koordinat yang ia temukan, Muhammad Alif melacak jejak kendaraan musuh menuju reruntuhan benteng tua di tengah gurun.',
      'Semakin dalam ia melangkah, semakin banyak pasukan yang menghadang — mereka tahu dia datang, dan mereka sudah menunggu.',
    ],
    objective: 'MISI: Bertahan dari 4 gelombang musuh sambil menembus garis pertahanan luar benteng.',
    victory: [
      'Alif berhasil menembus garis pertahanan luar. Di balik gerbang benteng, ia melihat markas utama musuh — dan sosok yang mengendalikan semuanya.',
    ],
  },
  {
    id: 3,
    title: 'LEVEL 3 — Badai Terakhir',
    waveGoal: 5,
    briefing: [
      'Badai pasir mulai menutupi langit. Di jantung benteng, sang komandan musuh mengerahkan seluruh pasukan tersisa untuk menghentikan satu orang yang telah menghancurkan rencana mereka: Muhammad Alif.',
      'Ini pertarungan terakhir — menang, atau semua pengorbanan sejauh ini sia-sia.',
    ],
    objective: 'MISI: Kalahkan seluruh 5 gelombang musuh terakhir dan akhiri Operasi Badai Pasir.',
    victory: [
      'Gelombang terakhir tumbang. Operasi Badai Pasir resmi berakhir.',
      'Muhammad Alif berjalan keluar dari reruntuhan benteng saat badai mulai mereda — misi selesai, dan namanya akan diingat.',
    ],
  },
];

function getStoryProgress() {
  return parseInt(localStorage.getItem(STORY_PROGRESS_KEY) || '1', 10);
}
function setStoryProgress(v) {
  localStorage.setItem(STORY_PROGRESS_KEY, String(v));
}

// ---------- Game State ----------
let state = 'menu'; // menu | levelselect | story | playing | paused | levelcomplete | gameover
let currentMode = 'classic'; // classic | story
let currentLevel = 1;
let currentMapTheme = 'classic'; // classic | desert
let waveGoal = Infinity;

let score = 0;
let wave = 0;
let bullets = [];
let enemyBullets = [];
let enemies = [];
let particles = [];
let powerups = [];
let floatingTexts = [];
let desertProps = [];
let shakeTime = 0, shakeMag = 0;
let waveBreak = -1;
let enemiesToSpawn = 0;
let spawnTimer = 0;
let lastTime = 0;

const GUN_MUZZLE_OFFSET = 34;

const player = {
  x: 0, y: 0, r: 16, speed: 260,
  hp: 100, maxHp: 100,
  angle: 0,
  fireCooldown: 0,
  baseFireDelay: 0.22,
  invuln: 0,
  buffs: {}, // name -> time remaining
};

resize();

function effWave() {
  return wave + (currentMode === 'story' ? (currentLevel - 1) * 2 : 0);
}

function resetGame() {
  score = 0;
  wave = 0;
  bullets = [];
  enemyBullets = [];
  enemies = [];
  particles = [];
  powerups = [];
  floatingTexts = [];
  player.x = W / 2;
  player.y = H / 2;
  player.hp = player.maxHp;
  player.fireCooldown = 0;
  player.invuln = 1.5;
  player.buffs = {};
  shakeTime = 0;
  waveBreak = -1;
  nextWave();
}

// ---------- Wave Management ----------
function nextWave() {
  wave++;
  enemiesToSpawn = 3 + wave * 2;
  spawnTimer = 0;
  showWaveBanner(currentMode === 'story' ? `WAVE ${wave}/${waveGoal}` : `WAVE ${wave}`);
  AudioSys.wave();
}

function showWaveBanner(text) {
  const el = document.getElementById('wave-banner');
  el.textContent = text;
  el.classList.remove('hidden');
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
  setTimeout(() => el.classList.add('hidden'), 1600);
}

function enemyTypeForWave() {
  const w = effWave();
  const roll = Math.random();
  if (w >= 3 && roll < 0.18) return 'tank';
  if (w >= 2 && roll < 0.45) return 'shooter';
  return 'grunt';
}

function spawnEnemy() {
  const type = enemyTypeForWave();
  const edge = randInt(0, 3);
  let x, y;
  const margin = 40;
  if (edge === 0) { x = -margin; y = rand(0, H); }
  else if (edge === 1) { x = W + margin; y = rand(0, H); }
  else if (edge === 2) { x = rand(0, W); y = -margin; }
  else { x = rand(0, W); y = H + margin; }

  const dw = effWave();
  const base = {
    grunt:   { r: 14, speed: rand(90, 125), hp: 30 + dw * 2, dmg: 14, score: 10, color: '#ff4d6d' },
    shooter: { r: 14, speed: rand(55, 75),  hp: 25 + dw * 2, dmg: 10, score: 15, color: '#c77dff' },
    tank:    { r: 26, speed: rand(40, 55),  hp: 90 + dw * 6, dmg: 22, score: 30, color: '#ff8c42' },
  }[type];

  enemies.push({
    type, x, y, r: base.r, speed: base.speed,
    hp: base.hp, maxHp: base.hp, dmg: base.dmg, scoreVal: base.score, color: base.color,
    fireCooldown: rand(0.5, 1.5), hitFlash: 0,
  });
}

// ---------- Player Actions ----------
function shoot() {
  if (player.fireCooldown > 0) return;
  const rapid = player.buffs.rapid > 0;
  player.fireCooldown = rapid ? player.baseFireDelay * 0.45 : player.baseFireDelay;

  const spreadActive = player.buffs.spread > 0;
  const angles = spreadActive ? [-0.18, 0, 0.18] : [0];
  for (const off of angles) {
    const a = player.angle + off;
    bullets.push({
      x: player.x + Math.cos(a) * GUN_MUZZLE_OFFSET,
      y: player.y + Math.sin(a) * GUN_MUZZLE_OFFSET,
      vx: Math.cos(a) * 640,
      vy: Math.sin(a) * 640,
      r: 4, dmg: 20, life: 1.2,
    });
  }
  spawnMuzzleFlash();
  AudioSys.shoot();
}

function spawnMuzzleFlash() {
  for (let i = 0; i < 4; i++) {
    const a = player.angle + rand(-0.3, 0.3);
    particles.push({
      x: player.x + Math.cos(player.angle) * GUN_MUZZLE_OFFSET,
      y: player.y + Math.sin(player.angle) * GUN_MUZZLE_OFFSET,
      vx: Math.cos(a) * rand(80, 200), vy: Math.sin(a) * rand(80, 200),
      r: rand(1.5, 3), life: 0.15, maxLife: 0.15, color: '255,230,150',
    });
  }
}

function spawnExplosion(x, y, color, n = 16, spd = 220) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2);
    const s = rand(spd * 0.2, spd);
    particles.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      r: rand(1.5, 4), life: rand(0.3, 0.7), maxLife: 0.7, color,
    });
  }
}

function addShake(mag, time) {
  shakeMag = Math.max(shakeMag, mag);
  shakeTime = Math.max(shakeTime, time);
}

function floatText(x, y, text, color) {
  floatingTexts.push({ x, y, text, color, life: 0.8, maxLife: 0.8 });
}

// ---------- PowerUps ----------
const POWERUP_TYPES = [
  { key: 'health', color: '#7CFC9A', label: '+HP' },
  { key: 'rapid', color: '#4dd4ff', label: 'RAPID' },
  { key: 'shield', color: '#ffd166', label: 'SHIELD' },
  { key: 'spread', color: '#ff8cf0', label: 'SPREAD' },
];

function maybeDropPowerup(x, y) {
  if (Math.random() > 0.16) return;
  const def = pick(POWERUP_TYPES);
  powerups.push({ x, y, r: 12, key: def.key, color: def.color, label: def.label, life: 9, bob: rand(0, Math.PI * 2) });
}

function applyPowerup(p) {
  AudioSys.pickup();
  switch (p.key) {
    case 'health':
      player.hp = clamp(player.hp + 30, 0, player.maxHp);
      floatText(player.x, player.y - 30, '+30 HP', '#7CFC9A');
      break;
    case 'rapid':
      player.buffs.rapid = 6;
      floatText(player.x, player.y - 30, 'RAPID FIRE!', '#4dd4ff');
      break;
    case 'shield':
      player.buffs.shield = 5;
      floatText(player.x, player.y - 30, 'SHIELD UP!', '#ffd166');
      break;
    case 'spread':
      player.buffs.spread = 8;
      floatText(player.x, player.y - 30, 'SPREAD SHOT!', '#ff8cf0');
      break;
  }
}

// ---------- Update ----------
function update(dt) {
  updatePlayer(dt);
  updateBullets(dt);
  updateEnemies(dt);
  updateEnemyBullets(dt);
  updateParticles(dt);
  updatePowerups(dt);
  updateFloatingTexts(dt);
  updateSpawning(dt);
  if (shakeTime > 0) shakeTime -= dt;

  if (player.hp <= 0 && state === 'playing') {
    triggerGameOver();
  }
}

function updatePlayer(dt) {
  let dx = 0, dy = 0;
  if (keys['KeyW'] || keys['ArrowUp']) dy -= 1;
  if (keys['KeyS'] || keys['ArrowDown']) dy += 1;
  if (keys['KeyA'] || keys['ArrowLeft']) dx -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) dx += 1;
  if (dx || dy) {
    const len = Math.hypot(dx, dy);
    dx /= len; dy /= len;
    player.x += dx * player.speed * dt;
    player.y += dy * player.speed * dt;
  }
  player.x = clamp(player.x, player.r, W - player.r);
  player.y = clamp(player.y, player.r, H - player.r);

  player.angle = angleTo(player.x, player.y, mouse.x, mouse.y);

  if (player.fireCooldown > 0) player.fireCooldown -= dt;
  if (mouse.down) shoot();

  if (player.invuln > 0) player.invuln -= dt;

  for (const b in player.buffs) {
    if (player.buffs[b] > 0) {
      player.buffs[b] -= dt;
      if (player.buffs[b] <= 0) delete player.buffs[b];
    }
  }
}

function updateBullets(dt) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.life <= 0 || b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > H + 20) {
      bullets.splice(i, 1); continue;
    }
    for (let j = enemies.length - 1; j >= 0; j--) {
      const e = enemies[j];
      if (dist2(b.x, b.y, e.x, e.y) < (b.r + e.r) ** 2) {
        e.hp -= b.dmg;
        e.hitFlash = 0.08;
        spawnExplosion(b.x, b.y, '255,255,255', 4, 80);
        AudioSys.hit();
        bullets.splice(i, 1);
        if (e.hp <= 0) killEnemy(j);
        break;
      }
    }
  }
}

function killEnemy(idx) {
  const e = enemies[idx];
  score += e.scoreVal;
  spawnExplosion(e.x, e.y, e.color === '#ff4d6d' ? '255,77,109' : e.color === '#c77dff' ? '199,125,255' : '255,140,66', 20, 260);
  addShake(6, 0.15);
  AudioSys.explosion();
  floatText(e.x, e.y - 20, `+${e.scoreVal}`, '#7CFC9A');
  maybeDropPowerup(e.x, e.y);
  enemies.splice(idx, 1);
}

function updateEnemies(dt) {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (e.hitFlash > 0) e.hitFlash -= dt;
    const a = angleTo(e.x, e.y, player.x, player.y);

    if (e.type === 'shooter') {
      const d = Math.hypot(player.x - e.x, player.y - e.y);
      const desired = 260;
      if (d > desired + 20) {
        e.x += Math.cos(a) * e.speed * dt;
        e.y += Math.sin(a) * e.speed * dt;
      } else if (d < desired - 20) {
        e.x -= Math.cos(a) * e.speed * dt;
        e.y -= Math.sin(a) * e.speed * dt;
      }
      e.fireCooldown -= dt;
      if (e.fireCooldown <= 0 && d < 520) {
        e.fireCooldown = rand(1.2, 1.8);
        enemyBullets.push({
          x: e.x, y: e.y, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300, r: 5, dmg: e.dmg, life: 2.5,
        });
      }
    } else {
      e.x += Math.cos(a) * e.speed * dt;
      e.y += Math.sin(a) * e.speed * dt;
    }

    if (dist2(e.x, e.y, player.x, player.y) < (e.r + player.r) ** 2) {
      damagePlayer(e.dmg * dt);
      const push = e.r + player.r + 2;
      const pa = angleTo(e.x, e.y, player.x, player.y);
      e.x = player.x - Math.cos(pa) * push;
      e.y = player.y - Math.sin(pa) * push;
    }
  }
}

function updateEnemyBullets(dt) {
  for (let i = enemyBullets.length - 1; i >= 0; i--) {
    const b = enemyBullets[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.life <= 0 || b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > H + 20) {
      enemyBullets.splice(i, 1); continue;
    }
    if (dist2(b.x, b.y, player.x, player.y) < (b.r + player.r) ** 2) {
      damagePlayer(b.dmg);
      spawnExplosion(b.x, b.y, '255,140,66', 8, 120);
      enemyBullets.splice(i, 1);
    }
  }
}

function damagePlayer(amount) {
  if (player.invuln > 0 || player.buffs.shield > 0) return;
  player.hp -= amount;
  player.invuln = 0.35;
  addShake(8, 0.2);
  if (amount > 3) AudioSys.playerHurt();
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= 0.94; p.vy *= 0.94;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

function updatePowerups(dt) {
  for (let i = powerups.length - 1; i >= 0; i--) {
    const p = powerups[i];
    p.life -= dt;
    p.bob += dt * 4;
    if (p.life <= 0 || dist2(p.x, p.y, player.x, player.y) < (p.r + player.r) ** 2) {
      if (p.life > 0) applyPowerup(p);
      powerups.splice(i, 1);
    }
  }
}

function updateFloatingTexts(dt) {
  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const f = floatingTexts[i];
    f.y -= 30 * dt;
    f.life -= dt;
    if (f.life <= 0) floatingTexts.splice(i, 1);
  }
}

function updateSpawning(dt) {
  if (enemiesToSpawn > 0) {
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnEnemy();
      enemiesToSpawn--;
      spawnTimer = clamp(0.9 - wave * 0.04, 0.25, 0.9);
    }
    waveBreak = -1;
  } else if (enemies.length === 0) {
    if (waveBreak < 0) waveBreak = 1.5;
    waveBreak -= dt;
    if (waveBreak <= 0) {
      waveBreak = -1;
      if (currentMode === 'story' && wave >= waveGoal) {
        triggerLevelComplete();
      } else {
        nextWave();
      }
    }
  }
}

// ---------- Drawing ----------
function draw() {
  ctx.save();
  if (shakeTime > 0) {
    const dx = rand(-shakeMag, shakeMag);
    const dy = rand(-shakeMag, shakeMag);
    ctx.translate(dx, dy);
  } else {
    shakeMag = 0;
  }

  drawBackground();
  drawPowerups();
  drawParticles();
  drawEnemies();
  drawBullets();
  drawEnemyBullets();
  drawPlayer();
  drawFloatingTexts();

  ctx.restore();
}

function drawBackground() {
  if (currentMapTheme === 'desert') drawBackgroundDesert();
  else drawBackgroundClassic();
}

function drawBackgroundClassic() {
  ctx.fillStyle = '#070a14';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1;
  const grid = 46;
  for (let x = 0; x < W; x += grid) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y < H; y += grid) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  const grad = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
}

function generateDesertProps() {
  desertProps = [];
  if (!W || !H) return;
  const count = Math.floor((W * H) / 85000) + 6;
  for (let i = 0; i < count; i++) {
    desertProps.push({
      x: rand(0, W), y: rand(0, H), size: rand(10, 26),
      rot: rand(0, Math.PI * 2), kind: Math.random() < 0.65 ? 'rock' : 'bush',
    });
  }
}

function drawBackgroundDesert() {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#e7c27a');
  grad.addColorStop(1, '#c8964f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const sun = ctx.createRadialGradient(W * 0.5, H * 0.12, 20, W * 0.5, H * 0.12, Math.max(W, H) * 0.55);
  sun.addColorStop(0, 'rgba(255,244,214,0.4)');
  sun.addColorStop(1, 'rgba(255,244,214,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(150,105,50,0.25)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    const yy = (H / 6) * (i + 1) + Math.sin(i * 1.7) * 24;
    ctx.moveTo(0, yy);
    ctx.quadraticCurveTo(W * 0.5, yy - 40, W, yy + 10);
    ctx.stroke();
  }

  for (const p of desertProps) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    if (p.kind === 'rock') {
      ctx.fillStyle = 'rgba(110,80,50,0.55)';
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(90,64,38,0.5)';
      ctx.beginPath();
      ctx.ellipse(-p.size * 0.2, -p.size * 0.15, p.size * 0.5, p.size * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(90,70,30,0.5)';
      ctx.lineWidth = 2;
      for (let j = 0; j < 5; j++) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(j * 1.3) * p.size * 0.5, Math.sin(j * 1.3) * p.size * 0.5 - p.size * 0.3);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(60,30,10,0.45)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
}

function drawPlayer() {
  ctx.save();
  ctx.translate(player.x, player.y);

  if (player.buffs.shield > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, player.r + 10, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,209,102,0.8)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // ground shadow (stays fixed, not rotated with aim)
  ctx.beginPath();
  ctx.ellipse(2, 3, player.r * 0.8, player.r * 0.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fill();

  const flashing = player.invuln > 0 && Math.floor(player.invuln * 20) % 2 === 0;
  ctx.rotate(player.angle);
  ctx.globalAlpha = flashing ? 0.4 : 1;
  ctx.lineCap = 'round';

  // legs, splayed back from the hips (drawn first so the torso covers the hip joint)
  ctx.strokeStyle = '#3d4a2a';
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(-3, -4); ctx.lineTo(-14, -10); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-3, 4); ctx.lineTo(-14, 10); ctx.stroke();
  ctx.fillStyle = '#1c1c1a';
  ctx.beginPath(); ctx.ellipse(-14, -10, 3.5, 2.5, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-14, 10, 3.5, 2.5, -0.4, 0, Math.PI * 2); ctx.fill();

  // rifle: stock, barrel, muzzle
  ctx.fillStyle = '#3a3a35';
  ctx.fillRect(-5, -2.5, 12, 5);
  ctx.fillStyle = '#242420';
  ctx.fillRect(6, -2, 24, 4);
  ctx.fillStyle = '#141412';
  ctx.fillRect(28, -3, 4, 6);

  // arms gripping the rifle
  ctx.strokeStyle = '#4a5a34';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-1, -7); ctx.lineTo(12, -2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-1, 7); ctx.lineTo(12, 2); ctx.stroke();

  // torso — rounded human silhouette, not a boxy hull
  ctx.beginPath();
  ctx.ellipse(-2, 0, 10, 8, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#55693b';
  ctx.fill();
  ctx.strokeStyle = '#3a4a28';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // chest strap detail
  ctx.strokeStyle = '#3a4a28';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-9, -6); ctx.lineTo(1, 6); ctx.stroke();

  // shoulder pads
  ctx.fillStyle = '#3a4a28';
  ctx.beginPath(); ctx.arc(-1, -7, 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(-1, 7, 3.2, 0, Math.PI * 2); ctx.fill();

  // helmet
  ctx.beginPath(); ctx.arc(6, 0, 8, 0, Math.PI * 2);
  ctx.fillStyle = '#41502e';
  ctx.fill();
  ctx.strokeStyle = '#262e19';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(6, 0, 8, -2.3, -0.7); ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.arc(6, 0, 8, 1.1, 2.0); ctx.lineTo(6, 0); ctx.closePath(); ctx.fill();

  ctx.restore();
}

function drawEnemies() {
  for (const e of enemies) {
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : e.color;

    if (e.type === 'grunt') {
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (Math.PI * 2 / 3) * i - Math.PI / 2;
        const px = Math.cos(a) * e.r, py = Math.sin(a) * e.r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    } else if (e.type === 'shooter') {
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = (Math.PI * 2 / 5) * i - Math.PI / 2;
        const r = i % 2 === 0 ? e.r : e.r * 0.5;
        const px = Math.cos(a) * r, py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(-e.r, -e.r, e.r * 2, e.r * 2, 6) : ctx.rect(-e.r, -e.r, e.r * 2, e.r * 2);
      ctx.fill();
    }

    ctx.restore();

    if (e.hp < e.maxHp) {
      const w = e.r * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(e.x - w / 2, e.y - e.r - 12, w, 4);
      ctx.fillStyle = '#7CFC9A';
      ctx.fillRect(e.x - w / 2, e.y - e.r - 12, w * clamp(e.hp / e.maxHp, 0, 1), 4);
    }
  }
}

function drawBullets() {
  ctx.fillStyle = '#ffe066';
  for (const b of bullets) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawEnemyBullets() {
  ctx.fillStyle = '#ff6b6b';
  for (const b of enemyBullets) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawParticles() {
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = `rgb(${p.color})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPowerups() {
  for (const p of powerups) {
    const bobY = Math.sin(p.bob) * 4;
    ctx.save();
    ctx.translate(p.x, p.y + bobY);
    ctx.beginPath();
    ctx.arc(0, 0, p.r, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#05070d';
    ctx.font = 'bold 9px Segoe UI';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.label, 0, 1);
    ctx.restore();
  }
}

function drawFloatingTexts() {
  ctx.textAlign = 'center';
  for (const f of floatingTexts) {
    ctx.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
    ctx.fillStyle = f.color;
    ctx.font = 'bold 15px Segoe UI';
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}

// ---------- HUD ----------
function updateHud() {
  document.getElementById('score').textContent = `SCORE: ${score}`;
  document.getElementById('wave').textContent = currentMode === 'story' ? `WAVE ${wave}/${waveGoal}` : `WAVE ${wave}`;
  const pct = clamp(player.hp / player.maxHp, 0, 1) * 100;
  document.getElementById('healthbar').style.width = `${pct}%`;
  document.getElementById('healthbar-label').textContent = Math.max(0, Math.ceil(player.hp));

  const buffList = document.getElementById('buff-list');
  const labels = { rapid: 'RAPID FIRE', shield: 'SHIELD', spread: 'SPREAD SHOT' };
  buffList.innerHTML = Object.keys(player.buffs)
    .map((k) => `<div>${labels[k] || k} ${player.buffs[k].toFixed(1)}s</div>`)
    .join('');
}

// ---------- High Score ----------
function getHighScore() {
  return parseInt(localStorage.getItem(HIGHSCORE_KEY) || '0', 10);
}
function setHighScore(v) {
  localStorage.setItem(HIGHSCORE_KEY, String(v));
}

// ---------- Screen / Flow Management ----------
function hideAllScreens() {
  ['menu-screen', 'levelselect-screen', 'story-screen', 'levelcomplete-screen', 'pause-screen', 'gameover-screen']
    .forEach((id) => document.getElementById(id).classList.add('hidden'));
}

function showMenu() {
  state = 'menu';
  hideAllScreens();
  document.getElementById('hud').classList.add('hidden');
  document.getElementById('highscore-value').textContent = getHighScore();
  document.getElementById('menu-screen').classList.remove('hidden');
}

function renderLevelSelect() {
  const unlocked = getStoryProgress();
  const container = document.getElementById('level-cards');
  container.innerHTML = '';
  document.getElementById('levelselect-hint').textContent = '';
  LEVELS.forEach((lvl) => {
    const isUnlocked = lvl.id <= unlocked;
    const card = document.createElement('button');
    card.className = 'level-card' + (isUnlocked ? '' : ' locked');
    const shortTitle = lvl.title.includes('—') ? lvl.title.split('—')[1].trim() : lvl.title;
    card.innerHTML = isUnlocked
      ? `<div class="level-num">LEVEL ${lvl.id}</div><div class="level-title-sm">${shortTitle}</div>`
      : `<div class="level-lock">&#128274;</div><div class="level-title-sm">Terkunci</div>`;
    card.addEventListener('click', () => {
      if (isUnlocked) {
        showStory(lvl.id);
      } else {
        document.getElementById('levelselect-hint').textContent =
          `Selesaikan Level ${lvl.id - 1} dulu untuk membuka level ini.`;
      }
    });
    container.appendChild(card);
  });
}

function showLevelSelect() {
  state = 'levelselect';
  hideAllScreens();
  document.getElementById('hud').classList.add('hidden');
  renderLevelSelect();
  document.getElementById('levelselect-screen').classList.remove('hidden');
}

function showStory(levelId) {
  if (levelId < 1 || levelId > LEVELS.length || levelId > getStoryProgress()) return;
  currentLevel = levelId;
  const lvl = LEVELS[levelId - 1];
  state = 'story';
  hideAllScreens();
  document.getElementById('hud').classList.add('hidden');
  document.getElementById('story-title').textContent = lvl.title;
  document.getElementById('story-text').innerHTML = lvl.briefing.map((p) => `<p>${p}</p>`).join('');
  document.getElementById('story-objective').textContent = lvl.objective;
  document.getElementById('story-screen').classList.remove('hidden');
}

function startStoryLevel() {
  currentMode = 'story';
  currentMapTheme = 'desert';
  const lvl = LEVELS[currentLevel - 1];
  waveGoal = lvl.waveGoal;
  generateDesertProps();
  resetGame();
  state = 'playing';
  hideAllScreens();
  document.getElementById('level-tag').textContent = lvl.title;
  document.getElementById('level-tag').classList.remove('hidden');
  document.getElementById('hud').classList.remove('hidden');
}

function startClassic() {
  currentMode = 'classic';
  currentMapTheme = 'classic';
  waveGoal = Infinity;
  resetGame();
  state = 'playing';
  hideAllScreens();
  document.getElementById('level-tag').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
}

function restartCurrent() {
  if (currentMode === 'story') startStoryLevel();
  else startClassic();
}

function triggerLevelComplete() {
  state = 'levelcomplete';
  AudioSys.victory();
  document.getElementById('hud').classList.add('hidden');
  const lvl = LEVELS[currentLevel - 1];
  const unlocked = getStoryProgress();
  if (currentLevel >= unlocked) {
    setStoryProgress(Math.min(currentLevel + 1, LEVELS.length + 1));
  }
  const isLast = currentLevel === LEVELS.length;

  hideAllScreens();
  document.getElementById('levelcomplete-title').textContent = isLast ? 'OPERASI SELESAI' : 'MISI SELESAI';
  document.getElementById('levelcomplete-text').innerHTML = lvl.victory.map((p) => `<p>${p}</p>`).join('');
  document.getElementById('levelcomplete-score').textContent = `SCORE: ${score}`;
  const nextBtn = document.getElementById('next-level-btn');
  if (!isLast) {
    nextBtn.textContent = `LEVEL SELANJUTNYA →`;
    nextBtn.classList.remove('hidden');
  } else {
    nextBtn.classList.add('hidden');
  }
  document.getElementById('levelcomplete-screen').classList.remove('hidden');
}

function triggerGameOver() {
  state = 'gameover';
  AudioSys.gameover();
  document.getElementById('hud').classList.add('hidden');
  hideAllScreens();

  const hs = getHighScore();
  const isNew = currentMode === 'classic' && score > hs;
  if (isNew) setHighScore(score);

  document.getElementById('final-score').textContent = `SCORE: ${score}`;
  document.getElementById('final-wave').textContent = currentMode === 'story'
    ? `Gugur saat ${LEVELS[currentLevel - 1].title}`
    : `Bertahan sampai Wave ${wave}`;
  document.getElementById('new-highscore').classList.toggle('hidden', !isNew);
  document.getElementById('highscore-value2').textContent = getHighScore();

  document.getElementById('restart-btn').textContent = currentMode === 'story' ? 'ULANGI LEVEL' : 'MAIN LAGI';
  const secondary = document.getElementById('gameover-secondary-btn');
  secondary.textContent = currentMode === 'story' ? 'PILIH LEVEL' : 'MENU UTAMA';
  secondary.onclick = currentMode === 'story' ? showLevelSelect : showMenu;

  document.getElementById('gameover-screen').classList.remove('hidden');
}

function togglePause() {
  if (state === 'playing') {
    state = 'paused';
    document.getElementById('pause-screen').classList.remove('hidden');
  } else if (state === 'paused') {
    state = 'playing';
    document.getElementById('pause-screen').classList.add('hidden');
  }
}

// ---------- Main Loop ----------
function loop(t) {
  const dt = Math.min(0.05, (t - lastTime) / 1000 || 0);
  lastTime = t;

  if (state === 'playing') {
    update(dt);
    updateHud();
  }
  draw();

  requestAnimationFrame(loop);
}

// ---------- Wire up UI ----------
document.getElementById('play-classic-btn').addEventListener('click', startClassic);
document.getElementById('play-story-btn').addEventListener('click', showLevelSelect);
document.getElementById('levelselect-back-btn').addEventListener('click', showMenu);
document.getElementById('story-start-btn').addEventListener('click', startStoryLevel);
document.getElementById('story-back-btn').addEventListener('click', showLevelSelect);
document.getElementById('next-level-btn').addEventListener('click', () => showStory(currentLevel + 1));
document.getElementById('levelselect-btn2').addEventListener('click', showLevelSelect);
document.getElementById('menu-btn-complete').addEventListener('click', showMenu);
document.getElementById('restart-btn').addEventListener('click', restartCurrent);
document.getElementById('restart-btn-pause').addEventListener('click', restartCurrent);
document.getElementById('resume-btn').addEventListener('click', togglePause);
document.getElementById('menu-btn-pause').addEventListener('click', () => {
  document.getElementById('pause-screen').classList.add('hidden');
  showMenu();
});

showMenu();
requestAnimationFrame(loop);
