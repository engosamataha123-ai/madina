'use strict';
/* =====================================================================
   باني المدينة — isometric city builder
   Canvas 2D only. No external assets, no network.
   ===================================================================== */

const GRID = 20;
const TW = 64, TH = 32;          // iso tile size (px at zoom 1)
const SAVE_KEY = 'citybuilder.save.v1';
let slot = 1;
function keyFor(sl) { return sl === 1 ? SAVE_KEY : SAVE_KEY + '.s' + sl; }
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
      { name: 'برج سكني', cost: 860, pop: 90, power: 14, water: 14, income: 60,
        mat: { steel: 4, wood: 3 } } ] },
  com: { name: 'تجاري', cat: 'com', levels: [
      { name: 'متجر',      cost: 280,  jobs: 6,  power: 4,  water: 2,  income: 16 },
      { name: 'مول',       cost: 720,  jobs: 18, power: 10, water: 5,  income: 44 },
      { name: 'برج تجاري', cost: 1600, jobs: 40, power: 22, water: 10, income: 100,
        mat: { steel: 3, plastic: 3 } } ] },
  ind: { name: 'صناعة', cat: 'ind', levels: [
      { name: 'ورشة',        cost: 420,  jobs: 12, power: 8,  water: 5,  income: 26 },
      { name: 'مصنع',        cost: 980,  jobs: 30, power: 18, water: 10, income: 66 },
      { name: 'مجمع صناعي',  cost: 2100, jobs: 60, power: 34, water: 18, income: 140,
        mat: { steel: 4, wood: 2 } } ] },
  plaza:  { name: 'ساحة', cat: 'fun', cost: 180, upkeep: 2, radius: 3, happy: true,
            desc: 'ساحة مرصوفة بترفع السعادة' },
  grandpark: { name: 'حديقة كبيرة', cat: 'fun', cost: 900, upkeep: 8, radius: 6, happy: true, size: 2,
            unlock: 70, desc: 'حديقة ببحيرة ونافورة' },
  museum: { name: 'متحف', cat: 'fun', cost: 7000, upkeep: 45, radius: 7, happy: true, size: 2,
            unlock: 200, landmark: 1, income: 180, desc: 'متحف المدينة — ثقافة وسعادة' },
  stadium: { name: 'ملعب', cat: 'fun', cost: 9000, upkeep: 55, radius: 9, happy: true, size: 2,
            unlock: 250, landmark: 1, income: 220, desc: 'ملعب كبير — سعادة واسعة ودخل' },
  tower:  { name: 'برج المدينة', cat: 'svc', cost: 6000, upkeep: 40, power: 22, water: 10,
            income: 150, radius: 6, happy: true, unlock: 150, size: 2, landmark: 1,
            desc: 'علامة المدينة — سعادة ودخل للسكان' },
  factory: { name: 'مصنع كبير', cat: 'ind', cost: 2600, upkeep: 30, jobs: 90, power: 34,
            water: 16, income: 210, unlock: 90, size: 2, pollute: 4, raw: 'steel',
            desc: 'صناعة كبيرة — وظايف ودخل عالي' },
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
  school: { name: 'مدرسة', cat: 'svc', cost: 900, upkeep: 12, power: 6, water: 4,
            radius: 4, happy: true, unlock: 45,
            desc: 'تعليم — بترفع سعادة السكان حواليها' },
  clinic: { name: 'عيادة', cat: 'svc', cost: 700, upkeep: 9, power: 5, water: 3,
            radius: 3, safety: true, unlock: 35,
            desc: 'علاج سريع للحالات البسيطة' },
  mosque: { name: 'جامع', cat: 'fun', cost: 1100, upkeep: 8, radius: 6, happy: true, unlock: 55,
            desc: 'قبة ومنارة — سعادة واسعة حواليها' },
  cafe:   { name: 'كافيه', cat: 'com', cost: 320, upkeep: 2, power: 3, water: 3, income: 22,
            radius: 2, happy: true, unlock: 30, shop: 1,
            desc: 'قهوة على الرصيف — دخل وسعادة' },
  gas:    { name: 'محطة بنزين', cat: 'com', cost: 850, upkeep: 6, power: 4, water: 1, income: 46,
            unlock: 70, desc: 'بتخدم عربيات المدينة — دخل ثابت' },
  playground: { name: 'ملعب أطفال', cat: 'fun', cost: 260, upkeep: 3, radius: 3, happy: true,
            unlock: 25, desc: 'عروسة وسلالم — فرحة للسكان' },
  university: { name: 'جامعة', cat: 'svc', cost: 2200, upkeep: 26, power: 12, water: 8,
            radius: 6, happy: true, unlock: 140, desc: 'تعليم عالي — سعادة واسعة' },
  library: { name: 'مكتبة', cat: 'svc', cost: 800, upkeep: 8, power: 5, water: 2,
            radius: 3, happy: true, unlock: 50, desc: 'كتب وهدوء — سعادة حواليها' },
  bank: { name: 'بنك', cat: 'com', cost: 1800, upkeep: 14, power: 8, water: 3, income: 110,
            jobs: 14, unlock: 120, desc: 'دخل ثابت للمدينة' },
  cinema: { name: 'سينما', cat: 'fun', cost: 1600, upkeep: 12, power: 9, water: 4, income: 90,
            radius: 3, happy: true, unlock: 100, desc: 'ترفيه ودخل' },
  hotel: { name: 'فندق', cat: 'com', cost: 2400, upkeep: 18, power: 14, water: 9, income: 140,
            jobs: 20, unlock: 150, desc: 'دخل عالي من الزوار' },
  market: { name: 'سوق', cat: 'com', cost: 600, upkeep: 5, power: 4, water: 3, income: 40,
            radius: 2, happy: true, unlock: 40, shop: 1, desc: 'دخل وسعادة حواليها' },
  bakery: { name: 'فرن', cat: 'com', cost: 380, upkeep: 3, power: 3, water: 2, income: 26,
            unlock: 20, shop: 1, desc: 'دخل صغير ومضمون' },
  parking: { name: 'موقف عربيات', cat: 'com', cost: 300, upkeep: 2, income: 12, unlock: 30,
            desc: 'دخل بسيط بدون خدمات' },
  warehouse: { name: 'مخزن', cat: 'ind', cost: 700, upkeep: 6, power: 6, water: 2, income: 30,
            jobs: 18, pollute: 1, unlock: 60, raw: 'plastic', desc: 'بيطلّع بلاستيك كل دورة' },
  sawmill: { name: 'منشرة خشب', cat: 'ind', cost: 900, upkeep: 8, power: 10, water: 4, income: 34,
            jobs: 20, pollute: 2, unlock: 30, raw: 'wood', desc: 'بتطلّع خشب من الشجر' },
  steelmill: { name: 'مصنع حديد', cat: 'ind', cost: 1600, upkeep: 14, power: 18, water: 9, income: 62,
            jobs: 30, pollute: 4, unlock: 80, raw: 'steel', desc: 'بيطلّع حديد للترقيات والشحنات' },
  plasticplant: { name: 'مصنع بلاستيك', cat: 'ind', cost: 1200, upkeep: 10, power: 14, water: 10, income: 48,
            jobs: 24, pollute: 3, unlock: 55, raw: 'plastic', desc: 'بيطلّع بلاستيك' },
  farm: { name: 'مزرعة', cat: 'ind', cost: 650, upkeep: 5, power: 3, water: 12, income: 28,
            jobs: 14, unlock: 15, raw: 'crops', desc: 'بتطلّع محاصيل للأكل' },
  quarry: { name: 'محجر', cat: 'ind', cost: 1100, upkeep: 9, power: 8, water: 6, income: 40,
            jobs: 18, pollute: 3, unlock: 70, raw: 'stone', desc: 'بيطلّع حجر للبناء' },
  trainstation: { name: 'محطة قطار', cat: 'svc', cost: 4800, upkeep: 34, power: 16, water: 8,
            radius: 6, happy: true, income: 120, unlock: 170, size: 2, landmark: 1,
            desc: 'قطار بيدخل ويطلع من المحطة — سعادة ودخل' },
  pharmacy: { name: 'صيدلية', cat: 'com', cost: 420, upkeep: 3, power: 3, water: 2, income: 34,
            radius: 2, happy: true, unlock: 25, desc: 'دوا وسعادة للسكان' },
  postoffice: { name: 'مكتب بريد', cat: 'com', cost: 650, upkeep: 5, power: 4, water: 2, income: 44,
            jobs: 10, unlock: 45, desc: 'دخل ثابت ووظايف' },
  court: { name: 'محكمة', cat: 'svc', cost: 3200, upkeep: 30, power: 14, water: 7,
            radius: 6, happy: true, unlock: 190, size: 2, desc: 'عدل وأمان — سعادة واسعة' },
  tennis: { name: 'ملعب تنس', cat: 'fun', cost: 700, upkeep: 6, power: 4, water: 4,
            radius: 3, happy: true, unlock: 60, desc: 'رياضة وسعادة' },
  furnshow: { name: 'معرض أثاث', cat: 'com', cost: 900, upkeep: 6, power: 5, water: 2, income: 52,
            jobs: 10, unlock: 65, shop: 1, desc: 'بيحوّل الخشب لأثاث' },
  waterpark: { name: 'ألعاب مائية', cat: 'fun', cost: 3200, upkeep: 30, power: 16, water: 12,
            income: 70, radius: 6, happy: true, unlock: 220, desc: 'أكبر حاجة للترفيه' },
  lamp: { name: 'عمود نور', cat: 'decor', cost: 90, upkeep: 1, radius: 1, happy: true,
          desc: 'نور للرصيف' },
  bench: { name: 'مقعد', cat: 'decor', cost: 40, radius: 1, happy: true, desc: 'مقعد للراحة' },
  fountain: { name: 'نافورة', cat: 'decor', cost: 320, upkeep: 2, radius: 2, happy: true,
          desc: 'نافورة بتزوّد السعادة' },
  statue: { name: 'تمثال', cat: 'decor', cost: 500, upkeep: 2, radius: 2, happy: true,
          desc: 'تمثال في قلب المدينة' },
  flagpole: { name: 'علم', cat: 'decor', cost: 120, radius: 1, happy: true, desc: 'علم بلون مدينتك' },
  billboard: { name: 'لوحة إعلانات', cat: 'decor', cost: 260, upkeep: 1, income: 6,
          desc: 'دخل بسيط من الإعلانات' },
  shelter: { name: 'موقف أتوبيس', cat: 'decor', cost: 180, radius: 1, happy: true,
          desc: 'مظلة للركاب' },
  bin: { name: 'صندوق زبالة', cat: 'decor', cost: 30, radius: 1, happy: true, desc: 'نضافة' },
  flowerbed: { name: 'حوض ورد', cat: 'decor', cost: 60, radius: 1, happy: true, desc: 'ورد وألوان' },
  kiosk: { name: 'كشك', cat: 'decor', cost: 200, upkeep: 1, income: 8, shop: 1, desc: 'كشك صغير بيدخل فلوس' },
  tree_oak: { name: 'شجرة', cat: 'decor', cost: 50, radius: 1, happy: true, desc: 'شجرة ظل' },
  tree_palm: { name: 'نخلة', cat: 'decor', cost: 70, radius: 1, happy: true, desc: 'نخلة' },
  tree_pine: { name: 'صنوبر', cat: 'decor', cost: 70, radius: 1, happy: true, desc: 'شجرة صنوبر' },
  hedge: { name: 'سور شجر', cat: 'decor', cost: 45, radius: 1, happy: true, desc: 'سور من الشجر' },
  ferris: { name: 'عجلة فيريس', cat: 'fun', cost: 5200, upkeep: 34, power: 16, water: 6,
            income: 170, radius: 7, happy: true, unlock: 180, size: 2, landmark: 1,
            desc: 'أكبر معلم ترفيهي في المدينة' },
  clocktower: { name: 'برج الساعة', cat: 'svc', cost: 4200, upkeep: 26, power: 10, water: 4,
            income: 130, radius: 5, happy: true, unlock: 120, size: 2, landmark: 1,
            desc: 'برج ساعة في قلب المدينة' },
  arch: { name: 'قوس النصر', cat: 'fun', cost: 3600, upkeep: 18, radius: 4, happy: true,
            unlock: 90, size: 2, landmark: 1, desc: 'قوس كبير بمدخل المدينة' },
};

const CATS = [
  { id: 'res',  name: 'سكن' },
  { id: 'com',  name: 'تجاري' },
  { id: 'ind',  name: 'صناعة' },
  { id: 'svc',  name: 'خدمات' },
  { id: 'fun',  name: 'ترفيه' },
  { id: 'decor', name: 'ديكور' },
  { id: 'ground', name: 'أرض' },
  { id: 'road', name: 'طرق' },
];

/* ---------- state ---------- */
function newState() {
  return {
    coins: START_COINS, tiles: new Array(GRID * GRID).fill(null), born: Date.now(),
    earned: 0, roadsBuilt: 0, builtTotal: 0, missions: [],
    tax: 8, debt: 0, ach: [], firesOut: 0, incidents: 0, hist: [], day: 0,
    ground: {}, cityName: '', pal: 0, roadCol: 0, paveCol: 0, flagCol: 0, pol: {},
    inv: { steel: 0, wood: 0, plastic: 0, food: 0, clothes: 0, furniture: 0 },
    keys: 0, gems: 0, plat: 0, done: 0, orders: [], prodT: 20, land: 0, tolls: 0
  };
}
let state = newState();
let stats = {
  pop: 0, popCap: 0, happiness: 80, powerUse: 0, powerSupply: 0,
  waterUse: 0, waterSupply: 0, income: 0, upkeep: 0, net: 0,
  jobs: 0, resCount: 0, built: 0, unconnected: 0, resBroke: 0
};
let time = 0, lastT = 0;

/* ---------- day / night ---------- */
const DAY_LEN = 300;            // seconds for one full day
let dayT = 0.30;                // 0 sunrise, .25 noon, .5 sunset, .75 midnight
let NIGHT = 0, GOLD = 0, skyT = -1;
const DAY_NAMES = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
const SKY_KEYS = [
  { t: 0.00, top: '#5f6fa6', mid: '#f0b184', bot: '#ffd8ad', n: 0.52 },
  { t: 0.08, top: '#8ec6e6', mid: '#c6e4f1', bot: '#e7f3f9', n: 0.08 },
  { t: 0.25, top: '#7bbde2', mid: '#b7dcf0', bot: '#dff0f8', n: 0.00 },
  { t: 0.40, top: '#9a9ac6', mid: '#e8b487', bot: '#ffd0a2', n: 0.16 },
  { t: 0.48, top: '#3b4270', mid: '#8a5a76', bot: '#d08066', n: 0.52 },
  { t: 0.56, top: '#101a3c', mid: '#1a2650', bot: '#2a3560', n: 0.94 },
  { t: 0.90, top: '#0a1128', mid: '#111a38', bot: '#1a2546', n: 1.00 },
  { t: 0.97, top: '#2b2f5c', mid: '#6a4a72', bot: '#c98a72', n: 0.66 },
  { t: 1.00, top: '#5f6fa6', mid: '#f0b184', bot: '#ffd8ad', n: 0.52 }
];
function colToRgb(c) {
  if (c[0] === '#') {
    return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  }
  const m = c.match(/(\d+(?:\.\d+)?)/g) || [0, 0, 0];
  return [+m[0], +m[1], +m[2]];
}
function mixCol(a, b, u) {
  const A = colToRgb(a), B = colToRgb(b);
  return 'rgb(' + Math.round(A[0] + (B[0] - A[0]) * u) + ',' +
         Math.round(A[1] + (B[1] - A[1]) * u) + ',' +
         Math.round(A[2] + (B[2] - A[2]) * u) + ')';
}
function skyAt(t) {
  for (let i = 1; i < SKY_KEYS.length; i++) {
    const b = SKY_KEYS[i];
    if (t <= b.t) {
      const a = SKY_KEYS[i - 1];
      const u = (t - a.t) / (b.t - a.t);
      return {
        top: mixCol(a.top, b.top, u), mid: mixCol(a.mid, b.mid, u),
        bot: mixCol(a.bot, b.bot, u), n: a.n + (b.n - a.n) * u
      };
    }
  }
  return SKY_KEYS[0];
}
let skyEl = null, GLOW = null;
function makeGlow() {
  const S = 64, c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,238,198,.95)');
  gr.addColorStop(0.34, 'rgba(255,208,132,.5)');
  gr.addColorStop(1, 'rgba(255,190,90,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  return c;
}
let LIGHTS = [], LIT_ART = false, ART_ORIGIN = { x: 0, y: 0 }, VB = { l: -9e5, r: 9e5, t: -9e5, b: 9e5 };
const SH = { x: 6.4, y: 3.7 };
const WX = { rain: 0, target: 0, t: 55 };
let netView = 0;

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
  const isR = (a, b) => { const t = tileAt(a, b); return t && t.t === 'road'; };
  if (dir === 0) {
    for (let i = 0; i < sz; i++) if (isR(x + sz, y + i)) return { x: x + sz, y: y + i };
  } else if (dir === 1) {
    for (let i = 0; i < sz; i++) if (isR(x + i, y + sz)) return { x: x + i, y: y + sz };
  } else if (dir === 2) {
    for (let i = 0; i < sz; i++) if (isR(x - 1, y + i)) return { x: x - 1, y: y + i };
  } else if (dir === 3) {
    for (let i = 0; i < sz; i++) if (isR(x + i, y - 1)) return { x: x + i, y: y - 1 };
  }
  // any side (small buildings have no fixed door)
  for (let i = 0; i < sz; i++) {
    if (isR(x + sz, y + i)) return { x: x + sz, y: y + i };
    if (isR(x - 1, y + i)) return { x: x - 1, y: y + i };
    if (isR(x + i, y + sz)) return { x: x + i, y: y + sz };
    if (isR(x + i, y - 1)) return { x: x + i, y: y - 1 };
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
      cells.push([idx(x, y), t.t, t.lv || 0, t.v || 0, sizeOf(t), t.dir === undefined ? -1 : t.dir, t.dmg ? 1 : 0,
        t.bld ? Math.round(t.bld) : 0, t.bd || 0]);
    }
    localStorage.setItem(keyFor(slot), JSON.stringify({
      v: 3, coins: Math.round(state.coins * 100) / 100, cells, born: state.born,
      day: Math.round(dayT * 1000) / 1000, earn: Math.round(state.earned),
      roads: state.roadsBuilt, btot: state.builtTotal,
      mis: state.missions.map(m => [m.k, m.n, m.r, m.done ? 1 : 0]),
      day: state.day || 0,
      tax: state.tax, debt: Math.round(state.debt), ach: state.ach,
      fo: state.firesOut, ic: state.incidents,
      gnd: state.ground, cname: state.cityName || '', pal: state.pal | 0,
      rd: state.roadCol | 0, pv: state.paveCol | 0, fc: state.flagCol | 0, pol: state.pol || {},
      inv: state.inv, keys: state.keys | 0, gems: state.gems | 0,
      plat: state.plat | 0, done: state.done | 0, land: state.land | 0, tolls: state.tolls | 0,
      ord: (state.orders || []).map(o => [o.need, o.coins, o.keys, o.gems]),
      t: Date.now()
    }));
    localStorage.setItem(keyFor(slot) + '.meta', JSON.stringify({
      pop: Math.round(stats.pop), coins: Math.round(state.coins), t: Date.now(), day: state.day || 0
    }));
  } catch (e) { /* storage full / private mode */ }
}
function load(sl) {
  try {
    const raw = localStorage.getItem(keyFor(sl || slot));
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (!d || !Array.isArray(d.cells)) return false;
    state.tiles = new Array(GRID * GRID).fill(null);
    for (const c of d.cells) {
      const [i, t, lv, v, s2, dir, dmg, bld, bdn] = c;
      if (!(i >= 0 && i < state.tiles.length) || !DEFS[t]) continue;
      const sz = Math.max(1, Math.min(2, s2 || 1));
      const x = i % GRID, y = Math.floor(i / GRID);
      if (x + sz > GRID || y + sz > GRID) continue;
      const b = { t, lv: lv || 0, v: v || 0, s: sz, dir: dir === undefined ? -1 : dir, ax: x, ay: y, dmg: dmg || 0 };
      if (bld && bld > Date.now()) { b.bld = bld; b.bd = bdn || 0; }
      for (let j = 0; j < sz; j++) for (let k = 0; k < sz; k++) state.tiles[idx(x + k, y + j)] = b;
    }
    state.coins = typeof d.coins === 'number' ? d.coins : START_COINS;
    state.born = d.born || Date.now();
    state.earned = d.earn || 0;
    state.day = d.day || 0;
    if (typeof d.tax === 'number') state.tax = Math.max(0, Math.min(20, d.tax));
    state.debt = d.debt || 0;
    state.ach = Array.isArray(d.ach) ? d.ach : [];
    state.firesOut = d.fo || 0;
    state.incidents = d.ic || 0;
    state.roadsBuilt = d.roads || 0;
    state.builtTotal = d.btot || 0;
    if (typeof d.day === 'number' && d.day >= 0 && d.day < 1) dayT = d.day;
    state.ground = (d.gnd && typeof d.gnd === 'object') ? d.gnd : {};
    state.cityName = typeof d.cname === 'string' ? d.cname : '';
    state.pal = Math.max(0, Math.min(PALETTES.length - 1, d.pal | 0));
    state.roadCol = Math.max(0, Math.min(ROAD_COLS.length - 1, d.rd | 0));
    state.paveCol = Math.max(0, Math.min(PAVE_COLS.length - 1, d.pv | 0));
    state.flagCol = Math.max(0, Math.min(FLAG_COLS.length - 1, d.fc | 0));
    state.pol = (d.pol && typeof d.pol === 'object') ? d.pol : {};
    state.inv = Object.assign({ steel: 0, wood: 0, plastic: 0, food: 0, clothes: 0, furniture: 0 },
      (d.inv && typeof d.inv === 'object') ? d.inv : {});
    state.keys = d.keys | 0;
    state.gems = d.gems | 0;
    state.plat = d.plat | 0;
    state.land = (typeof d.land === 'number') ? (d.land | 0) : 15;
    state.tolls = d.tolls | 0;
    state.done = d.done | 0;
    if (Array.isArray(d.ord) && d.ord.length) {
      state.orders = d.ord.filter(o => Array.isArray(o) && o[0]).map(o => ({ need: o[0], coins: o[1] | 0, keys: o[2] | 0, gems: o[3] | 0 }));
    }
    if (Array.isArray(d.mis)) {
      state.missions = d.mis
        .filter(m => Array.isArray(m) && GOALS[m[0]])
        .map(m => ({ k: m[0], n: m[1], r: m[2], done: !!m[3] }));
    }
    return true;
  } catch (e) { return false; }
}
function slotMeta(sl) {
  try {
    const raw = localStorage.getItem(keyFor(sl));
    if (!raw) return null;
    const d = JSON.parse(raw);
    const m = JSON.parse(localStorage.getItem(keyFor(sl) + '.meta') || '{}');
    return { coins: Math.round(d.coins || 0), pop: m.pop || 0, t: m.t || d.t || 0, day: m.day || 0, cells: (d.cells || []).length };
  } catch (e) { return null; }
}
function switchSlot(n) {
  if (n === slot) return;
  save();
  slot = n;
  const meta = slotMeta(n);
  if (meta) {
    if (!load(n)) return;
    recompute();
    refreshHud();
    rebuildList();
    camToCentre(true);
    if (!state.missions || !state.missions.length) seedMissions();
    seedOrders();
    renderGoals();
    syncTraffic(); syncFleet(); syncPeds();
    toast('فتحت مكان الحفظ ' + n, 'good');
  } else {
    state = newState();
    seedMissions();
    seedOrders();
    recompute(); refreshHud(); rebuildList(); camToCentre(true);
    syncTraffic(); syncFleet(); syncPeds();
    toast('مكان ' + n + ' فاضي — مدينة جديدة', 'good');
  }
  save();
  INC.list.length = 0;
  VEH.cars.length = 0;
  VEH.fleet.length = 0;
  BUS.veh = null;
  BUS.stops = [];
  PED.list.length = 0;
  lastPlace = null;
  syncUndo();
  syncTraffic(); syncFleet(); syncPeds();
  if (manageOpen) renderManage();
}
function clearSlot(n) {
  try { localStorage.removeItem(keyFor(n)); localStorage.removeItem(keyFor(n) + '.meta'); } catch (e) {}
  if (manageOpen) renderManage();
  toast('اتمسح مكان الحفظ ' + n, 'bad');
}
function resetCity() {
  state = newState();
  seedMissions();
  try { localStorage.removeItem(keyFor(slot)); localStorage.removeItem(keyFor(slot) + '.meta'); } catch (e) {}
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
  applyTheme();
  const n = GRID * GRID;
  const park = new Uint8Array(n), safe = new Uint8Array(n), poll = new Uint8Array(n);
  const s = { pop: 0, popCap: 0, happiness: 80, powerUse: 0, powerSupply: 0,
              waterUse: 0, waterSupply: 0, income: 0, upkeep: 0, net: 0,
              jobs: 0, resCount: 0, built: 0, unconnected: 0 };
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const t = tileAt(x, y); if (!t) continue;
    if (!isAnchor(t, x, y)) continue;
    const d = DEFS[t.t];
    if (d.kind === 'road') { s.upkeep += d.upkeep || 0; continue; }
    if (underBuild(t) && !t.upLv) { s.building = (s.building || 0) + 1; continue; }
    if (d.radius) stampCov(d.happy ? park : safe, x, y, d.radius);
    if (d.pollute) { stampCov(poll, x + sizeOf(t) - 1, y + sizeOf(t) - 1, d.pollute); s.pollution = (s.pollution || 0) + 0.25; }
    if (d.supplyPower) s.powerSupply += d.supplyPower;
    if (d.supplyWater) s.waterSupply += d.supplyWater;
    if (d.upkeep) s.upkeep += d.upkeep;
    if (d.power) s.powerUse += d.power;
    if (d.water) s.waterUse += d.water;
    if (d.income && !d.levels) { s.built++; s.incomeExtra = (s.incomeExtra || 0) + d.income; }
    if (t.t === 'com') s.comCount = (s.comCount || 0) + 1;
    if (t.t === 'ind' || t.t === 'factory') s.indCount = (s.indCount || 0) + 1;
    if (d.jobs && !d.levels) s.jobs += d.jobs;
  }
  let incomeRaw = 0;
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const t = tileAt(x, y); if (!t) continue;
    if (!isAnchor(t, x, y)) continue;
    const d = DEFS[t.t];
    if (!d.levels) continue;
    if (underBuild(t) && !t.upLv) continue;
    s.built++;
    if (!roadAround(x, y, sizeOf(t))) { s.unconnected++; continue; }
    const lv = lvOf(t);
    const dmgK = t.dmg ? 0.3 : 1;
    s.powerUse += lv.power || 0;
    s.waterUse += lv.water || 0;
    incomeRaw += (lv.income || 0) * dmgK;
    s.jobs += lv.jobs || 0;
    if (t.t === 'res') { s.popCap += Math.round((lv.pop || 0) * (t.dmg ? 0.5 : 1)); s.resCount++; }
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
    if (poll[idx(x, y)]) hp -= 7;
    if (t.dmg) hp -= 18;
    hSum += hp; hCnt++;
  }
  const P = state.pol || {};
  let polH = 0, polInc = 1, polUp = 0;
  if (P.freebus) { polH += 5; polUp += 14; }
  if (P.curfew) { polH -= 7; polUp -= 10; }
  if (P.recycle) { polUp += 12; }
  if (P.green) { polH += 3; polUp += 16; }
  if (P.tourism) { polInc += 0.12; polUp += 10; }
  if (P.night) { polInc += NIGHT > 0.4 ? 0.10 : 0.03; }
  if (P.industry) { polH -= 3; polUp += 8; }
  if (P.smoke) { polH += 4; polInc -= 0.02; }
  if (P.recycle || P.green) s.pollution = (s.pollution || 0) * (P.recycle ? 0.8 : 1) * (P.green ? 0.7 : 1);
  const base = hCnt ? hSum / hCnt : 82;
  const taxPen = Math.max(0, (state.tax || 0) - 10) * 1.2;
  let landH = 0;
  if (state.land & 16) landH += 4;
  if (state.land & 32) landH += 3;
  s.happiness = Math.max(0, Math.min(100, Math.round(base * (0.62 + 0.38 * util) - taxPen + polH + landH)));
  s.pop = Math.round(s.popCap * util);
  let tax = 0;
  for (let i = 0; i < n; i++) { const t = state.tiles[i]; if (t && t.t === 'gov' && isAnchor(t, i % GRID, Math.floor(i / GRID))) tax += DEFS.gov.taxBonus; }
  const taxMul = 0.6 + (state.tax || 0) * 0.05;
  const lv = Math.max(0.55, Math.min(1.35, 0.62 + s.happiness / 220 - Math.min(1, s.pollution || 0) * 0.3));
  s.landValue = lv;
  s.income = (incomeRaw + (s.incomeExtra || 0)) * (0.6 + 0.4 * s.happiness / 100) * (1 + Math.min(tax, 0.3)) * taxMul * lv * polInc;
  s.taxMul = taxMul;
  s.upkeep += polUp;
  s.net = s.income - s.upkeep;
  stats = s;
  dirty = true; needsDraw = true;
}

/* ---------- HUD ---------- */
const $ = id => document.getElementById(id);
const fmt = n => Math.floor(n).toLocaleString('en-US');
const fmt1 = n => (Math.round(n * 10) / 10).toLocaleString('en-US');

function refreshHud() {
  refreshEdge();
  $('coins').textContent = fmt(state.coins);
  refreshMatChip();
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
function defAny(t) {
  if (DEFS[t]) return DEFS[t];
  if (GROUND[t]) return { name: GROUND[t].n, cost: GROUND[t].cost, cat: 'ground', ground: true, desc: 'دهان الأرضية' };
  return null;
}
function buildCost(t) { const d = defAny(t) || { cost: 0 }; return d.levels ? d.levels[0].cost : d.cost; }
function isLocked(t) { const d = defAny(t); return !!(d && d.unlock && stats.pop < d.unlock); }

const PLOTS = [
  { k: 1,  n: 'أرض شمال',   price: 6000,  strip: 'n', desc: 'شريط ٢٠ بلاطة فوق' },
  { k: 2,  n: 'أرض شرق',    price: 9000,  strip: 'e', desc: 'شريط ٣٢ بلاطة يمين' },
  { k: 4,  n: 'أرض جنوب',   price: 14000, strip: 's', desc: 'شريط ٢٠ بلاطة تحت' },
  { k: 8,  n: 'أرض غرب',    price: 20000, strip: 'w', desc: 'شريط ٣٢ بلاطة شمال' },
  { k: 16, n: 'الشاطئ',     price: 30000, strip: 'beach', need: 4, desc: 'رمل وماية ونخل على الأرض الجنوبية' },
  { k: 32, n: 'الجبال',     price: 45000, strip: 'mtn',   need: 1, desc: 'صخر وتلال وصنوبر على الأرض الشمالية' }
];
function lockedAt(x, y) {
  if (x < 0 || y < 0 || x >= GRID || y >= GRID) return true;
  const L = state.land | 0;
  if (y < 2 && !(L & 1)) return true;
  if (x >= GRID - 2 && !(L & 2)) return true;
  if (y >= GRID - 2 && !(L & 4)) return true;
  if (x < 2 && !(L & 8)) return true;
  return false;
}
function plotOf(k) { for (const p of PLOTS) if (p.k === k) return p; return null; }
function buyPlot(k) {
  const p = plotOf(k);
  if (!p) return false;
  if (state.land & k) { toast('الأرض دي مفتوحة خلاص', 'bad'); return false; }
  if (p.need && !(state.land & p.need)) { toast('لازم تفتح ' + plotOf(p.need).n + ' الأول', 'bad'); return false; }
  if (state.coins < p.price) { toast('محتاج ' + fmt(p.price) + ' عملة', 'bad'); return false; }
  state.coins -= p.price;
  state.land = (state.land | 0) | k;
  if (p.strip === 'beach') paintStrip('s', 'g_sand', 'tree_palm', 'g_water');
  else if (p.strip === 'mtn') paintStrip('n', 'g_rock', 'tree_pine', 'g_rock');
  gDirty = true; dirty = true;
  recompute(); refreshHud(); save();
  if (landOpen) renderLand();
  toast('اتفتحت: ' + p.n, 'good');
  beep(700, 0.12, 'triangle', 0.05);
  return true;
}
function stripCells(side) {
  const out = [];
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    if (side === 'n' && y < 2) out.push([x, y]);
    else if (side === 's' && y >= GRID - 2) out.push([x, y]);
    else if (side === 'e' && x >= GRID - 2) out.push([x, y]);
    else if (side === 'w' && x < 2) out.push([x, y]);
  }
  return out;
}
function paintStrip(side, ground, deco, accent) {
  const cells = stripCells(side);
  for (let i = 0; i < cells.length; i++) {
    const [x, y] = cells[i];
    const i2 = y * GRID + x;
    if (state.tiles[i2]) continue;
    const edge = (side === 's' ? y === GRID - 1 : side === 'n' ? y === 0 : side === 'e' ? x === GRID - 1 : x === 0);
    if (accent && edge) { state.ground[i2] = accent; continue; }
    state.ground[i2] = ground;
    if (deco && i % 3 === 1) {
      state.tiles[i2] = { t: deco, lv: 0, v: (x * 7 + y * 13) % 4, s: 1, ax: x, ay: y, dir: -1 };
    }
  }
}

