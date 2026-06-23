/* ================================================================
   CHIPLET MASTER — Complete Game Engine
   ================================================================ */

// ===== CONSTANTS =====
const COLS = 16, ROWS = 12, CELL = 40;

// ===== CHIPLET TYPES =====
const CHIP_TYPES = {
  cpu:   { name: 'CPU Core',   w: 3, h: 2, power: 65,  color: '#3b82f6', icon: 'CPU' },
  gpu:   { name: 'GPU Unit',   w: 4, h: 3, power: 150, color: '#8b5cf6', icon: 'GPU' },
  npu:   { name: 'NPU',        w: 3, h: 3, power: 100, color: '#f97316', icon: 'NPU' },
  hbm:   { name: 'HBM Stack',  w: 4, h: 2, power: 20,  color: '#10b981', icon: 'HBM' },
  cache: { name: 'SRAM Cache', w: 2, h: 2, power: 10,  color: '#06b6d4', icon: 'SRAM' },
  io:    { name: 'IO Ctrl',    w: 3, h: 2, power: 15,  color: '#f59e0b', icon: 'IO' },
};

// ===== LEVEL DEFINITIONS =====
const LEVELS = [
  {
    id: 1, name: '入门布局', desc: '放置基本组件，了解布局流程',
    chiplets: [
      { id: 'cpu1', type: 'cpu' }, { id: 'cpu2', type: 'cpu' },
      { id: 'cache1', type: 'cache' }, { id: 'io1', type: 'io' },
    ],
    connections: [['cpu1','cache1'], ['cpu2','cache1'], ['cache1','io1']],
    goals: [{ type: 'all_placed' }, { type: 'area', min: 25 }],
    targetScore: 500, wireTarget: 30,
  },
  {
    id: 2, name: '散热挑战', desc: '高功耗芯片需要合理分散',
    chiplets: [
      { id: 'gpu1', type: 'gpu' }, { id: 'gpu2', type: 'gpu' },
      { id: 'hbm1', type: 'hbm' }, { id: 'io1', type: 'io' },
    ],
    connections: [['gpu1','hbm1'], ['gpu2','hbm1'], ['gpu1','gpu2']],
    goals: [{ type: 'all_placed' }, { type: 'thermal', min: 55 }],
    targetScore: 800, wireTarget: 25,
  },
  {
    id: 3, name: '连线优化', desc: '最小化有连接关系的芯片间距离',
    chiplets: [
      { id: 'cpu1', type: 'cpu' }, { id: 'cpu2', type: 'cpu' },
      { id: 'npu1', type: 'npu' },
      { id: 'cache1', type: 'cache' }, { id: 'cache2', type: 'cache' },
      { id: 'io1', type: 'io' },
    ],
    connections: [['cpu1','cpu2'], ['cpu1','npu1'], ['cpu2','npu1'],
                  ['cpu1','cache1'], ['cpu2','cache2'], ['cache1','io1']],
    goals: [{ type: 'all_placed' }, { type: 'wirelength', max: 40 }],
    targetScore: 1200, wireTarget: 40,
  },
  {
    id: 4, name: '密集布局', desc: '最大化面积利用率同时保持散热',
    chiplets: [
      { id: 'cpu1', type: 'cpu' }, { id: 'cpu2', type: 'cpu' },
      { id: 'gpu1', type: 'gpu' }, { id: 'npu1', type: 'npu' },
      { id: 'hbm1', type: 'hbm' }, { id: 'cache1', type: 'cache' },
      { id: 'io1', type: 'io' },
    ],
    connections: [['cpu1','gpu1'], ['cpu2','gpu1'], ['gpu1','npu1'],
                  ['npu1','cache1'], ['cache1','io1'], ['cpu1','hbm1']],
    goals: [{ type: 'all_placed' }, { type: 'area', min: 50 }, { type: 'thermal', min: 45 }],
    targetScore: 1600, wireTarget: 50,
  },
  {
    id: 5, name: '生产级布局', desc: '综合约束下的终极挑战',
    chiplets: [
      { id: 'cpu1', type: 'cpu' }, { id: 'cpu2', type: 'cpu' },
      { id: 'gpu1', type: 'gpu' }, { id: 'npu1', type: 'npu' },
      { id: 'hbm1', type: 'hbm' }, { id: 'hbm2', type: 'hbm' },
      { id: 'cache1', type: 'cache' }, { id: 'io1', type: 'io' },
    ],
    connections: [['cpu1','gpu1'], ['cpu2','gpu1'], ['gpu1','npu1'],
                  ['cpu1','hbm1'], ['cpu2','hbm2'], ['npu1','cache1'],
                  ['cache1','io1'], ['hbm1','hbm2']],
    goals: [{ type: 'all_placed' }, { type: 'wirelength', max: 60 },
            { type: 'thermal', min: 50 }, { type: 'area', min: 45 }],
    targetScore: 2000, wireTarget: 60,
  },
];

