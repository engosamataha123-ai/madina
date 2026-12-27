'use strict';
/* =====================================================================
   باني المدينة — isometric city builder
   Canvas 2D only. No external assets, no network.
   ===================================================================== */

const GRID = 20;
const TW = 64, TH = 32;          // iso tile size (px at zoom 1)
const SAVE_KEY = 'citybuilder.save.v1';
const START_COINS = 8000;
const MIN_Z = 0.55, MAX_Z = 1.7;

/* ---------- iso projection: tile centre at origin ---------- */
function L(gx, gy) { return { x: (gx - gy) * TW / 2, y: (gx + gy) * TH / 2 }; }

/* ---------- colour helpers ---------- */
function hexRgb(h) {
  if (h.charCodeAt(0) !== 35) {
    const m = h.match(/-?\d+(\.\d+)?/g);
    if (m && m.length >= 3) return { r: +m[0], g: +m[1], b: +m[2] };
    return { r: 128, g: 128, b: 128 };
  }
  h = h.slice(1);
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function shade(hex, amt) {
  const c = hexRgb(hex);
  const f = v => Math.max(0, Math.min(255, Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
  return 'rgb(' + f(c.r) + ',' + f(c.g) + ',' + f(c.b) + ')';
}
function alpha(hex, a) {
  const c = hexRgb(hex);
  return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')';
}

/* ---------- building catalogue ---------- */
const DEFS = {
  road: { name: 'طريق', cat: 'road', cost: 15, upkeep: 0.25, kind: 'road',
          desc: 'بيربط المباني ويوصّل الخدمات' },
  res: { name: 'سكن', cat: 'res', levels: [
      { name: 'بيت سكني', cost: 120, pop: 14, power: 2, water: 2, income: 8 },
      { name: 'عمارة',    cost: 340, pop: 42, power: 6, water: 6, income: 26 },
      { name: 'برج سكني', cost: 860, pop: 90, power: 14, water: 14, income: 60 } ] },
  com: { name: 'تجاري', cat: 'com', levels: [
      { name: 'متجر',      cost: 280,  jobs: 6,  power: 4,  water: 2,  income: 16 },
      { name: 'مول',       cost: 720,  jobs: 18, power: 10, water: 5,  income: 44 },
      { name: 'برج تجاري', cost: 1600, jobs: 40, power: 22, water: 10, income: 100 } ] },
  ind: { name: 'صناعة', cat: 'ind', levels: [
      { name: 'ورشة',        cost: 420,  jobs: 12, power: 8,  water: 5,  income: 26 },
      { name: 'مصنع',        cost: 980,  jobs: 30, power: 18, water: 10, income: 66 },
      { name: 'مجمع صناعي',  cost: 2100, jobs: 60, power: 34, water: 18, income: 140 } ] },
  power:  { name: 'محطة كهرباء', cat: 'svc', cost: 900, supplyPower: 70, upkeep: 10,
            desc: 'بتوفّر 70 وحدة كهرباء' },
  water:  { name: 'برج مياه',    cat: 'svc', cost: 420, supplyWater: 70, upkeep: 6,
            desc: 'بيوفّر 70 وحدة مياه' },
  park:   { name: 'حديقة',       cat: 'svc', cost: 220, upkeep: 3, radius: 4, happy: true,
            desc: 'بترفع سعادة السكان حواليها' },
  police: { name: 'قسم شرطة',    cat: 'svc', cost: 1500, upkeep: 18, power: 9, water: 4,
            radius: 5, safety: true, unlock: 60, size: 2, crew: 'police',
            desc: 'أمان للسكان — وعربية بتلف المدينة' },
  fire:   { name: 'مطافئ',       cat: 'svc', cost: 1500, upkeep: 18, power: 9, water: 6,
            radius: 5, safety: true, unlock: 60, size: 2, crew: 'fire',
            desc: 'حماية من الحرائق — وعربية مطافي بجراج' },
  hospital: { name: 'مستشفى',    cat: 'svc', cost: 1900, upkeep: 24, power: 12, water: 8,
            radius: 5, safety: true, unlock: 110, size: 2, crew: 'ambulance',
            desc: 'علاج للسكان — وعربية إسعاف بجراج' },
  gov:    { name: 'مبنى الحكومة', cat: 'svc', cost: 2800, upkeep: 34, power: 14, water: 8,
            radius: 8, happy: true, unlock: 180, size: 2, taxBonus: 0.10,
            desc: 'قلب المدينة — بيزوّد الدخل 10% والسعادة' },
};

const CATS = [
  { id: 'res',  name: 'سكن' },
  { id: 'com',  name: 'تجاري' },
  { id: 'ind',  name: 'صناعة' },
  { id: 'svc',  name: 'خدمات' },
  { id: 'road', name: 'طرق' },
];

/* ---------- state ---------- */
let state = { coins: START_COINS, tiles: new Array(GRID * GRID).fill(null), born: Date.now() };
let stats = {
  pop: 0, popCap: 0, happiness: 80, powerUse: 0, powerSupply: 0,
  waterUse: 0, waterSupply: 0, income: 0, upkeep: 0, net: 0,
  jobs: 0, resCount: 0, built: 0, unconnected: 0, resBroke: 0
};
let time = 0, lastT = 0;

const idx = (x, y) => y * GRID + x;
const inBounds = (x, y) => x >= 0 && y >= 0 && x < GRID && y < GRID;
const tileAt = (x, y) => inBounds(x, y) ? state.tiles[idx(x, y)] : null;

function defOf(t) { return DEFS[t.t]; }
function sizeOf(t) { return (t && t.s) || 1; }
function isAnchor(t, x, y) { const sz = sizeOf(t); return sz === 1 || (t.ax === x && t.ay === y); }
function cellsOf(b) { const out = []; const sz = sizeOf(b); for (let j = 0; j < sz; j++) for (let i = 0; i < sz; i++) out.push([b.ax + i, b.ay + j]); return out; }
function roadAround(x, y, sz) {
  sz = sz || 1;
  for (let i = 0; i < sz; i++) {
    if ((tileAt(x - 1, y + i) || {}).t === 'road') return true;
    if ((tileAt(x + sz, y + i) || {}).t === 'road') return true;
    if ((tileAt(x + i, y - 1) || {}).t === 'road') return true;
    if ((tileAt(x + i, y + sz) || {}).t === 'road') return true;
  }
  return false;
}
/* which visible side faces a road: 0 = +x (يمين), 1 = +y (شمال), -1 = مفيش */
function doorSideFor(x, y, sz) {
  sz = sz || 1;
  for (let i = 0; i < sz; i++) if ((tileAt(x + sz, y + i) || {}).t === 'road') return 0;
  for (let i = 0; i < sz; i++) if ((tileAt(x + i, y + sz) || {}).t === 'road') return 1;
  return -1;
}
/* the road tile a garage opens onto */
function doorRoad(x, y, sz, dir) {
  sz = sz || 1;
  if (dir === 0) {
    for (let i = 0; i < sz; i++) if ((tileAt(x + sz, y + i) || {}).t === 'road') return { x: x + sz, y: y + i };
    return null;
  }
  if (dir === 1) {
    for (let i = 0; i < sz; i++) if ((tileAt(x + i, y + sz) || {}).t === 'road') return { x: x + i, y: y + sz };
    return null;
  }
  return null;
}
function lvOf(t) {
  const d = defOf(t);
  if (d.levels) return d.levels[Math.min(t.lv || 0, d.levels.length - 1)];
  return d;
}
function levelName(t) { return lvOf(t).name || defOf(t).name; }

/* ---------- save / load ---------- */
function save() {
  try {
    const cells = [];
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      const t = tileAt(x, y);
      if (!t) continue;
      if (!isAnchor(t, x, y)) continue;
      cells.push([idx(x, y), t.t, t.lv || 0, t.v || 0, sizeOf(t), t.dir === undefined ? -1 : t.dir]);
    }
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      v: 2, coins: Math.round(state.coins * 100) / 100, cells, born: state.born, t: Date.now()
    }));
  } catch (e) { /* storage full / private mode */ }
}
function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (!d || !Array.isArray(d.cells)) return false;
    state.tiles = new Array(GRID * GRID).fill(null);
    for (const c of d.cells) {
      const [i, t, lv, v, s2, dir] = c;
      if (!(i >= 0 && i < state.tiles.length) || !DEFS[t]) continue;
      const sz = Math.max(1, Math.min(2, s2 || 1));
      const x = i % GRID, y = Math.floor(i / GRID);
      if (x + sz > GRID || y + sz > GRID) continue;
      const b = { t, lv: lv || 0, v: v || 0, s: sz, dir: dir === undefined ? -1 : dir, ax: x, ay: y };
      for (let j = 0; j < sz; j++) for (let k = 0; k < sz; k++) state.tiles[idx(x + k, y + j)] = b;
    }
    state.coins = typeof d.coins === 'number' ? d.coins : START_COINS;
    state.born = d.born || Date.now();
    return true;
  } catch (e) { return false; }
}
function resetCity() {
  state = { coins: START_COINS, tiles: new Array(GRID * GRID).fill(null), born: Date.now() };
  try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  recompute(); refreshHud(); save(); camToCentre(true);
  if (typeof setTool === 'function') { setTool(null); closeInfo(); }
}

/* ---------- economy / stats ---------- */
function hasRoad(x, y) {
  return (tileAt(x + 1, y) && tileAt(x + 1, y).t === 'road') ||
         (tileAt(x - 1, y) && tileAt(x - 1, y).t === 'road') ||
         (tileAt(x, y + 1) && tileAt(x, y + 1).t === 'road') ||
         (tileAt(x, y - 1) && tileAt(x, y - 1).t === 'road');
}
function stampCov(arr, cx, cy, r) {
  for (let y = Math.max(0, cy - r); y <= Math.min(GRID - 1, cy + r); y++)
    for (let x = Math.max(0, cx - r); x <= Math.min(GRID - 1, cx + r); x++) {
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy <= r * r + 1) arr[idx(x, y)] = 1;
    }
}
function recompute() {
  const n = GRID * GRID;
  const park = new Uint8Array(n), safe = new Uint8Array(n);
  const s = { pop: 0, popCap: 0, happiness: 80, powerUse: 0, powerSupply: 0,
              waterUse: 0, waterSupply: 0, income: 0, upkeep: 0, net: 0,
              jobs: 0, resCount: 0, built: 0, unconnected: 0 };
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const t = tileAt(x, y); if (!t) continue;
    if (!isAnchor(t, x, y)) continue;
    const d = DEFS[t.t];
    if (d.kind === 'road') { s.upkeep += d.upkeep || 0; continue; }
    if (d.radius) stampCov(d.happy ? park : safe, x, y, d.radius);
    if (d.supplyPower) s.powerSupply += d.supplyPower;
    if (d.supplyWater) s.waterSupply += d.supplyWater;
    if (d.upkeep) s.upkeep += d.upkeep;
    if (d.power) s.powerUse += d.power;
    if (d.water) s.waterUse += d.water;
  }
  let incomeRaw = 0;
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const t = tileAt(x, y); if (!t) continue;
    if (!isAnchor(t, x, y)) continue;
    const d = DEFS[t.t];
    if (!d.levels) continue;
    s.built++;
    if (!roadAround(x, y, sizeOf(t))) { s.unconnected++; continue; }
    const lv = lvOf(t);
    s.powerUse += lv.power || 0;
    s.waterUse += lv.water || 0;
    incomeRaw += lv.income || 0;
    s.jobs += lv.jobs || 0;
    if (t.t === 'res') { s.popCap += lv.pop || 0; s.resCount++; }
  }
  const pr = s.powerUse > 0 ? Math.min(1, s.powerSupply / s.powerUse) : 1;
  const wr = s.waterUse > 0 ? Math.min(1, s.waterSupply / s.waterUse) : 1;
  const util = Math.min(pr, wr);
  let hSum = 0, hCnt = 0;
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const t = tileAt(x, y);
    if (!t || t.t !== 'res' || !roadAround(x, y, sizeOf(t))) continue;
    let hp = 56;
    if (park[idx(x, y)]) hp += 22;
    if (safe[idx(x, y)]) hp += 12;
    hSum += hp; hCnt++;
  }
  const base = hCnt ? hSum / hCnt : 82;
  s.happiness = Math.max(0, Math.min(100, Math.round(base * (0.62 + 0.38 * util))));
  s.pop = Math.round(s.popCap * util);
  let tax = 0;
  for (let i = 0; i < n; i++) { const t = state.tiles[i]; if (t && t.t === 'gov' && isAnchor(t, i % GRID, Math.floor(i / GRID))) tax += DEFS.gov.taxBonus; }
  s.income = incomeRaw * (0.6 + 0.4 * s.happiness / 100) * (1 + Math.min(tax, 0.3));
  s.net = s.income - s.upkeep;
  stats = s;
  dirty = true; needsDraw = true;
}

/* ---------- HUD ---------- */
const $ = id => document.getElementById(id);
const fmt = n => Math.floor(n).toLocaleString('en-US');
const fmt1 = n => (Math.round(n * 10) / 10).toLocaleString('en-US');

