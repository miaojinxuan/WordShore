/* ============================================================
 * js/app.js · 词岸 CET-4 考证冲刺助手（主应用）
 * 核心模块：学习工具（刷词 SM-2 + 听写判分）
 * 辅助模块：考点速查 + 数据看板
 * 加分位：打卡日历 · 备考计划 · CSV/JSON 导出 · TTS 朗读
 * 全部数据存于本机 localStorage，不联网、不上传。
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
  newToday: { date: '', n: 0 }
};
let S = load();
let DEMO = false;   // 演示模式：不写入 localStorage

function load() {
  try {
    const raw = localStorage.getItem(LSKEY);
    if (raw) return Object.assign({}, DEFAULTS, JSON.parse(raw));
  } catch (e) { (window.__errs = window.__errs || []).push(String(e)); }
  return JSON.parse(JSON.stringify(DEFAULTS));
}
function save() {
  if (DEMO) return;                       // 演示模式只跑内存
  try { localStorage.setItem(LSKEY, JSON.stringify(S)); }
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
}
function deckName() { return S.deck === 'all' ? '全部词库' : (TAGCN[S.deck] || '') + '词书'; }

/* ================= 学习队列（刷词） ================= */
let Q = [], qi = 0;
function buildStudyQueue() {
  const r = buildQueue(WORDS, S, deckFilter);
  Q = r.queue; qi = 0;
  return r;
}
function ensureNewToday() {
  if (S.newToday.date !== dayKey()) S.newToday = { date: dayKey(), n: 0 };
}
function todayDone() { return S.marks[dayKey()] || 0; }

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
  const isNew = !S.words[e.w];
  let st = SM2.schedule(S.words[e.w] || SM2.fresh(), q);
  S.words[e.w] = st;
  if (isNew) { ensureNewToday(); S.newToday.n++; }
  S.log.push({ w: e.w, ts: Date.now(), q, view });
  S.marks[dayKey()] = (S.marks[dayKey()] || 0) + 1;
  save();
  if (q === 2) {           // 再学：移到队尾本轮重学
    Q.splice(qi, 1); Q.push(e);
  } else { qi++; }
  renderStudy(); renderProgress();
  toast('已记下「' + ({ 2: '再学', 3: '困难', 4: '良好', 5: '简单' }[q]) + '」· 下次间隔 ' + (q === 2 ? '10 分钟' : st.interval + ' 天'));
}

/* ================= 中栏队列 ================= */
function renderQueue() {
  const list = $('#queueList');
  const cur = Q[qi];
  const due = [], fresh = [];
  Q.forEach((e, i) => (S.words[e.w] ? due : fresh).push(e));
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
  const cls = 'qrow ' + (S.words[e.w] ? (SM2.due(S.words[e.w]) ? 'rev' : 'learn') : 'new') + (active ? ' active' : '');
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
  const day = dayKey();
  const lq = S.log.filter(l => l.ts >= new Date().setHours(0, 0, 0, 0));
  const c2 = lq.filter(l => l.q === 2).length, c3 = lq.filter(l => l.q === 3).length, c4 = lq.filter(l => l.q >= 4).length;
  const tot = Math.max(1, S.dailyTarget);
  $('#segLow').style.width = Math.min(100, c2 / tot * 100) + '%';
  $('#segMid').style.width = Math.min(100, c3 / tot * 100) + '%';
  $('#segHigh').style.width = Math.min(100, c4 / tot * 100) + '%';
  $('#progNum').textContent = todayDone() + '/' + S.dailyTarget;
  // 标签行：当前词的题型标签
  const e = Q[qi];
  $('#tagRow').innerHTML = e ? e.tag.map(t => '<span class="gtag ' + ({ high: 'amber', read: 'blue', listen: 'pink', write: 'green', trans: 'kraft' }[t] || '') + '">' + TAGCN[t] + (t === 'high' ? '' : '') + '</span>').join('') + '<span class="gtag">' + esc(e.src) + '</span>' : '';
}

