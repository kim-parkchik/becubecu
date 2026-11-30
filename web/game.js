// BECUBECU - 3x3x9 の立体落ち物パズル（ブラウザ版）
// 座標は 256x256 の論理座標で計算し、画面の解像度に合わせてなめらかに描く。
"use strict";

const W = 256, HGT = 256;
const FPS = 60, DT = 1 / FPS;

// ---------- ルール定数
const N = 3, VIS = 9, OJ = 6, NEED = 4, TARGET = 70;
const ZONE = 2;              // 盤面(3x3x9)の上に、次のペアが出てくる専用の空間を2段とる
const H = VIS + ZONE;        // 内部で扱う高さ。ZONE にキューブが残ったら負け
const GAUGE_MAX = 40;        // 消したキューブの数がこれだけたまると柱を反転できる
const FLIP_T = 42;           // 反転アニメーションのフレーム数
const LAYER = N * N;
const SIZE = LAYER * H;
const R = [[1, 0], [0, -1], [-1, 0], [0, 1]];   // 視点ごとの「画面の右」
const F = [[0, -1], [-1, 0], [0, 1], [1, 0]];   // 視点ごとの「画面の奥」
const CB = [0, 8, 16, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448, 480, 512];
const COLB = [0, 0, 3, 6, 12, 24];
const ORI = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
const NCOL = 4;
const MARGIN_START = 90;     // マージンタイム: この秒数をすぎると、送るおじゃまが増えはじめる
const MARGIN_STEP = 16;      // そのあとこの秒数ごとに、おじゃま1個に必要な点が 3/4 になる
const T_CLEAR = 170;         // 敵を倒してから次の LEVEL が始まるまでのフレーム数

function cpuParams(level) {
  const t = Math.min(1, (level - 1) / 9);
  const early = level <= 3;
  return {
    delay: early ? [0.8, 0.65, 0.55][level - 1] : 0.5 + (0.06 - 0.5) * t,
    noise: 900 * (1 - t) ** 2,
    fire: level <= 2 ? 1 : level <= 5 ? 2 : level <= 8 ? 3 : 4,
    depth: level >= 8 ? 2 : 1,
    flip: level >= 4,
    target: early ? [140, 115, 90][level - 1] : Math.max(35, TARGET - Math.max(0, level - 10) * 4),
  };
}

const OJ_COLOR = 0xC9C9DC;
const THEMES = [
  ["NEON", [0xFF3B5C, 0x39FF88, 0x3FA9FF, 0xFFE14D]],
  ["CANDY", [0xFF6FB5, 0x6FFFD2, 0xA88BFF, 0xFFB36B]],
  ["JEWEL", [0xE8175D, 0x1FD17A, 0x3D6BFF, 0xB65CFF]],
  ["SUNSET", [0xFF5A1F, 0xFFD23F, 0xE040FB, 0x2FE0E0]],
  ["SAFE", [0xE69F00, 0x56B4E9, 0x19C99A, 0xF0E442]],
];

// ---------- 色（配色表。番号で色を指す）
const [BG, PANEL, LINE, MUTE, CY, MG, MG_DIM, WHITE, DANGER, CY_DIM, FLASH, CY_MID, MG_MID, FLOOR, GOLD, PANEL2] =
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
const BG_GRAD = 144, RING = 176, TITLE = 192, FRAME = 208, POP = 224, SCORE = 240;
const LIGHT = [0.38, 0.84, 0.39];

const BR = c => 16 + c;
const GH = c => 24 + c;
const GLOW = c => 32 + c;
const FILL = (c, lv) => 48 + (c - 1) * 16 + Math.max(0, Math.min(15, lv));

function mix(h, k, w = 0) {
  let out = 0;
  for (const sh of [16, 8, 0]) {
    let v = (h >> sh) & 255;
    v = v + (255 - v) * w;
    out |= Math.min(255, Math.trunc(v * k)) << sh;
  }
  return out;
}

function lerpCol(a, b, t) {
  let out = 0;
  for (const sh of [16, 8, 0]) {
    const va = (a >> sh) & 255, vb = (b >> sh) & 255;
    out |= Math.trunc(va + (vb - va) * t) << sh;
  }
  return out;
}

function buildPalette(cols) {
  const base = [...cols, 0, OJ_COLOR];
  const pal = new Array(256).fill(0);
  [0x06040B, 0x130D1B, 0x2C2140, 0xA495BD, 0x35E6FF, 0xFF3FD2, 0x4A1640, 0xFFFFFF,
   0xFF2A3A, 0x0F4450, 0xB8B8C8, 0x1F8FA3, 0x9A2680, 0x24092A, 0xFFE14D, 0x1B1226].forEach((v, i) => { pal[i] = v; });
  for (let c = 1; c <= 6; c++) {
    const b = base[c - 1];
    const oj = c === OJ;
    pal[BR(c)] = oj ? mix(b, 0.95) : mix(b, 1.0, 0.3);
    pal[GH(c)] = mix(b, 0.55);
    pal[GLOW(c)] = mix(b, 0.45);
    for (let lv = 0; lv < 16; lv++) {
      const k = oj ? 0.05 + lv * 0.024 : 0.06 + lv * 0.034;
      const w = lv < 13 ? 0 : (lv - 12) * 0.06;
      pal[FILL(c, lv)] = mix(b, k, w);
    }
  }
  for (let i = 0; i < 32; i++) pal[BG_GRAD + i] = lerpCol(0x22103A, 0x05030A, (i / 31) ** 0.8);
  for (let i = 0; i < 16; i++) {
    pal[RING + i] = lerpCol(0x2A0A26, 0xB0308F, i / 15);
    pal[TITLE + i] = lerpCol(0xFF3FD2, 0x35E6FF, i / 15);
    pal[FRAME + i] = lerpCol(0x0E3A48, 0x5AF0FF, i / 15);
    pal[POP + i] = lerpCol(0xFFF3A0, 0xFF3FD2, i / 15);
    pal[SCORE + i] = lerpCol(0xFFFFFF, 0x35E6FF, i / 15);
  }
  return pal.map(v => "#" + v.toString(16).padStart(6, "0"));
}

let COLORS = buildPalette(THEMES[0][1]);

// ---------- 盤面の計算（純粋関数）
const idx = (x, y, z) => (y * N + z) * N + x;
const xyz = i => [i % N, Math.floor(i / LAYER), Math.floor(i / N) % N];

const NBR = [];
for (let i = 0; i < SIZE; i++) {
  const [x, y, z] = xyz(i);
  const a = [];
  for (const [dx, dy, dz] of ORI) {
    if (x + dx >= 0 && x + dx < N && z + dz >= 0 && z + dz < N && y + dy >= 0 && y + dy < VIS) a.push(idx(x + dx, y + dy, z + dz));
  }
  NBR.push(a);
}

function marginSteps(t) {
  return t < MARGIN_START ? 0 : 1 + Math.floor((t - MARGIN_START) / MARGIN_STEP);
}
function marginRate(t) {
  return (4 / 3) ** marginSteps(t);
}

function top(g, x, z) {
  let y = 0;
  while (y < H && g[idx(x, y, z)]) y++;
  return y;
}

function anyAbove(g) {
  for (let i = LAYER * VIS; i < SIZE; i++) if (g[i]) return true;
  return false;
}

function gravity(g) {
  let moved = false;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    let w = 0;
    for (let y = 0; y < H; y++) {
      const i = idx(x, y, z), c = g[i];
      if (c) {
        if (y !== w) { g[idx(x, w, z)] = c; g[i] = 0; moved = true; }
        w++;
      }
    }
  }
  return moved;
}

function gravityMoves(g) {
  const moves = [];
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    let w = 0;
    for (let y = 0; y < H; y++) {
      const i = idx(x, y, z), c = g[i];
      if (c) {
        if (y !== w) { moves.push([x, z, y, w, c]); g[i] = 0; }
        w++;
      }
    }
  }
  return moves;
}

function findGroups(g, minSize) {
  const seen = new Uint8Array(SIZE);
  const out = [];
  for (let s = 0; s < LAYER * VIS; s++) {
    const c = g[s];
    if (!c || c === OJ || seen[s]) continue;
    const grp = [], st = [s];
    seen[s] = 1;
    while (st.length) {
      const i = st.pop();
      grp.push(i);
      for (const j of NBR[i]) if (!seen[j] && g[j] === c) { seen[j] = 1; st.push(j); }
    }
    if (grp.length >= minSize) out.push([c, grp]);
  }
  return out;
}

function clearSet(g, gs) {
  const s = new Set();
  for (const [, grp] of gs) for (const i of grp) s.add(i);
  for (const i of [...s]) for (const j of NBR[i]) if (g[j] === OJ) s.add(j);
  return s;
}

function stepScore(gs, chain) {
  let n = 0;
  for (const [, grp] of gs) n += grp.length;
  const cb = CB[Math.min(chain - 1, CB.length - 1)];
  let conn = 0;
  for (const [, grp] of gs) {
    const e = grp.length - NEED;
    conn += e <= 0 ? 0 : e >= 7 ? 10 : e + 1;
  }
  const ncol = new Set(gs.map(q => q[0])).size;
  return n * 10 * Math.max(1, cb + conn + COLB[ncol]);
}

function simulate(g) {
  let chain = 0, score = 0;
  for (;;) {
    gravity(g);
    const gs = findGroups(g, NEED);
    if (!gs.length) return [chain, score];
    chain++;
    score += stepScore(gs, chain);
    for (const i of clearSet(g, gs)) g[i] = 0;
  }
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function ojamaTargets(g, n) {
  const cols = shuffle([...Array(LAYER).keys()]);
  const base = Math.floor(n / LAYER), r = n % LAYER;
  const out = [];
  cols.forEach((c, k) => {
    const x = c % N, z = Math.floor(c / N);
    const t = top(g, x, z);
    for (let j = 0; j < base + (k < r ? 1 : 0); j++) if (t + j < VIS) out.push([x, z, t + j, j]);
  });
  return out;
}

function flipBoard(g, k) {
  const rx = R[k & 3][0];
  const ng = new Array(SIZE).fill(0);
  const moves = [];
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const nx = rx ? x : N - 1 - x, nz = rx ? N - 1 - z : z;
    const ys = [];
    for (let y = 0; y < H; y++) if (g[idx(x, y, z)]) ys.push(y);
    ys.reverse().forEach((y, j) => {
      const c = g[idx(x, y, z)];
      ng[idx(nx, j, nz)] = c;
      moves.push([nx, nz, Math.max(j, VIS - 1 - y), j, c]);
    });
  }
  return [ng, moves];
}

function connectHint(g, ghost) {
  // ペアを影の位置に置いたとき、同じ色でつながる盤面のキューブを調べる（1 つながる / 2 消える）
  const h = g.slice();
  for (const [x, y, z, c] of ghost) if (y >= 0 && y < H) h[idx(x, y, z)] = c;
  const own = new Set(ghost.filter(q => q[1] >= 0 && q[1] < H).map(q => idx(q[0], q[1], q[2])));
  const out = new Map(), seen = new Set();
  for (const [x, y, z, c] of ghost) {
    if (!(y >= 0 && y < VIS) || seen.has(idx(x, y, z))) continue;
    const grp = [], st = [idx(x, y, z)];
    seen.add(st[0]);
    while (st.length) {
      const i = st.pop();
      grp.push(i);
      for (const j of NBR[i]) if (!seen.has(j) && h[j] === c) { seen.add(j); st.push(j); }
    }
    const lv = grp.length >= NEED ? 2 : 1;
    for (const i of grp) {
      const key = (own.has(i) ? "g" : "") + xyz(i).join(",");
      out.set(key, Math.max(out.get(key) || 0, lv));
    }
  }
  return out;
}

// ---------- CPU
function evalBoard(g, colors) {
  let pot = 0;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const t = top(g, x, z);
    if (t >= VIS - 1) continue;
    const i = idx(x, t, z);
    for (const c of colors) {
      if (!NBR[i].some(j => g[j] === c)) continue;
      const h = g.slice();
      h[i] = c;
      pot = Math.max(pot, simulate(h)[0]);
    }
  }
  let conn = 0;
  for (const [, grp] of findGroups(g, 2)) conn += grp.length ** 2;
  let sum = 0, mx = 0;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const t = top(g, x, z); sum += t; mx = Math.max(mx, t); }
  return pot * pot * 60 + conn * 4 - sum * 3
    - (mx > VIS - 4 ? (mx - (VIS - 4)) * 140 : 0) - (mx >= VIS ? 400 : 0);
}

function* candidates(g0, a, b, lv, danger, colors) {
  const out = [];
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) for (const o of ORI) {
    const cx = x + o[0], cz = z + o[2];
    if (!(cx >= 0 && cx < N && cz >= 0 && cz < N)) continue;
    const g = g0.slice();
    if (o[1]) {
      const t = top(g, x, z);
      if (t >= H - 1) continue;
      const [lo, hi] = o[1] > 0 ? [a, b] : [b, a];
      g[idx(x, t, z)] = lo;
      g[idx(x, t + 1, z)] = hi;
    } else {
      const t1 = top(g, x, z), t2 = top(g, cx, cz);
      if (t1 >= H || t2 >= H) continue;
      g[idx(x, t1, z)] = a;
      g[idx(cx, t2, cz)] = b;
    }
    const [ch, sc] = simulate(g);
    let v;
    if (anyAbove(g)) v = -100000;
    else if (ch) v = (ch >= lv.fire || danger) ? 10000 + sc : -300 + evalBoard(g, colors);
    else v = evalBoard(g, colors);
    out.push([v + (Math.random() - 0.5) * lv.noise, x, z, o, g]);
    yield;
  }
  out.sort((p, q) => q[0] - p[0]);
  return out;
}