function refreshHud() {
  $('coins').textContent = fmt(state.coins);
  const inc = $('income');
  inc.textContent = (stats.net >= 0 ? '+' : '') + Math.round(stats.net) + ' / د';
  $('coinChip').classList.toggle('neg', stats.net < 0);
  $('pop').textContent = fmt(stats.pop);
  $('popcap').textContent = 'من ' + fmt(stats.popCap);
  $('happyVal').textContent = stats.happiness + '%';
  const pct = (a, b) => b > 0 ? Math.min(100, a / b * 100) : 0;
  $('happyBar').style.width = stats.happiness + '%';
  $('powerVal').textContent = Math.round(stats.powerSupply) + '/' + Math.round(stats.powerUse);
  $('powerBar').style.width = pct(stats.powerSupply, stats.powerUse) + '%';
  $('waterVal').textContent = Math.round(stats.waterSupply) + '/' + Math.round(stats.waterUse);
  $('waterBar').style.width = pct(stats.waterSupply, stats.waterUse) + '%';
  document.querySelector('.meter.happy').classList.toggle('low', stats.happiness < 55);
  document.querySelector('.meter.power').classList.toggle('low', stats.powerUse > stats.powerSupply);
  document.querySelector('.meter.water').classList.toggle('low', stats.waterUse > stats.waterSupply);
}

/* ---------- toast ---------- */
let toastT = 0;
function toast(msg, kind) {
  const el = $('toast');
  el.textContent = msg;
  el.className = 'toast show' + (kind ? ' ' + kind : '');
  clearTimeout(toastT);
  toastT = setTimeout(() => { el.className = 'toast' + (kind ? ' ' + kind : ''); }, 2100);
}

/* ---------- context hint ---------- */
let hintKey = '';
function updateHint() {
  let key, msg;
  const roads = state.tiles.some(t => t && t.t === 'road');
  if (!roads) { key = 'road'; msg = 'ابدأ ببناء طريق من زر «بناء»'; }
  else if (stats.built === 0) { key = 'house'; msg = 'دلوقتي ابني بيت سكني جنب الطريق'; }
  else if (stats.powerSupply === 0 && stats.built > 0) { key = 'power'; msg = 'محتاج محطة كهرباء عشان البيوت تشتغل'; }
  else if (stats.waterSupply === 0 && stats.built > 0) { key = 'water'; msg = 'محتاج برج مياه عشان السكان يشربوا'; }
  else if (stats.unconnected > 0) { key = 'conn'; msg = 'فيه ' + stats.unconnected + ' مبنى مش متوصل بطريق'; }
  else if (stats.powerUse > stats.powerSupply) { key = 'pw2'; msg = 'الكهرباء مش كفاية — ابنِ محطة كهرباء'; }
  else if (stats.waterUse > stats.waterSupply) { key = 'wt2'; msg = 'المياه مش كفاية — ابنِ برج مياه'; }
  else if (stats.pop < 60) { key = 'more'; msg = 'زوّد بيوت عشان السكان يزيدوا ويفتحوا مباني جديدة'; }
  else if (VEH.fleet.length && !VEH.fleet.some(v => !v.hidden)) { key = 'crew'; msg = 'المطافي والشرطة جاهزين — عربياتهم هتطلع كمان شوية'; }
  else { key = 'ok'; msg = 'مدينتك شغالة — كمّل بناء وخلّي السكان سعداء'; }
  const el = $('hint');
  if (key !== hintKey) { hintKey = key; el.textContent = msg; }
  el.classList.add('show');
  clearTimeout(updateHint.t);
  updateHint.t = setTimeout(() => el.classList.remove('show'), 6000);
}

/* ---------- placement ---------- */
function buildCost(t) { const d = DEFS[t]; return d.levels ? d.levels[0].cost : d.cost; }
function isLocked(t) { const d = DEFS[t]; return !!(d.unlock && stats.pop < d.unlock); }

function canPlace(x, y, type) {
  const sz = DEFS[type].size || 1;
  if (!inBounds(x, y) || x + sz > GRID || y + sz > GRID) return 'بره الخريطة';
  for (let j = 0; j < sz; j++) for (let i = 0; i < sz; i++) if (state.tiles[idx(x + i, y + j)]) return 'المكان ده مشغول';
  if (state.coins < buildCost(type)) return 'فلوسك مش كفاية';
  return null;
}

function place(x, y, type) {
  const why = canPlace(x, y, type);
  if (why) { toast(why, 'bad'); return false; }
  const cost = buildCost(type);
  state.coins -= cost;
  const sz = DEFS[type].size || 1;
  const b = { t: type, lv: 0, v: (x * 7 + y * 13) % 4, s: sz, ax: x, ay: y, dir: -1, pop: performance.now() };
  if (sz > 1) b.dir = doorSideFor(x, y, sz);
  for (let j = 0; j < sz; j++) for (let i = 0; i < sz; i++) state.tiles[idx(x + i, y + j)] = b;
  animUntil = performance.now() + 320;
  recompute(); refreshHud(); updateHint(); save();
  if (type !== 'road' && !roadAround(x, y, sz)) toast('اتبنى، بس وصّله بطريق عشان يشتغل', 'bad');
  else if (DEFS[type].crew && b.dir < 0) toast('لازم طريق قدام الجراج عشان العربية تطلع', 'bad');
  else if (type === 'res') toast('بيت جديد — السكان في الطريق', 'good');
  else if (DEFS[type].crew) toast(DEFS[type].name + ' جاهز — العربية هتطلع كمان شوية', 'good');
  if (DEFS[type].crew) syncFleet();
  return true;
}

function demolish(x, y) {
  const t = tileAt(x, y);
  if (!t) { toast('مفيش حاجة هنا', 'bad'); return false; }
  const back = Math.round(buildCost(t.t) * 0.35);
  state.coins += back;
  for (const [cx, cy] of cellsOf(t)) state.tiles[idx(cx, cy)] = null;
  recompute(); refreshHud(); updateHint(); save(); closeInfo();
  if (DEFS[t.t].crew) syncFleet();
  toast('اتهدّ — رجعلك ' + back + ' عملة', 'good');
  return true;
}

function upgrade(x, y) {
  const t = tileAt(x, y);
  if (!t) return;
  const d = DEFS[t.t];
  if (!d.levels) return;
  const lv = t.lv || 0;
  if (lv >= d.levels.length - 1) { toast('المبنى ده وصل لأعلى مستوى', 'bad'); return; }
  const next = d.levels[lv + 1];
  if (state.coins < next.cost) { toast('محتاج ' + fmt(next.cost) + ' عملة للترقية', 'bad'); return; }
  state.coins -= next.cost;
  t.lv = lv + 1;
  t.pop = performance.now();
  animUntil = performance.now() + 320;
  recompute(); refreshHud(); updateHint(); save();
  toast('اترقّى لـ' + next.name, 'good');
  openInfo(x, y);
}

/* =====================================================================
   ART — everything drawn in local tile coords (tile centre = 0,0)
   ===================================================================== */
function poly(ctx, pts, fill, stroke, lw) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
}
function diamond(ctx, s, fill) {
  poly(ctx, [L(-.5 + s, -.5 + s), L(.5 - s, -.5 + s), L(.5 - s, .5 - s), L(-.5 + s, .5 - s)], fill);
}
function boxParts(x0, y0, x1, y1, h) {
  const A = L(x0, y0), B = L(x1, y0), C = L(x1, y1), D = L(x0, y1);
  return {
    A, B, C, D,
    top: [{ x: A.x, y: A.y - h }, { x: B.x, y: B.y - h }, { x: C.x, y: C.y - h }, { x: D.x, y: D.y - h }],
    left: [{ x: D.x, y: D.y }, { x: C.x, y: C.y }, { x: C.x, y: C.y - h }, { x: D.x, y: D.y - h }],
    right: [{ x: B.x, y: B.y }, { x: C.x, y: C.y }, { x: C.x, y: C.y - h }, { x: B.x, y: B.y - h }]
  };
}
function drawBox(ctx, x0, y0, x1, y1, h, base, opt) {
  const o = opt || {};
  const p = boxParts(x0, y0, x1, y1, h);
  const yTop = Math.min(p.D.y, p.C.y) - h, yBot = Math.max(p.D.y, p.C.y);
  const gl = ctx.createLinearGradient(0, yTop, 0, yBot);
  gl.addColorStop(0, shade(base, o.lt0 !== undefined ? o.lt0 : -0.04));
  gl.addColorStop(1, shade(base, o.lt1 !== undefined ? o.lt1 : -0.24));
  poly(ctx, p.left, gl);
  const gr = ctx.createLinearGradient(0, yTop, 0, yBot);
  gr.addColorStop(0, shade(base, o.rt0 !== undefined ? o.rt0 : -0.20));
  gr.addColorStop(1, shade(base, o.rt1 !== undefined ? o.rt1 : -0.40));
  poly(ctx, p.right, gr);
  poly(ctx, p.top, o.topFill || shade(base, 0.18));
  if (o.edge !== false) {
    ctx.strokeStyle = 'rgba(20,35,45,.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p.D.x, p.D.y); ctx.lineTo(p.C.x, p.C.y); ctx.lineTo(p.B.x, p.B.y);
    ctx.stroke();
  }
  return p;
}
function wallQuad(p0, p1, u0, u1, v0, v1) {
  const at = (u, v) => ({ x: p0.x + (p1.x - p0.x) * u, y: p0.y + (p1.y - p0.y) * u - v });
  return [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
}
function winGrid(ctx, p0, p1, h, o) {
  o = o || {};
  const rows = o.rows || 2, cols = o.cols || 3;
  const uPad = o.uPad !== undefined ? o.uPad : 0.12;
  const v0 = (o.v0 !== undefined ? o.v0 : 0.30) * h;
  const v1 = (o.v1 !== undefined ? o.v1 : 0.82) * h;
  const fill = o.fill || '#8ec6e4';
  const lit = o.lit || '#cfeaf7';
  const vh = (v1 - v0) / rows;
  for (let r = 0; r < rows; r++) {
    const y0 = v0 + r * vh + vh * 0.16;
    const y1 = y0 + vh * 0.66;
    for (let c = 0; c < cols; c++) {
      const uw = (1 - 2 * uPad) / cols;
      const u0 = uPad + c * uw + uw * 0.18;
      const u1 = u0 + uw * 0.64;
      const q = wallQuad(p0, p1, u0, u1, y0, y1);
      poly(ctx, q, ((r + c) % 5 === 0) ? lit : fill);
    }
  }
}
function cyl(ctx, cx, cy, rx, ry, h, base) {
  const top = cy - h;
  const g = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
  g.addColorStop(0, shade(base, 0.12));
  g.addColorStop(0.4, shade(base, -0.06));
  g.addColorStop(1, shade(base, -0.34));
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI);
  ctx.lineTo(cx - rx, top);
  ctx.ellipse(cx, top, rx, ry, 0, Math.PI, 0, false);
  ctx.closePath();
  ctx.fillStyle = g; ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, top, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = shade(base, 0.22); ctx.fill();
}
function circle(ctx, x, y, r, fill) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
}
function tree(ctx, x, y, s, hue) {
  ctx.fillStyle = 'rgba(24,50,30,.18)';
  ctx.beginPath(); ctx.ellipse(x + 3 * s, y + 1.5 * s, 7 * s, 3.2 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7b5a3c';
  ctx.fillRect(x - 1.4 * s, y - 7 * s, 2.8 * s, 7 * s);
  const g1 = hue || '#4f9d52';
  circle(ctx, x, y - 12 * s, 7.6 * s, g1);
  circle(ctx, x - 3.6 * s, y - 14.5 * s, 5.6 * s, shade(g1, 0.14));
  circle(ctx, x + 3.4 * s, y - 10.5 * s, 5 * s, shade(g1, 0.05));
  circle(ctx, x - 1 * s, y - 17 * s, 3.6 * s, shade(g1, 0.26));
}
function smoke(ctx, x, y, t, seed, s) {
  s = s || 1;
  for (let i = 0; i < 4; i++) {
    const p = ((t * 0.22 + i * 0.25 + seed * 0.31) % 1);
    const r = (2.6 + p * 7.5) * s;
    const yy = y - p * 30 * s;
    const xx = x + Math.sin((p * 3 + seed) * 2.2) * 4 * s + p * 5 * s;
    ctx.globalAlpha = 0.34 * (1 - p) * (1 - p * 0.2);
    circle(ctx, xx, yy, r, '#eef3f7');
  }
  ctx.globalAlpha = 1;
}
function blink(t, phase) { return 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 3.2 + (phase || 0))); }

/* ---------------- roads ---------------- */
function drawRoad(ctx, conn) {
  conn = conn || 0;
  poly(ctx, [L(-.5, -.5), L(.5, -.5), L(.5, .5), L(-.5, .5)], '#77808a');
  const s = 0.05;
  poly(ctx, [L(-.5 + s, -.5 + s), L(.5 - s, -.5 + s), L(.5 - s, .5 - s), L(-.5 + s, .5 - s)], '#4b525b');
  poly(ctx, [L(-.5 + s, -.5 + s), L(0, 0), L(-.5 + s, .5 - s)], 'rgba(255,255,255,.035)');
  const n = ((conn & 1) ? 1 : 0) + ((conn & 2) ? 1 : 0) + ((conn & 4) ? 1 : 0) + ((conn & 8) ? 1 : 0);
  const sx = (conn & 1) && (conn & 2), sy = (conn & 4) && (conn & 8);
  ctx.save();
  ctx.setLineDash([5, 6]);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = 'rgba(242,234,208,.8)';
  ctx.lineCap = 'butt';
  const seg = (a, b) => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); };
  if (sx && !sy) seg(L(-.5, 0), L(.5, 0));
  else if (sy && !sx) seg(L(0, -.5), L(0, .5));
  else if (n <= 2) {
    if (conn & 1) seg(L(0, 0), L(.5, 0));
    if (conn & 2) seg(L(0, 0), L(-.5, 0));
    if (conn & 4) seg(L(0, 0), L(0, .5));
    if (conn & 8) seg(L(0, 0), L(0, -.5));
  }
  ctx.restore();
}

