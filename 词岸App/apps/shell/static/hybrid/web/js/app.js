/* ============================================================
 * js/app.js · 词岸 CET-4 考证冲刺助手（主应用）
 * 核心模块：学习工具（刷词 SM-2 + 听写判分）
 * 辅助模块：考点速查 + 数据看板
 * 加分位：打卡日历 · 备考计划 · CSV/JSON 导出 · TTS 朗读
 * 数据默认存于本机 localStorage；仅用户主动启用云增强时才经 App 原生壳传输。
 * ============================================================ */
'use strict';
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dayKey = (d = new Date()) => fmtDayKey(d);   // 与 scheduler/stats 共用同一份实现

/* ================= 状态 ================= */
const LSKEY = 'wordshore.cet4.v1';
const DEFAULTS = {
  version: 1, examDate: '2027-06-19', dailyNew: 12, dailyTarget: 40,
  deck: 'all', skin: 'grid', theme: 'light',
  words: {},          // 单词 -> SM-2 状态
  log: [],            // 复习日志 {w, ts, q, view}
  marks: {},          // 日期 -> 当日复习次数（打卡）
  starred: [],        // 生词本
  newToday: { date: '', n: 0 },
  dict: { date: '', list: [], i: 0, ok: 0, all: 0 },   // 听写会话：当日队列词序、进度与本轮对错数
  strategy: 'sm2',        // 调度策略：sm2 默认 / fsrs 可选档位（P1）
  targetRetention: 0.9,   // FSRS 目标记忆率（0.8–0.97）
  filterMastered: false,  // 熟词过滤：默认关闭，开启后掌握度达标词不入当日队列
  filterThreshold: 1,     // 熟词过滤阈值（掌握度 0.5–1）
  sound: true,            // 答题音效（不可用时静默降级）
  quizMode: 'flip',       // 题型：flip 翻卡 / meaning 看义选词 / sound 听音辨词 / mist 错词本
  mistakes: {},           // 错词本 {词:{miss 失分次数, ok 连续良好, ts 最近失分}}
  exam: { imported: [], progress: {}, mistakes: {}, notes: {}, drafts: {}, words: [] },   // R9 练习/题库/错题/笔记/导入词
  goalMode: 'total',      // 每日目标模式：total 总量（默认，行为与旧版一致）/ split 分量 / time 时间
  dailyReviewCap: 100,    // 分量模式：每日复习上限（0–500），超出部分顺延到明天
  weekendOn: false,       // 周末减负开关（参考 Anki Easy Days，只影响当日有效目标）
  weekendFactor: 0.5,     // 周末倍率：0.5 / 0.75 / 1 / 1.5
  dailyMinutes: 15,       // 时间模式：每日学习时长（5–180 分钟）
  paceSec: 20,            // 时间模式：平均每词耗时（5–120 秒），用于把分钟换算成次数
  todayOnly: { date: '', total: 0 },   // 今日临时目标（参考 Anki「Today only」）：仅当日生效，跨天自动失效
  savedAt: 0        // 最近一次本机保存时间，用于云备份冲突提示
};
let S = load();
let DEMO = false;   // 演示模式：不写入 localStorage

function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
/** 数值归一：空串/非法值才用兜底，**0 是合法输入**（如复习上限 0＝今天只学新词），不能被 || 吞掉。 */
function goalNum(v, fallback) {
  const s = String(v == null ? '' : v).trim();
  if (s === '') return fallback;
  const n = Math.round(Number(s));
  return isFinite(n) ? n : fallback;
}
function validBackup(o) { return isPlainObject(o) && isPlainObject(o.words) && Array.isArray(o.log); }
function normalizeDictSession(v) {
  if (!isPlainObject(v)) return { date: '', list: [], i: 0, ok: 0, all: 0 };
  return {
    date: String(v.date || ''),
    list: Array.isArray(v.list) ? v.list.map(String) : [],
    i: Number(v.i) || 0,
    ok: Number(v.ok) || 0,
    all: Number(v.all) || 0
  };
}
function normalizeState(o) {
  const s = Object.assign({}, DEFAULTS, o || {});
  s.words = isPlainObject(s.words) ? s.words : {};
  s.log = Array.isArray(s.log) ? s.log : [];
  s.marks = isPlainObject(s.marks) ? s.marks : {};
  s.starred = Array.isArray(s.starred) ? s.starred : [];
  s.newToday = isPlainObject(s.newToday) ? s.newToday : { date: '', n: 0 };
  s.dict = normalizeDictSession(s.dict);
  s.strategy = s.strategy === 'fsrs' ? 'fsrs' : 'sm2';
  s.targetRetention = Math.min(0.97, Math.max(0.8, Number(s.targetRetention) || 0.9));
  s.filterMastered = !!s.filterMastered;
  s.filterThreshold = Math.min(1, Math.max(0.5, Number(s.filterThreshold) || 1));
  s.sound = s.sound !== false;
  s.quizMode = ['flip', 'meaning', 'sound', 'mist'].includes(s.quizMode) ? s.quizMode : 'flip';
  s.mistakes = isPlainObject(s.mistakes) ? s.mistakes : {};
  s.exam = window.EXAM ? EXAM.normalizeExam(s.exam) : s.exam;
  s.goalMode = ['total', 'split', 'time'].includes(s.goalMode) ? s.goalMode : 'total';
  s.dailyReviewCap = Math.max(0, Math.min(500, goalNum(s.dailyReviewCap, 100)));
  s.weekendOn = !!s.weekendOn;
  s.weekendFactor = [0.5, 0.75, 1, 1.5].includes(Number(s.weekendFactor)) ? Number(s.weekendFactor) : 0.5;
  s.dailyMinutes = Math.max(5, Math.min(180, goalNum(s.dailyMinutes, 15)));
  s.paceSec = Math.max(5, Math.min(120, goalNum(s.paceSec, 20)));
  s.todayOnly = isPlainObject(s.todayOnly)
    ? { date: String(s.todayOnly.date || ''), total: Math.max(0, Math.min(500, goalNum(s.todayOnly.total, 0))) }
    : { date: '', total: 0 };
  return s;
}
function load() {
  try {
    const raw = localStorage.getItem(LSKEY);
    if (raw) {
      const o = JSON.parse(raw);
      if (validBackup(o)) return normalizeState(o);
    }
  } catch (e) { (window.__errs = window.__errs || []).push(String(e)); }
  return JSON.parse(JSON.stringify(DEFAULTS));
}
function save() {
  if (DEMO) return;                       // 演示模式只跑内存
  try {
    S.savedAt = Date.now();
    localStorage.setItem(LSKEY, JSON.stringify(S));
  }
  catch (e) { toast('本机存储不可用，数据仅在本次会话内有效'); }
}

/* ================= 词书过滤 ================= */
const DECKS = ['all', 'high', 'read', 'listen', 'write', 'trans'];
const deckFilter = e => S.deck === 'all' || e.tag.includes(S.deck);