// ===== GAME STATE =====
let state = {
  level: 0,
  placed: new Map(),
  score: 0,
  bestScores: {},
  showConn: true,
  showHeat: false,
  showGrid: true,
  drag: null,
  aiLayout: null,
  completedLevels: new Set(),
};

// ===== DOM HELPERS =====
const $ = id => document.getElementById(id);
function manhattan(x1, y1, x2, y2) { return Math.abs(x1 - x2) + Math.abs(y1 - y2); }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

// ===== COLLISION DETECTION =====
function canPlace(typeKey, x, y, excludeId) {
  const t = CHIP_TYPES[typeKey];
  if (x < 0 || y < 0 || x + t.w > COLS || y + t.h > ROWS) return false;
  for (const [id, chip] of state.placed) {
    if (id === excludeId) continue;
    const ct = CHIP_TYPES[chip.type];
    if (x < chip.x + ct.w && x + t.w > chip.x &&
        y < chip.y + ct.h && y + t.h > chip.y) return false;
  }
  return true;
}

// ===== METRICS ENGINE =====
function calcWirelength() {
  const level = LEVELS[state.level];
  let total = 0;
  for (const [a, b] of level.connections) {
    const ca = state.placed.get(a), cb = state.placed.get(b);
    if (!ca || !cb) continue;
    const ta = CHIP_TYPES[ca.type], tb = CHIP_TYPES[cb.type];
    total += manhattan(ca.x + ta.w / 2, ca.y + ta.h / 2, cb.x + tb.w / 2, cb.y + tb.h / 2);
  }
  return Math.round(total);
}

function calcThermalMap() {
  const map = Array.from({ length: ROWS }, () => new Float64Array(COLS));
  for (const [, chip] of state.placed) {
    const t = CHIP_TYPES[chip.type];
    const hd = t.power / (t.w * t.h);
    for (let r = chip.y; r < chip.y + t.h && r < ROWS; r++)
      for (let c = chip.x; c < chip.x + t.w && c < COLS; c++)
        if (r >= 0 && c >= 0) map[r][c] += hd;
  }
  for (let iter = 0; iter < 3; iter++) {
    const snap = map.map(row => Float64Array.from(row));
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        let sum = 0, cnt = 0;
        if (r > 0) { sum += snap[r - 1][c]; cnt++; }
        if (r < ROWS - 1) { sum += snap[r + 1][c]; cnt++; }
        if (c > 0) { sum += snap[r][c - 1]; cnt++; }
        if (c < COLS - 1) { sum += snap[r][c + 1]; cnt++; }
        map[r][c] = snap[r][c] * 0.6 + (cnt ? sum / cnt : 0) * 0.4;
      }
    }
  }
  for (let r = 0; r < ROWS; r++) { map[r][0] *= 0.7; map[r][COLS - 1] *= 0.7; }
  for (let c = 0; c < COLS; c++) { map[0][c] *= 0.7; map[ROWS - 1][c] *= 0.7; }
  return map;
}

function calcThermalScore() {
  if (state.placed.size === 0) return 100;
  const map = calcThermalMap();
  let mx = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (map[r][c] > mx) mx = map[r][c];
  if (mx === 0) return 100;
  return Math.round(clamp(100 * (1 - mx / 30), 0, 100));
}

function calcArea() {
  let used = 0;
  for (const [, chip] of state.placed) { const t = CHIP_TYPES[chip.type]; used += t.w * t.h; }
  return Math.round((used / (COLS * ROWS)) * 100);
}

function calcScore() {
  const wire = calcWirelength(), therm = calcThermalScore(), area = calcArea();
  const level = LEVELS[state.level];
  let s = state.placed.size * 100;
  s += Math.max(0, (1 - wire / Math.max(level.wireTarget * 2, 1))) * 300;
  s += therm * 3;
  s += area * 2;
  for (const g of level.goals) if (checkGoal(g)) s += 200;
  return Math.round(s);
}