/* ---------------- residential ---------------- */
const HOUSE_WALL = ['#f0e8d9', '#f6e9d6', '#e9eef3', '#f4e0d8', '#eef0e2'];
const HOUSE_ROOF = [
  ['#dd8259', '#cf7150', '#bc5e3f', '#a9523a'],
  ['#94a1ad', '#83909d', '#727e8b', '#616c79'],
  ['#c86a4c', '#b95c42', '#a94f38', '#96462f'],
  ['#b98a5e', '#a97b52', '#996d47', '#8a603e'],
  ['#8fa9b8', '#7f99a8', '#6f8898', '#5f7787']
];
function drawRes1(ctx, v) {
  diamond(ctx, 0.01, '#9ccb73');
  poly(ctx, [L(-.1, .48), L(.12, .48), L(.12, .1), L(-.1, .1)], '#cfc0a3');
  const s = 0.29, h = 20;
  const wall = HOUSE_WALL[v % HOUSE_WALL.length];
  const rc = HOUSE_ROOF[v % HOUSE_ROOF.length];
  const p = drawBox(ctx, -s, -s, s, s, h, wall);
  winGrid(ctx, p.D, p.C, h, { rows: 1, cols: 2, v0: .34, v1: .74, fill: '#93c7e3' });
  winGrid(ctx, p.B, p.C, h, { rows: 1, cols: 2, v0: .34, v1: .74, fill: '#7fb6d6' });
  poly(ctx, wallQuad(p.B, p.C, 0.60, 0.86, 0, 12), '#8a5a3b');
  poly(ctx, wallQuad(p.B, p.C, 0.60, 0.86, 12, 13.5), '#6d452c');
  const top = p.top;
  const cx = (top[0].x + top[2].x) / 2, cy = (top[0].y + top[2].y) / 2;
  const ex = (q) => ({ x: cx + (q.x - cx) * 1.09, y: cy + (q.y - cy) * 1.09 });
  const a = ex(top[0]), b = ex(top[1]), c = ex(top[2]), d = ex(top[3]);
  const apex = { x: cx, y: cy - 12 };
  poly(ctx, [a, b, apex], rc[0]);
  poly(ctx, [d, a, apex], rc[1]);
  poly(ctx, [b, c, apex], rc[2]);
  poly(ctx, [c, d, apex], rc[3]);
  ctx.save(); ctx.translate(0, -26);
  drawBox(ctx, -0.12, -0.12, 0.02, 0.02, 10, '#c9906c');
  ctx.restore();
  tree(ctx, -22, 8, 0.62, '#4f9d52');
}

function drawRes2(ctx, v) {
  diamond(ctx, 0.01, '#93c46d');
  const s = 0.33, h = 38;
  const wall = HOUSE_WALL[(v + 2) % HOUSE_WALL.length];
  const p = drawBox(ctx, -s, -s, s, s, h, wall);
  const fh = h / 3;
  for (let f = 1; f <= 2; f++) {
    poly(ctx, wallQuad(p.D, p.C, 0.04, 0.96, f * fh - 1.6, f * fh), 'rgba(255,255,255,.32)');
    poly(ctx, wallQuad(p.B, p.C, 0.04, 0.96, f * fh - 1.6, f * fh), 'rgba(255,255,255,.18)');
  }
  winGrid(ctx, p.D, p.C, h, { rows: 3, cols: 3, v0: .12, v1: .94, fill: '#8cc3e0' });
  winGrid(ctx, p.B, p.C, h, { rows: 3, cols: 3, v0: .12, v1: .94, fill: '#77b1d3' });
  poly(ctx, wallQuad(p.B, p.C, 0.38, 0.66, 0, 11), '#7d5a41');
  ctx.save(); ctx.translate(0, -h);
  drawBox(ctx, -s, -s, s, s, 3.5, shade(wall, -0.22));
  cyl(ctx, 0, -2, 6.5, 3.4, 9, '#b9c3c9');
  ctx.restore();
  tree(ctx, -23, 9, 0.6, '#55a457');
}

function drawRes3(ctx, v) {
  diamond(ctx, 0.01, '#8ec169');
  let p = drawBox(ctx, -0.36, -0.36, 0.36, 0.36, 10, '#c9d2da');
  winGrid(ctx, p.D, p.C, 10, { rows: 1, cols: 4, v0: .2, v1: .9, fill: '#a9d7ee' });
  winGrid(ctx, p.B, p.C, 10, { rows: 1, cols: 4, v0: .2, v1: .9, fill: '#93c6e2' });
  ctx.save(); ctx.translate(0, -10);
  const s = 0.24, h = 54;
  const glass = ['#d5dde5', '#d9d3c9', '#cdd8de', '#ded8cd'][v % 4];
  p = drawBox(ctx, -s, -s, s, s, h, glass, { topFill: '#eef4f8' });
  poly(ctx, wallQuad(p.D, p.C, 0.06, 0.2, 0, h), 'rgba(255,255,255,.55)');
  poly(ctx, wallQuad(p.B, p.C, 0.06, 0.2, 0, h), 'rgba(255,255,255,.35)');
  winGrid(ctx, p.D, p.C, h, { rows: 6, cols: 2, v0: .06, v1: .96, fill: '#8ec8e6', uPad: .26 });
  winGrid(ctx, p.B, p.C, h, { rows: 6, cols: 2, v0: .06, v1: .96, fill: '#79b4d6', uPad: .26 });
  ctx.save(); ctx.translate(0, -h);
  drawBox(ctx, -s, -s, s, s, 3, '#b9c3cd');
  ctx.fillStyle = '#9aa7b2'; ctx.fillRect(-1.2, -18, 2.4, 18);
  const g = blink(time, 1.3);
  ctx.globalAlpha = g; circle(ctx, 0, -20, 3.2, '#ff5b4a'); ctx.globalAlpha = 1;
  circle(ctx, 0, -20, 1.5, '#ffd9d3');
  ctx.restore();
  ctx.restore();
  tree(ctx, 24, 10, 0.55, '#4f9d52');
}

/* ---------------- commercial ---------------- */
function drawCom1(ctx, v) {
  diamond(ctx, 0.01, '#cfcabb');
  const s = 0.30, h = 25;
  const p = drawBox(ctx, -s, -s, s, s, h, '#f3e4c4');
  winGrid(ctx, p.D, p.C, h, { rows: 1, cols: 2, v0: .10, v1: .46, fill: '#a8d9ef' });
  winGrid(ctx, p.B, p.C, h, { rows: 1, cols: 2, v0: .10, v1: .46, fill: '#8ec6e2' });
  for (let i = 0; i < 4; i++) {
    const u0 = 0.05 + i * 0.225, u1 = u0 + 0.205;
    const col = i % 2 ? '#f8f2e6' : '#e05a4e';
    poly(ctx, wallQuad(p.D, p.C, u0, u1, 15, 21), col);
    poly(ctx, wallQuad(p.B, p.C, u0, u1, 15, 21), shade(col, -0.16));
  }
  poly(ctx, wallQuad(p.B, p.C, 0.30, 0.70, 0, 13), '#5d7f92');
  ctx.save(); ctx.translate(0, -h);
  drawBox(ctx, -s, -s, s, s, 2.6, '#d9cdb2');
  drawBox(ctx, -0.2, -0.2, 0.18, 0.18, 9, ['#2f9e6b', '#3b7fc4', '#e07a3c', '#8b5cc4'][v % 4]);
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.fillRect(-5, -6, 3, 3); ctx.fillRect(1, -6, 3, 3);
  ctx.restore();
}

function drawCom2(ctx, v) {
  diamond(ctx, 0.01, '#d3cec0');
  const s = 0.40, h = 33;
  const p = drawBox(ctx, -s, -s, s, s, h, '#eef1f4');
  poly(ctx, wallQuad(p.D, p.C, 0.05, 0.95, 3, 20), '#a9d8ee');
  poly(ctx, wallQuad(p.B, p.C, 0.05, 0.95, 3, 20), '#8ec2dd');
  for (let i = 1; i < 5; i++) {
    const u = i / 5;
    poly(ctx, wallQuad(p.D, p.C, u, u + 0.012, 3, 20), 'rgba(255,255,255,.55)');
    poly(ctx, wallQuad(p.B, p.C, u, u + 0.012, 3, 20), 'rgba(255,255,255,.4)');
  }
  poly(ctx, wallQuad(p.D, p.C, 0.05, 0.95, 22, 30), '#d9544a');
  poly(ctx, wallQuad(p.B, p.C, 0.05, 0.95, 22, 30), '#c04a41');
  ctx.save(); ctx.translate(0, -h);
  drawBox(ctx, -s, -s, s, s, 3, '#d5d9de');
  cyl(ctx, -9, -3, 5.5, 2.8, 6, '#b8c2c9');
  cyl(ctx, 8, -3, 4.5, 2.4, 5, '#c2cbd1');
  ctx.restore();
}

function drawCom3(ctx, v) {
  diamond(ctx, 0.01, '#c9c6bb');
  let p = drawBox(ctx, -0.34, -0.34, 0.34, 0.34, 12, '#d7dee5');
  winGrid(ctx, p.D, p.C, 12, { rows: 1, cols: 4, v0: .22, v1: .92, fill: '#b6e0f4' });
  winGrid(ctx, p.B, p.C, 12, { rows: 1, cols: 4, v0: .22, v1: .92, fill: '#9ecde6' });
  ctx.save(); ctx.translate(0, -12);
  const s = 0.25, h = 58;
  p = drawBox(ctx, -s, -s, s, s, h, '#c6d6e2', { topFill: '#e8f2f8' });
  winGrid(ctx, p.D, p.C, h, { rows: 7, cols: 2, v0: .04, v1: .97, fill: '#8fc9e8', uPad: .24 });
  winGrid(ctx, p.B, p.C, h, { rows: 7, cols: 2, v0: .04, v1: .97, fill: '#77b3d6', uPad: .24 });
  poly(ctx, wallQuad(p.D, p.C, 0.0, 1.0, h - 5, h), '#3aa06a');
  poly(ctx, wallQuad(p.B, p.C, 0.0, 1.0, h - 5, h), '#2f8a5b');
  ctx.save(); ctx.translate(0, -h);
  drawBox(ctx, -s, -s, s, s, 2.5, '#aab8c4');
  const g = blink(time, 0.4);
  ctx.globalAlpha = g; circle(ctx, 0, -4, 4, '#ffd36b'); ctx.globalAlpha = 1;
  ctx.restore();
  ctx.restore();
}

/* ---------------- industrial ---------------- */
function gableRoof(ctx, p, rh, c1, c2, c3) {
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const r1 = mid(p.top[0], p.top[3]), r2 = mid(p.top[1], p.top[2]);
  const a = p.top[0], b = p.top[1], c = p.top[2], d = p.top[3];
  const R1 = { x: r1.x, y: r1.y - rh }, R2 = { x: r2.x, y: r2.y - rh };
  poly(ctx, [a, b, R2, R1], c1);
  poly(ctx, [d, c, R2, R1], c2);
  poly(ctx, [a, R1, d], c3);
  poly(ctx, [b, c, R2], shade(c3, -0.1));
  return { R1, R2 };
}

function drawInd1(ctx, v) {
  diamond(ctx, 0.01, '#b7b9ac');
  const s = 0.32, h = 20;
  const p = drawBox(ctx, -s, -s, s, s, h, '#c9ccd1');
  poly(ctx, wallQuad(p.D, p.C, 0.08, 0.92, 3, 13), '#8e9aa2');
  poly(ctx, wallQuad(p.B, p.C, 0.08, 0.92, 3, 13), '#7c8890');
  poly(ctx, wallQuad(p.D, p.C, 0.08, 0.92, 13, 14.5), '#5f6b73');
  gableRoof(ctx, p, 9, '#8b959c', '#6f7a82', '#a3acb2');
  ctx.save(); ctx.translate(0, -h - 6);
  drawBox(ctx, 0.10, -0.02, 0.24, 0.12, 18, '#b3b8bd');
  ctx.restore();
  smoke(ctx, 4, -h - 26, time, 1, 0.75);
  tree(ctx, -24, 10, 0.55, '#5a9c58');
}

