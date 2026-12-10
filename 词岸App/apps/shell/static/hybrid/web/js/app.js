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
const dayKey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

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
  savedAt: 0        // 最近一次本机保存时间，用于云备份冲突提示
};
let S = load();
let DEMO = false;   // 演示模式：不写入 localStorage

function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function validBackup(o) { return isPlainObject(o) && isPlainObject(o.words) && Array.isArray(o.log); }
function normalizeState(o) {
  const s = Object.assign({}, DEFAULTS, o || {});
  s.words = isPlainObject(s.words) ? s.words : {};
  s.log = Array.isArray(s.log) ? s.log : [];
  s.marks = isPlainObject(s.marks) ? s.marks : {};
  s.starred = Array.isArray(s.starred) ? s.starred : [];
  s.newToday = isPlainObject(s.newToday) ? s.newToday : { date: '', n: 0 };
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
  $$('.pane').forEach(p => p.classList.toggle('active', p.id === 'pane-' + v));
  $$('.side-row[data-view], .view-seg button').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  const names = { study: '高速刷词', dictation: '听写训练', lookup: '考点速查', stats: '学习统计', checkin: '打卡与计划', manage: '数据管理' };
  $('#crumbs').innerHTML = '<b>' + (names[v] || '') + '</b> <span>· ' + deckName() + '</span>';
  if (v === 'stats') renderStats();
  if (v === 'checkin') renderCheckin();
  if (v === 'dictation') resetDictation();
  if (v === 'manage') syncCloudUI();
}
function deckName() { return S.deck === 'all' ? '全部词库' : (TAGCN[S.deck] || '') + '词书'; }

/* ================= 学习队列（刷词） ================= */
let Q = [], qi = 0, qKind = new Map();
function buildStudyQueue() {
  ensureNewToday();
  const r = buildQueue(WORDS, S, deckFilter);
  Q = r.queue; qi = 0;
  qKind = new Map();
  r.due.forEach(e => qKind.set(e.w, 'due'));
  r.fresh.forEach(e => qKind.set(e.w, 'fresh'));
  return r;
}
function ensureStateNewToday(state, now) {
  const ts = typeof now === 'number' ? now : Date.now();
  const dk = dayKey(new Date(ts));
  if (!state.newToday || state.newToday.date !== dk) state.newToday = { date: dk, n: 0 };
  return dk;
}
function ensureNewToday(now) { return ensureStateNewToday(S, now); }
function todayDone(now) { return S.marks[dayKey(new Date(typeof now === 'number' ? now : Date.now()))] || 0; }

/** 刷词与听写共用的唯一评分管线：同一 ts 同时用于调度、日志与打卡。 */
function applyReview(state, e, q, view, now) {
  const ts = typeof now === 'number' ? now : Date.now();
  const dk = ensureStateNewToday(state, ts);
  const isNew = !state.words[e.w];
  const st = SM2.schedule(state.words[e.w] || SM2.fresh(ts), q, ts);
  state.words[e.w] = st;
  if (isNew) state.newToday.n++;
  state.log.push({ w: e.w, ts, q, view });
  state.marks[dk] = (state.marks[dk] || 0) + 1;
  return { st, isNew, ts, day: dk };
}
function recordReview(e, q, view, now) {
  const result = applyReview(S, e, q, view, now);
  save();
  return result;
}

function renderStudy() {
  const e = Q[qi];
  const card = $('#wordCard');
  if (!e) {  // 今日队列完成
    card.dataset.state = 'open';
    card.style.display = 'none';
    $('.stage-scroll').insertAdjacentHTML('afterbegin',
      '<div class="q-empty" id="doneCard" style="padding:26px;text-align:center;font-size:15px;line-height:2.2">今日队列已清空 ♡<br>已完成 <b style="color:var(--pink-deep)">' + todayDone() + '</b> 次复习 · 明天 SM-2 会安排新的到期词<br>想加量？到「数据管理」调高每日目标</div>');
    renderQueue(); renderSidebar();
    return;
  }
  const done = $('#doneCard'); if (done) done.remove();
  card.style.display = '';
  card.dataset.state = 'front';
  $('#wordHero').textContent = e.w;
  $('#wordIpa').textContent = e.ipa;
  $('#wordPos').textContent = e.pos;
  $('#wordZh').textContent = e.zh;
  $('#wordSub').textContent = e.syn ? '同义 ' + e.syn : '';
  // 例句：高亮目标词（含常见变形首段）
  const rx = new RegExp('(' + e.w.slice(0, Math.max(4, Math.ceil(e.w.length * 0.6))) + '[a-z]*)', 'i');
  $('#exEn').innerHTML = esc(e.ex).replace(rx, '<mark class="key">$1</mark>');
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
  const result = recordReview(e, q, view);
  const st = result.st;
  if (q === 2) {           // 再学：只保留一份，移到队尾本轮重学
    Q.splice(qi, 1);
    if (!Q.slice(qi).some(x => x.w === e.w)) Q.push(e);
  } else { qi++; }
  renderStudy(); renderProgress();
  toast('已记下「' + ({ 2: '再学', 3: '困难', 4: '良好', 5: '简单' }[q]) + '」· ' + (q === 2 ? '本轮稍后重学' : '下次间隔 ' + st.interval + ' 天'));
}