function canPlace(x, y, type) {
  const sz = (DEFS[type] && DEFS[type].size) || 1;
  if (!inBounds(x, y) || x + sz > GRID || y + sz > GRID) return 'بره الخريطة';
  for (let j = 0; j < sz; j++) for (let i = 0; i < sz; i++) if (lockedAt(x + i, y + j)) return 'الأرض دي لسه مقفولة — افتحها من «توسّع»';
  for (let j = 0; j < sz; j++) for (let i = 0; i < sz; i++) if (state.tiles[idx(x + i, y + j)]) return 'المكان ده مشغول';
  if (state.coins < buildCost(type)) return 'فلوسك مش كفاية';
  return null;
}

const BUILD_MAX_MS = 5 * 60 * 1000;
function builds(t) {
  const d = DEFS[t];
  if (!d || t === 'road' || GROUND[t] || d.cat === 'decor') return 0;
  return 1;
}
function upMs(lv) { return lv <= 0 ? 90000 : 180000; }
function buildMs(t, sz) {
  if (!builds(t)) return 0;
  const d = DEFS[t];
  let s = sz > 1 ? 150 : 45;
  if (d.cat === 'ind' || t === 'factory') s += 30;
  if (d.landmark) s += 45;
  if (t === 'power' || t === 'water') s += 20;
  if (d.cat === 'fun' && sz > 1) s += 25;
  return Math.min(BUILD_MAX_MS, Math.round(s * 1000));
}
function underBuild(t) { return !!(t && t.bld && t.bld > Date.now()); }
function buildLeft(t) { return t && t.bld ? Math.max(0, t.bld - Date.now()) : 0; }

function place(x, y, type) {
  const why = canPlace(x, y, type);
  if (why) { toast(why, 'bad'); return false; }
  const cost = buildCost(type);
  state.coins -= cost;
  if (type === 'road') state.roadsBuilt++;
  else state.builtTotal++;
  const sz = DEFS[type].size || 1;
  const bd = buildMs(type, sz);
  const b = { t: type, lv: 0, v: (x * 7 + y * 13) % 4, s: sz, ax: x, ay: y, dir: -1, born: performance.now() };
  if (bd > 0) { b.bld = Date.now() + bd; b.bd = bd; }
  else b.pop = performance.now();
  if (sz > 1) b.dir = doorSideFor(x, y, sz);
  for (let j = 0; j < sz; j++) for (let i = 0; i < sz; i++) state.tiles[idx(x + i, y + j)] = b;
  burst(x + sz / 2, y + sz / 2, type === 'road' ? 5 : 14, type === 'road' ? '#cfd6da' : '#e2cfa6');
  lastPlace = { x, y, type, cost, sz };
  syncUndo();
  animUntil = performance.now() + 320;
  recompute(); refreshHud(); updateHint(); save();
  if (DEFS[type].crew && !doorRoad(b.ax, b.ay, sz, b.dir)) toast('المحطة محتاجة طريق جنبها عشان العربية تطلع', 'bad');
  else if (type !== 'road' && !roadAround(x, y, sz)) toast('اتبنى، بس وصّله بطريق عشان يشتغل', 'bad');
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
  if (underBuild(t)) { toast('المبنى لسه بيتبني — استنى يخلص', 'bad'); return; }
  const d = DEFS[t.t];
  if (!d.levels) return;
  const lv = t.lv || 0;
  if (lv >= d.levels.length - 1) { toast('المبنى ده وصل لأعلى مستوى', 'bad'); return; }
  const next = d.levels[lv + 1];
  if (state.coins < next.cost) { toast('محتاج ' + fmt(next.cost) + ' عملة للترقية', 'bad'); return; }
  if (next.mat) {
    if (!hasMats(next.mat)) { toast('ناقصك: ' + matLine(next.mat), 'bad'); return; }
    takeMats(next.mat);
  }
  state.coins -= next.cost;
  const ums = upMs(lv);
  t.upLv = lv + 1;
  t.bld = Date.now() + ums;
  t.bd = ums;
  burst(t.ax + sizeOf(t) / 2, t.ay + sizeOf(t) / 2, 10, '#ffe2a8');
  animUntil = performance.now() + 320;
  recompute(); refreshHud(); updateHint(); save();
  toast('الترقية بدأت لـ' + next.name + ' — ' + Math.round(ums / 60000 * 10) / 10 + ' دقيقة', 'good');
  beep(520, 0.1, 'sine', 0.04);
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
      const nightWin = LIT_ART && NIGHT > 0.14 && ((r * 3 + c * 7 + (o.seed || 0)) % 4 !== 1);
      poly(ctx, q, nightWin ? '#ffcf85' : (((r + c) % 5 === 0) ? lit : fill));
      if (nightWin && LIGHTS.length < 360) {
        const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4;
        const cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
        LIGHTS.push({ x: ART_ORIGIN.x + cx, y: ART_ORIGIN.y + cy, r: 11, a: 0.42 });
      }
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
function roadArrow(ctx, cx, cy, dx, dy) {
  const px = -dy * 0.055, py = dx * 0.055;
  poly(ctx, [L(cx + dx * 0.19, cy + dy * 0.19),
             L(cx - dx * 0.02 + px, cy - dy * 0.02 + py),
             L(cx - dx * 0.02 - px, cy - dy * 0.02 - py)], 'rgba(255,255,255,.42)');
}
function drawRoad(ctx, conn, gx, gy) {
  conn = conn || 0;
  gx = gx || 0; gy = gy || 0;
  const RC = ROAD_COLS[state.roadCol | 0] || ROAD_COLS[0];
  const PC = PAVE_COLS[state.paveCol | 0] || PAVE_COLS[0];
  const onBridge = !!(state.ground && state.ground[gy * GRID + gx] === 'g_water');
  if (onBridge) {
    const c0 = L(0, 0);
    ctx.save();
    ctx.fillStyle = 'rgba(16,44,60,.20)';
    rr(ctx, c0.x - 25, c0.y + 7, 50, 8, 4); ctx.fill();
    ctx.fillStyle = '#b8b1a2';
    ctx.fillRect(c0.x - 15, c0.y + 2, 6, 10);
    ctx.fillRect(c0.x + 9, c0.y + 2, 6, 10);
    ctx.restore();
    ctx.save();
    ctx.translate(0, -6);
  }
  poly(ctx, [L(-.5, -.5), L(.5, -.5), L(.5, .5), L(-.5, .5)], RC.edge);
  const s = 0.05;
  poly(ctx, [L(-.5 + s, -.5 + s), L(.5 - s, -.5 + s), L(.5 - s, .5 - s), L(-.5 + s, .5 - s)], RC.main);
  poly(ctx, [L(-.5 + s, -.5 + s), L(0, 0), L(-.5 + s, .5 - s)], 'rgba(255,255,255,.035)');
  if (WX.rain > 0.08) {
    poly(ctx, [L(-.5 + s, -.5 + s), L(.5 - s, -.5 + s), L(.5 - s, .5 - s), L(-.5 + s, .5 - s)],
         'rgba(150,190,225,' + (0.16 * WX.rain).toFixed(3) + ')');
    poly(ctx, [L(-.5 + s, -.5 + s), L(0, 0), L(-.5 + s, .5 - s)],
         'rgba(230,245,255,' + (0.18 * WX.rain).toFixed(3) + ')');
  }
  if (WX.wet > 0.08) {
    ctx.save();
    ctx.globalAlpha = 0.16 * Math.min(1, WX.wet);
    ctx.fillStyle = '#8fc4e0';
    ctx.beginPath(); ctx.ellipse(-9, 3, 7.5, 3.4, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(8, -5, 5.6, 2.6, -0.15, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  const n = ((conn & 1) ? 1 : 0) + ((conn & 2) ? 1 : 0) + ((conn & 4) ? 1 : 0) + ((conn & 8) ? 1 : 0);
  const sx = (conn & 1) && (conn & 2), sy = (conn & 4) && (conn & 8);
  // sidewalks along the sides that do not open onto another road
  const K = 0.12;
  if (!(conn & 1)) { poly(ctx, [L(.5, -.5), L(.5, .5), L(.5 - K, .5), L(.5 - K, -.5)], PC.side); poly(ctx, [L(.5, -.5), L(.5, .5), L(.5 - 0.03, .5), L(.5 - 0.03, -.5)], 'rgba(255,255,255,.35)'); }
  if (!(conn & 2)) { poly(ctx, [L(-.5, .5), L(-.5, -.5), L(-.5 + K, -.5), L(-.5 + K, .5)], PC.side); poly(ctx, [L(-.5, .5), L(-.5, -.5), L(-.5 + 0.03, -.5), L(-.5 + 0.03, .5)], 'rgba(255,255,255,.35)'); }
  if (!(conn & 4)) { poly(ctx, [L(-.5, .5), L(.5, .5), L(.5, .5 - K), L(-.5, .5 - K)], PC.side); poly(ctx, [L(-.5, .5), L(.5, .5), L(.5, .5 - 0.03), L(-.5, .5 - 0.03)], 'rgba(255,255,255,.35)'); }
  if (!(conn & 8)) { poly(ctx, [L(-.5, -.5), L(.5, -.5), L(.5, -.5 + K), L(-.5, -.5 + K)], PC.side); poly(ctx, [L(-.5, -.5), L(.5, -.5), L(.5, -.5 + 0.03), L(-.5, -.5 + 0.03)], 'rgba(255,255,255,.35)'); }
  // zebra crossings at junctions
  if (n >= 3) {
    const zc = 'rgba(244,246,242,.62)';
    if (conn & 1) for (let i = 0; i < 4; i++) { const y0 = -0.40 + i * 0.21; poly(ctx, [L(.27, y0), L(.39, y0), L(.39, y0 + 0.1), L(.27, y0 + 0.1)], zc); }
    if (conn & 2) for (let i = 0; i < 4; i++) { const y0 = -0.40 + i * 0.21; poly(ctx, [L(-.39, y0), L(-.27, y0), L(-.27, y0 + 0.1), L(-.39, y0 + 0.1)], zc); }
    if (conn & 4) for (let i = 0; i < 4; i++) { const x0 = -0.40 + i * 0.21; poly(ctx, [L(x0, .27), L(x0 + 0.1, .27), L(x0 + 0.1, .39), L(x0, .39)], zc); }
    if (conn & 8) for (let i = 0; i < 4; i++) { const x0 = -0.40 + i * 0.21; poly(ctx, [L(x0, -.39), L(x0 + 0.1, -.39), L(x0 + 0.1, -.27), L(x0, -.27)], zc); }
  }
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
  // lane arrows on straight stretches
  if (sx && !sy) {
    roadArrow(ctx, 0, 0.155, 1, 0);
    roadArrow(ctx, 0, -0.155, -1, 0);
  } else if (sy && !sx) {
    roadArrow(ctx, 0.155, 0, 0, 1);
    roadArrow(ctx, -0.155, 0, 0, -1);
  }
  if (onBridge) {
    const rail = 'rgba(238,241,236,.96)', railD = 'rgba(168,178,182,.95)';
    const R1 = [L(.43,-.5), L(.5,-.5), L(.5,.5), L(.43,.5)];
    const R2 = [L(-.5,-.5), L(-.43,-.5), L(-.43,.5), L(-.5,.5)];
    const R3 = [L(-.5,.43), L(.5,.43), L(.5,.5), L(-.5,.5)];
    const R4 = [L(-.5,-.5), L(.5,-.5), L(.5,-.43), L(-.5,-.43)];
    if (!(conn & 1)) { poly(ctx, R1, railD); poly(ctx, [L(.47,-.5), L(.5,-.5), L(.5,.5), L(.47,.5)], rail); }
    if (!(conn & 2)) { poly(ctx, R2, railD); poly(ctx, [L(-.5,-.5), L(-.47,-.5), L(-.47,.5), L(-.5,.5)], rail); }
    if (!(conn & 4)) { poly(ctx, R3, railD); poly(ctx, [L(-.5,.47), L(.5,.47), L(.5,.5), L(-.5,.5)], rail); }
    if (!(conn & 8)) { poly(ctx, R4, railD); poly(ctx, [L(-.5,-.5), L(.5,-.5), L(.5,-.47), L(-.5,-.47)], rail); }
    const c1 = L(0, 0);
    ctx.strokeStyle = 'rgba(64,80,92,.72)';
    ctx.lineWidth = 1.7;
    ctx.beginPath(); ctx.moveTo(c1.x - 13, c1.y + 2); ctx.lineTo(c1.x - 13, c1.y - 19); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(c1.x + 13, c1.y + 2); ctx.lineTo(c1.x + 13, c1.y - 19); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(c1.x - 14.5, c1.y - 19); ctx.lineTo(c1.x + 14.5, c1.y - 19); ctx.stroke();
    ctx.fillStyle = '#e8c25a';
    rr(ctx, c1.x - 6, c1.y - 18.4, 12, 6, 1.4); ctx.fill();
    ctx.fillStyle = '#8a6d20';
    rr(ctx, c1.x - 1.2, c1.y - 17.4, 2.4, 4, 0.8); ctx.fill();
    ctx.restore();
  }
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

/* ---------------- extra building variants (different massing) ---------------- */
function drawRes1b(ctx, v) {
  diamond(ctx, 0.01, '#9ccb73');
  const s = 0.26, h = 30;
  const wall = HOUSE_WALL[(v + 2) % HOUSE_WALL.length];
  const p = drawBox(ctx, -s, -s, s, s, h, wall);
  winGrid(ctx, p.D, p.C, h, { rows: 2, cols: 2, v0: .12, v1: .84, fill: '#93c7e3' });
  winGrid(ctx, p.B, p.C, h, { rows: 2, cols: 2, v0: .12, v1: .84, fill: '#7fb6d6' });
  poly(ctx, wallQuad(p.B, p.C, 0.10, 0.90, h * 0.42, h * 0.48), '#efe9db');
  poly(ctx, wallQuad(p.B, p.C, 0.10, 0.90, h * 0.48, h * 0.53), 'rgba(88,108,124,.38)');
  poly(ctx, wallQuad(p.B, p.C, 0.40, 0.62, 0, 11), '#7a5236');
  poly(ctx, p.top, shade(wall, 0.14));
  ctx.save(); ctx.translate(0, -h);
  drawBox(ctx, -s + 0.02, -s + 0.02, s - 0.02, s - 0.02, 2.4, '#cbbfa8');
  drawBox(ctx, -0.12, -0.12, 0.04, 0.04, 8, '#8fb6c8');
  ctx.restore();
}
function drawRes1c(ctx, v) {
  diamond(ctx, 0.01, '#9ccb73');
  poly(ctx, [L(-.44, -.44), L(.44, -.44), L(.44, .44), L(-.44, .44)], null, '#d8cbb0', 2.2);
  const h = 17;
  const wall = HOUSE_WALL[(v + 1) % HOUSE_WALL.length];
  const p = drawBox(ctx, -0.30, -0.30, 0.04, 0.30, h, wall);
  const q = drawBox(ctx, 0.04, -0.30, 0.30, 0.04, h + 7, shade(wall, -0.04));
  winGrid(ctx, p.D, p.C, h, { rows: 1, cols: 1, v0: .3, v1: .8, fill: '#93c7e3' });
  winGrid(ctx, q.B, q.C, h + 7, { rows: 1, cols: 1, v0: .3, v1: .8, fill: '#7fb6d6' });
  poly(ctx, wallQuad(p.B, p.C, 0.22, 0.78, 0, 7), '#8a5a3b');
  poly(ctx, wallQuad(p.B, p.C, 0.18, 0.82, 7, 9), '#b5643f');
  tree(ctx, -19, 13, 0.5, '#4f9d52');
  tree(ctx, 17, 15, 0.44, '#57a85a');
}
function drawRes2b(ctx, v) {
  diamond(ctx, 0.01, '#9ccb73');
  const s = 0.34, h = 34;
  const wall = HOUSE_WALL[(v + 3) % HOUSE_WALL.length];
  const p = drawBox(ctx, -s, -s, s, s, h, wall);
  winGrid(ctx, p.D, p.C, h, { rows: 3, cols: 3, v0: .1, v1: .86, fill: '#93c7e3' });
  winGrid(ctx, p.B, p.C, h, { rows: 3, cols: 3, v0: .1, v1: .86, fill: '#7fb6d6' });
  for (let i = 1; i <= 2; i++) {
    const vv = h * (0.12 + i * 0.29);
    poly(ctx, wallQuad(p.B, p.C, 0.05, 0.95, vv - 2.6, vv), '#e9e3d6');
    poly(ctx, wallQuad(p.D, p.C, 0.05, 0.95, vv - 2.6, vv), '#f2ece0');
  }
  poly(ctx, p.top, shade(wall, 0.14));
  ctx.save(); ctx.translate(0, -h);
  drawBox(ctx, -0.16, -0.16, 0.10, 0.10, 6, '#c9bda6');
  ctx.restore();
}
function drawCom1b(ctx, v) {
  diamond(ctx, 0.01, '#cfcabb');
  const s = 0.30, h = 21;
  const p = drawBox(ctx, -s, -s, s, s, h, '#f0e0d0');
  for (let i = 0; i < 5; i++) {
    const u0 = 0.02 + i * 0.2, u1 = u0 + 0.17;
    poly(ctx, wallQuad(p.B, p.C, u0, u1, 11, 16), i % 2 ? '#e05a4e' : '#fbf4e8');
    poly(ctx, wallQuad(p.D, p.C, u0, u1, 11, 16), i % 2 ? shade('#e05a4e', -0.12) : shade('#fbf4e8', -0.12));
  }
  poly(ctx, wallQuad(p.B, p.C, 0.08, 0.46, 2, 10), '#8fc4dd');
  poly(ctx, wallQuad(p.D, p.C, 0.08, 0.46, 2, 10), '#a3d2e8');
  poly(ctx, wallQuad(p.B, p.C, 0.56, 0.92, 0, 11), '#5d7f92');
  poly(ctx, wallQuad(p.D, p.C, 0.08, 0.92, 17, 20), '#2f9e6b');
  ctx.save(); ctx.translate(0, -h);
  drawBox(ctx, -0.10, -0.10, 0.12, 0.12, 5, '#cbbfa8');
  ctx.restore();
}

/* ---------------- parks, plazas, landmarks ---------------- */
function drawPlaza(ctx) {
  poly(ctx, [L(-.5, -.5), L(.5, -.5), L(.5, .5), L(-.5, .5)], '#d9d3c6');
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const x0 = -0.44 + i * 0.30, y0 = -0.44 + j * 0.30;
    poly(ctx, [L(x0, y0), L(x0 + 0.26, y0), L(x0 + 0.26, y0 + 0.26), L(x0, y0 + 0.26)],
         ((i + j) % 2) ? '#e6e1d6' : '#cfc9bc');
  }
  drawBox(ctx, -0.10, -0.10, 0.10, 0.10, 4, '#e9e4d8');
  ctx.save(); ctx.translate(0, -4);
  cyl(ctx, 0, 0, 4.2, 2.3, 13, '#dfe6ea');
  circle(ctx, 0, -14, 2.4, '#ffd05c');
  ctx.globalAlpha = blink(time, 0.6);
  circle(ctx, 0, -14, 4.6, 'rgba(255,208,92,.35)');
  ctx.globalAlpha = 1;
  ctx.restore();
  ctx.fillStyle = '#a9805a';
  ctx.fillRect(-20, -3.4, 9, 2.8);
  ctx.fillRect(12, -3.4, 9, 2.8);
}
function drawGrandPark(ctx) {
  drawBox(ctx, -0.46, -0.46, 1.46, 1.46, 2, '#6aa85a', { topFill: '#79b95f', edge: false });
  poly(ctx, [L(-0.46, 0.30), L(1.46, 0.30), L(1.46, 0.52), L(-0.46, 0.52)], '#e2d6b4');
  poly(ctx, [L(0.30, -0.46), L(0.52, -0.46), L(0.52, 1.46), L(0.30, 1.46)], '#e2d6b4');
  const c = L(0.98, 0.98);
  circle(ctx, c.x, c.y, 17, '#cfe0c8');
  circle(ctx, c.x, c.y, 14, '#5aa9d6');
  circle(ctx, c.x, c.y - 2, 10, '#7fc4e8');
  const t2 = time * 1.5;
  for (let i = 0; i < 4; i++) {
    const a = t2 + i * 1.7;
    ctx.globalAlpha = 0.5;
    circle(ctx, c.x + Math.cos(a) * 8, c.y - 6 - Math.abs(Math.sin(a)) * 8, 1.6, '#dff3ff');
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#a8cfe4';
  ctx.fillRect(c.x - 1, c.y - 18, 2, 12);
  const spots = [[0.12, 0.12], [0.12, 0.82], [0.82, 0.12], [0.68, 0.68], [1.2, 0.3]];
  for (let i = 0; i < spots.length; i++) {
    const q = L(spots[i][0], spots[i][1]);
    tree(ctx, q.x, q.y, 0.6 + (i % 3) * 0.1, i % 2 ? '#4f9d52' : '#57a85a');
  }
  ctx.fillStyle = '#a9805a';
  const b1 = L(0.62, 0.16), b2 = L(0.16, 0.62);
  ctx.fillRect(b1.x - 4, b1.y - 2, 9, 2.6);
  ctx.fillRect(b2.x - 4, b2.y - 2, 9, 2.6);
}
function drawStadium(ctx) {
  drawBox(ctx, -0.46, -0.46, 1.46, 1.46, 2.4, '#cdd1cf', { topFill: '#e0e3e0', edge: false });
  const c = L(0.5, 0.5);
  for (let i = 2; i >= 0; i--) {
    ctx.fillStyle = ['#e4e8eb', '#d3d9dd', '#c2c9cf'][i];
    ctx.beginPath(); ctx.ellipse(c.x, c.y - i * 4, 44 - i * 5, 25 - i * 3.5, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#4f9d52';
  ctx.beginPath(); ctx.ellipse(c.x, c.y - 12, 24, 12.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.65)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.ellipse(c.x, c.y - 12, 18, 9, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(c.x, c.y - 21); ctx.lineTo(c.x, c.y - 3); ctx.stroke();
  for (const dx of [-34, 34]) {
    ctx.fillStyle = '#9aa6b2';
    ctx.fillRect(c.x + dx - 1.2, c.y - 26, 2.4, 26);
    ctx.fillStyle = '#ffe6a8';
    ctx.fillRect(c.x + dx - 4, c.y - 29, 8, 3.4);
  }
  ctx.globalAlpha = blink(time, 1.7);
  circle(ctx, c.x, c.y - 30, 2.4, '#ffd05c');
  ctx.globalAlpha = 1;
}
function drawMuseum(ctx) {
  drawBox(ctx, -0.46, -0.46, 1.46, 1.46, 2.6, '#cdd1cf', { topFill: '#e0e3e0', edge: false });
  poly(ctx, [L(-0.40, -0.40), L(1.40, -0.40), L(1.40, 1.40), L(-0.40, 1.40)], 'rgba(255,255,255,.16)');
  const H = 32;
  const p = drawBox(ctx, -0.16, -0.16, 1.16, 1.16, H, '#f2ecdc', { topFill: '#e6dfcc' });
  for (let i = 0; i < 5; i++) {
    const u = 0.05 + i * 0.19;
    poly(ctx, wallQuad(p.D, p.C, u, u + 0.07, 0, H - 7), '#fbf7ee');
    poly(ctx, wallQuad(p.B, p.C, u, u + 0.07, 0, H - 7), '#e6ddc9');
  }
  poly(ctx, wallQuad(p.D, p.C, 0, 1, H - 7, H - 1.5), '#e8e0cb');
  poly(ctx, wallQuad(p.B, p.C, 0, 1, H - 7, H - 1.5), '#d8cfb8');
  poly(ctx, wallQuad(p.B, p.C, 0.42, 0.58, 0, 12), '#8a7a5c');
  ctx.save(); ctx.translate(0, -H);
  const mid = L(0.5, 0.5);
  circle(ctx, mid.x, mid.y - 2, 17, '#cfe0e2');
  circle(ctx, mid.x - 5, mid.y - 8, 9, '#e6f0f2');
  ctx.globalAlpha = blink(time, 2.4);
  circle(ctx, mid.x, mid.y - 20, 2, '#ffd05c');
  ctx.globalAlpha = 1;
  ctx.restore();
}

/* ---------------- small street props so plots are not identical ---------------- */
function drawProps(ctx, tile) {
  const a = hash2(tile.ax * 5 + 3, tile.ay * 3 + 7);
  const b = hash2(tile.ax * 11 + 1, tile.ay * 7 + 9);
  if (a > 0.52) {
    ctx.fillStyle = '#b08a5e';
    ctx.fillRect(-22, -4, 7, 3.4);
    circle(ctx, -18.5, -7.4, 3.4, '#4f9d52');
    circle(ctx, -20, -9, 2.2, '#63b063');
  }
  if (b > 0.6) {
    ctx.fillStyle = '#6d7a83';
    ctx.fillRect(15, -6, 4, 6);
    ctx.fillStyle = '#8b979f';
    ctx.fillRect(14.4, -7.2, 5.2, 1.6);
  } else if (b < 0.2) {
    ctx.strokeStyle = 'rgba(56,70,82,.75)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(17, -4, 3.2, 0, Math.PI * 2);
    ctx.moveTo(13.6, -4); ctx.lineTo(20.4, -4);
    ctx.moveTo(17, -7.2); ctx.lineTo(17, -0.8);
    ctx.stroke();
  }
}

/* ---------------- big factory (2x2) ---------------- */
function drawFactory(ctx, v) {
  // concrete yard
  drawBox(ctx, -0.46, -0.46, 1.46, 1.46, 2.2, '#c9cdc9', { topFill: '#d8dbd5', edge: false });
  poly(ctx, [L(-0.40, 0.90), L(1.40, 0.90), L(1.40, 1.40), L(-0.40, 1.40)], 'rgba(255,255,255,.10)');
  poly(ctx, [L(0.90, -0.40), L(1.40, -0.40), L(1.40, 0.90), L(0.90, 0.90)], 'rgba(255,255,255,.07)');
  // chimneys at the back
  const c1 = L(0.16, 0.04), c2 = L(0.40, -0.02);
  cyl(ctx, c1.x, c1.y - 24, 3.6, 2.3, 30, '#b7bdc2');
  cyl(ctx, c2.x, c2.y - 20, 3.0, 2.0, 24, '#aeb5ba');
  poly(ctx, [L(0.10, -0.02), L(0.22, -0.02), L(0.22, 0.10), L(0.10, 0.10)], 'rgba(200,60,50,.55)');
  smoke(ctx, c1.x, c1.y - 56, time, 0.35, 1.1);
  smoke(ctx, c2.x, c2.y - 46, time, 0.75, 0.85);
  // main shed
  const H = 26;
  const mp = drawBox(ctx, -0.34, -0.34, 0.60, 0.64, H, '#c6ccd0', { topFill: '#b3bbc1' });
  // corrugated walls
  for (let i = 0; i < 7; i++) {
    const u = 0.04 + i * 0.135;
    poly(ctx, wallQuad(mp.D, mp.C, u, u + 0.045, 2, H - 7), 'rgba(255,255,255,.13)');
    poly(ctx, wallQuad(mp.B, mp.C, u, u + 0.045, 2, H - 7), 'rgba(0,0,0,.07)');
  }
  // clerestory windows
  winGrid(ctx, mp.D, mp.C, H, { rows: 1, cols: 4, v0: 0.60, v1: 0.84, fill: '#8fb9cc', lit: '#cfe7f2' });
  winGrid(ctx, mp.B, mp.C, H, { rows: 1, cols: 4, v0: 0.60, v1: 0.84, fill: '#7fabc0', lit: '#bcdcea' });
  // brand band
  poly(ctx, wallQuad(mp.D, mp.C, 0.02, 0.98, H - 5.5, H - 1.8), '#2f6f8f');
  poly(ctx, wallQuad(mp.B, mp.C, 0.02, 0.98, H - 5.5, H - 1.8), '#275d78');
  // roll-up loading door on the +x face
  poly(ctx, wallQuad(mp.B, mp.C, 0.30, 0.64, 0, 15.5), '#8f9aa2');
  poly(ctx, wallQuad(mp.B, mp.C, 0.32, 0.62, 0, 15), '#6f7c86');
  for (let i = 0; i < 5; i++) {
    const vv = 1 + i * 2.8;
    poly(ctx, wallQuad(mp.B, mp.C, 0.32, 0.62, vv, vv + 1.1), 'rgba(255,255,255,.22)');
  }
  // roof details
  ctx.save();
  ctx.translate(0, -H);
  drawBox(ctx, -0.28, -0.28, 0.52, 0.56, 2.2, '#9aa3a9');
  drawBox(ctx, 0.02, 0.10, 0.20, 0.28, 5, '#8d979e');
  drawBox(ctx, 0.30, 0.02, 0.46, 0.18, 4.4, '#98a2a8');
  ctx.restore();
  // loading dock + containers
  const dp = drawBox(ctx, 0.66, 0.06, 1.34, 0.66, 6.5, '#cfd3d0', { topFill: '#e2e5e1' });
  ctx.save();
  ctx.translate(0, -6.5);
  drawBox(ctx, 0.74, 0.12, 1.00, 0.38, 9, '#c9584c', { topFill: '#d76a5d' });
  drawBox(ctx, 1.04, 0.12, 1.30, 0.38, 9, '#3f7fa8', { topFill: '#4d92bd' });
  drawBox(ctx, 0.74, 0.42, 1.00, 0.60, 7, '#c9a34a', { topFill: '#d8b45c' });
  ctx.restore();
  poly(ctx, [dp.top[0], dp.top[1], dp.top[2], dp.top[3]], null, 'rgba(30,45,60,.12)', 1);
  // fence along the front edge
  ctx.strokeStyle = 'rgba(120,132,140,.7)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 5; i++) {
    const a = L(-0.34 + i * 0.42, 1.34);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x, a.y - 7); ctx.stroke();
  }
  const fa = L(-0.34, 1.34), fb = L(1.30, 1.34);
  ctx.beginPath(); ctx.moveTo(fa.x, fa.y - 6); ctx.lineTo(fb.x, fb.y - 6); ctx.stroke();
  // blinking roof beacon
  ctx.globalAlpha = blink(time, 2.2);
  circle(ctx, L(0.46, 0.10).x, L(0.46, 0.10).y - H - 3, 2.2, '#ffb347');
  ctx.globalAlpha = 1;
}

/* ---------------- landmark tower (2x2) ---------------- */
function drawLandmark(ctx, v) {
  drawBox(ctx, -0.46, -0.46, 1.46, 1.46, 2.6, '#cdd1cf', { topFill: '#e0e3e0', edge: false });
  poly(ctx, [L(-0.40, -0.40), L(1.40, -0.40), L(1.40, 1.40), L(-0.40, 1.40)], 'rgba(255,255,255,.12)');
  // podium
  drawBox(ctx, -0.30, -0.30, 1.30, 1.30, 9, '#e9e4d8', { topFill: '#f4efe2' });
  // tower body, tapering in three stages
  const stages = [
    { a: 0.02, b: 0.98, h: 54, col: '#dfe8ee' },
    { a: 0.20, b: 0.80, h: 42, col: '#d3e0e8' },
    { a: 0.34, b: 0.66, h: 30, col: '#c7d8e2' }
  ];
  let base = 9;
  for (let i = 0; i < stages.length; i++) {
    const st = stages[i];
    ctx.save();
    ctx.translate(0, -base);
    const p2 = drawBox(ctx, st.a, st.a, st.b, st.b, st.h, st.col, { topFill: shade(st.col, 0.16) });
    // glass bands
    for (let k = 1; k < 5; k++) {
      const vv = st.h * (k / 5);
      poly(ctx, wallQuad(p2.D, p2.C, 0.06, 0.94, vv, vv + st.h * 0.09), 'rgba(120,190,225,.75)');
      poly(ctx, wallQuad(p2.B, p2.C, 0.06, 0.94, vv, vv + st.h * 0.09), 'rgba(96,168,205,.8)');
    }
    poly(ctx, wallQuad(p2.D, p2.C, 0.02, 0.98, st.h - 4, st.h - 1.5), '#b8912f');
    poly(ctx, wallQuad(p2.B, p2.C, 0.02, 0.98, st.h - 4, st.h - 1.5), '#9c7823');
    ctx.restore();
    base += st.h;
  }
  // spire + beacon
  ctx.save();
  ctx.translate(0, -base);
  ctx.fillStyle = '#9aa6b2';
  ctx.fillRect(-1.1, -26, 2.2, 26);
  ctx.globalAlpha = blink(time, 1.1);
  circle(ctx, 0, -28, 3.2, '#ffd05c');
  ctx.globalAlpha = 1;
  flag(ctx, 0, -14, 16, '#2f9e6b');
  ctx.restore();
}

/* ---------- art for the small extra buildings ---------- */
function drawSchool(ctx) {
  diamond(ctx, 0.01, '#a9b9a2');
  poly(ctx, [L(-.48, .06), L(.48, .06), L(.48, .48), L(-.48, .48)], '#cfd6c0');
  poly(ctx, [L(-.20, .10), L(.04, .10), L(.04, .46), L(-.20, .46)], '#e2dcc4');
  const s = 0.30, h = 21;
  const p = drawBox(ctx, -s, -s, s, s, h, '#f0e3bf');
  winGrid(ctx, p.D, p.C, h, { rows: 2, cols: 3, v0: .16, v1: .84, fill: '#8fc0dd' });
  winGrid(ctx, p.B, p.C, h, { rows: 2, cols: 3, v0: .16, v1: .84, fill: '#78abc8' });
  poly(ctx, wallQuad(p.B, p.C, 0.40, 0.60, 0, 11), '#7a5a3e');
  poly(ctx, wallQuad(p.B, p.C, 0.36, 0.64, 11, 12.4), '#5f452e');
  ctx.save(); ctx.translate(0, -h);
  drawBox(ctx, -s, -s, s, s, 2.4, '#d9cca6');
  ctx.fillStyle = '#a9b3bd'; ctx.fillRect(-1.1, -22, 1.6, 22);
  flag(ctx, -0.3, -20, 15, '#2f8f5b');
  ctx.restore();
  tree(ctx, 19, 12, 0.46, '#4f9d52');
  ctx.fillStyle = '#8a6a44';
  rr(ctx, -22, 6, 9, 2.4, 0.8); ctx.fill();
}
function drawClinic(ctx) {
  diamond(ctx, 0.01, '#b8c2bd');
  const s = 0.29, h = 17;
  const p = drawBox(ctx, -s, -s, s, s, h, '#f4f8f8');
  winGrid(ctx, p.D, p.C, h, { rows: 1, cols: 2, v0: .30, v1: .80, fill: '#93c7e3' });
  winGrid(ctx, p.B, p.C, h, { rows: 1, cols: 2, v0: .30, v1: .80, fill: '#7fb6d6' });
  poly(ctx, wallQuad(p.B, p.C, 0.42, 0.58, 0, 10), '#8fa3ad');
  poly(ctx, wallQuad(p.B, p.C, 0.38, 0.62, 9.5, 15), '#e0453c');
  poly(ctx, wallQuad(p.B, p.C, 0.46, 0.54, 11, 14.4), '#fdf6f2');
  poly(ctx, wallQuad(p.B, p.C, 0.41, 0.59, 12.2, 13.2), '#fdf6f2');
  ctx.save(); ctx.translate(0, -h);
  drawBox(ctx, -s, -s, s, s, 2.2, '#dbe4e4');
  ctx.restore();
  circle(ctx, -20, 12, 2.6, '#7fc4e8');
}
function drawMosque(ctx) {
  diamond(ctx, 0.01, '#b9b59f');
  poly(ctx, [L(-.48, .02), L(.48, .02), L(.48, .48), L(-.48, .48)], '#d9d3bd');
  const s = 0.29, h = 17;
  const p = drawBox(ctx, -s, -s, s, s, h, '#f2ead6');
  poly(ctx, wallQuad(p.B, p.C, 0.34, 0.66, 0, 12), '#8a6f4a');
  ctx.beginPath();
  ctx.moveTo((p.B.x + p.C.x) / 2 - 7, 0);
  ctx.quadraticCurveTo((p.B.x + p.C.x) / 2, -16, (p.B.x + p.C.x) / 2 + 7, 0);
  ctx.fillStyle = '#7a6446'; ctx.fill();
  winGrid(ctx, p.D, p.C, h, { rows: 1, cols: 2, v0: .34, v1: .76, fill: '#8fbfd8' });
  const top = p.top;
  const cx = (top[0].x + top[2].x) / 2, cy = (top[0].y + top[2].y) / 2;
  ctx.beginPath();
  ctx.ellipse(cx, cy - 1, 9.5, 10.5, 0, Math.PI, 0);
  ctx.fillStyle = '#dccfae'; ctx.fill();
  ctx.strokeStyle = 'rgba(126,110,78,.55)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, cy - 1, 9.5, 10.5, 0, Math.PI, 0);
  ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(cx - 3, cy - 6); ctx.quadraticCurveTo(cx, cy - 11, cx + 3, cy - 6); ctx.stroke();
  circle(ctx, cx, cy - 12, 1.7, '#c9a94e');
  const mx = -s * 0.95, my = s * 0.95;
  const mw = L(mx, my);
  drawBox(ctx, mx - 0.05, my - 0.05, mx + 0.05, my + 0.05, 33, '#efe6d2');
  ctx.save(); ctx.translate(0, -33);
  drawBox(ctx, mx - 0.085, my - 0.085, mx + 0.085, my + 0.085, 1.8, '#cbb98e');
  ctx.restore();
  circle(ctx, mw.x, mw.y - 36, 3.4, '#dccfae');
  ctx.strokeStyle = 'rgba(126,110,78,.45)'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.arc(mw.x, mw.y - 36, 3.4, 0, Math.PI * 2); ctx.stroke();
  circle(ctx, mw.x, mw.y - 40, 1.3, '#c9a94e');
  tree(ctx, 20, 14, 0.44, '#4a8f4d');
}
function drawCafe(ctx) {
  diamond(ctx, 0.01, '#b9c6a8');
  poly(ctx, [L(-.48, .04), L(.48, .04), L(.48, .48), L(-.48, .48)], '#d6cdb2');
  const s = 0.26, h = 12;
  const p = drawBox(ctx, -s, -s, s, s * 0.2, h, '#e9d5b4');
  winGrid(ctx, p.D, p.C, h, { rows: 1, cols: 2, v0: .22, v1: .74, fill: '#8fbfd8' });
  winGrid(ctx, p.B, p.C, h, { rows: 1, cols: 2, v0: .22, v1: .74, fill: '#7aaec9' });
  for (let i = 0; i < 5; i++) {
    const u0 = 0.02 + i * 0.19, u1 = u0 + 0.10;
    poly(ctx, wallQuad(p.B, p.C, u0, u1, 9.4, 12), i % 2 ? '#f6f1e6' : '#c4573f');
  }
  ctx.save(); ctx.translate(0, -h);
  drawBox(ctx, -s, -s, s, s * 0.2, 1.8, '#d2b98f');
  ctx.restore();
  for (const [tx, ty] of [[-16, 14], [6, 18]]) {
    ctx.fillStyle = '#e8e2d2'; circle(ctx, tx, ty, 3.4, '#efe9da');
    ctx.fillStyle = '#c4573f'; circle(ctx, tx, ty - 1.2, 2.2, '#c4573f');
    ctx.fillStyle = '#8a7a5e'; ctx.fillRect(tx - 0.5, ty + 2, 1, 4);
    circle(ctx, tx, ty - 12, 4.2, '#c4573f');
    ctx.fillStyle = '#8a7a5e'; ctx.fillRect(tx - 0.5, ty - 10, 1, 8);
  }
}
function drawGas(ctx) {
  diamond(ctx, 0.01, '#c6ccd2');
  const s = 0.34, h = 6;
  drawBox(ctx, -s, -s, s, s, h, '#dfe4e8');
  ctx.fillStyle = '#c9d0d6';
  poly(ctx, [L(-.40, -.40), L(.40, -.40), L(.40, .40), L(-.40, .40)], 'rgba(255,255,255,.35)');
  for (const [px, py] of [[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28]]) {
    const q = L(px, py);
    ctx.fillStyle = '#b3bcc4';
    ctx.fillRect(q.x - 1.1, q.y - 26, 2.2, 26);
  }
  ctx.save(); ctx.translate(0, -26);
  drawBox(ctx, -0.40, -0.40, 0.40, 0.40, 3.2, '#e6ebef');
  poly(ctx, [L(-.40, -.40), L(.40, -.40), L(.40, .40), L(-.40, .40)], 'rgba(226,78,60,.9)');
  ctx.restore();
  for (const [px, py] of [[-0.10, 0.10], [0.14, 0.16]]) {
    const q = L(px, py);
    ctx.fillStyle = '#5c6670';
    rr(ctx, q.x - 2.4, q.y - 13, 4.8, 11, 1.2); ctx.fill();
    ctx.fillStyle = '#e2e8ec';
    rr(ctx, q.x - 1.8, q.y - 11.6, 3.6, 3.4, 0.8); ctx.fill();
    ctx.fillStyle = '#e24e3c';
    ctx.fillRect(q.x - 2.4, q.y - 6.4, 4.8, 1.4);
  }
  const sg = L(0.40, -0.40);
  ctx.fillStyle = '#2f3945';
  rr(ctx, sg.x - 1.2, sg.y - 30, 2.4, 24, 0.6); ctx.fill();
  ctx.fillStyle = '#e8b33a';
  rr(ctx, sg.x - 5, sg.y - 38, 10, 9, 1.4); ctx.fill();
}
function drawPlayground(ctx) {
  diamond(ctx, 0.01, '#8fc47a');
  poly(ctx, [L(-.46, -.46), L(.46, -.46), L(.46, .46), L(-.46, .46)], '#a8d98c');
  ctx.fillStyle = '#e8d9a8';
  circle(ctx, 4, 8, 11, '#e8d9a8');
  circle(ctx, 4, 8, 8.4, '#f0e4bc');
  ctx.strokeStyle = '#8a9aa8'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(-20, 4); ctx.lineTo(-8, 4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-20, 4); ctx.lineTo(-20, -14); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-8, 4); ctx.lineTo(-8, -14); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-20, -14); ctx.lineTo(-8, -14); ctx.stroke();
  const sw = Math.sin(time * 2.2) * 2.2;
  ctx.beginPath(); ctx.moveTo(-17, -14); ctx.lineTo(-17 + sw, -4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-11, -14); ctx.lineTo(-11 - sw, -4); ctx.stroke();
  ctx.fillStyle = '#e8637a';
  rr(ctx, -17 + sw - 1.6, -4, 3.2, 1.4, 0.5); ctx.fill();
  ctx.fillStyle = '#4a90c4';
  rr(ctx, -11 - sw - 1.6, -4, 3.2, 1.4, 0.5); ctx.fill();
  ctx.fillStyle = '#e8a13a';
  poly(ctx, [{ x: 12, y: 6 }, { x: 26, y: 6 }, { x: 26, y: -10 }], '#e8a13a');
  ctx.fillStyle = '#d8d2c0';
  poly(ctx, [{ x: 12, y: 6 }, { x: 15, y: 6 }, { x: 26, y: -10 }], '#efe9d6');
  circle(ctx, -2, 20, 2.6, '#e04f4f');
  circle(ctx, 24, 18, 2.2, '#4a90c4');
}

/* ============ materials, production, orders, currencies ============ */
const MATS = {
  wood: { n: 'خشب', col: '#a8834e' },
  steel: { n: 'حديد', col: '#8a949c' },
  plastic: { n: 'بلاستيك', col: '#4f8fb0' },
  crops: { n: 'محاصيل', col: '#7fae52' },
  stone: { n: 'حجر', col: '#9a958c' },
  food: { n: 'أكل', col: '#d9822b' },
  clothes: { n: 'هدوم', col: '#7a5aa8' },
  furniture: { n: 'أثاث', col: '#8a5a3a' }
};
const RAW_KEYS = ['wood', 'steel', 'plastic', 'crops', 'stone'];
const GOOD_KEYS = ['food', 'clothes', 'furniture'];
const RECIPES = {
  bakery: { from: 'crops', to: 'food' },
  cafe: { from: 'crops', to: 'food' },
  market: { from: 'plastic', to: 'clothes' },
  kiosk: { from: 'plastic', to: 'clothes' },
  furnshow: { from: 'wood', to: 'furniture' }
};
const MAT_CAP = 25;
function matCount(k) { return (state.inv && state.inv[k]) || 0; }
function addMat(k, n) {
  state.inv = state.inv || {};
  state.inv[k] = Math.max(0, Math.min(MAT_CAP, (state.inv[k] || 0) + n));
  return state.inv[k];
}
function hasMats(need) {
  for (const k in need) if (matCount(k) < need[k]) return false;
  return true;
}
function takeMats(need) {
  for (const k in need) addMat(k, -need[k]);
}
function matLine(need) {
  const out = [];
  for (const k in need) out.push(MATS[k].n + ' ' + need[k]);
  return out.join(' · ');
}
function producers() {
  let raw = 0, shop = 0;
  for (let i = 0; i < state.tiles.length; i++) {
    const t = state.tiles[i];
    if (!t || !isAnchor(t, i % GRID, (i / GRID) | 0)) continue;
    const d = DEFS[t.t];
    if (d.raw) raw++;
    if (d.shop) shop++;
  }
  return { raw: raw, shop: shop };
}
function producerList() {
  const out = [];
  for (let i = 0; i < state.tiles.length; i++) {
    const t = state.tiles[i];
    if (!t || !isAnchor(t, i % GRID, (i / GRID) | 0)) continue;
    const d = DEFS[t.t];
    if (!d || !d.raw) continue;
    if (underBuild(t)) continue;
    out.push({ tile: t, mat: typeof d.raw === 'string' ? d.raw : 'steel' });
  }
  return out;
}
function shopList2() {
  const out = [];
  for (let i = 0; i < state.tiles.length; i++) {
    const t = state.tiles[i];
    if (!t || !isAnchor(t, i % GRID, (i / GRID) | 0)) continue;
    const d = DEFS[t.t];
    if (!d || !d.shop) continue;
    if (underBuild(t)) continue;
    const r = RECIPES[t.t] || null;
    out.push({ tile: t, rec: r });
  }
  return out;
}
function prodWeather() {
  const r = WX.rain || 0;
  if (r > 0.55) return 1.45;
  if (r > 0.12) return 1.22;
  return 1;
}
function produceTick(dt) {
  if (state.prodT === undefined) state.prodT = 20;
  state.prodT -= dt;
  if (state.prodT > 0) return;
  const pr = producers();
  const polSpeed = (state.pol && state.pol.industry) ? 0.8 : 1;
  state.prodT = (pr.raw + pr.shop > 0 ? 18 : 30) * prodWeather() * polSpeed;
  if (!pr.raw && !pr.shop) return;
  state.cyc = ((state.cyc | 0) + 1) % 2;
  // every producer building makes its own material
  const plist = producerList();
  for (let i = 0; i < plist.length; i++) addMat(plist[i].mat, 1);
  // shops turn their raw material into a finished good
  if (state.cyc === 0) {
    const shops = shopList2();
    for (let i = 0; i < shops.length; i++) {
      const s = shops[i];
      if (!s.rec) continue;
      if (matCount(s.rec.from) <= 0) continue;
      addMat(s.rec.from, -1);
      addMat(s.rec.to, 1);
      spawnDelivery(s.tile, s.rec.from, s.rec.to);
    }
  }
  if (ordersOpen) renderOrders();
  if (typeof refreshMatChip === 'function') refreshMatChip();
}
function shopList() {
  const shops = [], srcs = [];
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const t = tileAt(x, y);
    if (!t || !isAnchor(t, x, y)) continue;
    const d = DEFS[t.t];
    if (!d) continue;
    if (d.shop) shops.push(t);
    if (d.raw) srcs.push(t);
  }
  return { shops: shops, srcs: srcs };
}
function doorRoadTile(b) {
  if (!b) return null;
  const sz = sizeOf(b);
  const cands = [];
  for (let i = 0; i < sz; i++) {
    cands.push([b.ax + sz, b.ay + i], [b.ax - 1, b.ay + i], [b.ax + i, b.ay + sz], [b.ax + i, b.ay - 1]);
  }
  for (let i = 0; i < cands.length; i++) {
    const t = tileAt(cands[i][0], cands[i][1]);
    if (t && t.t === 'road') return { x: cands[i][0], y: cands[i][1] };
  }
  return null;
}
function spawnDelivery(shopTile, cargo, good) {
  if (!VEH || !VEH.cars) return null;
  if (VEH.cars.length > 34) return null;
  if (VEH.cars.filter(v => v.deliv).length >= 3) return null;
  const L = shopList();
  if (!L.shops.length || !L.srcs.length) return null;
  const shop = shopTile || L.shops[(Math.random() * L.shops.length) | 0];
  let src = null;
  for (const s of L.srcs) {
    const d = DEFS[s.t];
    if (d && cargo && d.raw === cargo) { src = s; break; }
  }
  if (!src) src = L.srcs[(Math.random() * L.srcs.length) | 0];
  const a = doorRoadTile(src), b = doorRoadTile(shop);
  if (!a || !b) return null;
  const path = bfsPath(a.x, a.y, b.x, b.y);
  if (!path || !path.length) return null;
  const v = newVeh('truck', a.x, a.y);
  v.state = 'deliver';
  v.hidden = false;
  v.fx = a.x; v.fy = a.y; v.gx = a.x; v.gy = a.y;
  v.ox = 0; v.oy = 0; v.pox = 0; v.poy = 0;
  v.p = 0;
  v.path = path;
  const n0 = v.path.shift();
  aim(v, n0.x, n0.y);
  v.cargo = cargo || RAW_KEYS[(Math.random() * RAW_KEYS.length) | 0];
  v.good = good || GOOD_KEYS[(Math.random() * GOOD_KEYS.length) | 0];
  v.deliv = true;
  v.shopTile = shop;
  v.srcRoad = a;
  v.empty = false;
  VEH.cars.push(v);
  return v;
}

function newOrder() {
  const kinds = [];
  const pool = RAW_KEYS.concat(GOOD_KEYS);
  const n = 1 + ((Math.random() * 2) | 0);
  while (kinds.length < n) {
    const k = pool[(Math.random() * pool.length) | 0];
    if (kinds.indexOf(k) < 0) kinds.push(k);
  }
  const need = {};
  let total = 0;
  for (const k of kinds) {
    const q = 1 + ((Math.random() * 3) | 0);
    need[k] = q;
    total += q;
  }
  const good = kinds.some(k => GOOD_KEYS.indexOf(k) >= 0);
  const coins = Math.round(total * (good ? 130 : 85) + 120);
  return { need: need, coins: coins, keys: Math.random() < 0.55 ? 1 : 0, gems: Math.random() < 0.18 ? 1 : 0 };
}
function seedOrders(force) {
  state.orders = state.orders || [];
  if (force) state.orders = [];
  while (state.orders.length < 3) state.orders.push(newOrder());
  if (state.orders.length > 3) state.orders.length = 3;
}
function deliverOrder(i) {
  const o = state.orders[i];
  if (!o) return false;
  if (!hasMats(o.need)) { toast('مش معاك اللي مطلوب', 'bad'); return false; }
  takeMats(o.need);
  state.coins += o.coins;
  state.earned += o.coins;
  if (o.keys) state.keys = (state.keys | 0) + o.keys;
  if (o.gems) state.gems = (state.gems | 0) + o.gems;
  state.done = (state.done | 0) + 1;
  let plat = 0;
  if (state.done % 4 === 0) { state.plat = (state.plat | 0) + 1; plat = 1; }
  state.orders[i] = newOrder();
  recompute(); refreshHud(); save();
  if (ordersOpen) renderOrders();
  toast('اتسلّمت الشحنة — +' + fmt(o.coins) + ' عملة' + (o.keys ? ' و+' + o.keys + ' مفتاح' : '') + (o.gems ? ' و+' + o.gems + ' جوهرة' : '') + (plat ? ' ومفتاح بلاتيني' : ''), 'good');
  beep(680, 0.1, 'triangle', 0.05);
  return true;
}

/* ============ palettes, ground, decor, policies ============ */
const ramp = c => [c, shade(c, -0.08), shade(c, -0.17), shade(c, -0.26)];
const PALETTES = [
  { n: 'بيج', wall: ['#f0e8d9', '#f6e9d6', '#e9eef3', '#f4e0d8', '#eef0e2'], roof: ['#dd8259', '#94a1ad', '#c86a4c', '#b98a5e', '#8fa9b8'] },
  { n: 'أبيض', wall: ['#fbfbf7', '#f4f6f8', '#eef1f4', '#f8f5ee', '#f2f4f0'], roof: ['#8f9aa6', '#7f8b98', '#9aa3ac', '#6f7a86', '#8b959e'] },
  { n: 'طيني', wall: ['#e8d3b8', '#e2c9a8', '#eddcc4', '#dcc3a2', '#e6d0b2'], roof: ['#b5764a', '#a9693f', '#c07f4f', '#9c6038', '#b07a52'] },
  { n: 'بحري', wall: ['#dbe9f2', '#cfe2ee', '#e6f0f6', '#d4e6f0', '#e0eef5'], roof: ['#5f8fb0', '#4f7f9e', '#6b9ab8', '#456f8c', '#5a87a6'] },
  { n: 'صحراوي', wall: ['#f3e2c4', '#efd9b4', '#f7e8cf', '#e9d0a6', '#f1dcbe'], roof: ['#c9a05a', '#b98f4f', '#d4ac68', '#a8803f', '#c49a55'] },
  { n: 'أخضر', wall: ['#e3ecdd', '#d9e6d0', '#eaf1e4', '#cfdec6', '#dfe9d8'], roof: ['#5f8f5f', '#517f51', '#6b9a6b', '#476f47', '#578757'] },
  { n: 'رمادي', wall: ['#eceff2', '#e3e7ec', '#f2f5f7', '#dbe0e6', '#e8ecf0'], roof: ['#6b7280', '#5c6370', '#7a818e', '#4f5560', '#656c78'] },
  { n: 'خوخي', wall: ['#f6e2e0', '#f2d7d4', '#faeae8', '#ecd0cc', '#f4ddda'], roof: ['#c07a7a', '#b06a6a', '#cc8a8a', '#9c5c5c', '#b57474'] }
];
const ROAD_COLS = [
  { n: 'أسفلت', main: '#4b525b', edge: '#77808a' },
  { n: 'أزرق', main: '#47525f', edge: '#77828e' },
  { n: 'دافئ', main: '#57504a', edge: '#857a70' },
  { n: 'غامق', main: '#3d434b', edge: '#6a737c' },
  { n: 'أخضر', main: '#465350', edge: '#76837f' }
];
const PAVE_COLS = [
  { n: 'رمادي', side: '#c4c9cc' },
  { n: 'بيج', side: '#d9cfbd' },
  { n: 'طيني', side: '#cdb79c' },
  { n: 'أبيض', side: '#e4e7e6' },
  { n: 'وردي', side: '#c9a89a' }
];
const FLAG_COLS = ['#2f9e6b', '#c4453a', '#2f5f9e', '#c9a94e', '#7a5aa8', '#2f3945'];
const GROUND = {
  g_grass: { n: 'نجيلة', col: '#a2d07a', cost: 8 },
  g_dark: { n: 'نجيلة غامقة', col: '#8fbe6b', cost: 8 },
  g_sand: { n: 'رمل', col: '#e6d5a8', cost: 10 },
  g_pave: { n: 'رصيف', col: '#cfc9bd', cost: 10 },
  g_plaza: { n: 'بلاط', col: '#e2d6b8', cost: 12 },
  g_water: { n: 'مياه', col: '#7fc4e8', cost: 14 },
  g_rock: { n: 'صخر', col: '#b3b0a6', cost: 12 },
  g_soil: { n: 'تراب', col: '#b98f68', cost: 8 }
};
function applyTheme() {
  const P = PALETTES[state.pal | 0] || PALETTES[0];
  HOUSE_WALL.length = 0;
  for (let i = 0; i < P.wall.length; i++) HOUSE_WALL.push(P.wall[i]);
  HOUSE_ROOF.length = 0;
  for (let i = 0; i < P.roof.length; i++) HOUSE_ROOF.push(ramp(P.roof[i]));
  dirty = true; needsDraw = true;
}
let gDirty = false;
function paintGround(x, y, gid) {
  const g = GROUND[gid];
  if (!g || !inBounds(x, y)) return false;
  if (lockedAt(x, y)) { toast('الأرض دي لسه مقفولة — افتحها من «توسّع»', 'bad'); return false; }
  const i = idx(x, y);
  if (state.ground[i] === gid) return false;
  if (state.coins < g.cost) { toast('فلوسك مش كفاية', 'bad'); return false; }
  state.coins -= g.cost;
  state.ground[i] = gid;
  gDirty = true; needsDraw = true;
  refreshHud(); save();
  return true;
}

/* ---------- decor art ---------- */
function drawLampPost(ctx) {
  diamond(ctx, 0.01, '#b9c4ae');
  ctx.fillStyle = '#6b7580';
  ctx.fillRect(-1.1, -34, 2.2, 34);
  ctx.fillStyle = '#59626b';
  rr(ctx, -3.2, -37, 6.4, 3.4, 1.2); ctx.fill();
  circle(ctx, 0, -35, 2.2, '#ffe9a8');
  if (NIGHT > 0.1) { ctx.globalAlpha = 0.35 * NIGHT; circle(ctx, 0, -34, 7, '#ffe9a8'); ctx.globalAlpha = 1; }
}
function drawBench(ctx) {
  diamond(ctx, 0.01, '#b9c4ae');
  ctx.fillStyle = '#8a6a44';
  rr(ctx, -10, -7, 20, 3.4, 1); ctx.fill();
  rr(ctx, -10, -12, 20, 2.6, 1); ctx.fill();
  ctx.fillStyle = '#5f6a72';
  ctx.fillRect(-8, -3.6, 1.6, 4); ctx.fillRect(6.4, -3.6, 1.6, 4);
}
function drawFountain(ctx) {
  diamond(ctx, 0.01, '#c9d1c3');
  circle(ctx, 0, 0, 15, '#d8d2c2');
  circle(ctx, 0, 0, 12.6, '#7fc4e8');
  circle(ctx, 0, -1, 8, '#9ad4ee');
  ctx.fillStyle = '#cfd6d8'; ctx.fillRect(-1.4, -18, 2.8, 14);
  circle(ctx, 0, -19, 2.6, '#e2e9ec');
  const t = time * 2;
  ctx.globalAlpha = 0.6;
  for (let i = 0; i < 5; i++) {
    const a = t + i * 1.26;
    circle(ctx, Math.cos(a) * 7, -6 - Math.abs(Math.sin(a)) * 8, 1.6, '#e8f7ff');
  }
  ctx.globalAlpha = 1;
}
function drawStatue(ctx) {
  diamond(ctx, 0.01, '#c9d1c3');
  drawBox(ctx, -0.16, -0.16, 0.16, 0.16, 7, '#cfd6d8');
  const c = '#b9c3c9';
  ctx.fillStyle = c;
  rr(ctx, -3, -26, 6, 13, 2.4); ctx.fill();
  circle(ctx, 0, -29, 3.6, c);
  ctx.fillStyle = '#9aa6ae';
  ctx.fillRect(-4.4, -22, 1.6, 7); ctx.fillRect(2.8, -22, 1.6, 7);
}
function drawFlagPole(ctx) {
  diamond(ctx, 0.01, '#b9c4ae');
  ctx.fillStyle = '#9aa6ae'; ctx.fillRect(-1, -44, 2, 44);
  flag(ctx, 0, -40, 17, FLAG_COLS[state.flagCol | 0] || FLAG_COLS[0]);
  circle(ctx, 0, -45, 2, '#c9a94e');
}
function drawBillboard(ctx) {
  diamond(ctx, 0.01, '#c9c4b6');
  ctx.fillStyle = '#6b7580';
  ctx.fillRect(-9, -26, 2, 26); ctx.fillRect(7, -26, 2, 26);
  ctx.fillStyle = '#f3efe2';
  rr(ctx, -13, -44, 26, 19, 1.6); ctx.fill();
  ctx.fillStyle = '#c4453a';
  rr(ctx, -11, -42, 22, 6, 1); ctx.fill();
  ctx.fillStyle = '#2f5f9e';
  rr(ctx, -11, -34, 13, 3.4, 1); ctx.fill();
  ctx.fillStyle = '#8a9aa2';
  rr(ctx, -11, -29, 18, 2.4, 1); ctx.fill();
}
function drawShelter(ctx) {
  diamond(ctx, 0.01, '#c4c9c4');
  ctx.fillStyle = '#8a949c';
  ctx.fillRect(-13, -24, 1.8, 24); ctx.fillRect(11, -24, 1.8, 24);
  ctx.fillStyle = '#3f6fa5';
  rr(ctx, -16, -27, 32, 4.2, 1.2); ctx.fill();
  ctx.fillStyle = 'rgba(190,220,235,.55)';
  rr(ctx, -14, -24, 26, 14, 1); ctx.fill();
  ctx.fillStyle = '#8a6a44';
  rr(ctx, -9, -9, 18, 2.6, 1); ctx.fill();
}
function drawBin(ctx) {
  diamond(ctx, 0.01, '#b9c4ae');
  ctx.fillStyle = '#4f6b52';
  rr(ctx, -3.4, -8, 6.8, 8, 1.4); ctx.fill();
  ctx.fillStyle = '#3d5640';
  rr(ctx, -3.9, -9.6, 7.8, 2, 0.8); ctx.fill();
}
function drawFlowerbed(ctx) {
  diamond(ctx, 0.01, '#b9c4ae');
  ctx.fillStyle = '#8a6a44';
  rr(ctx, -13, -6, 26, 8, 2); ctx.fill();
  const cols = ['#e8637a', '#f0b23c', '#c4553f', '#d95f9c'];
  for (let i = 0; i < 7; i++) circle(ctx, -10 + i * 3.4, -7 - (i % 2) * 2, 1.8, cols[i % 4]);
}
function drawKiosk(ctx) {
  diamond(ctx, 0.01, '#c9c4b6');
  const p = drawBox(ctx, -0.17, -0.17, 0.17, 0.17, 11, '#e8dcc0');
  winGrid(ctx, p.D, p.C, 11, { rows: 1, cols: 2, v0: .2, v1: .8, fill: '#8fc0dd' });
  ctx.fillStyle = '#c4453a';
  rr(ctx, -12, -15, 24, 4, 1.2); ctx.fill();
  ctx.fillStyle = '#f3efe2';
  for (let i = 0; i < 4; i++) ctx.fillRect(-11 + i * 6, -15, 3, 4);
}
function drawTreeOak(ctx) {
  diamond(ctx, 0.01, '#a8cf84');
  tree(ctx, 0, -2, 1.05, '#3f8f45');
}
function drawTreePalm(ctx) {
  diamond(ctx, 0.01, '#bcd49a');
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(-1.4, -30, 2.8, 30);
  ctx.strokeStyle = '#3f8f45'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i - 2.5) * 0.5;
    ctx.beginPath();
    ctx.moveTo(0, -30);
    ctx.quadraticCurveTo(Math.cos(a) * 10, -36 + Math.sin(a) * 6, Math.cos(a) * 19, -28 + Math.sin(a) * 10);
    ctx.stroke();
  }
  circle(ctx, 0, -31, 2.4, '#8a6a44');
}
function drawTreePine(ctx) {
  diamond(ctx, 0.01, '#a8cf84');
  ctx.fillStyle = '#6b4f34';
  ctx.fillRect(-1.2, -12, 2.4, 12);
  poly(ctx, [{ x: 0, y: -44 }, { x: 11, y: -20 }, { x: -11, y: -20 }], '#2f7f4a');
  poly(ctx, [{ x: 0, y: -34 }, { x: 13, y: -12 }, { x: -13, y: -12 }], '#3a8f55');
}
function drawHedge(ctx) {
  diamond(ctx, 0.01, '#a8cf84');
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i % 2 ? '#3f8f45' : '#4a9a4d';
    rr(ctx, -14 + i * 9.6, -11, 9, 10, 3); ctx.fill();
  }
}