function* think(f, game) {
  const lv = f.params();
  const [a, b] = game.pairAt(f.seqI - 1);
  let mx = 0;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) mx = Math.max(mx, top(f.g, x, z));
  const danger = f.pending >= 4 || mx >= VIS - 3;
  const cs = yield* candidates(f.g, a, b, lv, danger, game.colors);
  if (lv.depth > 1) {
    const [na, nb] = game.pairAt(f.seqI);
    for (const c of cs.filter(c => c[0] < 10000).slice(0, 4)) {
      const n = yield* candidates(c[4], na, nb, lv, danger, game.colors);
      c[0] = c[0] * 0.3 + (n.length ? Math.min(n[0][0], 9000) : -5000) * 0.7;
    }
    cs.sort((p, q) => q[0] - p[0]);
  }
  if (!cs.length) return { x: 1, z: 1, o: [0, 1, 0] };
  return { x: cs[0][1], z: cs[0][2], o: cs[0][3] };
}

const sameO = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

// ---------- 音（効果音と BGM のファイルを鳴らす）
const CH_SE_P = 4, CH_SE_C = 5, CH_SE_UI = 6;
const SE_MOVE = 0, SE_ROT = 1, SE_LOCK = 2, SE_THUD = 3, SE_WARN = 4, SE_MENU = 5, SE_FLIP = 6, SE_READY = 7;
const SE_CHAIN = 10;
const SE_RUMBLE = 30, SE_WIN = 31, SE_LOSE = 32, SE_ALLCLEAR = 33, SE_START = 34;
const BGM_LEN = 25.6;
const SE_IDS = [0, 1, 2, 3, 4, 5, 6, 7, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 30, 31, 32, 33, 34];
const VOL = 5;   // 書き出した音は小さいので全体を持ち上げる
const CH_GAIN = { bgm: 0.08 * VOL, 4: 0.14 * VOL, 5: 0.08 * VOL, 6: 0.14 * VOL };

const Audio = {
  ctx: null, bufs: {}, bgm: null, chans: {}, gains: {},
  init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    for (const k of Object.keys(CH_GAIN)) {
      const g = this.ctx.createGain();
      g.gain.value = CH_GAIN[k];
      g.connect(this.ctx.destination);
      this.gains[k] = g;
    }
    const load = (name, file) => fetch(file).then(r => r.arrayBuffer())
      .then(b => new Promise((ok, ng) => this.ctx.decodeAudioData(b, ok, ng)))
      .then(buf => { this.bufs[name] = buf; }).catch(() => {});
    for (const i of SE_IDS) load(i, `snd/se${i}.wav`);
    load("bgm", "snd/bgm.m4a");
  },
  unlock() {
    if (this.ctx && this.ctx.state !== "running") this.ctx.resume();
  },
  play(ch, snd) {
    if (!this.ctx || !this.bufs[snd]) return;
    if (this.chans[ch]) { try { this.chans[ch].stop(); } catch (e) { /* 止め済み */ } }
    const s = this.ctx.createBufferSource();
    s.buffer = this.bufs[snd];
    s.connect(this.gains[ch]);
    s.start();
    this.chans[ch] = s;
  },
  bgmPlay(sec) {
    this.bgmStop();
    if (!this.ctx || !this.bufs.bgm) { this.pendingBgm = sec; return; }
    const s = this.ctx.createBufferSource();
    s.buffer = this.bufs.bgm;
    s.loop = true;
    s.connect(this.gains.bgm);
    s.start(0, sec % BGM_LEN);
    this.bgm = s;
  },
  bgmStop() {
    this.pendingBgm = null;
    if (this.bgm) { try { this.bgm.stop(); } catch (e) { /* 止め済み */ } this.bgm = null; }
  },
};

// ---------- 描画の下まわり（論理座標 256x256 で描く）
const canvas = document.getElementById("screen");
const ctx = canvas.getContext("2d");
let frameCount = 0;
let alpha = 1;
const FONT = '"Arial Rounded MT Bold", "Helvetica Neue", Arial, system-ui, sans-serif';

function col(c) { return COLORS[c]; }
function dither(a) { alpha = a; ctx.globalAlpha = a; }
function line(x1, y1, x2, y2, c, w = 1) {
  ctx.strokeStyle = col(c);
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}
function poly(pts, c) {
  ctx.fillStyle = col(c);
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fill();
  // 隣の面とのすき間が見えないよう、同じ色で細くふちどる
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineWidth = 0.5;
  ctx.stroke();
}
function rect(x, y, w, h, c) { ctx.fillStyle = col(c); ctx.fillRect(x, y, w, h); }
function rectb(x, y, w, h, c) {
  ctx.strokeStyle = col(c);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}
function clip(x, y, w, h) { ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); }
function unclip() { ctx.restore(); ctx.globalAlpha = alpha; }

// 文字: sc は拡大率（1 = 高さ6）。col は1色か、上から下への6段の色
function setFont(sc) { ctx.font = `bold ${Math.round(sc * 7 * 10) / 10}px ${FONT}`; }
function tw(s, sc = 2) { setFont(sc); return ctx.measureText(s).width; }
function txt(x, y, s, c, sc = 2, glow = null) {
  setFont(sc);
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  const yy = y - sc * 0.4;
  if (glow !== null) {
    ctx.strokeStyle = col(glow);
    ctx.lineWidth = Math.max(1.5, sc * 1.2);
    ctx.lineJoin = "round";
    ctx.strokeText(s, x, yy);
  }
  if (Array.isArray(c)) {
    const g = ctx.createLinearGradient(0, y, 0, y + sc * 6);
    c.forEach((k, i) => g.addColorStop(i / (c.length - 1), col(k)));
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = col(c);
  }
  ctx.fillText(s, x, yy);
}
function ctext(cx, y, s, c, sc = 2, glow = null) { txt(cx - tw(s, sc) / 2, y, s, c, sc, glow); }
// タイトルロゴ用: 4x6 のドット文字を拡大して描く
const PIXEL_FONT = {
  "A":[2,5,7,5,5,0], "B":[3,5,3,5,3,0], "C":[6,1,1,1,6,0], "D":[3,5,5,5,3,0], "E":[7,1,7,1,7,0], "F":[7,1,7,1,1,0], "G":[6,1,7,5,6,0], "H":[5,5,7,5,5,0],
  "I":[7,2,2,2,7,0], "J":[4,4,4,5,2,0], "K":[5,5,3,5,5,0], "L":[1,1,1,1,7,0], "M":[5,7,7,5,5,0], "N":[3,5,5,5,5,0], "O":[2,5,5,5,2,0], "P":[3,5,3,1,1,0],
  "Q":[2,5,5,7,6,0], "R":[3,5,7,3,5,0], "S":[6,1,2,4,3,0], "T":[7,2,2,2,2,0], "U":[5,5,5,5,6,0], "V":[5,5,5,5,2,0], "W":[5,5,7,7,5,0], "X":[5,5,2,5,5,0],
  "Y":[5,5,2,2,2,0], "Z":[7,4,2,1,7,0], "0":[6,5,5,5,3,0], "1":[2,3,2,2,2,0], "2":[3,4,2,1,7,0], "3":[3,4,2,4,3,0], "4":[5,5,7,4,4,0], "5":[7,1,3,4,3,0],
  "6":[6,1,7,5,7,0], "7":[7,4,2,1,1,0], "8":[7,5,7,5,7,0], "9":[7,5,7,4,3,0], "!":[2,2,2,0,2,0], "-":[0,0,7,0,0,0], "+":[0,2,7,2,0,0], " ":[0,0,0,0,0,0],
};

function pixelText(cx, y, s, c, sc, glow = null) {
  // ドットを sc 倍の四角で描き、まわりに1ドットのにじみ、行ごとに色を変える
  const x0 = cx - (s.length * 4 * sc - sc) / 2;
  const dots = [];
  [...s].forEach((ch, i) => {
    (PIXEL_FONT[ch] || PIXEL_FONT[" "]).forEach((bits, py) => {
      for (let px = 0; px < 4; px++) if (bits >> px & 1) dots.push([x0 + (i * 4 + px) * sc, y + py * sc, py]);
    });
  });
  const e = 0.08;   // 隣の四角とのすき間が見えないよう少し重ねる
  if (glow !== null) {
    ctx.fillStyle = col(glow);
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      for (const [x, yy] of dots) ctx.fillRect(x + dx, yy + dy, sc + e, sc + e);
    }
  }
  const rows = Array.isArray(c) ? c : Array(6).fill(c);
  for (const [x, yy, py] of dots) {
    ctx.fillStyle = col(rows[py]);
    ctx.fillRect(x, yy, sc + e, sc + e);
  }
}

function grad(base, step = 3) { return [0, 1, 2, 3, 4, 5].map(i => base + i * step); }

// ---------- 入力（キー・パッド・マウス/タッチを、押した瞬間とリピートで扱えるようにする）
const Input = {
  down: new Set(), tapped: new Set(), count: new Map(),
  mx: 0, my: 0, pads: [null, null],
  press(id) { this.down.add(id); this.tapped.add(id); },
  release(id) { this.down.delete(id); },
  update() {
    // パッドの状態を読む
    const gps = navigator.getGamepads ? navigator.getGamepads() : [];
    const list = [...gps].filter(Boolean);
    for (let p = 0; p < 2; p++) {
      const gp = list[p] || null;
      this.pads[p] = gp;
      for (let b = 0; b < 17; b++) {
        const id = `P${p + 1}:${b}`;
        if (gp && gp.buttons[b] && gp.buttons[b].pressed) {
          if (!this.down.has(id)) this.press(id);
        } else {
          this.down.delete(id);
        }
      }
    }
    const ids = new Set([...this.down, ...this.tapped, ...this.count.keys()]);
    for (const id of ids) {
      if (this.down.has(id) || this.tapped.has(id)) this.count.set(id, (this.count.get(id) || 0) + 1);
      else this.count.delete(id);
    }
    this.tapped.clear();
  },
  btn(id) { return this.count.has(id); },
  btnp(id) { return this.count.get(id) === 1; },
  rep(id) {   // 押した瞬間と、12フレーム後から5フレームごと
    const c = this.count.get(id);
    if (!c) return false;
    const t = c - 1;
    return t === 0 || (t >= 12 && (t - 12) % 5 === 0);
  },
  axis(pad, a) {
    const gp = this.pads[pad - 1];
    return gp && gp.axes[a] !== undefined ? gp.axes[a] : 0;
  },
  trig(pad) {
    const gp = this.pads[pad - 1];
    if (!gp) return 0;
    return Math.max(gp.buttons[6] ? gp.buttons[6].value : 0, gp.buttons[7] ? gp.buttons[7].value : 0);
  },
};

// 標準配置のパッドのボタン番号
const PB = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
const pad = (p, name) => `P${p}:${PB[name]}`;
const MOUSE = "Mouse";

const KB_1P = {
  left: ["ArrowLeft", "T:left"], right: ["ArrowRight", "T:right"], up: ["ArrowUp", "T:up"], down: ["ArrowDown", "T:down"],
  turn_l: ["KeyQ", "T:turn_l"], turn_r: ["KeyE", "T:turn_r"], rot_l: ["KeyZ"], rot_r: ["KeyX"],
  depth_a: ["KeyA"], depth_b: ["KeyS"], drop: ["Space", "T:drop"], flip: ["KeyC", "T:flip"],
  hide: ["KeyV", "T:hide"], alt: true,
};
// 2人対戦: 1P はキーボードの左側、2P は右側（矢印キーのまわり）
const KB_VS1 = {
  left: ["KeyA", "T:left"], right: ["KeyD", "T:right"], up: ["KeyW", "T:up"], down: ["KeyS", "T:down"],
  turn_l: ["KeyQ", "T:turn_l"], turn_r: ["KeyE", "T:turn_r"], rot_l: ["KeyF"], rot_r: ["KeyG"],
  depth_a: ["KeyR"], depth_b: ["KeyT"], drop: ["KeyX", "T:drop"], flip: ["KeyC", "T:flip"],
  hide: ["KeyV", "T:hide"],
};
const KB_VS2 = {
  left: ["ArrowLeft"], right: ["ArrowRight"], up: ["ArrowUp"], down: ["ArrowDown"],
  turn_l: ["KeyN"], turn_r: ["KeyM"], rot_l: ["KeyK"], rot_r: ["KeyL"],
  depth_a: ["KeyI"], depth_b: ["KeyO"], drop: ["ShiftRight", "Slash"], flip: ["KeyB"], hide: ["KeyJ"],
};

// ---------- フィールド
class Field {
  constructor(game, cpu) {
    this.game = game;
    this.cpu = cpu;
    this.k = 0;
    this.opp = null;
    this.reset();
  }