function checkGoal(goal) {
  switch (goal.type) {
    case 'all_placed': return state.placed.size === LEVELS[state.level].chiplets.length;
    case 'area': return calcArea() >= goal.min;
    case 'thermal': return calcThermalScore() >= goal.min;
    case 'wirelength': return calcWirelength() <= goal.max;
    default: return true;
  }
}

function getGrade(score) {
  const t = LEVELS[state.level].targetScore;
  if (score >= t * 1.5) return 'S';
  if (score >= t * 1.2) return 'A';
  if (score >= t) return 'B';
  if (score >= t * 0.7) return 'C';
  return 'D';
}

// ===== AI ENGINE =====
function getAISuggestions() {
  const level = LEVELS[state.level];
  const msgs = [];
  if (state.placed.size === 0) {
    return [{ type: 'info', text: '开始放置 Chiplet 吧！建议先放计算核心（CPU/GPU），再放存储和 IO。' }];
  }
  const highPow = [];
  for (const [id, chip] of state.placed) {
    const t = CHIP_TYPES[chip.type];
    if (t.power >= 100) highPow.push({ id, chip, t });
  }
  for (let i = 0; i < highPow.length; i++) {
    for (let j = i + 1; j < highPow.length; j++) {
      const a = highPow[i], b = highPow[j];
      const d = manhattan(a.chip.x + a.t.w / 2, a.chip.y + a.t.h / 2,
                          b.chip.x + b.t.w / 2, b.chip.y + b.t.h / 2);
      if (d < 5) msgs.push({ type: 'warn',
        text: `${a.t.name} 和 ${b.t.name} 距离过近，功耗叠加会产生热点。把高功耗 Chiplet 移到边缘，可以降低热点。` });
    }
  }
  for (const { t, chip } of highPow) {
    const cx = chip.x + t.w / 2, cy = chip.y + t.h / 2;
    if (manhattan(cx, cy, COLS / 2, ROWS / 2) < 3)
      msgs.push({ type: 'warn', text: `${t.name} 位于中心区域，散热较差。移到边缘可改善 Thermal Score。` });
  }
  for (const [, chip] of state.placed) {
    const t = CHIP_TYPES[chip.type];
    if (t.icon === 'IO') {
      const edge = chip.x === 0 || chip.y === 0 || chip.x + t.w >= COLS || chip.y + t.h >= ROWS;
      if (!edge) msgs.push({ type: 'info', text: 'IO 控制器应放置在中介层边缘，便于外部信号连接。' });
    }
  }
  const wire = calcWirelength();
  if (wire > level.wireTarget * 1.5 && state.placed.size >= 3)
    msgs.push({ type: 'warn', text: `当前连线长度 (${wire}) 较长。将有连接关系的 Chiplet 移近可降低 Wirelength。` });
  const rem = level.chiplets.length - state.placed.size;
  if (rem > 0) msgs.push({ type: 'info', text: `还有 ${rem} 个组件未放置。` });
  if (msgs.length === 0) msgs.push({ type: 'good', text: '布局看起来不错！尝试微调细节进一步优化指标。' });
  return msgs;
}

function runAutoLayout() {
  const level = LEVELS[state.level];
  const chips = level.chiplets;
  let best = null, bestScore = -Infinity;
  for (let attempt = 0; attempt < 8; attempt++) {
    let layout = randomPlacement(chips);
    if (!layout) continue;
    let curScore = evalLayout(layout, level);
    let cur = layout.slice();
    let b = cur.slice(), bS = curScore;
    let temp = 100;
    for (let i = 0; i < 600; i++) {
      const next = perturbLayout(cur, chips);
      if (!next) continue;
      const nS = evalLayout(next, level);
      const delta = nS - curScore;
      if (delta > 0 || Math.random() < Math.exp(delta / temp)) {
        cur = next; curScore = nS;
        if (curScore > bS) { b = cur.slice(); bS = curScore; }
      }
      temp *= 0.994;
    }
    if (bS > bestScore) { best = b; bestScore = bS; }
  }
  return best;
}