/* ================= 中栏队列 ================= */
function renderQueue() {
  const list = $('#queueList');
  const cur = Q[qi];
  const due = [], fresh = [];
  Q.forEach(e => ((qKind.get(e.w) || (S.words[e.w] ? 'due' : 'fresh')) === 'due' ? due : fresh).push(e));
  let html = '';
  if (due.length) {
    html += '<div class="queue-group">到期复习 · ' + due.length + '</div>';
    due.forEach(e => html += qrowHTML(e, e === cur));
  }
  if (fresh.length) {
    html += '<div class="queue-group">今日新词 · ' + fresh.length + '</div>';
    fresh.forEach(e => html += qrowHTML(e, e === cur));
  }
  if (!html) html = '<div class="q-empty">队列空空如也<br>今天已经全部完成 ♡<br>明天到期词会自动出现</div>';
  list.innerHTML = html;
  $('#qPill').textContent = Q.length + ' 张';
  $$('#queueList .qrow').forEach(r => r.onclick = () => {
    const w = r.dataset.w;
    qi = Math.max(0, Q.findIndex(e => e.w === w));
    renderStudy();
  });
}
function qrowHTML(e, active) {
  const kind = qKind.get(e.w) || (S.words[e.w] ? 'due' : 'fresh');
  const cls = 'qrow ' + (kind === 'due' ? 'rev' : 'new') + (active ? ' active' : '');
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
  $('#nNew').textContent = Math.max(0, S.dailyNew - (S.newToday.date === dayKey() ? S.newToday.n : 0));
  $('#nStar').textContent = S.starred.length;
  $('#dkAll').textContent = WORDS.length;
  DECKS.slice(1).forEach(d => { $('#dk' + d[0].toUpperCase() + d.slice(1)).textContent = WORDS.filter(e => e.tag.includes(d)).length; });
  const done = todayDone(), tgt = S.dailyTarget;
  $('#goalNum').textContent = done + '/' + tgt;
  const pct = Math.min(1, done / tgt);
  $('#goalFg').setAttribute('stroke-dasharray', (pct * 94.2).toFixed(1) + ' 94.2');
  renderProgress();
}
function renderProgress() {
  const now = new Date();
  const start = new Date(now).setHours(0, 0, 0, 0);
  const lq = S.log.filter(l => l.ts >= start);
  const c2 = lq.filter(l => l.q === 2).length, c3 = lq.filter(l => l.q === 3).length, c4 = lq.filter(l => l.q >= 4).length;
  const tot = Math.max(1, S.dailyTarget);
  $('#segLow').style.width = Math.min(100, c2 / tot * 100) + '%';
  $('#segMid').style.width = Math.min(100, c3 / tot * 100) + '%';
  $('#segHigh').style.width = Math.min(100, c4 / tot * 100) + '%';
  $('#progNum').textContent = todayDone(now.getTime()) + '/' + S.dailyTarget;
  // 标签行：当前词的题型标签
  const e = Q[qi];
  $('#tagRow').innerHTML = e ? e.tag.map(t => '<span class="gtag ' + ({ high: 'amber', read: 'blue', listen: 'pink', write: 'green', trans: 'kraft' }[t] || '') + '">' + TAGCN[t] + (t === 'high' ? '' : '') + '</span>').join('') + '<span class="gtag">' + esc(e.src) + '</span>' : '';
}