  reset() {
    this.g = new Array(SIZE).fill(0);
    this.piece = null;
    this.state = "idle";
    this.score = this.carry = this.pending = 0;
    this.chaining = this.allClear = false;
    this.seqI = 0;
    this.flashing = null;
    this.grounded = false;
    this.acc = 0;
    this.plan = null;
    this.thinkCo = null;
    this.cpuT = 0;
    this.cpuSoft = false;
    this.co = null;
    this.wait = 0;
    this.popText = "";
    this.popT = 0;
    this.falling = [];  // 落ちている途中のキューブ [x, z, 高さ, 着地する段, 色]
    this.debris = [];   // 倒されたときに崩れ落ちるキューブ [x, y, z, vx, vy, vz, 色, 待ち]
    this.gauge = 0;
    this.flipAng = 0;
    this.flipK = 0;
    this.focus = false;
  }

  say(s) { this.popText = s; this.popT = 48; }

  params() { return this === this.game.C ? this.game.cpu : this.game.pcpu; }

  sfx(snd, big = true) {
    if (this.game.demo) return;
    if (!this.cpu) {
      if (!big) Audio.play(CH_SE_UI, snd);
      else Audio.play(this === this.game.P ? CH_SE_P : CH_SE_C, snd);
    } else if (big) {
      Audio.play(CH_SE_C, snd);
    }
  }

  fits(p) {
    for (const [x, y, z] of [[p.x, p.y, p.z], [p.x + p.o[0], p.y + p.o[1], p.z + p.o[2]]]) {
      if (!(x >= 0 && x < N && z >= 0 && z < N && y >= 0 && y < H)) return false;
      if (this.g[idx(x, y, z)]) return false;
    }
    return true;
  }

  cells(p) {
    p = p || this.piece;
    const o = p.o;
    return [[p.x, p.y, p.z, p.a], [p.x + o[0], p.y + o[1], p.z + o[2], p.b]];
  }

  spawn() {
    if (anyAbove(this.g)) return this.game.lose(this);
    const [a, b] = this.game.pairAt(this.seqI);
    this.seqI++;
    this.piece = { x: 1, y: VIS, z: 1, o: [0, 1, 0], a, b };
    this.state = "fall";
    this.grounded = false;
    this.acc = 0;
    this.cpuSoft = false;
    if (this.cpu) {
      this.plan = null;
      this.thinkCo = think(this, this.game);
      this.cpuT = this.params().delay * 2;
    }
  }

  move(dx, dz) {
    if (this.state !== "fall") return false;
    const p = { ...this.piece, x: this.piece.x + dx, z: this.piece.z + dz };
    if (this.fits(p)) { this.piece = p; return true; }
    return false;
  }

  // 軸（1個目のキューブ）を列 (tx, tz) へ。今の高さのまま、ふさがっていない列をたどって行ける場合だけ動かす
  moveTo(tx, tz) {
    if (this.state !== "fall") return false;
    const p0 = this.piece;
    if (p0.x === tx && p0.z === tz) return false;
    const seen = new Set([p0.x * N + p0.z]), q = [[p0.x, p0.z]];
    while (q.length) {
      const [x, z] = q.shift();
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nz = z + dz;
        if (seen.has(nx * N + nz) || !this.fits({ ...p0, x: nx, z: nz })) continue;
        if (nx === tx && nz === tz) {
          this.piece = { ...p0, x: nx, z: nz };
          this.sfx(SE_MOVE, false);
          return true;
        }
        seen.add(nx * N + nz);
        q.push([nx, nz]);
      }
    }
    return false;
  }

  moveRel(ix, iz) {
    const r = R[this.k & 3], f = F[this.k & 3];
    let moved = false;
    if (ix) moved = this.move(r[0] * ix, r[1] * ix) || moved;
    if (iz) moved = this.move(f[0] * iz, f[1] * iz) || moved;
    if (moved) this.sfx(SE_MOVE, false);
    return moved;
  }

  rotateTo(o) {
    if (this.state !== "fall") return false;
    for (const s of [[0, 0, 0], [-o[0], -o[1], -o[2]]]) {
      const p = { ...this.piece, o, x: this.piece.x + s[0], y: this.piece.y + s[1], z: this.piece.z + s[2] };
      if (this.fits(p)) { this.piece = p; return true; }
    }
    return false;
  }

  rotate(kind, d) {
    if (this.state !== "fall") return;
    const k = this.k & 3;
    const up = [0, 1, 0];
    const side = kind === "v" ? [R[k][0], 0, R[k][1]] : [-F[k][0], 0, -F[k][1]];
    const cyc = [up, side, [0, -1, 0], [-side[0], 0, -side[2]]];
    if (d < 0) cyc.reverse();
    const i = cyc.findIndex(o => sameO(o, this.piece.o));
    if (i >= 0 && this.rotateTo(cyc[(i + 1) % 4])) this.sfx(SE_ROT, false);
  }

  // 軸 a（単位ベクトル）のまわりに 90° 回す（d = 1 で右ねじの向き）。
  // 向きが変わらない（軸とペアが平行）ときは "same" を返す
  rotateAxis(a, d) {
    if (this.state !== "fall") return false;
    const o = this.piece.o, ax = a.map(v => v * d);
    const dot = ax[0] * o[0] + ax[1] * o[1] + ax[2] * o[2];
    const cr = [ax[1] * o[2] - ax[2] * o[1], ax[2] * o[0] - ax[0] * o[2], ax[0] * o[1] - ax[1] * o[0]];
    const n = cr.map((v, i) => v + dot * ax[i]);
    if (sameO(n, o)) return "same";
    if (this.rotateTo(n)) { this.sfx(SE_ROT, false); return true; }
    return false;
  }

  update(soft) {
    if (this.popT) this.popT--;
    if (this.co) {
      if (this.wait > 0) { this.wait--; return; }
      const r = this.co.next();
      if (r.done) this.co = null;
      else this.wait = r.value || 0;
      return;
    }
    if (this.state !== "fall") return;
    if (this.cpu) {
      this.cpuStep();
      soft = this.cpuSoft;
      if (this.state !== "fall") return;
    }
    const iv = soft ? 0.035 : Math.max(0.15, this.game.baseIv - this.game.t / 400);
    this.acc += DT;
    if (this.acc >= iv) {
      this.acc = 0;
      const p = { ...this.piece, y: this.piece.y - 1 };
      if (this.fits(p)) {
        this.piece = p;
        this.grounded = false;
        if (soft) { this.score++; this.carry++; }
      } else if (this.grounded) {
        this.lock();
      } else {
        this.grounded = true;
        this.acc = soft ? -0.06 : -0.25;
      }
    }
  }

  cpuStep() {
    if (this.plan === null && this.gauge >= GAUGE_MAX && this.params().flip && this.cpuWantsFlip()) {
      this.flip();
      return;
    }
    if (this.plan === null) {
      const t0 = performance.now();
      while (performance.now() - t0 < 4) {
        const r = this.thinkCo.next();
        if (r.done) { this.plan = r.value; break; }
      }
      return;
    }
    this.cpuT -= DT;
    if (this.cpuT > 0) return;
    this.cpuT = this.params().delay;
    const p = this.piece, pl = this.plan;
    if (!sameO(p.o, pl.o)) {
      if (!this.rotateTo(pl.o)) pl.o = p.o;
      return;
    }
    if (p.x !== pl.x) {
      if (!this.move(Math.sign(pl.x - p.x), 0)) pl.x = p.x;
      return;
    }
    if (p.z !== pl.z) {
      if (!this.move(0, Math.sign(pl.z - p.z))) pl.z = p.z;
      return;
    }
    this.cpuSoft = true;
  }

  cpuWantsFlip() {
    const [ng] = flipBoard(this.g, this.k);
    const [ch] = simulate(ng);
    if (ch >= 2) return true;
    let mx = 0;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) mx = Math.max(mx, top(this.g, x, z));
    const danger = this.pending >= 4 || mx >= VIS - 3;
    return ch >= 1 && danger;
  }

  canFlip() { return this.state === "fall" && this.co === null && this.gauge >= GAUGE_MAX; }

  flip() {
    if (!this.canFlip()) return false;
    this.gauge = 0;
    this.state = "flip";
    this.flipK = this.k;
    this.sfx(SE_FLIP);
    this.co = this.flipCo();
    this.wait = 0;
    return true;
  }

  * flipCo() {
    for (let t = 1; t <= FLIP_T; t++) {
      const u = t / FLIP_T;
      this.flipAng = Math.PI * u * u * (3 - 2 * u);
      yield 0;
    }
    // 回し終えた見た目と同じ位置にキューブを置き直し、そこから落とす
    this.flipAng = 0;
    const [ng, moves] = flipBoard(this.g, this.flipK);
    this.g = new Array(SIZE).fill(0);
    this.falling = moves.map(m => [...m]);
    yield* this.fallCubes(0.04);
    this.g = ng;
    yield 6;
    yield* this.chains();
    // 落ちてきたペアが埋まっていたら上へ逃がす
    const p = this.piece;
    while (!this.fits(p) && p.y < H) p.y++;
    if (!this.fits(p)) return this.game.lose(this);
    this.state = "fall";
    this.grounded = false;
    this.acc = 0;
    if (this.cpu) {
      this.plan = null;
      this.thinkCo = think(this, this.game);
    }
  }

  lock() {
    for (const [x, y, z, c] of this.cells()) if (y < H) this.g[idx(x, y, z)] = c;
    this.piece = null;
    this.state = "resolve";
    this.sfx(SE_LOCK, false);
    this.co = this.resolve();
    this.wait = 0;
  }

  * resolve() {
    yield* this.chains();
    if (anyAbove(this.g)) return this.game.lose(this);
    if (this.pending > 0 && !this.opp.chaining) {
      const n = Math.min(27, this.pending);
      this.pending -= n;
      yield* this.fallOjama(n);
    }
    this.spawn();
  }

  * chains() {
    let chain = 0;
    for (;;) {
      const moves = gravityMoves(this.g);
      if (moves.length) {
        // 消えたところへ上のキューブが落ちていく
        this.falling = moves;
        yield* this.fallCubes(0.06);
        yield 4;
      }
      const gs = findGroups(this.g, NEED);
      if (!gs.length) break;
      chain++;
      this.chaining = true;
      this.flashing = clearSet(this.g, gs);
      this.sfx(SE_CHAIN + Math.min(chain, 12));
      yield 27;
      for (const i of this.flashing) this.g[i] = 0;
      const was = this.gauge;
      this.gauge = Math.min(GAUGE_MAX, this.gauge + this.flashing.size);
      if (was < GAUGE_MAX && GAUGE_MAX <= this.gauge && !this.cpu) this.sfx(SE_READY, false);
      this.flashing = null;
      const sc = stepScore(gs, chain);
      this.score += sc;
      this.carry += sc;
      const base = this.cpu ? this.params().target : TARGET;
      const target = Math.max(4, Math.trunc(base / marginRate(this.game.t)));   // マージンタイムで送りやすくなる
      let send = Math.floor(this.carry / target);
      this.carry %= target;
      if (this.allClear) { send += 27; this.allClear = false; }
      const m = Math.min(send, this.pending);
      this.pending -= m;
      this.opp.pending += send - m;
      if (send - m > 0) this.opp.sfx(SE_WARN, false);
      if (chain >= 2) this.say(`${chain} CHAIN!`);
    }
    this.chaining = false;
    if (chain && !this.g.some(Boolean)) {
      this.allClear = true;
      this.say("ALL CLEAR!");
      this.sfx(SE_ALLCLEAR);
    }
  }

  * fallOjama(n) {
    const delay = new Map();
    for (const [x, z, ty, j] of ojamaTargets(this.g, n)) {
      const key = x + "," + z;
      if (!delay.has(key)) delay.set(key, Math.random() * 2);
      // 同じ列は少し間をあけて、下のものから順に着地させる
      this.falling.push([x, z, H + 2 + delay.get(key) + j * 1.35, ty, OJ]);
    }
    this.sfx(SE_RUMBLE);
    yield* this.fallCubes(0.03);
    yield 10;
  }

  * fallCubes(accel) {
    let v = 0, lastThud = -9, frame = 0;
    while (this.falling.length) {
      v = Math.min(v + accel, 0.5);
      let landed = false;
      const rest = [];
      for (const c of this.falling) {
        c[2] -= v;
        if (c[2] <= c[3]) { this.g[idx(c[0], c[3], c[1])] = c[4]; landed = true; }
        else rest.push(c);
      }
      this.falling = rest;
      if (landed && frame - lastThud >= 4) { this.sfx(SE_THUD, false); lastThud = frame; }
      frame++;
      yield 0;
    }
  }
}

// ---------- 擬似3D描画
function rot(v, a, t) {
  // ベクトル v を単位軸 a のまわりに t ラジアン回す（ロドリゲスの公式）
  const c = Math.cos(t), s = Math.sin(t);
  const d = (a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) * (1 - c);
  const cr = [a[1] * v[2] - a[2] * v[1], a[2] * v[0] - a[0] * v[2], a[0] * v[1] - a[1] * v[0]];
  return [0, 1, 2].map(i => v[i] * c + cr[i] * s + a[i] * d);
}