function randomPlacement(chips) {
  const layout = [];
  const tmpPlaced = new Map();
  for (const chip of chips) {
    const t = CHIP_TYPES[chip.type];
    let placed = false;
    for (let tries = 0; tries < 200; tries++) {
      const x = Math.floor(Math.random() * (COLS - t.w + 1));
      const y = Math.floor(Math.random() * (ROWS - t.h + 1));
      if (canPlaceSA(chip.type, x, y, tmpPlaced)) {
        layout.push({ id: chip.id, type: chip.type, x, y });
        tmpPlaced.set(chip.id, { type: chip.type, x, y });
        placed = true; break;
      }
    }
    if (!placed) return null;
  }
  return layout;
}

function canPlaceSA(typeKey, x, y, placedMap, excludeId) {
  const t = CHIP_TYPES[typeKey];
  if (x < 0 || y < 0 || x + t.w > COLS || y + t.h > ROWS) return false;
  for (const [id, chip] of placedMap) {
    if (id === excludeId) continue;
    const ct = CHIP_TYPES[chip.type];
    if (x < chip.x + ct.w && x + t.w > chip.x && y < chip.y + ct.h && y + t.h > chip.y) return false;
  }
  return true;
}

function perturbLayout(layout, chips) {
  const nl = layout.map(c => ({ ...c }));
  const idx = Math.floor(Math.random() * nl.length);
  const chip = nl[idx];
  const t = CHIP_TYPES[chip.type];
  const tmpMap = new Map();
  for (let i = 0; i < nl.length; i++) if (i !== idx) tmpMap.set(nl[i].id, nl[i]);
  for (let tries = 0; tries < 100; tries++) {
    const nx = Math.floor(Math.random() * (COLS - t.w + 1));
    const ny = Math.floor(Math.random() * (ROWS - t.h + 1));
    if (canPlaceSA(chip.type, nx, ny, tmpMap)) {
      nl[idx] = { ...chip, x: nx, y: ny };
      return nl;
    }
  }
  return null;
}

function evalLayout(layout, level) {
  const tmpPlaced = new Map();
  for (const c of layout) tmpPlaced.set(c.id, c);
  let wire = 0;
  for (const [a, b] of level.connections) {
    const ca = tmpPlaced.get(a), cb = tmpPlaced.get(b);
    if (!ca || !cb) continue;
    const ta = CHIP_TYPES[ca.type], tb = CHIP_TYPES[cb.type];
    wire += manhattan(ca.x + ta.w / 2, ca.y + ta.h / 2, cb.x + tb.w / 2, cb.y + tb.h / 2);
  }
  const map = Array.from({ length: ROWS }, () => new Float64Array(COLS));
  for (const c of layout) {
    const t = CHIP_TYPES[c.type]; const hd = t.power / (t.w * t.h);
    for (let r = c.y; r < c.y + t.h && r < ROWS; r++)
      for (let cc = c.x; cc < c.x + t.w && cc < COLS; cc++)
        if (r >= 0 && cc >= 0) map[r][cc] += hd;
  }
  for (let r = 0; r < ROWS; r++) { map[r][0] *= 0.7; map[r][COLS - 1] *= 0.7; }
  for (let c = 0; c < COLS; c++) { map[0][c] *= 0.7; map[ROWS - 1][c] *= 0.7; }
  let mx = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (map[r][c] > mx) mx = map[r][c];
  const therm = mx === 0 ? 100 : clamp(100 * (1 - mx / 30), 0, 100);
  let area = 0;
  for (const c of layout) { const t = CHIP_TYPES[c.type]; area += t.w * t.h; }
  const areaPct = (area / (COLS * ROWS)) * 100;
  let score = layout.length * 100;
  score += Math.max(0, (1 - wire / Math.max(level.wireTarget * 2, 1))) * 300;
  score += therm * 3 + areaPct * 2;
  return score;
}

function applyAILayout(layout) {
  state.placed.clear();
  for (const c of layout) state.placed.set(c.id, { type: c.type, x: c.x, y: c.y });
  refreshAll();
}

// ===== RENDERING =====
function initBoard() {
  const ip = $('interposer');
  ip.style.width = COLS * CELL + 'px';
  ip.style.height = ROWS * CELL + 'px';
  buildGrid();
}

function buildGrid() {
  const g = $('grid-overlay');
  g.style.backgroundImage =
    'linear-gradient(rgba(30,41,59,0.4) 1px, transparent 1px),' +
    'linear-gradient(90deg, rgba(30,41,59,0.4) 1px, transparent 1px)';
  g.style.backgroundSize = CELL + 'px ' + CELL + 'px';
  g.classList.toggle('hidden', !state.showGrid);
}