function drawInd2(ctx, v) {
  diamond(ctx, 0.01, '#b3b5a8');
  const s = 0.38, h = 27;
  const p = drawBox(ctx, -s, -s, s, s, h, '#c2c6cb');
  poly(ctx, wallQuad(p.D, p.C, 0.06, 0.94, 3, 15), '#8b979f');
  poly(ctx, wallQuad(p.B, p.C, 0.06, 0.94, 3, 15), '#78848c');
  for (let i = 0; i < 4; i++) {
    const u = 0.1 + i * 0.21;
    poly(ctx, wallQuad(p.D, p.C, u, u + 0.14, 16, 24), '#6d7a82');
    poly(ctx, wallQuad(p.B, p.C, u, u + 0.14, 16, 24), '#5f6b73');
  }
  gableRoof(ctx, p, 11, '#848f96', '#69747c', '#9aa4ab');
  ctx.save(); ctx.translate(0, -h - 7);
  drawBox(ctx, -0.24, 0.08, -0.10, 0.22, 22, '#aeb4b9');
  drawBox(ctx, 0.14, -0.06, 0.26, 0.06, 15, '#b8bec3');
  ctx.restore();
  smoke(ctx, -7, -h - 36, time, 2, 0.85);
  smoke(ctx, 8, -h - 28, time, 5, 0.6);
  cyl(ctx, -20, 10, 8, 4, 16, '#d3d8dc');
  tree(ctx, 24, 12, 0.5, '#5a9c58');
}

function drawInd3(ctx, v) {
  diamond(ctx, 0.01, '#aeafa2');
  let p = drawBox(ctx, -0.42, -0.42, 0.42, 0.42, 22, '#bcc0c6');
  poly(ctx, wallQuad(p.D, p.C, 0.05, 0.95, 3, 13), '#8a959d');
  poly(ctx, wallQuad(p.B, p.C, 0.05, 0.95, 3, 13), '#77838b');
  ctx.save(); ctx.translate(0, -22);
  p = drawBox(ctx, -0.30, -0.30, 0.30, 0.30, 14, '#c7ccd2');
  gableRoof(ctx, p, 8, '#8b959c', '#6f7a82', '#a3acb2');
  ctx.restore();
  ctx.save(); ctx.translate(0, -36);
  drawBox(ctx, -0.30, -0.02, -0.16, 0.12, 26, '#adb3b8');
  drawBox(ctx, -0.04, -0.02, 0.10, 0.12, 20, '#b6bcc1');
  drawBox(ctx, 0.20, -0.02, 0.32, 0.10, 15, '#bdc3c8');
  ctx.restore();
  smoke(ctx, -15, -62, time, 3, 0.9);
  smoke(ctx, 2, -56, time, 7, 0.75);
  cyl(ctx, 24, 12, 9, 4.5, 18, '#d0d5d9');
  tree(ctx, -26, 14, 0.5, '#5a9c58');
}

/* ---------------- services ---------------- */
function drawPower(ctx, v) {
  diamond(ctx, 0.01, '#c3c6b7');
  const s = 0.36, h = 22;
  const p = drawBox(ctx, -s, -s, s, s, h, '#b9c0c6');
  poly(ctx, wallQuad(p.D, p.C, 0.06, 0.94, 4, 14), '#7f8c95');
  poly(ctx, wallQuad(p.B, p.C, 0.06, 0.94, 4, 14), '#6d7a83');
  poly(ctx, wallQuad(p.D, p.C, 0.06, 0.94, 15, 17), '#e9a13b');
  poly(ctx, wallQuad(p.B, p.C, 0.06, 0.94, 15, 17), '#cf8c2f');
  ctx.save(); ctx.translate(0, -h);
  drawBox(ctx, -s, -s, s, s, 3, '#9aa4ab');
  ctx.restore();
  cyl(ctx, -13, -6, 10, 5, 26, '#cfd4d8');
  cyl(ctx, 11, 2, 8, 4, 21, '#d6dadd');
  smoke(ctx, -13, -38, time, 4, 1.1);
  smoke(ctx, 11, -30, time, 9, 0.85);
  ctx.save();
  ctx.globalAlpha = 0.9;
  circle(ctx, 20, 8, 4.5, '#e9a13b');
  ctx.restore();
}

function drawWater(ctx, v) {
  diamond(ctx, 0.01, '#c6c9ba');
  const legs = [[-0.26, -0.26], [0.26, -0.26], [-0.26, 0.26], [0.26, 0.26]];
  legs.forEach(([x, y]) => {
    drawBox(ctx, x - 0.04, y - 0.04, x + 0.04, y + 0.04, 24, '#a9b2b9');
  });
  ctx.save(); ctx.translate(0, -24);
  drawBox(ctx, -0.2, -0.2, 0.2, 0.2, 3, '#9aa4ab');
  cyl(ctx, 0, 0, 15, 7.5, 16, '#dfe6ea');
  ctx.fillStyle = '#3b8fd4';
  ctx.beginPath(); ctx.ellipse(0, -6, 15, 7.5, 0, 0, Math.PI); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, -12, 15, 7.5, 0, 0, Math.PI); ctx.fill();
  ctx.restore();
  ctx.save(); ctx.translate(0, -40);
  cyl(ctx, 0, 0, 15, 7.5, 2, '#cfd7dc');
  ctx.beginPath();
  ctx.moveTo(-15, 0); ctx.lineTo(0, -13); ctx.lineTo(15, 0);
  ctx.closePath();
  ctx.fillStyle = '#8fa3b0'; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-15, 0); ctx.lineTo(0, -13); ctx.lineTo(15, 0);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fill();
  ctx.restore();
  tree(ctx, -24, 12, 0.55, '#4f9d52');
}