class View {
  constructor(field, ox, oy, w, h) {
    this.f = field;
    this.ox = ox; this.oy = oy; this.w = w; this.h = h;
    this.yaw = 0.35;
    this.elev = 0.5;
    this.dragYaw = null;
  }

  contains(x, y) { return x >= this.ox && x < this.ox + this.w && y >= this.oy && y < this.oy + this.h; }

  basis(e) {
    const D = 21.5, cy = H / 2, yaw = this.yaw;
    const cx = Math.sin(yaw) * Math.cos(e) * D, cyy = cy + Math.sin(e) * D, cz = Math.cos(yaw) * Math.cos(e) * D;
    let fx = -cx, fy = (cy - 0.4) - cyy, fz = -cz;
    let l = Math.hypot(fx, fy, fz);
    fx /= l; fy /= l; fz /= l;
    let rx = -fz, rz = fx;
    l = Math.hypot(rx, rz);
    rx /= l; rz /= l;
    const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
    let cam = [cx, cyy, cz], fv = [fx, fy, fz], rv = [rx, 0, rz], uv = [ux, uy, uz];
    const ang = this.f.flipAng;
    if (ang) {
      // 柱を回す代わりに、カメラを柱の中心まわりに逆向きに回す
      const [ax, az] = R[this.f.flipK & 3];
      const a = [ax, 0, az], c0 = [0, VIS / 2, 0];
      const rc = rot([cam[0] - c0[0], cam[1] - c0[1], cam[2] - c0[2]], a, -ang);
      cam = [c0[0] + rc[0], c0[1] + rc[1], c0[2] + rc[2]];
      fv = rot(fv, a, -ang); rv = rot(rv, a, -ang); uv = rot(uv, a, -ang);
    }
    this.cam = cam; this.fv = fv; this.rv = rv; this.uv = uv;
    this.fp = (this.h / 2) / Math.tan(18 * Math.PI / 180);
    this.sx0 = this.ox + this.w / 2;
    this.sy0 = this.oy + this.h / 2 + 8;
  }

  proj(x, y, z) {
    const [cx, cy, cz] = this.cam;
    const dx = x - cx, dy = y - cy, dz = z - cz;
    const [fx, fy, fz] = this.fv, [rx, ry, rz] = this.rv, [ux, uy, uz] = this.uv;
    const k = this.fp / (dx * fx + dy * fy + dz * fz);
    return [this.sx0 + (dx * rx + dy * ry + dz * rz) * k, this.sy0 - (dx * ux + dy * uy + dz * uz) * k];
  }

  l3(a, b, c) {
    const p = this.proj(...a), q = this.proj(...b);
    line(p[0], p[1], q[0], q[1], c);
  }

  box(x, y, z, ext, merged, c, mode, dist = 24, hl = 0) {
    const wx = x - 1, wy = y + 0.5, wz = z - 1;
    const lo = [wx - ext[0][0], wy - ext[1][0], wz - ext[2][0]];
    const hi = [wx + ext[0][1], wy + ext[1][1], wz + ext[2][1]];
    const P = [];
    for (let i = 0; i < 8; i++) P.push(this.proj(i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]));
    const cam = this.cam;
    const faces = [];
    for (let a = 0; a < 3; a++) for (const s of [0, 1]) {
      if (merged[a][s]) continue;
      if ((cam[a] - (s ? hi[a] : lo[a])) * (s ? 1 : -1) <= 0) continue;
      const b = (a + 1) % 3, d = (a + 2) % 3, base = s << a;
      faces.push([a, s, b, d, [base, base | 1 << b, base | 1 << b | 1 << d, base | 1 << d]]);
    }
    if (mode === "solid" || mode === "flash") {
      const fog = Math.min(0.3, Math.max(0, (dist - 19) * 0.025));
      for (const [a, s, , , q] of faces) {
        let cc;
        if (mode === "flash") cc = FLASH;
        else {
          let lit = 0.22 + 0.78 * Math.max(0, LIGHT[a] * (s ? 1 : -1));
          if (hl === 2) lit += 0.2 + 0.15 * Math.sin(frameCount * 0.25);   // 置けば消えるキューブはゆっくり明滅させる
          cc = FILL(c, Math.trunc((lit - fog) * 15.99));
        }
        poly(q.map(k => P[k]), cc);
      }
    }
    let core, glow;
    if (mode === "solid") { core = hl ? WHITE : BR(c); glow = GLOW(c); }
    else if (mode === "flash") { core = WHITE; glow = WHITE; }
    else { core = c; glow = null; }   // ghost / faint は細い線だけ
    ctx.lineCap = "round";
    for (const [, , b, d, q] of faces) {
      const edges = [[d, 0], [b, 1], [d, 1], [b, 0]];
      for (let e = 0; e < 4; e++) {
        const [ax, sg] = edges[e];
        if (merged[ax][sg]) continue;
        const p = P[q[e]], p2 = P[q[(e + 1) % 4]];
        if (glow !== null) {
          // 光のにじみ: 太く半透明の線を下に敷いてから、明るい芯を引く
          const a0 = ctx.globalAlpha;
          ctx.globalAlpha = a0 * 0.55;
          line(p[0], p[1], p2[0], p2[1], glow, 2.6);
          ctx.globalAlpha = a0;
          line(p[0], p[1], p2[0], p2[1], core, 1.2);
        } else {
          line(p[0], p[1], p2[0], p2[1], core, 0.9);
        }
      }
    }
  }

  ghost() {
    const f = this.f, cs = f.cells();
    const free = (x, y, z) => y >= 0 && (y >= H || !f.g[idx(x, y, z)]);
    let d = 0;
    while (cs.every(c => free(c[0], c[1] - d - 1, c[2]))) d++;
    const g = cs.map(c => [c[0], c[1] - d, c[2], c[3]]).sort((p, q) => p[1] - q[1]);
    for (let i = 0; i < 2; i++) {
      const c = g[i];
      while (c[1] > 0 && free(c[0], c[1] - 1, c[2])
             && !(i === 1 && g[0][0] === c[0] && g[0][2] === c[2] && g[0][1] === c[1] - 1)) c[1]--;
    }
    return g;
  }

  addCells(items, cells, colfn, kind) {
    const E = 0.085;   // 別グループ同士のすき間
    const [cx, cy, cz] = this.cam;
    for (const [x, y, z, c] of cells) {
      const ext = [], merged = [];
      for (let a = 0; a < 3; a++) {
        const pe = [], pm = [];
        for (const s of [-1, 1]) {
          const n = [x, y, z];
          n[a] += s;
          const m = c !== OJ && colfn(n[0], n[1], n[2]) === c;
          pm.push(m);
          pe.push(m ? 0.5 : 0.5 - E);
        }
        ext.push(pe);
        merged.push(pm);
      }
      const dist = Math.hypot(x - 1 - cx, y + 0.5 - cy, z - 1 - cz);
      items.push([dist, x, y, z, c, ext, merged, kind]);
    }
  }

  draw() {
    const f = this.f;
    const target = f.k * Math.PI / 2 + 0.35;
    if (this.dragYaw !== null) this.yaw = this.dragYaw;
    else this.yaw += (target - this.yaw) * 0.2;
    this.basis(this.elev);
    clip(this.ox, this.oy, this.w, this.h);

    // 床
    const fl = [this.proj(-1.5, 0, -1.5), this.proj(1.5, 0, -1.5), this.proj(1.5, 0, 1.5), this.proj(-1.5, 0, 1.5)];
    poly(fl, FLOOR);
    for (const v of [-0.5, 0.5]) {
      this.l3([v, 0, -1.5], [v, 0, 1.5], MG);
      this.l3([-1.5, 0, v], [1.5, 0, v], MG);
    }
    // 段の線（下ほど明るい）
    for (let y = 1; y < VIS; y++) {
      const c = RING + 15 - Math.floor(y * 15 / VIS);
      const cs = [[-1.5, y, -1.5], [1.5, y, -1.5], [1.5, y, 1.5], [-1.5, y, 1.5]];
      for (let i = 0; i < 4; i++) this.l3(cs[i], cs[(i + 1) % 4], c);
    }
    this.frameLines(true);

    // キューブ（奥から順に）
    const bc = (x, y, z) => (x >= 0 && x < N && z >= 0 && z < N && y >= 0 && y < H) ? f.g[idx(x, y, z)] : 0;
    const items = [];
    let hint = new Map();
    const board = [];
    f.g.forEach((c, i) => { if (c) board.push([...xyz(i), c]); });
    if (f.focus) {
      // カメラにいちばん近い1列（3本の柱）をごく薄くして、2列目（中心の列を含む）を見せる
      const [cx_, , cz_] = this.cam;
      let side;
      if (Math.abs(cx_) >= Math.abs(cz_)) {
        const fx = cx_ > 0 ? N - 1 : 0;
        side = (x) => x !== fx;
      } else {
        const fz = cz_ > 0 ? N - 1 : 0;
        side = (x, z) => z !== fz;
      }
      this.addCells(items, board.filter(q => side(q[0], q[2])), (x, y, z) => side(x, z) ? bc(x, y, z) : 0, "center");
      this.addCells(items, board.filter(q => !side(q[0], q[2])), (x, y, z) => side(x, z) ? 0 : bc(x, y, z), "faint");
    } else {
      this.addCells(items, board, bc, "board");
    }
    const none = () => 0;
    this.addCells(items, f.falling.map(c => [c[0], c[2], c[1], c[4]]), none, "board");
    this.addCells(items, f.debris.filter(d => d[1] > -12).map(d => [d[0], d[1], d[2], d[6]]), none, "board");
    if (f.state === "fall" && f.piece) {
      const cs = f.cells();
      const g = this.ghost();
      const pkeys = new Set(cs.map(q => q.slice(0, 3).join(",")));
      // 落ちてくるペアは同じ色でもくっつけず、2つのキューブとして見せる
      this.addCells(items, g.filter(q => !pkeys.has(q.slice(0, 3).join(","))), none, "ghost");
      this.addCells(items, cs, none, "piece");
      if (!f.cpu && f.game.hint) hint = connectHint(f.g, g);
    }
    // 薄くした列を先に描き、残りを奥から順にその上に描く
    items.sort((p, q) => ((p[7] !== "faint") - (q[7] !== "faint")) || (q[0] - p[0]));
    const blink = Math.floor(frameCount / 5) % 2 === 0;
    const fls = f.flashing;
    for (const [dist, x, y, z, c, ext, merged, kind] of items) {
      const key = x + "," + y + "," + z;
      if (kind === "ghost") {
        const on = hint.get("g" + key) === 2 && Math.floor(frameCount / 8) % 2 === 0;
        this.box(x, y, z, ext, merged, on ? WHITE : GH(c), "line");
      } else if (kind !== "piece" && fls && blink && Number.isInteger(y) && fls.has(idx(x, y, z))) {
        this.box(x, y, z, ext, merged, c, "flash", dist);
      } else if (kind === "faint") {
        this.box(x, y, z, ext, merged, FILL(c, hint.get(key) ? 9 : 4), "line");
      } else {
        const hv = kind === "board" || kind === "center" ? (hint.get(key) || 0) : 0;
        this.box(x, y, z, ext, merged, c, "solid", dist, hv);
      }
    }

    // 手前の柱の線はうっすら上に重ねる
    dither(0.45);
    this.frameLines(false);
    dither(1);
    unclip();
  }

  frameLines(all) {
    const [cx, , cz] = this.cam;
    const nx = cx > 0 ? 1.5 : -1.5, nz = cz > 0 ? 1.5 : -1.5;
    const corners = all ? [[-1.5, -1.5], [-1.5, 1.5], [1.5, -1.5], [1.5, 1.5]] : [[nx, nz]];
    for (const [sx, sz] of corners) for (let y = 0; y < VIS; y++) this.l3([sx, y, sz], [sx, y + 1, sz], FRAME + 15 - y);
    for (const [yy, c] of [[0, FRAME + 15], [VIS, FRAME + 4]]) {
      if (all) {
        const cs = [[-1.5, yy, -1.5], [1.5, yy, -1.5], [1.5, yy, 1.5], [-1.5, yy, 1.5]];
        for (let i = 0; i < 4; i++) this.l3(cs[i], cs[(i + 1) % 4], c);
      } else {
        this.l3([nx, yy, nz], [-nx, yy, nz], c);
        this.l3([nx, yy, nz], [nx, yy, -nz], c);
      }
    }
  }
}

// ---------- アプリ本体
class App {
  constructor() {
    this.theme = 0;
    this.idle = 0;
    this.hint = true;
    this.mode = 0;          // 0 = 1人で LEVEL を進める, 1 = 1台で2人対戦
    this.wins = [0, 0];
    this.demo = false;
    this.demoT = 0;
    this.pcpu = cpuParams(10);
    this.bgmT = 0;
    this.level = 1;
    this.cpu = cpuParams(1);
    this.baseIv = 0.6;
    this.trans = null;
    this.bonus = 0;
    this.best = [0, 0];
    this.over = true; this.paused = false;
    this.result = null;
    this.overT = 0;
    this.t = 0;
    this.marginN = 0;
    this.seq = []; this.colors = [];
    this.sticks = [{ dir: [0, 0], t: 0, rs: false }, { dir: [0, 0], t: 0, rs: false }];
    this.drag = null;
    this.P = new Field(this, false);
    this.C = new Field(this, true);
    this.P.opp = this.C; this.C.opp = this.P;
    this.pv = new View(this.P, 4, 4, 104, HGT - 8);
    this.cv = new View(this.C, 148, 4, 104, HGT - 8);
  }