function buildPalette() {
  const list = $('palette-list');
  list.innerHTML = '';
  const level = LEVELS[state.level];
  for (const chip of level.chiplets) {
    const t = CHIP_TYPES[chip.type];
    const item = document.createElement('div');
    item.className = 'palette-item' + (state.placed.has(chip.id) ? ' disabled' : '');
    item.innerHTML =
      '<div class="chip-icon" style="background:' + t.color + '">' + t.icon + '</div>' +
      '<div class="chip-info"><div class="chip-name">' + t.name + '</div>' +
      '<div class="chip-meta">' + t.w + 'x' + t.h + ' \u00b7 ' + t.power + 'W</div></div>';
    if (!state.placed.has(chip.id)) {
      item.addEventListener('mousedown', function(e) { startPaletteDrag(e, chip.id, chip.type); });
    }
    list.appendChild(item);
  }
  const rem = level.chiplets.length - state.placed.size;
  $('remaining-badge').textContent = rem + ' 剩余';
}

function renderChips() {
  const layer = $('chiplets-layer');
  layer.innerHTML = '';
  for (const [id, chip] of state.placed) {
    const t = CHIP_TYPES[chip.type];
    const el = document.createElement('div');
    el.className = 'chiplet';
    el.style.left = chip.x * CELL + 'px';
    el.style.top = chip.y * CELL + 'px';
    el.style.width = t.w * CELL + 'px';
    el.style.height = t.h * CELL + 'px';
    el.style.background = t.color;
    el.innerHTML = '<span class="chip-label">' + t.icon + '</span><span class="chip-sub">' + t.name + '</span>';
    el.dataset.chipId = id;
    el.addEventListener('mousedown', function(e) { if (e.button === 0) startBoardDrag(e, id); });
    el.addEventListener('contextmenu', function(e) { e.preventDefault(); removeChip(id); });
    layer.appendChild(el);
  }
}

function renderConnections() {
  const svg = $('svg-overlay');
  svg.innerHTML = '';
  if (!state.showConn) { svg.classList.add('hidden'); return; }
  svg.classList.remove('hidden');
  const level = LEVELS[state.level];
  for (const [a, b] of level.connections) {
    const ca = state.placed.get(a), cb = state.placed.get(b);
    if (!ca || !cb) continue;
    const ta = CHIP_TYPES[ca.type], tb = CHIP_TYPES[cb.type];
    const x1 = (ca.x + ta.w / 2) * CELL, y1 = (ca.y + ta.h / 2) * CELL;
    const x2 = (cb.x + tb.w / 2) * CELL, y2 = (cb.y + tb.h / 2) * CELL;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', x1); line.setAttribute('y1', y1);
    line.setAttribute('x2', x2); line.setAttribute('y2', y2);
    line.setAttribute('class', 'conn-line');
    line.setAttribute('stroke', '#3b82f6');
    svg.appendChild(line);
    [[x1, y1], [x2, y2]].forEach(function(p) {
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      c.setAttribute('cx', p[0]); c.setAttribute('cy', p[1]);
      c.setAttribute('r', '3'); c.setAttribute('fill', '#60a5fa');
      c.setAttribute('class', 'conn-dot');
      svg.appendChild(c);
    });
  }
}

function heatColor(r) {
  if (r < 0.25) return 'rgba(59,130,246,' + (r * 2).toFixed(2) + ')';
  if (r < 0.5) return 'rgba(16,185,129,' + (r * 1.5).toFixed(2) + ')';
  if (r < 0.75) return 'rgba(245,158,11,' + (r * 1.2).toFixed(2) + ')';
  return 'rgba(239,68,68,' + r.toFixed(2) + ')';
}

function renderHeatmap() {
  const ov = $('heatmap-overlay');
  ov.innerHTML = '';
  if (!state.showHeat) { ov.classList.remove('visible'); return; }
  ov.classList.add('visible');
  if (state.placed.size === 0) return;
  const map = calcThermalMap();
  let mx = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (map[r][c] > mx) mx = map[r][c];
  if (mx === 0) return;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const v = map[r][c] / mx;
      if (v < 0.05) continue;
      const d = document.createElement('div');
      d.style.cssText = 'position:absolute;left:' + c * CELL + 'px;top:' + r * CELL +
        'px;width:' + CELL + 'px;height:' + CELL + 'px;background:' + heatColor(v) + ';pointer-events:none;';
      ov.appendChild(d);
    }
  }
}