/* ================= 听写 ================= */
let DQ = [], di = 0, dictOk = 0, dictAll = 0;
function resetDictation() {
  DQ = buildDictationQueue(WORDS, S, deckFilter);
  di = 0;
  renderDictation();
}
function renderDictation() {
  const e = DQ[di];
  const banner = $('#dictBanner');
  if (!e) { banner.innerHTML = '<div class="dict-banner ok">今日听写材料已用完 ♡<br>先去刷词或到「数据管理」调高每日量</div>'; $('#dictInput').value = ''; return; }
  $('#dictInput').value = '';
  banner.innerHTML = '';
  $('#dictSession').innerHTML = '本次听写 <b>' + dictOk + '</b> 对 / ' + dictAll;
}
function dictNext() { di++; }
function dictCheck() {
  const e = DQ[di]; if (!e) return;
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
  // 与刷词共用评分管线；听写队列只含已学词，不消耗新词额度
  recordReview(e, q, 'dictation');
  if (q === 2 && !DQ.slice(di + 1).some(x => x.w === e.w)) DQ.push(e);   // 答错稍后重测，只保留一份
  dictNext(); renderDictation(); renderSidebar();
}
function dictHint() {
  const e = DQ[di]; if (!e) return;
  const h = DICTATION.hint($('#dictInput').value, e.w);
  toast('提示：下一个字母是「' + h + '」');
}