  // --- 試合の管理
  pairAt(i) {
    while (this.seq.length <= i) {
      const pick = () => this.colors[Math.floor(Math.random() * this.colors.length)];
      this.seq.push([pick(), pick()]);
    }
    return this.seq[i];
  }

  vs() { return this.mode === 1 && !this.demo; }

  newMatch() {
    this.over = false; this.paused = false; this.result = null;
    this.trans = null;
    this.seq = [];
    this.colors = [1, 2, 3, 4];
    this.P.reset();
    if (this.vs()) {
      // 2人対戦: 同じ順番のペアで同時に始める。速さは LEVEL 4 くらいから
      this.C.cpu = false;
      this.C.reset();
      this.level = 1; this.baseIv = 0.55; this.t = 0;
      this.marginN = 0;
      this.P.spawn();
      this.C.spawn();
    } else {
      this.C.cpu = true;
      this.P.spawn();
      this.startLevel(1);
    }
    if (!this.demo) Audio.play(CH_SE_P, SE_START);
    this.bgmT = 0;
    Audio.bgmPlay(0);
  }

  startLevel(level) {
    this.level = level;
    this.cpu = cpuParams(level);
    this.baseIv = level <= 3 ? [0.9, 0.8, 0.7][level - 1] : Math.max(0.3, 0.6 - 0.02 * (level - 1));
    this.t = 0;
    this.marginN = 0;
    this.C.reset();
    this.C.seqI = this.P.seqI;
    this.C.spawn();
  }

  lose(f) {
    if (this.over || this.trans !== null) return;
    if (this.demo) return this.endDemo();
    if (this.vs()) {
      const win = f === this.P ? 1 : 0;
      this.wins[win]++;
      this.over = true;
      f.state = "over";
      this.result = win ? "2P WIN!" : "1P WIN!";
      this.overT = 60;
      Audio.bgmStop();
      Audio.play(CH_SE_P, SE_WIN);
      return;
    }
    if (f === this.C) return this.levelClear();
    this.over = true;
    f.state = "over";
    this.overT = 48;
    this.result = "GAME OVER";
    if (this.level > this.best[0] || (this.level === this.best[0] && this.P.score > this.best[1])) {
      this.best = [this.level, this.P.score];
    }
    Audio.bgmStop();
    Audio.play(CH_SE_P, SE_LOSE);
  }

  levelClear() {
    // 敵の柱が崩れ落ち、次の LEVEL の敵が出てくる。自分の盤面はそのまま止めておく
    const C = this.C, P = this.P;
    const cells = [];
    C.g.forEach((c, i) => { if (c) cells.push([...xyz(i), c]); });
    for (const c of C.falling) cells.push([c[0], c[2], c[1], c[4]]);
    if (C.piece) for (const q of C.cells()) cells.push(q);
    C.debris = cells.map(([x, y, z, c]) => [x, y, z, (Math.random() - 0.5) * 0.06, 0.05 + Math.random() * 0.1,
      (Math.random() - 0.5) * 0.06, c, Math.trunc(y * 2 + Math.random() * 8)]);
    C.g = new Array(SIZE).fill(0);
    C.falling = []; C.piece = null; C.flashing = null; C.co = null;
    C.state = "ko";
    C.pending = P.pending = 0;
    this.bonus = 1000 * this.level;
    P.score += this.bonus;
    this.trans = 0;
    Audio.play(CH_SE_P, SE_WIN);
  }

  updateTrans() {
    this.trans++;
    for (const d of this.C.debris) {
      if (d[7] > 0) { d[7]--; continue; }
      d[0] += d[3]; d[2] += d[5]; d[1] += d[4]; d[4] -= 0.018;
    }
    if (this.trans === 80) {
      this.C.debris = [];
      Audio.play(CH_SE_UI, SE_START);
    }
    if (this.trans >= T_CLEAR) {
      this.trans = null;
      this.startLevel(this.level + 1);
    }
  }

  setPaused(on) {
    this.paused = on;
    if (on) Audio.bgmStop();
    else Audio.bgmPlay(this.bgmT);
  }

  overlayOn() { return (this.over && this.overT === 0) || this.paused; }

  // --- 入力
  startDemo() {
    this.demo = true;
    this.P.cpu = true;
    this.resetViews();
    this.newMatch();
    this.startLevel(2 + Math.ceil(Math.random() * 7));
    this.demoT = 60 * 45;
  }

  endDemo() {
    this.demo = false;
    this.P.cpu = false;
    this.over = true; this.result = null; this.overT = 0;
    this.trans = null;
    this.idle = 0;
    Audio.bgmStop();
  }

  anyInput() {
    const ids = ["Enter", "Space", "Escape", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "KeyZ", "KeyX", MOUSE,
                 ...TOUCH_IDS];
    for (const n of ["START", "A", "B", "X", "Y", "LEFT", "RIGHT", "UP", "DOWN"]) ids.push(pad(1, n), pad(2, n));
    return ids.some(id => Input.btnp(id));
  }

  resetViews() {
    for (const f of [this.P, this.C]) { f.k = 0; f.focus = false; }
    for (const v of [this.pv, this.cv]) { v.elev = 0.5; v.yaw = 0.35; v.dragYaw = null; }
  }

  update() {
    Input.update();
    frameCount++;
    if (Audio.pendingBgm != null && Audio.bufs.bgm) Audio.bgmPlay(Audio.pendingBgm);
    if (this.overT) this.overT--;
    if (this.demo) {
      // デモ中: 何か押したらタイトルへ戻る。決着がつくか時間切れでも戻る
      this.demoT--;
      if (this.anyInput() || this.demoT <= 0) return this.endDemo();
      this.bgmT += DT;
      if (this.trans !== null) return this.updateTrans();
      this.t += DT;
      this.P.update(false);
      this.C.update(false);
      return;
    }
    const enter = Input.btnp("Enter") || Input.btnp(pad(1, "START")) || Input.btnp(pad(2, "START"));
    if (this.over) {
      if (this.overT === 0) {
        this.idle++;
        if (this.anyInput() || this.drag !== null) this.idle = 0;
        if (this.idle >= 60 * 10) return this.startDemo();   // 10秒ほっておくとデモが始まる
        this.menuInput(enter);
      }
      this.touchInput();
      return;
    }
    if (Input.btnp("KeyP") || Input.btnp("T:pause") || Input.btnp(pad(1, "START")) || Input.btnp(pad(2, "START")) || (this.paused && enter)) {
      this.setPaused(!this.paused);
      return;
    }
    if (this.paused) {
      if (Input.btnp(MOUSE) || Input.btnp("T:cube")) this.setPaused(false);
      return;
    }
    this.bgmT += DT;
    this.touchInput();
    if (this.trans !== null) { this.updateTrans(); return; }
    if (Input.btnp("KeyH")) this.hint = !this.hint;
    let soft1, soft2 = false;
    if (this.vs()) {
      soft1 = this.humanInput(this.P, this.pv, KB_VS1, 1);
      soft2 = this.humanInput(this.C, this.cv, KB_VS2, 2);
    } else {
      soft1 = this.humanInput(this.P, this.pv, KB_1P, 1);
    }
    this.t += DT;
    const n = marginSteps(this.t);
    if (n > this.marginN) {   // マージンタイムが始まった／一段強くなった
      this.marginN = n;
      for (const f of [this.P, this.C]) f.say(n === 1 ? "MARGIN TIME!" : "ATTACK UP!");
      Audio.play(CH_SE_UI, SE_WARN);
    }
    this.P.update(soft1);
    this.C.update(soft2);
  }

  menuInput(enter) {
    let m = ["ArrowUp", "ArrowDown", "T:up", "T:down", pad(1, "UP"), pad(1, "DOWN")].some(k => Input.btnp(k));
    if (Input.btnp(MOUSE) && Input.my >= 80 && Input.my < 92) m = true;   // モードの行をタップで切り替え
    if (m) {
      this.mode = 1 - this.mode;
      this.wins = [0, 0];
      Audio.play(CH_SE_UI, SE_MENU);
      return;
    }
    let d = 0;
    if (Input.btnp("ArrowLeft") || Input.btnp("T:left") || Input.btnp(pad(1, "LEFT"))) d = -1;
    if (Input.btnp("ArrowRight") || Input.btnp("T:right") || Input.btnp(pad(1, "RIGHT"))) d = 1;
    if (["T:drop", "T:cube"].some(k => Input.btnp(k))) enter = true;
    if (Input.btnp(MOUSE)) {
      if (Input.my >= 92 && Input.my < 116) d = 1;   // 色の行をタップすると次の組み合わせへ
      else enter = true;
    }
    if (d) {
      this.theme = (this.theme + d + THEMES.length) % THEMES.length;
      COLORS = buildPalette(THEMES[this.theme][1]);
      Audio.play(CH_SE_UI, SE_MENU);
    } else if (enter) {
      if (!this.result) this.resetViews();
      this.newMatch();
    }
  }

  touchInput() {
    // 盤面をドラッグ: 左右で柱を回す（離すと90°単位で止まる）、上下で見下ろす角度
    const mx = Input.mx, my = Input.my;
    const views = [[this.pv, this.P]];
    if (this.vs()) views.push([this.cv, this.C]);
    if (Input.btnp(MOUSE) && !this.overlayOn()) {
      for (const [v, f] of views) {
        if (!this.over && this.inGauge(v, mx, my)) { f.flip(); return; }   // ゲージをタップで反転
        if (!v.contains(mx, my)) continue;
        // スマホ: 自分の盤をなぞるとキューブが動く（場の回転は TURN ボタンだけ）
        if (Layout.touch && f === this.P) this.drag = { move: true, v, f, x: mx, y: my, ax: 0, ay: 0 };
        else this.drag = { v, f, x: mx, y: my, k: f.k, yaw: f.k * Math.PI / 2 + 0.35, elev: v.elev };
      }
    }
    if (this.drag === null) return;
    const { v, f } = this.drag;
    if (this.drag.move) {
      const d = this.drag;
      if (!Input.btn(MOUSE)) { this.drag = null; return; }
      d.ax += mx - d.x; d.ay += my - d.y;
      d.x = mx; d.y = my;
      while (Math.abs(d.ax) >= MOVE_STEP) {
        const s = Math.sign(d.ax);
        d.ax -= s * MOVE_STEP;
        if (!f.moveRel(s, 0)) d.ax = 0;
        else if (navigator.vibrate) navigator.vibrate(6);
      }
      while (Math.abs(d.ay) >= MOVE_STEP) {
        const s = Math.sign(d.ay);
        d.ay -= s * MOVE_STEP;
        if (!f.moveRel(0, -s)) d.ay = 0;   // 上へなぞると奥へ
        else if (navigator.vibrate) navigator.vibrate(6);
      }
      return;
    }
    if (Input.btn(MOUSE)) {
      const off = -(mx - this.drag.x) * 0.032;
      v.dragYaw = this.drag.yaw + off;
      if (f.state !== "flip") f.k = this.drag.k + Math.round(off / (Math.PI / 2));
      v.elev = Math.min(1.45, Math.max(0.08, this.drag.elev + (my - this.drag.y) * 0.014));
    } else {
      // 離したら最寄りの90°へ。今の見た目の角度から滑らかに戻す
      if (v.dragYaw !== null) v.yaw = v.dragYaw;
      v.dragYaw = null;
      this.drag = null;
    }
  }

  gaugeRect(v) { return [v.ox + 3, v.oy + v.h - 20, 54, 17]; }

  inGauge(v, x, y) {
    const [gx, gy, gw, gh] = this.gaugeRect(v);
    return x >= gx && x < gx + gw && y >= gy && y < gy + gh;
  }