function updateMetrics() {
  const wire = calcWirelength(), therm = calcThermalScore(), area = calcArea();
  $('val-wire').textContent = wire;
  $('val-thermal').textContent = therm;
  $('val-area').textContent = area + '%';
  const level = LEVELS[state.level];
  const wPct = clamp((1 - wire / Math.max(level.wireTarget * 2, 1)) * 100, 0, 100);
  $('bar-wire').style.width = wPct + '%';
  $('bar-thermal').style.width = therm + '%';
  $('bar-area').style.width = area + '%';
  $('mc-wire').className = 'metric-card' + (wire <= level.wireTarget ? ' good' : wire > level.wireTarget * 1.5 ? ' bad' : ' warn');
  $('mc-thermal').className = 'metric-card' + (therm >= 70 ? ' good' : therm < 40 ? ' bad' : ' warn');
  $('mc-area').className = 'metric-card' + (area >= 40 ? ' good' : area < 20 ? ' bad' : '');
  const score = calcScore();
  state.score = score;
  $('score-display').textContent = score;
}

function updateAI() {
  const msgs = getAISuggestions();
  const chat = $('ai-chat');
  chat.innerHTML = '';
  msgs.forEach(function(m) {
    const div = document.createElement('div');
    div.className = 'ai-msg ' + m.type;
    div.innerHTML = '<div class="ai-avatar">AI</div><div class="ai-bubble">' + m.text + '</div>';
    chat.appendChild(div);
  });
  chat.scrollTop = chat.scrollHeight;
}

function updateLevelPills() {
  const cont = $('level-pills');
  cont.innerHTML = '';
  LEVELS.forEach(function(lv, i) {
    const pill = document.createElement('div');
    pill.className = 'level-pill' + (i === state.level ? ' active' : '') +
      (state.completedLevels.has(i) ? ' completed' : '');
    pill.textContent = lv.id;
    pill.addEventListener('click', function() { loadLevel(i); });
    cont.appendChild(pill);
  });
  $('level-display').textContent = (state.level + 1) + ' / ' + LEVELS.length;
  $('btn-prev').disabled = state.level === 0;
  $('btn-next').disabled = state.level >= LEVELS.length - 1;
  const best = state.bestScores[state.level] || 0;
  $('best-display').textContent = best;
}

function refreshAll() {
  buildPalette();
  renderChips();
  renderConnections();
  renderHeatmap();
  updateMetrics();
  updateAI();
}

// ===== DRAG & DROP =====
function startPaletteDrag(e, chipId, chipType) {
  e.preventDefault();
  const t = CHIP_TYPES[chipType];
  state.drag = { chipId: chipId, chipType: chipType, fromBoard: false,
    offsetX: t.w * CELL / 2, offsetY: t.h * CELL / 2 };
  const ghost = $('drag-ghost');
  ghost.style.display = 'block';
  ghost.style.width = t.w * CELL + 'px';
  ghost.style.height = t.h * CELL + 'px';
  ghost.style.background = t.color;
  ghost.style.opacity = '0.75';
  ghost.style.left = (e.clientX - state.drag.offsetX) + 'px';
  ghost.style.top = (e.clientY - state.drag.offsetY) + 'px';
  document.addEventListener('mousemove', onDrag);
  document.addEventListener('mouseup', endDrag);
}

function startBoardDrag(e, chipId) {
  e.preventDefault();
  const chip = state.placed.get(chipId);
  if (!chip) return;
  const t = CHIP_TYPES[chip.type];
  state.drag = { chipId: chipId, chipType: chip.type, fromBoard: true,
    offsetX: e.clientX - chip.x * CELL, offsetY: e.clientY - chip.y * CELL,
    origX: chip.x, origY: chip.y };
  state.placed.delete(chipId);
  const ghost = $('drag-ghost');
  ghost.style.display = 'block';
  ghost.style.width = t.w * CELL + 'px';
  ghost.style.height = t.h * CELL + 'px';
  ghost.style.background = t.color;
  ghost.style.opacity = '0.75';
  ghost.style.left = (e.clientX - state.drag.offsetX) + 'px';
  ghost.style.top = (e.clientY - state.drag.offsetY) + 'px';
  renderChips(); buildPalette();
  document.addEventListener('mousemove', onDrag);
  document.addEventListener('mouseup', endDrag);
}