/* ================= 速查 ================= */
let lkTag = 'all';
function renderLookup() {
  const q = ($('#lkQ').value || '').trim().toLowerCase();
  const res = WORDS.filter(e =>
    (lkTag === 'all' || e.tag.includes(lkTag)) &&
    (!q || e.w.toLowerCase().includes(q) || e.zh.includes(q) || (e.syn || '').toLowerCase().includes(q))
  );
  $('#lkCount').textContent = '共 ' + res.length + ' 词' + (q ? ' · 命中「' + esc(q) + '」' : '');
  $('#lkList').innerHTML = res.slice(0, 60).map(e =>
    '<div class="lk-row" data-w="' + esc(e.w) + '">' +
    '<span class="w">' + esc(e.w) + (S.starred.includes(e.w) ? ' <span class="star">★</span>' : '') + '</span>' +
    '<span class="m">' + esc(e.pos) + ' ' + esc(e.zh) + '</span>' +
    '<span class="t">' + e.tag.map(t => '<span class="gtag ' + ({ high: 'amber', read: 'blue', listen: 'pink', write: 'green', trans: 'kraft' }[t] || '') + '">' + TAGCN[t] + '</span>').join('') + '</span></div>'
  ).join('') || '<div class="q-empty">没有找到「' + esc(q) + '」<br>换个关键词试试</div>';
  $$('#lkList .lk-row').forEach(r => r.onclick = () => showDetail(r.dataset.w));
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
  const max = Math.max(1, ...st.cells);
  $('#heat').innerHTML = st.cells.map(n => '<i class="' + (n ? 'l' + Math.min(4, Math.ceil(n / (max / 4))) : '') + '" title="' + n + ' 次"></i>').join('');
  const colors = { listen: '#7FA3BA', read: '#7CA56C', write: '#E5A45F', trans: '#E8A0B4' };
  $('#barRows').innerHTML = ['listen', 'read', 'write', 'trans'].map(t =>
    '<div class="bar-row"><span><span class="gtag ' + ({ listen: 'blue', read: 'green', write: 'amber', trans: 'pink' }[t]) + '">' + TAGCN[t] + ' ' + (t === 'listen' || t === 'read' ? '35%' : '15%') + '</span></span>' +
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
function renderPlan() {
  const exam = new Date(S.examDate + 'T00:00:00');
  const days = Math.max(0, Math.ceil((exam - Date.now()) / 864e5));
  $('#examDays').textContent = days;
  const learned = Object.keys(S.words).length;
  const remain = WORDS.length - learned;
  const per = days > 0 ? Math.max(1, Math.ceil(remain / Math.max(1, Math.floor(days * 0.55)))) : remain;
  const wk = n => { const d = new Date(Date.now() + n * 864e5); return (d.getMonth() + 1) + '.' + d.getDate(); };
  $('#planList').innerHTML =
    planItem('p1', '基础期', wk(0) + ' — ' + wk(Math.min(60, Math.floor(days * .35))), '新词每日 <b>' + per + '</b> 个，全部走完 ' + WORDS.length + ' 词库；隔天复习按 SM-2 自动排') +
    planItem('p2', '强化期', wk(Math.floor(days * .35) + 1) + ' — ' + wk(Math.floor(days * .7)), '以到期复习为主，听写错词重点二刷；生词本控制在 <b>30</b> 词以内') +
    planItem('p3', '冲刺期', wk(Math.floor(days * .7) + 1) + ' — 考前 3 天', '写作词 + 翻译词过一遍，高频搭配整块记忆；每日一套听写自测') +
    planItem('p4', '考前几天', '考前 3 天 — 考试日', '只看生词本与错词，早睡调整状态。你已经把打卡坚持到最后一格了');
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
  // 数据一致性：评分、日志与打卡共用同一个时间戳
  const testState = JSON.parse(JSON.stringify(DEFAULTS));
  const crossTs = new Date(2026, 11, 10, 23, 59, 59, 999).getTime();
  const review = applyReview(testState, WORDS[0], 4, 'study', crossTs);
  t('评分日志与打卡日期一致', testState.log[0].ts === crossTs && review.day === dayKey(new Date(crossTs)) && testState.marks[review.day] === 1);
  // 判分
  t('判分：大小写与空格归一', DICTATION.judge('  Colour ', 'colour').ok === true);
  t('判分：英美变体等同', DICTATION.judge('realise', 'realize').ok === true);
  t('判分：错拼判错', DICTATION.judge('acount', 'account').ok === false);
  t('提示：按已拼前缀给出下一字母', DICTATION.hint('accomp', 'accomplish') === 'l');
  // 队列与听写新词额度
  const queueState = { words: {}, dailyNew: 3, newToday: { date: dayKey(new Date(t0)), n: 0 } };
  const r = buildQueue(WORDS, queueState, () => true, t0);
  t('队列：新词数受每日上限约束', r.fresh.length === 3 && r.queue.length === 3);
  t('听写：全新状态不抽取新词', buildDictationQueue(WORDS, queueState, () => true, t0).length === 0);
  t('听写：等待中的再学词不重复抽取', buildDictationQueue(WORDS, learningState, () => true, t0).length === 0);
  // 统计
  const stat = computeStats(WORDS, S);
  t('统计：字段齐全且为数值', [stat.total, stat.correctRate, stat.streak, stat.mastered].every(x => typeof x === 'number'));
  t('统计：热力格 84 格', stat.cells.length === 84);
  // 序列化与 CSV 转义
  const j = JSON.parse(JSON.stringify(S));
  t('状态可 JSON 序列化往返', j.dailyNew === S.dailyNew && Array.isArray(j.log));
  t('CSV：逗号字段自动加引号', csvRow(['a,b', 'c']) === '"a,b",c');
  t('CSV：引号与换行正确转义', csvRow(['c"d', 'e\nf']) === '"c""d","e\nf"');
  // 词库及重复加载保护
  t('词库 ≥ 120 条（赛题演示数据 ≥ 20 条）', WORDS.length >= 120);
  const dup = WORDS.map(e => e.w).filter((w, i, a) => a.indexOf(w) !== i);
  t('词库无重复词条', dup.length === 0);
  const first = WORDS[0], wordCount = WORDS.length;
  const added = W(first.w, first.ipa, first.pos, first.zh, first.en, first.ex, first.exZh, first.tag, first.src, first.syn, first.root, first.coll);
  t('词库重复写入会被拒绝', added === false && WORDS.length === wordCount);
  // 桥接 once 必须只触发一次
  let onceCount = 0;
  if (window.cloudBridge) {
    window.cloudBridge.once('__selftest', () => onceCount++);
    window.cloudBridge.dispatch({ type: '__selftest', payload: '' });
    window.cloudBridge.dispatch({ type: '__selftest', payload: '' });
  }
  t('云桥 once 回调只执行一次', onceCount === 1);
  // 渲染
  t('DOM：6 个视图面板齐备', $$('.pane').length === 6);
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
  // 视图
  $$('[data-view]').forEach(b => b.onclick = () => setView(b.dataset.view));
  // 词书
  $$('.deck-row').forEach(b => b.onclick = () => {
    S.deck = b.dataset.deck; save();
    $$('.deck-row').forEach(x => x.classList.toggle('selected', x === b));
    buildStudyQueue(); renderStudy(); renderSidebar();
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
  $('#dockPrev').onclick = () => { qi = Math.max(0, qi - 1); renderStudy(); };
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
      memo: e && e.root ? '<div class="line"><b>' + esc(e.root) + '</b></div><div class="line">先拆词根，再回到例句里读一遍。</div>' : '<div class="line">暂无词根拆解，绑定例句记忆同样有效。</div>'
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
  $('#lkQ').addEventListener('input', renderLookup);
  $$('#lkChips .gtag').forEach(b => b.onclick = () => {
    lkTag = b.dataset.tag;
    $$('#lkChips .gtag').forEach(x => x.classList.toggle('on', x === b));
    renderLookup();
  });
  // 抽屉
  $('#dwClose').onclick = closeDrawer;
  $('#dwSend').onclick = dwSend;
  $('#dwInput').addEventListener('keydown', ev => { if (ev.key === 'Enter') dwSend(); });
  $$('#dwChips .chip-q').forEach(c => c.onclick = () => { $('#dwInput').value = c.textContent; dwSend(); });
  // 小熊
  $('#buddy').onclick = () => {
    const pool = ['抱住星星，今天也要加油背词呀 ✦', '今日已完成 ' + todayDone() + ' 次，稳住！', '复习比学新词更重要哦', '距考试还有 ' + $('#examDays').textContent + ' 天，一步一步来'];
    toast(pool[Math.floor(Math.random() * pool.length)]);
  };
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
  $('#inpNew').addEventListener('change', ev => { S.dailyNew = Math.max(1, Math.min(80, +ev.target.value || 12)); save(); renderSidebar(); });
  $('#inpTarget').addEventListener('change', ev => { S.dailyTarget = Math.max(5, Math.min(200, +ev.target.value || 40)); save(); renderSidebar(); });
  $('#inpExam').addEventListener('change', ev => { S.examDate = ev.target.value || S.examDate; save(); renderPlan(); toast('考试日期已更新'); });
  $('#btnReset').onclick = () => {
    if (confirm('确定清空本机全部学习记录？此操作不可撤销，建议先导出备份。')) {
      try { localStorage.removeItem(LSKEY); } catch (e) { }
      S = JSON.parse(JSON.stringify(DEFAULTS)); boot(); toast('已重置，一切从新的一页开始');
    }
  };
  // 键盘
  document.addEventListener('keydown', e => {
    if (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    const studyOn = $('#pane-study').classList.contains('active');
    if (e.code === 'Space' && studyOn) { e.preventDefault(); flipCard(); }
    if (studyOn && ['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code)) {
      const qs = { Digit1: 2, Digit2: 3, Digit3: 4, Digit4: 5 };
      rateStudy(qs[e.code]);
    }
    if (e.key.toLowerCase() === 'a') openDrawer();
    if (e.key === 'Escape') closeDrawer();
  });
  window.addEventListener('error', ev => { window.__errs = (window.__errs || []).concat(String(ev.message)); });
}

/* ================= 启动 ================= */
function boot() {
  document.documentElement.dataset.theme = S.theme || 'light';
  $('#wordCard').dataset.skin = S.skin || 'grid';
  $$('.skin-picker button').forEach(b => b.classList.toggle('active', b.dataset.skin === S.skin));
  buildStudyQueue();
  DQ = buildDictationQueue(WORDS, S, deckFilter); di = 0;
  $('#inpNew').value = S.dailyNew;
  $('#inpTarget').value = S.dailyTarget;
  $('#inpExam').value = S.examDate;
  $('#starredTip').textContent = S.starred.length ? '生词本当前 ' + S.starred.length + ' 词。刷词点 ☆ 或听写答错会自动收集。' : '生词本当前为空。刷词点 ☆ 或听写答错会自动收集。';
  renderStudy(); renderDictation(); renderLookup(); renderSidebar(); renderPlan(); syncCloudUI();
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
  if (['study', 'dictation', 'lookup', 'stats', 'checkin', 'manage'].includes(v)) setView(v);
  if (P.get('selftest') || H === 'selftest') selfTest();
  // 首次使用引导
  if (!DEMO && !S.log.length && !P.get('view') && !H) {
    setTimeout(() => toast('欢迎来到词岸 ♡ 空格键翻开卡片，1–4 键评分，A 键唤出讲解'), 600);
  }
})();