  humanInput(P, v, kb, p) {
    // 人が動かす盤面の入力。kb はキーの割り当て、p はパッドの番号（1 か 2）
    const hit = name => (kb[name] || []).some(k => Input.btnp(k));
    const repAny = name => (kb[name] || []).some(k => Input.rep(k));
    if (hit("flip") || Input.btnp(pad(p, "R3"))) P.flip();
    P.focus = kb.hide.some(k => Input.btn(k)) || Input.btn(pad(p, "L3"));
    const k0 = P.k;
    const alt = kb.alt && (Input.btn("AltLeft") || Input.btn("AltRight"));
    if (alt) {
      if (Input.btnp("ArrowLeft")) P.k++;
      if (Input.btnp("ArrowRight")) P.k--;
      if (Input.btn("ArrowUp")) v.elev = Math.min(1.45, v.elev + DT * 1.4);
      if (Input.btn("ArrowDown")) v.elev = Math.max(0.08, v.elev - DT * 1.4);
    } else {
      if (repAny("left")) P.moveRel(-1, 0);
      if (repAny("right")) P.moveRel(1, 0);
      if (repAny("up")) P.moveRel(0, 1);
      if (repAny("down")) P.moveRel(0, -1);
    }
    if (Input.rep(pad(p, "LEFT"))) P.moveRel(-1, 0);
    if (Input.rep(pad(p, "RIGHT"))) P.moveRel(1, 0);
    if (Input.rep(pad(p, "UP"))) P.moveRel(0, 1);
    if (Input.rep(pad(p, "DOWN"))) P.moveRel(0, -1);

    if (hit("turn_l") || Input.btnp(pad(p, "LB"))) P.k++;
    if (hit("turn_r") || Input.btnp(pad(p, "RB"))) P.k--;
    if (hit("rot_l") || Input.btnp(pad(p, "B"))) P.rotate("v", -1);
    if (hit("rot_r") || Input.btnp(pad(p, "A"))) P.rotate("v", 1);
    if (hit("depth_a") || Input.btnp(pad(p, "X"))) P.rotate("d", 1);
    if (hit("depth_b") || Input.btnp(pad(p, "Y"))) P.rotate("d", -1);

    // 左スティック（押しっぱなしでリピート）
    const st = this.sticks[p - 1];
    const th = 0.5;
    const lx = Input.axis(p, 0), ly = Input.axis(p, 1);
    const d = [(lx > th) - (lx < -th), (ly < -th) - (ly > th)];
    if (d[0] !== st.dir[0] || d[1] !== st.dir[1]) {
      st.dir = d; st.t = 13;
      if (d[0] || d[1]) P.moveRel(d[0], d[1]);
    } else if (d[0] || d[1]) {
      st.t--;
      if (st.t <= 0) { st.t = 7; P.moveRel(d[0], d[1]); }
    }
    // 右スティック: 左右で柱を回す、上下で角度
    const rx = Input.axis(p, 2), ry = Input.axis(p, 3);
    if (Math.abs(rx) > 0.6 && !st.rs) { st.rs = true; P.k += rx > 0 ? -1 : 1; }
    else if (Math.abs(rx) < 0.3) st.rs = false;
    if (Math.abs(ry) > 0.15) v.elev = Math.min(1.45, Math.max(0.08, v.elev + ry * DT * 1.6));

    if (P.state === "flip") P.k = k0;   // 反転中は柱の向きを変えない
    return kb.drop.some(k => Input.btn(k)) || Input.trig(p) > 0.3;
  }

  // --- 描画
  draw() {
    // 画面全体（ボタンの場所も含む）を塗ってから、ゲーム画面を所定の位置に描く
    ctx.fillStyle = col(BG);
    ctx.fillRect(0, 0, Layout.LW, Layout.LH);
    // スマホ（タッチ操作）では自分の盤を右に置く
    this.pv.ox = Layout.touch ? 148 : 4;
    this.cv.ox = Layout.touch ? 4 : 148;
    ctx.save();
    ctx.translate(Layout.gx, Layout.gy);
    this.drawGame();
    ctx.restore();
    if (Layout.touch) Touch.draw(this);
  }

  drawGame() {
    this.drawBg();
    for (const v of [this.pv, this.cv]) rectb(v.ox - 1, v.oy - 1, v.w + 2, v.h + 2, CY_DIM);
    this.pv.draw();
    this.cv.draw();
    const tags = this.vs() ? ["1P", "2P"] : ["YOU", "CPU"];
    [[this.pv, tags[0]], [this.cv, tags[1]]].forEach(([v, tag]) => {
      const f = v.f;
      txt(v.ox + 5, v.oy + 5, tag, WHITE, 1, CY_MID);
      if (v === this.cv && this.trans !== null) return;   // 敵の入れ替わり中は、倒した敵のスコアやゲージを出さない
      this.drawPending(f.pending, v.ox + v.w / 2, v.oy + 15);
      const s = String(f.score);
      txt(v.ox + v.w - 5 - tw(s, 2), v.oy + v.h - 17, s, grad(SCORE, 2), 2, CY_DIM);
      this.drawGauge(v);
      if (f.popT) ctext(v.ox + v.w / 2, v.oy + 60, f.popText, grad(POP, 3), 2, MG_DIM);
    });
    this.drawMid();
    if (this.trans !== null) this.drawTrans();
    if (this.demo) this.drawDemo();
    if (this.overlayOn()) this.drawOverlay();
  }

  drawDemo() {
    rect(0, 216, W, 40, BG);
    line(0, 216.5, W, 216.5, MG_MID);
    pixelText(W / 2, 222, "BECUBECU", grad(TITLE, 3), 2, MG_DIM);
    if (Math.floor(frameCount / 20) % 2 === 0) ctext(W / 2, 241, "DEMO PLAY  -  PRESS START", GOLD, 1);
  }

  drawTrans() {
    const v = this.cv, t = this.trans;
    const cx = v.ox + v.w / 2, cy = v.oy + v.h / 2;
    if (t < 80) {
      if (t < 6) {   // 倒した瞬間に画面を白く光らせる
        dither(1 - t / 6);
        rect(v.ox, v.oy, v.w, v.h, WHITE);
        dither(1);
      }
      const y = cy - 40 + Math.max(0, 12 - t) * 3;
      ctext(cx, y, "CLEAR!", grad(POP, 3), 3, MG_DIM);
      if (t > 20) ctext(cx, y + 26, `BONUS +${this.bonus}`, SCORE, 1);
    } else {
      const u = t - 80;
      // 「LEVEL n」が上から降りてきて止まる
      const y = cy - 40 - Math.max(0, 20 - u) * 4;
      ctext(cx, y, "LEVEL", MUTE, 2, BG);
      ctext(cx, y + 16, String(this.level + 1), grad(TITLE, 3), 4, MG_DIM);
      if (u > 30) {
        if (T_CLEAR - t > 24) {
          if (Math.floor(t / 8) % 2 === 0) ctext(cx, y + 48, "READY", GOLD, 2, BG);
        } else {
          ctext(cx, y + 46, "GO!", grad(POP, 3), 3, MG_DIM);
        }
      }
    }
  }

  drawBg() {
    const g = ctx.createLinearGradient(0, 0, 0, HGT);
    g.addColorStop(0, col(BG_GRAD));
    g.addColorStop(0.5, col(BG_GRAD + 12));
    g.addColorStop(1, col(BG_GRAD + 31));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, HGT);
  }

  drawGauge(v) {
    const f = v.f;
    const [gx, gy, gw] = this.gaugeRect(v);
    const full = f.gauge >= GAUGE_MAX;
    const on = full && Math.floor(frameCount / 10) % 2 === 0;
    if (f.state === "flip") txt(gx + 2, gy + 1, "FLIP!!", POP, 1);
    else if (full) txt(gx + 2, gy + 1, "FLIP OK", on ? GOLD : WHITE, 1);
    else txt(gx + 2, gy + 1, "FLIP", MUTE, 1);
    const bx = gx + 2, by = gy + 9, bw = gw - 4, bh = 6;
    rect(bx, by, bw, bh, PANEL);
    const n = f.gauge * (bw - 2) / GAUGE_MAX;
    if (n > 0) {   // 左のシアンから右のマゼンタへ
      const g = ctx.createLinearGradient(bx + 1, 0, bx + 1 + bw - 2, 0);
      g.addColorStop(0, col(TITLE + 15));
      g.addColorStop(1, col(TITLE));
      ctx.fillStyle = g;
      ctx.fillRect(bx + 1, by + 1, n, bh - 2);
    }
    rectb(bx, by, bw, bh, on ? GOLD : LINE);
  }

  drawPending(n, cx, y) {
    if (!n) return;
    const l = Math.floor(n / 27), r = n % 27, m = Math.floor(r / 9), s = r % 9;
    const sizes = [...Array(Math.min(l, 4)).fill(7), ...Array(m).fill(5), ...Array(s).fill(3)];
    const label = String(n);
    const total = sizes.reduce((a, b) => a + b, 0) + 2 * sizes.length + tw(label, 1);
    let x = cx - total / 2;
    for (const sz of sizes) {
      rect(x, y + 7 - sz, sz, sz, FILL(OJ, 6));
      rectb(x, y + 7 - sz, sz, sz, sz === 7 ? WHITE : BR(OJ));
      x += sz + 2;
    }
    txt(x, y + 1, label, WHITE, 1);
  }

  drawPair(pr, x, y, sz) {
    [pr[1], pr[0]].forEach((c, k) => {
      const yy = y + k * (sz + 2);
      rect(x, yy, sz, sz, FILL(c, 8));
      rect(x + 1, yy + 1, sz - 2, Math.max(1, Math.floor(sz / 4)), FILL(c, 15));
      rectb(x, yy, sz, sz, BR(c));
    });
  }

  drawMid() {
    const cx = W / 2;
    rect(112, 4, 32, HGT - 8, PANEL);
    rectb(112, 4, 32, HGT - 8, LINE);
    ctext(cx, 11, "NEXT", MUTE, 1);
    if (this.seq.length) {
      this.drawPair(this.pairAt(this.P.seqI), 116, 22, 11);
      this.drawPair(this.pairAt(this.P.seqI + 1), 132, 30, 7);
    }
    if (this.vs()) {
      ctext(cx, 88, "WINS", MUTE, 1);
      ctext(cx, 98, `${this.wins[0]}-${this.wins[1]}`, grad(TITLE, 3), Math.max(...this.wins) >= 10 ? 1 : 2, MG_DIM);
    } else {
      ctext(cx, 88, "LEVEL", MUTE, 1);
      const s = String(this.level);
      ctext(cx, 98, s, grad(TITLE, 3), s.length <= 3 ? 2 : 1, MG_DIM);
    }
    this.drawMargin(cx, 124);
    ctext(cx, 165, this.vs() ? "2P" : "CPU", MUTE, 1);
    ctext(cx, 173, "NEXT", MUTE, 1);
    if (this.seq.length) {
      this.drawPair(this.pairAt(this.C.seqI), 119, 184, 7);
      this.drawPair(this.pairAt(this.C.seqI + 1), 130, 184, 7);
    }
  }

  drawMargin(cx, y) {
    // マージンタイムまでの残り秒数、始まってからはおじゃまの倍率
    if (this.trans !== null || !this.seq.length) return;
    const n = marginSteps(this.t);
    if (n === 0) {
      ctext(cx, y, "MARGIN", MUTE, 1);
      ctext(cx, y + 10, String(Math.trunc(MARGIN_START - this.t) + 1), WHITE, 1);
    } else {
      const on = Math.floor(frameCount / 15) % 2 === 0;
      ctext(cx, y, "MARGIN", on ? GOLD : POP, 1);
      ctext(cx, y + 10, `x${marginRate(this.t).toFixed(1)}`, GOLD, 1);
    }
  }

  drawOverlay() {
    this.drawBg();
    const cx = W / 2;
    if (this.paused) {
      pixelText(cx, 100, "PAUSE", grad(TITLE, 3), 5, MG_DIM);
      ctext(cx, 145, "P / START / TAP : RESUME", MUTE, 1);
      return;
    }
    const vs = this.mode === 1;
    if (this.result) pixelText(cx, 24, this.result, grad(TITLE, 3), 4, MG_DIM);
    else pixelText(cx, 24, "BECUBECU", grad(TITLE, 3), 5, MG_DIM);   // ロゴはドット文字
    if (this.result && vs) {
      ctext(cx, 58, `1P  ${this.wins[0]} - ${this.wins[1]}  2P`, WHITE, 2);
    } else if (this.result) {
      ctext(cx, 56, `LEVEL ${this.level}`, WHITE, 2);
      ctext(cx, 72, `SCORE ${this.P.score}`, SCORE, 1);
    } else if (vs) {
      ctext(cx, 62, "LINK 4+ SAME COLORS IN 3D.", MUTE, 1);
      ctext(cx, 71, "TWO PLAYERS ON ONE SCREEN.", MUTE, 1);
    } else {
      ctext(cx, 62, "LINK 4+ SAME COLORS IN 3D.", MUTE, 1);
      ctext(cx, 71, "BEAT CPU AFTER CPU. HOW FAR CAN YOU GO?", MUTE, 1);
    }
    const mode = vs ? "2P  VS" : "1P  ENDLESS";
    ctext(cx, 84, `MODE  ${mode}`, Math.floor(frameCount / 30) % 2 ? GOLD : WHITE, 1);
    ctext(cx, 96, `COLORS  <  ${THEMES[this.theme][0]}  >`, WHITE, 1);
    for (let i = 0; i < NCOL; i++) {   // 選んだ4色の見本
      const x = cx - 22 + i * 12;
      rect(x, 105, 8, 8, FILL(i + 1, 8));
      rect(x + 1, 106, 6, 2, FILL(i + 1, 15));
      rectb(x, 105, 8, 8, BR(i + 1));
    }
    if (this.best[0] && !vs) ctext(cx, 118, `BEST  LEVEL ${this.best[0]}  SCORE ${this.best[1]}`, GOLD, 1);
    if (Layout.touch) {
      const th = [
        ["MOVE", "DRAG YOUR BOARD / TAP THE GRID"],
        ["CUBE", "SWIPE: ROLL   EDGE: TWIST"],
        ["", "TAP: SPIN (LEFT/RIGHT HALF)"],
        ["DROP", "HOLD TO DROP FAST"],
        ["TURN", "TURN PILLAR 90"],
        ["FLIP", "FLIP PILLAR (GAUGE FULL)"],
        ["HIDE", "HOLD: HIDE FRONT ROW"],
        ["TAP", "MODE / COLORS ROW TO CHANGE"],
      ];
      th.forEach(([k, d], i) => {
        const y = 130 + i * 10.5;
        txt(cx - 92, y, k, CY, 1);
        txt(cx - 48, y, d, MUTE, 1);
      });
      if (Math.floor(frameCount / 20) % 2 === 0) {
        ctext(cx, 234, this.result ? "TAP TO RETRY" : "TAP TO START", GOLD, 2);
      }
      return;
    }
    const help = vs ? [
      ["1P", "W/A/S/D  MOVE (W = AWAY)"],
      ["", "F/G R/T  ROTATE   Q/E  TURN"],
      ["", "X  DROP   C  FLIP   V  HIDE FRONT"],
      ["2P", "ARROWS  MOVE (UP = AWAY)"],
      ["", "K/L I/O  ROTATE   N/M  TURN"],
      ["", "R-SHIFT  DROP   B  FLIP   J  HIDE"],
      ["PADS", "PAD 1 = 1P   PAD 2 = 2P"],
      ["UP/DOWN", "CHANGE MODE"],
      ["P", "PAUSE"],
    ] : [
      ["ARROWS", "MOVE  (UP = AWAY)"],
      ["Z / X", "ROTATE (SCREEN PLANE)"],
      ["A / S", "ROTATE (DEPTH)"],
      ["DRAG", "TURN / TILT THE PILLAR"],
      ["Q / E", "TURN PILLAR 90 (OR ALT+L/R)"],
      ["SPACE", "DROP FAST"],
      ["C / TAP", "FLIP PILLAR (GAUGE FULL)"],
      ["H / V", "HINT ON-OFF / HOLD: HIDE FRONT"],
      ["UP/DOWN", "CHANGE MODE"],
    ];
    help.forEach(([k, d], i) => {
      const y = 130 + i * 9;
      txt(cx - 85, y, k, CY, 1);
      txt(cx - 45, y, d, MUTE, 1);
    });
    ctext(cx, 214, "PAD: STICK MOVE  A/B X/Y ROTATE", MUTE, 1);
    ctext(cx, 223, "LB/RB TURN  LT/RT DROP  R3 FLIP  L3 HIDE", MUTE, 1);
    if (Math.floor(frameCount / 20) % 2 === 0) {
      ctext(cx, 240, this.result ? "RETRY: ENTER / START / TAP" : "PRESS ENTER / START / TAP", GOLD, 1);
    }
  }
}