/* ---------- extra building art ---------- */
function drawUniversity(ctx) {
  diamond(ctx, 0.01, '#a9b9a2');
  poly(ctx, [L(-.46, .10), L(.46, .10), L(.46, .46), L(-.46, .46)], '#cfd6c0');
  const p = drawBox(ctx, -0.30, -0.30, 0.30, 0.14, 26, '#efe4c8');
  winGrid(ctx, p.D, p.C, 26, { rows: 2, cols: 4, v0: .16, v1: .84, fill: '#8fc0dd' });
  winGrid(ctx, p.B, p.C, 26, { rows: 2, cols: 3, v0: .16, v1: .84, fill: '#78abc8' });
  poly(ctx, wallQuad(p.B, p.C, 0.40, 0.60, 0, 12), '#7a5a3e');
  ctx.save(); ctx.translate(0, -26);
  drawBox(ctx, -0.30, -0.30, 0.30, 0.14, 2.6, '#d9cca6');
  ctx.restore();
  const cw = L(-0.02, -0.30);
  ctx.fillStyle = '#e6dcc0'; ctx.fillRect(cw.x - 5, cw.y - 46, 10, 46);
  circle(ctx, cw.x, cw.y - 40, 3.4, '#f6f2e6');
  ctx.strokeStyle = '#7a6a4a'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(cw.x, cw.y - 40); ctx.lineTo(cw.x, cw.y - 42); ctx.stroke();
  flag(ctx, cw.x + 4, cw.y - 48, 12, FLAG_COLS[state.flagCol | 0] || FLAG_COLS[0]);
}
function drawLibrary(ctx) {
  diamond(ctx, 0.01, '#b9c4ae');
  const p = drawBox(ctx, -0.30, -0.30, 0.30, 0.30, 19, '#f2eee0');
  for (let i = 0; i < 4; i++) {
    const u = 0.08 + i * 0.22;
    poly(ctx, wallQuad(p.D, p.C, u, u + 0.10, 0, 19), '#e2dccc');
    poly(ctx, wallQuad(p.B, p.C, u, u + 0.10, 0, 19), '#d5cfbe');
  }
  ctx.save(); ctx.translate(0, -19);
  drawBox(ctx, -0.32, -0.32, 0.32, 0.32, 3, '#dcd5c0');
  ctx.restore();
  poly(ctx, wallQuad(p.B, p.C, 0.42, 0.58, 0, 11), '#7a5a3e');
}
function drawBank(ctx) {
  diamond(ctx, 0.01, '#c4c9c4');
  const p = drawBox(ctx, -0.29, -0.29, 0.29, 0.29, 18, '#eae4d2');
  for (let i = 0; i < 4; i++) {
    const u = 0.06 + i * 0.23;
    poly(ctx, wallQuad(p.D, p.C, u, u + 0.12, 0, 18), '#ddd6c2');
    poly(ctx, wallQuad(p.B, p.C, u, u + 0.12, 0, 18), '#cec7b2');
  }
  const top = p.top;
  const cx = (top[0].x + top[2].x) / 2, cy = (top[0].y + top[2].y) / 2;
  poly(ctx, [{ x: top[3].x, y: top[3].y }, { x: top[2].x, y: top[2].y }, { x: cx, y: cy - 13 }], '#c9b878');
  poly(ctx, [top[0], top[1], { x: cx, y: cy - 13 }], '#e2d49a');
  poly(ctx, [top[0], top[1], top[2], top[3]], null, 'rgba(140,120,70,.35)', 1);
  circle(ctx, cx, cy - 9, 2.6, '#e8c96a');
}
function drawCinema(ctx) {
  diamond(ctx, 0.01, '#b9b4c4');
  const p = drawBox(ctx, -0.30, -0.30, 0.30, 0.30, 17, '#e6e2ee');
  winGrid(ctx, p.D, p.C, 17, { rows: 1, cols: 3, v0: .30, v1: .80, fill: '#8fbfd8' });
  poly(ctx, wallQuad(p.B, p.C, 0.34, 0.66, 0, 12), '#4a4658');
  ctx.fillStyle = '#c4453a';
  rr(ctx, -16, -25, 32, 6, 1.4); ctx.fill();
  for (let i = 0; i < 5; i++) circle(ctx, -12 + i * 6, -22, 1.7, '#f6f1e6');
  ctx.fillStyle = '#e8b33a';
  rr(ctx, -9, -34, 18, 7, 1.4); ctx.fill();
}
function drawHotel(ctx) {
  diamond(ctx, 0.01, '#b9c4c4');
  const p = drawBox(ctx, -0.28, -0.28, 0.28, 0.28, 40, '#e8eef2');
  for (let f = 1; f <= 5; f++) {
    poly(ctx, wallQuad(p.D, p.C, 0.04, 0.96, f * 8 - 1.2, f * 8), 'rgba(255,255,255,.28)');
  }
  winGrid(ctx, p.D, p.C, 40, { rows: 6, cols: 3, v0: .10, v1: .96, fill: '#8fc0dd' });
  winGrid(ctx, p.B, p.C, 40, { rows: 6, cols: 2, v0: .10, v1: .96, fill: '#7aaec9' });
  poly(ctx, wallQuad(p.B, p.C, 0.40, 0.60, 0, 12), '#5f7f96');
  ctx.fillStyle = '#e8b33a';
  rr(ctx, -8, -48, 16, 6, 1.4); ctx.fill();
}
function drawMarket(ctx) {
  diamond(ctx, 0.01, '#c9c4b0');
  const stalls = [[-0.24, 0.16, '#c4453a'], [0.10, 0.16, '#2f8f5b'], [-0.06, -0.18, '#2f5f9e']];
  for (let k = 0; k < stalls.length; k++) {
    const q = L(stalls[k][0], stalls[k][1]), col = stalls[k][2];
    ctx.fillStyle = '#8a6a44';
    ctx.fillRect(q.x - 11, q.y - 14, 1.8, 14); ctx.fillRect(q.x + 9, q.y - 14, 1.8, 14);
    ctx.fillStyle = col;
    rr(ctx, q.x - 13, q.y - 17, 26, 5, 1.2); ctx.fill();
    ctx.fillStyle = '#f3efe2';
    for (let i = 0; i < 4; i++) ctx.fillRect(q.x - 12 + i * 6.4, q.y - 17, 3, 5);
    ctx.fillStyle = '#a8834e';
    rr(ctx, q.x - 11, q.y - 9, 22, 4, 1); ctx.fill();
  }
}
function drawBakery(ctx) {
  diamond(ctx, 0.01, '#c4bfae');
  const p = drawBox(ctx, -0.22, -0.22, 0.22, 0.22, 14, '#f2e6d2');
  winGrid(ctx, p.B, p.C, 14, { rows: 1, cols: 2, v0: .30, v1: .78, fill: '#e8c88a' });
  poly(ctx, wallQuad(p.B, p.C, 0.36, 0.64, 0, 11), '#8a5a3b');
  ctx.fillStyle = '#c4453a';
  rr(ctx, -11, -17, 22, 3.4, 1); ctx.fill();
  ctx.fillStyle = '#9aa6ae';
  ctx.fillRect(4, -30, 3.4, 12);
  ctx.globalAlpha = 0.25;
  for (let i = 0; i < 3; i++) circle(ctx, 6 + Math.sin(time + i) * 2, -34 - i * 4, 3 - i * 0.6, '#e8eef2');
  ctx.globalAlpha = 1;
}
function drawParking(ctx) {
  diamond(ctx, 0.01, '#9a9a94');
  poly(ctx, [L(-.46, -.46), L(.46, -.46), L(.46, .46), L(-.46, .46)], '#4f5257');
  ctx.strokeStyle = 'rgba(240,240,230,.75)'; ctx.lineWidth = 1.4;
  for (let i = 0; i < 3; i++) {
    const a = L(-0.40 + i * 0.28, -0.40), b = L(-0.40 + i * 0.28, 0.40);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.fillStyle = '#2f5f9e';
  rr(ctx, -14, -6, 16, 8, 2); ctx.fill();
  ctx.fillStyle = '#c4453a';
  rr(ctx, 2, 4, 16, 8, 2); ctx.fill();
}
/* ---------- producers: each material has its own plant ---------- */
function drawSawmill(ctx) {
  diamond(ctx, 0.01, '#b9b09c');
  const p = drawBox(ctx, -0.34, -0.30, 0.30, 0.26, 15, '#d9c8a8');
  poly(ctx, wallQuad(p.D, p.C, 0.08, 0.92, 3, 11), '#b99a6c');
  poly(ctx, wallQuad(p.B, p.C, 0.08, 0.92, 3, 11), '#a5875c');
  gableRoof(ctx, p, 8, '#8f6b42', '#7a5a37', '#a8834e');
  ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 2.2;
  circle(ctx, -13, -4, 4.6, '#c9cfd4');
  ctx.strokeStyle = '#7f868c'; ctx.lineWidth = 1;
  circle(ctx, -13, -4, 4.6, null);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i === 1 ? '#c39a63' : '#a8834e';
    rr(ctx, 9, -3 - i * 4.4, 15, 4, 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.28)';
    circle(ctx, 24.5, -1 - i * 4.4, 1.1, 'rgba(240,228,205,.75)');
  }
}
function drawSteelMill(ctx) {
  diamond(ctx, 0.01, '#a9a9a2');
  const p = drawBox(ctx, -0.36, -0.32, 0.32, 0.28, 20, '#b9c0c6');
  poly(ctx, wallQuad(p.D, p.C, 0.06, 0.94, 3, 13), '#8d969d');
  poly(ctx, wallQuad(p.B, p.C, 0.06, 0.94, 3, 13), '#79828a');
  for (let i = 0; i < 3; i++) {
    const u = 0.10 + i * 0.30;
    poly(ctx, wallQuad(p.D, p.C, u, u + 0.18, 14, 18), '#f0a03c');
    poly(ctx, wallQuad(p.B, p.C, u, u + 0.18, 14, 18), '#d9862c');
  }
  ctx.save(); ctx.translate(0, -20);
  drawBox(ctx, -0.26, 0.06, -0.14, 0.18, 16, '#9aa2a9');
  drawBox(ctx, 0.10, 0.02, 0.20, 0.12, 12, '#a7aeb5');
  ctx.restore();
  smoke(ctx, -6, -38, time, 3, 0.6);
  smoke(ctx, 12, -34, time + 1.7, 2, 0.45);
}
function drawPlasticPlant(ctx) {
  diamond(ctx, 0.01, '#aeb6b6');
  const p = drawBox(ctx, -0.34, -0.30, 0.32, 0.26, 16, '#d3dee4');
  poly(ctx, wallQuad(p.D, p.C, 0.08, 0.92, 3, 12), '#9fc2d4');
  poly(ctx, wallQuad(p.B, p.C, 0.08, 0.92, 3, 12), '#8bb0c4');
  gableRoof(ctx, p, 7, '#7fa6bb', '#6d94a8', '#9dc0d2');
  cyl(ctx, -14, -3, 4.6, 1.9, 15, '#dfe9ee');
  cyl(ctx, -14, -3, 4.6, 1.9, 1.6, '#b9cdd8');
  cyl(ctx, 6, 4, 3.6, 1.5, 11, '#dfe9ee');
  cyl(ctx, 6, 4, 3.6, 1.5, 1.4, '#b9cdd8');
  ctx.strokeStyle = '#8fb3c6'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-9.5, -8); ctx.lineTo(-2, -6); ctx.stroke();
}
function drawFarm(ctx) {
  diamond(ctx, 0.01, '#8fbf66');
  for (let i = 0; i < 4; i++) {
    poly(ctx, [L(-.42 + i * 0.21, -.42), L(-.34 + i * 0.21, -.42), L(-.34 + i * 0.21, .42), L(-.42 + i * 0.21, .42)], '#7aab52');
  }
  const p = drawBox(ctx, 0.02, -0.30, 0.30, -0.02, 13, '#c9523f');
  poly(ctx, wallQuad(p.D, p.C, 0.10, 0.52, 0, 11), '#f2ece0');
  poly(ctx, wallQuad(p.D, p.C, 0.56, 0.92, 0, 11), '#f2ece0');
  gableRoof(ctx, p, 7, '#a13f31', '#8d3529', '#c9523f');
  ctx.fillStyle = '#e0b83c';
  for (let i = 0; i < 3; i++) rr(ctx, -22 + i * 6, 6 - i, 4, 3, 1), ctx.fill();
  ctx.fillStyle = '#6f9c4a';
  for (let i = 0; i < 3; i++) rr(ctx, -20 + i * 5, 2 - i, 3, 5, 1.2), ctx.fill();
}
function drawQuarry(ctx) {
  diamond(ctx, 0.01, '#a8a49a');
  poly(ctx, [L(-.42, -.10), L(.10, -.42), L(.42, .06), L(.10, .40), L(-.36, .30)], '#8f8b81');
  poly(ctx, [L(-.30, -.06), L(.06, -.30), L(.30, .06), L(.06, .28), L(-.26, .20)], '#7c786f');
  for (let i = 0; i < 4; i++) {
    const bx = -18 + i * 11, by = 10 - (i % 2) * 9;
    poly(ctx, [{ x: bx - 6, y: by }, { x: bx - 3, y: by - 7 }, { x: bx + 3, y: by - 6 }, { x: bx + 6, y: by }], i % 2 ? '#b6b2a8' : '#a5a196');
  }
  ctx.strokeStyle = '#6d6a62'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(14, -6); ctx.lineTo(24, -16); ctx.stroke();
  ctx.fillStyle = '#c9a24a';
  rr(ctx, 20, -20, 9, 5, 1.2); ctx.fill();
}
function drawFurnShow(ctx) {
  diamond(ctx, 0.01, '#bdb6a6');
  const p = drawBox(ctx, -0.32, -0.28, 0.32, 0.24, 14, '#efe6d4');
  poly(ctx, wallQuad(p.D, p.C, 0.06, 0.94, 2, 11), '#9fd0e8');
  poly(ctx, wallQuad(p.B, p.C, 0.06, 0.94, 2, 11), '#8cc0da');
  poly(ctx, wallQuad(p.D, p.C, 0.06, 0.94, 11, 12.4), '#c9a24a');
  poly(ctx, wallQuad(p.B, p.C, 0.06, 0.94, 11, 12.4), '#b28f3f');
  ctx.fillStyle = '#8a5a3a';
  rr(ctx, -14, -6, 12, 5, 1.6); ctx.fill();
  rr(ctx, -13, -10, 10, 4, 1.6); ctx.fill();
  ctx.fillStyle = '#a5704a';
  rr(ctx, 4, -5, 7, 4, 1.4); ctx.fill();
}
function drawTrainStation(ctx) {
  diamond(ctx, 0.01, '#c2bcae');
  poly(ctx, [L(-.48, .18), L(.48, .18), L(.48, .34), L(-.48, .34)], '#8d949a');
  poly(ctx, [L(-.48, .20), L(.48, .20), L(.48, .22), L(-.48, .22)], '#5f666c');
  const p = drawBox(ctx, -0.40, -0.40, 0.30, 0.10, 20, '#efe7d6');
  poly(ctx, wallQuad(p.D, p.C, 0.10, 0.90, 3, 12), '#a9c6d8');
  poly(ctx, wallQuad(p.B, p.C, 0.10, 0.90, 3, 12), '#96b4c8');
  gableRoof(ctx, p, 9, '#7c8c99', '#697986', '#8d9ca8');
  const c = L(0.5, 0.5);
  ctx.fillStyle = '#dfe4e6';
  rr(ctx, c.x - 30, c.y - 14, 60, 7, 2); ctx.fill();
  ctx.fillStyle = '#c2c9cd';
  for (let i = 0; i < 6; i++) ctx.fillRect(c.x - 28 + i * 10, c.y - 20, 3, 7);
  const ph = (time * 0.18) % 1;
  const tx = c.x - 34 + ph * 68;
  ctx.save();
  ctx.translate(tx, c.y - 22);
  ctx.fillStyle = 'rgba(30,45,55,.18)';
  rr(ctx, -17, 5, 34, 3, 1.5); ctx.fill();
  ctx.fillStyle = '#2f4a5c';
  rr(ctx, -17, -8, 34, 13, 3); ctx.fill();
  ctx.fillStyle = '#3f6478';
  rr(ctx, -17, -8, 34, 4.4, 2.2); ctx.fill();
  ctx.fillStyle = '#bfe3f2';
  for (let i = 0; i < 4; i++) { rr(ctx, -13 + i * 7, -5.6, 4.4, 3.6, 1); ctx.fill(); }
  ctx.fillStyle = '#e8c25a';
  rr(ctx, -19, -3, 2.4, 2.8, 0.8); ctx.fill();
  circle(ctx, -10, 6, 2.2, '#22292f');
  circle(ctx, 10, 6, 2.2, '#22292f');
  ctx.restore();
  if (NIGHT > 0.25) { ctx.globalAlpha = 0.45 * NIGHT; circle(ctx, tx, c.y - 20, 8, '#ffe9a8'); ctx.globalAlpha = 1; }
}
function drawPharmacy(ctx) {
  diamond(ctx, 0.01, '#bdb6a6');
  const p = drawBox(ctx, -0.30, -0.26, 0.30, 0.24, 13, '#eef3f2');
  poly(ctx, wallQuad(p.D, p.C, 0.10, 0.90, 2, 9), '#a9d8cd');
  poly(ctx, wallQuad(p.B, p.C, 0.10, 0.90, 2, 9), '#96c9bd');
  poly(ctx, wallQuad(p.D, p.C, 0.10, 0.90, 9, 10.4), '#3f9c78');
  poly(ctx, wallQuad(p.B, p.C, 0.10, 0.90, 9, 10.4), '#358a69');
  ctx.fillStyle = '#3f9c78';
  rr(ctx, -6, -11, 12, 4, 1); ctx.fill();
  rr(ctx, -2, -15, 4, 12, 1); ctx.fill();
}
function drawPostOffice(ctx) {
  diamond(ctx, 0.01, '#b9b4a6');
  const p = drawBox(ctx, -0.30, -0.26, 0.30, 0.24, 14, '#f2e7cd');
  poly(ctx, wallQuad(p.D, p.C, 0.08, 0.92, 2, 10), '#cbb58a');
  poly(ctx, wallQuad(p.B, p.C, 0.08, 0.92, 2, 10), '#b8a077');
  gableRoof(ctx, p, 6, '#c4553f', '#a9452f', '#d06450');
  ctx.fillStyle = '#2f5f9e';
  rr(ctx, -8, -9, 6, 4, 0.8); ctx.fill();
  ctx.fillStyle = '#f2f6fa';
  ctx.fillRect(-6.4, -8.2, 2.8, 2.4);
}
function drawCourt(ctx) {
  diamond(ctx, 0.01, '#b8b6ad');
  const p = drawBox(ctx, -0.46, -0.42, 0.42, 0.34, 22, '#efe9da');
  for (let i = 0; i < 4; i++) {
    const u = 0.08 + i * 0.22;
    poly(ctx, wallQuad(p.D, p.C, u, u + 0.10, 3, 19), '#dcd3bd');
    poly(ctx, wallQuad(p.B, p.C, u, u + 0.10, 3, 19), '#cdc4ad');
  }
  poly(ctx, p.top, '#f6f1e4');
  poly(ctx, [L(-0.46, 0.34), L(0.42, 0.34), L(0.42, 0.42), L(-0.46, 0.42)], '#e2dccb');
  const c = L(0.5, 0.5);
  ctx.fillStyle = '#d8d0b8';
  for (let i = 0; i < 3; i++) {
    const x0 = -26 + i * 18;
    ctx.fillRect(x0, c.y - 30, 9, 30);
    ctx.fillRect(x0 - 2, c.y - 33, 13, 4);
  }
  poly(ctx, [{ x: c.x - 34, y: c.y - 30 }, { x: c.x, y: c.y - 52 }, { x: c.x + 34, y: c.y - 30 }], '#e8e2d2');
  poly(ctx, [{ x: c.x - 34, y: c.y - 30 }, { x: c.x, y: c.y - 52 }, { x: c.x, y: c.y - 30 }], '#d5cdb6');
}
function drawTennis(ctx) {
  diamond(ctx, 0.01, '#7fb463');
  poly(ctx, [L(-.40, -.34), L(.40, -.34), L(.40, .34), L(-.40, .34)], '#c98f6a');
  poly(ctx, [L(-.34, -.28), L(.34, -.28), L(.34, .28), L(-.34, .28)], '#4f8f5f');
  ctx.strokeStyle = 'rgba(255,255,255,.9)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const a1 = L(-.34, -.28), a2 = L(.34, -.28), a3 = L(.34, .28), a4 = L(-.34, .28);
  ctx.moveTo(a1.x, a1.y); ctx.lineTo(a2.x, a2.y); ctx.lineTo(a3.x, a3.y); ctx.lineTo(a4.x, a4.y); ctx.closePath();
  const m1 = L(-.34, 0), m2 = L(.34, 0);
  ctx.moveTo(m1.x, m1.y); ctx.lineTo(m2.x, m2.y);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(240,244,246,.85)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  const n1 = L(-.06, -.28), n2 = L(-.06, .28), n3 = L(.06, -.28), n4 = L(.06, .28);
  ctx.moveTo(n1.x, n1.y); ctx.lineTo(n2.x, n2.y);
  ctx.moveTo(n3.x, n3.y); ctx.lineTo(n4.x, n4.y);
  ctx.stroke();
}
function drawWarehouse(ctx) {
  diamond(ctx, 0.01, '#b4b0a6');
  const p = drawBox(ctx, -0.34, -0.30, 0.34, 0.24, 16, '#cfd2d6');
  poly(ctx, wallQuad(p.B, p.C, 0.16, 0.46, 0, 13), '#8f969c');
  poly(ctx, wallQuad(p.B, p.C, 0.16, 0.46, 13, 14.2), '#7a8288');
  ctx.save(); ctx.translate(0, -16);
  drawBox(ctx, -0.34, -0.30, 0.34, 0.24, 2.4, '#b9bec4');
  ctx.restore();
  ctx.fillStyle = '#c9a15c';
  rr(ctx, 14, -9, 8, 8, 1); ctx.fill();
  rr(ctx, 20, -13, 7, 7, 1); ctx.fill();
}
function drawWaterpark(ctx) {
  diamond(ctx, 0.01, '#a8cf84');
  poly(ctx, [L(-.42, -.10), L(.42, -.10), L(.42, .42), L(-.42, .42)], '#8fd0ec');
  poly(ctx, [L(-.36, -.04), L(.36, -.04), L(.36, .36), L(-.36, .36)], '#a5dcf2');
  ctx.strokeStyle = '#e8637a'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-16, -8); ctx.quadraticCurveTo(-6, -34, 8, -14); ctx.stroke();
  ctx.strokeStyle = '#f0b23c';
  ctx.beginPath(); ctx.moveTo(14, -6); ctx.quadraticCurveTo(22, -30, 4, -18); ctx.stroke();
  ctx.fillStyle = '#f3efe2';
  rr(ctx, -20, -12, 8, 6, 1.4); ctx.fill();
  circle(ctx, 12, 8, 3, '#f6e9a8');
  circle(ctx, -8, 14, 2.4, '#e8637a');
}