/* ================= 通用 ================= */
let toastTimer;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1900); }
function say(text) {
  try {
    if (!('speechSynthesis' in window)) throw 0;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US'; u.rate = 0.85;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch (e) { toast('本机浏览器暂无语音，可对照音标跟读'); }
}
const TAGCN = { high: '高频', read: '阅读', listen: '听力', write: '写作', trans: '翻译' };
function entryOf(w) { return WORDS.find(e => e.w === w); }

/* ================= 视图切换 ================= */
function setView(v) {
  curView = v;
  $$('.pane').forEach(p => p.classList.toggle('active', p.id === 'pane-' + v));
  $$('.side-row[data-view], .view-seg button').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  const names = { study: '高速刷词', dictation: '听写训练', reading: '阅读训练', listening: '听力训练', writing: '作文与翻译', exam: '整套模考', lookup: '考点速查', sentence: '长难句精析', stats: '学习统计', checkin: '打卡与计划', import: '导入中心', notes: '学习笔记', mistakes: '错题本', manage: '数据管理' };
  $('#crumbs').innerHTML = '<b>' + (names[v] || '') + '</b> <span>· ' + deckName() + '</span>';
  if (v === 'stats') renderStats();
  if (v === 'checkin') renderCheckin();
  if (v === 'dictation') resumeDictation();
  if (v === 'sentence') SENTENCE.renderView();
  if (v === 'manage') syncCloudUI();
  if (window.EXAMUI) EXAMUI.render(v);
  renderFocusMeta();
}
function deckName() { return S.deck === 'all' ? '全部词库' : (TAGCN[S.deck] || '') + '词书'; }

/* ================= 学习队列（刷词） ================= */
let Q = [], qi = 0, qKind = new Map();
let queueHidden = 0;   // 本轮被复习上限挡在队列外的到期词数（顺延到明天，不改写间隔）

/* ---- 答错重现：过卡 + 本轮稍后随机位置重见 ----
 * 设计依据（一手原文见 .temp/sim/reinsert-research.md）：
 *   Anki《Studying》Fuzz Factor：学习卡额外给最多 5 分钟随机延迟，使其不总以相同顺序出现，且不可关闭；
 *   Anki《Deck Options》Review Sort Order：固定顺序「会让人靠上下文猜答案，形成更弱的记忆」；
 *   Anki Reset card 才是「移到队尾」语义，答错重学不等于重置；
 *   SuperMemo《Post-lapse stability》：失败评分后稳定性重置到接近零，随后短间隔重学；
 *   Anki《Deck Options》：同日多次重复一张卡对长期记忆贡献不大 → 间隔不宜过密。
 * 本项目刷词是连续会话、无分钟级调度器，故以「张数」作为可测可复现的等价量。 */
const REAPPEAR_MIN_GAP = 3, REAPPEAR_MAX_GAP = 8;
/** 纯函数：失败词应插入的下标。at = 移除当前卡后「下一张」所在下标，len = 此时队列长度。
 *  rnd 可注入以便复现与边界测试；剩余不足最小间隔时落到队尾。返回值恒 ∈ [at+3, min(len, at+8)] 或 len。 */
function reappearSlot(at, len, rnd) {
  const lo = at + REAPPEAR_MIN_GAP;
  if (len <= lo) return len;
  const hi = Math.min(len, at + REAPPEAR_MAX_GAP);
  const r = typeof rnd === 'function' ? rnd() : Math.random();
  return lo + Math.floor(Math.min(0.999999, Math.max(0, r)) * (hi - lo + 1));
}
/** 把失败词插回本轮稍后位置；同词只保留一份（沿用既有去重守卫）。返回实际插入下标。 */
function reinsertFailed(arr, at, e, rnd) {
  const p = reappearSlot(at, arr.length, rnd);
  if (!arr.slice(at).some(x => x.w === e.w)) arr.splice(p, 0, e);
  return p;
}
let lastMiss = null;             // 上一张失分反馈条内容（不阻塞过卡，下一次作答自动替换）
let curView = 'study';           // 当前视图，仅用于训练专注模式；不进 S，避免状态 schema 变更
const FOCUS_VIEWS = { study: 1, dictation: 1, reading: 1, listening: 1, writing: 1, exam: 1 };   // 训练视图整体隐藏词表面板

function buildStudyQueue() {
  ensureNewToday();
  queueHidden = 0;
  lastMiss = null;   // 新一轮开始，上一张失分反馈条清零
  if (S.quizMode === 'mist') {   // 错词本模式：只重练失分词，不消耗新词额度，也不受复习上限约束
    const mq = buildMistakeQueue(WORDS.filter(deckFilter), S);
    Q = mq; qi = 0;
    qKind = new Map();
    mq.forEach(e => qKind.set(e.w, 'mist'));
    return { due: [], fresh: [], queue: Q, hidden: 0 };
  }
  const g = effectiveGoal();
  // 新词额度按当日有效目标下发（周末倍率在此生效）；scheduler.buildQueue 签名与口径保持不变
  const r = buildQueue(WORDS, Object.assign({}, S, { dailyNew: g.newTarget }), deckFilter);
  let due = r.due;
  if (isFinite(g.reviewCap)) {   // 分量 / 时间模式：复习上限真正约束队列（参考 Anki Maximum reviews/day）
    const left = Math.max(0, g.reviewCap - reviewsToday());
    if (due.length > left) { queueHidden = due.length - left; due = due.slice(0, left); }
  }
  Q = due.concat(r.fresh); qi = 0;
  qKind = new Map();
  due.forEach(e => qKind.set(e.w, 'due'));
  r.fresh.forEach(e => qKind.set(e.w, 'fresh'));
  return { due, fresh: r.fresh, queue: Q, hidden: queueHidden, goal: g };
}
function ensureStateNewToday(state, now) {
  const ts = typeof now === 'number' ? now : Date.now();
  const dk = dayKey(new Date(ts));
  if (!state.newToday || state.newToday.date !== dk) state.newToday = { date: dk, n: 0 };
  return dk;
}
function ensureNewToday(now) { return ensureStateNewToday(S, now); }
/** 今日复习次数：与进度条同源，由今日日志直接计算（不含等待期内重测）；跨零点、导入备份时与分段口径保持一致。 */
function todayDone(now) {
  const t = typeof now === 'number' ? now : Date.now();
  const start = new Date(t); start.setHours(0, 0, 0, 0);
  return (S.log || []).filter(l => l.ts >= start.getTime() && !l.re).length;
}
/** 今日已完成的「复习」次数（不含新词首学、不含等待期重测），用于分量/时间模式的复习上限扣减。
 *  旧日志没有 k 标记时按复习计（保守口径：宁可少放词，也不让上限失效）。 */
function reviewsToday(now) {
  const t = typeof now === 'number' ? now : Date.now();
  const start = new Date(t); start.setHours(0, 0, 0, 0);
  return (S.log || []).filter(l => l.ts >= start.getTime() && !l.re && l.k !== 'n').length;
}

/* ================= 每日目标设计器 =================
 * 设计依据（详见 .temp/sim/goal-research.md）：
 *   Anki 官方手册 Daily Limits：新卡/天 + 最大复习/天，复习上限用满后当日不再放复习卡；
 *   Anki Easy Days：周末等特定日减负，且不回溯改写已排间隔；Presets：预设可一键套用；
 *   Anki「Today only」：仅今日生效的临时限额；Simulator：按「每天多少分钟」估算工作量。
 *   百词斩：滑块设每日新词（新手 20–30 / 备考 40–60），复习量建议为新词的 1.2–1.8 倍。
 * 默认 goalMode='total' 且 weekendOn=false 时，换算结果与旧版完全一致（行为不变量）。 */
function effectiveGoal(now) {
  const t = typeof now === 'number' ? now : Date.now();
  const d = new Date(t);
  const dow = d.getDay();
  const isWeekend = dow === 0 || dow === 6;
  const factor = (S.weekendOn && isWeekend) ? S.weekendFactor : 1;
  const newTarget = Math.max(0, Math.round(S.dailyNew * factor));
  const mode = S.goalMode;
  let totalTarget, reviewCap;
  if (mode === 'time') {
    totalTarget = Math.max(5, Math.round(S.dailyMinutes * 60 / Math.max(5, S.paceSec) * factor));
    reviewCap = Math.max(0, totalTarget - newTarget);
  } else if (mode === 'split') {
    reviewCap = Math.max(0, Math.round(S.dailyReviewCap * factor));
    totalTarget = newTarget + reviewCap;
  } else {
    totalTarget = Math.max(1, Math.round(S.dailyTarget * factor));
    reviewCap = Infinity;   // 总量模式：目标只作进度分母，复习不限量（旧版行为）
  }
  let todayOnly = false;
  if (S.todayOnly && S.todayOnly.date === fmtDayKey(d) && S.todayOnly.total > 0) {
    totalTarget = S.todayOnly.total; todayOnly = true;
    if (mode !== 'total') reviewCap = Math.max(0, totalTarget - newTarget);
  }
  return { mode, newTarget, reviewCap, totalTarget, factor, isWeekend, todayOnly };
}
/** 预设模板（参考 Anki Presets 与百词斩新词/复习倍率区间；复习上限取新词的 2–3 倍作为当日口径） */
const GOAL_PRESETS = [
  { id: 'light', name: '轻量', dailyNew: 10, cap: 20, weekendOn: true, factor: 0.5, note: '通勤碎片时间' },
  { id: 'standard', name: '标准', dailyNew: 20, cap: 36, weekendOn: true, factor: 0.75, note: '每日稳态推进' },
  { id: 'sprint', name: '冲刺', dailyNew: 40, cap: 80, weekendOn: false, factor: 1, note: '考前集中加量' },
  { id: 'review', name: '复习为主', dailyNew: 5, cap: 150, weekendOn: false, factor: 1, note: '先清到期积压' }
];
function goalPreviewText(g) {
  const mins = Math.max(1, Math.round(g.totalTarget * S.paceSec / 60));
  const head = g.mode === 'time'
    ? '今日有效目标：' + g.totalTarget + ' 次（' + S.dailyMinutes + ' 分钟 ÷ ' + S.paceSec + ' 秒/词）'
    : g.mode === 'split'
      ? '今日有效目标：新词 ' + g.newTarget + ' + 复习上限 ' + g.reviewCap + ' = ' + g.totalTarget + ' 次'
      : '今日有效目标：' + g.totalTarget + ' 次（新词上限 ' + g.newTarget + '，复习不限量）';
  const tags = [];
  if (g.factor !== 1) tags.push((g.isWeekend ? '周末' : '倍率') + ' ×' + g.factor);
  if (g.todayOnly) tags.push('仅今日临时');
  return head + (tags.length ? ' · ' + tags.join(' · ') : '') + ' · 预计 ' + mins + ' 分钟';
}
function goalWarningText(g) {
  const now = Date.now();
  const dueCount = WORDS.filter(deckFilter).filter(e => SM2.due(S.words[e.w], now)).length;
  if (isFinite(g.reviewCap) && dueCount > g.reviewCap) {
    return '到期复习 ' + dueCount + ' 词超出今日上限 ' + g.reviewCap + '，其余 ' + (dueCount - g.reviewCap) + ' 词顺延到明天；积压较多时建议先套「复习为主」预设、暂缓新词。';
  }
  if (isFinite(g.reviewCap) && g.reviewCap < g.newTarget) {
    return '复习上限低于每日新词量，长期会让到期积压越滚越大，建议调高上限或调低新词。';
  }
  return '';
}
/** 目标相关设置变更后的统一重建：队列按新目标重算，旧快照作废（与切换词书同一条路径） */
function rebuildGoal() {
  undoStack.length = 0; quiz = null;
  buildStudyQueue(); renderStudy(); renderSidebar(); renderGoalDesigner();
}
function applyGoalPreset(id) {
  const p = GOAL_PRESETS.find(x => x.id === id);
  if (!p) return false;
  S.goalMode = 'split'; S.dailyNew = p.dailyNew; S.dailyReviewCap = p.cap;
  S.weekendOn = p.weekendOn; S.weekendFactor = p.factor;
  S.todayOnly = { date: '', total: 0 };
  save(); syncGoalUI(); rebuildGoal();
  toast('已套用「' + p.name + '」预设 · ' + p.note);
  return true;
}
function renderGoalDesigner() {
  const g = effectiveGoal();
  const pv = $('#goalPreview'); if (pv) pv.textContent = goalPreviewText(g);
  const wn = $('#goalWarn');
  if (wn) { const t = goalWarningText(g); wn.textContent = t; wn.style.display = t ? '' : 'none'; }
  const hid = $('#goalHidden');
  if (hid) {
    hid.textContent = queueHidden ? '本轮队列已按复习上限顺延 ' + queueHidden + ' 词，明天优先补上。' : '';
    hid.style.display = queueHidden ? '' : 'none';
  }
  const show = (id, on) => { const el = document.getElementById(id); if (el) el.style.display = on ? '' : 'none'; };
  show('goalTotalRow', g.mode === 'total');
  show('goalSplitRow', g.mode === 'split');
  show('goalTimeRows', g.mode === 'time');
  const wkf = document.getElementById('inpWeekendFactor');
  if (wkf) wkf.disabled = !S.weekendOn;   // 周末减负关闭时倍率不可编辑，避免误以为生效
  $$('#goalSeg button').forEach(b => b.classList.toggle('active', b.dataset.gm === S.goalMode));
  $$('#goalPresets button').forEach(b => {
    const p = GOAL_PRESETS.find(x => x.id === b.dataset.preset);
    b.classList.toggle('active', !!p && S.goalMode === 'split' && S.dailyNew === p.dailyNew &&
      S.dailyReviewCap === p.cap && S.weekendOn === p.weekendOn && S.weekendFactor === p.factor);
  });
}
/** 把状态回填到设计器控件（boot / 导入 / 重置 / 套用预设后调用） */
function syncGoalUI() {
  const g = id => document.getElementById(id);
  if (g('inpNew')) g('inpNew').value = S.dailyNew;
  if (g('inpTarget')) g('inpTarget').value = S.dailyTarget;
  if (g('inpReviewCap')) g('inpReviewCap').value = S.dailyReviewCap;
  if (g('inpMinutes')) g('inpMinutes').value = S.dailyMinutes;
  if (g('inpPace')) g('inpPace').value = S.paceSec;
  if (g('inpWeekend')) g('inpWeekend').checked = !!S.weekendOn;
  if (g('inpWeekendFactor')) g('inpWeekendFactor').value = S.weekendFactor;
  if (g('inpTodayOnly')) {
    g('inpTodayOnly').value = (S.todayOnly && S.todayOnly.date === dayKey() && S.todayOnly.total > 0) ? S.todayOnly.total : '';
  }
  renderGoalDesigner();
}

/* ================= 今日目标弹窗 =================
 * 入口：侧边栏底部「今日目标」（窄屏或侧栏折叠时为顶栏胶囊）。
 * 设计器不再占用数据管理页；改动即时生效，关闭方式：完成 / ✕ / Esc / 点遮罩。 */
let goalModalReturnFocus = null;
function isGoalModalOpen() {
  const m = document.getElementById('goalModal');
  return !!m && m.classList.contains('open');
}
/** 弹窗内可聚焦元素：排除 disabled 与被 inline display:none 收起的行（不依赖布局，jsdom 下同样可用） */
function goalModalFocusable() {
  const m = document.getElementById('goalModal'); if (!m) return [];
  return Array.from(m.querySelectorAll('button,input,select,textarea')).filter(el => {
    if (el.disabled) return false;
    for (let n = el; n && n !== m; n = n.parentElement) { if (n.style && n.style.display === 'none') return false; }
    return true;
  });
}
function openGoalModal() {
  const m = document.getElementById('goalModal'); if (!m) return;
  syncGoalUI();                       // 每次打开都回填当前设置与预览
  goalModalReturnFocus = document.activeElement;
  m.classList.add('open'); m.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  const f = m.querySelector('#goalSeg button.active') || goalModalFocusable()[0];
  if (f && typeof f.focus === 'function') { try { f.focus(); } catch (e) { } }
}
function closeGoalModal() {
  const m = document.getElementById('goalModal');
  if (!m || !m.classList.contains('open')) return;
  m.classList.remove('open'); m.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
  const back = goalModalReturnFocus; goalModalReturnFocus = null;
  if (back && typeof back.focus === 'function') { try { back.focus(); } catch (e) { } }
}

/** 刷词与听写共用的唯一评分管线：同一 ts 同时用于调度、日志与打卡。
 *  等待期内的“再学重测”记 re:1，不重复计入打卡，避免一次遗忘被算成两次复习。 */
function applyReview(state, e, q, view, now) {
  const ts = typeof now === 'number' ? now : Date.now();
  const dk = ensureStateNewToday(state, ts);
  const prev = state.words[e.w];
  const isNew = !prev;
  const retest = !!prev && prev.learning === true && prev.due > ts;
  const st = state.strategy === 'fsrs'
    ? FSRS.schedule(prev || FSRS.fresh(ts), q, ts, state.targetRetention)
    : SM2.schedule(prev || SM2.fresh(ts), q, ts);
  state.words[e.w] = st;
  updateMistakes(state, e.w, q, ts);
  if (isNew) state.newToday.n++;
  state.log.push(retest ? { w: e.w, ts, q, view, re: 1 } : { w: e.w, ts, q, view, k: isNew ? 'n' : 'r' });
  if (!retest) state.marks[dk] = (state.marks[dk] || 0) + 1;
  return { st, isNew, ts, day: dk, retest };
}
/** 错词本（P1）：q=2 入本累计 miss；q≥4 累计 ok，连续两次良好毕业移除；q=3 清零 ok 但保留。 */
function updateMistakes(state, w, q, ts) {
  if (!isPlainObject(state.mistakes)) state.mistakes = {};
  const m = state.mistakes[w];
  if (q === 2) {
    state.mistakes[w] = { miss: (m ? m.miss || 0 : 0) + 1, ok: 0, ts };
  } else if (q >= 4 && m) {
    const ok = (m.ok || 0) + 1;
    if (ok >= 2) delete state.mistakes[w];
    else state.mistakes[w] = { miss: m.miss || 0, ok, ts: m.ts || ts };
  } else if (q === 3 && m) {
    state.mistakes[w] = { miss: m.miss || 0, ok: 0, ts: m.ts || ts };
  }
}
function recordReview(e, q, view, now) {
  const result = applyReview(S, e, q, view, now);
  save();
  return result;
}

/* ================= 完整撤销（评分前增量快照，栈上限 20） ================= */
const UNDO_MAX = 20;
const undoStack = [];

/** 评分前增量快照：只深拷受影响词条（wordKeys），日志/打卡/生词本存计数器，队列浅拷。
 *  单条约 1KB（旧全量实现复制整份 S.words，1000 词条约 300KB，20 层最坏 6MB）。 */
function reviewSnapshot(wordKeys) {
  const day = dayKey();
  const keys = Array.isArray(wordKeys) ? wordKeys : (wordKeys ? [wordKeys] : []);   // 兼容单键字符串
  const words = {};
  keys.forEach(w => { words[w] = S.words[w] ? JSON.parse(JSON.stringify(S.words[w])) : null; });
  return {
    words,
    logLen: S.log.length,
    marksDay: day, oldMarks: S.marks[day],
    newToday: { date: S.newToday.date, n: S.newToday.n },
    starredLen: S.starred.length,
    mistakes: JSON.parse(JSON.stringify(S.mistakes || {})),
    dict: { date: S.dict.date, i: S.dict.i, ok: S.dict.ok, all: S.dict.all, list: S.dict.list.slice() },
    study: { queue: Q.slice(), qi, kinds: Array.from(qKind), lastMiss: lastMiss ? Object.assign({}, lastMiss) : null },
    dictation: { queue: DQ.slice(), di, ok: dictOk, all: dictAll }
  };
}
function pushUndoSnap(snap) {
  undoStack.push(snap);
  if (undoStack.length > UNDO_MAX) undoStack.shift();   // 超出 20 步丢弃最旧
}
function pushUndo(wordKeys) { pushUndoSnap(reviewSnapshot(wordKeys)); }

/** 把增量快照写回全局状态（不渲染、不落盘）；撤销与自检共用同一条回滚路径。 */
function applyUndoSnapshot(snap) {
  Object.keys(snap.words).forEach(w => {
    if (snap.words[w] === null) delete S.words[w];
    else S.words[w] = snap.words[w];
  });
  S.log.length = snap.logLen;
  if (snap.oldMarks === undefined) delete S.marks[snap.marksDay];
  else S.marks[snap.marksDay] = snap.oldMarks;
  S.newToday = snap.newToday;
  S.starred.length = snap.starredLen;
  if (snap.mistakes) S.mistakes = JSON.parse(JSON.stringify(snap.mistakes));   // 兼容无错词本字段的旧快照
  S.dict = normalizeDictSession(snap.dict);
  Q = snap.study.queue; qi = snap.study.qi; qKind = new Map(snap.study.kinds);
  lastMiss = snap.study.lastMiss || null;   // 兼容无该字段的旧快照
  DQ = snap.dictation.queue; di = snap.dictation.di; dictOk = snap.dictation.ok; dictAll = snap.dictation.all;
}

/** 真正的撤销：回滚评分的全部副作用并保存；Z 键与底部「撤销评分」按钮都走这里。 */
function undoLastReview() {
  if (!undoStack.length) { toast('没有可撤销的评分'); return false; }
  applyUndoSnapshot(undoStack.pop());
  save();
  renderStudy(); renderDictation(); renderSidebar(); renderProgress();
  toast('已撤销上一次评分' + (undoStack.length ? ' · 还可撤销 ' + undoStack.length + ' 次' : ''));
  return true;
}

/* 跨天重建：后台过夜切回、或页面开着跨午夜，都按今日计划重建队列与新词额度。
 * 否则会出现「顶部 0/N 与队列已清空并存」的错位（todayDone 实时算，而队列是昨天的）。 */
let activeDay = dayKey();
function checkDayRollover() {
  const d = dayKey();
  if (d === activeDay) return;
  activeDay = d;
  undoStack.length = 0;          // 昨日队列的旧快照不再适用
  buildStudyQueue();             // ensureNewToday 在内：跨天重置当日新词额度
  startDictation();
  renderStudy(); renderDictation(); renderSidebar(); renderProgress();
  toast('新的一天 · 队列已按今日计划重建');
}

/** 先转义 HTML，再按完整词形与词边界高亮，兼容连字符和多词词条。 */
function highlightExample(text, word) {
  const safeText = esc(text);
  const safeWord = esc(String(word == null ? '' : word).trim());
  if (!safeWord) return safeText;
  const pattern = safeWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return safeText.replace(new RegExp('\\b(' + pattern + ')\\b', 'i'), '<mark class="key">$1</mark>');
}

/* 邮票章面：按词条来源三态（考纲核心词→必背、高频词表→高频、开放库→扩展）。
 * 避免千卡一律「高频凭证」导致章面无信息且与真实标注不符。 */
function stampTierOf(e) {
  const src = String(e && e.src || '');
  if (src.indexOf('KyleBing') >= 0) return '扩展';
  if (src.indexOf('高频') >= 0) return '高频';
  return '必背';
}
function stampSVG(tier) {
  return '<div class="stamp" aria-hidden="true"><svg viewBox="0 0 104 124" xmlns="http://www.w3.org/2000/svg">' +
    '<rect x="5" y="5" width="94" height="114" fill="#FDFBF3" opacity=".92"/>' +
    '<rect x="5" y="5" width="94" height="114" fill="none" stroke="#C9AA79" stroke-width="5" stroke-dasharray="5 5"/>' +
    '<rect x="17" y="17" width="70" height="90" fill="none" stroke="#C9AA79" stroke-width="1.3" opacity=".7"/>' +
    '<path d="M52 36 l4.2 8.6 9.4 1.3 -6.8 6.7 1.6 9.4 -8.4 -4.4 -8.4 4.4 1.6 -9.4 -6.8 -6.7 9.4 -1.3 Z" fill="#E5A45F" opacity=".85"/>' +
    '<text x="52" y="88" text-anchor="middle" font-size="14" font-weight="700" fill="#8A6E44">CET·4</text>' +
    '<text x="52" y="101" text-anchor="middle" font-size="9" fill="#A98F6F">' + esc(tier) + '</text></svg></div>';
}

function renderStudy() {
  const e = Q[qi];
  const card = $('#wordCard');
  if (!e) {  // 今日队列完成
    card.dataset.state = 'open';
    card.style.display = 'none';
    quiz = null;
    const qb0 = $('#quizBox'); if (qb0) qb0.style.display = 'none';
    $('.stage-scroll').insertAdjacentHTML('afterbegin',
      '<div class="q-empty" id="doneCard" style="padding:26px;text-align:center;font-size:15px;line-height:2.2">今日队列已清空 ♡<br>已完成 <b style="color:var(--pink-deep)">' + todayDone() + '</b> 次复习 · 明天 SM-2 会安排新的到期词' +
      (queueHidden ? '<br>另有 <b>' + queueHidden + '</b> 词按复习上限顺延到明天' : '') +
      '<br>想加量？点侧边栏底部「今日目标」调整' +
      '<br><button class="btn btn-secondary" id="doneGoalBtn" style="margin-top:10px">调整今日目标</button></div>');
    const dgb = document.getElementById('doneGoalBtn'); if (dgb) dgb.onclick = openGoalModal;
    renderQueue(); renderSidebar();
    return;
  }
  const done = $('#doneCard'); if (done) done.remove();
  card.dataset.state = 'front';
  const qb = $('#quizBox');
  if (S.quizMode !== 'flip') {   // 主动回忆题型：隐藏翻卡，显示答题区
    card.style.display = 'none';
    if (qb) qb.style.display = '';
    if (!quiz || quiz.w.w !== e.w || quiz.mode !== S.quizMode) quiz = buildQuiz(e, S.quizMode);
    renderQuiz();
  } else {
    quiz = null;
    if (qb) qb.style.display = 'none';
    card.style.display = '';
  }
  $('#wordHero').textContent = e.w;
  const stEl = $('#stampTier'); if (stEl) stEl.textContent = stampTierOf(e);   // 邮票章面按词条来源三态
  $('#wordIpa').textContent = e.ipa;
  $('#wordPos').textContent = e.pos;
  $('#wordZh').textContent = e.zh;
  $('#wordSub').textContent = e.syn ? '同义 ' + e.syn : '';
  // 例句：HTML 转义后按完整词形高亮，避免截断前缀误伤其他单词
  $('#exEn').innerHTML = highlightExample(e.ex, e.w);
  $('#exZh').textContent = e.exZh;
  $('#exSrc').textContent = '来源：' + e.src + ' · ' + e.tag.map(t => TAGCN[t]).join(' / ');
  $('#btnStar').textContent = S.starred.includes(e.w) ? '★' : '☆';
  $('#btnStar').classList.toggle('on', S.starred.includes(e.w));
  $('#tabBody').textContent = '—';
  renderQueue(); renderSidebar();
}

function flipCard() {
  const card = $('#wordCard');
  if (card.dataset.state === 'front') { card.dataset.state = 'open'; }
}

/* 评分：q ∈ {2,3,4,5} */
function rateStudy(q, view) {
  view = view || 'study';
  const e = Q[qi]; if (!e) return;
  pushUndo(e.w);                    // 评分前增量快照，Z 键可回退
  const result = recordReview(e, q, view);
  const st = result.st;
  if (!quiz) {   // 翻卡模式在此反馈；题型模式由 answerQuiz 反馈，不重复
    FX.play(q >= 4 ? 'good' : 'bad');
    FX.flash(q >= 4 ? 'good' : 'bad', q >= 4 ? '已记下 · 下次间隔 ' + st.interval + ' 天' : '再学 · 10 分钟后回队');
  }
  if (q === 2) {           // 再学 / 答错：立即过卡，并在本轮稍后随机位置重现（只保留一份）
    Q.splice(qi, 1);
    reinsertFailed(Q, qi, e);
  } else { qi++; }
  renderStudy(); renderProgress();
  toast('已记下「' + ({ 2: '再学', 3: '困难', 4: '良好', 5: '简单' }[q]) + '」· ' + (q === 2 ? '已排到本轮稍后重现' : '下次间隔 ' + st.interval + ' 天'));
}

/* ================= 即时反馈（P0）：音效 + 光效，全部可降级 ================= */
const FX = (() => {
  let ctx = null;
  function tone(freqs, type, dur) {
    try {
      if (S.sound === false) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;                     // 无音频环境静默降级
      ctx = ctx || new AC();
      if (ctx.state === 'suspended') ctx.resume();
      const t0 = ctx.currentTime;
      freqs.forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0 + i * 0.09);
        g.gain.exponentialRampToValueAtTime(0.12, t0 + i * 0.09 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.09 + dur);
        o.connect(g); g.connect(ctx.destination);
        o.start(t0 + i * 0.09); o.stop(t0 + i * 0.09 + dur + 0.02);
      });
    } catch (e) { /* 音频不可用不影响评分 */ }
  }
  function play(kind) { kind === 'good' ? tone([660, 880], 'sine', 0.16) : tone([160], 'triangle', 0.22); }
  function flash(kind, text) {
    try {
      const layer = $('#fxLayer'); if (!layer) return;
      const cls = kind === 'good' ? 'fx-good' : 'fx-bad';
      layer.innerHTML = '<div class="fx-banner ' + cls + '">' + esc(text) + '</div>';
      const card = $('#wordCard');
      if (card) { card.classList.remove('fx-good', 'fx-bad'); void card.offsetWidth; card.classList.add(cls); }
      clearTimeout(flash._t);
      flash._t = setTimeout(() => { layer.innerHTML = ''; if (card) card.classList.remove('fx-good', 'fx-bad'); }, 900);
    } catch (e) { /* 反馈层缺失不影响主流程 */ }
  }
  return { play, flash };
})();