// ---------- 起動
const app = new App();
Audio.init();

// ---------- 画面の割り付け
// スマホ（タッチ）のときは、ゲーム画面の下（縦持ち）か左右（横持ち）にボタンを置く
const Layout = { LW: W, LH: HGT, gx: 0, gy: 0, touch: false, kind: "none" };
const MOVE_STEP = 14;    // スマホで盤をなぞったとき、この距離ごとに1列動く（論理座標）
const PANEL_H = 176;   // 縦持ちのボタン置き場の高さ（論理座標）
const SIDE_W = 132;    // 横持ちの左右のボタン置き場の幅

function resize() {
  const vw = window.innerWidth, vh = window.innerHeight;
  let LW = W, LH = HGT, gx = 0, gy = 0, kind = "none";
  if (Layout.touch) {
    if (vh >= vw) {
      // 縦持ち: 幅いっぱいにゲーム画面、その下にボタン
      LH = Math.min(HGT + PANEL_H, Math.max(HGT + 120, vh / (vw / W)));
      kind = "portrait";
    } else {
      // 横持ち: 高さいっぱいにゲーム画面、左右にボタン
      LW = Math.min(W + SIDE_W * 2, Math.max(W + 200, vw / (vh / HGT)));
      gx = (LW - W) / 2;
      kind = "landscape";
    }
  }
  const scale = Math.min(vw / LW, vh / LH);
  const dpr = window.devicePixelRatio || 1;
  canvas.style.width = Math.floor(LW * scale) + "px";
  canvas.style.height = Math.floor(LH * scale) + "px";
  canvas.width = Math.round(LW * scale * dpr);
  canvas.height = Math.round(LH * scale * dpr);
  const s = canvas.width / LW;
  ctx.setTransform(s, 0, 0, s, 0, 0);
  Object.assign(Layout, { LW, LH, gx, gy, kind });
  Touch.layout();
}

// ---------- タッチのボタン
const TOUCH_IDS = ["T:turn_l", "T:turn_r", "T:cube", "T:grid",
                   "T:drop", "T:flip", "T:hide", "T:pause"];
const CUBE_STEP = 0.5;      // 回転キューブ: 半径に対してこの割合だけ指を動かすと 90° 回る
const CUBE_TWIST = 0.6;     // 半径のこの割合より外側から始めたドラッグは「縁をなぞる」（画面内の回転）