function drawFerris(ctx) {
  drawBox(ctx, -0.46, -0.46, 1.46, 1.46, 2.2, '#cfd3d0', { topFill: '#e2e6e2', edge: false });
  const c = L(0.5, 0.5);
  ctx.strokeStyle = '#9aa6b2'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(c.x - 22, c.y); ctx.lineTo(c.x, c.y - 46); ctx.lineTo(c.x + 22, c.y); ctx.stroke();
  const a0 = time * 0.35;
  ctx.save();
  ctx.translate(c.x, c.y - 46);
  ctx.strokeStyle = 'rgba(200,210,220,.9)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 10; i++) {
    const a = a0 + i * Math.PI / 5;
    const px = Math.cos(a) * 26, py = Math.sin(a) * 26;
    ctx.strokeStyle = 'rgba(190,200,212,.75)';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(px, py); ctx.stroke();
    ctx.fillStyle = ['#e8637a', '#f0b23c', '#4f9fd0', '#5fbf7f'][i % 4];
    rr(ctx, px - 2.6, py + 1, 5.2, 4.6, 1.2); ctx.fill();
  }
  circle(ctx, 0, 0, 3, '#e8eef2');
  ctx.restore();
  ctx.globalAlpha = blink(time, 2.1);
  circle(ctx, c.x, c.y - 74, 2.4, '#ffe07a');
  ctx.globalAlpha = 1;
}
function drawClock(ctx) {
  drawBox(ctx, -0.46, -0.46, 1.46, 1.46, 2.2, '#d2d0c8', { topFill: '#e6e4dc', edge: false });
  const H = 58;
  const p = drawBox(ctx, 0.18, 0.18, 0.82, 0.82, H, '#efe6d2');
  winGrid(ctx, p.D, p.C, H, { rows: 3, cols: 2, v0: .05, v1: .44, fill: '#8fc0dd' });
  winGrid(ctx, p.B, p.C, H, { rows: 3, cols: 2, v0: .05, v1: .44, fill: '#7aaec9' });
  const ex = { x: p.C.x - p.D.x, y: p.C.y - p.D.y };
  const len = Math.sqrt(ex.x * ex.x + ex.y * ex.y) || 1;
  const ux = ex.x / len, uy = ex.y / len;
  const cx = p.D.x + ex.x * 0.5, cy = p.D.y + ex.y * 0.5 - (H - 16);
  const R = 10.6;
  const ring = [];
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2;
    ring.push({ x: cx + Math.cos(a) * R * ux, y: cy + Math.cos(a) * R * uy - Math.sin(a) * R });
  }
  poly(ctx, ring, '#f8f3e5');
  ctx.save();
  ctx.strokeStyle = 'rgba(120,102,66,.75)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < ring.length; i++) { const q = ring[i]; if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }
  ctx.closePath(); ctx.stroke();
  const a1 = time * 0.22, a2 = a1 * 12;
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#5d4f34';
  const hand = (a, r) => ({ x: cx + Math.cos(a) * r * ux, y: cy + Math.cos(a) * r * uy - Math.sin(a) * r });
  const h1 = hand(a1, R * 0.52), h2 = hand(a2, R * 0.82);
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(h1.x, h1.y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(h2.x, h2.y); ctx.stroke();
  ctx.restore();
  circle(ctx, cx, cy, 1.7, '#5d4f34');
  const tp = p.top;
  const mx = (tp[0].x + tp[2].x) / 2, my = (tp[0].y + tp[2].y) / 2;
  const grow = q => ({ x: mx + (q.x - mx) * 1.1, y: my + (q.y - my) * 1.1 });
  const A2 = grow(tp[0]), B2 = grow(tp[1]), C2 = grow(tp[2]), D2 = grow(tp[3]);
  const apex = { x: mx, y: my - 22 };
  poly(ctx, [D2, C2, apex], '#a8382f');
  poly(ctx, [C2, B2, apex], '#c4453a');
  poly(ctx, [A2, B2, apex], '#8e2f28');
  ctx.strokeStyle = 'rgba(60,30,26,.35)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(C2.x, C2.y); ctx.lineTo(apex.x, apex.y); ctx.stroke();
  circle(ctx, apex.x, apex.y, 2.2, '#e8c25a');
  ctx.strokeStyle = '#8d7233';
  ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(apex.x, apex.y - 1); ctx.lineTo(apex.x, apex.y - 7); ctx.stroke();
}
function drawArch(ctx) {
  drawBox(ctx, -0.46, -0.46, 1.46, 1.46, 2.2, '#d3d0c6', { topFill: '#e8e5da', edge: false });
  const c = L(0.5, 0.5);
  ctx.fillStyle = '#e8e2d2';
  rr(ctx, c.x - 34, c.y - 40, 11, 40, 1.6); ctx.fill();
  rr(ctx, c.x + 23, c.y - 40, 11, 40, 1.6); ctx.fill();
  ctx.fillStyle = '#d8d2c0';
  rr(ctx, c.x - 34, c.y - 40, 5, 40, 1.6); ctx.fill();
  rr(ctx, c.x + 23, c.y - 40, 5, 40, 1.6); ctx.fill();
  ctx.fillStyle = '#efe9da';
  rr(ctx, c.x - 40, c.y - 52, 80, 13, 2.4); ctx.fill();
  ctx.strokeStyle = 'rgba(150,140,120,.5)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(c.x - 40, c.y - 46); ctx.lineTo(c.x + 40, c.y - 46); ctx.stroke();
  ctx.fillStyle = '#c9a94e';
  rr(ctx, c.x - 12, c.y - 48, 24, 5, 1.4); ctx.fill();
  flag(ctx, c.x - 34, c.y - 52, 10, FLAG_COLS[state.flagCol | 0] || FLAG_COLS[0]);
}