function drawPark(ctx, v) {
  poly(ctx, [L(-.5, -.5), L(.5, -.5), L(.5, .5), L(-.5, .5)], '#5f9c52');
  poly(ctx, [L(-.5, -.5), L(.5, -.5), L(.5, .5), L(-.5, .5)], null, 'rgba(38,80,45,.35)', 1.4);
  poly(ctx, [L(-.46, -.46), L(.46, -.46), L(.46, .46), L(-.46, .46)], '#79b95f');
  const path = '#e2d6b4';
  poly(ctx, [L(-.46, -.08), L(.46, -.08), L(.46, .06), L(-.46, .06)], path);
  poly(ctx, [L(-.08, -.46), L(.06, -.46), L(.06, .46), L(-.08, .46)], path);
  circle(ctx, 0, 0, 9, '#cfd9c9');
  circle(ctx, 0, 0, 7, '#5aa9d6');
  circle(ctx, 0, -1, 3.4, '#7fc4e8');
  const t = time * 1.6;
  for (let i = 0; i < 3; i++) {
    const a = t + i * 2.1;
    ctx.globalAlpha = 0.55;
    circle(ctx, Math.cos(a) * 5, -4 - Math.abs(Math.sin(a)) * 6, 1.5, '#dff3ff');
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#a8cfe4'; ctx.fillRect(-0.8, -12, 1.6, 10);
  tree(ctx, -18, -12, 0.62, '#4a9a4d');
  tree(ctx, 17, -9, 0.5, '#57a85a');
  tree(ctx, -13, 15, 0.46, '#4a9a4d');
  circle(ctx, 15, 12, 2.4, '#e8637a');
  circle(ctx, 11, 15, 2, '#f0b23c');
  circle(ctx, 19, 15, 1.8, '#e8637a');
}

function drawPolice(ctx, v) {
  diamond(ctx, 0.01, '#c8ccd6');
  const s = 0.32, h = 26;
  const p = drawBox(ctx, -s, -s, s, s, h, '#e4e9f0');
  poly(ctx, wallQuad(p.D, p.C, 0, 1, 17, 22), '#2f5f9e');
  poly(ctx, wallQuad(p.B, p.C, 0, 1, 17, 22), '#27508a');
  winGrid(ctx, p.D, p.C, h, { rows: 1, cols: 3, v0: .12, v1: .44, fill: '#9ecfe8' });
  winGrid(ctx, p.B, p.C, h, { rows: 1, cols: 3, v0: .12, v1: .44, fill: '#8ac0dd' });
  poly(ctx, wallQuad(p.B, p.C, 0.34, 0.66, 0, 12), '#3c5a7a');
  ctx.save(); ctx.translate(0, -h);
  drawBox(ctx, -s, -s, s, s, 3, '#c6ccd6');
  drawBox(ctx, -0.18, -0.18, 0.16, 0.16, 6, '#2f5f9e');
  const g = blink(time, 0);
  ctx.globalAlpha = g; circle(ctx, 0, -8, 4.5, '#3d8bff'); ctx.globalAlpha = 1;
  circle(ctx, 0, -8, 2, '#cfe3ff');
  ctx.restore();
}

function drawFire(ctx, v) {
  diamond(ctx, 0.01, '#d0c6bd');
  const s = 0.33, h = 25;
  const p = drawBox(ctx, -s, -s, s, s, h, '#f2e6dc');
  poly(ctx, wallQuad(p.D, p.C, 0, 1, 16, 21), '#c8402f');
  poly(ctx, wallQuad(p.B, p.C, 0, 1, 16, 21), '#ad3628');
  poly(ctx, wallQuad(p.D, p.C, 0.08, 0.44, 0, 15), '#8f3a2c');
  poly(ctx, wallQuad(p.D, p.C, 0.52, 0.92, 0, 15), '#8f3a2c');
  poly(ctx, wallQuad(p.B, p.C, 0.10, 0.44, 0, 15), '#7d3327');
  poly(ctx, wallQuad(p.B, p.C, 0.54, 0.90, 0, 15), '#7d3327');
  winGrid(ctx, p.B, p.C, h, { rows: 1, cols: 2, v0: .70, v1: .92, fill: '#9ecfe8' });
  ctx.save(); ctx.translate(0, -h);
  drawBox(ctx, -s, -s, s, s, 3, '#d9cfc6');
  drawBox(ctx, -0.16, -0.16, 0.14, 0.14, 5, '#c8402f');
  const g = blink(time, 1.7);
  ctx.globalAlpha = g; circle(ctx, 0, -6, 4, '#ff5b4a'); ctx.globalAlpha = 1;
  circle(ctx, 0, -6, 1.8, '#ffd9d3');
  ctx.restore();
}


/* ---------------- civic buildings (2x2, with garage) ---------------- */
const CIVIC_STYLE = {
  police:   { wall: '#eef2f7', band: '#2f5f9e', trim: '#1f4a80', roof: '#c6ccd6' },
  fire:     { wall: '#f6ece2', band: '#c8402f', trim: '#9e2f22', roof: '#d9cfc6' },
  hospital: { wall: '#f4f8f9', band: '#2fa3a3', trim: '#1f7d7d', roof: '#cfe0e2' },
  gov:      { wall: '#efe6d2', band: '#b8912f', trim: '#8f6f1f', roof: '#ded2b8' }
};
function flag(ctx, x, y, h, col) {
  ctx.fillStyle = '#9aa6b2';
  ctx.fillRect(x - 0.8, y - h, 1.6, h);
  const f = ctx.createLinearGradient(x, y - h, x + 11, y - h);
  f.addColorStop(0, col); f.addColorStop(1, shade(col, 0.18));
  ctx.fillStyle = f;
  const w = 11, hh = 7, wave = Math.sin(time * 3) * 1.2;
  ctx.beginPath();
  ctx.moveTo(x, y - h);
  ctx.quadraticCurveTo(x + w * 0.5, y - h - wave, x + w, y - h + 0.5);
  ctx.lineTo(x + w, y - h + hh);
  ctx.quadraticCurveTo(x + w * 0.5, y - h + hh - wave, x, y - h + hh);
  ctx.closePath(); ctx.fill();
}
function drawCivic(ctx, kind, dir, doorOpen, tt) {
  const st = CIVIC_STYLE[kind] || CIVIC_STYLE.gov;
  doorOpen = doorOpen || 0;
  // plot slab
  drawBox(ctx, -0.46, -0.46, 1.46, 1.46, 2.6, '#cdd1cf', { topFill: '#dfe3e0', edge: false });
  // plaza markings
  poly(ctx, [L(-0.40, -0.40), L(0.30, -0.40), L(0.30, 1.40), L(-0.40, 1.40)], 'rgba(255,255,255,.16)');
  poly(ctx, [L(-0.34, 1.12), L(0.62, 1.12), L(0.62, 1.30), L(-0.34, 1.30)], 'rgba(255,255,255,.35)');
  poly(ctx, [L(1.12, -0.34), L(1.30, -0.34), L(1.30, 0.62), L(1.12, 0.62)], 'rgba(255,255,255,.35)');
  // main block + garage wing, arranged so the door faces the road
  let main, wing, doorWall;
  const H = kind === 'gov' ? 46 : 36;
  if (dir === 1) {
    main = [-0.40, -0.40, 0.86, 0.50];
    wing = [-0.30, 0.56, 0.56, 1.42];
    doorWall = { p0: L(-0.30, 1.42), p1: L(0.56, 1.42), side: 'y' };
  } else {
    main = [-0.40, -0.40, 0.50, 0.86];
    wing = [0.56, -0.30, 1.42, 0.56];
    doorWall = { p0: L(1.42, -0.30), p1: L(1.42, 0.56), side: 'x' };
  }
  // garage wing (drawn first, it is behind on screen for dir 0? keep order by depth)
  const wingBehind = (wing[0] + wing[1]) < (main[0] + main[1]);
  const drawWing = () => {
    const wp = drawBox(ctx, wing[0], wing[1], wing[2], wing[3], 15, shade(st.wall, -0.04), { topFill: shade(st.roof, 0.1) });
    const u0 = 0.26, u1 = 0.84, dh = 11;
    // frame
    poly(ctx, wallQuad(doorWall.p0, doorWall.p1, u0 - 0.05, u1 + 0.05, 0, dh + 2.5), shade(st.trim, -0.05));
    // opening
    poly(ctx, wallQuad(doorWall.p0, doorWall.p1, u0, u1, 0, dh), '#3d454f');
    // interior floor + back wall hint
    poly(ctx, wallQuad(doorWall.p0, doorWall.p1, u0 + 0.01, u1 - 0.01, 0, 2.6), 'rgba(255,222,160,.22)');
    poly(ctx, wallQuad(doorWall.p0, doorWall.p1, u0 + 0.02, u1 - 0.02, 5.2, dh), 'rgba(255,255,255,.07)');
    // roller panel (slides up)
    const top = dh * doorOpen;
    if (top < dh - 0.4) {
      poly(ctx, wallQuad(doorWall.p0, doorWall.p1, u0, u1, top, dh), '#cbd1d7');
      for (let i = 0; i < 5; i++) {
        const v = top + (dh - top) * (i / 5);
        poly(ctx, wallQuad(doorWall.p0, doorWall.p1, u0, u1, v, Math.min(dh, v + 0.8)), 'rgba(255,255,255,.4)');
      }
    }
    // canopy
    poly(ctx, wallQuad(doorWall.p0, doorWall.p1, u0 - 0.08, u1 + 0.08, dh + 3.2, dh + 5.6), shade(st.band, -0.05));
    poly(ctx, wallQuad(doorWall.p0, doorWall.p1, u0 - 0.08, u1 + 0.08, dh + 2.4, dh + 3.2), shade(st.band, -0.3));
    poly(ctx, [wp.top[0], wp.top[1], wp.top[2], wp.top[3]], null, 'rgba(30,45,60,.15)', 1);
  };
  const drawMain = () => {
    const mp = drawBox(ctx, main[0], main[1], main[2], main[3], H, st.wall, { topFill: shade(st.roof, 0.12) });
    // band
    poly(ctx, wallQuad(mp.D, mp.C, 0, 1, H - 8, H - 4), st.band);
    poly(ctx, wallQuad(mp.B, mp.C, 0, 1, H - 8, H - 4), shade(st.band, -0.16));
    // windows
    const rows = kind === 'gov' ? 3 : 2;
    winGrid(ctx, mp.D, mp.C, H, { rows: rows, cols: 3, v0: 0.14, v1: 0.80, fill: '#9fd0e8', lit: '#d8eef8' });
    winGrid(ctx, mp.B, mp.C, H, { rows: rows, cols: 3, v0: 0.14, v1: 0.80, fill: '#8bc2dd' });
    // entrance
    poly(ctx, wallQuad(mp.B, mp.C, 0.40, 0.62, 0, 12), shade(st.trim, -0.1));
    poly(ctx, wallQuad(mp.D, mp.C, 0.40, 0.62, 0, 12), st.trim);
    if (kind === 'gov') {
      // columns
      for (let i = 0; i < 3; i++) {
        const u = 0.12 + i * 0.26;
        poly(ctx, wallQuad(mp.D, mp.C, u, u + 0.07, 0, H - 10), '#fbf7ee');
        poly(ctx, wallQuad(mp.B, mp.C, u, u + 0.07, 0, H - 10), '#e6ddc9');
      }
      poly(ctx, wallQuad(mp.D, mp.C, 0.02, 0.96, H - 12, H - 9), '#f3ecdb');
    }
    if (kind === 'hospital') {
      poly(ctx, wallQuad(mp.D, mp.C, 0.44, 0.58, H - 22, H - 8), '#ffffff');
      poly(ctx, wallQuad(mp.D, mp.C, 0.49, 0.53, H - 20, H - 10), '#d63c3c');
      poly(ctx, wallQuad(mp.D, mp.C, 0.45, 0.57, H - 17, H - 13), '#d63c3c');
    }
    // roof details
    ctx.save(); ctx.translate(0, -H);
    drawBox(ctx, main[0] + 0.06, main[1] + 0.06, main[2] - 0.06, main[3] - 0.06, 2.6, shade(st.roof, -0.05));
    if (kind === 'gov') {
      drawBox(ctx, 0.0, -0.16, 0.26, 0.10, 9, '#e4dcc6');
      flag(ctx, 0.02, -9, 22, '#2f9e6b');
    } else if (kind === 'hospital') {
      drawBox(ctx, -0.18, -0.18, 0.02, 0.02, 5, '#d7e2e4');
      flag(ctx, 0.0, -5, 18, '#2fa3a3');
    } else {
      drawBox(ctx, -0.16, -0.14, 0.04, 0.06, 4.5, '#c3c9cf');
      flag(ctx, 0.0, -4.5, 16, st.band);
    }
    // roof light bar
    const on = blink(time, kind === 'police' ? 0 : 1.4);
    ctx.globalAlpha = on;
    circle(ctx, 0.34, -3, 2.6, kind === 'fire' ? '#ff5b4a' : (kind === 'police' ? '#3d8bff' : '#ff5b4a'));
    ctx.globalAlpha = 1;
    ctx.restore();
  };
  if (wingBehind) { drawWing(); drawMain(); } else { drawMain(); drawWing(); }
}

/* ---------------- dispatcher ---------------- */
const ART = {
  res: [drawRes1, drawRes2, drawRes3],
  com: [drawCom1, drawCom2, drawCom3],
  ind: [drawInd1, drawInd2, drawInd3],
};
function drawTileArt(ctx, tile, opt) {
  const t = tile.t, lv = Math.min(tile.lv || 0, 2);
  opt = opt || {};
  if (t === 'road') return drawRoad(ctx, opt.conn);
  if (ART[t]) return ART[t][lv](ctx, tile.v || 0);
  if (t === 'power') return drawPower(ctx);
  if (t === 'water') return drawWater(ctx);
  if (t === 'park') return drawPark(ctx);
  if (CIVIC_STYLE[t]) {
    if (sizeOf(tile) > 1) return drawCivic(ctx, t, tile.dir === undefined ? 0 : tile.dir, opt.door || 0, opt);
    return (t === 'fire' ? drawFire : drawPolice)(ctx);
  }
}
function roadConn(x, y) {
  let c = 0;
  const r = (a, b) => { const t = tileAt(a, b); return t && t.t === 'road'; };
  if (r(x + 1, y)) c |= 1;
  if (r(x - 1, y)) c |= 2;
  if (r(x, y + 1)) c |= 4;
  if (r(x, y - 1)) c |= 8;
  return c;
}
/* ---------------- icons for the build menu ---------------- */
function paintIcon(canvas, type, lv) {
  const g = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  g.clearRect(0, 0, w, h);
  const tile = { t: type, lv: lv || 0, v: 0, s: (DEFS[type] && DEFS[type].size) || 1, dir: 0 };
  if ((DEFS[type] && DEFS[type].size) > 1) {
    // 2x2 buildings sit inside a big plot, so crop to the art and fit it,
    // otherwise the icon looks tiny next to the 1x1 cards.
    const S = 320;
    const off = document.createElement('canvas');
    off.width = S; off.height = S;
    const o = off.getContext('2d');
    o.save();
    o.translate(S / 2, S * 0.62);
    o.scale(S / 132, S / 132);
    drawTileArt(o, tile, { conn: 15 });
    o.restore();
    const d = o.getImageData(0, 0, S, S).data;
    let x0 = S, y0 = S, x1 = 0, y1 = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      if (d[(y * S + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    if (x1 <= x0 || y1 <= y0) return;
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    const fit = Math.min(w * 0.94 / bw, h * 0.94 / bh);
    g.drawImage(off, x0, y0, bw, bh, (w - bw * fit) / 2, (h - bh * fit) / 2, bw * fit, bh * fit);
    return;
  }
  g.save();
  g.translate(w / 2, h * 0.70);
  const k = w / 96;
  g.scale(k, k);
  drawTileArt(g, tile, { conn: 15 });
  g.restore();
}

/* =====================================================================
   CANVAS / CAMERA
   ===================================================================== */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = 360, H = 720, dpr = 1;
const cam = { x: 0, y: 320, z: 0.85 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  W = canvas.clientWidth || window.innerWidth;
  H = canvas.clientHeight || window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  needsDraw = true;
}
function screenToWorld(sx, sy) {
  return { x: (sx - W / 2) / cam.z + cam.x, y: (sy - H / 2) / cam.z + cam.y };
}
function worldToScreen(wx, wy) {
  return { x: (wx - cam.x) * cam.z + W / 2, y: (wy - cam.y) * cam.z + H / 2 };
}
function clampCam() {
  cam.x = clamp(cam.x, -700, 700);
  cam.y = clamp(cam.y, -140, 780);
}
function camToCentre(instant) {
  cam.x = 0; cam.y = 330; cam.z = 0.78;
  needsDraw = true;
}
function pick(cx, cy) {
  const w = screenToWorld(cx, cy);
  const gx = w.x / TW + w.y / TH;
  const gy = w.y / TH - w.x / TW;
  const x = Math.floor(gx), y = Math.floor(gy);
  return inBounds(x, y) ? { x, y } : null;
}

/* =====================================================================
   GROUND (pre-rendered once)
   ===================================================================== */
const G = { cv: null, x0: 0, y0: 0, w: 0, h: 0 };
function hash2(x, y) {
  let n = x * 374761393 + y * 668265263;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) & 0x7fffffff) / 0x7fffffff;
}
function buildGround() {
  const pad = 3, S = 1.6, cliff = 46;
  const w = (GRID + 2 * pad) * TW;
  const h = (GRID + 2 * pad) * TH + cliff + 50;
  const x0 = -(GRID + 2 * pad) * TW / 2;
  const y0 = -pad * TH - 42;
  const cv = document.createElement('canvas');
  cv.width = Math.round(w * S); cv.height = Math.round(h * S);
  const g = cv.getContext('2d');
  g.scale(S, S);
  g.translate(-x0, -y0);
  const W2 = (a, b) => ({ x: (a - b) * TW / 2, y: (a + b) * TH / 2 });
  const A = W2(-pad, -pad), B = W2(GRID + pad, -pad), C = W2(GRID + pad, GRID + pad), D = W2(-pad, GRID + pad);
  // ---- cliff (visible sides) ----
  const gL = g.createLinearGradient(0, D.y - 10, 0, C.y + cliff);
  gL.addColorStop(0, '#8a6b4c'); gL.addColorStop(0.55, '#6f5540'); gL.addColorStop(1, '#523f31');
  poly(g, [D, C, { x: C.x, y: C.y + cliff }, { x: D.x, y: D.y + cliff }], gL);
  const gR = g.createLinearGradient(0, B.y - 10, 0, C.y + cliff);
  gR.addColorStop(0, '#775a41'); gR.addColorStop(0.55, '#5f4835'); gR.addColorStop(1, '#44342a');
  poly(g, [B, C, { x: C.x, y: C.y + cliff }, { x: B.x, y: B.y + cliff }], gR);
  g.globalAlpha = 0.16;
  for (let i = 0; i < 9; i++) {
    const t = i / 9, yy = 6 + i * 5;
    g.strokeStyle = '#2c211a'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(D.x, D.y + yy + t * 4); g.lineTo(C.x, C.y + yy + t * 4); g.stroke();
    g.beginPath(); g.moveTo(B.x, B.y + yy + t * 4); g.lineTo(C.x, C.y + yy + t * 4); g.stroke();
  }
  g.globalAlpha = 1;
  // ---- top face ----
  poly(g, [A, B, C, D], '#9ccb76');
  for (let y = -pad; y < GRID + pad; y++) {
    for (let x = -pad; x < GRID + pad; x++) {
      const buildable = x >= 0 && y >= 0 && x < GRID && y < GRID;
      const hv = hash2(x + 40, y + 40);
      const base = buildable ? '#a2d07a' : '#8fbe6b';
      const col = shade(base, (hv - 0.5) * 0.055);
      poly(g, [W2(x, y), W2(x + 1, y), W2(x + 1, y + 1), W2(x, y + 1)], col);
      if (hv > 0.86) {
        const p = W2(x + 0.5, y + 0.5);
        g.globalAlpha = 0.35;
        for (let k = 0; k < 3; k++) {
          const o = (k - 1) * 4;
          g.strokeStyle = '#6f9f4e'; g.lineWidth = 1.1;
          g.beginPath(); g.moveTo(p.x + o, p.y + 1); g.lineTo(p.x + o + 1.5, p.y - 3); g.stroke();
        }
        g.globalAlpha = 1;
      }
    }
  }
  for (let y = -pad; y < GRID + pad; y++) {
    for (let x = -pad; x < GRID + pad; x++) {
      if (x >= 0 && y >= 0 && x < GRID && y < GRID) continue;
      const hv = hash2(x * 3 + 7, y * 5 + 11);
      const p = W2(x + 0.5, y + 0.5);
      if (hv > 0.55) {
        const s = 0.6 + hash2(x + 3, y + 9) * 0.55;
        tree(g, p.x + (hash2(x, y) - 0.5) * 14, p.y + 2, s, hv > 0.8 ? '#4a944d' : '#57a45a');
      } else if (hv < 0.12) {
        g.fillStyle = 'rgba(120,130,120,.55)';
        g.beginPath(); g.ellipse(p.x, p.y, 5, 3, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(160,170,160,.5)';
        g.beginPath(); g.ellipse(p.x - 1, p.y - 1.5, 3.4, 2, 0, 0, Math.PI * 2); g.fill();
      }
    }
  }
  g.save();
  g.beginPath();
  const vA = W2(0, 0), vB = W2(GRID, 0), vC = W2(GRID, GRID), vD = W2(0, GRID);
  g.moveTo(vA.x, vA.y); g.lineTo(vB.x, vB.y); g.lineTo(vC.x, vC.y); g.lineTo(vD.x, vD.y); g.closePath();
  g.clip();
  const vg = g.createRadialGradient(0, GRID * TH / 2, GRID * TH * 0.30, 0, GRID * TH / 2, GRID * TW * 0.42);
  vg.addColorStop(0, 'rgba(28,58,34,0)');
  vg.addColorStop(1, 'rgba(28,58,34,.13)');
  g.fillStyle = vg; g.fillRect(-GRID * TW, -GRID * TH, GRID * TW * 2, GRID * TH * 3);
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,.075)'; g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i <= GRID; i++) {
    const a = W2(i, 0), b = W2(i, GRID);
    g.moveTo(a.x, a.y); g.lineTo(b.x, b.y);
    const c = W2(0, i), d = W2(GRID, i);
    g.moveTo(c.x, c.y); g.lineTo(d.x, d.y);
  }
  g.stroke();
  poly(g, [W2(0, 0), W2(GRID, 0), W2(GRID, GRID), W2(0, GRID)], null, 'rgba(255,255,255,.24)', 1.5);
  G.cv = cv; G.x0 = x0; G.y0 = y0; G.w = w; G.h = h;
}

/* =====================================================================
   RENDER
   ===================================================================== */
let drawList = [], dirty = true, needsDraw = true, lastDraw = 0, animUntil = 0;
function rebuildList() {
  drawList = [];
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const t = state.tiles[idx(x, y)];
    if (!t || !isAnchor(t, x, y)) continue;
    const sz = sizeOf(t);
    drawList.push({ x, y, t, sz, d: (x + sz - 1) + (y + sz - 1) });
  }
  drawList.sort((a, b) => (a.d - b.d) || (a.x - b.x));
  dirty = false;
}
function tileWorld(x, y) { return { x: (x - y) * TW / 2, y: (x + y) * TH / 2 }; }

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(cam.z, cam.z);
  ctx.translate(-cam.x, -cam.y);
  if (G.cv) ctx.drawImage(G.cv, G.x0, G.y0, G.w, G.h);

  const pad = 110;
  const l = cam.x - W / (2 * cam.z) - pad, r = cam.x + W / (2 * cam.z) + pad;
  const tp = cam.y - H / (2 * cam.z) - pad, bt = cam.y + H / (2 * cam.z) + pad;
  if (dirty) rebuildList();

  for (const it of drawList) {
    const p = tileWorld(it.x + 0.5, it.y + 0.5);
    if (p.x < l || p.x > r || p.y < tp || p.y > bt) continue;
    if (it.t.t === 'road' || it.t.t === 'park') continue;
    const k2 = it.sz > 1 ? it.sz : 1;
    ctx.save();
    ctx.translate(p.x + 7 * k2, p.y + 4 * k2);
    poly(ctx, [L(-.46 * k2, -.46 * k2), L(.46 * k2, -.46 * k2), L(.46 * k2, .46 * k2), L(-.46 * k2, .46 * k2)], 'rgba(26,52,34,.15)');
    poly(ctx, [L(-.34 * k2, -.34 * k2), L(.34 * k2, -.34 * k2), L(.34 * k2, .34 * k2), L(-.34 * k2, .34 * k2)], 'rgba(26,52,34,.09)');
    ctx.restore();
  }
  const vs = [];
  for (const v of VEH.cars) if (!v.hidden) vs.push(v);
  for (const v of VEH.fleet) if (!v.hidden) vs.push(v);
  vs.sort((a, b) => (a.gx + a.gy) - (b.gx + b.gy));
  let vi = 0;
  for (const it of drawList) {
    const p = tileWorld(it.x + 0.5, it.y + 0.5);
    while (vi < vs.length && (vs[vi].gx + vs[vi].gy) <= it.d) { drawVehicle(ctx, vs[vi]); vi++; }
    if (p.x < l || p.x > r || p.y < tp || p.y > bt) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    if (it.t.pop) {
      const age = (performance.now() - it.t.pop) / 260;
      if (age < 1) { const k = 0.62 + 0.38 * (1 - Math.pow(1 - age, 3)); ctx.scale(k, k); }
      else it.t.pop = 0;
    }
    drawTileArt(ctx, it.t, { conn: it.t.t === 'road' ? roadConn(it.x, it.y) : 0, door: it.t.door || 0 });
    ctx.restore();
  }
  while (vi < vs.length) { drawVehicle(ctx, vs[vi]); vi++; }
  if (tool) drawBuildOverlay();
  else if (inspectTile) {
    const it = tileAt(inspectTile.x, inspectTile.y);
    const cells = it ? cellsOf(it) : [[inspectTile.x, inspectTile.y]];
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.92)';
    ctx.lineWidth = 2.2;
    for (const [cx, cy] of cells) {
      const p = tileWorld(cx + 0.5, cy + 0.5);
      ctx.save(); ctx.translate(p.x, p.y);
      poly(ctx, [L(-.5, -.5), L(.5, -.5), L(.5, .5), L(-.5, .5)], null, 'rgba(255,255,255,.9)', 2.2);
      ctx.restore();
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawBuildOverlay() {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,.13)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= GRID; i++) {
    const a = tileWorld(i, 0), b = tileWorld(i, GRID);
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    const c = tileWorld(0, i), d = tileWorld(GRID, i);
    ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y);
  }
  ctx.stroke();
  ctx.restore();
  if (!hoverTile) return;
  const x = hoverTile.x, y = hoverTile.y;
  const existing = tileAt(x, y);
  let sz = 1, cells = [[x, y]];
  if (tool === 'bulldoze') {
    if (existing) { sz = sizeOf(existing); cells = cellsOf(existing); }
  } else {
    sz = DEFS[tool].size || 1;
    cells = [];
    for (let j = 0; j < sz; j++) for (let i = 0; i < sz; i++) cells.push([x + i, y + j]);
  }
  const bad = tool === 'bulldoze' ? !existing : !!canPlace(x, y, tool);
  const col = bad ? 'rgba(214,64,52,' : 'rgba(46,186,116,';
  for (const [cx, cy] of cells) {
    if (!inBounds(cx, cy)) continue;
    const p = tileWorld(cx + 0.5, cy + 0.5);
    ctx.save();
    ctx.translate(p.x, p.y);
    poly(ctx, [L(-.5, -.5), L(.5, -.5), L(.5, .5), L(-.5, .5)], col + '.30)', col + '.9)', 1.8);
    ctx.restore();
  }
  if (!bad && tool !== 'bulldoze') {
    const p = tileWorld(x + 0.5, y + 0.5);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalAlpha = 0.72;
    drawTileArt(ctx, { t: tool, lv: 0, v: 0, s: sz, dir: sz > 1 ? doorSideFor(x, y, sz) : -1 }, { conn: 15, door: 0 });
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}