const Touch = {
  buttons: [],          // { id, x, y, w, h, round, icon, label }
  owner: new Map(),     // 指（pointerId）→ 押しているボタンの id
  gamePointer: null,    // ゲーム画面をさわっている指
  cube: null,           // 回転キューブをさわっている指の状態
  cubeAnim: null,       // 指を離したあと、途中まで回した見た目を戻すための状態
  grid: null,           // 3x3 マスをさわっている指 { pid, cell }

  layout() {
    const B = [];
    const add = (id, x, y, w, h, icon, label = "", round = false) => B.push({ id, x, y, w, h, icon, label, round });
    // 3x3 マス: 盤面を真上から見た図。置きたい列をタップ（指をすべらせてもよい）
    const grid = (cx, cy, s) => add("T:grid", cx - s / 2, cy - s / 2, s, s, "grid");
    // 回転キューブ: 落ちてくるペアを大きく映した円。指でくりくり回す
    const cube = (cx, cy, r) => add("T:cube", cx - r, cy - r, r * 2, r * 2, "cube", "", true);
    if (Layout.kind === "portrait") {
      const y0 = HGT, ph = Layout.LH - HGT;
      const k = Math.min(1, ph / PANEL_H);     // 置き場が狭いときは全体を縮める
      const Y = v => y0 + v * k;
      // 上の列: 一時停止, HIDE, FLIP …… TURN, TURN（よく使う TURN を右手の親指の近くに）
      add("T:pause", 6, Y(6), 28, 22 * k, "pause");
      add("T:hide", 40, Y(6), 40, 22 * k, "", "HIDE");
      add("T:flip", 84, Y(6), 50, 22 * k, "", "FLIP");
      add("T:turn_l", 154, Y(6), 46, 22 * k, "turn_l", "TURN");
      add("T:turn_r", 204, Y(6), 46, 22 * k, "turn_r", "TURN");
      const s1 = 34 * Math.min(1, k * 1.08), g1 = 35 * k;   // 3x3 マスの大きさの目安
      grid(55, Y(98), Math.min(104, 2 * g1 + s1));
      cube(203, Y(100), Math.min(50, 48 * k + 4));
      add("T:drop", 110, Y(66), 36, 96 * k, "drop", "DROP");
    } else if (Layout.kind === "landscape") {
      const sw = Layout.gx;   // 左右の置き場の幅
      const k = Math.min(1, sw / SIDE_W);
      const L = sw / 2, Rx = Layout.LW - sw / 2;
      add("T:pause", L - 58 * k, 10, 26 * k, 24, "pause");
      add("T:hide", L - 28 * k, 10, 38 * k, 24, "", "HIDE");
      add("T:flip", L + 14 * k, 10, 44 * k, 24, "", "FLIP");
      grid(L, 150, Math.min(110, sw - 16));
      add("T:turn_l", Rx - 50 * k, 10, 46 * k, 24, "turn_l", "TURN");
      add("T:turn_r", Rx + 4 * k, 10, 46 * k, 24, "turn_r", "TURN");
      cube(Rx, 116, Math.min(58, sw / 2 - 6));
      add("T:drop", Rx - 44 * k, 196, 88 * k, 44, "drop", "DROP");
    }
    this.buttons = B;
  },

  hit(x, y) {
    for (const b of this.buttons) {
      const pad_ = 3;   // 指は大きいので、少し外側まで当たりにする
      if (b.id === "T:cube") {
        if (Math.hypot(x - b.x - b.w / 2, y - b.y - b.h / 2) <= b.w / 2 + pad_) return b;
        continue;
      }
      if (x >= b.x - pad_ && x < b.x + b.w + pad_ && y >= b.y - pad_ && y < b.y + b.h + pad_) return b;
    }
    return null;
  },

  isDown(id) { return [...this.owner.values()].includes(id); },

  setOwner(pid, id) {
    const old = this.owner.get(pid);
    if (old === id) return;
    if (old) {
      this.owner.delete(pid);
      if (!this.isDown(old)) Input.release(old);
    }
    if (id) {
      if (!this.isDown(id)) {
        Input.press(id);
        if (navigator.vibrate) navigator.vibrate(8);
      }
      this.owner.set(pid, id);
    }
  },

  down(e, x, y) {
    const b = this.hit(x, y);
    if (b && b.id === "T:cube") {
      if (this.cube) return true;   // 2本目の指は無視
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2, R = b.w / 2;
      const r0 = Math.hypot(x - cx, y - cy);
      this.cube = { pid: e.pointerId, b, cx, cy, R, x, y, path: 0, t0: performance.now(),
                    axis: r0 > R * CUBE_TWIST ? "t" : null, f: 0, px: 0, py: 0, ang: Math.atan2(y - cy, x - cx) };
      this.cubeAnim = null;
      return true;
    }
    if (b && b.id === "T:grid") {
      if (this.grid) return true;
      this.grid = { pid: e.pointerId, b, cell: null };
      if (this.canRotate()) this.gridTo(x, y);
      else { Input.press("T:cube"); Input.release("T:cube"); }   // メニューや一時停止では決定
      return true;
    }
    if (b) { this.setOwner(e.pointerId, b.id); return true; }
    return false;
  },

  move(e, x, y) {
    if (this.cube && e.pointerId === this.cube.pid) { this.cubeMove(x, y); return true; }
    if (this.grid && e.pointerId === this.grid.pid) { if (this.canRotate()) this.gridTo(x, y); return true; }
    return this.owner.has(e.pointerId);
  },

  up(e) {
    if (this.cube && e.pointerId === this.cube.pid) { this.cubeEnd(); return true; }
    if (this.grid && e.pointerId === this.grid.pid) { this.grid = null; return true; }
    if (!this.owner.has(e.pointerId)) return false;
    this.setOwner(e.pointerId, null);
    return true;
  },

  // --- 回転キューブの操作
  canRotate() {
    const a = app;
    return !a.over && !a.paused && a.trans === null && !a.demo && a.P.state === "fall" && a.P.piece !== null;
  },

  // ジェスチャーの種類 → 盤面の軸（今の視点の向きで決まる）
  //   h: 横スワイプ = 縦軸まわり（右へ動かすと手前の面が右へ）
  //   v: 縦スワイプ = 画面の横軸まわり（下へ動かすと上の面が手前へ）
  //   t: 縁をなぞる = 画面の奥行き軸まわり（時計回りでペアも時計回り）
  axisVec(kind, k) {
    k &= 3;
    if (kind === "h") return [0, 1, 0];
    if (kind === "v") return [R[k][0], 0, R[k][1]];
    return [F[k][0], 0, F[k][1]];
  },

  cubeMove(x, y) {
    const g = this.cube;
    const dx = x - g.x, dy = y - g.y;
    g.x = x; g.y = y;
    g.path += Math.hypot(dx, dy);
    if (g.axis === "t") {
      const a = Math.atan2(y - g.cy, x - g.cx);
      let da = a - g.ang;
      if (da > Math.PI) da -= Math.PI * 2;
      if (da < -Math.PI) da += Math.PI * 2;
      g.ang = a;
      this.cubeTurn(da / (Math.PI / 3));   // 60° なぞると 90° 回る
      return;
    }
    // 少したまってから向きを決める。回し途中でなければ、縦横を切り替えられる
    g.px += dx; g.py += dy;
    if (Math.hypot(g.px, g.py) < 3) return;
    const dom = Math.abs(g.px) >= Math.abs(g.py) ? "h" : "v";
    if (g.axis !== dom && Math.abs(g.f) < 0.2) { g.axis = dom; g.f = 0; }
    const d = g.axis === "h" ? g.px : g.py;
    g.px = g.py = 0;
    this.cubeTurn(d / (g.R * CUBE_STEP));
  },

  cubeTurn(df) {
    const g = this.cube;
    g.f += df;
    while (Math.abs(g.f) >= 0.5) {
      const s = Math.sign(g.f);
      const r = this.canRotate() ? app.P.rotateAxis(this.axisVec(g.axis, app.P.k), s) : false;
      if (r) {
        g.f -= s;
        if (r === true && navigator.vibrate) navigator.vibrate(8);
      } else {
        g.f = s * 0.42;   // 回せないときは、ここで止まって押し返す
        break;
      }
    }
  },

  cubeEnd() {
    const g = this.cube;
    this.cube = null;
    const tap = g.path < 6 && performance.now() - g.t0 < 350;
    if (tap) {
      if (this.canRotate()) {
        // タップ: 右半分は時計回り、左半分は反時計回り（画面内の回転）
        app.P.rotateAxis(this.axisVec("t", app.P.k), g.x >= g.cx ? 1 : -1);
      } else {
        Input.press("T:cube");   // メニューや一時停止では決定ボタンとして使う
        Input.release("T:cube");
      }
      return;
    }
    if (g.axis && g.f) this.cubeAnim = { axis: g.axis, f: g.f };
  },

  // マス (i, j)（左上が 0, 0。上 = 奥）→ 盤面の列。今の視点の向きに合わせる
  cellToBoard(i, j, k) {
    const r = R[k & 3], f = F[k & 3], a = i - 1, d = 1 - j;
    return [1 + r[0] * a + f[0] * d, 1 + r[1] * a + f[1] * d];
  },

  gridTo(x, y) {
    const g = this.grid, b = g.b, cs = b.w / 3;
    const i = Math.floor((x - b.x) / cs), j = Math.floor((y - b.y) / cs);
    if (i < 0 || i > 2 || j < 0 || j > 2) return;
    if (g.cell && g.cell[0] === i && g.cell[1] === j) return;
    g.cell = [i, j];
    const P = app.P, [tx, tz] = this.cellToBoard(i, j, P.k), o = P.piece.o;
    // 1個目をそこへ。はみ出すなら 2個目がそこへ来るように
    const ok = (P.piece.x === tx && P.piece.z === tz) || P.moveTo(tx, tz) ||
               ((P.piece.x + o[0] === tx && P.piece.z + o[2] === tz) || P.moveTo(tx - o[0], tz - o[2]));
    if (ok && navigator.vibrate) navigator.vibrate(6);
  },

  drawGrid(game, b) {
    const P = game.P, cs = b.w / 3, k = P.k;
    const live = this.canRotate() && P.piece;
    const pc = new Map();   // 列 → ペアの色（下から順に）
    if (live) for (const [x, y, z, c] of P.cells()) {
      const key = x * N + z;
      if (!pc.has(key)) pc.set(key, []);
      pc.get(key).push([y, c]);
    }
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const [bx, bz] = this.cellToBoard(i, j, k);
      const x0 = b.x + i * cs + 1.5, y0 = b.y + j * cs + 1.5, w = cs - 3;
      const on = this.grid && this.grid.cell && this.grid.cell[0] === i && this.grid.cell[1] === j;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x0, y0, w, w, 4) : ctx.rect(x0, y0, w, w);
      ctx.fillStyle = col(on ? CY_DIM : PANEL);
      ctx.fill();
      // 積んである高さ: 下からうすく満たし、いちばん上の色を縁に出す
      const h = top(P.g, bx, bz);
      if (h) {
        ctx.clip();
        const c = P.g[idx(bx, h - 1, bz)];
        ctx.globalAlpha = alpha * 0.45;
        ctx.fillStyle = col(FILL(c, 5));
        const fh = w * Math.min(1, h / VIS);
        ctx.fillRect(x0, y0 + w - fh, w, fh);
        ctx.globalAlpha = alpha;
      }
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x0, y0, w, w, 4) : ctx.rect(x0, y0, w, w);
      ctx.lineWidth = on ? 1.6 : 1;
      ctx.strokeStyle = col(on ? WHITE : LINE);
      ctx.stroke();
      ctx.restore();
      if (h) txt(x0 + 3, y0 + 2, String(h), MUTE, 1);
      // 落ちてくるペア: 縦に並んでいれば大小2つの四角を重ねる
      const cl = pc.get(bx * N + bz);
      if (cl) {
        cl.sort((p, q) => p[0] - q[0]);
        cl.forEach(([, c], n) => {
          const s = cl.length === 2 ? (n === 0 ? 0.62 : 0.34) : 0.5;
          const m = w * (1 - s) / 2;
          rect(x0 + m, y0 + m, w * s, w * s, FILL(c, 11));
          rectb(x0 + m, y0 + m, w * s, w * s, BR(c));
        });
      }
    }
    // 「奥」の目印
    ctext(b.x + b.w / 2, b.y - 8, "AWAY", MUTE, 1);
  },

  drawCube(game, b) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, R = b.w / 2;
    const P = game.P, v = game.pv, g = this.cube;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = col(PANEL);
    ctx.fill();
    ctx.lineWidth = g ? 1.6 : 1;
    ctx.strokeStyle = col(g ? CY : LINE);
    ctx.stroke();
    // 縁をなぞる場所の目印（内側のうすい円）
    ctx.beginPath();
    ctx.arc(cx, cy, R * CUBE_TWIST, 0, Math.PI * 2);
    ctx.globalAlpha = g && g.axis === "t" ? 0.9 : 0.35;
    ctx.setLineDash([2, 3]);
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = col(g && g.axis === "t" ? CY : LINE);
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = alpha;

    // 映すペア: 落下中ならそのペア、なければ次のペア
    const live = this.canRotate() || (P.state === "fall" && P.piece && !game.over);
    let ca, cb, o;
    if (live && P.piece) { ca = P.piece.a; cb = P.piece.b; o = P.piece.o; }
    else { const pr = game.seq.length ? game.pairAt(P.seqI) : [1, 2]; ca = pr[0]; cb = pr[1]; o = [0, 1, 0]; }
    // 回し途中の見た目
    let ax = null, th = 0;
    const st = g || this.cubeAnim;
    if (st && st.axis) { ax = this.axisVec(st.axis, P.k); th = st.f * Math.PI / 2; }
    if (!g && this.cubeAnim) {
      this.cubeAnim.f *= 0.72;
      if (Math.abs(this.cubeAnim.f) < 0.01) this.cubeAnim = null;
    }
    if (!live && game.over && !g) { ax = [0, 1, 0]; th = frameCount * 0.025; }   // タイトル画面ではゆっくり回して見せる
    if (!v.rv) return;
    const rv = v.rv, uv = v.uv, fv = v.fv;
    const dot = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
    const tf = p => ax ? rot(p, ax, th) : p;
    const unit = R / 2.25, S = 0.44;
    const pr = p => [cx + dot(p, rv) * unit, cy - dot(p, uv) * unit];
    const cubes = [[[0, 0, 0], ca], [o, cb]].map(([c0, c]) => ({ c0, c, depth: dot(tf(c0), fv) }));
    cubes.sort((p, q) => q.depth - p.depth);   // 奥から描く
    ctx.lineCap = "round";
    for (const { c0, c } of cubes) {
      const P2 = [];
      for (let i = 0; i < 8; i++) {
        P2.push(pr(tf([c0[0] + (i & 1 ? S : -S), c0[1] + (i & 2 ? S : -S), c0[2] + (i & 4 ? S : -S)])));
      }
      const faces = [];
      for (let a = 0; a < 3; a++) for (const s of [0, 1]) {
        const n0 = [0, 0, 0];
        n0[a] = s ? 1 : -1;
        const n = tf(n0);
        if (dot(n, fv) >= 0) continue;
        const bb = (a + 1) % 3, d = (a + 2) % 3, base = s << a;
        faces.push([dot(LIGHT, n), [base, base | 1 << bb, base | 1 << bb | 1 << d, base | 1 << d]]);
      }
      for (const [li, q] of faces) {
        const lit = 0.22 + 0.78 * Math.max(0, li);
        poly(q.map(k => P2[k]), FILL(c, Math.trunc(lit * 15.99)));
      }
      for (const [, q] of faces) {
        for (let e = 0; e < 4; e++) {
          const p1 = P2[q[e]], p2 = P2[q[(e + 1) % 4]];
          ctx.globalAlpha = alpha * 0.55;
          line(p1[0], p1[1], p2[0], p2[1], GLOW(c), 3.4);
          ctx.globalAlpha = alpha;
          line(p1[0], p1[1], p2[0], p2[1], BR(c), 1.5);
        }
      }
    }
  },

  draw(game) {
    const P = game.P;
    for (const b of this.buttons) {
      if (b.id === "T:cube") { this.drawCube(game, b); continue; }
      if (b.id === "T:grid") { this.drawGrid(game, b); continue; }
      const on = this.isDown(b.id);
      let accent = CY;
      if (b.id === "T:flip" && P.gauge >= GAUGE_MAX && !game.over) accent = Math.floor(frameCount / 10) % 2 ? GOLD : WHITE;
      if (b.id === "T:drop") accent = MG;
      ctx.save();
      ctx.beginPath();
      if (b.round) ctx.arc(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, 0, Math.PI * 2);
      else ctx.roundRect ? ctx.roundRect(b.x, b.y, b.w, b.h, 5) : ctx.rect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = col(on ? CY_DIM : PANEL);
      ctx.fill();
      ctx.lineWidth = on ? 1.6 : 1;
      ctx.strokeStyle = col(on ? WHITE : accent === CY ? LINE : accent);
      ctx.stroke();
      ctx.restore();
      this.icon(b, on ? WHITE : accent);
    }
  },

  icon(b, c) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const tri = (pts) => { poly(pts, c); };
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = col(c);
    ctx.lineCap = "round";
    const s = Math.min(b.w, b.h) * 0.22;
    switch (b.icon) {
      case "up": tri([[cx, cy - s], [cx + s, cy + s * 0.6], [cx - s, cy + s * 0.6]]); break;
      case "down": tri([[cx, cy + s], [cx + s, cy - s * 0.6], [cx - s, cy - s * 0.6]]); break;
      case "left": tri([[cx - s, cy], [cx + s * 0.6, cy - s], [cx + s * 0.6, cy + s]]); break;
      case "right": tri([[cx + s, cy], [cx - s * 0.6, cy - s], [cx - s * 0.6, cy + s]]); break;
      case "drop": {
        const h = Math.min(b.w, b.h) * 0.16;
        const ix = Layout.kind === "landscape" ? cx - 18 : cx;   // 横持ちは文字を右に並べる
        for (const dy of [-h * 1.6, h * 0.2]) tri([[ix - h * 1.3, cy + dy - h * 0.6], [ix + h * 1.3, cy + dy - h * 0.6], [ix, cy + dy + h * 0.9]]);
        break;
      }
      case "pause":
        rect(cx - 4, cy - 5, 3, 10, c);
        rect(cx + 1, cy - 5, 3, 10, c);
        break;
      case "turn_l": case "turn_r": {
        const d = b.icon === "turn_l" ? -1 : 1;
        const ax = cx + d * (b.w / 2 - 7);
        tri([[ax + d * 3, cy], [ax - d * 2, cy - 4], [ax - d * 2, cy + 4]]);
        break;
      }
    }
    if (b.label) {
      const big = b.id === "T:drop" && Layout.kind === "portrait";
      const ly = big ? b.y + b.h - 14 : cy - 3.5;
      let lx = cx;
      if (b.icon === "turn_l") lx = cx + 3;
      if (b.icon === "turn_r") lx = cx - 3;
      if (b.id === "T:drop" && Layout.kind === "landscape") lx = cx + 10;
      ctext(lx, ly, b.label, c, 1);
    }
  }
};

function setTouchMode(on) {
  if (Layout.touch === on) return;
  Layout.touch = on;
  resize();
}

Layout.touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
window.addEventListener("resize", resize);
resize();

const GAME_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space", "Slash", "AltLeft", "AltRight"]);
window.addEventListener("keydown", e => {
  Audio.unlock();
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  if (!e.repeat) Input.press(e.code);
});
window.addEventListener("keyup", e => Input.release(e.code));
window.addEventListener("blur", () => { Input.down.clear(); Touch.owner.clear(); });

function toLayout(e) {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width * Layout.LW, (e.clientY - r.top) / r.height * Layout.LH];
}
function toGame(x, y) {
  Input.mx = x - Layout.gx;
  Input.my = y - Layout.gy;
}
canvas.addEventListener("pointerdown", e => {
  Audio.unlock();
  if (e.pointerType === "touch") setTouchMode(true);
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 取れなくても動く */ }
  e.preventDefault();
  const [x, y] = toLayout(e);
  if (Layout.touch && Touch.down(e, x, y)) return;
  // ボタン以外はゲーム画面へのタップ／ドラッグ（1本の指だけ）
  if (Touch.gamePointer !== null) return;
  Touch.gamePointer = e.pointerId;
  toGame(x, y);
  Input.press(MOUSE);
});
canvas.addEventListener("pointermove", e => {
  const [x, y] = toLayout(e);
  if (Touch.move(e, x, y)) return;
  if (e.pointerId === Touch.gamePointer || e.pointerType === "mouse") toGame(x, y);
});
function pointerEnd(e) {
  if (Touch.up(e)) return;
  if (e.pointerId === Touch.gamePointer) {
    Touch.gamePointer = null;
    Input.release(MOUSE);
  }
}
canvas.addEventListener("pointerup", pointerEnd);
canvas.addEventListener("pointercancel", pointerEnd);
// iOS で長押しのメニューや拡大が出ないようにする
document.addEventListener("contextmenu", e => e.preventDefault());
document.addEventListener("gesturestart", e => e.preventDefault());

// 60 回/秒で更新し、描画は画面の書き換えに合わせる
let last = performance.now(), acc = 0;
function loop(now) {
  acc += Math.min(0.25, (now - last) / 1000);
  last = now;
  let steps = 0;
  while (acc >= DT && steps < 5) {
    app.update();
    acc -= DT;
    steps++;
  }
  if (steps === 5) acc = 0;
  app.draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// テストや調べもの用
window.BECUBECU = { app, Input, Audio, Touch, Layout, setTouchMode };
