/* ============================================================
 * js/sentence.js · 长难句精析模块
 * 两层标注模型：成分层（文字配色+主干底）× 从句层（色块+小标签）
 * schema 设计借鉴 MIT 项目 water0523/kaoyan-sentence-analyzer
 * 本地优先：断网时降级为从句连词识别 + 词库难点词；云端 AI 可用时完整拆解
 * ============================================================ */
const SENTENCE = (() => {

  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  /* ---- 类型表（手账色系）----
   * 成分层：文字颜色；主干四成分额外带底色（backbone）
   * 从句层：色块底 + 首词小标签；嵌套用透明度叠加区分 */
  const ROLES = {
    subject:     { label: '主语',   color: '#B06A80', backbone: true },
    predicate:   { label: '谓语',   color: '#C05A4E', backbone: true },
    object:      { label: '宾语',   color: '#4F7A3F', backbone: true },
    predicative: { label: '表语',   color: '#96601F', backbone: true },
    attributive: { label: '定语',   color: '#6F5A99' },
    adverbial:   { label: '状语',   color: '#58748A' },
    complement:  { label: '补足语', color: '#3F8F8A' },
    appositive:  { label: '同位语', color: '#8A5A2C' },
    parenthesis: { label: '插入语', color: '#8A8A7A', italic: true },
    other:       { label: '其他',   color: '#A98F6F' }
  };
  const CLAUSES = {
    subj_clause: { label: '主语从句', short: '主从', bg: 'rgba(21,128,61,.16)', border: 'rgba(21,128,61,.5)' },
    obj_clause:  { label: '宾语从句', short: '宾从', bg: 'rgba(37,99,235,.15)', border: 'rgba(37,99,235,.45)' },
    pred_clause: { label: '表语从句', short: '表从', bg: 'rgba(14,116,144,.15)', border: 'rgba(14,116,144,.45)' },
    attr_clause: { label: '定语从句', short: '定从', bg: 'rgba(124,58,237,.14)', border: 'rgba(124,58,237,.42)' },
    adv_clause:  { label: '状语从句', short: '状从', bg: 'rgba(180,83,9,.15)',  border: 'rgba(180,83,9,.45)' },
    appos_clause:{ label: '同位语从句', short: '同从', bg: 'rgba(190,24,93,.14)', border: 'rgba(190,24,93,.42)' }
  };
  const ROLE_KEYS = Object.keys(ROLES);
  const CLAUSE_KEYS = Object.keys(CLAUSES);

  /* ---- 从句引导词识别（本地降级：只提示「存在」，不做完整成分断言） ---- */
  const CONNECTIVES = [
    { re: /\bthat\b/i, w: 'that',      hint: 'that：可引导宾语 / 定语 / 同位语 / 主语从句，看它在句中充当的成分' },
    { re: /\b(which|who|whom|whose)\b/i, hint: '关系代词：引导定语从句，先行词是它修饰的名词' },
    { re: /\bwhere\b/i, hint: 'where：引导地点定语从句或地点状语从句' },
    { re: /\bwhen\b/i, hint: 'when：引导时间定语从句或时间状语从句' },
    { re: /\bwhy\b/i, hint: 'why：引导原因定语从句（先行词 reason）' },
    { re: /\b(if|whether)\b/i, hint: 'if / whether：引导宾语从句（是否），whether 还可引导主语 / 表语从句' },
    { re: /\bbecause\b/i, hint: 'because：引导原因状语从句' },
    { re: /\b(although|though|even though|even if)\b/i, hint: '让步状语从句：虽然 / 即使' },
    { re: /\bwhile\b/i, hint: 'while：时间状语从句（当…时）或对比（然而）' },
    { re: /\bsince\b/i, hint: 'since：时间（自从）或原因（既然）状语从句' },
    { re: /\b(unless|until)\b/i, hint: '条件 / 时间状语从句：除非 / 直到' },
    { re: /\bso that\b/i, hint: 'so that：目的 / 结果状语从句' },
    { re: /\bas if\b/i, hint: 'as if：方式状语从句（仿佛）' }
  ];
  function identifyConnectives(text) {
    const out = [];
    const seen = {};
    CONNECTIVES.forEach(c => {
      const m = c.re.exec(text);
      if (m) {
        const w = m[0].toLowerCase();
        if (!seen[w]) { seen[w] = 1; out.push({ w, hint: c.hint }); }
      }
    });
    return out;
  }

  /* ---- 精选长难句：来自词库例句（确定性挑选，可断言） ----
   * 质量过滤：①排除词典括注句“(= …)”；②必须是大写开头的完整句；
   * 排序权重：来源优先（考纲核心词/高频词表 > 开放库）+ 句长 + 从句标记数。 */
  const CONNECTIVE_RE = /\b(that|which|who|whom|whose|where|when|why|if|whether|because|although|though|while|since|unless|until|so that|even though|as if)\b/i;
  const CONNECTIVE_HIT_RE = /\b(that|which|who|whom|whose|where|when|why|if|whether|because|although|though|while|since|unless|until|so that|even though|as if)\b/gi;
  const ANNOTATION_RE = /\(=/;
  function sourceWeight(e) {
    const src = String(e && e.src || '');
    if (src.indexOf('KyleBing') >= 0) return 1;
    if (src.indexOf('高频') >= 0) return 3;
    return 5;   // 考纲核心词 / 原创教学词条
  }
  function clauseHits(ex) {
    const hits = String(ex).match(CONNECTIVE_HIT_RE) || [];
    return new Set(hits.map(w => w.toLowerCase())).size;
  }
  function pickSentences(words) {
    const clean = [];
    words.forEach((e, i) => {
      const ex = String(e && e.ex || '');
      const n = ex.split(/\s+/).filter(Boolean).length;
      if (n >= 12 && CONNECTIVE_RE.test(ex) && !ANNOTATION_RE.test(ex) && /^[A-Z]/.test(ex)) {
        clean.push({ e, i, n, hits: clauseHits(ex) });
      }
    });
    return clean
      .sort((a, b) =>
        (sourceWeight(b.e) * 10 + Math.min(b.n, 30) * 2 + b.hits * 3) -
        (sourceWeight(a.e) * 10 + Math.min(a.n, 30) * 2 + a.hits * 3) || a.i - b.i)
      .slice(0, 12)
      .map(({ e }) => ({ text: e.ex, trans: e.exZh || '', w: e.w, src: e.src }));
  }

  /* ---- AI 结果校验：拼接逐字一致才启用成分层（防止丢字 / 重复渲染） ---- */
  const stripWs = s => String(s == null ? '' : s).replace(/\s/g, '');
  function validateAnalysis(text, analysis) {
    if (!analysis || typeof analysis !== 'object') return { ok: false, reason: 'empty' };
    const segs = analysis.segments, clauses = analysis.clauses;
    if (!Array.isArray(segs) || !segs.length) return { ok: false, reason: 'segments' };
    for (const s of segs) {
      if (!s || typeof s.text !== 'string' || !ROLES[s.type]) return { ok: false, reason: 'seg-type' };
    }
    const joined = stripWs(segs.map(s => s.text).join(''));
    if (joined !== stripWs(text)) return { ok: false, reason: 'seg-mismatch' };
    const cl = Array.isArray(clauses) ? clauses : [];
    for (const c of cl) {
      if (!c || typeof c.text !== 'string' || !CLAUSES[c.type]) return { ok: false, reason: 'clause-type' };
      if (!text.includes(c.text)) return { ok: false, reason: 'clause-notfound' };
    }
    return { ok: true };
  }

  /* ---- token 切分：连续字母数字词（含弯撇号 U+2019，won't 不拆半）/ 其他字符 ---- */
  const NORM_APOS = /[\u2019\u2018]/g;
  const normWord = s => String(s == null ? '' : s).replace(NORM_APOS, "'");
  function tokenize(text) {
    const out = [];
    const re = /[A-Za-z0-9'\u2019-]+|\s+|[^\sA-Za-z0-9'\u2019-]+/g;
    let m, idx = 0;
    while ((m = re.exec(text)) !== null) {
      out.push({ t: m[0], start: idx, end: idx + m[0].length });
      idx += m[0].length;
    }
    return out;
  }

  /* ---- 区间覆盖：给每个 token 标注所属 segment 与覆盖的从句 ---- */
  function locate(text, analysis) {
    const tokens = tokenize(text);
    // segments：顺序累加定位
    const segStarts = [];
    let acc = 0;
    for (const s of analysis.segments) {
      segStarts.push({ start: acc, end: acc + s.text.length, type: s.type, note: s.note || '' });
      acc += s.text.length;
    }
    // clauses：原文查找（从上次命中位置之后找，处理重复片段）
    const clRanges = [];
    let from = 0;
    for (const c of (analysis.clauses || [])) {
      let at = text.indexOf(c.text, from);
      if (at < 0) at = text.indexOf(c.text);           // 兜底再找一次
      if (at >= 0) {
        clRanges.push({ start: at, end: at + c.text.length, type: c.type, note: c.note || '', text: c.text });
        from = at + 1;
      }
    }
    // 从句深度：按包含关系计算（允许嵌套，禁止部分重叠按深度自然分层）
    clRanges.forEach(r => {
      r.depth = clRanges.filter(x => x !== r && x.start <= r.start && x.end >= r.end && (x.start < r.start || x.end > r.end)).length;
    });
    // token 归属
    tokens.forEach(tok => {
      const mid = tok.start + Math.max(0, (tok.end - tok.start - 1) / 2);
      const seg = segStarts.find(s => mid >= s.start && mid < s.end) || segStarts[segStarts.length - 1];
      tok.role = seg ? seg.type : 'other';
      tok.covers = clRanges.filter(r => mid >= r.start && mid < r.end);   // 由外到内按 depth 排
      tok.covers.sort((a, b) => a.depth - b.depth);
    });
    return { tokens, clRanges, segStarts };
  }

  /* ---- 渲染：句子 → 双层标注 HTML（成分配色 × 从句色块+小标签） ---- */
  function renderAnalyzed(host, text, analysis) {
    const located = locate(text, analysis);
    const tokens = located.tokens, clRanges = located.clRanges, segStarts = located.segStarts;
    const html = tokens.map(tok => {
      const isWord = /^[A-Za-z0-9']/.test(tok.t);
      const role = ROLES[tok.role] || ROLES.other;
      const styles = ['color:' + role.color];
      if (role.italic) styles.push('font-style:italic');
      if (role.backbone && !tok.covers.length) styles.push('background:rgba(247,230,164,.5)');
      let cls = 'stok', tag = '';
      if (tok.covers.length) {
        const deepest = tok.covers[tok.covers.length - 1];
        const cl = CLAUSES[deepest.type];
        const alpha = (0.10 + Math.min(2, deepest.depth) * 0.09).toFixed(2);
        styles.push('background:' + cl.bg.replace(/[\d.]+\)$/, alpha + ')'));
        if (tok.covers.length > 1) styles.push('outline:1px dashed ' + cl.border);
        cls += ' in-clause';
        if (tok.start === deepest.start) { cls += ' cl-head'; tag = '<sup class="cl-tag">' + esc(cl.short) + '</sup>'; }
      }
      const wAttr = isWord ? ' data-w="' + esc(tok.t) + '"' : '';
      const seg = segStarts.find(s => tok.start + 1 > s.start && tok.start < s.end);
      const title = (seg && seg.note) ? esc(role.label + '：' + seg.note) : esc(role.label);
      return '<span class="' + cls + '" style="' + styles.join(';') + '"' + wAttr + ' title="' + title + '">' + esc(tok.t) + tag + '</span>';
    }).join('');
    host.innerHTML = '<div class="sent-line">' + html + '</div>';
    const clList = clRanges.map(r =>
      '<li><b class="cl-chip" style="background:' + CLAUSES[r.type].bg + ';border-color:' + CLAUSES[r.type].border + '">' + esc(CLAUSES[r.type].label) + '</b> <span class="cl-frag">' + esc(r.text) + '</span>' + (r.note ? ' <span class="cl-note">— ' + esc(r.note) + '</span>' : '') + '</li>'
    ).join('');
    return { clList };
  }

  /* ---- 本地降级渲染：连词高亮 + 提示 ---- */
  function renderLocal(host, text, connectives) {
    // 高亮句中的引导词（第一处）
    let html = esc(text);
    connectives.forEach(c => {
      const re = new RegExp('\\b(' + c.w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')\\b', 'i');
      html = html.replace(re, '<span class="conn">$1</span>');
    });
    host.innerHTML = '<div class="sent-line local">' + html + '</div>';
    const list = connectives.map(c => '<li><b class="conn-chip">' + esc(c.w) + '</b> <span class="cl-note">' + esc(c.hint) + '</span></li>').join('');
    return { clList: list };
  }

  /* ---- 状态与视图 ---- */
  let cur = null;          // {text, trans, w, src, analysis|null, source:'picked'|'paste'}
  let picked = null;       // 精选句缓存
  function ensurePicked() { if (!picked) picked = pickSentences(WORDS); return picked; }

  function cacheKey(t) { return 'ws_sent_' + t.length + '_' + stripWs(t).slice(0, 24); }
  function loadCache(t) { try { return JSON.parse(localStorage.getItem(cacheKey(t)) || 'null'); } catch (e) { return null; } }
  function saveCache(t, a) { try { localStorage.setItem(cacheKey(t), JSON.stringify(a)); } catch (e) {} }

  function renderView() {
    const host = $('#sentHost'); if (!host) return;
    if (!cur) { cur = ensurePicked()[0] || null; }
    if (!cur) {
      host.innerHTML = '<div class="q-empty">词库例句中暂未找到长难句</div>';
      return;
    }
    renderCurrent();
    renderChips();
  }

  function renderCurrent() {
    const host = $('#sentHost');
    const a = cur.analysis;
    let res;
    if (a && validateAnalysis(cur.text, a).ok) {
      res = renderAnalyzed(host, cur.text, a);
      $('#sentMode').innerHTML = '✦ 云端 AI 成分拆解 · 两层标注';
      $('#sentMode').className = 'sent-mode ai';
    } else {
      const conns = identifyConnectives(cur.text);
      res = renderLocal(host, cur.text, conns);
      $('#sentMode').innerHTML = a ? '⚠ AI 返回结构校验未通过，已降级连词识别' : '◐ 本地连词识别 · 连云后点「AI 拆解」看完整成分标注';
      $('#sentMode').className = 'sent-mode local';
    }
    $('#sentClauses').innerHTML = res.clList ? '<ul class="cl-ul">' + res.clList + '</ul>' : '<div class="q-empty">本句未识别到从句</div>';
    // 译文
    $('#sentTrans').innerHTML = cur.trans ? '<span class="tr-zh">' + esc(cur.trans) + '</span>' : '<span class="tr-zh none">（本地降级：译文待云端 AI 补充）</span>';
    // 难点词：AI gloss ∪ 句中命中词库的词
    renderGloss(a);
    renderMeta();
  }

  /* ---- AI 结果虚词过滤：短于 4 字母或常见虚词不进难点词（不挤占真难点） ---- */
  const STOPWORDS = /^(the|is|are|was|were|be|been|being|and|but|or|nor|for|not|no|it|its|this|that|these|those|he|she|they|them|his|her|their|with|from|into|onto|of|to|in|on|at|by|as|so|if|then|than|there|here|will|would|can|could|may|might|must|shall|should|do|does|did|done|have|has|had|you|your|yours|we|our|us|i|me|my|who|whom|which|what|when|where|why|how|about|over|under|up|down|out|off|too|very|just|also|both|each|such|some|any|all)$/i;
  function isStopword(w) { return String(w).length <= 3 || STOPWORDS.test(String(w).trim()); }

  function renderGloss(a) {
    const box = $('#sentGloss'); if (!box) return;
    const items = [];
    const seen = {};
    (a && Array.isArray(a.gloss) ? a.gloss : []).forEach(g => {
      if (g && g.w && !seen[g.w.toLowerCase()]) {
        seen[g.w.toLowerCase()] = 1;
        if (!isStopword(g.w)) items.push({ w: g.w, t: g.t || '', pos: g.pos || '', from: 'ai' });   // AI 虚词过滤；词库命中不受此限
      }
    });
    // 本地补充：句中命中词库的词（无 AI 时唯一的难点词来源；弯撇号规范化后匹配）
    tokenize(cur.text).forEach(tok => {
      if (!/^[A-Za-z]/.test(tok.t)) return;
      const w = normWord(tok.t).toLowerCase();
      if (seen[w]) return;
      const e = entryOf(w);
      if (e) { seen[w] = 1; items.push({ w: e.w, t: e.zh, pos: e.pos, from: 'dict' }); }
    });
    box.innerHTML = items.slice(0, 10).map(it =>
      '<span class="g-item" data-w="' + esc(it.w) + '"><b>' + esc(it.w) + '</b><small>' + esc(it.pos + ' ' + it.t) + '</small>' +
      '<button class="g-star" data-star="' + esc(it.w) + '" title="加入生词本">☆</button></span>'
    ).join('') || '<span class="q-empty" style="margin:0">本句暂无难点词</span>';
    Array.from(box.querySelectorAll('.g-star')).forEach(b => b.onclick = ev => {
      ev.stopPropagation();
      const w = b.dataset.star;
      if (toggleStar(w)) { b.textContent = '★'; b.classList.add('on'); toast('已加入生词本：' + w); }
    });
    Array.from(box.querySelectorAll('.g-item')).forEach(el => el.onclick = () => {
      const e = entryOf(el.dataset.w);
      if (e) toast(e.w + ' ' + e.pos + ' ' + e.zh);
    });
  }

  function renderMeta() {
    const m = $('#sentMeta');
    m.innerHTML = (cur.w ? '关联词条 <b>' + esc(cur.w) + '</b> · ' : '') +
      (cur.src ? '例句来源：' + esc(cur.src) : (cur.source === 'paste' ? '粘贴句 · AI 实时分析' : ''));
  }

  function renderChips() {
    const box = $('#sentChips'); if (!box) return;
    const list = ensurePicked();
    box.innerHTML = list.map((s, i) =>
      '<button class="s-chip' + (cur && cur.text === s.text ? ' active' : '') + '" data-i="' + i + '">' +
      esc(s.w) + ' · ' + esc(s.text.split(/\s+/).slice(0, 4).join(' ') + '…') + '</button>'
    ).join('');
    Array.from(box.querySelectorAll('.s-chip')).forEach(b => b.onclick = () => {
      const s = list[+b.dataset.i];
      cur = Object.assign({ source: 'picked' }, s, { analysis: loadCache(s.text) });
      renderCurrent(); renderChips();
    });
  }

  /* ---- AI 拆解 ---- */
  let busy = false;
  function analyze() {
    if (!cur || busy) return;
    const cached = loadCache(cur.text);
    if (cached && validateAnalysis(cur.text, cached).ok) { cur.analysis = cached; renderCurrent(); toast('已加载缓存的分析结果'); return; }
    if (!window.cloudBridge || !window.cloudBridge.isAvailable()) {
      toast('当前为纯浏览器环境（无云桥）· 展示本地连词识别');
      renderCurrent();
      return;
    }
    busy = true;
    const btn = $('#sentAnalyze');
    btn.disabled = true; btn.textContent = 'AI 拆解中…';
    window.cloudBridge.askAI('【长难句】\n' + cur.text, '', {}, answer => {
      busy = false;
      btn.disabled = false; btn.textContent = '✦ AI 拆解成分';
      if (answer == null) { toast('云端不可用或超时 · 保持本地降级展示'); renderCurrent(); return; }
      const cleaned = String(answer).replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
      let obj = null;
      try { obj = JSON.parse(cleaned); } catch (e) { obj = null; }
      const v = obj && validateAnalysis(cur.text, obj);
      if (v && v.ok) {
        cur.analysis = obj;
        if (obj.trans && !cur.trans) cur.trans = obj.trans;   // 粘贴句补翻译
        saveCache(cur.text, obj);
        renderCurrent();
        toast('拆解完成 · 两层标注已渲染');
      } else {
        cur.analysis = obj;    // 保留触发降级警示
        renderCurrent();
        toast('AI 返回未通过校验（' + (v ? v.reason : 'JSON') + '）· 已降级');
      }
    });
  }

  function analyzePaste() {
    const ta = $('#sentPaste');
    const text = (ta.value || '').trim().replace(/\s+/g, ' ');
    if (!text) { toast('先粘贴一个英文长难句'); return; }
    if (text.length > 600) { toast('句子太长（上限 600 字符），请拆成单句'); return; }
    cur = { text: text, trans: '', w: '', src: '', source: 'paste', analysis: loadCache(text) };
    renderCurrent(); renderChips();
  }

  /* ---- 图例 ---- */
  function renderLegend() {
    const box = $('#sentLegend'); if (!box) return;
    const roles = ROLE_KEYS.filter(k => k !== 'other').map(k =>
      '<span class="lg-item"><i style="color:' + ROLES[k].color + ';border-bottom:2px solid ' + ROLES[k].color + '">' + ROLES[k].label + '</i></span>'
    ).join('');
    const clauses = CLAUSE_KEYS.map(k =>
      '<span class="lg-item"><i style="background:' + CLAUSES[k].bg + ';border:1px solid ' + CLAUSES[k].border + '">' + CLAUSES[k].label + '</i></span>'
    ).join('');
    box.innerHTML = '<div class="lg-row"><span class="lg-cap">成分</span>' + roles + '</div><div class="lg-row"><span class="lg-cap">从句</span>' + clauses + '</div>';
  }

  /* ---- 初始化绑定 ---- */
  function bind() {
    const btn = $('#sentAnalyze'); if (!btn) return;
    btn.onclick = analyze;
    $('#sentPasteBtn').onclick = analyzePaste;
    // 句中词点击：显示词库释义
    $('#sentHost').addEventListener('click', ev => {
      const el = ev.target.closest('.stok[data-w]');
      if (!el) return;
      const e = entryOf(normWord(el.dataset.w).toLowerCase());
      if (e) toast(e.w + ' ' + e.pos + ' ' + e.zh + '（点下方 ☆ 收进生词本）');
      else toast('「' + el.dataset.w + '」不在词库中');
    });
    renderLegend();
  }

  return { pickSentences, identifyConnectives, validateAnalysis, tokenize, renderView, bind, analyze };
})();