/* =====================================================================
   UI STATE
   ===================================================================== */
let tool = null, hoverTile = null, inspectTile = null, cat = 'res';
let muted = false;
try { muted = localStorage.getItem('citybuilder.muted') === '1'; } catch (e) {}

function beep(freq, dur, type, vol) {
  if (muted) return;
  try {
    if (!beep.ac) beep.ac = new (window.AudioContext || window.webkitAudioContext)();
    const ac = beep.ac;
    if (ac.state === 'suspended') ac.resume();
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    const t = ac.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol || 0.045, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 0.12));
    o.connect(g); g.connect(ac.destination);
    o.start(t); o.stop(t + (dur || 0.12) + 0.03);
  } catch (e) {}
}

function setTool(t) {
  tool = t; needsDraw = true;
  closeSheet(); closeInfo();
  if (t) {
    const d = DEFS[t];
    const isBull = t === 'bulldoze';
    $('selName').textContent = isBull ? 'هدم' : (d.levels ? d.levels[0].name : d.name);
    $('selCost').textContent = isBull ? 'دوس على أي حاجة عشان تشيلها' : ('التكلفة ' + fmt(buildCost(t)) + ' عملة');
    $('selBar').classList.remove('hidden');
    $('dock').classList.add('up');
    if (!isBull) paintIcon($('selIcon'), t, 0);
    else {
      const g = $('selIcon').getContext('2d');
      g.clearRect(0, 0, 96, 96);
      g.strokeStyle = '#d1443a'; g.lineWidth = 6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(30, 30); g.lineTo(66, 66); g.moveTo(66, 30); g.lineTo(30, 66); g.stroke();
    }
    $('bulldozeBtn').classList.toggle('on', isBull);
  } else {
    $('selBar').classList.add('hidden');
    $('dock').classList.remove('up');
    $('bulldozeBtn').classList.remove('on');
  }
}

/* ---------- build sheet ---------- */
function itemsFor(c) {
  if (c === 'svc') return ['power', 'water', 'park', 'police', 'fire', 'hospital', 'gov'];
  if (c === 'road') return ['road'];
  return [c];
}
const COIN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.6 10.2h3.1a2 2 0 0 1 0 4H9.6"/></svg>';
const LOCK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7"/></svg>';

function subLine(type, d) {
  const lv = d.levels ? d.levels[0] : d;
  if (d.levels) {
    if (type === 'res') return fmt(lv.pop) + ' ساكن · +' + lv.income + '/د';
    return fmt(lv.jobs) + ' وظيفة · +' + lv.income + '/د';
  }
  if (d.supplyPower) return 'توفّر ' + d.supplyPower + ' كهرباء';
  if (d.supplyWater) return 'توفّر ' + d.supplyWater + ' مياه';
  if (type === 'park') return 'بترفع السعادة';
  if (d.crew) return 'جراج + عربية بتلف المدينة';
  if (d.safety) return 'أمان حواليها';
  if (type === 'road') return 'بيوصل كل حاجة';
  return '';
}

function renderItems() {
  const box = $('items');
  box.innerHTML = '';
  for (const type of itemsFor(cat)) {
    const d = DEFS[type];
    const btn = document.createElement('button');
    btn.className = 'item' + (tool === type ? ' sel' : '') + (itemsFor(cat).length === 1 ? ' solo' : '');
    const cv = document.createElement('canvas');
    cv.width = 160; cv.height = 160;
    paintIcon(cv, type, 0);
    btn.appendChild(cv);
    const nm = document.createElement('b');
    nm.textContent = d.levels ? d.levels[0].name : d.name;
    btn.appendChild(nm);
    const cost = document.createElement('span');
    cost.className = 'cost';
    cost.innerHTML = COIN_SVG + fmt(buildCost(type));
    btn.appendChild(cost);
    const sub = document.createElement('span');
    sub.className = 'sub';
    sub.textContent = subLine(type, d);
    btn.appendChild(sub);
    if (itemsFor(cat).length === 1) {
      const plus = document.createElement('span');
      plus.className = 'plus';
      plus.textContent = '+';
      btn.appendChild(plus);
    }
    if (isLocked(type)) {
      btn.classList.add('locked');
      const lb = document.createElement('span');
      lb.className = 'lockbadge';
      lb.innerHTML = LOCK_SVG;
      btn.appendChild(lb);
      cost.classList.add('req');
      cost.textContent = 'يحتاج ' + d.unlock + ' ساكن';
    }
    btn.addEventListener('click', () => {
      if (isLocked(type)) { toast('لازم سكان ' + d.unlock + ' الأول', 'bad'); return; }
      setTool(type);
    });
    box.appendChild(btn);
  }
}
function renderCats() {
  const box = $('cats');
  box.innerHTML = '';
  for (const c of CATS) {
    const b = document.createElement('button');
    b.className = 'cat' + (c.id === cat ? ' on' : '');
    b.textContent = c.name;
    b.addEventListener('click', () => { cat = c.id; renderCats(); renderItems(); });
    box.appendChild(b);
  }
}
function openSheet() {
  closeInfo(); renderCats(); renderItems();
  $('sheet').classList.add('open');
  $('scrim').classList.add('on');
  $('dock').classList.add('up');
  beep(520, 0.07, 'sine', 0.03);
}
function closeSheet() {
  $('sheet').classList.remove('open');
  $('scrim').classList.remove('on');
  if (!tool && !inspectTile) $('dock').classList.remove('up');
}