function onDrag(e) {
  if (!state.drag) return;
  const ghost = $('drag-ghost');
  ghost.style.left = (e.clientX - state.drag.offsetX) + 'px';
  ghost.style.top = (e.clientY - state.drag.offsetY) + 'px';
  const board = $('interposer');
  const rect = board.getBoundingClientRect();
  const t = CHIP_TYPES[state.drag.chipType];
  const col = Math.round((e.clientX - rect.left - state.drag.offsetX) / CELL);
  const row = Math.round((e.clientY - rect.top - state.drag.offsetY) / CELL);
  showGhost(col, row, state.drag.chipType);
}

function endDrag(e) {
  if (!state.drag) return;
  document.removeEventListener('mousemove', onDrag);
  document.removeEventListener('mouseup', endDrag);
  $('drag-ghost').style.display = 'none';
  const board = $('interposer');
  const rect = board.getBoundingClientRect();
  const t = CHIP_TYPES[state.drag.chipType];
  const col = Math.round((e.clientX - rect.left - state.drag.offsetX) / CELL);
  const row = Math.round((e.clientY - rect.top - state.drag.offsetY) / CELL);
  if (col >= 0 && row >= 0 && col + t.w <= COLS && row + t.h <= ROWS &&
      canPlace(state.drag.chipType, col, row)) {
    placeChip(state.drag.chipId, state.drag.chipType, col, row);
  } else if (state.drag.fromBoard) {
    placeChip(state.drag.chipId, state.drag.chipType, state.drag.origX, state.drag.origY);
  }
  clearGhost();
  state.drag = null;
  refreshAll();
  checkGoals();
}

function showGhost(col, row, typeKey) {
  clearGhost();
  const t = CHIP_TYPES[typeKey];
  const g = document.createElement('div');
  g.className = 'ghost' + (canPlace(typeKey, col, row) ? '' : ' invalid');
  g.style.left = col * CELL + 'px';
  g.style.top = row * CELL + 'px';
  g.style.width = t.w * CELL + 'px';
  g.style.height = t.h * CELL + 'px';
  $('ghost-layer').appendChild(g);
}
function clearGhost() { $('ghost-layer').innerHTML = ''; }

// ===== GAME LOGIC =====
function loadLevel(idx) {
  state.level = idx;
  state.placed.clear();
  state.aiLayout = null;
  $('comparison-panel').style.display = 'none';
  refreshAll();
  updateLevelPills();
}

function placeChip(chipId, type, x, y) {
  state.placed.set(chipId, { type: type, x: x, y: y });
}

function removeChip(chipId) {
  state.placed.delete(chipId);
  refreshAll();
}

function resetLayout() {
  state.placed.clear();
  state.aiLayout = null;
  $('comparison-panel').style.display = 'none';
  refreshAll();
}

function checkGoals() {
  const level = LEVELS[state.level];
  if (state.placed.size < level.chiplets.length) return;
  for (const g of level.goals) { if (!checkGoal(g)) return; }
  const score = calcScore();
  if (!state.bestScores[state.level] || score > state.bestScores[state.level]) {
    state.bestScores[state.level] = score;
    try { localStorage.setItem('chiplet_best', JSON.stringify(state.bestScores)); } catch (e) {}
  }
  state.completedLevels.add(state.level);
  showComplete(score);
}

function showComplete(score) {
  const grade = getGrade(score);
  const level = LEVELS[state.level];
  $('complete-title').textContent = grade === 'S' ? '\uD83C\uDF1F 完美布局！' : '\uD83C\uDF89 关卡完成！';
  $('complete-stats').innerHTML =
    '<div class="cs-item"><div class="cs-label">Wirelength</div><div class="cs-val">' + calcWirelength() + '</div><div class="cs-sub">目标 &le; ' + level.wireTarget + '</div></div>' +
    '<div class="cs-item"><div class="cs-label">Thermal</div><div class="cs-val">' + calcThermalScore() + '</div><div class="cs-sub">越高越好</div></div>' +
    '<div class="cs-item"><div class="cs-label">Area</div><div class="cs-val">' + calcArea() + '%</div><div class="cs-sub">越高越好</div></div>';
  $('complete-grade').textContent = grade;
  $('complete-grade').style.color = grade === 'S' ? '#fbbf24' : grade === 'A' ? '#10b981' : '#60a5fa';
  $('modal-complete').style.display = 'flex';
  updateLevelPills();
}

function nextLevel() {
  if (state.level < LEVELS.length - 1) loadLevel(state.level + 1);
}
function prevLevel() {
  if (state.level > 0) loadLevel(state.level - 1);
}