/* ---------------- critters: butterflies, fireflies, flies ---------------- */
const CRIT = [];
function syncCritters() {
  const want = Math.min(14, Math.round(stats.pop / 26) + 2);
  while (CRIT.length < want) {
    CRIT.push({
      x: (Math.random() - 0.5) * 420, y: (Math.random() - 0.5) * 420,
      a: Math.random() * 6.28, sp: 0.25 + Math.random() * 0.35,
      ph: Math.random() * 6.28, kind: Math.random() < 0.72 ? 'fly' : 'butterfly',
      col: ['#f0e2a8', '#e8d27a', '#d8c46a', '#f6f0c8'][(Math.random() * 4) | 0]
    });
  }
  while (CRIT.length > want) CRIT.pop();
}
function updateCritters(dt) {
  for (let i = 0; i < CRIT.length; i++) {
    const c = CRIT[i];
    c.a += (Math.random() - 0.5) * dt * 5;
    c.x += Math.cos(c.a) * c.sp * dt * 26;
    c.y += Math.sin(c.a) * c.sp * dt * 13;
    if (c.x < VB.l + 20) c.a = 0.4;
    if (c.x > VB.r - 20) c.a = Math.PI - 0.4;
    if (c.y < VB.t + 20) c.a = 1.2;
    if (c.y > VB.b - 20) c.a = -1.2;
  }
}
function drawCritters() {
  if (!CRIT.length) return;
  const night = NIGHT > 0.45;
  const k = Math.max(0.85, Math.min(2.4, cam.z));
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (let i = 0; i < CRIT.length; i++) {
    const c = CRIT[i];
    const sx = W / 2 + (c.x - cam.x) * cam.z;
    const sy = H / 2 + (c.y - cam.y) * cam.z;
    if (sx < -30 || sx > W + 30 || sy < 90 || sy > H - 130) continue;
    const flut = Math.sin(time * 12 + c.ph);
    const bob = (10 + Math.abs(flut) * 2.5) * k;
    if (night) {
      if (c.kind === 'butterfly') continue;
      const gy = sy - bob;
      ctx.globalAlpha = 0.10 * (0.6 + 0.4 * Math.abs(flut));
      ctx.fillStyle = '#ffe9a0';
      ctx.beginPath(); ctx.arc(sx, gy, 9 * k, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.55 + 0.45 * Math.abs(flut);
      ctx.beginPath(); ctx.arc(sx, gy, 1.6 * k, 0, Math.PI * 2); ctx.fill();
    } else {
      if (c.kind === 'fly') {
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = '#3d4a52';
        ctx.beginPath(); ctx.arc(sx, sy - bob, 0.9 * k, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.4;
        ctx.fillStyle = 'rgba(235,245,255,.85)';
        ctx.beginPath(); ctx.ellipse(sx - 1.1 * k, sy - bob - 0.5, 1.2 * k, 0.65 * k, 0, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = ['#f0e2a8', '#e8637a', '#7ab8e8'][(i % 3)];
        const w = (1.7 + Math.abs(flut) * 1.7) * k;
        const wy = sy - (13 * k) - flut * 1.4;
        ctx.beginPath(); ctx.ellipse(sx - w * 0.72, wy, w, 1.5 * k, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(sx + w * 0.72, wy, w, 1.5 * k, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/* ---------------- dispatcher ---------------- */
const VAR_ART = {
  res: [[drawRes1, drawRes1b, drawRes1c], [drawRes2, drawRes2b], [drawRes3]],
  com: [[drawCom1, drawCom1b], [drawCom2], [drawCom3]],
  ind: [[drawInd1], [drawInd2], [drawInd3]]
};
const ART = {
  res: [drawRes1, drawRes2, drawRes3],
  com: [drawCom1, drawCom2, drawCom3],
  ind: [drawInd1, drawInd2, drawInd3],
  school: [drawSchool, drawSchool, drawSchool],
  clinic: [drawClinic, drawClinic, drawClinic],
  mosque: [drawMosque, drawMosque, drawMosque],
  cafe: [drawCafe, drawCafe, drawCafe],
  gas: [drawGas, drawGas, drawGas],
  playground: [drawPlayground, drawPlayground, drawPlayground],
  university: [drawUniversity, drawUniversity, drawUniversity],
  library: [drawLibrary, drawLibrary, drawLibrary],
  bank: [drawBank, drawBank, drawBank],
  cinema: [drawCinema, drawCinema, drawCinema],
  hotel: [drawHotel, drawHotel, drawHotel],
  market: [drawMarket, drawMarket, drawMarket],
  bakery: [drawBakery, drawBakery, drawBakery],
  parking: [drawParking, drawParking, drawParking],
  warehouse: [drawWarehouse, drawWarehouse, drawWarehouse],
  sawmill: [drawSawmill, drawSawmill, drawSawmill],
  steelmill: [drawSteelMill, drawSteelMill, drawSteelMill],
  plasticplant: [drawPlasticPlant, drawPlasticPlant, drawPlasticPlant],
  farm: [drawFarm, drawFarm, drawFarm],
  quarry: [drawQuarry, drawQuarry, drawQuarry],
  furnshow: [drawFurnShow, drawFurnShow, drawFurnShow],
  trainstation: [drawTrainStation, drawTrainStation, drawTrainStation],
  pharmacy: [drawPharmacy, drawPharmacy, drawPharmacy],
  postoffice: [drawPostOffice, drawPostOffice, drawPostOffice],
  court: [drawCourt, drawCourt, drawCourt],
  tennis: [drawTennis, drawTennis, drawTennis],
  waterpark: [drawWaterpark, drawWaterpark, drawWaterpark],
  lamp: [drawLampPost, drawLampPost, drawLampPost],
  bench: [drawBench, drawBench, drawBench],
  fountain: [drawFountain, drawFountain, drawFountain],
  statue: [drawStatue, drawStatue, drawStatue],
  flagpole: [drawFlagPole, drawFlagPole, drawFlagPole],
  billboard: [drawBillboard, drawBillboard, drawBillboard],
  shelter: [drawShelter, drawShelter, drawShelter],
  bin: [drawBin, drawBin, drawBin],
  flowerbed: [drawFlowerbed, drawFlowerbed, drawFlowerbed],
  kiosk: [drawKiosk, drawKiosk, drawKiosk],
  tree_oak: [drawTreeOak, drawTreeOak, drawTreeOak],
  tree_palm: [drawTreePalm, drawTreePalm, drawTreePalm],
  tree_pine: [drawTreePine, drawTreePine, drawTreePine],
  hedge: [drawHedge, drawHedge, drawHedge],
  ferris: [drawFerris, drawFerris, drawFerris],
  clocktower: [drawClock, drawClock, drawClock],
  arch: [drawArch, drawArch, drawArch],
};
function drawTileArt(ctx, tile, opt) {
  const t = tile.t, lv = Math.min(tile.lv || 0, 2);
  opt = opt || {};
  if (t === 'road') return drawRoad(ctx, opt.conn, opt.gx, opt.gy);
  if (t === 'factory') return drawFactory(ctx, tile.v || 0);
  if (ART[t] || t === 'police' || t === 'fire') drawProps(ctx, tile);
  if (t === 'tower') return drawLandmark(ctx, tile.v || 0);
  if (ART[t]) {
    const set = VAR_ART[t] && VAR_ART[t][lv];
    const vi = (((tile.ax || 0) * 5 + (tile.ay || 0) * 7) % 3 + 3) % 3;
    if (set && set.length > 1) return set[vi % set.length](ctx, tile.v || 0);
    return ART[t][lv](ctx, tile.v || 0);
  }
  if (t === 'plaza') return drawPlaza(ctx);
  if (t === 'grandpark') return drawGrandPark(ctx);
  if (t === 'stadium') return drawStadium(ctx);
  if (t === 'museum') return drawMuseum(ctx);
  if (t === 'ferris') return drawFerris(ctx);
  if (t === 'clocktower') return drawClock(ctx);
  if (t === 'arch') return drawArch(ctx);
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
  if (GROUND[type]) {
    g.save();
    g.translate(w / 2, h * 0.52);
    g.scale(w / 62, w / 62);
    poly(g, [L(-.52, -.52), L(.52, -.52), L(.52, .52), L(-.52, .52)], GROUND[type].col);
    poly(g, [L(-.52, -.52), L(.52, -.52), L(.52, .52), L(-.52, .52)], null, 'rgba(40,60,40,.28)', 1.6);
    g.restore();
    return;
  }
  const tile = { t: type, lv: lv || 0, v: 0, s: (DEFS[type] && DEFS[type].size) || 1, dir: 0 };
  const isDecor = !!(DEFS[type] && DEFS[type].cat === 'decor');
  if ((DEFS[type] && DEFS[type].size) > 1 || isDecor) {
    // big plots and small props are cropped to their own art and fitted to the
    // card, otherwise the icon looks tiny next to the 1x1 buildings.
    const S = 320;
    const off = document.createElement('canvas');
    off.width = S; off.height = S;
    const o = off.getContext('2d');
    o.save();
    o.translate(S / 2, S * (isDecor ? 0.72 : 0.62));
    const kk = S / (isDecor ? 116 : 132);
    o.scale(kk, kk);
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
      const locked = buildable && lockedAt(x, y);
      const hv = hash2(x + 40, y + 40);
      const SN = season();
      let base = buildable ? SN.grass : SN.out;
      let gid = null;
      if (buildable && state.ground) gid = state.ground[y * GRID + x];
      if (gid && GROUND[gid]) base = GROUND[gid].col;
      let col = shade(base, (hv - 0.5) * 0.055);
      if (locked) col = shade('#8d9c74', (hv - 0.5) * 0.05);
      poly(g, [W2(x, y), W2(x + 1, y), W2(x + 1, y + 1), W2(x, y + 1)], col);
      if (locked) {
        const q0 = W2(x, y), q1 = W2(x + 1, y), q2 = W2(x + 1, y + 1), q3 = W2(x, y + 1);
        g.save();
        g.beginPath();
        g.moveTo(q0.x, q0.y); g.lineTo(q1.x, q1.y); g.lineTo(q2.x, q2.y); g.lineTo(q3.x, q3.y);
        g.closePath(); g.clip();
        g.strokeStyle = 'rgba(70,84,58,.20)';
        g.lineWidth = 1.6;
        for (let k2 = -2; k2 < 4; k2++) {
          g.beginPath();
          g.moveTo(q0.x + k2 * 18, q0.y + 40);
          g.lineTo(q0.x + k2 * 18 + 40, q0.y - 4);
          g.stroke();
        }
        g.restore();
      }
      if (gid === 'g_water') {
        g.globalAlpha = 0.5;
        poly(g, [W2(x + .18, y + .18), W2(x + .82, y + .18), W2(x + .82, y + .82), W2(x + .18, y + .82)], '#a5dcf2');
        g.globalAlpha = 1;
      } else if (gid === 'g_plaza' || gid === 'g_pave') {
        g.globalAlpha = 0.35;
        g.strokeStyle = '#8a8172'; g.lineWidth = 0.8;
        const a1 = W2(x + .5, y), a2 = W2(x + 1, y + .5), a3 = W2(x + .5, y + 1), a4 = W2(x, y + .5);
        g.beginPath(); g.moveTo(a1.x, a1.y); g.lineTo(a2.x, a2.y); g.lineTo(a3.x, a3.y); g.lineTo(a4.x, a4.y); g.closePath(); g.stroke();
        g.globalAlpha = 1;
      }
      if (hv > 0.86 && !gid) {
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

const PAR = [];
function burst(gx, gy, n, col) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 0.4 + Math.random() * 1.1;
    PAR.push({ x: gx, y: gy, vx: Math.cos(a) * sp * 0.1, vy: -Math.abs(Math.sin(a)) * sp * 0.2 - 0.08,
               life: 1, col: col || '#e2cfa6' });
  }
}
function updatePar(dt) {
  for (let i = PAR.length - 1; i >= 0; i--) {
    const q = PAR[i];
    q.x += q.vx * dt * 3; q.y += q.vy * dt * 3;
    q.vy += dt * 0.8;
    q.life -= dt * 0.85;
    if (q.life <= 0) PAR.splice(i, 1);
  }
}
function drawPar() {
  if (!PAR.length) return;
  for (const q of PAR) {
    const wx = (q.x - q.y) * TW / 2, wy = (q.x + q.y) * TH / 2;
    ctx.globalAlpha = Math.max(0, q.life) * 0.85;
    circle(ctx, wx, wy, 1.9 * q.life + 0.5, q.col);
  }
  ctx.globalAlpha = 1;
}
function drawCrane(ctx, sz, prog, gx, gy) {
  const h = (sz > 1 ? 58 : 44);
  const bx = sz > 1 ? 0.44 : 0.40, by = sz > 1 ? 0.44 : 0.40;
  const base = L(bx, by);
  const sway = Math.sin(time * 1.1 + (gx || 0) * 0.7) * 0.06;
  const top = { x: base.x + sway * 10, y: base.y - h };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#d8a53c';
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  ctx.strokeStyle = 'rgba(140,104,32,.55)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 4; i++) {
    const f = i / 5;
    const mx = base.x + (top.x - base.x) * f, my = base.y + (top.y - base.y) * f;
    ctx.beginPath(); ctx.moveTo(mx - 3.2, my); ctx.lineTo(mx + 3.2, my); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mx - 3.2, my); ctx.lineTo(mx + 3.2, my + 5); ctx.stroke();
  }
  const jl = sz > 1 ? 34 : 26;
  const jibY = top.y + 3;
  ctx.strokeStyle = '#e0ad42';
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(top.x - jl * 0.38, jibY); ctx.lineTo(top.x + jl, jibY); ctx.stroke();
  ctx.strokeStyle = 'rgba(140,104,32,.45)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(top.x, top.y - 5); ctx.lineTo(top.x + jl, jibY); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(top.x, top.y - 5); ctx.lineTo(top.x - jl * 0.38, jibY); ctx.stroke();
  ctx.fillStyle = '#8d9298';
  rr(ctx, top.x - jl * 0.38 - 4, jibY - 2.5, 7, 6, 1.4); ctx.fill();
  const hx = top.x + jl * 0.62;
  const drop = (h - 12) * (1 - Math.min(1, Math.max(0, prog)));
  ctx.strokeStyle = 'rgba(60,70,80,.55)';
  ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.moveTo(hx, jibY); ctx.lineTo(hx, jibY + drop); ctx.stroke();
  ctx.fillStyle = '#c9a24a';
  rr(ctx, hx - 3.4, jibY + drop, 6.8, 4.4, 1); ctx.fill();
  ctx.restore();
}

function drawScaffold(ctx, sz, age) {
  const h = (sz > 1 ? 44 : 30);
  const pts = [L(-0.42, -0.42), L(0.42, -0.42), L(0.42, 0.42), L(-0.42, 0.42)];
  ctx.strokeStyle = 'rgba(214,160,70,.5)';
  ctx.lineWidth = 1.1;
  for (const q of pts) { ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x, q.y - h); ctx.stroke(); }
  for (let i = 1; i <= 2; i++) {
    const yy = -h * i / 3;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y + yy); ctx.lineTo(pts[1].x, pts[1].y + yy);
    ctx.lineTo(pts[2].x, pts[2].y + yy); ctx.lineTo(pts[3].x, pts[3].y + yy);
    ctx.closePath(); ctx.stroke();
  }
  const w = 24, yb = -h - 13;
  ctx.fillStyle = 'rgba(18,32,42,.45)';
  rr(ctx, -w / 2, yb, w, 3.6, 1.8); ctx.fill();
  ctx.fillStyle = '#5cc78d';
  rr(ctx, -w / 2, yb, w * Math.min(1, Math.max(0.04, age)), 3.6, 1.8); ctx.fill();
}
const RING_TREES = [];
(function () {
  for (let i = 0; i < 14; i++) {
    const side = i % 4, k = 1.5 + ((i * 3.7) % 17);
    let gx, gy;
    if (side === 0) { gx = -1.3; gy = k; }
    else if (side === 1) { gx = 20.3; gy = k; }
    else if (side === 2) { gx = k; gy = -1.3; }
    else { gx = k; gy = 20.3; }
    RING_TREES.push({ gx, gy, s: 0.5 + ((i * 7) % 5) * 0.07, ph: i * 1.3 });
  }
})();
function drawRingTrees() {
  for (const t of RING_TREES) {
    const q = L(t.gx, t.gy);
    const sway = Math.sin(time * 1.15 + t.ph) * 1.7;
    ctx.fillStyle = 'rgba(24,50,30,.16)';
    ctx.beginPath(); ctx.ellipse(q.x + 3, q.y + 1.5, 7 * t.s, 3 * t.s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7b5a3c';
    ctx.fillRect(q.x - 1.4 * t.s, q.y - 7 * t.s, 2.8 * t.s, 7 * t.s);
    const hue = '#4f9d52';
    circle(ctx, q.x + sway, q.y - 12 * t.s, 7.6 * t.s, hue);
    circle(ctx, q.x - 3.6 * t.s + sway, q.y - 14.5 * t.s, 5.6 * t.s, shade(hue, 0.14));
    circle(ctx, q.x + 3.4 * t.s + sway, q.y - 10.5 * t.s, 5 * t.s, shade(hue, 0.05));
    circle(ctx, q.x - t.s + sway, q.y - 17 * t.s, 3.6 * t.s, shade(hue, 0.26));
  }
}
const SKYLINE = [];
(function () {
  let seed = 7;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  let x = -1000;
  while (x < 1000) {
    const w = 24 + rnd() * 46;
    SKYLINE.push({ x, w, h: 22 + rnd() * 84, win: rnd() > 0.4, seed: rnd() });
    x += w + 7 + rnd() * 20;
  }
})();
function drawSkyline() {
  const sk = skyAt(dayT);
  const base = NIGHT > 0.3 ? mixCol(sk.mid, '#0a1226', 0.5) : mixCol(sk.mid, '#7f93ab', 0.42);
  ctx.save();
  if (state.land & 32) {
    const pk = [[-560, 96], [-350, 136], [-140, 104], [80, 150], [310, 112], [540, 88]];
    ctx.globalAlpha = 0.62 + NIGHT * 0.18;
    ctx.fillStyle = NIGHT > 0.3 ? '#38476a' : '#a3b3c4';
    for (let i = 0; i < pk.length; i++) {
      const px = pk[i][0], ph = pk[i][1];
      ctx.beginPath();
      ctx.moveTo(px - 150, -2);
      ctx.lineTo(px, -2 - ph);
      ctx.lineTo(px + 150, -2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = NIGHT > 0.3 ? 'rgba(206,218,240,.30)' : 'rgba(255,255,255,.82)';
    for (let i = 0; i < pk.length; i++) {
      const px = pk[i][0], ph = pk[i][1];
      ctx.beginPath();
      ctx.moveTo(px - 45, -2 - ph * 0.70);
      ctx.lineTo(px, -2 - ph);
      ctx.lineTo(px + 45, -2 - ph * 0.70);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  ctx.globalAlpha = 0.5 + NIGHT * 0.25;
  for (const b of SKYLINE) {
    ctx.fillStyle = base;
    ctx.fillRect(b.x, -8 - b.h, b.w, b.h + 10);
  }
  if (NIGHT > 0.25) {
    ctx.globalAlpha = 0.55 * NIGHT;
    ctx.fillStyle = '#ffd28a';
    for (const b of SKYLINE) {
      if (!b.win) continue;
      const cols = Math.max(1, Math.floor(b.w / 9));
      const rows = Math.max(1, Math.floor(b.h / 12));
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        if (((i * 7 + j * 13 + (b.seed * 100)) | 0) % 3 === 0) continue;
        ctx.fillRect(b.x + 3 + i * 9, -8 - b.h + 6 + j * 12, 2.2, 2.6);
      }
    }
  }
  ctx.restore();
}
function drawBirds() {
  if (NIGHT > 0.45) return;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.strokeStyle = 'rgba(38,58,80,.34)';
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const ph = time * 0.045 + i * 0.33;
    const x = ((ph % 1) * 1.25 - 0.12) * W;
    const y = 108 + i * 30 + Math.sin(time * 0.8 + i * 2) * 5;
    const f = Math.sin(time * 8 + i * 2.2) * 2.6;
    ctx.beginPath();
    ctx.moveTo(x - 4.5, y + f); ctx.lineTo(x, y); ctx.lineTo(x + 4.5, y + f);
    ctx.stroke();
  }
  ctx.restore();
}
function applyWorld() {
  ctx.translate(W / 2, H / 2);
  ctx.scale(cam.z, cam.z);
  ctx.translate(-cam.x, -cam.y);
}
function lightState(x, y) {
  const ph = (time / 14 + hash2(x * 3 + 1, y * 5 + 2) * 0.28) % 1;
  if (ph < 0.42) return { x: 2, y: 0 };
  if (ph < 0.48) return { x: 1, y: 0 };
  if (ph < 0.90) return { x: 0, y: 2 };
  if (ph < 0.96) return { x: 0, y: 1 };
  return { x: 0, y: 0 };
}
function drawTrafficLight(x, y, p) {
  const st = lightState(x, y);
  const a = L(0.40, -0.40);
  const bx = a.x, by = a.y;
  ctx.save();
  ctx.strokeStyle = '#4c5560';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by - 16); ctx.stroke();
  ctx.fillStyle = '#39424b';
  rr(ctx, bx - 2.4, by - 25, 4.8, 11, 1.6);
  ctx.fill();
  const lamps = [['#ff4a3d', st.x === 2 || st.y === 2], ['#ffc247', st.x === 1 || st.y === 1], ['#49d07a', st.x === 0 && st.y === 0]];
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = lamps[i][1] ? lamps[i][0] : 'rgba(30,40,50,.55)';
    circle(ctx, bx, by - 23 + i * 3.2, 1.5);
    ctx.fill();
  }
  ctx.restore();
  if (NIGHT > 0.15) {
    const on = lamps[0][1] ? '#ff5a4a' : lamps[2][1] ? '#49d07a' : '#ffc247';
    LIGHTS.push({ x: p.x + bx, y: p.y + by - 20, r: 13, a: 0.5 });
  }
}
function drawLamp(x, y, p) {
  if (((x * 3 + y * 7) % 6) !== 0) return;
  const a = L(0.34, 0.34);
  ctx.save();
  ctx.strokeStyle = '#5c656f';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x, a.y - 17); ctx.stroke();
  ctx.fillStyle = '#6d7681';
  ctx.beginPath(); ctx.ellipse(a.x + 1.7, a.y - 17.7, 3.2, 1.9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = NIGHT > 0.15 ? '#ffe6b0' : '#ccd4dc';
  ctx.beginPath(); ctx.ellipse(a.x + 1.7, a.y - 16.7, 2.2, 1.25, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  if (NIGHT > 0.15 && LIGHTS.length < 380) LIGHTS.push({ x: p.x + a.x + 1.7, y: p.y + a.y - 15, r: 27, a: 0.5 });
}
function netNodes() {
  const isP = netView === 1;
  const hubs = [], cons = [];
  for (let i = 0; i < state.tiles.length; i++) {
    const t = state.tiles[i];
    if (!t) continue;
    const x = i % GRID, y = (i / GRID) | 0;
    if (!isAnchor(t, x, y)) continue;
    const d = DEFS[t.t];
    const p = tileWorld(x + 0.5, y + 0.5);
    if (isP ? d.supplyPower : d.supplyWater) { hubs.push(p); continue; }
    const need = isP ? (d.power || (d.levels && d.levels[0].power)) : (d.water || (d.levels && d.levels[0].water));
    if (need) cons.push(p);
  }
  return { hubs: hubs, cons: cons };
}

function drawNetView() {
  if (!netView) return;
  const isP = netView === 1;
  const col = isP ? '255,198,60' : '90,185,255';
  const use = isP ? stats.powerUse : stats.waterUse;
  const sup = isP ? stats.powerSupply : stats.waterSupply;
  const ratio = use > 0 ? Math.min(1, sup / use) : 1;
  const N = netNodes(), hubs = N.hubs, cons = N.cons;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < hubs.length; i++) {
    const h = hubs[i];
    const g = ctx.createRadialGradient(h.x, h.y, 2, h.x, h.y, TW * 1.45);
    g.addColorStop(0, 'rgba(' + col + ',.40)');
    g.addColorStop(0.55, 'rgba(' + col + ',.15)');
    g.addColorStop(1, 'rgba(' + col + ',0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(h.x, h.y, TW * 1.45, TH * 1.45, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (hubs.length) {
    ctx.setLineDash([5, 6]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(' + col + ',' + (ratio >= 0.999 ? 0.52 : 0.34) + ')';
    for (let i = 0; i < cons.length; i++) {
      const c = cons[i];
      let best = hubs[0], bd = 1e12;
      for (let j = 0; j < hubs.length; j++) {
        const h = hubs[j];
        const d2 = (h.x - c.x) * (h.x - c.x) + (h.y - c.y) * (h.y - c.y);
        if (d2 < bd) { bd = d2; best = h; }
      }
      ctx.beginPath();
      ctx.moveTo(best.x, best.y - 6);
      ctx.quadraticCurveTo((best.x + c.x) / 2, (best.y + c.y) / 2 - 10, c.x, c.y - 4);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  const okCol = ratio >= 0.999 ? '46,168,110' : (ratio >= 0.6 ? '224,160,44' : '214,74,62');
  for (let i = 0; i < cons.length; i++) {
    const c = cons[i];
    ctx.beginPath();
    ctx.arc(c.x, c.y - 4, 4.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(' + okCol + ',.95)';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(255,255,255,.92)';
    ctx.stroke();
  }
  for (let i = 0; i < hubs.length; i++) {
    const h = hubs[i];
    ctx.beginPath();
    ctx.arc(h.x, h.y - 11, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgb(' + col + ')';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(h.x, h.y - 11, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.fill();
  }
  ctx.restore();
}

function drawNetLegend() {
  if (!netView) return;
  const isP = netView === 1;
  const use = isP ? stats.powerUse : stats.waterUse;
  const sup = isP ? stats.powerSupply : stats.waterSupply;
  const ratio = use > 0 ? Math.min(1, sup / use) : 1;
  const bad = ratio < 0.999;
  const label = (isP ? '\u0634\u0628\u0643\u0629 \u0627\u0644\u0643\u0647\u0631\u0628\u0627\u0621' : '\u0634\u0628\u0643\u0629 \u0627\u0644\u0645\u064a\u0627\u0647') + '  ' + Math.round(sup) + ' / ' + Math.round(use);
  const sub = bad
    ? (isP ? '\u0646\u0627\u0642\u0635 \u2014 \u0627\u0628\u0646\u0650 \u0645\u062d\u0637\u0629 \u0643\u0647\u0631\u0628\u0627\u0621' : '\u0646\u0627\u0642\u0635 \u2014 \u0627\u0628\u0646\u0650 \u0628\u0631\u062c \u0645\u064a\u0627\u0647')
    : '\u0643\u0644 \u0627\u0644\u0645\u0628\u0627\u0646\u064a \u0645\u062a\u0635\u0644\u0629';
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.font = 'bold 13px system-ui,-apple-system,sans-serif';
  const w1 = ctx.measureText(label).width;
  ctx.font = '11px system-ui,-apple-system,sans-serif';
  const w2 = ctx.measureText(sub).width;
  const w = Math.max(w1, w2) + 40;
  const x = (W - w) / 2, y = Math.max(96, H - 214), h = 46;
  ctx.fillStyle = 'rgba(14,26,36,.84)';
  rr(ctx, x, y, w, h, 15);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.10)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + w - 15, y + 15, 5, 0, Math.PI * 2);
  ctx.fillStyle = bad ? '#e0663f' : '#4fbf87';
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'ltr';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px system-ui,-apple-system,sans-serif';
  ctx.fillText(label, x + w / 2 - 8, y + 15);
  ctx.fillStyle = 'rgba(255,255,255,.74)';
  ctx.font = '11px system-ui,-apple-system,sans-serif';
  ctx.fillText(sub, x + w / 2, y + 33);
  ctx.restore();
}

function drawHaze() {
  const hz = Math.min(1, (stats.pollution || 0) / 2.2);
  if (hz < 0.12) return;
  ctx.save();
  applyWorld();
  for (const it of drawList) {
    const d = DEFS[it.t.t];
    if (!d || !d.pollute) continue;
    if (underBuild(it.t)) continue;
    const p = tileWorld(it.x + 0.5, it.y + 0.5);
    if (p.x < VB.l || p.x > VB.r || p.y < VB.t || p.y > VB.b) continue;
    const r = (d.pollute * 9 + 12);
    const gr = ctx.createRadialGradient(p.x, p.y - 8, 2, p.x, p.y - 8, r);
    gr.addColorStop(0, 'rgba(120,110,96,' + (0.20 * hz).toFixed(3) + ')');
    gr.addColorStop(1, 'rgba(120,110,96,0)');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.arc(p.x, p.y - 8, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

let miniT = 0;
function drawMini() {
  const cv = $('mini');
  if (!cv) return;
  const c2 = cv.getContext('2d');
  const N = GRID, cell = cv.width / N;
  c2.clearRect(0, 0, cv.width, cv.height);
  const SN = season();
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let col;
    if (lockedAt(x, y)) col = '#5b6455';
    else {
      const t = state.tiles[y * N + x];
      if (!t) col = SN.grass;
      else if (t.t === 'road') col = '#7c848a';
      else if (t.t === 'res') col = '#7fc27a';
      else if (t.t === 'com') col = '#6f9fd0';
      else if (t.t === 'ind') col = '#b08a5a';
      else if (t.t === 'svc') col = '#d06a5a';
      else if (DEFS[t.t] && DEFS[t.t].cat === 'fun') col = '#a87ad0';
      else col = '#8fbe6b';
    }
    c2.fillStyle = col;
    c2.fillRect(x * cell, y * cell, cell + 0.4, cell + 0.4);
  }
  for (const inc of INC.list) {
    if (inc.done) continue;
    c2.fillStyle = '#ff4a3d';
    c2.fillRect(inc.x * cell - 1, inc.y * cell - 1, cell + 2, cell + 2);
  }
  const vw = W / cam.z, vh = H / cam.z;
  c2.strokeStyle = 'rgba(255,255,255,.95)';
  c2.lineWidth = 1.6;
  const x0 = ((cam.x - vw / 2) / (GRID * TW / 2) + 0.5) * cv.width;
  const y0 = ((cam.y - vh / 2) / (GRID * TH / 2) + 0.5) * cv.height;
  c2.strokeRect(x0, y0, vw / (GRID * TW / 2) * cv.width, vh / (GRID * TH / 2) * cv.height);
  const se = $('miniSeason');
  if (se) se.textContent = SN.n;
}

function drawSeasonWash() {
  const w = season().wash;
  if (!w) return;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = w;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function drawNightWash() {
  if (NIGHT < 0.02 && GOLD < 0.03) return;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (NIGHT > 0.02) {
    const gr = ctx.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, 'rgba(12,20,50,' + (0.40 * NIGHT).toFixed(3) + ')');
    gr.addColorStop(0.45, 'rgba(10,17,44,' + (0.54 * NIGHT).toFixed(3) + ')');
    gr.addColorStop(1, 'rgba(8,14,38,' + (0.68 * NIGHT).toFixed(3) + ')');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
  }
  if (GOLD > 0.03) {
    const g2 = ctx.createLinearGradient(0, 0, 0, H);
    g2.addColorStop(0, 'rgba(255,150,80,' + (0.16 * GOLD).toFixed(3) + ')');
    g2.addColorStop(1, 'rgba(255,120,60,' + (0.03 * GOLD).toFixed(3) + ')');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}
function drawLights() {
  if (NIGHT < 0.05 || !LIGHTS.length) return;
  if (!GLOW) GLOW = makeGlow();
  ctx.save();
  applyWorld();
  ctx.globalCompositeOperation = 'lighter';
  const cap = Math.min(LIGHTS.length, 400);
  for (let i = 0; i < cap; i++) {
    const L2 = LIGHTS[i];
    if (L2.x < VB.l || L2.x > VB.r || L2.y < VB.t || L2.y > VB.b) continue;
    const a = L2.a * NIGHT;
    if (a < 0.03) continue;
    ctx.globalAlpha = a;
    ctx.drawImage(GLOW, L2.x - L2.r, L2.y - L2.r, L2.r * 2, L2.r * 2);
  }
  ctx.restore();
}
function drawBubbles() {
  if (cam.z < 0.5) return;
  const items = [];
  for (const it of drawList) {
    const t = it.t;
    if (!t || t.t === 'road') continue;
    const d = defOf(t);
    if (!d) continue;
    let txt = '', kind = '';
    const left2 = buildLeft(t);
    if (left2 > 0) {
      const mm = Math.floor(left2 / 60000), ss = Math.floor((left2 % 60000) / 1000);
      txt = mm + ':' + (ss < 10 ? '0' + ss : ss);
      kind = 'bld';
    } else if (d.raw || d.shop) {
      const left = Math.max(0, state.prodT || 0);
      if (left > 0.4) {
        const m2 = Math.floor(left / 60), s2 = Math.floor(left % 60);
        txt = m2 + ':' + (s2 < 10 ? '0' + s2 : s2); kind = 'time';
      }
    } else if (d.levels && (t.lv | 0) < d.levels.length - 1) {
      const nx = d.levels[(t.lv | 0) + 1];
      if ((state.coins | 0) >= (nx.cost | 0) && hasMats(nx.mat || {})) { txt = '\u2191'; kind = 'up'; }
    }
    if (!txt) continue;
    const p = tileWorld(it.x + 0.5, it.y + 0.5);
    const sx = W / 2 + (p.x - cam.x) * cam.z;
    const sy = H / 2 + (p.y - cam.y) * cam.z - (it.sz > 1 ? 70 : 48) * cam.z - 4;
    if (sx < -40 || sx > W + 40 || sy < 96 || sy > H - 150) continue;
    items.push({ sx: sx, sy: sy, txt: txt, kind: kind });
  }
  if (!items.length) return;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cxs = W / 2, cys = H / 2;
  items.sort((a, b) => ((a.sx - cxs) * (a.sx - cxs) + (a.sy - cys) * (a.sy - cys)) - ((b.sx - cxs) * (b.sx - cxs) + (b.sy - cys) * (b.sy - cys)));
  const list = items.slice(0, 8);
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    const up = b.kind === 'up';
    const bl = b.kind === 'bld';
    const w = up ? 20 : (bl ? 46 : 42), h = up ? 20 : 20;
    ctx.save();
    ctx.translate(b.sx, b.sy);
    if (up) ctx.scale(1 + Math.sin(time * 4) * 0.07, 1 + Math.sin(time * 4) * 0.07);
    ctx.fillStyle = up ? 'rgba(56,166,105,.96)' : (bl ? 'rgba(226,164,52,.97)' : 'rgba(255,255,255,.96)');
    rr(ctx, -w / 2, -h / 2, w, h, h / 2); ctx.fill();
    ctx.fillStyle = (up || bl) ? '#ffffff' : '#33454f';
    ctx.font = (up ? '800 12px ' : '800 11px ') + 'system-ui,-apple-system,sans-serif';
    ctx.fillText(b.txt, 0, up ? 1 : 0.5);
    ctx.restore();
  }
  ctx.restore();
}

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  applyWorld();
  if (shake > 0.05) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  drawSkyline();
  if (G.cv) ctx.drawImage(G.cv, G.x0, G.y0, G.w, G.h);
  drawRingTrees();

  const el0 = Math.sin(dayT * Math.PI * 2);
  const shk = 0.5 + 0.95 * Math.max(0, 1 - Math.abs(el0));
  SH.x = 6.4 * shk; SH.y = 3.7 * shk;
  const pad = 110;
  const l = cam.x - W / (2 * cam.z) - pad, r = cam.x + W / (2 * cam.z) + pad;
  const tp = cam.y - H / (2 * cam.z) - pad, bt = cam.y + H / (2 * cam.z) + pad;
  VB.l = l; VB.r = r; VB.t = tp; VB.b = bt;
  LIGHTS.length = 0;
  LIT_ART = true;
  if (dirty) rebuildList();

  for (const it of drawList) {
    const p = tileWorld(it.x + 0.5, it.y + 0.5);
    if (p.x < l || p.x > r || p.y < tp || p.y > bt) continue;
    if (it.t.t === 'road' || it.t.t === 'park') continue;
    const k2 = it.sz > 1 ? it.sz : 1;
    ctx.save();
    ctx.translate(p.x + SH.x * k2, p.y + SH.y * k2);
    poly(ctx, [L(-.46 * k2, -.46 * k2), L(.46 * k2, -.46 * k2), L(.46 * k2, .46 * k2), L(-.46 * k2, .46 * k2)], 'rgba(26,52,34,.15)');
    poly(ctx, [L(-.34 * k2, -.34 * k2), L(.34 * k2, -.34 * k2), L(.34 * k2, .34 * k2), L(-.34 * k2, .34 * k2)], 'rgba(26,52,34,.09)');
    ctx.restore();
  }
  const vs = [];
  for (const v of VEH.cars) if (!v.hidden) vs.push(v);
  for (const v of VEH.fleet) if (!v.hidden) vs.push(v);
  for (const p2 of PED.list) vs.push(p2);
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
    ART_ORIGIN.x = p.x; ART_ORIGIN.y = p.y;
    const cLeft = buildLeft(it.t);
    const bAge = (it.t.t !== 'road' && it.t.born) ? (performance.now() - it.t.born) / 2400 : 9;
    if (cLeft > 0) {
      const prog = it.t.bd ? Math.min(1, Math.max(0, 1 - cLeft / it.t.bd)) : 0;
      if (it.t.upLv) {
        drawTileArt(ctx, it.t, { conn: 0, door: it.t.door || 0, gx: it.x, gy: it.y });
      } else {
        ctx.globalAlpha = 0.22 + 0.55 * prog;
        drawTileArt(ctx, it.t, { conn: 0, door: it.t.door || 0, gx: it.x, gy: it.y });
        ctx.globalAlpha = 1;
      }
      drawScaffold(ctx, it.sz, prog);
      drawCrane(ctx, it.sz, prog, it.x, it.y);
    } else if (bAge < 1) {
      ctx.globalAlpha = 0.55 + 0.45 * bAge;
      drawTileArt(ctx, it.t, { conn: it.t.t === 'road' ? roadConn(it.x, it.y) : 0, door: it.t.door || 0, gx: it.x, gy: it.y });
      ctx.globalAlpha = 1;
      drawScaffold(ctx, it.sz, bAge);
    } else {
      drawTileArt(ctx, it.t, { conn: it.t.t === 'road' ? roadConn(it.x, it.y) : 0, door: it.t.door || 0, gx: it.x, gy: it.y });
    }
    if (it.t.t === 'road') drawLamp(it.x, it.y, p);
    if (it.t.t === 'road' && roadDegree(it.x, it.y) >= 3) drawTrafficLight(it.x, it.y, p);
    if (it.t.t === 'road') drawBusStop(it.x, it.y, p);
    if (it.t.dmg) drawDamageMark(it.t, it.sz);
    if (DEFS[it.t.t] && DEFS[it.t.t].raw && !underBuild(it.t)) {
      smoke(ctx, 4, -30, time + it.x * 0.7, 2, 0.55);
      if (NIGHT > 0.2) { ctx.globalAlpha = 0.30 * NIGHT; circle(ctx, 4, -32, 2.2, '#ffb35c'); ctx.globalAlpha = 1; }
    }
    ctx.restore();
  }
  while (vi < vs.length) { drawVehicle(ctx, vs[vi]); vi++; }
  LIT_ART = false;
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
  drawNetView();
  drawIncidents();
  drawPar();
  ctx.restore();
  drawHaze();
  drawSeasonWash();
  drawNightWash();
  drawLights();
  drawCritters();
  drawBirds();
  drawBubbles();
  drawRain();
  drawNetLegend();
}

function drawDamageMark(t, sz) {
  const k = sz > 1 ? 1.35 : 1;
  ctx.save();
  ctx.fillStyle = 'rgba(30,22,18,.32)';
  ctx.beginPath();
  ctx.moveTo(-13 * k, -2); ctx.lineTo(-1 * k, -15 * k); ctx.lineTo(9 * k, -5 * k);
  ctx.lineTo(-3 * k, 5 * k); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(30,22,18,.2)';
  ctx.beginPath();
  ctx.moveTo(1 * k, -9 * k); ctx.lineTo(15 * k, -13 * k); ctx.lineTo(17 * k, -1 * k);
  ctx.lineTo(6 * k, 3 * k); ctx.closePath();
  ctx.fill();
  const by = -38 * k - Math.sin(time * 3) * 1.6;
  ctx.fillStyle = '#d98324';
  rr(ctx, -8, by - 8, 16, 16, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px system-ui,-apple-system,sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', 0, by + 0.5);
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
  if (flashT > 0) {
    ctx.fillStyle = 'rgba(226,240,255,' + (0.34 * flashV * Math.min(1, flashT * 6)).toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
  }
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
let lastPlace = null, manageOpen = false;
let goalsOpen = false, goalsT = 0;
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
    const d = defAny(t) || { name: t, cost: 0 };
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
const EXTRA = { ind: ['factory'] };
function itemsFor(c) {
  if (c === 'ground') return ['g_grass', 'g_dark', 'g_sand', 'g_pave', 'g_plaza', 'g_water', 'g_rock', 'g_soil'];
  const out = [];
  for (const k in DEFS) if (DEFS[k].cat === c) out.push(k);
  return out;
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
  if (type === 'park' || type === 'plaza') return 'بترفع السعادة';
  if (type === 'grandpark') return 'سعادة لمساحة كبيرة';
  if (type === 'museum' || type === 'stadium') return 'علامة مدينة · +' + d.income + '/د';
  if (type === 'factory') return fmt(d.jobs) + ' وظيفة · +' + d.income + '/د';
  if (type === 'tower') return '+' + d.income + '/د · سعادة كبيرة';
  if (d.crew) return 'جراج + عربية بتلف المدينة';
  if (d.safety) return 'أمان حواليها';
  if (type === 'road') return 'بيوصل كل حاجة';
  return '';
}

function renderItems() {
  const box = $('items');
  box.innerHTML = '';
  for (const type of itemsFor(cat)) {
    const d = defAny(type) || { name: type, cost: 0 };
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
  if (t.dmg) rows += statRow('الحالة', 'متضرر — محتاج إصلاح', true);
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
  } else if (d.income) {
    rows += statRow('الدخل', '+' + d.income + ' / دقيقة');
    rows += statRow('الوظايف', fmt(d.jobs || 0));
    rows += statRow('الطريق', roadAround(t.ax, t.ay, sizeOf(t)) ? 'متوصل' : 'مش متوصل', !roadAround(t.ax, t.ay, sizeOf(t)));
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
  if (t.dmg) {
    const rc = Math.round(buildCost(t.t) * 0.4);
    upBtn.classList.remove('hidden');
    upBtn.disabled = state.coins < rc;
    upBtn.textContent = 'إصلاح · ' + fmt(rc);
  } else if (d.levels && t.upLv) {
    const lf = Math.max(0, Math.ceil(buildLeft(t) / 1000));
    const mm2 = Math.floor(lf / 60), ss2 = lf % 60;
    upBtn.classList.remove('hidden');
    upBtn.textContent = 'الترقية شغالة — باقي ' + mm2 + ':' + (ss2 < 10 ? '0' + ss2 : ss2);
    upBtn.disabled = true;
  } else if (d.levels && lvl < 2) {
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
  if (tool && GROUND[tool]) { paintGround(x, y, tool); beep(360, 0.05, 'sine', 0.03); return; }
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
      if (tool === 'bulldoze' && drag.moved > 14) {
        const bt = pick(e.clientX, e.clientY);
        if (bt && tileAt(bt.x, bt.y) && (!drag.lastBull || drag.lastBull.x !== bt.x || drag.lastBull.y !== bt.y)) {
          drag.lastBull = bt;
          demolish(bt.x, bt.y);
        }
      } else if (tool && GROUND[tool] && drag.moved > 14) {
        const bt = pick(e.clientX, e.clientY);
        if (bt && (!drag.lastBull || drag.lastBull.x !== bt.x || drag.lastBull.y !== bt.y)) {
          drag.lastBull = bt;
          paintGround(bt.x, bt.y, tool);
        }
      }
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
  $('goalBtn').addEventListener('click', () => { if (goalsOpen) closeGoals(); else openGoals(); });
  $('goalsClose').addEventListener('click', closeGoals);
  $('speedBtn').addEventListener('click', () => setSpeed(gspeed === 1 ? 2 : gspeed === 2 ? 3 : gspeed === 3 ? 0 : 1));
  $('statBtn').addEventListener('click', () => { if (manageOpen) closeManage(); else openManage(); });
  $('undoBtn').addEventListener('click', undoLast);
  $('netBtn').addEventListener('click', () => {
    netView = (netView + 1) % 3;
    $('netBtn').classList.toggle('on', netView > 0);
    $('netBtn').setAttribute('data-mode', netView === 1 ? 'power' : netView === 2 ? 'water' : 'off');
    toast(netView === 1 ? '\u0634\u0628\u0643\u0629 \u0627\u0644\u0643\u0647\u0631\u0628\u0627\u0621: \u0627\u0644\u062e\u0637\u0648\u0637 \u0645\u0646 \u0627\u0644\u0645\u062d\u0637\u0629 \u0644\u0643\u0644 \u0645\u0628\u0646\u0649' :
          netView === 2 ? '\u0634\u0628\u0643\u0629 \u0627\u0644\u0645\u064a\u0627\u0647: \u0627\u0644\u062e\u0637\u0648\u0637 \u0645\u0646 \u0628\u0631\u062c \u0627\u0644\u0645\u064a\u0627\u0647 \u0644\u0643\u0644 \u0645\u0628\u0646\u0649' : '\u0642\u0641\u0644\u062a \u0639\u0631\u0636 \u0627\u0644\u0634\u0628\u0643\u0627\u062a', 'good');
    needsDraw = true;
  });
  $('manageClose').addEventListener('click', closeManage);
  $('ordBtn').addEventListener('click', function () { if (ordersOpen) closeOrders(); else openOrders(); });
  $('ordersClose').addEventListener('click', closeOrders);
  $('landClose').addEventListener('click', closeLand);
  if ($('mini')) $('mini').addEventListener('click', function (ev) {
    const cv = $('mini');
    const r2 = cv.getBoundingClientRect();
    const tx = Math.floor((ev.clientX - r2.left) / r2.width * GRID);
    const ty = Math.floor((ev.clientY - r2.top) / r2.height * GRID);
    cam.x = (tx + 0.5 - (ty + 0.5)) * TW / 2;
    cam.y = (tx + 0.5 + ty + 0.5) * TH / 2;
    beep(460, 0.05, 'sine', 0.03);
  });
  if ($('incChip')) $('incChip').addEventListener('click', function () {
    const live = INC.list.filter(function (i) { return !i.done; });
    if (!live.length) return;
    const i0 = live[0];
    cam.x = (i0.x + i0.sz / 2 - (i0.y + i0.sz / 2)) * 32;
    cam.y = (i0.x + i0.sz / 2 + i0.y + i0.sz / 2) * 16;
    if (cam.z < 1.1) cam.z = 1.2;
    beep(520, 0.06, 'sine', 0.03);
  });
  $('landBtn').addEventListener('click', () => { if (landOpen) closeLand(); else openLand(); });
  $('taxRange').addEventListener('input', e => {
    state.tax = +e.target.value;
    recompute(); refreshHud(); renderManage(); save();
  });
  $('cityNameIn').addEventListener('input', function (e) {
    state.cityName = e.target.value.slice(0, 18);
    save();
  });
  $('loanBtn').addEventListener('click', borrow);
  $('repayBtn').addEventListener('click', repay);
  $('btnShare').addEventListener('click', shareShot);
  $('tutOk').addEventListener('click', () => {
    $('tut').classList.add('hidden');
    try { localStorage.setItem('citybuilder.tut', '1'); } catch (e) {}
  });
  $('upgradeBtn').addEventListener('click', () => {
    if (!inspectTile) return;
    const tt = tileAt(inspectTile.x, inspectTile.y);
    if (tt && tt.dmg) { repairTile(tt); return; }
    upgrade(inspectTile.x, inspectTile.y);
  });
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
   SKY, INCIDENTS, GOALS
   ===================================================================== */
function updateSky(dt) {
  const prev = dayT;
  dayT = (dayT + dt / DAY_LEN) % 1;
  if (dayT < prev) newDay();
  const sk = skyAt(dayT);
  NIGHT = sk.n;
  const el = Math.sin(dayT * Math.PI * 2);
  GOLD = Math.max(0, 1 - Math.abs(el) * 3.6);
  if (time - skyT > 0.2) {
    skyT = time;
    if (!skyEl) skyEl = document.querySelector('.sky');
    if (skyEl) {
      const rn = WX.rain;
      const top = rn > 0.05 ? mixCol(sk.top, '#5b6672', rn * 0.6) : sk.top;
      const mid = rn > 0.05 ? mixCol(sk.mid, '#6b7682', rn * 0.6) : sk.mid;
      const bot = rn > 0.05 ? mixCol(sk.bot, '#7a848f', rn * 0.55) : sk.bot;
      skyEl.style.background = 'linear-gradient(180deg,' + top + ' 0%,' + mid + ' 54%,' + bot + ' 100%)';
      const st = skyEl.querySelector('.stars'), mo = skyEl.querySelector('.moon');
      if (st) st.style.opacity = (NIGHT * 0.9).toFixed(2);
      if (mo) mo.style.opacity = Math.max(0, NIGHT * 1.1 - 0.12).toFixed(2);
    }
  }
}

let shake = 0;
function quake() {
  const cands = [];
  for (let i = 0; i < state.tiles.length; i++) {
    const t = state.tiles[i];
    if (!t || t.t === 'road' || t.dmg) continue;
    if (!isAnchor(t, i % GRID, Math.floor(i / GRID))) continue;
    cands.push(t);
  }
  if (cands.length < 3) return;
  const hits = Math.min(cands.length, 2 + ((Math.random() * 3) | 0));
  for (let i = 0; i < hits && cands.length; i++) {
    const t = cands.splice((Math.random() * cands.length) | 0, 1)[0];
    if (!t || t.dmg) continue;
    t.dmg = 1;
    t.pop = performance.now();
    burst(t.ax + sizeOf(t) / 2, t.ay + sizeOf(t) / 2, 16, '#cbb79a');
  }
  shake = 7;
  recompute(); refreshHud(); save();
  toast('زلزال! ' + hits + ' مبانٍ اتضررت — دوس عليها واصلحها', 'bad');
  buzz(120);
  beep(90, 0.5, 'sawtooth', 0.06);
}

let flashT = 0, flashV = 0;
function updateWeather(dt) {
  if (WX.rain > 0.55 && Math.random() < dt * 0.35) { flashT = 0.34; flashV = 0.5 + Math.random() * 0.5; }
  if (flashT > 0) { flashT -= dt; }
  WX.t -= dt;
  if (WX.t <= 0) {
    if (WX.target > 0) { WX.target = 0; WX.t = 55 + Math.random() * 70; }
    else { WX.target = 1; WX.t = 26 + Math.random() * 16; toast('الدنيا هتمطر — خد بالك من الطرق', 'good'); }
  }
  WX.rain += (WX.target - WX.rain) * Math.min(1, dt * 0.35);
  WX.wet = Math.max(WX.rain, (WX.wet || 0) - dt * 0.02);
  if (WX.rain < 0.004) WX.rain = 0;
}
function drawRain() {
  if (WX.rain < 0.02) return;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.strokeStyle = 'rgba(214,232,246,' + (0.42 * WX.rain).toFixed(2) + ')';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  const t0 = time * 900;
  for (let i = 0; i < 64; i++) {
    const sx = ((i * 137.5 + t0 * 0.22) % (W + 60)) - 30;
    const sy = ((i * 211.7 + t0) % (H + 80)) - 40;
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx - 5, sy + 17);
  }
  ctx.stroke();
  ctx.restore();
}

const SEASONS = [
  { n: 'الربيع', grass: '#a2d07a', out: '#8fbe6b', wash: 'rgba(140,210,120,0.05)' },
  { n: 'الصيف', grass: '#9bc96b', out: '#8bb85f', wash: 'rgba(255,200,90,0.07)' },
  { n: 'الخريف', grass: '#c2ad6a', out: '#ad9a5d', wash: 'rgba(214,140,60,0.09)' },
  { n: 'الشتاء', grass: '#b4c4a4', out: '#a2b294', wash: 'rgba(150,190,230,0.10)' }
];
function seasonIdx() { return Math.floor(((state.day || 0) % 40) / 10) % 4; }
function season() { return SEASONS[seasonIdx()]; }
function newDay() {
  const wasS = seasonIdx();
  state.day = (state.day || 0) + 1;
  if (seasonIdx() !== wasS) {
    gDirty = true;
    toast('جوّا الموسم: ' + season().n, 'good');
  }
  const chip = $('dayChip');
  if (chip) chip.textContent = DAY_NAMES[state.day % 7] + ' · يوم ' + (state.day + 1);
  if (state.day > 0 && state.day % 30 === 0) {
    const collect = Math.round(stats.income * 22);
    state.coins += collect;
    state.earned += collect;
    toast('آخر الشهر: تحصيل ضرايب +' + fmt(collect) + ' عملة', 'good');
    beep(840, 0.14, 'sine', 0.05);
    save();
  }
}

/* ---------- goals ---------- */
function crewCount() {
  let c = 0;
  for (let i = 0; i < state.tiles.length; i++) {
    const t = state.tiles[i];
    if (t && (t.t === 'fire' || t.t === 'police' || t.t === 'hospital') && isAnchor(t, i % GRID, Math.floor(i / GRID))) c++;
  }
  return Math.min(3, c);
}
const GI = {
  pop:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5c0-3.1 2.5-5.2 5.5-5.2s5.5 2.1 5.5 5.2"/><path d="M16 5.6a3 3 0 0 1 0 5.6"/></svg>',
  roads: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M6.5 21 9.5 3M17.5 21 14.5 3"/><path d="M12 5v2.2M12 11v2.2M12 17v2.2"/></svg>',
  built: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M3 20.5h18"/><path d="M5.5 20.5V10l6.5-5 6.5 5v10.5"/><path d="M10 20.5v-5h4v5"/></svg>',
  happy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.2c.9 1.4 2.1 2.1 3.5 2.1s2.6-.7 3.5-2.1"/><path d="M9 9.6h.01M15 9.6h.01" stroke-width="2.4"/></svg>',
  earn:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.6 10.2h3.1a2 2 0 0 1 0 4H9.6"/></svg>',
  crew:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M12 3.5l7 3v5.2c0 4.3-2.9 7.4-7 8.8-4.1-1.4-7-4.5-7-8.8V6.5z"/><path d="M9.2 12.2l2 2 3.6-3.9"/></svg>'
};
const GOALS = {
  pop:   { svg: GI.pop, text: n => 'وصّل سكان المدينة لـ ' + fmt(n), steps: [120, 250, 450, 800, 1400], reward: [320, 520, 800, 1200, 1800], val: () => stats.pop },
  roads: { svg: GI.roads, text: n => 'ابني ' + n + ' مربع طريق', steps: [16, 32, 52, 80], reward: [160, 300, 460, 700], val: () => state.roadsBuilt },
  built: { svg: GI.built, text: n => 'ابني ' + n + ' مبنى', steps: [8, 16, 28, 44], reward: [200, 340, 560, 820], val: () => state.builtTotal },
  happy: { svg: GI.happy, text: n => 'خلّي السعادة ' + n + '% أو أكتر', steps: [68, 76, 84, 90], reward: [260, 400, 620, 900], val: () => stats.happiness },
  earn:  { svg: GI.earn, text: n => 'اكسب ' + fmt(n) + ' عملة', steps: [1200, 2600, 5000, 9000], reward: [220, 380, 600, 950], val: () => state.earned },
  crew:  { svg: GI.crew, text: () => 'ابني مطافي وقسم شرطة ومستشفى', steps: [3], reward: [700], val: () => crewCount() }
};
function newMission(kind) {
  const g = GOALS[kind] || GOALS.pop;
  const cur = g.val();
  let i = 0;
  while (i < g.steps.length - 1 && g.steps[i] <= cur) i++;
  return { k: GOALS[kind] ? kind : 'pop', n: g.steps[i], r: g.reward[i], done: false, after: 0 };
}
function seedMissions() {
  const picks = ['pop', 'roads', 'built'];
  state.missions = picks.map(k => newMission(k));
}
function updateMissions(dt) {
  if (!state.missions || !state.missions.length) seedMissions();
  for (const m of state.missions) {
    if (m.done) { m.after = (m.after || 0) + dt; continue; }
    const g = GOALS[m.k];
    if (!g) continue;
    if (g.val() >= m.n) {
      m.done = true; m.after = 0;
      state.coins += m.r; state.earned += m.r;
      toast('مهمة خلصت: ' + g.text(m.n) + ' · +' + fmt(m.r) + ' عملة', 'good');
      beep(880, 0.12, 'sine', 0.05);
      if (goalsOpen) renderGoals();
    }
  }
  let changed = false;
  for (let i = 0; i < state.missions.length; i++) {
    const m = state.missions[i];
    if (m.done && m.after > 5) {
      const used = state.missions.map(x => x.k);
      const pool = Object.keys(GOALS).filter(k => k !== m.k && used.indexOf(k) < 0);
      state.missions[i] = newMission(pool.length ? pool[(Math.random() * pool.length) | 0] : m.k);
      changed = true;
    }
  }
  if (goalsOpen && (changed || time - goalsT > 0.8)) { goalsT = time; renderGoals(); }
}
function renderGoals() {
  const box = $('goalsList');
  if (!box) return;
  if (!state.missions || !state.missions.length) seedMissions();
  box.innerHTML = '';
  let ready = 0;
  for (const m of state.missions) {
    const g = GOALS[m.k];
    if (!g) continue;
    const cur = m.done ? m.n : g.val();
    const pct = Math.max(0, Math.min(100, Math.round(cur / m.n * 100)));
    const row = document.createElement('div');
    row.className = 'goal' + (m.done ? ' done' : '');
    row.innerHTML =
      '<span class="g-ico">' + g.svg + '</span>' +
      '<span class="g-body"><b class="g-txt">' + g.text(m.n) + '</b>' +
      '<span class="g-bar"><i style="width:' + pct + '%"></i></span></span>' +
      '<span class="g-rw">' + (m.done ? 'تم ✓' : '+' + fmt(m.r)) + '</span>';
    box.appendChild(row);
    if (!m.done) ready++;
  }
  const badge = $('goalBadge');
  if (badge) { badge.textContent = ready; badge.classList.toggle('hide', ready === 0); }
}
function syncUndo() {
  const b = $('undoBtn');
  if (b) b.disabled = !lastPlace;
}
function setSpeed(v) {
  gspeed = v;
  const t = $('speedTxt');
  if (t) t.textContent = v === 0 ? '⏸' : (v + '×');
  const b = $('speedBtn');
  if (b) b.classList.toggle('paused', v === 0);
}
function undoLast() {
  if (!lastPlace) return;
  const lp = lastPlace;
  const t = tileAt(lp.x, lp.y);
  if (!t || t.t !== lp.type) { lastPlace = null; syncUndo(); return; }
  for (const [cx, cy] of cellsOf(t)) state.tiles[idx(cx, cy)] = null;
  state.coins += lp.cost;
  if (lp.type === 'road') state.roadsBuilt--;
  else state.builtTotal--;
  lastPlace = null;
  recompute(); refreshHud(); save(); syncUndo(); syncTraffic(); syncFleet(); syncPeds();
  closeInfo();
  toast('اتلغى آخر بناء — رجعتلك ' + fmt(lp.cost) + ' عملة', 'good');
  beep(420, 0.08, 'sine', 0.04);
}
function borrow() {
  if (state.debt > 0) { toast('لسه عندك قرض — سدده الأول', 'bad'); return; }
  state.coins += 5000;
  state.debt = 5800;
  refreshHud(); save();
  if (manageOpen) renderManage();
  toast('استلمت 5,000 — هتسدد 5,800 بالتدريج', 'good');
}
function repay() {
  if (state.debt <= 0) return;
  if (state.coins < state.debt) { toast('محتاج ' + fmt(state.debt) + ' عملة للسداد', 'bad'); return; }
  state.coins -= state.debt;
  state.debt = 0;
  refreshHud(); save();
  if (manageOpen) renderManage();
  toast('اتسدد القرض بالكامل', 'good');
}
function drawChart() {
  const cv = $('chart');
  if (!cv) return;
  const g = cv.getContext('2d');
  const w = cv.width, h = cv.height;
  g.clearRect(0, 0, w, h);
  const hist = state.hist || [];
  const series = [
    { i: 0, col: '#2f9e6b', name: 'السكان', min: 1 },
    { i: 1, col: '#e9a13b', name: 'الدخل', min: 1 },
    { i: 2, col: '#3b8fd4', name: 'السعادة', min: 100, max: 100 },
    { i: 3, col: '#c9584c', name: 'التلوث', min: 100, max: 100 }
  ];
  const rowH = h / series.length;
  for (let si = 0; si < series.length; si++) {
    const sr = series[si];
    const y0 = si * rowH;
    g.fillStyle = 'rgba(20,40,55,.035)';
    g.fillRect(0, y0, w, rowH - 3);
    g.fillStyle = 'rgba(96,116,130,.85)';
    g.font = 'bold 16px system-ui,sans-serif';
    g.textAlign = 'right';
    g.fillText(sr.name, w - 6, y0 + 16);
    if (hist.length < 2) continue;
    const vals = hist.map(q => q[sr.i] || 0);
    const mx = sr.max || Math.max(10, ...vals);
    const step = w / (hist.length - 1);
    g.beginPath();
    vals.forEach((v, i) => {
      const x = i * step;
      const yy = y0 + (rowH - 6) - Math.min(1, v / mx) * (rowH - 12);
      i ? g.lineTo(x, yy) : g.moveTo(x, yy);
    });
    g.strokeStyle = sr.col;
    g.lineWidth = 2.4;
    g.stroke();
    g.fillStyle = 'rgba(60,80,95,.75)';
    g.font = 'bold 14px system-ui,sans-serif';
    g.textAlign = 'left';
    g.fillText(String(Math.round(vals[vals.length - 1])), 6, y0 + 16);
  }
  if (hist.length < 2) {
    g.fillStyle = 'rgba(96,116,130,.55)';
    g.font = '600 20px system-ui,sans-serif';
    g.textAlign = 'center';
    g.fillText('لسه مفيش بيانات كفاية', w / 2, h / 2 + 8);
  }
}
function renderManage() {
  if (!$('taxVal')) return;
  $('taxVal').textContent = state.tax + '%';
  $('taxRange').value = state.tax;
  $('taxNote').textContent = state.tax <= 6 ? 'ضرايب قليلة: دخل أقل وسعادة أعلى'
    : state.tax >= 14 ? 'ضرايب عالية: دخل أعلى بس السكان زعلانين'
    : 'معدل متوازن';
  $('debtVal').textContent = state.debt > 0 ? fmt(state.debt) + ' عليك' : 'مفيش قروض';
  $('loanBtn').disabled = state.debt > 0;
  $('repayBtn').disabled = !(state.debt > 0 && state.coins >= state.debt);
  const d = demand();
  const rows = [['سكن', d.r], ['تجاري', d.c], ['صناعي', d.i]];
  $('demandBars').innerHTML = rows.map(function (r) {
    const v = r[1];
    const w2 = Math.abs(v) * 50;
    const style = v >= 0 ? 'left:50%;width:' + w2 + '%' : 'right:50%;width:' + w2 + '%';
    const col = v >= 0 ? '#2f9e6b' : '#d1443a';
    return '<div class="dbar"><span>' + r[0] + '</span><div class="dtrack"><i style="' + style + ';background:' + col + '"></i></div></div>';
  }).join('');
  const grid = [
    ['السكان', fmt(stats.pop) + ' / ' + fmt(stats.popCap)],
    ['الدخل', '+' + fmt(stats.income) + ' / د'],
    ['الصيانة', '-' + fmt(stats.upkeep) + ' / د'],
    ['الصافي', (stats.net >= 0 ? '+' : '') + fmt(stats.net) + ' / د'],
    ['الوظايف', fmt(stats.jobs)],
    ['السعادة', stats.happiness + '%'],
    ['التلوث', Math.round(Math.min(1, stats.pollution || 0) * 100) + '%'],
    ['قيمة الأرض', landValue().toFixed(1) + '×']
  ];
  $('statGrid').innerHTML = grid.map(r => '<div class="srow"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>').join('');
  drawChart();
  $('achCount').textContent = (state.ach || []).length + '/' + ACH.length;
  const slotBox = $('slotList');
  if (slotBox) {
    slotBox.innerHTML = [1, 2, 3].map(function (sn) {
      const m = slotMeta(sn);
      const cur = sn === slot;
      const label = m ? (fmt(m.pop) + ' ساكن · ' + fmt(m.coins) + ' عملة · يوم ' + (m.day + 1)) : 'فاضي';
      return '<div class="slotrow' + (cur ? ' cur' : '') + '">' +
        '<b>مكان ' + sn + (cur ? ' (الحالي)' : '') + '</b>' +
        '<span>' + label + '</span>' +
        '<div class="slotbtns">' +
        (cur ? '' : '<button class="mbtn tiny" data-slot="' + sn + '">افتح</button>') +
        (m ? '<button class="mbtn tiny ghost" data-clear="' + sn + '">امسح</button>' : '') +
        '</div></div>';
    }).join('');
    slotBox.querySelectorAll('[data-slot]').forEach(function (b) {
      b.addEventListener('click', function () { switchSlot(+b.getAttribute('data-slot')); });
    });
    slotBox.querySelectorAll('[data-clear]').forEach(function (b) {
      b.addEventListener('click', function () { clearSlot(+b.getAttribute('data-clear')); });
    });
  }
  $('achList').innerHTML = ACH.map(a =>
    '<div class="ach' + ((state.ach || []).indexOf(a.id) >= 0 ? ' on' : '') + '">' +
    '<b>' + a.name + '</b><span>' + a.desc + '</span></div>').join('');
  renderCustom();
}
function swatchRow(box, list, cur, onPick, styleFn) {
  if (!box) return;
  box.innerHTML = '';
  list.forEach(function (item, i) {
    const b = document.createElement('button');
    b.className = 'sw' + (cur === i ? ' on' : '');
    b.title = item.n || '';
    const st = styleFn(item);
    b.style.background = st.bg;
    b.style.borderColor = st.border;
    b.addEventListener('click', function () { onPick(i); });
    box.appendChild(b);
  });
}
const POLICIES = [
  { k: 'freebus', n: 'مواصلات مجانية', d: 'سعادة +5، صيانة +14' },
  { k: 'curfew', n: 'حظر تجول', d: 'سعادة -7، صيانة -10' },
  { k: 'recycle', n: 'إعادة تدوير', d: 'تلوث أقل، صيانة +12' },
  { k: 'green', n: 'طاقة نظيفة', d: 'تلوث أقل وسعادة +3، صيانة +16' },
  { k: 'tourism', n: 'ترويج سياحي', d: 'دخل +12%، صيانة +10' },
  { k: 'night', n: 'اقتصاد ليلي', d: 'دخل أعلى بالليل' },
  { k: 'industry', n: 'دعم الصناعة', d: 'المصانع أسرع ٢٠٪، سعادة -3، صيانة +8' },
  { k: 'smoke', n: 'منع التدخين', d: 'سعادة +4، دخل -2٪' }
];
function renderCustom() {
  const nameIn = $('cityNameIn');
  if (!nameIn) return;
  nameIn.value = state.cityName || '';
  swatchRow($('palList'), PALETTES, state.pal, function (i) {
    state.pal = i; applyTheme(); recompute(); renderManage(); save();
    toast('لون المباني: ' + PALETTES[i].n, 'good');
  }, function (P) { return { bg: P.wall[0], border: P.roof[0] }; });
  swatchRow($('roadList'), ROAD_COLS, state.roadCol, function (i) {
    state.roadCol = i; needsDraw = true; renderManage(); save();
  }, function (R) { return { bg: R.main, border: R.edge }; });
  swatchRow($('paveList'), PAVE_COLS, state.paveCol, function (i) {
    state.paveCol = i; needsDraw = true; renderManage(); save();
  }, function (P) { return { bg: P.side, border: '#9aa0a2' }; });
  swatchRow($('flagList'), FLAG_COLS, state.flagCol, function (i) {
    state.flagCol = i; needsDraw = true; renderManage(); save();
  }, function (c) { return { bg: c, border: '#ffffff' }; });
  const box = $('polList');
  if (box) {
    box.innerHTML = '';
    let on = 0;
    POLICIES.forEach(function (p) {
      const active = !!(state.pol && state.pol[p.k]);
      if (active) on++;
      const row = document.createElement('button');
      row.className = 'polrow' + (active ? ' on' : '');
      row.innerHTML = '<span><b>' + p.n + '</b><i>' + p.d + '</i></span><em>' + (active ? 'شغالة' : 'مقفولة') + '</em>';
      row.addEventListener('click', function () {
        state.pol = state.pol || {};
        state.pol[p.k] = !state.pol[p.k];
        recompute(); refreshHud(); renderManage(); save();
        beep(state.pol[p.k] ? 620 : 380, 0.07, 'sine', 0.04);
      });
      box.appendChild(row);
    });
    if ($('polCount')) $('polCount').textContent = on + '/' + POLICIES.length;
  }
}
let ordersOpen = false;
function matCell(k) {
  const m = MATS[k];
  const n = matCount(k);
  return '<div class="matcell"><i style="background:' + m.col + '"></i><b>' + n + '</b><span>' + m.n + '</span></div>';
}
function renderOrders() {
  const g = $('matGrid');
  if (!g) return;
  g.innerHTML = RAW_KEYS.concat(GOOD_KEYS).map(matCell).join('');
  const pr = producers();
  if ($('matRate')) $('matRate').textContent = pr.raw + ' مصنع · ' + pr.shop + ' محل';
  if ($('matNote')) {
    const wf = prodWeather();
    const wTxt = wf > 1.4 ? ' · مطر غزير: الإنتاج أبطأ ٤٥٪' : (wf > 1.1 ? ' · مطر: الإنتاج أبطأ ٢٢٪' : '');
    const tTxt = (state.tolls | 0) ? ' · رسوم الجسر: ' + fmt(state.tolls * 2) : '';
    const cycle = (18 * prodWeather() * ((state.pol && state.pol.industry) ? 0.8 : 1));
    const rate = pr.raw ? (' · ' + pr.raw + ' مادة كل ' + Math.round(cycle) + ' ث') : '';
    $('matNote').textContent = ((pr.raw || pr.shop)
      ? 'كل دورة بتطلع مواد من المصانع، والمحلات بتحوّل المواد لمنتجات.'
      : 'ابنِ مصنع أو ورشة عشان تطلع مواد، ومحل عشان يحوّلها لمنتجات.') + rate + wTxt + tTxt;
  }
  const list = $('ordList');
  if (list) {
    list.innerHTML = (state.orders || []).map(function (o, i) {
      const ok = hasMats(o.need);
      const needs = Object.keys(o.need).map(function (k) {
        const have = matCount(k);
        const good = have >= o.need[k];
        return '<span class="need' + (good ? ' ok' : '') + '"><i style="background:' + MATS[k].col + '"></i>' +
          MATS[k].n + ' ' + have + '/' + o.need[k] + '</span>';
      }).join('');
      const rew = '+' + fmt(o.coins) + ' عملة' + (o.keys ? ' · +' + o.keys + ' مفتاح' : '') + (o.gems ? ' · +' + o.gems + ' جوهرة' : '');
      return '<div class="ordcard' + (ok ? ' ready' : '') + '">' +
        '<div class="ordtop"><b>شحنة ' + (i + 1) + '</b><span>' + rew + '</span></div>' +
        '<div class="needs">' + needs + '</div>' +
        '<button class="mbtn ordbtn" data-ord="' + i + '"' + (ok ? '' : ' disabled') + '>' +
        (ok ? 'تسليم الشحنة' : 'ناقص بضاعة') + '</button></div>';
    }).join('');
    list.querySelectorAll('[data-ord]').forEach(function (b) {
      b.addEventListener('click', function () { deliverOrder(+b.getAttribute('data-ord')); });
    });
  }
  if ($('ordCount')) $('ordCount').textContent = (state.orders || []).length;
  refreshMatChip();
}
function cityLevel() {
  const p = Math.max(0, stats.pop | 0);
  let lv = 1, need = 180, acc = 0;
  while (p >= acc + need && lv < 99) { acc += need; need = Math.round(need * 1.34); lv++; }
  return { lv: lv, prog: Math.min(1, (p - acc) / need), cur: Math.max(0, p - acc), need: need };
}
function refreshEdge() {
  const lv = cityLevel();
  const n = $('edgeLvNum'), r = $('edgeRing');
  if (n) n.textContent = lv.lv;
  if (r) r.style.background = 'conic-gradient(#3ba76a ' + Math.round(lv.prog * 360) + 'deg, rgba(20,40,60,.10) 0)';
  const st = $('edgeStoreTxt');
  if (st) {
    let used = 0;
    for (const k in (state.inv || {})) used += state.inv[k] | 0;
    st.textContent = used + '/' + (MAT_CAP * 6);
  }
}
function refreshMatChip() {
  const el = $('curLine');
  if (!el) return;
  el.innerHTML = '<i class="kdot"></i>' + (state.keys | 0) + '<i class="tdot"></i>' + (state.plat | 0) + '<i class="gdot"></i>' + (state.gems | 0);
  const ic = $('incChip');
  if (ic) {
    const live = INC.list.filter(function (i) { return !i.done; });
    if (live.length) {
      const i0 = live[0];
      const left = Math.max(0, Math.ceil(i0.dur - i0.t));
      const nm = i0.type === 'fire' ? 'حريقة' : (i0.type === 'police' ? 'بلاغ أمني' : 'حالة إسعاف');
      ic.classList.remove('hidden');
      ic.innerHTML = '<b>' + nm + '</b> · ' + (i0.veh ? 'العربية في السكة' : 'جاري التحريك') + ' · ' + left + ' ث' + (live.length > 1 ? ' (+' + (live.length - 1) + ')' : '');
    } else ic.classList.add('hidden');
  }
  const wc = $('wxChip');
  if (wc) {
    const r = WX.rain || 0;
    wc.textContent = r > 0.55 ? 'عاصفة' : (r > 0.12 ? 'مطر' : (NIGHT > 0.45 ? 'ليل صافي' : 'شمس'));
    wc.className = 'dchip ' + (r > 0.12 ? 'wet' : '');
  }
  const b = $('ordBadge');
  if (b) {
    let n = 0;
    for (const o of (state.orders || [])) if (hasMats(o.need)) n++;
    b.textContent = n;
    b.style.display = n ? '' : 'none';
  }
}
let landOpen = false;
function openLand() {
  landOpen = true;
  renderLand();
  $('land').classList.remove('hidden');
  $('dock').classList.add('up');
}
function closeLand() {
  landOpen = false;
  $('land').classList.add('hidden');
  if (!tool && !manageOpen && !goalsOpen && !ordersOpen) $('dock').classList.remove('up');
}
function renderLand() {
  const wrap = $('landList');
  if (!wrap) return;
  let open2 = 0;
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) if (!lockedAt(x, y)) open2++;
  const pct = Math.round(open2 / (GRID * GRID) * 100);
  const pe = $('landPct');
  if (pe) pe.textContent = pct + '%';
  let html = '';
  for (const pl of PLOTS) {
    const own = !!((state.land | 0) & pl.k);
    const blocked = pl.need && !((state.land | 0) & pl.need);
    const can = !own && !blocked && state.coins >= pl.price;
    html += '<div class="landcard ' + (own ? 'own' : (blocked ? 'lock' : '')) + '">' +
      '<span class="li">' + (own ? '✓' : '🔒') + '</span>' +
      '<span class="lt"><b>' + pl.n + '</b><span>' + (own ? 'مفتوحة — ابني فيها' : (blocked ? 'لازم ' + plotOf(pl.need).n + ' الأول' : fmt(pl.price) + ' عملة · ' + pl.desc)) + '</span></span>' +
      (own ? '<button class="lb" disabled>مفتوحة</button>'
           : '<button class="lb" data-plot="' + pl.k + '"' + (can ? '' : ' disabled') + '>' + (blocked ? 'مقفولة' : 'افتح') + '</button>') +
      '</div>';
  }
  wrap.innerHTML = html;
  wrap.querySelectorAll('[data-plot]').forEach(b => {
    b.addEventListener('click', () => { buyPlot(+b.getAttribute('data-plot')); });
  });
}

function openOrders() {
  ordersOpen = true;
  seedOrders();
  renderOrders();
  $('orders').classList.remove('hidden');
  $('dock').classList.add('up');
}
function closeOrders() {
  ordersOpen = false;
  $('orders').classList.add('hidden');
  if (!tool && !manageOpen && !goalsOpen) $('dock').classList.remove('up');
}
function openManage() {
  manageOpen = true;
  renderManage();
  $('manage').classList.remove('hidden');
  requestAnimationFrame(() => $('manage').classList.add('show'));
}
function closeManage() {
  manageOpen = false;
  $('manage').classList.remove('show');
  setTimeout(() => { if (!manageOpen) $('manage').classList.add('hidden'); }, 220);
}
function shareShot() {
  try {
    const tmp = document.createElement('canvas');
    tmp.width = canvas.width; tmp.height = canvas.height;
    const g = tmp.getContext('2d');
    const sk = skyAt(dayT);
    const gr = g.createLinearGradient(0, 0, 0, tmp.height);
    gr.addColorStop(0, sk.top); gr.addColorStop(0.54, sk.mid); gr.addColorStop(1, sk.bot);
    g.fillStyle = gr; g.fillRect(0, 0, tmp.width, tmp.height);
    g.drawImage(canvas, 0, 0);
    tmp.toBlob(function (b) {
      if (!b) return;
      const f = new File([b], 'madina.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        navigator.share({ files: [f], title: 'باني المدينة' }).catch(function () {});
        return;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = 'madina.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast('اتحفظت صورة المدينة', 'good');
    }, 'image/png');
  } catch (e) { toast('مش قادر آخد صورة', 'bad'); }
}
function openGoals() {
  renderGoals();
  goalsOpen = true;
  $('goals').classList.remove('hidden');
  requestAnimationFrame(() => $('goals').classList.add('show'));
}
function closeGoals() {
  goalsOpen = false;
  $('goals').classList.remove('show');
  setTimeout(() => { if (!goalsOpen) $('goals').classList.add('hidden'); }, 220);
}
function repairTile(t) {
  const cost = Math.round(buildCost(t.t) * 0.4);
  if (state.coins < cost) { toast('محتاج ' + fmt(cost) + ' عملة للإصلاح', 'bad'); return; }
  state.coins -= cost;
  t.dmg = 0;
  recompute(); refreshHud(); save();
  if (inspectTile) openInfo(inspectTile.x, inspectTile.y);
  toast('اتصلح — رجع شغال', 'good');
  beep(700, 0.1, 'sine', 0.05);
}

/* ---------- achievements ---------- */
const ACH = [
  { id: 'road1', name: 'أول طريق', desc: 'ابني أول مربع طريق', test: () => state.roadsBuilt >= 1 },
  { id: 'home1', name: 'أول بيت', desc: 'ابني أول مبنى', test: () => state.builtTotal >= 1 },
  { id: 'pop100', name: 'مئة ساكن', desc: 'وصّل السكان لـ 100', test: () => stats.pop >= 100 },
  { id: 'pop500', name: 'خمسمية ساكن', desc: 'وصّل السكان لـ 500', test: () => stats.pop >= 500 },
  { id: 'fire1', name: 'أول محطة مطافي', desc: 'ابني محطة مطافي', test: () => crewCount() >= 1 },
  { id: 'out1', name: 'إطفائي', desc: 'اطفي أول حريقة', test: () => state.firesOut >= 1 },
  { id: 'inc5', name: 'طوارئ جاهزة', desc: 'تعامل مع 5 حوادث', test: () => state.incidents >= 5 },
  { id: 'built50', name: 'مدينة كبيرة', desc: 'ابني 50 مبنى', test: () => state.builtTotal >= 50 },
  { id: 'mat50', name: 'مخزن مليان', desc: 'اجمع 50 مادة في المخزن', test: () => { let s2 = 0; for (const k of RAW_KEYS) s2 += matCount(k); return s2 >= 50; } },
  { id: 'ord5', name: 'شحنات منتظمة', desc: 'سلّم 5 شحنات', test: () => (state.done | 0) >= 5 },
  { id: 'land3', name: 'أرض جديدة', desc: 'افتح 3 قطع أرض', test: () => { const L = state.land | 0; return [1,2,4,8,16,32].filter(k => L & k).length >= 3; } },
  { id: 'plat1', name: 'مفتاح بلاتيني', desc: 'اكسب أول مفتاح بلاتيني', test: () => (state.plat | 0) >= 1 },
  { id: 'happy90', name: 'مدينة سعيدة', desc: 'خلّي السعادة 90%', test: () => stats.happiness >= 90 && stats.pop >= 50 },
  { id: 'rich', name: 'خزينة مليانة', desc: 'اجمع 50,000 عملة', test: () => state.coins >= 50000 },
  { id: 'roads100', name: 'شبكة طرق', desc: 'ابني 100 مربع طريق', test: () => state.roadsBuilt >= 100 },
  { id: 'land', name: 'علامة المدينة', desc: 'ابني برج المدينة', test: () => {
      for (let i = 0; i < state.tiles.length; i++) if (state.tiles[i] && state.tiles[i].t === 'tower') return true;
      return false;
    } }
];
function checkAch() {
  if (!state.ach) state.ach = [];
  for (const a of ACH) {
    if (state.ach.indexOf(a.id) >= 0) continue;
    let ok = false;
    try { ok = a.test(); } catch (e) { ok = false; }
    if (ok) {
      state.ach.push(a.id);
      toast('إنجاز: ' + a.name, 'good');
      beep(920, 0.12, 'sine', 0.05);
      save();
    }
  }
}
function demand() {
  const pop = stats.pop, jobs = stats.jobs;
  const com = stats.comCount || 0, ind = stats.indCount || 0;
  const dR = Math.max(-1, Math.min(1, (jobs - pop * 0.42) / 45));
  const dC = Math.max(-1, Math.min(1, (pop * 0.3 - com * 26) / 40));
  const dI = Math.max(-1, Math.min(1, (com * 18 + 24 - ind * 30) / 45));
  return { r: dR, c: dC, i: dI };
}
function landValue() {
  return stats.landValue || 1;
}

/* ---------- incidents ---------- */
const INC = { list: [], next: 34 };
const INC_META = {
  fire:    { dur: 36, reward: 90, kind: 'fire' },
  police:  { dur: 28, reward: 70, kind: 'police' },
  medical: { dur: 26, reward: 60, kind: 'ambulance' }
};
function incidentRoad(inc) {
  for (let j = 0; j < inc.sz; j++) for (let i = 0; i < inc.sz; i++) {
    const x = inc.x + i, y = inc.y + j;
    for (const d of DIRS) if (isRoad(x + d[0], y + d[1])) return { x: x + d[0], y: y + d[1] };
  }
  return null;
}
function spawnIncident() {
  const live = INC.list.filter(i => !i.done && i.state !== 'failed').length;
  if (live >= 2) return null;
  const cands = [];
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const t = tileAt(x, y);
    if (!t || !isAnchor(t, x, y)) continue;
    const d = DEFS[t.t];
    if (t.t === 'road' || d.crew || t.dmg || d.kind === 'road') continue;
    if (!roadAround(x, y, sizeOf(t))) continue;
    cands.push({ x, y, sz: sizeOf(t) });
  }
  if (!cands.length) return null;
  const types = ['fire', 'police', 'medical'].filter(k =>
    VEH.fleet.some(v => v.kind === INC_META[k].kind && v.home && !v.job));
  if (!types.length) return null;
  const type = types[(Math.random() * types.length) | 0];
  const c = cands[(Math.random() * cands.length) | 0];
  const meta = INC_META[type];
  const inc = { type, x: c.x, y: c.y, sz: c.sz, t: 0, dur: meta.dur, reward: meta.reward,
                veh: null, state: 'new', fade: 1, done: false, seed: Math.random() * 6.28 };
  INC.list.push(inc);
  toast(type === 'fire' ? 'حريقة! عربية المطافي في السكة'
      : type === 'police' ? 'بلاغ أمني — الشرطة في السكة'
      : 'حالة إسعاف — الإسعاف في السكة', 'bad');
  beep(300, 0.16, 'square', 0.05);
  buzz(30);
  return inc;
}
function resolveIncident(inc) {
  if (inc.done) return;
  inc.done = true; inc.fade = 1;
  const fast = Math.max(0, 1 - inc.t / inc.dur);
  const tip = Math.round(inc.reward * 0.5 * fast);
  inc.reward += tip;
  state.coins += inc.reward; state.earned += inc.reward;
  state.incidents = (state.incidents || 0) + 1;
  if (inc.type === 'fire') state.firesOut = (state.firesOut || 0) + 1;
  toast((inc.type === 'fire' ? 'الحريقة اطفتت' : inc.type === 'police' ? 'الأمن اتحل' : 'الحالة اتعالجت') +
        ' · +' + fmt(inc.reward) + ' عملة', 'good');
  beep(780, 0.1, 'sine', 0.05);
}
function failIncident(inc) {
  inc.done = true; inc.state = 'failed'; inc.fade = 1;
  const b = tileAt(inc.x, inc.y);
  if (b) { b.dmg = 1; b.pop = performance.now(); }
  recompute(); refreshHud(); save();
  toast(inc.type === 'fire' ? 'المبنى اتحرق — دوس عليه واعمله إصلاح' : 'المشكلة كبرت — المبنى اتضرر', 'bad');
  buzz(60);
}
function startJob(v) {
  const inc = v.job;
  if (!inc || inc.done || inc.state === 'failed') { v.job = null; return false; }
  const road = incidentRoad(inc);
  if (!road) { v.job = null; return false; }
  const cx = Math.round(v.fx), cy = Math.round(v.fy);
  if (cx === road.x && cy === road.y) {
    v.state = 'work';
    v.workT = inc.type === 'fire' ? 5.5 : 4.2;
    return true;
  }
  const path = bfsPath(cx, cy, road.x, road.y);
  if (!path || !path.length) { v.job = null; return false; }
  v.path = path;
  const nx = v.path.shift();
  aim(v, nx.x, nx.y);
  v.state = 'job';
  return true;
}
function finishJob(v) {
  const inc = v.job;
  v.job = null;
  if (inc) resolveIncident(inc);
  const road = v.home ? doorRoad(v.home.ax, v.home.ay, sizeOf(v.home), v.home.dir) : null;
  if (road && v.home) {
    const path = bfsPath(Math.round(v.fx), Math.round(v.fy), road.x, road.y);
    v.state = 'return';
    v.path = path || [];
    if (v.path.length) { const nx = v.path.shift(); aim(v, nx.x, nx.y); }
    else arrive(v);
  } else {
    v.state = 'drive'; v.steps = 8; pickNext(v, false);
  }
}
function updateIncidents(dt) {
  for (let i = INC.list.length - 1; i >= 0; i--) {
    const inc = INC.list[i];
    if (inc.done) {
      inc.fade -= dt * 0.55;
      if (inc.fade <= 0) INC.list.splice(i, 1);
      continue;
    }
    inc.t += dt;
    if (inc.t > inc.dur) { failIncident(inc); continue; }
    if (!inc.veh) {
      const need = INC_META[inc.type].kind;
      const v = VEH.fleet.find(f => f.kind === need && f.home && !f.job);
      if (v) {
        v.job = inc; inc.veh = v; inc.state = 'active';
        if (v.state === 'parked') v.wait = 0.3;
      }
    } else if (VEH.fleet.indexOf(inc.veh) < 0) {
      inc.veh = null;
    }
  }
  INC.next -= dt;
  if (INC.next <= 0) {
    INC.next = 38 + Math.random() * 26;
    spawnIncident();
  }
}
function drawIncidents() {
  if (!INC.list.length) return;
  for (const inc of INC.list) {
    const a = inc.done ? Math.max(0, inc.fade) : 1;
    if (a <= 0.02) continue;
    const p = tileWorld(inc.x + inc.sz / 2, inc.y + inc.sz / 2);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalAlpha = a;
    const pulse = 0.5 + 0.5 * Math.sin(time * 4 + inc.seed);
    const rgb = inc.type === 'fire' ? '214,64,52' : inc.type === 'police' ? '61,139,255' : '214,60,60';
    ctx.strokeStyle = 'rgba(' + rgb + ',' + (0.3 + 0.45 * pulse).toFixed(2) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const rr2 = 17 + pulse * 6;
    ctx.ellipse(0, 5, rr2, rr2 * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (inc.type === 'fire' && !inc.done) {
      smoke(ctx, 0, -26, time, inc.seed, 1.25);
      for (let i = 0; i < 6; i++) {
        const ph = (time * 2.4 + i * 1.7 + inc.seed) % 1;
        const fx = Math.sin(time * 5.2 + i * 2.1) * 7 * (1 - ph);
        const fy = -3 - ph * 26;
        const r = 5.4 * (1 - ph * 0.6);
        ctx.globalAlpha = a * (0.85 - ph * 0.45);
        circle(ctx, fx, fy, r, i % 2 ? '#ff8a2b' : '#ffd15c');
        circle(ctx, fx, fy - r * 0.3, r * 0.5, '#fff2b8');
      }
      ctx.globalAlpha = a;
    }
    if (!inc.done && inc.veh && inc.veh.state === 'work') {
      const pr2 = Math.min(1, Math.max(0, 1 - inc.veh.workT / (inc.type === 'fire' ? 5.5 : 4.2)));
      ctx.strokeStyle = 'rgba(255,255,255,.35)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, -56, 13, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#3ba76a';
      ctx.beginPath(); ctx.arc(0, -56, 13, -Math.PI / 2, -Math.PI / 2 + pr2 * Math.PI * 2); ctx.stroke();
    }
    const by = -56 - Math.sin(time * 2.4 + inc.seed) * 2.5;
    ctx.fillStyle = 'rgba(255,255,255,.96)';
    rr(ctx, -11, by - 11, 22, 22, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,35,45,.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
    if (inc.type === 'fire') {
      ctx.fillStyle = '#e5533f';
      ctx.beginPath();
      ctx.moveTo(0, by - 6.5);
      ctx.quadraticCurveTo(6, by - 1, 3.2, by + 5);
      ctx.quadraticCurveTo(0, by + 8, -3.2, by + 5);
      ctx.quadraticCurveTo(-6, by - 1, 0, by - 6.5);
      ctx.fill();
    } else if (inc.type === 'police') {
      ctx.fillStyle = '#2f5f9e';
      ctx.beginPath();
      ctx.moveTo(0, by - 7); ctx.lineTo(6, by - 4); ctx.lineTo(6, by + 1);
      ctx.quadraticCurveTo(6, by + 6, 0, by + 8);
      ctx.quadraticCurveTo(-6, by + 6, -6, by + 1);
      ctx.lineTo(-6, by - 4); ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = '#d63c3c';
      ctx.fillRect(-1.9, by - 7, 3.8, 14);
      ctx.fillRect(-7, by - 1.9, 14, 3.8);
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/* =====================================================================
   LOOP
   ===================================================================== */
let hudT = 0, pedT = 0, achT = 0, histT = 0;
let consT = 0;
function checkBuilds() {
  const now = Date.now();
  let done = 0, lastName = '';
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const t = tileAt(x, y);
    if (!t || !t.bld || t.bld > now) continue;
    if (!isAnchor(t, x, y)) continue;
    const wasUp = t.upLv;
    t.bld = 0; t.bd = 0;
    if (wasUp) { t.lv = wasUp; t.upLv = 0; }
    t.pop = performance.now();
    done++; lastName = (wasUp && DEFS[t.t] && DEFS[t.t].levels[wasUp]) ? DEFS[t.t].levels[wasUp].name : (DEFS[t.t] ? DEFS[t.t].name : '');
    burst(x + sizeOf(t) / 2, y + sizeOf(t) / 2, 16, '#e2cfa6');
  }
  if (done) {
    dirty = true;
    recompute(); refreshHud(); save();
    toast(done > 1 ? ('خلص بناء ' + done + ' مبنى') : ('خلص بناء ' + lastName), 'good');
    beep(660, 0.12, 'triangle', 0.05);
  }
}

function tick(dt) {
  if (stats.net !== 0) {
    state.coins += stats.net / 60 * dt;
    if (state.coins < 0) state.coins = 0;
    if (stats.net > 0) state.earned += stats.net / 60 * dt;
  }
  if (state.debt > 0) {
    const pay = Math.min(state.debt, 14 * dt);
    state.debt -= pay;
    state.coins -= pay;
    if (state.coins < 0) state.coins = 0;
    if (state.debt < 0.5) state.debt = 0;
  }
  hudT += dt;
  if (hudT > 0.35) { hudT = 0; refreshHud(); }
  achT += dt;
  if (achT > 2) { achT = 0; checkAch(); }
  histT += dt;
  if (histT > 4) {
    histT = 0;
    if (!state.hist) state.hist = [];
    state.hist.push([Math.round(stats.pop), Math.round(stats.income), stats.happiness, Math.round(Math.min(1, stats.pollution || 0) * 100)]);
    if (state.hist.length > 120) state.hist.shift();
  }
  miniT += dt;
  if (miniT > 0.45) { miniT = 0; drawMini(); }
  consT += dt;
  if (consT > 0.5) { consT = 0; checkBuilds(); }
  pedT += dt;
  if (pedT > 1.2) { pedT = 0; syncPeds(); }
  produceTick(dt);
}
let frameGap = 34, misT = 0, gspeed = 1, qT = 280;
function loop(ts) {
  if (gDirty) { buildGround(); gDirty = false; }
  const raw = lastT ? Math.min(0.06, (ts - lastT) / 1000) : 0.016;
  lastT = ts;
  const dt = raw * gspeed;
  time += dt;
  if (gspeed > 0) {
    tick(dt);
    updateVehicles(dt);
    updateSky(dt);
    updateWeather(dt);
    if (shake > 0) { shake = Math.max(0, shake - dt * 14); needsDraw = true; }
    qT -= dt;
    if (qT <= 0) {
      qT = 260 + Math.random() * 160;
      if (stats.pop > 70 && INC.list.length === 0) quake();
    }
    updateIncidents(dt);
    updatePar(dt);
    updateCritters(dt);
    misT += dt;
    if (misT > 0.5) { const md = misT; misT = 0; updateMissions(md); }
  }
  const busy = VEH.moving > 0 || INC.list.length > 0 || NIGHT > 0.02 || GOLD > 0.05;
  const gap = busy ? frameGap : 140;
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
const PED = { list: [] };
const LANE = 0.155;
const CAR_COLORS = ['#eef1f4', '#dde2e7', '#c9584c', '#4f7fb8', '#8794a1', '#e3bd63', '#5b8f6e', '#b8c0c7', '#e9e2d0', '#5c6b7a'];
const CAR_KINDS = ['car', 'car', 'car', 'taxi', 'van', 'truck', 'bus', 'bike', 'bike'];
const KIND = {
  car:       { len: 11.5, wid: 5.0, speed: 1.5 },
  taxi:      { len: 11.5, wid: 5.0, speed: 1.65, color: '#f0c24a' },
  van:       { len: 14.0, wid: 5.8, speed: 1.32, color: '#eef2f5', tall: 1 },
  truck:     { len: 17.5, wid: 6.2, speed: 1.12, color: '#dfe6ec', box: '#b9c6d1' },
  bus:       { len: 21.0, wid: 6.8, speed: 1.05, color: '#3f8f6f', bus: 1 },
  bike:      { len: 7.6, wid: 2.6, speed: 0.86, color: '#4f6f8c', bike: 1 },
  fire:      { len: 14.0, wid: 6.0, speed: 2.7, color: '#d24a37', stripe: '#f6efe6', siren: '#ff4a3d', em: 1 },
  police:    { len: 13.0, wid: 5.6, speed: 2.7, color: '#f2f6fa', stripe: '#2f5f9e', siren: '#3d8bff', em: 1 },
  ambulance: { len: 14.0, wid: 6.0, speed: 2.7, color: '#f7fafc', stripe: '#d63c3c', siren: '#ff4a3d', em: 1 }
};
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const PED_COLORS = ['#3f6fa5', '#a5563f', '#4f7f5c', '#7a5aa8', '#b3892f', '#3f7f8f'];
const SKIN_COLORS = ['#f2d5b6', '#e8c19a', '#d9a97a', '#c48d5e', '#a9714a', '#8a5636'];
const HAIR_COLORS = ['#2a211c', '#3b2a1e', '#5a3b26', '#1e1b19', '#6d5540', '#8a8a8e'];
const PANTS_COLORS = ['#3d4a5c', '#2f3540', '#5b4a3a', '#41485e', '#6b6f78', '#4a3f52'];
const HIJAB_COLORS = ['#6f5b8c', '#8c5b6b', '#4f6f8c', '#7a6a4f', '#5c6f5b'];
const HAT_COLORS = ['#3d4a5c', '#7a4a3a', '#4f6f5c', '#8a7a5a'];
const BAG_COLORS = ['#8a5a3a', '#3f4a5c', '#6b3a4a', '#4a5a3f'];
const UMB_COLORS = ['#c4553f', '#3f6fa5', '#4f7f5c', '#7a5aa8', '#2f3945'];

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
function roadDegree(x, y) {
  let n = 0;
  for (const d of DIRS) if (isRoad(x + d[0], y + d[1])) n++;
  return n;
}
function newVeh(kind, x, y) {
  return {
    kind, fx: x, fy: y, tx: x, ty: y, p: 1, px: x, py: y,
    speed: KIND[kind].speed, state: 'drive', steps: 0, wait: 0, home: null, job: null,
    color: CAR_COLORS[(Math.random() * CAR_COLORS.length) | 0],
    gx: x, gy: y, hidden: true, phase: Math.random() * 9, path: null,
    ox: 0, oy: 0, pox: 0, poy: 0, tox: 0, toy: 0, ang: 0, pull: 0, brake: 0
  };
}
/* point a vehicle at the next tile, keeping to the right-hand lane */
function aim(v, nx, ny, noLane) {
  v.pox = v.ox; v.poy = v.oy;
  v.tx = nx; v.ty = ny;
  if (noLane) { v.tox = 0; v.toy = 0; }
  else {
    const dx = Math.sign(nx - Math.round(v.fx));
    const dy = Math.sign(ny - Math.round(v.fy));
    v.tox = dy * LANE;
    v.toy = dx * LANE;
  }
  v.p = 0;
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
    if (roadDegree(x, y) >= 2) roads.push([x, y]);
  }
  if (!roads.length) return false;
  const [x, y] = roads[(Math.random() * roads.length) | 0];
  const kind = CAR_KINDS[(Math.random() * CAR_KINDS.length) | 0];
  const v = newVeh(kind, x, y);
  v.state = 'drive';
  v.hidden = false;
  v.steps = 999;
  pickNext(v, true);
  v.ang = Math.atan2(((v.tx - v.fx) + (v.ty - v.fy)) * TH / 2, ((v.tx - v.fx) - (v.ty - v.fy)) * TW / 2);
  VEH.cars.push(v);
  return true;
}
function rushHour() {
  return (dayT > 0.30 && dayT < 0.40) || (dayT > 0.62 && dayT < 0.74);
}
function syncTraffic() {
  const rush = rushHour();
  const late = NIGHT > 0.45;
  const density = Math.round(stats.pop / 65) + Math.round(roadCount() / 16) + (rush ? 4 : 0) - (late ? 2 : 0);
  const want = Math.max(late ? 3 : 0, Math.min(rush ? 11 : 7, density));
  if (roadCount() >= 24 && (!BUS.veh || BUS.stops.length < 2)) planBusRoute();
  const civ = VEH.cars.filter(v => !v.deliv);
  let guard = 0;
  while (civ.length < want && guard++ < 14) { if (!spawnCar()) break; }
  if (civ.length > want) {
    let drop = civ.length - want;
    VEH.cars = VEH.cars.filter(v => {
      if (drop > 0 && !v.deliv && v !== BUS.veh) { drop--; return false; }
      return true;
    });
  }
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
/* ---------- bus route ---------- */
const BUS = { stops: [], veh: null };
function busStopAt(x, y) { return BUS.stops.some(s => s.x === x && s.y === y); }
function drawBusStop(x, y, p) {
  if (!busStopAt(x, y)) return;
  const a = L(-0.34, 0.34);
  ctx.save();
  ctx.strokeStyle = '#5c656f';
  ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x, a.y - 13); ctx.stroke();
  ctx.fillStyle = '#2f6f8f';
  rr(ctx, a.x - 4, a.y - 18, 8, 5.4, 1.2);
  ctx.fill();
  ctx.fillStyle = '#eaf2f6';
  ctx.fillRect(a.x - 2.6, a.y - 16.4, 1.6, 1.6);
  ctx.fillRect(a.x + 0.6, a.y - 16.4, 1.6, 1.6);
  ctx.fillStyle = '#a9805a';
  ctx.fillRect(a.x + 5, a.y - 2.4, 7, 2.2);
  ctx.restore();
}
function planBusRoute() {
  const cand = [];
  for (let i = 0; i < state.tiles.length; i++) {
    const t = state.tiles[i];
    if (!t || t.t !== 'road') continue;
    const x = i % GRID, y = (i / GRID) | 0;
    if (roadDegree(x, y) < 2) continue;
    cand.push({ x, y });
  }
  const stops = [];
  for (const c of cand) {
    if (stops.length >= 4) break;
    if (stops.every(s => Math.abs(s.x - c.x) + Math.abs(s.y - c.y) > 5)) stops.push(c);
  }
  if (stops.length < 2) { BUS.stops = []; return; }
  BUS.stops = stops;
  if (!BUS.veh) {
    const v = newVeh('bus', stops[0].x, stops[0].y);
    v.bus = true; v.stopIdx = 0; v.state = 'buswait'; v.wait = 0.2; v.hidden = false;
    BUS.veh = v;
    VEH.cars.push(v);
  }
}
function busNext(v) {
  if (BUS.stops.length < 2) return;
  v.stopIdx = (v.stopIdx + 1) % BUS.stops.length;
  const st = BUS.stops[v.stopIdx];
  const path = bfsPath(Math.round(v.fx), Math.round(v.fy), st.x, st.y);
  if (!path || !path.length) { v.state = 'buswait'; v.wait = 0.6; return; }
  v.path = path;
  const nx = v.path.shift();
  aim(v, nx.x, nx.y);
  v.state = 'busdrive';
}

/* ---------- pedestrians ---------- */
function spawnPed() {
  const roads = [];
  for (let i = 0; i < state.tiles.length; i++) {
    const t = state.tiles[i];
    if (!t || t.t !== 'road') continue;
    const x = i % GRID, y = (i / GRID) | 0;
    if (roadDegree(x, y) >= 2) roads.push([x, y]);
  }
  if (!roads.length) return false;
  for (let tries = 0; tries < 6; tries++) {
    const [x, y] = roads[(Math.random() * roads.length) | 0];
    const d = DIRS[(Math.random() * 4) | 0];
    if (!isRoad(x + d[0], y + d[1])) continue;
    const hh = Math.random();
    PED.list.push({
      kind: '__ped', fx: x, fy: y, tx: x + d[0], ty: y + d[1], p: Math.random(),
      gx: x, gy: y, dx: d[0], dy: d[1], speed: 0.26 + Math.random() * 0.2,
      ph: Math.random() * 6.28, color: PED_COLORS[(Math.random() * PED_COLORS.length) | 0],
      skin: SKIN_COLORS[(Math.random() * SKIN_COLORS.length) | 0],
      hair: HAIR_COLORS[(Math.random() * HAIR_COLORS.length) | 0],
      pants: PANTS_COLORS[(Math.random() * PANTS_COLORS.length) | 0],
      hijab: hh < 0.32 ? (HIJAB_COLORS[(Math.random() * HIJAB_COLORS.length) | 0]) : null,
      hat: hh > 0.82 ? (HAT_COLORS[(Math.random() * HAT_COLORS.length) | 0]) : null,
      bag: Math.random() < 0.42 ? (BAG_COLORS[(Math.random() * BAG_COLORS.length) | 0]) : null,
      umb: Math.random() < 0.55,
      umbCol: UMB_COLORS[(Math.random() * UMB_COLORS.length) | 0]
    });
    return true;
  }
  return false;
}
function syncPeds() {
  const want = Math.min(9, Math.floor(stats.pop / 38));
  let guard = 0;
  while (PED.list.length < want && guard++ < 10) { if (!spawnPed()) break; }
  while (PED.list.length > want) PED.list.pop();
}
function updatePeds(dt) {
  const rush = rushHour();
  const wet = (WX.rain || 0) > 0.35;
  for (let i = PED.list.length - 1; i >= 0; i--) {
    const p = PED.list[i];
    p.p += dt * p.speed * (wet ? 1.55 : 1) * (rush ? 1.2 : 1);
    if (p.p >= 1) {
      p.fx = p.tx; p.fy = p.ty; p.p = 0;
      const opts = DIRS.filter(d => isRoad(p.fx + d[0], p.fy + d[1]) && !(d[0] === -p.dx && d[1] === -p.dy));
      if (!opts.length) { PED.list.splice(i, 1); continue; }
      const d = opts[(Math.random() * opts.length) | 0];
      p.dx = d[0]; p.dy = d[1];
      p.tx = p.fx + d[0]; p.ty = p.fy + d[1];
    }
    const off = 0.34;
    const tox = p.dy * off, toy = p.dx * off;
    if (p.sox === undefined) { p.sox = tox; p.soy = toy; }
    const k = Math.min(1, dt * 7);
    p.sox += (tox - p.sox) * k;
    p.soy += (toy - p.soy) * k;
    p.gx = p.fx + (p.tx - p.fx) * p.p + p.sox;
    p.gy = p.fy + (p.ty - p.fy) * p.p + p.soy;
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
  if (!opts.length) { aim(v, cx, cy); v.p = 1; return; }
  let pick = opts[(Math.random() * opts.length) | 0];
  const sx = cx - v.px, sy = cy - v.py;
  const straight = opts.find(d => d[0] === sx && d[1] === sy);
  if (straight && Math.random() < 0.62) pick = straight;
  v.px = cx; v.py = cy;
  aim(v, cx + pick[0], cy + pick[1]);
}
function arrive(v) {
  v.px = v.fx; v.py = v.fy;
  v.fx = v.tx; v.fy = v.ty;
  v.ox = v.tox; v.oy = v.toy;
  v.p = 0;
  if (v.state === 'leave') {
    v.state = 'drive';
    v.steps = 9 + ((Math.random() * 8) | 0);
    if (v.home) v.home.doorT = 0;
    pickNext(v, false);
  } else if (v.state === 'enter') {
    v.state = 'parked';
    v.wait = 9 + Math.random() * 12;
    v.hidden = true;
    v.ox = 0; v.oy = 0; v.pox = 0; v.poy = 0;
    if (v.home) v.home.doorT = 0;
  } else if (v.state === 'deliver') {
    if (v.path && v.path.length) { const n4 = v.path.shift(); aim(v, n4.x, n4.y); }
    else if (!v.empty && v.srcRoad) {
      const back = bfsPath(Math.round(v.fx), Math.round(v.fy), v.srcRoad.x, v.srcRoad.y);
      if (back && back.length) {
        v.state = 'unload'; v.unloadT = 1.4; v.empty = true;
      } else { v.state = 'unload'; v.unloadT = 1.4; v.empty = true; }
    } else { v.hidden = true; v.state = 'gone'; v.dead = true; }
  } else if (v.state === 'busdrive') {
    if (v.path && v.path.length) { const n3 = v.path.shift(); aim(v, n3.x, n3.y); }
    else { v.path = null; busNext(v); }
  } else if (v.state === 'job') {
    if (v.path && v.path.length) {
      const n2 = v.path.shift();
      aim(v, n2.x, n2.y);
    } else {
      v.state = 'work';
      v.workT = v.job && v.job.type === 'fire' ? 5.5 : 4.2;
      v.path = null;
    }
  } else if (v.state === 'return') {
    if (!v.path || !v.path.length) {
      v.state = 'enter';
      if (v.home) { v.home.doorT = 1; const dp = doorPos(v.home); aim(v, dp.x, dp.y, true); }
      return;
    }
    const n = v.path.shift();
    aim(v, n.x, n.y);
  } else {
    if (v.job && startJob(v)) return;
    if (v.home) {
      if (v.steps-- <= 0) {
        const road = doorRoad(v.home.ax, v.home.ay, sizeOf(v.home), v.home.dir);
        if (road) {
          v.path = bfsPath(Math.round(v.fx), Math.round(v.fy), road.x, road.y);
          v.state = 'return';
          if (v.path && v.path.length) { const n = v.path.shift(); aim(v, n.x, n.y); }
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
  v.ox = 0; v.oy = 0; v.pox = 0; v.poy = 0;
  aim(v, road.x + 0.5, road.y + 0.5, true);
  v.gx = dp.x; v.gy = dp.y;
}
/* how close is the nearest vehicle in front of us, same lane */
function leadAhead(v) {
  const hx = v.tx - v.fx, hy = v.ty - v.fy;
  const hl = Math.hypot(hx, hy) || 1;
  const ux = hx / hl, uy = hy / hl;
  let best = 9;
  for (const o of VEH.cars) {
    if (o === v || o.hidden) continue;
    const dx = o.gx - v.gx, dy = o.gy - v.gy;
    const along = dx * ux + dy * uy;
    if (along <= 0.02 || along > 1.15) continue;
    if (Math.abs(dx * uy - dy * ux) > 0.30) continue;
    if (along < best) best = along;
  }
  for (const o of VEH.fleet) {
    if (o === v || o.hidden) continue;
    const dx = o.gx - v.gx, dy = o.gy - v.gy;
    const along = dx * ux + dy * uy;
    if (along <= 0.02 || along > 1.15) continue;
    if (Math.abs(dx * uy - dy * ux) > 0.30) continue;
    if (along < best) best = along;
  }
  return best;
}
let sirenT = 0, sirenAlt = false;
function updateVehicles(dt) {
  let moving = 0;
  const all = VEH.cars.concat(VEH.fleet);
  let emNear = null;
  for (const f of VEH.fleet) {
    if (!f.hidden && (f.state === 'drive' || f.state === 'job' || f.state === 'return' || f.state === 'leave')) { emNear = f; break; }
  }
  for (const v of all) {
    if (v.state === 'parked') {
      v.wait -= dt;
      if (v.wait <= 0 || v.job) launch(v);
      v.hidden = true;
      continue;
    }
    if (v.state === 'unload') {
      v.unloadT -= dt;
      v.hidden = false;
      v.gx = v.fx; v.gy = v.fy;
      if (v.unloadT <= 0) {
        const back = v.srcRoad ? bfsPath(Math.round(v.fx), Math.round(v.fy), v.srcRoad.x, v.srcRoad.y) : null;
        if (back && back.length) {
          v.path = back; v.state = 'deliver'; v.empty = true;
          const n5 = v.path.shift(); aim(v, n5.x, n5.y);
        } else { v.hidden = true; v.state = 'gone'; v.dead = true; }
      }
      continue;
    }
    if (v.state === 'buswait') {
      v.wait -= dt;
      v.hidden = false;
      v.gx = v.fx; v.gy = v.fy;
      moving++;
      if (v.wait <= 0) busNext(v);
      continue;
    }
    if (v.state === 'work') {
      v.workT -= dt;
      v.hidden = false;
      v.gx = v.fx; v.gy = v.fy;
      moving++;
      if (v.workT <= 0) finishJob(v);
      continue;
    }
    const dx = v.tx - v.fx, dy = v.ty - v.fy;
    const dist = Math.hypot(dx, dy) || 1;
    const K = KIND[v.kind] || KIND.car;
    let sf = 1, lead = 9;
    if (v.state !== 'leave' && v.state !== 'enter') {
      const cx = Math.round(v.fx), cy = Math.round(v.fy);
      if (!K.em && v.p > 0.3 && roadDegree(cx, cy) >= 3) sf *= 0.7;
      lead = leadAhead(v);
      if (lead < 0.34) sf *= 0.16;
      else if (lead < 0.72) sf *= 0.44;
      else if (lead < 1.1) sf *= 0.74;
      const tx0 = Math.round(v.tx), ty0 = Math.round(v.ty);
      if (!K.em && isRoad(tx0, ty0) && roadDegree(tx0, ty0) >= 3 && v.p > 0.62) {
        const st2 = lightState(tx0, ty0);
        const axisX = Math.abs(v.tx - v.fx) >= Math.abs(v.ty - v.fy);
        const mine = axisX ? st2.x : st2.y;
        if (mine === 2 && v.p > 0.70) sf = Math.min(sf, 0.55);
        else if (mine === 1 && v.p > 0.82) sf = Math.min(sf, 0.72);
      }
      if (WX.rain > 0.1) sf *= 1 - 0.22 * WX.rain;
      if (!K.em) {
        const bx = Math.round(v.gx), by = Math.round(v.gy);
        const onBr = isRoad(bx, by) && state.ground && state.ground[by * GRID + bx] === 'g_water';
        if (onBr) {
          const tkey = bx * 100 + by;
          if (v.tollKey !== tkey) {
            v.tollKey = tkey;
            state.coins += 2;
            state.tolls = (state.tolls | 0) + 1;
            if (state.tolls % 12 === 0) { toast('رسوم الجسر: +' + fmt(2 * 12) + ' عملة', 'good'); }
          }
          sf *= 0.86;
        } else v.tollKey = 0;
      }
      if (emNear && emNear !== v && !K.em) {
        const ddx = emNear.gx - v.gx, ddy = emNear.gy - v.gy;
        const dd = Math.hypot(ddx, ddy);
        if (dd < 2.6) {
          v.pull = Math.min(1, v.pull + dt * 3.2);
          if (dd < 1.35) sf *= 0.3;
        }
      }
    }
    if (sf < 0.16 && v.state !== 'leave' && v.state !== 'enter') sf = 0.16;
    v.pull = Math.max(0, v.pull - dt * 0.45);
    v.brake = sf < 0.55 ? 1 : Math.max(0, v.brake - dt * 3);
    v.p += dt * v.speed * sf / dist;
    if (v.p >= 1) { v.p = 1; arrive(v); }
    const bl = Math.min(1, v.p / 0.34);
    v.ox = v.pox + (v.tox - v.pox) * bl;
    v.oy = v.poy + (v.toy - v.poy) * bl;
    const swT = (lead < 0.62 && v.state !== 'leave' && v.state !== 'enter') ? 0.13 : 0;
    v.sw = (v.sw || 0) + (swT - (v.sw || 0)) * Math.min(1, dt * 3);
    if (v.sw > 0.004) {
      const dl = dist || 1;
      v.ox += (-dy / dl) * v.sw;
      v.oy += (dx / dl) * v.sw;
    }
    v.gx = v.fx + (v.tx - v.fx) * v.p;
    v.gy = v.fy + (v.ty - v.fy) * v.p;
    const tgt = Math.atan2(((v.tx - v.fx) + (v.ty - v.fy)) * TH / 2, ((v.tx - v.fx) - (v.ty - v.fy)) * TW / 2);
    let da = tgt - (v.ang || 0);
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    if (Math.abs(da) < 0.06) v.ang = tgt;
    else v.ang = (v.ang || 0) + da * Math.min(1, dt * 11);
    v.hidden = false;
    moving++;
  }
  if (VEH.cars.length) {
    let anyDead = false;
    for (const v of VEH.cars) if (v.dead) { anyDead = true; break; }
    if (anyDead) VEH.cars = VEH.cars.filter(v => !v.dead);
  }
  VEH.moving = moving;
  updatePeds(dt);
  // siren when an emergency vehicle is on the road
  if (emNear && !muted) {
    sirenT -= dt;
    if (sirenT <= 0) { sirenT = 0.44; sirenAlt = !sirenAlt; beep(sirenAlt ? 740 : 980, 0.3, 'sine', 0.04); }
  }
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
function drawPed(ctx, p) {
  const wx = (p.gx - p.gy) * TW / 2, wy = (p.gx + p.gy) * TH / 2;
  const walk = Math.sin(time * 7.2 + p.ph);
  const bob = Math.abs(walk) * 0.22;
  const dirx = p.tx - p.fx, diry = p.ty - p.fy;
  const dsx = (dirx - diry) * TW / 2, dsy = (dirx + diry) * TH / 2;
  const dl = Math.hypot(dsx, dsy) || 1;
  const ux = dsx / dl, uy = dsy / dl;
  const face = ux >= 0 ? 1 : -1;
  const skin = p.skin || '#eccfae';
  const hair = p.hair || '#2b211c';
  const pants = p.pants || '#3d4a5c';
  const shirt = p.color || '#3f6fa5';
  ctx.save();
  ctx.translate(wx, wy);
  ctx.fillStyle = 'rgba(20,40,26,.26)';
  ctx.beginPath(); ctx.ellipse(0.7, 0.5, 3.1, 1.45, 0, 0, Math.PI * 2); ctx.fill();
  ctx.scale(face, 1);
  const st1 = walk * 1.55, st2 = -walk * 1.55;
  const sx1 = ux * face * st1, sy1 = uy * st1 * 0.55;
  const sx2 = ux * face * st2, sy2 = uy * st2 * 0.55;
  ctx.fillStyle = pants;
  rr(ctx, -1.78 + sx1, -3.9 + sy1, 1.15, 3.0, 0.45); ctx.fill();
  rr(ctx, 0.63 + sx2, -3.9 + sy2, 1.15, 3.0, 0.45); ctx.fill();
  ctx.fillStyle = '#2a2e35';
  rr(ctx, -1.86 + sx1, -1.0 + sy1, 1.35, 1.0, 0.35); ctx.fill();
  rr(ctx, 0.55 + sx2, -1.0 + sy2, 1.35, 1.0, 0.35); ctx.fill();
  const ty = -7.15 + bob;
  ctx.beginPath();
  ctx.moveTo(-1.95, ty + 0.9);
  ctx.lineTo(1.95, ty + 0.9);
  ctx.lineTo(1.55, ty + 4.4);
  ctx.lineTo(-1.55, ty + 4.4);
  ctx.closePath();
  ctx.fillStyle = shirt;
  ctx.fill();
  ctx.strokeStyle = 'rgba(24,34,44,.22)'; ctx.lineWidth = 0.45; ctx.stroke();
  ctx.fillStyle = shade(shirt, -0.10);
  rr(ctx, -1.75, ty + 1.9, 3.5, 0.55, 0.3); ctx.fill();
  ctx.fillStyle = shirt;
  rr(ctx, -2.55 - sx2 * 0.55, ty + 1.0 + sy2 * 0.5, 0.85, 2.6, 0.42); ctx.fill();
  rr(ctx, 1.70 - sx1 * 0.55, ty + 1.0 + sy1 * 0.5, 0.85, 2.6, 0.42); ctx.fill();
  ctx.fillStyle = skin;
  rr(ctx, -2.55 - sx2 * 0.55, ty + 3.45 + sy2 * 0.5, 0.85, 0.85, 0.35); ctx.fill();
  rr(ctx, 1.70 - sx1 * 0.55, ty + 3.45 + sy1 * 0.5, 0.85, 0.85, 0.35); ctx.fill();
  if (p.bag) {
    ctx.fillStyle = p.bagCol || '#8a5a3a';
    rr(ctx, 1.15, ty + 2.5, 1.6, 2.1, 0.5); ctx.fill();
    ctx.strokeStyle = 'rgba(30,20,14,.28)'; ctx.lineWidth = 0.4; ctx.stroke();
  }
  if (p.umb && WX.rain > 0.35) {
    ctx.fillStyle = '#7a6a58';
    ctx.fillRect(-0.45, ty - 5.2, 0.9, 5.4);
    ctx.beginPath();
    ctx.ellipse(0, ty - 5.4, 5.4, 2.4, 0, Math.PI, 0);
    ctx.fillStyle = p.umbCol || '#c4553f';
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,30,20,.35)'; ctx.lineWidth = 0.5; ctx.stroke();
  }
  ctx.fillStyle = skin;
  ctx.fillRect(-0.62, ty - 0.45, 1.24, 1.05);
  ctx.beginPath(); ctx.arc(0, ty - 1.5, 1.78, 0, Math.PI * 2); ctx.fill();
  if (p.hijab) {
    ctx.fillStyle = p.hijabCol || '#6f5b8c';
    ctx.beginPath(); ctx.arc(0, ty - 1.5, 2.16, Math.PI * 0.94, Math.PI * 2.06); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-2.12, ty - 1.35);
    ctx.quadraticCurveTo(-2.5, ty + 1.7, -1.15, ty + 2.5);
    ctx.lineTo(1.15, ty + 2.5);
    ctx.quadraticCurveTo(2.5, ty + 1.7, 2.12, ty - 1.35);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.ellipse(0, ty - 1.15, 1.18, 1.42, 0, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = hair;
    ctx.beginPath(); ctx.arc(0, ty - 1.55, 1.82, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    if (p.hat) {
      ctx.fillStyle = p.hatCol || '#3d4a5c';
      rr(ctx, -1.95, ty - 3.45, 3.9, 0.85, 0.4); ctx.fill();
      rr(ctx, -1.5, ty - 2.95, 3.0, 1.2, 0.45); ctx.fill();
    }
  }
  ctx.restore();
}

/* ---------- vehicles: crisp body shapes ---------- */
function vehWheels(ctx, L, W, axles) {
  ctx.fillStyle = '#23282e';
  for (let i = 0; i < axles.length; i++) {
    const ax = axles[i];
    for (let s = 0; s < 2; s++) {
      const sy = s ? 1 : -1;
      rr(ctx, L * ax - 2.4, sy * W - 1.35, 4.8, 2.7, 0.9);
      ctx.fill();
    }
  }
  ctx.fillStyle = 'rgba(150,160,170,.55)';
  for (let i = 0; i < axles.length; i++) {
    for (let s = 0; s < 2; s++) {
      const sy = s ? 1 : -1;
      ctx.fillRect(L * axles[i] - 0.7, sy * W - 0.5, 1.4, 1.0);
    }
  }
}
function vehEdge(ctx) {
  ctx.strokeStyle = 'rgba(24,36,50,.40)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
}
function vehLights(ctx, L, W) {
  ctx.fillStyle = 'rgba(255,246,212,.98)';
  ctx.fillRect(L * 0.90, -W * 0.70, 1.15, 1.9);
  ctx.fillRect(L * 0.90, W * 0.70 - 1.9, 1.15, 1.9);
  ctx.fillStyle = 'rgba(204,62,50,.96)';
  ctx.fillRect(-L * 0.99, -W * 0.70, 1.0, 1.9);
  ctx.fillRect(-L * 0.99, W * 0.70 - 1.9, 1.0, 1.9);
}
function vehSedan(ctx, L, W, base) {
  vehWheels(ctx, L, W, [0.53, -0.53]);
  ctx.fillStyle = base;
  rr(ctx, -L, -W, L * 2, W * 2, 2.7); ctx.fill(); vehEdge(ctx);
  ctx.fillStyle = shade(base, 0.12);
  rr(ctx, L * 0.30, -W * 0.90, L * 0.62, W * 1.80, 1.3); ctx.fill();
  rr(ctx, -L * 0.94, -W * 0.90, L * 0.30, W * 1.80, 1.3); ctx.fill();
  ctx.fillStyle = shade(base, -0.15);
  rr(ctx, -L * 0.62, -W * 0.78, L * 0.92, W * 1.56, 1.8); ctx.fill();
  ctx.strokeStyle = 'rgba(24,36,50,.22)'; ctx.lineWidth = 0.6; ctx.stroke();
  ctx.fillStyle = 'rgba(44,68,90,.92)';
  rr(ctx, L * 0.27, -W * 0.62, L * 0.10, W * 1.24, 0.6); ctx.fill();
  rr(ctx, -L * 0.60, -W * 0.62, L * 0.09, W * 1.24, 0.6); ctx.fill();
  ctx.fillStyle = 'rgba(54,80,104,.80)';
  ctx.fillRect(-L * 0.47, -W * 0.80, L * 0.73, W * 0.17);
  ctx.fillRect(-L * 0.47, W * 0.63, L * 0.73, W * 0.17);
  ctx.strokeStyle = 'rgba(24,36,50,.20)'; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(-L * 0.05, -W * 0.90); ctx.lineTo(-L * 0.05, W * 0.90); ctx.stroke();
  vehLights(ctx, L, W);
}
function vehVan(ctx, L, W, base) {
  vehWheels(ctx, L, W, [0.62, -0.58]);
  ctx.fillStyle = base;
  rr(ctx, -L, -W, L * 2, W * 2, 2.0); ctx.fill(); vehEdge(ctx);
  ctx.fillStyle = shade(base, -0.09);
  rr(ctx, -L * 0.88, -W * 0.70, L * 1.62, W * 1.40, 1.6); ctx.fill();
  ctx.fillStyle = 'rgba(44,68,90,.92)';
  rr(ctx, L * 0.66, -W * 0.76, L * 0.28, W * 1.52, 1.0); ctx.fill();
  ctx.fillStyle = 'rgba(54,80,104,.80)';
  ctx.fillRect(L * 0.18, -W * 0.80, L * 0.42, W * 0.18);
  ctx.fillRect(L * 0.18, W * 0.62, L * 0.42, W * 0.18);
  ctx.strokeStyle = 'rgba(24,36,50,.20)'; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(L * 0.10, -W * 0.96); ctx.lineTo(L * 0.10, W * 0.96); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-L * 0.34, -W * 0.96); ctx.lineTo(-L * 0.34, W * 0.96); ctx.stroke();
  vehLights(ctx, L, W);
}
function vehTruck(ctx, L, W, base, boxCol) {
  vehWheels(ctx, L, W, [0.66, -0.40, -0.76]);
  ctx.fillStyle = boxCol || '#b9c6d1';
  rr(ctx, -L, -W * 1.02, L * 1.46, W * 2.04, 1.3); ctx.fill(); vehEdge(ctx);
  ctx.strokeStyle = 'rgba(40,54,68,.22)'; ctx.lineWidth = 0.5;
  for (let i = 0; i < 3; i++) {
    const x = -L * 0.84 + i * L * 0.38;
    ctx.beginPath(); ctx.moveTo(x, -W * 0.94); ctx.lineTo(x, W * 0.94); ctx.stroke();
  }
  ctx.fillStyle = base;
  rr(ctx, L * 0.46, -W * 0.92, L * 0.54, W * 1.84, 1.6); ctx.fill(); vehEdge(ctx);
  ctx.fillStyle = 'rgba(44,68,90,.92)';
  rr(ctx, L * 0.72, -W * 0.66, L * 0.22, W * 1.32, 0.8); ctx.fill();
  ctx.fillStyle = 'rgba(54,80,104,.80)';
  ctx.fillRect(L * 0.52, -W * 0.78, L * 0.16, W * 0.20);
  ctx.fillRect(L * 0.52, W * 0.58, L * 0.16, W * 0.20);
  vehLights(ctx, L, W);
}
function vehBus(ctx, L, W, base) {
  vehWheels(ctx, L, W, [0.66, -0.62]);
  ctx.fillStyle = base;
  rr(ctx, -L, -W, L * 2, W * 2, 2.2); ctx.fill(); vehEdge(ctx);
  ctx.fillStyle = shade(base, -0.10);
  rr(ctx, -L * 0.34, -W * 0.34, L * 0.56, W * 0.68, 1.0); ctx.fill();
  ctx.fillStyle = 'rgba(48,74,98,.90)';
  for (let i = 0; i < 5; i++) {
    ctx.fillRect(-L * 0.84 + i * L * 0.335, -W * 0.82, L * 0.26, W * 0.24);
    ctx.fillRect(-L * 0.84 + i * L * 0.335, W * 0.58, L * 0.26, W * 0.24);
  }
  ctx.fillStyle = 'rgba(58,86,110,.94)';
  rr(ctx, L * 0.86, -W * 0.68, L * 0.12, W * 1.36, 0.8); ctx.fill();
  ctx.fillStyle = 'rgba(38,58,78,.55)';
  rr(ctx, L * 0.32, -W * 0.88, L * 0.13, W * 0.28, 0.4); ctx.fill();
  rr(ctx, L * 0.32, W * 0.60, L * 0.13, W * 0.28, 0.4); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.78)';
  ctx.fillRect(-L * 0.95, -W * 0.99, L * 1.9, 0.85);
  ctx.fillRect(-L * 0.95, W * 0.99 - 0.85, L * 1.9, 0.85);
  vehLights(ctx, L, W);
}
function vehFire(ctx, L, W, base) {
  vehTruck(ctx, L, W, base, shade(base, -0.14));
  ctx.fillStyle = 'rgba(246,239,230,.92)';
  ctx.fillRect(-L * 0.98, -W * 0.22, L * 1.9, W * 0.44);
  ctx.strokeStyle = 'rgba(226,230,236,.95)'; ctx.lineWidth = 0.65;
  ctx.beginPath(); ctx.moveTo(-L * 0.82, -W * 0.62); ctx.lineTo(L * 0.24, -W * 0.62); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-L * 0.82, -W * 0.24); ctx.lineTo(L * 0.24, -W * 0.24); ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const x = -L * 0.74 + i * L * 0.22;
    ctx.beginPath(); ctx.moveTo(x, -W * 0.62); ctx.lineTo(x, -W * 0.24); ctx.stroke();
  }
}
function vehAmbulance(ctx, L, W, base) {
  vehVan(ctx, L, W, base);
  ctx.fillStyle = '#d63c3c';
  ctx.fillRect(-L * 0.30, -W * 0.20, 4.2, 1.1);
  ctx.fillRect(-L * 0.30 + 1.55, -W * 0.20 - 1.55, 1.1, 4.2);
  ctx.fillRect(-L * 0.99, -W * 0.30, L * 0.24, W * 0.60);
}
function vehPolice(ctx, L, W, base) {
  vehSedan(ctx, L, W, base);
  ctx.fillStyle = 'rgba(47,95,158,.95)';
  ctx.fillRect(-L * 0.92, -W * 0.99, L * 1.84, W * 0.30);
  ctx.fillRect(-L * 0.92, W * 0.99 - W * 0.30, L * 1.84, W * 0.30);
}
function vehBike(ctx, L, W, base) {
  ctx.strokeStyle = '#3a444d';
  ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.arc(-L * 0.34, 0, W * 0.44, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(L * 0.34, 0, W * 0.44, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = base;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-L * 0.34, 0); ctx.lineTo(0, -W * 0.1); ctx.lineTo(L * 0.34, 0);
  ctx.moveTo(0, -W * 0.1); ctx.lineTo(-L * 0.1, 0);
  ctx.stroke();
  ctx.fillStyle = '#3f4a5c';
  rr(ctx, -L * 0.10, -W * 0.36, L * 0.2, W * 0.7, 0.7); ctx.fill();
  ctx.fillStyle = '#e8c19a';
  circle(ctx, -L * 0.02, -W * 0.06, W * 0.20, '#e8c19a');
}
function drawVehicle(ctx, v) {
  if (v.kind === '__ped') return drawPed(ctx, v);
  const K = KIND[v.kind] || KIND.car;
  const offGX = (v.ox || 0) + (v.pull || 0) * (v.tox || 0) * 0.85;
  const offGY = (v.oy || 0) + (v.pull || 0) * (v.toy || 0) * 0.85;
  let wx = (v.gx - v.gy) * TW / 2, wy = (v.gx + v.gy) * TH / 2;
  const csx = (offGX - offGY) * TW / 2, csy = (offGX + offGY) * TH / 2;
  if (csx || csy) {
    const ddx = v.tx - v.fx, ddy = v.ty - v.fy;
    const ssx = (ddx - ddy) * TW / 2, ssy = (ddx + ddy) * TH / 2;
    const sl = Math.hypot(ssx, ssy);
    if (sl > 0.001) {
      const px2 = -ssy / sl, py2 = ssx / sl;
      const mag = Math.hypot(csx, csy);
      const sgn = (csx * px2 + csy * py2) >= 0 ? 1 : -1;
      wx += px2 * sgn * mag;
      wy += py2 * sgn * mag;
    } else { wx += csx; wy += csy; }
  }
  const ang = v.ang || 0;
  const L = K.len, W = K.wid;
  const base = K.color || v.color || '#dfe4e9';
  ctx.save();
  ctx.translate(wx, wy);
  ctx.fillStyle = 'rgba(18,38,26,.22)';
  ctx.beginPath(); ctx.ellipse(1.6, 2.2, L * 0.98, W * 1.02, 0, 0, Math.PI * 2); ctx.fill();
  if (NIGHT > 0.25 && v.kind !== 'bike') {
    ctx.save();
    ctx.rotate(ang);
    const gg = ctx.createLinearGradient(K.len * 0.5, 0, K.len * 1.5, 0);
    gg.addColorStop(0, 'rgba(255,238,190,' + (0.22 * NIGHT).toFixed(3) + ')');
    gg.addColorStop(1, 'rgba(255,238,190,0)');
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.moveTo(K.len * 0.42, -K.wid * 0.34);
    ctx.lineTo(K.len * 1.6, -K.wid * 0.95);
    ctx.lineTo(K.len * 1.6, K.wid * 0.95);
    ctx.lineTo(K.len * 0.42, K.wid * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,246,206,' + (0.85 * NIGHT).toFixed(2) + ')';
    rr(ctx, K.len * 0.40, -K.wid * 0.42, 1.6, K.wid * 0.22, 0.6); ctx.fill();
    rr(ctx, K.len * 0.40, K.wid * 0.20, 1.6, K.wid * 0.22, 0.6); ctx.fill();
    ctx.fillStyle = 'rgba(226,86,64,' + (0.8 * NIGHT).toFixed(2) + ')';
    rr(ctx, -K.len * 0.50, -K.wid * 0.34, 1.4, K.wid * 0.2, 0.5); ctx.fill();
    rr(ctx, -K.len * 0.50, K.wid * 0.14, 1.4, K.wid * 0.2, 0.5); ctx.fill();
    ctx.restore();
  }
  if (K.siren) {
    const on = blink(time, v.phase);
    ctx.globalAlpha = 0.08 + on * 0.12;
    const gr = ctx.createRadialGradient(0, 0, 1, 0, 0, 15);
    gr.addColorStop(0, K.siren); gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.rotate(ang);
  if (v.kind === 'truck') vehTruck(ctx, L, W, base, K.box);
  else if (v.kind === 'bus') vehBus(ctx, L, W, base);
  else if (v.kind === 'van') vehVan(ctx, L, W, base);
  else if (v.kind === 'fire') vehFire(ctx, L, W, base);
  else if (v.kind === 'ambulance') vehAmbulance(ctx, L, W, base);
  else if (v.kind === 'police') vehPolice(ctx, L, W, base);
  else if (v.kind === 'bike') vehBike(ctx, L, W, base);
  else vehSedan(ctx, L, W, base);
  if (v.kind === 'taxi') {
    ctx.fillStyle = '#2f3540';
    rr(ctx, -L * 0.10, -W * 0.34, L * 0.22, W * 0.68, 0.8); ctx.fill();
    ctx.fillStyle = '#f7e9a8';
    rr(ctx, -L * 0.08, -W * 0.26, L * 0.18, W * 0.52, 0.6); ctx.fill();
  }
  if (K.siren) {
    const on = blink(time, v.phase);
    ctx.fillStyle = 'rgba(40,48,58,.85)';
    rr(ctx, -L * 0.16, -W * 0.62, L * 0.34, W * 1.24, 0.7); ctx.fill();
    ctx.fillStyle = on > 0.55 ? '#ff5b4a' : '#3d8bff';
    rr(ctx, -L * 0.14, -W * 0.54, L * 0.14, W * 1.08, 0.5); ctx.fill();
  }
  const brake = (v.brake || 0) > 0.35;
  if (brake) {
    ctx.globalAlpha = 0.30;
    ctx.fillStyle = '#ff5b4a';
    rr(ctx, -L * 1.10, -W * 0.80, 1.4, W * 1.60, 0.6); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  if (NIGHT > 0.12) {
    const hx = wx + Math.cos(ang) * (L * 0.95), hy = wy + Math.sin(ang) * (L * 0.95);
    const ox = -Math.sin(ang) * W * 0.62, oy = Math.cos(ang) * W * 0.62;
    if (LIGHTS.length < 400) {
      LIGHTS.push({ x: hx + ox, y: hy + oy, r: 13, a: 0.5 });
      LIGHTS.push({ x: hx - ox, y: hy - oy, r: 13, a: 0.5 });
    }
  }
  if (v.state === 'work' && v.job && v.kind === 'fire') {
    const tp2 = tileWorld(v.job.x + v.job.sz / 2, v.job.y + v.job.sz / 2);
    const dx2 = tp2.x - wx, dy2 = tp2.y - wy;
    const dd = Math.hypot(dx2, dy2) || 1;
    const nx2 = dx2 / dd, ny2 = dy2 / dd;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const ph = ((time * 1.5 + i * 0.16) % 1);
      const px2 = wx + nx2 * (7 + ph * dd * 0.85) + Math.sin(time * 9 + i) * 2.2;
      const py2 = wy - 9 + ny2 * (7 + ph * dd * 0.85) - ph * 5;
      ctx.globalAlpha = 0.45 * (1 - ph);
      circle(ctx, px2, py2, 2.4 - ph * 0.9, '#d8efff');
    }
    ctx.restore();
  }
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
  if (!state.missions || !state.missions.length) seedMissions();
  seedOrders();
  syncCritters();
  renderGoals();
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
  setSpeed(1);
  syncUndo();
  const dc = $('dayChip');
  if (dc) dc.textContent = DAY_NAMES[(state.day || 0) % 7] + ' · يوم ' + ((state.day || 0) + 1);
  let tut = '0';
  try { tut = localStorage.getItem('citybuilder.tut') || '0'; } catch (e) {}
  if (!had && tut !== '1') setTimeout(() => $('tut').classList.remove('hidden'), 1400);
}
window.__city = { get state() { return state; }, get stats() { return stats; }, DEFS, setTool, place, recompute, draw, cam, paintIcon, buildGround, refreshHud, openInfo, openSheet, save, load, GRID,
  get dayT() { return dayT; }, set dayT(v) { dayT = v; }, get night() { return NIGHT; },
  cityLevel: cityLevel, refreshEdge: refreshEdge, drawBubbles: drawBubbles,
  buildMs: buildMs, buildLeft: buildLeft, checkBuilds: checkBuilds, underBuild: underBuild,
  PLOTS: PLOTS, buyPlot: buyPlot, lockedAt: lockedAt, stripCells: stripCells, upMs: upMs,
  season: season, seasonIdx: seasonIdx, drawMini: drawMini, SEASONS: SEASONS,
  spawnDelivery: spawnDelivery, prodWeather: prodWeather, shopList: shopList,
  syncTraffic: syncTraffic, WX: () => WX,
  openLand: openLand, closeLand: closeLand, renderLand: renderLand,
  INC, spawnIncident, updateIncidents, resolveIncident, failIncident, openGoals, renderGoals, seedMissions, updateSky,
  PED, syncPeds, updatePeds, setSpeed, get speed() { return gspeed; }, undoLast, openManage, renderManage, checkAch, ACH,
  demand, landValue, shareShot, get lastPlace() { return lastPlace; },
  WX, quake, BUS, get netView() { return netView; }, set netView(v) { netView = v; }, switchSlot, slotMeta,
  get slot() { return slot; }, get day() { return state.day || 0; } };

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
window.__city.newVeh = newVeh;
window.__city.paintGround = paintGround;
window.__city.finishAll = () => {
  let n = 0;
  for (const t of state.tiles) { if (t && t.bld) { t.bld = 0; t.bd = 0; t.pop = 0; n++; } }
  dirty = true; recompute(); refreshHud(); save();
  return n;
};
window.__city.GROUND = GROUND;
window.__city.PALETTES = PALETTES;
window.__city.applyTheme = applyTheme;
window.__city.itemsFor = itemsFor;
window.__city.POLICIES = POLICIES;
window.__city.MATS = MATS;
window.__city.upgrade = upgrade;
window.__city.place2 = place;
window.__city.produceTick = produceTick;
window.__city.deliverOrder = deliverOrder;
window.__city.newOrder = newOrder;
window.__city.seedOrders = seedOrders;
window.__city.openOrders = openOrders;
window.__city.CRIT = CRIT;
window.__city.syncCritters = syncCritters;
window.__city.PED_COLORS = PED_COLORS;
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