/* ---------- info panel ---------- */
function statRow(label, val, warn) {
  return '<div class="stat' + (warn ? ' warn' : '') + '"><span>' + label + '</span><b>' + val + '</b></div>';
}
function openInfo(x, y) {
  const t = tileAt(x, y);
  if (!t) return closeInfo();
  inspectTile = { x, y };
  const d = DEFS[t.t], lv = lvOf(t), lvl = (t.lv || 0);
  $('infoName').textContent = lv.name || d.name;
  $('infoSub').textContent = d.levels ? ('مستوى ' + (lvl + 1) + ' من 3') : ((d.size > 1 ? 'مبنى كبير · ' : '') + (d.desc || ''));
  paintIcon($('infoIcon'), t.t, lvl);
  let rows = '';
  if (d.levels) {
    const conn = roadAround(x, y, sizeOf(t));
    if (t.t === 'res') rows += statRow('السكان', fmt(lv.pop));
    else rows += statRow('الوظايف', fmt(lv.jobs));
    rows += statRow('الدخل', '+' + lv.income + ' / دقيقة');
    rows += statRow('كهرباء', lv.power, false);
    rows += statRow('مياه', lv.water, false);
    rows += statRow('الطريق', conn ? 'متوصل' : 'مش متوصل', !conn);
    if (t.t === 'res') {
      let hp = 56 + (parkCover(x, y) ? 22 : 0) + (safeCover(x, y) ? 12 : 0);
      rows += statRow('سعادة السكان', Math.round(hp * (0.62 + 0.38 * Math.min(
        stats.powerUse > 0 ? Math.min(1, stats.powerSupply / stats.powerUse) : 1,
        stats.waterUse > 0 ? Math.min(1, stats.waterSupply / stats.waterUse) : 1))) + '%');
    }
  } else if (d.kind === 'road') {
    rows += statRow('النوع', 'طريق');
    rows += statRow('التكلفة', fmt(d.cost) + ' عملة');
  } else if (d.supplyPower) {
    rows += statRow('بتوفّر', d.supplyPower + ' كهرباء');
    rows += statRow('صيانة', d.upkeep + ' / دقيقة');
  } else if (d.supplyWater) {
    rows += statRow('بيوفّر', d.supplyWater + ' مياه');
    rows += statRow('صيانة', d.upkeep + ' / دقيقة');
  } else {
    rows += statRow('التأثير', d.happy ? 'سعادة +22' : 'أمان +12');
    rows += statRow('المدى', d.radius + ' مربعات');
    rows += statRow('صيانة', d.upkeep + ' / دقيقة');
    if (d.crew) {
      const ok = doorRoad(t.ax, t.ay, sizeOf(t), t.dir);
      rows += statRow('الجراج', ok ? 'شغال' : 'محتاج طريق قدامه', !ok);
    }
  }
  $('infoStats').innerHTML = rows;
  const upBtn = $('upgradeBtn');
  if (d.levels && lvl < 2) {
    const nx = d.levels[lvl + 1];
    upBtn.classList.remove('hidden');
    upBtn.disabled = state.coins < nx.cost;
    upBtn.textContent = 'ترقية · ' + fmt(nx.cost);
  } else if (d.levels) {
    upBtn.classList.add('hidden');
  } else {
    upBtn.classList.add('hidden');
  }
  $('demolishBtn').textContent = 'هدم (+' + Math.round(buildCost(t.t) * 0.35) + ')';
  $('info').classList.remove('hidden');
  needsDraw = true;
  requestAnimationFrame(() => $('info').classList.add('show'));
  $('dock').classList.add('up');
  beep(660, 0.06, 'sine', 0.03);
}
function closeInfo() {
  inspectTile = null; needsDraw = true;
  $('info').classList.remove('show');
  if (!tool) $('dock').classList.remove('up');
}
function parkCover(x, y) {
  for (let j = Math.max(0, y - 4); j <= Math.min(GRID - 1, y + 4); j++)
    for (let i = Math.max(0, x - 4); i <= Math.min(GRID - 1, x + 4); i++) {
      const t = tileAt(i, j);
      if (t && t.t === 'park' && (i - x) * (i - x) + (j - y) * (j - y) <= 17) return true;
    }
  return false;
}
function safeCover(x, y) {
  for (let j = Math.max(0, y - 4); j <= Math.min(GRID - 1, y + 4); j++)
    for (let i = Math.max(0, x - 4); i <= Math.min(GRID - 1, x + 4); i++) {
      const t = tileAt(i, j);
      if (t && (t.t === 'police' || t.t === 'fire') && (i - x) * (i - x) + (j - y) * (j - y) <= 17) return true;
    }
  return false;
}

/* ---------- tap ---------- */
function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }
function onTap(x, y) {
  if (tool === 'bulldoze') { demolish(x, y); beep(180, 0.14, 'square', 0.05); return; }
  if (tool) {
    const before = state.coins;
    if (place(x, y, tool)) { beep(tool === 'road' ? 300 : 420, 0.09, 'triangle', 0.05); buzz(8); }
    else { beep(150, 0.12, 'square', 0.05); buzz(22); }
    if (before !== state.coins) renderItemsIfOpen();
    return;
  }
  if (tileAt(x, y)) openInfo(x, y);
  else closeInfo();
}
function renderItemsIfOpen() {
  if ($('sheet').classList.contains('open')) renderItems();
}

/* =====================================================================
   INPUT
   ===================================================================== */
const pointers = new Map();
let drag = null, pinch = null;
function localXY(e) { return { x: e.clientX, y: e.clientY }; }

canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) {
    drag = { x: e.clientX, y: e.clientY, moved: 0 };
    hoverTile = pick(e.clientX, e.clientY);
    needsDraw = true;
    pinch = null;
  } else if (pointers.size === 2) {
    drag = null; hoverTile = null;
    const a = [...pointers.values()];
    pinch = { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) };
  }
});
canvas.addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId);
  if (!p) {
    if (e.pointerType === 'mouse') { hoverTile = pick(e.clientX, e.clientY); needsDraw = true; }
    return;
  }
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (pointers.size === 1 && drag) {
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved > 8) {
      hoverTile = null;
      cam.x -= dx / cam.z; cam.y -= dy / cam.z; clampCam();
      needsDraw = true;
    }
  } else if (pointers.size === 2) {
    const a = [...pointers.values()];
    const d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
    const mx = (a[0].x + a[1].x) / 2, my = (a[0].y + a[1].y) / 2;
    if (pinch && pinch.d > 0) {
      const before = screenToWorld(mx, my);
      cam.z = clamp(cam.z * (d / pinch.d), MIN_Z, MAX_Z);
      cam.x = before.x - (mx - W / 2) / cam.z;
      cam.y = before.y - (my - H / 2) / cam.z;
      clampCam();
      needsDraw = true;
    }
    pinch = { d: d };
  }
});
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (drag && pointers.size === 0 && drag.moved < 14) {
    const t = pick(e.clientX, e.clientY);
    if (t) onTap(t.x, t.y);
  }
  if (pointers.size < 2) pinch = null;
  if (pointers.size === 0) { drag = null; hoverTile = null; }
  needsDraw = true;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', e => {
  pointers.delete(e.pointerId);
  if (pointers.size === 0) { drag = null; hoverTile = null; }
  pinch = null;
});
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const before = screenToWorld(e.clientX, e.clientY);
  cam.z = clamp(cam.z * (e.deltaY > 0 ? 0.92 : 1.08), MIN_Z, MAX_Z);
  cam.x = before.x - (e.clientX - W / 2) / cam.z;
  cam.y = before.y - (e.clientY - H / 2) / cam.z;
  clampCam();
  needsDraw = true;
}, { passive: false });

/* =====================================================================
   WIRING
   ===================================================================== */
function bindUI() {
  $('buildBtn').addEventListener('click', openSheet);
  $('bulldozeBtn').addEventListener('click', () => setTool(tool === 'bulldoze' ? null : 'bulldoze'));
  $('selCancel').addEventListener('click', () => setTool(null));
  document.querySelector('.selinfo').addEventListener('click', openSheet);
  $('sheetClose').addEventListener('click', closeSheet);
  $('scrim').addEventListener('click', closeSheet);
  $('infoClose').addEventListener('click', closeInfo);
  $('upgradeBtn').addEventListener('click', () => { if (inspectTile) upgrade(inspectTile.x, inspectTile.y); });
  $('demolishBtn').addEventListener('click', () => {
    if (inspectTile) { const t = inspectTile; closeInfo(); demolish(t.x, t.y); }
  });
  $('gearBtn').addEventListener('click', () => {
    $('modal').classList.remove('hidden');
    $('modalBody').classList.remove('hidden');
    $('modalConfirm').classList.add('hidden');
    $('soundState').textContent = muted ? 'مقفولة' : 'مفتوحة';
  });
  $('btnResume').addEventListener('click', () => $('modal').classList.add('hidden'));
  $('btnSound').addEventListener('click', () => {
    muted = !muted;
    try { localStorage.setItem('citybuilder.muted', muted ? '1' : '0'); } catch (e) {}
    $('soundState').textContent = muted ? 'مقفولة' : 'مفتوحة';
    if (!muted) beep(600, 0.08, 'sine', 0.04);
  });
  $('btnReset').addEventListener('click', () => {
    $('modalBody').classList.add('hidden');
    $('modalConfirm').classList.remove('hidden');
  });
  $('cfNo').addEventListener('click', () => {
    $('modalConfirm').classList.add('hidden');
    $('modalBody').classList.remove('hidden');
  });
  $('cfYes').addEventListener('click', () => {
    resetCity();
    $('modal').classList.add('hidden');
    toast('مدينة جديدة — يلا نبني', 'good');
    beep(520, 0.1, 'triangle', 0.05);
  });
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closeSheet(); closeInfo(); setTool(null); $('modal').classList.add('hidden'); }
  });
}

/* =====================================================================
   LOOP
   ===================================================================== */
let hudT = 0;
function tick(dt) {
  if (stats.net !== 0) {
    state.coins += stats.net / 60 * dt;
    if (state.coins < 0) state.coins = 0;
  }
  hudT += dt;
  if (hudT > 0.35) { hudT = 0; refreshHud(); }
}
let frameGap = 34;
function loop(ts) {
  const dt = lastT ? Math.min(0.06, (ts - lastT) / 1000) : 0.016;
  lastT = ts;
  time += dt;
  tick(dt);
  updateVehicles(dt);
  const gap = VEH.moving > 0 ? frameGap : 140;
  if (needsDraw || ts - lastDraw > gap || ts < animUntil) {
    const t0 = performance.now();
    draw();
    const dur = performance.now() - t0;
    frameGap = dur > 20 ? 60 : (dur > 12 ? 45 : 32);
    lastDraw = ts;
    needsDraw = false;
  }
  requestAnimationFrame(loop);
}


/* =====================================================================
   VEHICLES — traffic + emergency fleet
   ===================================================================== */