// ===== MODALS =====
function showTutorial() { $('modal-tutorial').style.display = 'flex'; }
function hideTutorial() { $('modal-tutorial').style.display = 'none'; }
function showHelp() { $('modal-help').style.display = 'flex'; }
function hideHelp() { $('modal-help').style.display = 'none'; }

// ===== EVENTS =====
function bindEvents() {
  $('btn-start').addEventListener('click', hideTutorial);
  $('btn-help').addEventListener('click', showHelp);
  $('btn-close-help').addEventListener('click', hideHelp);
  $('btn-retry').addEventListener('click', function() { $('modal-complete').style.display = 'none'; resetLayout(); });
  $('btn-gonext').addEventListener('click', function() { $('modal-complete').style.display = 'none'; nextLevel(); });
  $('btn-prev').addEventListener('click', prevLevel);
  $('btn-next').addEventListener('click', nextLevel);
  $('btn-reset').addEventListener('click', resetLayout);
  $('btn-hint').addEventListener('click', function() { updateAI(); });
  $('btn-auto').addEventListener('click', function() {
    const layout = runAutoLayout();
    if (layout) { state.aiLayout = layout; applyAILayout(layout); updateAI(); }
  });
  $('btn-compare').addEventListener('click', function() {
    const ai = runAutoLayout();
    if (!ai) return;
    state.aiLayout = ai;
    showComparison(ai);
  });
  $('btn-apply-ai').addEventListener('click', function() {
    if (state.aiLayout) applyAILayout(state.aiLayout);
  });
  document.querySelectorAll('[data-toggle]').forEach(function(btn) {
    btn.addEventListener('click', function() {
      const key = btn.dataset.toggle;
      btn.classList.toggle('active');
      if (key === 'connections') { state.showConn = btn.classList.contains('active'); renderConnections(); }
      if (key === 'heatmap') { state.showHeat = btn.classList.contains('active'); renderHeatmap(); }
      if (key === 'grid') { state.showGrid = btn.classList.contains('active'); buildGrid(); }
    });
  });
  document.addEventListener('contextmenu', function(e) { if (e.target.closest('.chiplet')) e.preventDefault(); });
}

function showComparison(aiLayout) {
  const level = LEVELS[state.level];
  const pWire = calcWirelength(), pTherm = calcThermalScore(), pArea = calcArea(), pScore = calcScore();
  const tmpPlaced = new Map(state.placed);
  state.placed.clear();
  for (const c of aiLayout) state.placed.set(c.id, { type: c.type, x: c.x, y: c.y });
  const aWire = calcWirelength(), aTherm = calcThermalScore(), aArea = calcArea(), aScore = calcScore();
  state.placed = tmpPlaced;
  const panel = $('comparison-panel');
  panel.style.display = 'block';
  const maxW = Math.max(pWire, aWire, 1);
  const rows = [
    { label: 'Wirelength', p: pWire, a: aWire, max: maxW, lower: true },
    { label: 'Thermal', p: pTherm, a: aTherm, max: 100, lower: false },
    { label: 'Area %', p: pArea, a: aArea, max: 100, lower: false },
    { label: 'Score', p: pScore, a: aScore, max: Math.max(pScore, aScore, 1), lower: false },
  ];
  let html = '';
  rows.forEach(function(r) {
    const pPct = (r.p / r.max * 100).toFixed(0);
    const aPct = (r.a / r.max * 100).toFixed(0);
    const pWin = r.lower ? r.p <= r.a : r.p >= r.a;
    html += '<div class="compare-row"><span class="c-label">' + r.label + '</span><div class="c-bars">' +
      '<div class="c-bar player" style="width:' + pPct + '%">' + r.p + '</div>' +
      '<div class="c-bar ai" style="width:' + aPct + '%">' + r.a + '</div></div>' +
      '<span style="color:' + (pWin ? '#10b981' : '#f59e0b') + ';font-size:11px;width:20px">' +
      (pWin ? '\u2713' : '') + '</span></div>';
  });
  $('compare-bars').innerHTML = html;
}

// ===== INIT =====
function init() {
  try { state.bestScores = JSON.parse(localStorage.getItem('chiplet_best') || '{}'); } catch (e) {}
  initBoard();
  bindEvents();
  loadLevel(0);
  showTutorial();
}
document.addEventListener('DOMContentLoaded', init);