/* ================= 主动回忆题型（P0）：看义选词 / 听音辨词 / 错词本，全部走统一评分管线 ================= */
let quiz = null;   // {w, mode, opts, i, wrongCount, locked}
function hashSeed(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function seededPick(arr, n, seed) {
  const a = arr.slice(); let s = seed || 1;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a.slice(0, n);
}
/** 确定性选题：同一词同一题型选项稳定，便于复现与测试；干扰项释义不得与本词相同 */
function buildQuiz(e, mode) {
  const pool = WORDS.filter(x => x.w !== e.w && x.zh && x.zh !== e.zh);
  const distractors = seededPick(pool, 3, hashSeed(e.w + '|' + mode));
  const opts = seededPick(distractors.concat([e]), 4, hashSeed(e.w + '|pos'));
  return { w: e, mode, opts, i: opts.findIndex(o => o.w === e.w), wrongCount: 0, locked: false };
}
function quizPrompt(q) {
  if (q.mode === 'sound') return '听发音，选出正确的单词';
  if (q.mode === 'mist') return '错词本 · 选出正确释义';
  return '选出正确释义';
}
function renderQuiz() {
  const box = $('#quizBox'); if (!box || !quiz) return;
  const q = quiz;
  const isSound = q.mode === 'sound';
  let html = '<div class="quiz-prompt">' + esc(quizPrompt(q)) +
    (isSound ? ' <button class="play-mini" id="quizPlay" title="重听发音">▷</button>' : ' <b class="quiz-word">' + esc(q.w.w) + '</b>') +
    '</div><div class="quiz-opts">';
  q.opts.forEach((o, i) => {
    html += '<button class="quiz-opt" data-i="' + i + '"><i>' + (i + 1) + '</i><span>' + esc(isSound ? o.w : o.zh) + '</span></button>';
  });
  html += '</div><div class="quiz-hint" id="quizHint"></div>';
  box.innerHTML = html;
  $$('#quizBox .quiz-opt').forEach(b => b.onclick = () => answerQuiz(+b.dataset.i));
  const pl = $('#quizPlay'); if (pl) pl.onclick = () => say(q.w.w);
  if (isSound) say(q.w.w);   // 进入题目自动播一次；TTS 不可用静默降级
}
/** 答对→良好(4)；点错→立即揭示答案并过卡(2)，失败词插到本轮稍后随机位置。全部经 rateStudy 统一管线。
 *  取消「首错留卡重试 / 错两次才过卡」：依据 Anki Again 语义与 10 秒过卡建议、SuperMemo 失败即重置
 *  （详见 .temp/sim/reinsert-research.md 决策 A）。不用计时器自动推进，避免竞态且同步可测。
 *  重现间隔 3–8 张且反馈条已被下一次作答替换，重现已是真实回忆，故答对记良好；
 *  「困难(3)」仍由翻卡评分按钮提供，错词本「连续两次良好毕业」节奏不变。 */
function answerQuiz(i) {
  if (!quiz || quiz.locked) return;
  const q = quiz;
  const btns = $$('#quizBox .quiz-opt');
  if (btns[i] && btns[i].disabled) return;   // 已排除的干扰项不可再选（含键盘路径）
  const hint = $('#quizHint');
  if (i === q.i) {
    q.locked = true;
    if (btns[i]) btns[i].classList.add('right');
    const good = q.wrongCount === 0;
    FX.play(good ? 'good' : 'bad');
    FX.flash(good ? 'good' : 'bad', good ? '答对了 ♡' : '答对了 · 记为「良好」');
    rateStudy(good ? 4 : 3);
    lastMiss = null; renderMissStrip();   // 先评分再清反馈条：快照必须捕获失分前的值，撤销才能真回滚
    return;
  }
  q.wrongCount++;
  q.locked = true;   // 点错即过卡：不再给第二次机会，失败词稍后重现
  if (btns[i]) { btns[i].classList.add('wrong'); btns[i].disabled = true; }
  if (btns[q.i]) btns[q.i].classList.add('right');
  const ans = q.mode === 'sound' ? q.w.w : q.w.zh;
  if (hint) hint.textContent = '正确答案：' + ans;
  const miss = { w: q.w.w, zh: q.w.zh, ans: ans, mode: q.mode };
  FX.play('bad');
  FX.flash('bad', '正确答案：' + ans);
  rateStudy(2);
  lastMiss = miss; renderMissStrip();   // 先评分再写反馈条：同上，保证 20 步真撤销能回滚反馈条
}

/* ================= 中栏队列 ================= */
function renderQueue() {
  const list = $('#queueList');
  const cur = Q[qi];
  const due = [], fresh = [], mist = [];
  Q.forEach(e => {
    const k = qKind.get(e.w) || (S.words[e.w] ? 'due' : 'fresh');
    (k === 'mist' ? mist : k === 'due' ? due : fresh).push(e);
  });
  let html = '';
  if (mist.length) {
    html += '<div class="queue-group">错词本 · ' + mist.length + '</div>';
    mist.forEach(e => html += qrowHTML(e, e === cur));
  }
  if (due.length) {
    html += '<div class="queue-group">到期复习 · ' + due.length + '</div>';
    due.forEach(e => html += qrowHTML(e, e === cur));
  }
  if (fresh.length) {
    html += '<div class="queue-group">今日新词 · ' + fresh.length + '</div>';
    fresh.forEach(e => html += qrowHTML(e, e === cur));
  }
  if (queueHidden) html += '<div class="queue-note">复习上限已用满 · 另有 ' + queueHidden + ' 词顺延到明天</div>';
  if (!html) html = '<div class="q-empty">队列空空如也<br>今天已经全部完成 ♡<br>明天到期词会自动出现</div>';
  list.innerHTML = html;
  $('#qPill').textContent = Q.length + ' 张';
  $$('#queueList .qrow').forEach(r => r.onclick = () => {
    const w = r.dataset.w;
    qi = Math.max(0, Q.findIndex(e => e.w === w));
    renderStudy();
  });
  renderFocusMeta(); renderMissStrip();
}
/** 训练专注模式：刷词/听写整体隐藏词表面板（保留 DOM 与渲染），只留计数与进度。
 *  依据：Anki 学习界面只呈现当前卡，概览只给 New/Learning/To Review 三类计数，Browse 是独立屏；
 *  qwerty-learner 只给当前词 + 速度/正确率。不用 blur：词形长度/行数仍泄漏，DOM 文本可选中可查、读屏器可朗读。 */
function renderFocusMeta() {
  const app = document.getElementById('app');
  if (app) app.classList.toggle('focus-mode', !!FOCUS_VIEWS[curView]);
  const ql = document.getElementById('qLeft');
  if (ql) ql.innerHTML = '本轮剩余 <b>' + Math.max(0, Q.length - qi) + '</b> 张' +
    (queueHidden ? ' · 另有 ' + queueHidden + ' 词顺延明天' : '');
  const dl = document.getElementById('dictLeft');
  if (dl) dl.innerHTML = '本轮剩余 <b>' + Math.max(0, DQ.length - di) + '</b> 词';
}
/** 上一张失分反馈条：过卡不阻塞，但正确答案仍可读；下一次作答自动替换，可手动关闭。 */
function renderMissStrip() {
  const box = document.getElementById('missStrip'); if (!box) return;
  if (!lastMiss) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = '<span class="miss-mark" aria-hidden="true">✗</span>' +
    '<span>上一张失分 <b>' + esc(lastMiss.w) + '</b> · ' + esc(lastMiss.zh) +
    ' <em>已排到本轮稍后重现</em></span>' +
    '<button type="button" class="miss-x" id="missClose" title="关闭提示" aria-label="关闭失分提示">×</button>';
  const c = document.getElementById('missClose');
  if (c) c.onclick = () => { lastMiss = null; renderMissStrip(); };
}
function qrowHTML(e, active) {
  const kind = qKind.get(e.w) || (S.words[e.w] ? 'due' : 'fresh');
  const cls = 'qrow ' + (kind === 'due' || kind === 'mist' ? 'rev' : 'new') + (active ? ' active' : '');
  return '<button class="' + cls + '" data-w="' + esc(e.w) + '"><i class="qmark"></i><span><strong>' + esc(e.w) + '</strong><small>' + esc(e.zh) + '</small></span></button>';
}

/* ================= 侧栏 ================= */
function renderSidebar() {
  const now = Date.now();
  const pool = WORDS.filter(deckFilter);
  const due = pool.filter(e => SM2.due(S.words[e.w], now)).length;
  const learned = Object.keys(S.words).length;
  $('#nStudy').textContent = WORDS.length;
  $('#nDict').textContent = WORDS.length;
  $('#nWords').textContent = WORDS.length;
  $('#nDue').textContent = due;
  const goal = effectiveGoal(now);
  $('#nNew').textContent = Math.max(0, goal.newTarget - (S.newToday.date === dayKey() ? S.newToday.n : 0));
  $('#nStar').textContent = S.starred.length;
  const mc = $('#mistCount'); if (mc) mc.textContent = Object.keys(S.mistakes || {}).length;
  $('#dkAll').textContent = WORDS.length;
  DECKS.slice(1).forEach(d => { $('#dk' + d[0].toUpperCase() + d.slice(1)).textContent = WORDS.filter(e => e.tag.includes(d)).length; });
  const done = todayDone(), tgt = goal.totalTarget;
  $('#goalNum').textContent = done + '/' + tgt;
  const chip = document.getElementById('goalChipNum'); if (chip) chip.textContent = done + '/' + tgt;   // 窄屏/折叠时的顶栏入口同源
  const pct = Math.min(1, done / Math.max(1, tgt));
  $('#goalFg').setAttribute('stroke-dasharray', (pct * 94.2).toFixed(1) + ' 94.2');
  renderProgress();
}
function renderProgress() {
  const now = new Date();
  const start = new Date(now).setHours(0, 0, 0, 0);
  const lq = S.log.filter(l => l.ts >= start && !l.re);   // 与顶部数字同源：今日日志、不含等待期重测
  const c2 = lq.filter(l => l.q === 2).length, c3 = lq.filter(l => l.q === 3).length, c4 = lq.filter(l => l.q >= 4).length;
  const done = lq.length;
  // 三段按同一分母归一：未超目标按目标铺、超出目标按实际总量铺，总宽度恒 ≤ 100%，视觉与数字一致
  const denom = Math.max(1, effectiveGoal().totalTarget, done);
  $('#segLow').style.width = (c2 / denom * 100) + '%';
  $('#segMid').style.width = (c3 / denom * 100) + '%';
  $('#segHigh').style.width = (c4 / denom * 100) + '%';
  $('#progNum').textContent = done + '/' + effectiveGoal().totalTarget;
  // 标签行：当前词的题型标签
  const e = Q[qi];
  $('#tagRow').innerHTML = e ? e.tag.map(t => '<span class="gtag ' + ({ high: 'amber', read: 'blue', listen: 'pink', write: 'green', trans: 'kraft' }[t] || '') + '">' + TAGCN[t] + (t === 'high' ? '' : '') + '</span>').join('') + '<span class="gtag">' + esc(e.src) + '</span>' : '';
}

/* ================= 听写 ================= */
let DQ = [], di = 0, dictOk = 0, dictAll = 0;

/** 判断一份会话记录能否续用：当日、未完成、且每个词都在当前词库里。 */
function resumeDictationFrom(d, hasWord) {
  if (!isPlainObject(d) || !Array.isArray(d.list) || d.list.length === 0) return null;
  const i = Number(d.i) || 0;
  if (i >= d.list.length) return null;
  if (d.list.some(w => typeof w !== 'string' || !hasWord(w))) return null;
  return { list: d.list, i, ok: Number(d.ok) || 0, all: Number(d.all) || 0 };
}
/** 生成新一轮听写队列，并把会话写入 S 持久化（随 JSON / 云备份一起迁移）。 */
function startDictation() {
  DQ = buildDictationQueue(WORDS, S, deckFilter);
  di = 0; dictOk = 0; dictAll = 0;
  S.dict = { date: dayKey(), list: DQ.map(e => e.w), i: 0, ok: 0, all: 0 };
  if (S.dict.list.length) save();
  renderDictation();
}
/** 进入听写页优先续用当日会话（含刚做完的收尾展示），切页/刷新不再丢进度。 */
function resumeDictation() {
  const d = S.dict;
  if (d && d.date === dayKey() && Array.isArray(d.list) && d.list.length
      && d.list.every(w => typeof w === 'string' && entryOf(w))) {
    DQ = d.list.map(w => entryOf(w));
    di = Math.min(Number(d.i) || 0, DQ.length);
    dictOk = Number(d.ok) || 0; dictAll = Number(d.all) || 0;
    renderDictation();
  } else {
    startDictation();
  }
}
function renderDictation() {
  const e = DQ[di];
  const banner = $('#dictBanner');
  $('#dictSession').innerHTML = '本次听写 <b>' + dictOk + '</b> 对 / ' + dictAll;
  renderFocusMeta();
  if (!e) {
    banner.innerHTML = '<div class="dict-banner ok">今日听写材料已用完 ♡<br>本轮 <b>' + dictOk + '</b> 对 / ' + dictAll + '，先去刷词或稍后再来</div>'
      + '<button class="btn btn-primary btn-block" id="btnDictRestart" style="margin-top:12px">重新听写一轮</button>';
    $('#dictInput').value = '';
    const btn = $('#btnDictRestart');
    if (btn) btn.onclick = () => { startDictation(); toast('已重新生成本轮听写队列'); };
    return;
  }
  $('#dictInput').value = '';
  banner.innerHTML = '';
}
function dictNext() { di++; }
function dictCheck() {
  const e = DQ[di]; if (!e) return;
  pushUndo(e.w);                    // 听写核对前同样快照，撤销与刷词共用一条栈
  const r = DICTATION.judge($('#dictInput').value, e.w);
  dictAll++;
  let q;
  if (r.ok) {
    q = 4; dictOk++;
    $('#dictBanner').innerHTML = '<div class="dict-banner ok">✓ 拼写正确' + (r.variant ? '（英美变体等同）' : '') + '——<b>' + esc(e.w) + '</b> ' + esc(e.ipa) + ' · ' + esc(e.zh) + '</div>';
  } else {
    q = 2;
    if (!S.starred.includes(e.w)) S.starred.push(e.w);
    $('#dictBanner').innerHTML = '<div class="dict-banner no">✗ 正确拼写：<b>' + esc(e.w) + '</b> ' + esc(e.ipa) + '<br>已自动收进生词本，本轮稍后再学一次</div>';
  }
  if (q === 2) reinsertFailed(DQ, di + 1, e);   // 答错过卡，本轮稍后随机位置重测，只保留一份
  dictNext();
  // 会话进度先写进 S，再走统一评分管线；recordReview 内部的 save() 会一并持久化
  S.dict = { date: dayKey(), list: DQ.map(x => x.w), i: Math.min(di, DQ.length), ok: dictOk, all: dictAll };
  recordReview(e, q, 'dictation');
  renderDictation(); renderSidebar();
}
function dictHint() {
  const e = DQ[di]; if (!e) return;
  const h = DICTATION.hint($('#dictInput').value, e.w);
  toast('提示：下一个字母是「' + h + '」');
}

/* ================= 速查 ================= */
let lkTag = 'all', lkOffset = 60;
function lookupOverflowText(total, limit) {
  const max = typeof limit === 'number' ? limit : 60;
  const rest = Math.max(0, total - max);
  return rest ? '仅显示前 ' + max + ' 条，还有 ' + rest + ' 条，请细化关键词' : '';
}
function renderLookup() {
  const q = ($('#lkQ').value || '').trim().toLowerCase();
  const res = WORDS.filter(e =>
    (lkTag === 'all' || e.tag.includes(lkTag)) &&
    (!q || e.w.toLowerCase().includes(q) || e.zh.includes(q) || (e.syn || '').toLowerCase().includes(q))
  );
  $('#lkCount').textContent = '共 ' + res.length + ' 词' + (q ? ' · 命中「' + esc(q) + '」' : '');
  const rows = res.slice(0, lkOffset).map(e =>
    '<div class="lk-row" data-w="' + esc(e.w) + '">' +
    '<span class="w">' + esc(e.w) + (S.starred.includes(e.w) ? ' <span class="star">★</span>' : '') + '</span>' +
    '<span class="m">' + esc(e.pos) + ' ' + esc(e.zh) + '</span>' +
    '<span class="t">' + e.tag.map(t => '<span class="gtag ' + ({ high: 'amber', read: 'blue', listen: 'pink', write: 'green', trans: 'kraft' }[t] || '') + '">' + TAGCN[t] + '</span>').join('') + '</span></div>'
  ).join('');
  const rest = Math.max(0, res.length - Math.min(res.length, lkOffset));
  const more = rest > 0 ? '<button class="lk-more-btn" id="lkMore">展开更多 · 还有 ' + rest + ' 条</button>' : '';
  $('#lkList').innerHTML = rows
    ? rows + more
    : '<div class="q-empty">没有找到「' + esc(q) + '」<br>换个关键词试试</div>';
  $$('#lkList .lk-row').forEach(r => r.onclick = () => showDetail(r.dataset.w));
  const mb = $('#lkMore');
  if (mb) mb.onclick = () => { lkOffset += 60; renderLookup(); };
}
let lkCur = null;
function showDetail(w) {
  const e = entryOf(w); if (!e) return;
  lkCur = e;
  const d = $('#lkDetail');
  d.innerHTML =
    '<article class="word-card" data-state="open" data-skin="' + esc(S.skin) + '">' +
    '<div class="card-head"><div><div class="word-hero">' + esc(e.w) + '</div>' +
    '<div class="word-phonetic"><span class="ipa">' + esc(e.ipa) + '</span>' +
    '<button class="play-mini" id="lkSpeak">▷</button></div></div>' +
    stampSVG(stampTierOf(e)) +
    '<button class="bookmark-btn' + (S.starred.includes(e.w) ? ' on' : '') + '" id="lkStar">' + (S.starred.includes(e.w) ? '★' : '☆') + '</button></div>' +
    '<div class="word-meaning"><span class="pos">' + esc(e.pos) + '</span><span class="zh">' + esc(e.zh) + '</span><span class="sub">' + (e.syn ? '同义 ' + esc(e.syn) : '') + '</span></div>' +
    '<div class="detail-block open"><div class="fold-head"><span class="chev" style="transform:rotate(90deg)">▸</span><span>典型例句 ☆☆</span></div>' +
    '<div class="fold-body"><div><div class="ex-box"><div class="ex-en">' + esc(e.ex) + '</div>' +
    '<div class="ex-zh">' + esc(e.exZh) + '</div><div class="src">来源：' + esc(e.src) + '</div></div></div></div></div>' +
    '<div class="grade-row"><button class="grade listen" id="lkAi">✦ AI 讲解</button>' +
    '<button class="grade easy" id="lkPractice">刷这张卡</button></div></article>';
  $('#lkSpeak').onclick = () => say(e.w);
  $('#lkStar').onclick = () => { toggleStar(e.w); showDetail(w); renderLookup(); };
  $('#lkAi').onclick = () => { openDrawer(); dwAI(e); };
  $('#lkPractice').onclick = () => {
    const i = Q.findIndex(x => x.w === w);
    if (i >= 0) { qi = i; } else {
      Q.splice(qi, 0, e);
      qKind.set(e.w, S.words[e.w] ? 'due' : 'fresh');
    }
    setView('study'); renderStudy();
  };
}
function toggleStar(w) {
  const i = S.starred.indexOf(w);
  if (i >= 0) S.starred.splice(i, 1); else S.starred.push(w);
  save();
  toast(i >= 0 ? '已移出生词本' : '已加入生词本');
}

/* ================= 统计 ================= */
function renderStats() {
  const st = computeStats(WORDS, S);
  $('#stTotal').textContent = st.total.toLocaleString('en-US');
  $('#stRate').textContent = st.correctRate + '%';
  $('#stStreak').textContent = st.streak + ' 天';
  $('#stMastered').textContent = st.mastered;
  $('#masteryHead').textContent = '分项掌握度 · CET-4 加权 ' + st.weightedMastery + '%';
  const max = Math.max(1, ...st.cells);
  $('#heat').innerHTML = st.cells.map(n => '<i class="' + (n ? 'l' + Math.min(4, Math.ceil(n / (max / 4))) : '') + '" title="' + n + ' 次"></i>').join('');
  const colors = { listen: '#7FA3BA', read: '#7CA56C', write: '#E5A45F', trans: '#E8A0B4' };
  $('#barRows').innerHTML = ['listen', 'read', 'write', 'trans'].map(t =>
    '<div class="bar-row"><span><span class="gtag ' + ({ listen: 'blue', read: 'green', write: 'amber', trans: 'pink' }[t]) + '">' + TAGCN[t] + ' ' + Math.round(st.weights[t] * 100) + '%</span></span>' +
    '<div class="bar-track"><div class="bar-fill" style="width:' + st.tm[t] + '%;--barc:' + colors[t] + '"></div></div><span>' + st.tm[t] + '%</span></div>').join('');
}

/* ================= 打卡与计划 ================= */
function renderCheckin() {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth();
  $('#calTitle').textContent = y + ' 年 ' + (m + 1) + ' 月 · 打卡日历';
  const first = new Date(y, m, 1);
  let offset = (first.getDay() + 6) % 7;          // 周一为首列
  const days = new Date(y, m + 1, 0).getDate();
  let html = '';
  for (let i = 0; i < offset; i++) html += '<div class="cal-cell blank"></div>';
  for (let d = 1; d <= days; d++) {
    const k = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    const done = (S.marks[k] || 0) > 0, isToday = k === dayKey();
    html += '<div class="cal-cell' + (done ? ' done' : '') + (isToday ? ' today' : '') + '" title="' + k + (done ? ' · ' + S.marks[k] + ' 次' : '') + '">' + d + '</div>';
  }
  $('#calGrid').innerHTML = html;
  const st = computeStats(WORDS, S);
  $('#streakLine').innerHTML = '🔥 连续打卡 <b>' + st.streak + '</b> 天 · 今日 <b>' + todayDone() + '</b> 次复习';
  renderPlan();
}
function calculatePlan(examDate, words, state, now) {
  const ts = typeof now === 'number' ? now : Date.now();
  const exam = new Date(examDate + 'T00:00:00').getTime();
  const rawDays = Math.ceil((exam - ts) / 864e5);
  const expired = !isFinite(rawDays) || rawDays <= 0;
  const days = expired ? 0 : rawDays;
  const remain = words.filter(e => !state.words[e.w]).length;
  const per = !expired && remain > 0
    ? Math.min(80, Math.max(1, Math.ceil(remain / Math.max(1, Math.floor(days * 0.55)))))
    : 0;
  return { days, expired, remain, per };
}
function renderPlan() {
  const plan = calculatePlan(S.examDate, WORDS, S);
  const days = plan.days, remain = plan.remain, per = plan.per;
  $('#examDays').textContent = days;
  if (plan.expired) {
    $('#planList').innerHTML = '<div class="q-empty">考试日期已到、已过或无效。更新考试日期后，会重新计算每日新词量。</div>' +
      '<button class="btn btn-primary btn-block" id="btnPlanExam">更新考试日期</button>';
    $('#btnPlanExam').onclick = () => { setView('manage'); $('#inpExam').focus(); };
    return;
  }
  const wk = n => { const d = new Date(Date.now() + n * 864e5); return (d.getMonth() + 1) + '.' + d.getDate(); };
  // 建议量只在用户点「采纳」时写入 S.dailyNew，不再自动改写用户手动调低的设置
  const suggest = per > 0 && per !== S.dailyNew;
  const baseDesc = remain > 0
    ? '新词建议每日 <b>' + per + '</b> 个，全部走完 ' + WORDS.length + ' 词库，隔天复习按 SM-2 自动排' +
      (suggest
        ? '；当前设置为 ' + S.dailyNew + '。<button class="btn btn-primary btn-block" id="btnPlanAdopt" style="margin-top:10px">采纳建议：每日新词 ' + per + '</button>'
        : '（与学习设置一致）')
    : '内置词库已学完，保持到期复习即可；每日新词量保持原值，可在「考点速查」中回看整张卡片';
  $('#planList').innerHTML =
    planItem('p1', '基础期', wk(0) + ' — ' + wk(Math.min(60, Math.floor(days * .35))), baseDesc) +
    planItem('p2', '强化期', wk(Math.floor(days * .35) + 1) + ' — ' + wk(Math.floor(days * .7)), '以到期复习为主，听写错词重点二刷；生词本控制在 <b>30</b> 词以内') +
    planItem('p3', '冲刺期', wk(Math.floor(days * .7) + 1) + ' — 考前 3 天', '写作词 + 翻译词过一遍，高频搭配整块记忆；每日一套听写自测') +
    planItem('p4', '考前几天', '考前 3 天 — 考试日', '只看生词本与错词，早睡调整状态。你已经把打卡坚持到最后一格了');
  const adopt = $('#btnPlanAdopt');
  if (adopt) adopt.onclick = () => {
    S.dailyNew = per; save();
    $('#inpNew').value = per;
    renderPlan(); rebuildGoal();
    toast('已采纳建议：每日新词 ' + per + ' 个');
  };
}
function planItem(cls, name, when, desc) {
  return '<div class="plan-item"><span class="ph ' + cls + '">' + name + '</span><div class="pd"><b>' + when + '</b><br>' + desc + '</div></div>';
}

/* ================= AI 抽屉 ================= */
function openDrawer() { $('#drawer').classList.add('open'); }
function closeDrawer() { $('#drawer').classList.remove('open'); }
let dwCur = null;
function dwAI(e) {
  dwCur = e;
  $('#dwContext').innerHTML = '<b>' + esc(e.w) + '</b> ' + esc(e.ipa) + ' · ' + esc(e.pos) + ' ' + esc(e.zh) + '<br>例句：' + esc(e.ex);
  $('#dwMsg').innerHTML = '<div class="msg ai">' + AI.explain(e) + '</div>';
  $('.dw-badge').innerHTML = '<i class="dot"></i>本地规则 · 离线可用';
  requestCloudAI('请讲解这个词的词根、高频搭配和例句', e);
}
function appendCloudAnswer(answer) {
  const safe = esc(answer).replace(/\n/g, '<br>');
  $('#dwMsg').insertAdjacentHTML('beforeend', '<div class="msg ai"><b>云端补充</b><br>' + safe + '</div>');
  $('#dwMsg').scrollTop = 1e5;
  $('.dw-badge').innerHTML = '<i class="dot"></i>本地讲解 + 云端补充';
}
function requestCloudAI(question, e) {
  if (!e || !window.cloudBridge) return;
  window.cloudBridge.askAI(question, e.w, {
    ipa: String(e.ipa || ''), zh: String(e.zh || ''), ex: String(e.ex || '')
  }, function (answer) { if (answer) appendCloudAnswer(answer); });
}
function dwSend() {
  const v = $('#dwInput').value.trim(); if (!v) return;
  const e = dwCur || (Q[qi] ? Q[qi] : null) || lkCur;
  $('#dwMsg').insertAdjacentHTML('beforeend', '<div class="msg user">' + esc(v) + '</div>');
  $('#dwInput').value = '';
  setTimeout(() => {
    $('#dwMsg').insertAdjacentHTML('beforeend', '<div class="msg ai">' + AI.answer(v, e) + '</div>');
    $('#dwMsg').scrollTop = 1e5;
  }, 300);
  requestCloudAI(v, e);
}

/* ================= 数据管理 ================= */
function download(name, content, mime) {
  const blob = new Blob([content], { type: mime || 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function exportJSON() {
  download('词岸备份-' + dayKey() + '.json', JSON.stringify(S, null, 1), 'application/json');
  toast('已导出 JSON 备份，换设备时在「数据管理」导入');
}
function csvCell(v) {
  const s = String(v == null ? '' : v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function csvRow(cells) { return cells.map(csvCell).join(','); }
function exportCSV() {
  if (!S.starred.length) { toast('生词本还是空的，先收集几个词'); return; }
  const rows = S.starred.map(w => {
    const e = entryOf(w);
    return e ? csvRow([e.w, e.ipa, e.pos + ' ' + e.zh, e.src]) : csvRow([w]);
  });
  download('生词本-' + dayKey() + '.csv', '\uFEFF' + csvRow(['单词', '音标', '释义', '出处']) + '\n' + rows.join('\n'), 'text/csv;charset=utf-8');
  toast('已导出 ' + S.starred.length + ' 个生词（CSV 可直接用 Excel 打开）');
}

function cloudAvailable() {
  return !!(window.cloudBridge && window.cloudBridge.isAvailable());
}
function syncCloudUI() {
  const up = $('#btnCloudUpload'), down = $('#btnCloudDownload'), status = $('#cloudStatus');
  if (!up || !down || !status) return;
  const ok = cloudAvailable();
  up.disabled = !ok; down.disabled = !ok;
  status.textContent = ok
    ? '当前在 App 壳内运行。云备份为可选增强，上传前请先在原生「设置」页启用并配置云端。'
    : '纯浏览器环境没有原生云桥，云备份按钮已停用；请使用上方 JSON 导出 / 导入，学习功能不受影响。';
}
function setCloudBusy(busy) {
  const ok = cloudAvailable();
  $('#btnCloudUpload').disabled = busy || !ok;
  $('#btnCloudDownload').disabled = busy || !ok;
}
function reportCloudResult(ok, message) {
  if (window.cloudBridge) window.cloudBridge.send('backup.result', { ok: !!ok, message: String(message || '') });
}
function uploadCloud() {
  if (!cloudAvailable()) { syncCloudUI(); reportCloudResult(false, '原生云桥不可用，请使用 JSON 导出'); return; }
  save();
  setCloudBusy(true); $('#cloudStatus').textContent = '正在上传本机备份…';
  window.cloudBridge.uploadBackup(function (ok, message) {
    setCloudBusy(false);
    const text = ok ? '云备份上传成功。' : '上传未完成：' + (message || '云端不可用，本地数据未受影响');
    $('#cloudStatus').textContent = text;
    toast(ok ? '云备份已上传' : '上传失败，本地数据未受影响');
    reportCloudResult(ok, text);
  });
}
function downloadCloud() {
  if (!cloudAvailable()) { syncCloudUI(); reportCloudResult(false, '原生云桥不可用，请用 JSON 导入'); return; }
  if (!confirm('从云端恢复会覆盖本机学习记录。建议先导出 JSON 备份，确定继续吗？')) {
    reportCloudResult(false, '已取消恢复，本机数据未改动');
    return;
  }
  setCloudBusy(true); $('#cloudStatus').textContent = '正在读取云端备份…';
  window.cloudBridge.downloadBackup(function (ok, message) {
    setCloudBusy(false);
    const text = ok ? '恢复成功，即将刷新。' : '未恢复：' + (message || '云端不可用，本机数据未改动');
    $('#cloudStatus').textContent = text;
    if (!ok) toast('恢复未完成，本机数据未改动');
    reportCloudResult(ok, text);
  });
}

/* ================= 自检（供测试与现场校验） ================= */
function selfTest() {
  const T = []; const t = (n, c) => T.push([n, !!c]);
  const t0 = new Date(2026, 0, 2, 12, 0, 0, 0).getTime();
  // SM-2：注入固定时刻，避免自检受真实时间影响
  let st = SM2.fresh(t0);
  st = SM2.schedule(st, 4, t0); t('SM-2 首评良好 → 间隔 1 天', st.interval === 1);
  st = SM2.schedule(st, 4, t0); t('SM-2 次评良好 → 间隔 6 天', st.interval === 6);
  const ef0 = st.ef;
  st = SM2.schedule(st, 5, t0); t('SM-2 简单 → 先用新 EF 算间隔且 EF 上调', st.interval === 15.6 && st.ef > ef0);
  let hard = SM2.fresh(t0), good = SM2.fresh(t0);
  for (let i = 0; i < 3; i++) { hard = SM2.schedule(hard, 3, t0); good = SM2.schedule(good, 4, t0); }
  t('SM-2 困难档间隔低于良好档', hard.interval === 3.6 && hard.interval < good.interval);
  const st2 = SM2.schedule({ ef: 2.5, interval: 6, reps: 2, due: t0 }, 2, t0);
  t('SM-2 再学 → learning 标记与 10 分钟等待', st2.due - t0 === 10 * 60 * 1000 && st2.reps === 0 && st2.learning === true);
  const learningState = { words: { abandon: st2 }, dailyNew: 0, newToday: { date: dayKey(new Date(t0)), n: 0 } };
  t('再学等待期内不重复进入到期队列', buildQueue(WORDS, learningState, () => true, t0).queue.length === 0);
  t('再学等待结束后可重新入队', buildQueue(WORDS, learningState, () => true, t0 + 10 * 60 * 1000 + 1).queue.some(e => e.w === 'abandon'));
  // 等待期内的重测不重复计入打卡与今日次数
  const reState = JSON.parse(JSON.stringify(DEFAULTS));
  reState.words.abandon = st2;
  const reRes = applyReview(reState, entryOf('abandon'), 4, 'study', t0);
  t('再学重测不重复计数打卡', reRes.retest === true && reState.log[reState.log.length - 1].re === 1 && !(reState.marks[dayKey(new Date(t0))] > 0));
  // 完整撤销：栈上限与回滚完整性（走与真实撤销同一条 applyUndoSnapshot 路径）
  undoStack.length = 0;
  for (let i = 0; i < 25; i++) pushUndoSnap({ marker: i });
  t('撤销：栈上限 20，超出丢弃最旧', undoStack.length === 20 && undoStack[0].marker === 5 && undoStack[19].marker === 24);
  undoStack.length = 0;
  const undoKeep = JSON.parse(JSON.stringify({ words: S.words, log: S.log, marks: S.marks, newToday: S.newToday }));
  const undoSnap = reviewSnapshot([WORDS[0].w]);
  const undoTs = Date.now();
  applyReview(S, WORDS[0], 4, 'study', undoTs);
  applyUndoSnapshot(undoSnap);
  t('撤销：单词/日志/打卡/新词计数完整回滚',
    JSON.stringify(S.words) === JSON.stringify(undoKeep.words)
    && JSON.stringify(S.log) === JSON.stringify(undoKeep.log)
    && JSON.stringify(S.marks) === JSON.stringify(undoKeep.marks)
    && JSON.stringify(S.newToday) === JSON.stringify(undoKeep.newToday));
  // 真实链路：rateStudy 评分 → undoLastReview 回滚（底部按钮与 Z 键走同一实现）
  const liveKeep = JSON.parse(JSON.stringify({ log: S.log, marks: S.marks, words: S.words }));
  buildStudyQueue();
  rateStudy(4, 'study');
  t('撤销：评分会压入一条可撤销快照', undoStack.length === 1 && S.log.length === liveKeep.log.length + 1);
  undoLastReview();
  t('撤销：undoLastReview 完整复原状态', JSON.stringify(S.log) === JSON.stringify(liveKeep.log)
    && JSON.stringify(S.marks) === JSON.stringify(liveKeep.marks)
    && JSON.stringify(S.words) === JSON.stringify(liveKeep.words) && undoStack.length === 0);
  t('撤销：底部按钮已接真撤销', typeof $('#dockPrev').onclick === 'function');
  // 数据一致性：评分、日志与打卡共用同一个时间戳
  const testState = JSON.parse(JSON.stringify(DEFAULTS));
  const crossTs = new Date(2026, 11, 10, 23, 59, 59, 999).getTime();
  const review = applyReview(testState, WORDS[0], 4, 'study', crossTs);
  t('评分日志与打卡日期一致', testState.log[0].ts === crossTs && review.day === dayKey(new Date(crossTs)) && testState.marks[review.day] === 1);
  t('刷词与听写共用统一评分管线', /recordReview\(/.test(rateStudy.toString()) && /recordReview\(/.test(dictCheck.toString()));
  // 判分
  t('判分：大小写与空格归一', DICTATION.judge('  Colour ', 'colour').ok === true);
  t('判分：英美变体等同', DICTATION.judge('realise', 'realize').ok === true);
  t('判分：错拼判错', DICTATION.judge('acount', 'account').ok === false);
  t('提示：按已拼前缀给出下一字母', DICTATION.hint('accomp', 'accomplish') === 'l');
  // 队列与听写新词额度
  const queueState = { words: {}, dailyNew: 3, newToday: { date: dayKey(new Date(t0)), n: 0 } };
  const r = buildQueue(WORDS, queueState, () => true, t0);
  t('队列：新词数受每日上限约束', r.fresh.length === 3 && r.queue.length === 3);
  const rolloverState = { words: {}, dailyNew: 3, newToday: { date: dayKey(new Date(2026, 0, 1)), n: 3 } };
  t('队列：跨天重新发放新词额度', buildQueue(WORDS, rolloverState, () => true, t0).fresh.length === 3);
  t('听写：全新状态不抽取新词', buildDictationQueue(WORDS, queueState, () => true, t0).length === 0);
  t('听写：等待中的再学词不重复抽取', buildDictationQueue(WORDS, learningState, () => true, t0).length === 0);
  // 听写会话可持久化、可续用：当日未完成 → 可恢复；已完成 / 含未知词 → 重新生成
  const inDict = w => WORDS.some(e => e.w === w);
  const sess = resumeDictationFrom({ date: dayKey(), list: [WORDS[0].w, WORDS[1].w], i: 1, ok: 2, all: 3 }, inDict);
  t('听写：当日未完成会话可续用', sess !== null && sess.i === 1 && sess.ok === 2 && sess.all === 3);
  t('听写：已完成会话不续用', resumeDictationFrom({ date: dayKey(), list: [WORDS[0].w], i: 1, ok: 1, all: 1 }, inDict) === null);
  t('听写：含未知词的会话不续用', resumeDictationFrom({ date: dayKey(), list: ['__nope__'], i: 0, ok: 0, all: 0 }, inDict) === null);
  // 统计
  const stat = computeStats(WORDS, S);
  t('统计：字段齐全且为数值', [stat.total, stat.correctRate, stat.streak, stat.mastered].every(x => typeof x === 'number'));
  t('统计：热力格 84 格', stat.cells.length === 84);
  const weightWords = [
    { w: '__listen', tag: ['listen'] }, { w: '__read', tag: ['read'] },
    { w: '__write', tag: ['write'] }, { w: '__trans', tag: ['trans'] }
  ];
  const weightState = { log: [], marks: {}, words: {
    __listen: { interval: 21 }, __read: { interval: 21 }, __write: { interval: 0 }, __trans: { interval: 0 }
  } };
  const weighted = computeStats(weightWords, weightState);
  t('统计：听读 35%、写译 15% 真实加权', weighted.weightedMastery === 70 && weighted.weights.listen === 0.35 && weighted.weights.trans === 0.15);
  // 没学任何带题型标签的词时，掌握度退化为全部已学词整体掌握度，不再显示 0%
  const plainWords = [{ w: '__plain', tag: [] }];
  t('统计：无题型标签时掌握度不归零', computeStats(plainWords, { log: [], marks: {}, words: { __plain: { interval: 21 } } }).weightedMastery === 100);
  // 速查、例句高亮与备考计划
  t('速查：超过 60 条提示剩余数量', lookupOverflowText(142, 60) === '仅显示前 60 条，还有 82 条，请细化关键词');
  t('高亮：完整词形不误伤同前缀单词', highlightExample('Accounting comes before account.', 'account') === 'Accounting comes before <mark class="key">account</mark>.');
  t('高亮：连字符词条按整体匹配', highlightExample('It is well-known.', 'well-known') === 'It is <mark class="key">well-known</mark>.');
  const pastPlan = calculatePlan('2025-01-01', WORDS, { words: {} }, t0);
  t('计划：已过考期进入明确兜底分支', pastPlan.expired && pastPlan.days === 0 && pastPlan.per === 0);
  const manyWords = Array.from({ length: 1000 }, (_, i) => ({ w: 'demo-' + i }));
  t('计划：每日新词建议量封顶 80', calculatePlan('2026-01-03', manyWords, { words: {} }, t0).per === 80);
  // 序列化与 CSV 转义
  const j = JSON.parse(JSON.stringify(S));
  t('状态可 JSON 序列化往返', j.dailyNew === S.dailyNew && Array.isArray(j.log));
  t('CSV：逗号字段自动加引号', csvRow(['a,b', 'c']) === '"a,b",c');
  t('CSV：引号与换行正确转义', csvRow(['c"d', 'e\nf']) === '"c""d","e\nf"');
  // 词库及重复加载保护
  t('词库 ≥ 120 条（赛题演示数据 ≥ 20 条）', WORDS.length >= 120);
  const dup = WORDS.map(e => e.w).filter((w, i, a) => a.indexOf(w) !== i);
  t('词库无重复词条', dup.length === 0);
  // 字段语义边界（NOTICE.md §4）：开放词库词条不冒充词根；rel 覆盖足够支撑记忆法页签
  t('词库：开放词库词条不冒充词根', WORDS.filter(e => e.src === 'KyleBing 四级开放词库').every(e => !e.root));
  t('词库：同根/派生词字段覆盖充足', WORDS.filter(e => e.rel).length >= 800);
  const first = WORDS[0], wordCount = WORDS.length;
  const added = W(first.w, first.ipa, first.pos, first.zh, first.en, first.ex, first.exZh, first.tag, first.src, first.syn, first.root, first.coll);
  t('词库重复写入会被拒绝', added === false && WORDS.length === wordCount);
  // 桥接 once 自移除不能使 dispatch 跳过其他监听器
  let onceCount = 0;
  const dispatchOrder = [];
  const persistent = () => dispatchOrder.push('persistent');
  if (window.cloudBridge) {
    window.cloudBridge.once('__selftest', () => { onceCount++; dispatchOrder.push('once'); });
    window.cloudBridge.on('__selftest', persistent);
    window.cloudBridge.dispatch({ type: '__selftest', payload: '' });
    window.cloudBridge.dispatch({ type: '__selftest', payload: '' });
    window.cloudBridge.off('__selftest', persistent);
  }
  t('云桥 once 回调只执行一次', onceCount === 1);
  t('云桥 dispatch 使用快照且不跳过监听器', dispatchOrder.join(',') === 'once,persistent,persistent');
  // 渲染
  // R9 用户明确要求新增阅读/听力/作文/套卷/导入/笔记/错题本：7→14；总数 58 项不变，仅更新结构期望值。
  t('DOM：14 个视图面板齐备（R9 前为 7）', $$('.pane').length === 14);
  // 长难句模块
  const sentPickedA = SENTENCE.pickSentences(WORDS), sentPickedB = SENTENCE.pickSentences(WORDS);
  t('长难句：精选句确定性且来自词库例句', sentPickedA.length >= 1 && JSON.stringify(sentPickedA) === JSON.stringify(sentPickedB) && WORDS.some(e => e.ex === sentPickedA[0].text));
  t('长难句：精选句排除词典括注', sentPickedA.every(s => !String(s.text).includes('(=')));
  t('长难句：精选句为完整句且至少 12 词', sentPickedA.every(s => /^[A-Z]/.test(s.text) && String(s.text).split(/\s+/).filter(Boolean).length >= 12));
  const synSentence = 'The manager who had prepared the report said that the results were clear because the data had been checked twice.';
  const synWords = [
    { w: '__core', ex: synSentence, exZh: '', src: '考纲核心词' },
    { w: '__open', ex: synSentence, exZh: '', src: 'KyleBing 四级开放词库' }
  ];
  t('长难句：来源权重优先考纲核心词', SENTENCE.pickSentences(synWords)[0].src === '考纲核心词');
  const connHit = SENTENCE.identifyConnectives('I think that the book which you gave me is interesting.');
  t('长难句：连词识别命中 that 与 which', connHit.some(c => c.w === 'that') && connHit.some(c => /which|who|whom|whose/.test(c.w)));
  t('长难句：分析校验拒绝丢字结果', SENTENCE.validateAnalysis('He runs.', { segments: [{ text: 'He', type: 'subject' }] }).ok === false);
  t('长难句：分析校验接受完整切分', SENTENCE.validateAnalysis('He runs.', { segments: [{ text: 'He ', type: 'subject' }, { text: 'runs.', type: 'predicate' }], clauses: [] }).ok === true);
  t('长难句：token 切分词、空格与标点', SENTENCE.tokenize('a b.').length === 4 && SENTENCE.tokenize('a b.').filter(x => /^[A-Za-z]/.test(x.t)).length === 2);
  t('长难句：弯撇号 U+2019 不拆半词', SENTENCE.tokenize('won\u2019t go').filter(x => /^[A-Za-z]/.test(x.t)).length === 2);
  t('邮票：章面按来源三态', stampTierOf({ src: '考纲核心词' }) === '必背' && stampTierOf({ src: '高频词表' }) === '高频' && stampTierOf({ src: 'KyleBing 四级开放词库' }) === '扩展');
  t('跨天：切回前台自动重建已挂载', typeof checkDayRollover === 'function' && typeof activeDay === 'string');
  const errs = window.__errs || [];
  t('运行期无已捕获错误', errs.length === 0);
  const pass = T.filter(x => x[1]).length;
  const html = '<div style="position:fixed;top:6px;left:8px;z-index:99;background:#FFFDF4;border:2px solid #6B4E33;border-radius:10px;padding:10px 14px;font:12px/1.7 monospace;color:#3F2E1C;max-width:420px;box-shadow:0 8px 20px rgba(60,40,20,.3)">'
    + '<b style="font-size:14px">自检 ' + pass + '/' + T.length + ' 通过' + (errs.length ? ' · 运行错误 ' + errs.length : '') + '</b><br>'
    + T.map(x => (x[1] ? '✓ ' : '<b>✗ ') + esc(x[0]) + (x[1] ? '' : '</b>')).join('<br>')
    + (errs.length ? '<br>——错误——<br>' + errs.map(esc).join('<br>') : '') + '</div>';
  document.body.insertAdjacentHTML('beforeend', html);
}

/* ================= 演示数据（不落盘） ================= */
function seedDemo() {
  DEMO = true;
  const qs = [2, 3, 4, 4, 5, 4, 3, 5];
  let wIdx = 0;
  for (let d = 12; d >= 0; d--) {
    const ts = Date.now() - d * 864e5;
    const n = d === 0 ? 9 : 8 + (d % 3) * 6;
    for (let i = 0; i < n; i++) {
      const w = WORDS[wIdx++ % WORDS.length].w;
      const q = qs[(i + d) % qs.length];
      S.words[w] = SM2.schedule(S.words[w] || SM2.fresh(ts), q, ts);
      S.words[w].due = ts + (S.words[w].interval || 1) * 864e5;
      S.words[w].last = ts;
      S.log.push({ w, ts, q, view: i % 3 === 0 ? 'dictation' : 'study' });
    }
    const dk = dayKey(new Date(ts));
    S.marks[dk] = n;
  }
  S.starred = WORDS.slice(0, 9).map(e => e.w);
}

/* ================= 事件绑定 ================= */
function bind() {
  SENTENCE.bind();   // 长难句模块自绑定
  if (window.EXAMUI) EXAMUI.bind();   // R9 练习/导入/笔记/错题模块自绑定
  // 视图
  $$('[data-view]').forEach(b => b.onclick = () => setView(b.dataset.view));
  // 词书
  $$('.deck-row').forEach(b => b.onclick = () => {
    S.deck = b.dataset.deck; save();
    $$('.deck-row').forEach(x => x.classList.toggle('selected', x === b));
    buildStudyQueue(); renderStudy(); renderSidebar(); startDictation();   // 词书变更后听写队列同步重建
    undoStack.length = 0;            // 队列已重建，旧快照不再适用
    toast('已切换词书：' + deckName());
  });
  $('#themeBtn').onclick = () => {
    S.theme = S.theme === 'light' ? 'night' : 'light';
    document.documentElement.dataset.theme = S.theme; save();
    toast(S.theme === 'night' ? '已点亮台灯 · 夜读模式' : '已拉开窗帘 · 白日模式');
  };
  $('#sideBtn').onclick = () => $('#app').classList.toggle('sidebar-closed');
  $('#rowDue').onclick = () => setView('study');
  $('#rowNew').onclick = () => setView('study');
  $('#rowStar').onclick = () => toast('生词本 ' + S.starred.length + ' 词 · 在「数据管理」可导出 CSV');
  // 刷词卡
  $('#btnFlip').onclick = flipCard;
  $('#foldHead').onclick = () => $('#detailBlock').classList.toggle('open');
  $('#btnSpeak').onclick = () => { const e = Q[qi]; if (e) say(e.w); };
  $('#gListen').onclick = () => { const e = Q[qi]; if (e) say(e.w); };
  $$('.grade[data-q]').forEach(b => b.onclick = () => { b.classList.remove('gx-pop'); void b.offsetWidth; b.classList.add('gx-pop'); rateStudy(+b.dataset.q); });
  $('#btnStar').onclick = () => { const e = Q[qi]; if (e) { toggleStar(e.w); renderStudy(); } };
  $('#dockPrev').onclick = () => undoLastReview();   // 真撤销：回滚上一次评分并保存
  $('#dockSpeak').onclick = () => { const e = Q[qi]; if (e) say(e.w); };
  $('#dockStar').onclick = () => { const e = Q[qi]; if (e) { toggleStar(e.w); renderStudy(); } };
  $('#dockSkip').onclick = () => { const e = Q[qi]; if (e) { Q.splice(qi, 1); Q.push(e); renderStudy(); toast('已顺延到队尾'); } };
  // 纸材
  $$('.skin-picker button').forEach(b => b.onclick = () => {
    $$('.skin-picker button').forEach(x => x.classList.remove('active'));
    b.classList.add('active'); S.skin = b.dataset.skin; save();
    $('#wordCard').dataset.skin = S.skin;
  });
  // 页签
  $$('.tab-btn').forEach(b => b.onclick = () => {
    $$('.tab-btn').forEach(x => x.classList.remove('active')); b.classList.add('active');
    const e = Q[qi];
    const map = {
      syn: e && e.syn ? '<div class="line">同义词：<b>' + esc(e.syn) + '</b></div><div class="line">写作替换前先核对搭配与语境。</div>' : '<div class="line">本词条暂未收录近义，试试 AI 讲解。</div>',
      coll: e && e.coll ? '<div class="line">高频搭配：<b>' + esc(e.coll) + '</b></div>' : '<div class="line">本词条暂未收录搭配，可看例句记整块。</div>',
      // 记忆法：词根拆解与同根/派生词分别标注，互不冒充（见 NOTICE.md §4）
      memo: e && e.root
        ? '<div class="line">词根拆解：<b>' + esc(e.root) + '</b></div><div class="line">先拆词根，再回到例句里读一遍。</div>'
        : (e && e.rel
          ? '<div class="line">同根 / 派生词：<b>' + esc(e.rel) + '</b></div><div class="line">把家族词串成一组记，再回到例句里读一遍。</div>'
          : '<div class="line">暂无词根拆解，绑定例句记忆同样有效。</div>')
    };
    if (b.dataset.tab === 'ai') { openDrawer(); if (e) dwAI(entryOf(e.w)); $('#tabBody').textContent = '— 已在右侧打开讲解笔记'; return; }
    $('#tabBody').innerHTML = e ? map[b.dataset.tab] : '—';
  });
  // 听写
  $('#dictPlay').onclick = () => { const e = DQ[di]; if (e) say(e.w); };
  $('#dictInput').addEventListener('keydown', ev => {
    if (ev.key === 'Enter') { ev.preventDefault(); dictCheck(); }
    else if (ev.key === 'Tab') { ev.preventDefault(); const e = DQ[di]; if (e) say(e.w); }
  });
  // 速查
  $('#lkQ').addEventListener('input', () => { lkOffset = 60; renderLookup(); });
  $$('#lkChips .gtag').forEach(b => b.onclick = () => {
    lkTag = b.dataset.tag;
    $$('#lkChips .gtag').forEach(x => x.classList.toggle('on', x === b));
    lkOffset = 60; renderLookup();
  });
  // 抽屉
  $('#dwClose').onclick = closeDrawer;
  $('#dwSend').onclick = dwSend;
  $('#dwInput').addEventListener('keydown', ev => { if (ev.key === 'Enter') dwSend(); });
  $$('#dwChips .chip-q').forEach(c => c.onclick = () => { $('#dwInput').value = c.textContent; dwSend(); });
  // 小熊：可拖动（位置记忆，手机端可挪开底部按钮），轻点保留彩蛋并眨眼
  (function () {
    const el = $('#buddy'); if (!el) return;
    const KEY = 'wordshore.buddyPos';
    let pid = null, sx = 0, sy = 0, bx = 0, by = 0, moved = false;
    const apply = (x, y) => { el.classList.add('pinned'); el.style.left = x + 'px'; el.style.top = y + 'px'; };
    const clamp = (x, y) => {
      const r = el.getBoundingClientRect();
      return [Math.min(Math.max(x, 4), innerWidth - r.width - 4), Math.min(Math.max(y, 4), innerHeight - r.height - 4)];
    };
    try {
      const p = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (p && typeof p.x === 'number' && typeof p.y === 'number') { const c = clamp(p.x, p.y); apply(c[0], c[1]); }
    } catch (e) {}
    el.addEventListener('pointerdown', ev => {
      if (pid !== null) return;
      pid = ev.pointerId;
      try { el.setPointerCapture(pid); } catch (e) {}
      const r = el.getBoundingClientRect();
      sx = ev.clientX; sy = ev.clientY; bx = r.left; by = r.top; moved = false;
      el.classList.add('drag');
    });
    el.addEventListener('pointermove', ev => {
      if (pid === null || ev.pointerId !== pid) return;
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
      if (moved) { const c = clamp(bx + dx, by + dy); apply(c[0], c[1]); }
    });
    const end = ev => {
      if (pid === null || ev.pointerId !== pid) return;
      el.classList.remove('drag');
      if (moved) {
        const r = el.getBoundingClientRect();
        try { localStorage.setItem(KEY, JSON.stringify({ x: r.left, y: r.top })); } catch (e) {}
      } else {
        el.classList.remove('blink'); void el.offsetWidth; el.classList.add('blink');
        const pool = ['抱住星星，今天也要加油背词呀 ✦', '今日已完成 ' + todayDone() + ' 次，稳住！', '复习比学新词更重要哦', '距考试还有 ' + $('#examDays').textContent + ' 天，一步一步来'];
        toast(pool[Math.floor(Math.random() * pool.length)]);
      }
      pid = null;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    addEventListener('resize', () => {   // 视口变化后把小熊拉回界内
      if (!el.style.left) return;
      const r = el.getBoundingClientRect();
      const c = clamp(r.left, r.top); apply(c[0], c[1]);
    });
  })();
  // 数据管理
  $('#btnExport').onclick = exportJSON;
  $('#btnCsv').onclick = exportCSV;
  $('#btnCloudUpload').onclick = uploadCloud;
  $('#btnCloudDownload').onclick = downloadCloud;
  if (window.cloudBridge) {
    window.cloudBridge.on('examDate', function (value) {
      if (!value) return;
      S.examDate = String(value); save(); $('#inpExam').value = S.examDate; renderPlan();
    });
    window.cloudBridge.on('cloudConfig', syncCloudUI);
    window.cloudBridge.on('backup.request', uploadCloud);
    window.cloudBridge.on('restore.request', downloadCloud);
  }
  $('#btnImport').onclick = () => $('#fileImport').click();
  $('#fileImport').addEventListener('change', ev => {
    const f = ev.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const o = JSON.parse(r.result);
        if (!validBackup(o)) throw '格式不符';
        S = normalizeState(o); save();
        boot(); toast('备份已导入，学习记录续上了');
      } catch (e) { toast('导入失败：不是有效的词岸备份文件'); }
    };
    r.readAsText(f);
  });
  $('#inpNew').addEventListener('change', ev => { S.dailyNew = Math.max(1, Math.min(80, +ev.target.value || 12)); ev.target.value = S.dailyNew; save(); rebuildGoal(); });
  $('#inpTarget').addEventListener('change', ev => { S.dailyTarget = Math.max(5, Math.min(200, +ev.target.value || 40)); ev.target.value = S.dailyTarget; save(); rebuildGoal(); });
  // 每日目标设计器：弹窗入口 / 关闭路径 / 焦点因禁
  const ge = document.getElementById('goalEntry'); if (ge) ge.onclick = openGoalModal;
  const gc = document.getElementById('goalChip'); if (gc) gc.onclick = openGoalModal;
  const gmClose = document.getElementById('goalModalClose'); if (gmClose) gmClose.onclick = closeGoalModal;
  const gmDone = document.getElementById('goalModalDone');
  if (gmDone) gmDone.onclick = () => { closeGoalModal(); toast('每日目标已更新 · 今日 ' + effectiveGoal().totalTarget + ' 次'); };
  const gm = document.getElementById('goalModal');
  if (gm) {
    gm.addEventListener('click', ev => { if (ev.target === gm) closeGoalModal(); });   // 点遮罩空白处关闭
    gm.addEventListener('keydown', ev => {   // Tab 焦点在弹窗内循环，不跳到背后页面
      if (ev.key !== 'Tab') return;
      const f = goalModalFocusable(); if (!f.length) return;
      const first = f[0], last = f[f.length - 1], act = document.activeElement;
      if (ev.shiftKey && (act === first || !gm.contains(act))) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && (act === last || !gm.contains(act))) { ev.preventDefault(); first.focus(); }
    });
  }
  // 每日目标设计器：模式 / 预设 / 分量 / 时间 / 周末减负 / 今日临时
  $$('#goalSeg button').forEach(b => b.onclick = () => {
    const m = b.dataset.gm;
    if (!m || m === S.goalMode) return;
    S.goalMode = m; save(); rebuildGoal();
    toast('目标模式：' + ({ total: '总量（进度分母）', split: '分量（新词 + 复习上限）', time: '时间（分钟换算）' }[m] || m));
  });
  $$('#goalPresets button').forEach(b => b.onclick = () => applyGoalPreset(b.dataset.preset));
  const onGoalNum = (id, apply) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', ev => { apply(ev.target); save(); rebuildGoal(); });
  };
  onGoalNum('inpReviewCap', t => { S.dailyReviewCap = Math.max(0, Math.min(500, goalNum(t.value, 100))); t.value = S.dailyReviewCap; });
  onGoalNum('inpMinutes', t => { S.dailyMinutes = Math.max(5, Math.min(180, goalNum(t.value, 15))); t.value = S.dailyMinutes; });
  onGoalNum('inpPace', t => { S.paceSec = Math.max(5, Math.min(120, goalNum(t.value, 20))); t.value = S.paceSec; });
  onGoalNum('inpTodayOnly', t => {
    const v = Math.max(0, Math.min(500, goalNum(t.value, 0)));
    S.todayOnly = v > 0 ? { date: dayKey(), total: v } : { date: '', total: 0 };
    t.value = v > 0 ? v : '';
  });
  const wk = document.getElementById('inpWeekend');
  if (wk) wk.addEventListener('change', ev => { S.weekendOn = !!ev.target.checked; save(); rebuildGoal(); });
  const wkf = document.getElementById('inpWeekendFactor');
  if (wkf) wkf.addEventListener('change', ev => {
    S.weekendFactor = [0.5, 0.75, 1, 1.5].includes(+ev.target.value) ? +ev.target.value : 0.5;
    ev.target.value = S.weekendFactor; save(); rebuildGoal();
  });
  const tc = document.getElementById('btnTodayClear');
  if (tc) tc.onclick = () => { S.todayOnly = { date: '', total: 0 }; save(); syncGoalUI(); rebuildGoal(); toast('已清除今日临时目标'); };
  const gp = document.getElementById('btnGoalPlan');
  if (gp) gp.onclick = () => {
    const p = calculatePlan(S.examDate, WORDS, S);
    if (p.per > 0) { S.dailyNew = p.per; save(); syncGoalUI(); rebuildGoal(); toast('已按考期采纳：每日新词 ' + p.per + ' 个'); }
    else toast('考期无效或词库已学完，暂无新词建议');
  };
  $('#inpExam').addEventListener('change', ev => { S.examDate = ev.target.value || S.examDate; save(); renderPlan(); toast('考试日期已更新'); });
  $('#btnReset').onclick = () => {
    if (confirm('确定清空本机全部学习记录？此操作不可撤销，建议先导出备份。')) {
      try { localStorage.removeItem(LSKEY); } catch (e) { }
      S = JSON.parse(JSON.stringify(DEFAULTS)); boot(); toast('已重置，一切从新的一页开始');
    }
  };
  // 题型切换（P0）与学习设置（P1）
  $$('.quiz-seg button').forEach(b => b.onclick = () => {
    if (!b.dataset.qm || b.dataset.qm === S.quizMode) return;
    S.quizMode = b.dataset.qm; save();
    undoStack.length = 0; quiz = null;   // 队列重建，旧快照不再适用
    buildStudyQueue(); syncQuizUI(); renderStudy(); renderProgress();
    toast(S.quizMode === 'mist' ? '错词本模式 · ' + Q.length + ' 词待重练' : '已切换题型：' + ({ flip: '翻卡评分', meaning: '看义选词', sound: '听音辨词' }[S.quizMode] || ''));
  });
  $('#inpStrategy').addEventListener('change', ev => {
    S.strategy = ev.target.value === 'fsrs' ? 'fsrs' : 'sm2'; save();
    toast(S.strategy === 'fsrs' ? '已切换 FSRS · 目标记忆率 ' + Math.round(S.targetRetention * 100) + '%' : '已切回 SM-2 · 从当前间隔继续');
  });
  $('#inpRetention').addEventListener('change', ev => {
    S.targetRetention = Math.min(0.97, Math.max(0.8, +ev.target.value || 0.9));
    ev.target.value = S.targetRetention; save();
  });
  $('#inpFilter').addEventListener('change', ev => {
    S.filterMastered = !!ev.target.checked; save();
    buildStudyQueue(); renderStudy(); renderSidebar();
    toast(S.filterMastered ? '熟词过滤已开 · 掌握度 ≥ ' + Math.round(S.filterThreshold * 100) + '% 不入队' : '熟词过滤已关');
  });
  $('#inpFilterTh').addEventListener('change', ev => {
    S.filterThreshold = Math.min(1, Math.max(0.5, +ev.target.value || 1));
    ev.target.value = S.filterThreshold; save();
    if (S.filterMastered) { buildStudyQueue(); renderStudy(); }
  });
  $('#inpSound').addEventListener('change', ev => { S.sound = !!ev.target.checked; save(); if (S.sound) FX.play('good'); });
  // 键盘
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {   // Esc 优先关弹窗（即使焦点在输入框），其次关抽屉
      if (isGoalModalOpen()) { e.preventDefault(); closeGoalModal(); } else closeDrawer();
      return;
    }
    if (isGoalModalOpen()) return;   // 弹窗打开时不响应刷词快捷键，避免误评分
    if (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    const studyOn = $('#pane-study').classList.contains('active');
    if (e.code === 'Space' && studyOn) { e.preventDefault(); flipCard(); }
    if (studyOn && ['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code)) {
      if (S.quizMode !== 'flip') { if (quiz && !quiz.locked) answerQuiz(+e.code.slice(5) - 1); }
      else rateStudy({ Digit1: 2, Digit2: 3, Digit3: 4, Digit4: 5 }[e.code]);
    }
    if (e.key.toLowerCase() === 'z') { e.preventDefault(); undoLastReview(); }
    if (e.key.toLowerCase() === 'a') openDrawer();
  });
  window.addEventListener('error', ev => { window.__errs = (window.__errs || []).concat(String(ev.message)); });
}

/* ================= 启动 ================= */
/** 把当前状态回填到题型切换条与学习设置控件（boot/导入/重置后调用） */
function syncQuizUI() {
  $$('.quiz-seg button').forEach(b => b.classList.toggle('active', b.dataset.qm === S.quizMode));
  const g = id => document.getElementById(id);
  if (g('inpStrategy')) g('inpStrategy').value = S.strategy;
  if (g('inpRetention')) g('inpRetention').value = S.targetRetention;
  if (g('inpFilter')) g('inpFilter').checked = !!S.filterMastered;
  if (g('inpFilterTh')) g('inpFilterTh').value = S.filterThreshold;
  if (g('inpSound')) g('inpSound').checked = S.sound !== false;
}
function boot() {
  undoStack.length = 0;              // 导入/重置/云恢复后旧快照一律作废
  document.documentElement.dataset.theme = S.theme || 'light';
  $('#wordCard').dataset.skin = S.skin || 'grid';
  $$('.skin-picker button').forEach(b => b.classList.toggle('active', b.dataset.skin === S.skin));
  if (window.EXAM) EXAM.hydrateWords(S);   // 内置词库基线 + 本机自定义词条，导入备份/重置后同样一致
  buildStudyQueue();
  resumeDictation();   // 优先续用当日未完成的听写会话，刷新不丢进度
  $('#inpNew').value = S.dailyNew;
  $('#inpTarget').value = S.dailyTarget;
  $('#inpExam').value = S.examDate;
  $('#starredTip').textContent = S.starred.length ? '生词本当前 ' + S.starred.length + ' 词。刷词点 ☆ 或听写答错会自动收集。' : '生词本当前为空。刷词点 ☆ 或听写答错会自动收集。';
  syncQuizUI();
  syncGoalUI();   // 每日目标设计器回填 + 预览（导入/重置/云恢复后同样生效）
  renderStudy(); renderDictation(); renderLookup(); renderSidebar(); renderPlan(); syncCloudUI();
  if (window.EXAMUI) EXAMUI.boot();
}

/* ---- URL 参数（调试 / 演示 / 自检）---- */
(function () {
  const P = new URLSearchParams(location.search);
  const H = location.hash.slice(1);
  window.__errs = window.__errs || [];
  if (P.get('night') || H === 'night') S.theme = 'night';
  if (P.get('demo') || H === 'demo') seedDemo();
  bind();
  boot();
  const v = P.get('view') || H;
  if (['study', 'dictation', 'reading', 'listening', 'writing', 'exam', 'lookup', 'sentence', 'stats', 'checkin', 'import', 'notes', 'mistakes', 'manage'].includes(v)) setView(v);
  if (P.get('selftest') || H === 'selftest') selfTest();
  // 首次使用引导
  if (!DEMO && !S.log.length && !P.get('view') && !H) {
    setTimeout(() => toast('欢迎来到词岸 ♡ 空格键翻开卡片，1–4 键评分，A 键唤出讲解'), 600);
  }
  // 开场封面兑底：动画 2 秒后强制移除，保证任何渲染环境（含无头截图）不残留
  setTimeout(() => { const cv = document.getElementById('cover'); if (cv) cv.remove(); }, 2000);
  const coverEl = document.getElementById('cover');
  if (coverEl) coverEl.addEventListener('pointerdown', () => coverEl.remove());   // 点击任意处立即跳过（录屏友好）
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkDayRollover(); });
  setInterval(checkDayRollover, 60000);   // 页面开着跨午夜的兑底
})();