const VEH = { cars: [], fleet: [], moving: 0 };
const CAR_COLORS = ['#eef1f4', '#dde2e7', '#c9584c', '#4f7fb8', '#8794a1', '#e3bd63', '#5b8f6e', '#b8c0c7'];
const KIND = {
  car:       { len: 11.5, wid: 5.0, speed: 1.45 },
  taxi:      { len: 11.5, wid: 5.0, speed: 1.6, color: '#f0c24a' },
  fire:      { len: 14.0, wid: 6.0, speed: 2.7, color: '#d24a37', stripe: '#f6efe6', siren: '#ff4a3d' },
  police:    { len: 13.0, wid: 5.6, speed: 2.7, color: '#f2f6fa', stripe: '#2f5f9e', siren: '#3d8bff' },
  ambulance: { len: 14.0, wid: 6.0, speed: 2.7, color: '#f7fafc', stripe: '#d63c3c', siren: '#ff4a3d' }
};
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function isRoad(x, y) { const t = tileAt(x, y); return !!t && t.t === 'road'; }
function roadCount() {
  let n = 0;
  for (let i = 0; i < state.tiles.length; i++) if (state.tiles[i] && state.tiles[i].t === 'road') n++;
  return n;
}
function newVeh(kind, x, y) {
  return {
    kind, fx: x, fy: y, tx: x, ty: y, p: 1, px: x, py: y,
    speed: KIND[kind].speed, state: 'drive', steps: 0, wait: 0, home: null,
    color: CAR_COLORS[(Math.random() * CAR_COLORS.length) | 0],
    gx: x, gy: y, hidden: true, phase: Math.random() * 9, path: null
  };
}
function doorPos(b) {
  const ax = b.ax, ay = b.ay;
  return b.dir === 1 ? { x: ax + 0.63, y: ay + 1.92 } : { x: ax + 1.92, y: ay + 0.63 };
}
function bfsPath(sx, sy, gx, gy) {
  if (!isRoad(gx, gy)) return null;
  const key = (x, y) => y * GRID + x;
  const prev = new Int16Array(GRID * GRID).fill(-1);
  const seen = new Uint8Array(GRID * GRID);
  const q = [key(sx, sy)];
  seen[key(sx, sy)] = 1;
  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    if (cur === key(gx, gy)) break;
    const cx = cur % GRID, cy = (cur / GRID) | 0;
    for (const d of DIRS) {
      const nx = cx + d[0], ny = cy + d[1];
      if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) continue;
      const k = key(nx, ny);
      if (seen[k] || !isRoad(nx, ny)) continue;
      seen[k] = 1; prev[k] = cur; q.push(k);
    }
  }
  if (!seen[key(gx, gy)]) return null;
  const out = [];
  let cur = key(gx, gy);
  while (cur !== key(sx, sy)) {
    out.push({ x: cur % GRID, y: (cur / GRID) | 0 });
    cur = prev[cur];
    if (cur < 0) return null;
  }
  out.reverse();
  return out;
}
function spawnCar() {
  const roads = [];
  for (let i = 0; i < state.tiles.length; i++) {
    const t = state.tiles[i];
    if (!t || t.t !== 'road') continue;
    const x = i % GRID, y = (i / GRID) | 0;
    let open = 0;
    for (const d of DIRS) if (isRoad(x + d[0], y + d[1])) open++;
    if (open >= 2) roads.push([x, y]);
  }
  if (!roads.length) return false;
  const [x, y] = roads[(Math.random() * roads.length) | 0];
  const v = newVeh(Math.random() < 0.12 ? 'taxi' : 'car', x, y);
  v.state = 'drive';
  v.hidden = false;
  v.steps = 999;
  pickNext(v, true);
  VEH.cars.push(v);
  return true;
}
function syncTraffic() {
  const want = Math.min(7, Math.floor(roadCount() / 8));
  let guard = 0;
  while (VEH.cars.length < want && guard++ < 12) { if (!spawnCar()) break; }
  while (VEH.cars.length > want) VEH.cars.pop();
}
function syncFleet() {
  VEH.fleet = VEH.fleet.filter(v => v.home && state.tiles[idx(v.home.ax, v.home.ay)] === v.home);
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const b = state.tiles[idx(x, y)];
    if (!b || !isAnchor(b, x, y)) continue;
    const d = DEFS[b.t];
    if (!d.crew) continue;
    if (VEH.fleet.some(v => v.home === b)) continue;
    const road = doorRoad(b.ax, b.ay, sizeOf(b), b.dir);
    if (!road) continue;
    const v = newVeh(d.crew, b.ax + 0.5, b.ay + 0.5);
    v.home = b; v.state = 'parked'; v.wait = 3 + Math.random() * 7;
    VEH.fleet.push(v);
  }
}
function pickNext(v, first) {
  const cx = Math.round(v.fx), cy = Math.round(v.fy);
  const opts = [];
  for (const d of DIRS) {
    const nx = cx + d[0], ny = cy + d[1];
    if (!isRoad(nx, ny)) continue;
    if (!first && nx === v.px && ny === v.py) continue;
    opts.push(d);
  }
  if (!opts.length) {
    for (const d of DIRS) if (isRoad(cx + d[0], cy + d[1])) opts.push(d);
  }
  if (!opts.length) { v.tx = cx; v.ty = cy; v.p = 1; return; }
  let pick = opts[(Math.random() * opts.length) | 0];
  const sx = cx - v.px, sy = cy - v.py;
  const straight = opts.find(d => d[0] === sx && d[1] === sy);
  if (straight && Math.random() < 0.6) pick = straight;
  v.px = cx; v.py = cy;
  v.tx = cx + pick[0]; v.ty = cy + pick[1];
  v.p = 0;
}
function arrive(v) {
  v.px = v.fx; v.py = v.fy;
  v.fx = v.tx; v.fy = v.ty; v.p = 0;
  if (v.state === 'leave') {
    v.state = 'drive';
    v.steps = 9 + ((Math.random() * 8) | 0);
    if (v.home) v.home.doorT = 0;
    pickNext(v, false);
  } else if (v.state === 'enter') {
    v.state = 'parked';
    v.wait = 9 + Math.random() * 12;
    v.hidden = true;
    if (v.home) v.home.doorT = 0;
  } else if (v.state === 'return') {
    if (!v.path || !v.path.length) {
      v.state = 'enter';
      if (v.home) { v.home.doorT = 1; const dp = doorPos(v.home); v.tx = dp.x; v.ty = dp.y; v.p = 0; }
      return;
    }
    const n = v.path.shift();
    v.tx = n.x; v.ty = n.y;
  } else {
    if (v.home) {
      if (v.steps-- <= 0) {
        const road = doorRoad(v.home.ax, v.home.ay, sizeOf(v.home), v.home.dir);
        if (road) {
          v.path = bfsPath(Math.round(v.fx), Math.round(v.fy), road.x, road.y);
          v.state = 'return';
          if (v.path && v.path.length) { const n = v.path.shift(); v.tx = n.x; v.ty = n.y; }
          else arrive(v);
          return;
        }
      }
    }
    pickNext(v, false);
  }
}
function launch(v) {
  if (!v.home) return;
  const road = doorRoad(v.home.ax, v.home.ay, sizeOf(v.home), v.home.dir);
  if (!road) { v.wait = 6; return; }
  v.home.doorT = 1;
  v.state = 'leave';
  v.hidden = false;
  const dp = doorPos(v.home);
  v.fx = dp.x; v.fy = dp.y; v.px = Math.round(dp.x); v.py = Math.round(dp.y);
  v.tx = road.x + 0.5; v.ty = road.y + 0.5;
  v.p = 0;
  v.gx = dp.x; v.gy = dp.y;
}
function updateVehicles(dt) {
  let moving = 0;
  const all = VEH.cars.concat(VEH.fleet);
  for (const v of all) {
    if (v.state === 'parked') {
      v.wait -= dt;
      if (v.wait <= 0) launch(v);
      v.hidden = true;
      continue;
    }
    const dx = v.tx - v.fx, dy = v.ty - v.fy;
    const dist = Math.hypot(dx, dy) || 1;
    v.p += dt * v.speed / dist;
    if (v.p >= 1) { v.p = 1; arrive(v); }
    v.gx = v.fx + (v.tx - v.fx) * v.p;
    v.gy = v.fy + (v.ty - v.fy) * v.p;
    v.hidden = false;
    moving++;
  }
  VEH.moving = moving;
  // garage doors
  let doorAnim = false;
  for (let i = 0; i < state.tiles.length; i++) {
    const b = state.tiles[i];
    if (!b || !DEFS[b.t].crew) continue;
    const target = b.doorT || 0;
    const cur = b.door || 0;
    if (Math.abs(target - cur) > 0.01) { b.door = cur + (target - cur) * Math.min(1, dt * 7); doorAnim = true; }
    else b.door = target;
  }
  if (doorAnim) needsDraw = true;
}
function drawVehicle(ctx, v) {
  const wx = (v.gx - v.gy) * TW / 2, wy = (v.gx + v.gy) * TH / 2;
  const dx = v.tx - v.fx, dy = v.ty - v.fy;
  const ang = Math.atan2((dx + dy) * TH / 2, (dx - dy) * TW / 2);
  const K = KIND[v.kind] || KIND.car;
  const L = K.len, W = K.wid;
  ctx.save();
  ctx.translate(wx, wy);
  ctx.fillStyle = 'rgba(24,44,30,.18)';
  ctx.beginPath(); ctx.ellipse(1.5, 2.5, L * 1.05, W * 1.15, 0, 0, Math.PI * 2); ctx.fill();
  if (K.siren) {
    const on = blink(time, v.phase);
    ctx.globalAlpha = 0.10 + on * 0.16;
    const gr = ctx.createRadialGradient(0, 0, 1, 0, 0, 17);
    gr.addColorStop(0, K.siren); gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.arc(0, 0, 17, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.rotate(ang);
  // outline + body
  ctx.fillStyle = 'rgba(38,52,66,.55)';
  rr(ctx, -L - 0.9, -W - 0.9, L * 2 + 1.8, W * 2 + 1.8, 2.8); ctx.fill();
  ctx.fillStyle = K.color || v.color || '#dfe4e9';
  rr(ctx, -L, -W, L * 2, W * 2, 2.4); ctx.fill();
  // side shading
  ctx.save();
  rr(ctx, -L, -W, L * 2, W * 2, 2.4); ctx.clip();
  ctx.fillStyle = 'rgba(20,35,50,.16)';
  ctx.fillRect(-L, W * 0.15, L * 2, W);
  ctx.restore();
  // roof / cabin
  ctx.fillStyle = 'rgba(48,66,84,.42)';
  rr(ctx, -L * 0.52, -W * 0.76, L * 0.86, W * 1.52, 1.6); ctx.fill();
  // windshield
  ctx.fillStyle = 'rgba(196,228,246,.92)';
  rr(ctx, L * 0.36, -W * 0.68, L * 0.24, W * 1.36, 0.9); ctx.fill();
  // stripe along the length
  if (K.stripe) {
    ctx.fillStyle = K.stripe;
    rr(ctx, -L * 0.94, -W * 0.20, L * 1.88, W * 0.40, 0.7); ctx.fill();
  }
  // headlights
  ctx.fillStyle = 'rgba(255,238,180,.95)';
  ctx.fillRect(L * 0.92, -W * 0.78, 1.3, 2.1);
  ctx.fillRect(L * 0.92, W * 0.78 - 2.1, 1.3, 2.1);
  // tail
  ctx.fillStyle = 'rgba(226,86,74,.9)';
  ctx.fillRect(-L - 0.6, -W * 0.78, 1.2, 2.1);
  ctx.fillRect(-L - 0.6, W * 0.78 - 2.1, 1.2, 2.1);
  // light bar
  if (K.siren) {
    const on = blink(time, v.phase);
    ctx.fillStyle = on > 0.55 ? '#ff5b4a' : '#3d8bff';
    rr(ctx, -2.2, -W * 0.72, 4.4, W * 1.44, 1);
    ctx.fill();
  }
  ctx.restore();
}
function drawVehicleLayer(ctx, list) {
  for (const v of list) if (!v.hidden) drawVehicle(ctx, v);
}

/* =====================================================================
   BOOT
   ===================================================================== */
function boot() {
  resize();
  buildGround();
  const had = load();
  recompute();
  refreshHud();
  rebuildList();
  camToCentre();
  renderCats();
  renderItems();
  bindUI();
  syncTraffic();
  syncFleet();
  setTimeout(updateHint, 700);
  requestAnimationFrame(loop);
  setInterval(save, 6000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  window.addEventListener('beforeunload', save);
  window.addEventListener('resize', () => { resize(); });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  if (!had) setTimeout(() => toast('أهلاً! ابدأ ببناء طريق عشان المدينة تشتغل', 'good'), 900);
}
window.__city = { state, get stats() { return stats; }, DEFS, setTool, place, recompute, draw, cam, paintIcon, buildGround, refreshHud, openInfo, openSheet, save, load, GRID };

/* =====================================================================
   APP ICON (drawn with the same art, used to build icon-192/512.png)
   ===================================================================== */
function makeIcon(size) {
  const cv = document.createElement('canvas');
  cv.width = size; cv.height = size;
  const g = cv.getContext('2d');
  const r = size * 0.235;
  g.save();
  g.beginPath();
  g.moveTo(r, 0); g.lineTo(size - r, 0); g.quadraticCurveTo(size, 0, size, r);
  g.lineTo(size, size - r); g.quadraticCurveTo(size, size, size - r, size);
  g.lineTo(r, size); g.quadraticCurveTo(0, size, 0, size - r);
  g.lineTo(0, r); g.quadraticCurveTo(0, 0, r, 0);
  g.closePath();
  g.clip();
  const bg = g.createLinearGradient(0, 0, size * 0.35, size);
  bg.addColorStop(0, '#63c6ef');
  bg.addColorStop(0.42, '#41b3d6');
  bg.addColorStop(1, '#2f9e6b');
  g.fillStyle = bg; g.fillRect(0, 0, size, size);
  const glow = g.createRadialGradient(size * 0.22, size * 0.14, 0, size * 0.22, size * 0.14, size * 0.75);
  glow.addColorStop(0, 'rgba(255,255,255,.30)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow; g.fillRect(0, 0, size, size);
  g.save();
  g.translate(size * 0.53, size * 0.66);
  const k = size / 252;
  g.scale(k, k);
  // slab
  const A = L(-1, -1), B = L(1, -1), C = L(1, 1), D = L(-1, 1);
  const cl = 26;
  poly(g, [D, C, { x: C.x, y: C.y + cl }, { x: D.x, y: D.y + cl }], '#6f5540');
  poly(g, [B, C, { x: C.x, y: C.y + cl }, { x: B.x, y: B.y + cl }], '#54402f');
  poly(g, [A, B, C, D], '#9ecb76');
  poly(g, [L(-.92, -.92), L(.92, -.92), L(.92, .92), L(-.92, .92)], '#a6d47e');
  const cells = [
    [-0.5, -0.5, { t: 'res', lv: 2, v: 0 }],
    [0.5, -0.5, { t: 'com', lv: 1, v: 0 }],
    [-0.5, 0.5, { t: 'park', lv: 0, v: 0 }],
    [0.5, 0.5, { t: 'res', lv: 0, v: 0 }]
  ];
  for (const c of cells) {
    const p = L(c[0], c[1]);
    g.save(); g.translate(p.x, p.y);
    drawTileArt(g, c[2], { conn: 0 });
    g.restore();
  }
  g.restore();
  g.restore();
  // rim
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = size * 0.012;
  g.beginPath();
  g.moveTo(r, 0); g.lineTo(size - r, 0); g.quadraticCurveTo(size, 0, size, r);
  g.lineTo(size, size - r); g.quadraticCurveTo(size, size, size - r, size);
  g.lineTo(r, size); g.quadraticCurveTo(0, size, 0, size - r);
  g.lineTo(0, r); g.quadraticCurveTo(0, 0, r, 0);
  g.closePath(); g.stroke();
  return cv.toDataURL('image/png');
}
window.__icon = makeIcon;
window.__city.setHover = (x, y) => { hoverTile = x === null ? null : { x, y }; };
window.__city.setTool = setTool;
window.__city.veh = VEH;
window.__city.syncTraffic = syncTraffic;
window.__city.syncFleet = syncFleet;
window.__city.updateVehicles = updateVehicles;
window.__city.tileAt = tileAt;
window.__city.tileToScreen = (x, y) => worldToScreen((x - y) * TW / 2, (x + y) * TH / 2);
window.__city.getTool = () => tool;
window.__city.pick = pick;
window.__city.idx = idx;
window.__city.openInfo = openInfo;
window.__city.closeAll = () => { closeSheet(); closeInfo(); setTool(null); };
boot();