/* ================= 听写 ================= */
let DQ = [], di = 0, dictOk = 0, dictAll = 0;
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
  // 与刷词共用评分管线（视图标记 dictation）
  const isNew = !S.words[e.w];
  const st = SM2.schedule(S.words[e.w] || SM2.fresh(), q);
  S.words[e.w] = st;
  if (isNew) { ensureNewToday(); S.newToday.n++; }
  S.log.push({ w: e.w, ts: Date.now(), q, view: 'dictation' });
  S.marks[dayKey()] = (S.marks[dayKey()] || 0) + 1;
  save();
  if (q === 2) { DQ.push(e); }   // 答错稍后重测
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
    if (i >= 0) { qi = i; } else { Q.splice(qi, 0, e); }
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
}
function dwSend() {
  const v = $('#dwInput').value.trim(); if (!v) return;
  $('#dwMsg').insertAdjacentHTML('beforeend', '<div class="msg user">' + esc(v) + '</div>');
  $('#dwInput').value = '';
  setTimeout(() => {
    $('#dwMsg').insertAdjacentHTML('beforeend', '<div class="msg ai">' + AI.answer(v, dwCur || (Q[qi] ? entryOf(Q[qi].w) : null) || lkCur) + '</div>');
    $('#dwMsg').scrollTop = 1e5;
  }, 300);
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
function exportCSV() {
  if (!S.starred.length) { toast('生词本还是空的，先收集几个词'); return; }
  const rows = S.starred.map(w => { const e = entryOf(w); return e ? [e.w, e.ipa, e.pos + ' ' + e.zh, e.src].join(',') : w; });
  download('生词本-' + dayKey() + '.csv', '\uFEFF单词,音标,释义,出处\n' + rows.join('\n'), 'text/csv');
  toast('已导出 ' + S.starred.length + ' 个生词（CSV 可直接用 Excel 打开）');
}

/* ================= 自检（供测试与现场校验） ================= */
function selfTest() {
  const T = []; const t = (n, c) => T.push([n, !!c]);
  // SM-2 间隔推进
  let st = SM2.fresh();
  st = SM2.schedule(st, 4); t('SM-2 首评良好 → 间隔 1 天', st.interval === 1);
  st = SM2.schedule(st, 4); t('SM-2 次评良好 → 间隔 6 天', st.interval === 6);
  const ef0 = st.ef;
  st = SM2.schedule(st, 5); t('SM-2 简单 → 间隔 ≥ 12 天且 EF 上调', st.interval >= 12 && st.ef > ef0);
  const st2 = SM2.schedule({ ef: 2.5, interval: 6, reps: 2, due: Date.now() }, 2);
  t('SM-2 再学 → 10 分钟内重入队', st2.due - Date.now() <= 10 * 60100 && st2.reps === 0);
  // 判分
  t('判分：大小写与空格归一', DICTATION.judge('  Colour ', 'colour').ok === true);
  t('判分：英美变体等同', DICTATION.judge('realise', 'realize').ok === true);
  t('判分：错拼判错', DICTATION.judge('acount', 'account').ok === false);
  t('提示：按已拼前缀给出下一字母', DICTATION.hint('accomp', 'accomplish') === 'l');
  // 队列
  const r = buildQueue(WORDS, S, () => true);
  t('队列：新词数受每日上限约束', r.fresh.length <= S.dailyNew);
  t('队列：非空', r.queue.length > 0);
  // 统计
  const stat = computeStats(WORDS, S);
  t('统计：字段齐全且为数值', [stat.total, stat.correctRate, stat.streak, stat.mastered].every(x => typeof x === 'number'));
  t('统计：热力格 84 格', stat.cells.length === 84);
  // 序列化
  const j = JSON.parse(JSON.stringify(S));
  t('状态可 JSON 序列化往返', j.dailyNew === S.dailyNew && Array.isArray(j.log));
  // 词库
  t('词库 ≥ 120 条（赛题演示数据 ≥ 20 条）', WORDS.length >= 120);
  const dup = WORDS.map(e => e.w).filter((w, i, a) => a.indexOf(w) !== i);
  t('词库无重复词条', dup.length === 0);
  // 渲染
  t('DOM：6 个视图面板齐备', $$('.pane').length === 6);
  const errs = window.__errs || [];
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
      S.words[w] = SM2.schedule(S.words[w] || SM2.fresh(), q);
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
  $('#btnImport').onclick = () => $('#fileImport').click();
  $('#fileImport').addEventListener('change', ev => {
    const f = ev.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const o = JSON.parse(r.result);
        if (typeof o !== 'object' || !('words' in o) || !('log' in o)) throw '格式不符';
        S = Object.assign({}, DEFAULTS, o); save();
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
  DQ = buildQueue(WORDS, S, deckFilter).queue; di = 0;
  $('#inpNew').value = S.dailyNew;
  $('#inpTarget').value = S.dailyTarget;
  $('#inpExam').value = S.examDate;
  $('#starredTip').textContent = S.starred.length ? '生词本当前 ' + S.starred.length + ' 词。刷词点 ☆ 或听写答错会自动收集。' : '生词本当前为空。刷词点 ☆ 或听写答错会自动收集。';
  renderStudy(); renderDictation(); renderLookup(); renderSidebar(); renderPlan();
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
