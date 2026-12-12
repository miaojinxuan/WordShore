/* ============================================================
 * js/exam-ui.js · 阅读 / 听力 / 作文 / 套卷 / 导入 / 笔记 / 错题本视图
 * 只操作本机 S.exam；不请求外部服务。界面明确区分客观判分与主观自评。
 * ============================================================ */
'use strict';
var EXAMUI = (function () {
  const UI = {
    reading: { paperId: '', i: 0, revealed: {} },
    listening: { paperId: '', i: 0, revealed: {}, rate: 0.85, chunk: 0 },
    exam: { paperId: '', i: 0, revealed: {} },
    writing: { paperId: '', tab: 'writing', showRef: false },
    importer: { kind: 'bank', text: '', fileName: '', preview: null },
    notes: { editing: '', prefill: null, q: '' },
    mistakes: { practice: false }
  };
  const MODE_NAME = { reading: '阅读训练', listening: '听力训练', exam: '整套模考' };
  const ROOT = { reading: '#readingRoot', listening: '#listeningRoot', exam: '#examRoot', writing: '#writingRoot', import: '#importRoot', notes: '#notesRoot', mistakes: '#mistakesRoot' };
  let speechToken = 0;
  const $id = id => document.getElementById(id);
  const lower = v => String(v == null ? '' : v).trim().toLowerCase();
  const fmtTime = sec => {
    const n = Math.max(0, Math.round(sec || 0));
    return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
  };
  const answerKey = it => it.sectionId + '::' + it.questionId;
  const paperOf = mode => EXAM.getPaper(S, UI[mode].paperId);
  const escLines = s => esc(s || '');
  function download(name, text, type) {
    try {
      const blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 500);
    } catch (e) { toast('当前环境无法下载，请复制文本手动保存'); }
  }
  function paperOptions(selected) {
    return EXAM.allPapers(S).map(p => '<option value="' + esc(p.id) + '"' + (p.id === selected ? ' selected' : '') + '>' +
      esc(p.level + ' · ' + p.title) + '</option>').join('');
  }
  function choosePaper(mode) {
    const papers = EXAM.allPapers(S);
    if (!papers.length) return null;
    if (!EXAM.getPaper(S, UI[mode].paperId)) {
      const first = papers.find(p => p.level === 'CET4') || papers[0];
      UI[mode].paperId = first.id; UI[mode].i = 0; UI[mode].revealed = {};
    }
    return paperOf(mode);
  }
  function sourceLine(paper) {
    const imported = ((S.exam && S.exam.imported) || []).some(p => p.id === paper.id);
    const meta = esc(paper.level) + ' · ' + esc(paper.year || '未标年份') + ' · ' + (paper.tags || []).map(esc).join(' / ');
    return '<div class="exam-source">来源：' + (imported ? '本机导入题库' : '用户指定样例仓库') + ' · ' + meta + '<br>' +
      (imported ? '内容由你导入，请自行核对版权、答案与解析。' : '题面为模拟或原创题面，<b>不是官方真题原卷</b>。') + '</div>';
  }
  function renderCounts() {
    const papers = EXAM.allPapers(S);
    if ($id('nRead')) $id('nRead').textContent = papers.length;
    if ($id('nListen')) $id('nListen').textContent = papers.length;
    if ($id('nWrite')) $id('nWrite').textContent = papers.length;
    if ($id('nExam')) $id('nExam').textContent = papers.length;
    if ($id('nMistake')) $id('nMistake').textContent = Object.keys(S.exam.mistakes).length;
    if ($id('nNote')) $id('nNote').textContent = Object.keys(S.exam.notes).length;
  }

  /* ================= 客观题练习（阅读 / 听力 / 套卷） ================= */
  function sectionOf(paper, id) { return paper.sections.find(s => s.id === id) || paper.sections[0]; }
  function optLetter(opt, i) {
    const m = String(opt).match(/^\s*([A-Z])\s*[.、]/);
    return m ? m[1] : String.fromCharCode(65 + i);
  }
  function materialHTML(paper, item, mode) {
    const section = sectionOf(paper, item.sectionId);
    if (mode === 'listening') {
      const chunks = EXAM.listeningChunks(section, item.question);
      const audio = section.audio ? '<audio controls src="' + esc(section.audio) + '" class="exam-audio"></audio>' :
        '<div class="listen-tools"><button class="btn btn-secondary" data-act="play">▷ 播放材料</button>' +
        '<button class="btn btn-secondary" data-act="stop">■ 停止</button>' +
        '<label>分段 <select class="listen-chunk">' + chunks.map((c, i) => '<option value="' + i + '"' + (i === UI.listening.chunk ? ' selected' : '') + '>第 ' + (i + 1) + ' 段</option>').join('') + '</select></label>' +
        '<label>语速 <select class="listen-rate"><option value="0.75">0.75×</option><option value="0.85">0.85×</option><option value="1">1×</option><option value="1.25">1.25×</option></select></label>' +
        '<label class="listen-loop"><input type="checkbox" class="listen-loop-check" /> 单段循环</label></div>' +
        '<p class="exam-sub">本样例题库无音频，使用本机语音合成；不可用时自动展开文字稿。</p>';
      return '<div class="exam-card exam-material"><h3>' + esc(section.title) + '</h3>' + audio +
        '<details class="exam-transcript"><summary>显示文字稿（做题前可先隐藏）</summary><div class="exam-note">' + escLines(chunks.join('\n\n') || '暂无文字稿') + '</div></details></div>';
    }
    if (!item.note) return '';
    return '<details class="exam-card exam-material" open><summary>' + esc(item.sectionTitle) + ' · 原文 / 词库</summary><div class="exam-note">' + escLines(item.note) + '</div></details>';
  }
  function questionHTML(paper, session, items, mode) {
    const st = UI[mode], it = items[st.i], q = it.question, key = answerKey(it);
    const value = session.answers[key] == null ? '' : String(session.answers[key]);
    const revealed = !!st.revealed[key] || session.submitted;
    let body = '';
    if (q.kind === 'choice') {
      body = '<div class="exam-options">' + q.options.map((opt, i) => {
        const letter = optLetter(opt, i), selected = value.toUpperCase() === letter;
        const right = letter === String(q.answer).toUpperCase();
        const cls = 'exam-opt' + (selected ? ' selected' : '') + (revealed && right ? ' correct' : '') + (revealed && selected && !right ? ' wrong' : '');
        return '<button type="button" class="' + cls + '" data-act="opt" data-value="' + letter + '"' + (session.submitted ? ' disabled' : '') + '>' + esc(opt) + '</button>';
      }).join('') + '</div>';
    } else {
      body = '<input class="exam-blank" data-answer-input value="' + esc(value) + '" placeholder="填写单词或答案" autocomplete="off" ' + (session.submitted ? 'disabled' : '') + ' />';
    }
    const feedback = revealed ? '<div class="exam-feedback ' + (EXAM.isCorrect(q, value) ? 'ok' : 'no') + '">' +
      '<b>' + (EXAM.isCorrect(q, value) ? '回答正确' : '正确答案：' + esc(q.answer)) + '</b><p>' + esc(q.explanation || '暂无解析') + '</p>' +
      '<button class="text-btn" data-act="note" data-key="' + esc(it.key) + '">✎ 为此题记笔记</button></div>' : '';
    return '<div class="exam-card exam-question" data-item-key="' + esc(it.key) + '">' +
      '<div class="exam-qmeta"><span>' + esc(it.sectionTitle) + '</span><span>第 ' + (st.i + 1) + ' / ' + items.length + ' 题</span></div>' +
      '<div class="exam-stem">' + esc(q.stem) + '</div>' + body + feedback +
      '<div class="exam-actions"><button class="btn btn-secondary" data-act="prev"' + (st.i <= 0 ? ' disabled' : '') + '>← 上一题</button>' +
      '<button class="btn btn-secondary" data-act="check"' + (session.submitted ? ' disabled' : '') + '>核对本题</button>' +
      '<button class="btn btn-primary" data-act="next"' + (st.i >= items.length - 1 ? ' disabled' : '') + '>下一题 →</button></div></div>';
  }
  function scoreHTML(paper, session, mode) {
    const score = session.score || { correct: 0, total: 0, percent: 0 };
    const full = EXAM.grade(paper, session, mode);
    const wrong = full.results.filter(r => !r.correct);
    const bySection = {};
    full.results.forEach(r => {
      const k = r.sectionTitle; bySection[k] = bySection[k] || { total: 0, correct: 0 };
      bySection[k].total++; if (r.correct) bySection[k].correct++;
    });
    let html = '<div class="exam-card exam-result"><h2>本项结果</h2><div class="exam-kpis">' +
      '<div><b>' + score.correct + '/' + score.total + '</b><span>客观题答对</span></div><div><b>' + score.percent + '%</b><span>正确率</span></div>' +
      '<div><b>' + fmtTime(session.elapsedSec) + '</b><span>用时</span></div></div>' +
      '<div class="exam-section-bars">' + Object.keys(bySection).map(k => '<div><span>' + esc(k) + '</span><b>' + bySection[k].correct + '/' + bySection[k].total + '</b></div>').join('') + '</div>' +
      '<p class="exam-sub">写作与翻译不自动判分，请对照参考内容并自评。</p></div>';
    html += '<div class="exam-card"><h3>错题与解析（' + wrong.length + '）</h3>' + (wrong.length ? wrong.map(r =>
      '<details class="exam-review"><summary>✗ ' + esc(r.question.stem || r.questionId) + '</summary>' +
      '<p>你的答案：<b>' + esc(r.answer || '未作答') + '</b>　正确答案：<b>' + esc(r.question.answer) + '</b></p>' +
      '<p>' + esc(r.question.explanation || '暂无解析') + '</p><button class="text-btn" data-act="note" data-key="' + esc(r.key) + '">✎ 记笔记</button></details>').join('') : '<p>全部答对，没有新增错题。</p>') + '</div>';
    html += '<details class="exam-card"><summary>查看全部逐题对照</summary>' + full.results.map(r =>
      '<div class="exam-review-line">' + (r.correct ? '✓' : '✗') + ' ' + esc(r.question.stem || r.questionId) + '<br><small>你的答案 ' + esc(r.answer || '未作答') + ' / 正确 ' + esc(r.question.answer) + '</small></div>').join('') + '</details>';
    if (mode === 'exam') html += subjectiveResults(paper, session);
    return html;
  }
  function subjectiveResults(paper, session) {
    return EXAM.sectionsFor(paper, 'writing').map(s => '<div class="exam-card"><h3>' + esc(s.title) + '</h3>' +
      '<div class="exam-note">' + escLines(s.prompt) + '</div><h4>我的作答</h4><div class="exam-note">' + escLines(session.essays[s.id] || '未作答') + '</div>' +
      '<details><summary>参考范文 / 译文</summary><div class="exam-note">' + escLines(s.reference || '暂无参考') + '</div></details>' +
      '<div class="self-row"><span>我的自评：</span>' + ['需重写', '可提升', '达标'].map(x => '<button data-act="exam-self" data-section="' + esc(s.id) + '" data-value="' + x + '" class="' + (session.self[s.id] === x ? 'active' : '') + '">' + x + '</button>').join('') + '</div></div>').join('');
  }
  function examEssaysHTML(paper, session) {
    return '<div class="exam-card"><h3>写作与翻译草稿</h3><p class="exam-sub">主观题不计入客观题得分；交卷后可对照参考并自评。</p>' +
      EXAM.sectionsFor(paper, 'writing').map(s => '<label class="exam-essay-label">' + esc(s.title) + '</label>' +
        '<textarea class="exam-essay" data-section="' + esc(s.id) + '" rows="5" placeholder="在此作答…">' + esc(session.essays[s.id] || '') + '</textarea>').join('') + '</div>';
  }
  function renderPractice(mode) {
    const root = document.querySelector(ROOT[mode]); if (!root) return;
    const paper = choosePaper(mode);
    if (!paper) { root.innerHTML = '<div class="exam-card">暂无试卷，请先到导入中心添加题库。</div>'; return; }
    const st = UI[mode], key = EXAM.sessionKey(paper.id, mode);
    let session = S.exam.progress[key];
    if (mode !== 'exam' || session) session = EXAM.ensureSession(S, paper, mode);
    let html = '<div class="exam-head"><div><h2>' + MODE_NAME[mode] + '</h2><p class="exam-sub">' +
      ({ reading: '选词填空 / 长篇匹配 / 仔细阅读 · 提交后统一判分', listening: '分段播放 / 语速 / 文字稿 · 无音频也能练', exam: '按整卷时长计时 · 客观题交卷判分 · 主观题自评' })[mode] + '</p></div>' +
      '<select class="exam-paper" data-mode="' + mode + '">' + paperOptions(paper.id) + '</select></div>' + sourceLine(paper);
    if (mode === 'exam' && !session) {
      root.innerHTML = html + '<div class="exam-card exam-intro"><h3>' + esc(paper.title) + '</h3>' +
        '<p>整卷时长 <b>' + paper.durationMinutes + '</b> 分钟 · ' + EXAM.itemsFor(paper, 'exam').length + ' 道客观题 + 写作 / 翻译。</p>' +
        '<p>开始后持续计时，刷新页面可继续；时间到自动交卷。</p><button class="btn btn-primary" data-act="start-exam">开始模考</button></div>';
      return;
    }
    const items = EXAM.itemsFor(paper, mode);
    if (!items.length) { root.innerHTML = html + '<div class="exam-card">本套没有此题型的客观题。</div>'; return; }
    st.i = Math.max(0, Math.min(st.i, items.length - 1));
    const answered = items.filter(it => String(session.answers[answerKey(it)] || '').trim()).length;
    html += '<div class="exam-status"><span>已答 ' + answered + ' / ' + items.length + '</span>' +
      (mode === 'exam' ? '<b class="exam-clock" id="examClock">剩余时间 ' + fmtTime(EXAM.timeLeft(paper, session)) + '</b>' : '<span>进度本机自动保存</span>') + '</div>';
    if (session.submitted) {
      html += scoreHTML(paper, session, mode) + '<div class="exam-actions"><button class="btn btn-secondary" data-act="restart">重新练习</button></div>';
    } else {
      html += materialHTML(paper, items[st.i], mode) + questionHTML(paper, session, items, mode);
      if (mode === 'exam') html += examEssaysHTML(paper, session);
      html += '<div class="exam-submit-row"><button class="btn btn-primary" data-act="submit">' + (mode === 'exam' ? '交卷并查看报告' : '提交并看结果') + '</button>' +
        '<button class="btn btn-secondary" data-act="restart">重新开始</button></div>';
    }
    root.innerHTML = html;
    const rate = root.querySelector('.listen-rate'); if (rate) rate.value = String(UI.listening.rate);
  }

  /* ================= 作文与翻译 ================= */
  function draftOf(paper, section) {
    return S.exam.drafts[paper.id + '/' + section.id] || { text: '', self: '', updatedAt: 0 };
  }
  function renderWriting() {
    const root = document.querySelector(ROOT.writing); if (!root) return;
    const paper = choosePaper('writing'); if (!paper) { root.innerHTML = '<div class="exam-card">暂无试卷。</div>'; return; }
    const sections = EXAM.sectionsFor(paper, 'writing');
    let section = sections.find(s => s.type === UI.writing.tab) || sections[0];
    if (!section) { root.innerHTML = '<div class="exam-card">本套没有写作或翻译部分。</div>'; return; }
    UI.writing.tab = section.type;
    const draft = draftOf(paper, section), stats = EXAM.writingStats(draft.text);
    const limit = section.wordLimit || (section.type === 'writing' ? 120 : 0);
    root.innerHTML = '<div class="exam-head"><div><h2>作文与翻译</h2><p class="exam-sub">草稿本机保存 · 本地写作检查 · 参考内容 + 自评，非 AI 自动批改</p></div>' +
      '<select class="exam-paper" data-mode="writing">' + paperOptions(paper.id) + '</select></div>' + sourceLine(paper) +
      '<div class="exam-tabs"><button data-act="write-tab" data-tab="writing" class="' + (section.type === 'writing' ? 'active' : '') + '">写作</button>' +
      '<button data-act="write-tab" data-tab="translation" class="' + (section.type === 'translation' ? 'active' : '') + '">翻译</button></div>' +
      '<div class="exam-card"><h3>' + esc(section.title) + '</h3><div class="exam-note">' + escLines(section.prompt) + '</div>' +
      (section.promptZh ? '<p class="exam-sub">' + esc(section.promptZh) + '</p>' : '') +
      '<textarea id="writingDraft" class="exam-essay" rows="10" placeholder="在此写下你的作答…">' + esc(draft.text) + '</textarea>' +
      '<div class="writing-stats" id="writingStats">' + writingStatsHTML(stats, limit) + '</div>' +
      '<div class="exam-actions"><button class="btn btn-primary" data-act="save-draft">保存草稿</button><button class="btn btn-secondary" data-act="finish-draft">完成并自评</button></div></div>' +
      ((UI.writing.showRef || draft.self) ? '<div class="exam-card"><h3>参考范文 / 译文</h3><div class="exam-note">' + escLines(section.reference || '暂无参考') + '</div>' +
        '<div class="self-row"><span>我的自评：</span>' + ['需重写', '可提升', '达标'].map(x => '<button data-act="self" data-value="' + x + '" class="' + (draft.self === x ? 'active' : '') + '">' + x + '</button>').join('') + '</div></div>' : '');
  }
  function writingStatsHTML(stats, limit) {
    return '<span>英文词数 <b>' + stats.words + '</b>' + (limit ? ' / 建议 ' + limit : '') + '</span><span>句子 <b>' + stats.sentences + '</b></span>' +
      '<span>平均句长 <b>' + stats.avg + '</b></span><span>衔接词 <b>' + (stats.connectors.length ? esc(stats.connectors.join(', ')) : '暂未识别') + '</b></span>' +
      '<small>仅为本地文本统计，不构成语言质量评分。</small>';
  }
  function currentWriting() {
    const paper = paperOf('writing');
    const section = paper && EXAM.sectionsFor(paper, 'writing').find(s => s.type === UI.writing.tab);
    return { paper, section };
  }
  function saveWritingDraft(self) {
    const { paper, section } = currentWriting(); if (!paper || !section) return;
    const key = paper.id + '/' + section.id, old = draftOf(paper, section);
    S.exam.drafts[key] = { text: $id('writingDraft') ? $id('writingDraft').value : old.text, self: self || old.self || '', updatedAt: Date.now() };
    save(); renderCounts();
  }

  /* ================= 导入中心 ================= */
  const BANK_TEMPLATE = JSON.stringify({ papers: [{ id: 'my-cet4-01', title: '我的四级练习卷', level: 'CET4', year: 'custom', durationMinutes: 125, tags: ['自定义'], sections: [{ id: 'reading', title: 'Reading 阅读', type: 'reading', note: '在这里粘贴阅读短文。', questions: [{ id: 'r1', kind: 'choice', stem: 'What is the main idea?', options: ['A. First', 'B. Second', 'C. Third', 'D. Fourth'], answer: 'A', explanation: '中文解析。' }] }] }] }, null, 2);
  const WORD_TEMPLATE = '#separator:Comma\n#columns:word,ipa,pos,zh\nabundant,/əˈbʌndənt/,adj.,丰富的；充裕的\n';
  function renderImport() {
    const root = document.querySelector(ROOT.import); if (!root) return;
    const im = UI.importer;
    root.innerHTML = '<div class="exam-head"><div><h2>导入中心</h2><p class="exam-sub">文件选择 / 拖拽 / 粘贴 · 全部在本机解析，不上传</p></div></div>' +
      '<div class="exam-tabs"><button data-act="import-kind" data-kind="bank" class="' + (im.kind === 'bank' ? 'active' : '') + '">题库 JSON</button>' +
      '<button data-act="import-kind" data-kind="words" class="' + (im.kind === 'words' ? 'active' : '') + '">单词本</button></div>' +
      '<div class="exam-card"><h3>' + (im.kind === 'bank' ? '导入自己的题目' : '导入自己的单词本') + '</h3>' +
      '<p class="exam-sub">' + (im.kind === 'bank'
        ? '兼容用户指定仓库的 {papers:[...]}、试卷数组、单套试卷；单文件上限 2MB。'
        : '兼容 CSV / TSV / 分号文本、Quizlet 式“单词 Tab 释义”、每行一词（缺释义先用占位）、Anki # 文件头，以及 qwerty-learner 的 name/trans JSON。') + '</p>' +
      '<div class="drop-zone" id="importDrop">⇩ 把文件拖到这里，或 <button class="text-btn" data-act="choose-file">选择文件</button><input type="file" id="examImportFile" accept=".json,.csv,.tsv,.txt" hidden /></div>' +
      '<textarea id="importText" class="import-text" rows="10" placeholder="也可以直接粘贴文本…">' + esc(im.text) + '</textarea>' +
      '<div class="import-controls"><label>重复内容 <select id="importPolicy"><option value="skip">跳过（默认）</option><option value="update">更新内容</option></select></label>' +
      '<button class="btn btn-secondary" data-act="preview">预览与校验</button><button class="btn btn-primary" data-act="do-import">确认导入</button></div>' +
      '<div class="template-row">下载模板：<button class="text-btn" data-act="template" data-kind="' + im.kind + '">' + (im.kind === 'bank' ? '题库 JSON 模板' : '单词 CSV 模板') + '</button>' +
      (im.kind === 'words' ? '<button class="text-btn" data-act="template" data-kind="qwerty">qwerty JSON 模板</button>' : '') + '</div>' +
      '<div id="importPreview">' + previewHTML(im.preview) + '</div></div>' +
      '<div class="exam-card"><h3>格式说明</h3><p class="exam-sub">更新已有单词只改词条内容，保留原 SM-2 / FSRS 调度。apkg 是 SQLite 容器，本轮不支持；可先导出为 Anki 纯文本再导入。</p></div>';
  }
  function previewHTML(p) {
    if (!p) return '';
    const rows = p.rows || [];
    return '<div class="import-preview"><b>' + esc(p.title) + '</b><p>' + esc(p.summary) + '</p>' +
      (p.warnings && p.warnings.length ? '<ul class="import-warnings">' + p.warnings.slice(0, 20).map(w => '<li>' + esc(w) + '</li>').join('') + '</ul>' : '') +
      (rows.length ? '<pre>' + esc(rows.slice(0, 6).join('\n')) + '</pre>' : '') + '</div>';
  }
  function previewImport() {
    const im = UI.importer; im.text = $id('importText') ? $id('importText').value : im.text;
    if (!im.text.trim()) { im.preview = { title: '无法预览', summary: '请先选择文件或粘贴内容', warnings: [] }; }
    else if (im.kind === 'bank') {
      try {
        const n = EXAM.normalizeBank(JSON.parse(im.text));
        im.preview = { title: '题库校验', summary: '识别 ' + n.papers.length + ' 套 · ' + n.papers.reduce((x, p) => x + EXAM.itemsFor(p, 'exam').length, 0) + ' 道客观题 · ' + EXAM.byteLength(im.text) + ' 字节', warnings: n.warnings,
          rows: n.papers.map(p => p.id + ' | ' + p.title + ' | ' + p.level + ' | ' + p.sections.length + ' sections') };
      } catch (e) { im.preview = { title: 'JSON 解析失败', summary: e.message, warnings: [] }; }
    } else {
      const n = EXAM.parseWords(im.text);
      im.preview = { title: '单词本校验', summary: '识别 ' + n.entries.length + ' 条词条 · 格式 ' + n.format, warnings: n.warnings,
        rows: n.entries.map(e => e.w + ' | ' + e.pos + ' | ' + e.zh) };
    }
    const box = $id('importPreview'); if (box) box.innerHTML = previewHTML(im.preview);
    return im.preview;
  }
  function doImport() {
    const im = UI.importer; previewImport();
    if (!im.text.trim()) { toast('没有可导入内容'); return; }
    if (im.kind === 'bank') {
      const r = EXAM.importBank(S, im.text, $id('importPolicy').value);
      if (!r.papers.length) {
        im.preview = { title: '导入未完成', summary: r.warnings.join('；') || '没有通过校验的试卷', warnings: r.warnings };
        toast('没有通过校验的试卷'); renderImport(); return;
      }
      save(); toast('题库导入：新增 ' + r.added + ' · 更新 ' + r.updated + ' · 跳过 ' + r.skipped);
      im.preview = { title: '导入完成', summary: '新增 ' + r.added + ' · 更新 ' + r.updated + ' · 跳过 ' + r.skipped, warnings: r.warnings };
    } else {
      const n = EXAM.parseWords(im.text);
      if (!n.entries.length) { toast('没有通过校验的词条'); renderImport(); return; }
      const r = EXAM.applyWords(S, n.entries, $id('importPolicy').value);
      save();
      try { undoStack.length = 0; buildStudyQueue(); renderStudy(); renderLookup(); renderSidebar(); startDictation(); } catch (e) {}
      toast('单词导入：新增 ' + r.added + ' · 更新 ' + r.updated + ' · 跳过 ' + r.skipped);
      im.preview = { title: '导入完成', summary: '新增 ' + r.added + ' · 更新 ' + r.updated + ' · 跳过 ' + r.skipped, warnings: n.warnings, rows: n.entries.slice(0, 6).map(e => e.w + ' | ' + e.zh) };
    }
    renderCounts(); renderImport();
  }
  function readImportFile(file) {
    if (!file) return;
    if (file.size > EXAM.MAX_IMPORT_BYTES) { toast('文件超过 2MB 上限'); return; }
    const reader = new FileReader();
    reader.onload = () => { UI.importer.text = String(reader.result || ''); UI.importer.fileName = file.name; renderImport(); previewImport(); };
    reader.onerror = () => toast('文件读取失败'); reader.readAsText(file, 'UTF-8');
  }

  /* ================= 笔记 ================= */
  function renderNotes() {
    const root = document.querySelector(ROOT.notes); if (!root) return;
    const editing = UI.notes.editing ? S.exam.notes[UI.notes.editing] : null;
    const p = UI.notes.prefill || {};
    const n = editing || Object.assign({ id: '', kind: 'free', ref: '', title: '', text: '' }, p);
    root.innerHTML = '<div class="exam-head"><div><h2>学习笔记</h2><p class="exam-sub">自由笔记 / 按题挂载 · 本机保存 · 可搜索与导出</p></div><button class="btn btn-secondary" data-act="new-note">新建笔记</button></div>' +
      '<div class="exam-card note-editor"><input id="noteTitle" placeholder="笔记标题" value="' + esc(n.title) + '" />' +
      '<div class="note-meta"><select id="noteKind"><option value="free">自由笔记</option><option value="question">题目笔记</option><option value="word">单词笔记</option></select>' +
      '<input id="noteRef" placeholder="引用（题目 key 或单词，可留空）" value="' + esc(n.ref) + '" /></div>' +
      '<textarea id="noteText" rows="7" placeholder="记录思路、错因、搭配或复盘…">' + esc(n.text) + '</textarea>' +
      '<div class="exam-actions"><button class="btn btn-primary" data-act="save-note" data-id="' + esc(n.id || '') + '">保存笔记</button><button class="btn btn-secondary" data-act="export-notes">导出 JSON</button></div></div>' +
      '<div class="note-search"><input id="noteSearch" placeholder="搜索标题 / 正文 / 引用" value="' + esc(UI.notes.q) + '" /></div><div id="noteList">' + noteListHTML() + '</div>';
    $id('noteKind').value = n.kind || 'free'; UI.notes.prefill = null;
  }
  function noteListHTML() {
    const q = lower(UI.notes.q);
    const list = EXAM.noteList(S).filter(n => !q || lower(n.title + ' ' + n.text + ' ' + n.ref).includes(q));
    if (!list.length) return '<div class="exam-card">暂无匹配笔记。</div>';
    return list.map(n => '<div class="exam-card note-item"><div><h3>' + esc(n.title) + '</h3><span class="exam-sub">' + esc(n.kind) + ' · ' + new Date(n.updatedAt).toLocaleString() + '</span></div>' +
      (n.ref ? '<code>' + esc(n.ref) + '</code>' : '') + '<p>' + esc(n.text) + '</p><div class="exam-actions"><button class="text-btn" data-act="edit-note" data-id="' + esc(n.id) + '">编辑</button><button class="text-btn danger" data-act="delete-note" data-id="' + esc(n.id) + '">删除</button></div></div>').join('');
  }
  function startNote(key) {
    const it = EXAM.itemByKey(S, key);
    UI.notes.editing = ''; UI.notes.prefill = { kind: 'question', ref: key, title: it ? '错题笔记：' + (it.question.stem || it.questionId).slice(0, 40) : '题目笔记', text: '' };
    setView('notes');
  }

  /* ================= 错题本 ================= */
  function mistakeItem(key, m) {
    return EXAM.itemByKey(S, key) || { key, paperId: m.paperId, sectionId: m.sectionId, questionId: m.questionId,
      sectionType: m.sectionType, sectionTitle: m.sectionId, note: '', question: { id: m.questionId, kind: m.kind, stem: m.stem, options: m.options || [], answer: m.answer, explanation: m.explanation } };
  }
  function renderMistakes() {
    const root = document.querySelector(ROOT.mistakes); if (!root) return;
    const entries = Object.entries(S.exam.mistakes).sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0));
    let html = '<div class="exam-head"><div><h2>错题本</h2><p class="exam-sub">阅读 / 听力 / 套卷答错自动收集 · 连续答对 2 次毕业 · 与刷词“错词本”独立</p></div>' +
      '<button class="btn btn-primary" data-act="toggle-mist-practice">' + (UI.mistakes.practice ? '返回错题列表' : '重练错题') + '</button></div>';
    if (!entries.length) { root.innerHTML = html + '<div class="exam-card">暂无错题。完成一次阅读、听力或套卷提交后，答错题目会出现在这里。</div>'; return; }
    html += '<div class="exam-status"><span>待巩固 ' + entries.length + ' 题</span><span>失分次数 / 连续答对会显示在每题下方</span></div>';
    root.innerHTML = html + entries.map(([key, m]) => {
      const it = mistakeItem(key, m), q = it.question;
      const answerControl = q.kind === 'choice' ? '<select class="mist-answer"><option value="">请选择</option>' + q.options.map((o, i) => { const l = optLetter(o, i); return '<option value="' + l + '">' + esc(o) + '</option>'; }).join('') + '</select>' : '<input class="mist-answer" placeholder="填写答案" />';
      return '<div class="exam-card mistake-card" data-key="' + esc(key) + '"><div class="exam-qmeta"><span>' + esc(it.sectionTitle) + ' · 失分 ' + (m.miss || 0) + ' 次 · 连续答对 ' + (m.ok || 0) + '</span><button class="text-btn danger" data-act="remove-mistake" data-key="' + esc(key) + '">移除</button></div>' +
        '<div class="exam-stem">' + esc(q.stem) + '</div>' + (UI.mistakes.practice ? answerControl + '<button class="btn btn-secondary" data-act="check-mistake" data-key="' + esc(key) + '">核对</button>' :
          '<details><summary>查看答案与解析</summary><p>正确答案：<b>' + esc(q.answer) + '</b></p><p>' + esc(q.explanation || '') + '</p></details>') +
        '<button class="text-btn" data-act="note" data-key="' + esc(key) + '">✎ 记笔记</button></div>';
    }).join('');
  }
  function checkMistake(key) {
    const m = S.exam.mistakes[key]; if (!m) return;
    const card = document.querySelector('.mistake-card[data-key="' + key.replace(/"/g, '\\"') + '"]');
    const control = card && card.querySelector('.mist-answer');
    const answer = control ? control.value : '';
    if (!String(answer).trim()) { toast('请先作答'); return; }
    const it = mistakeItem(key, m), ok = EXAM.isCorrect(it.question, answer);
    m.lastAnswer = answer; m.ts = Date.now();
    if (ok) { m.ok = (m.ok || 0) + 1; toast(m.ok >= 2 ? '连续答对 2 次，本题已毕业' : '答对了，再答对 1 次毕业'); }
    else { m.miss = (m.miss || 0) + 1; m.ok = 0; toast('仍不正确：' + it.question.answer); }
    if (m.ok >= 2) delete S.exam.mistakes[key];
    save(); renderCounts(); renderMistakes();
  }

  /* ================= 事件与启动 ================= */
  function saveAnswer(mode) {
    const paper = paperOf(mode), session = paper && S.exam.progress[EXAM.sessionKey(paper.id, mode)];
    if (paper && session) { session.updatedAt = Date.now(); save(); }
  }
  function handleClick(root, mode, ev) {
    const b = ev.target.closest('[data-act]'); if (!b || !root.contains(b)) return;
    const act = b.dataset.act;
    if (act === 'note') { startNote(b.dataset.key); return; }
    if (mode === 'reading' || mode === 'listening' || mode === 'exam') {
      const paper = paperOf(mode); if (!paper) return;
      const key = EXAM.sessionKey(paper.id, mode), session = S.exam.progress[key];
      if (act === 'start-exam') { EXAM.ensureSession(S, paper, 'exam'); save(); renderPractice('exam'); return; }
      if (!session) return;
      const items = EXAM.itemsFor(paper, mode), st = UI[mode];
      if (act === 'opt') { session.answers[answerKey(items[st.i])] = b.dataset.value; saveAnswer(mode); renderPractice(mode); }
      else if (act === 'prev') { st.i = Math.max(0, st.i - 1); renderPractice(mode); }
      else if (act === 'next') { st.i = Math.min(items.length - 1, st.i + 1); renderPractice(mode); }
      else if (act === 'check') {
        const it = items[st.i];
        if (it.question.kind === 'blank') { const inp = root.querySelector('[data-answer-input]'); session.answers[answerKey(it)] = inp ? inp.value : ''; }
        if (!String(session.answers[answerKey(it)] || '').trim()) { toast('请先作答再核对'); return; }
        st.revealed[answerKey(it)] = true; saveAnswer(mode); renderPractice(mode);
      } else if (act === 'exam-self') {
        session.self[b.dataset.section] = b.dataset.value; saveAnswer('exam'); renderPractice('exam'); toast('已记录整卷自评：' + b.dataset.value);
      } else if (act === 'submit') {
        const unanswered = items.filter(it => !String(session.answers[answerKey(it)] || '').trim()).length;
        if (mode === 'exam' && unanswered && !confirm('还有 ' + unanswered + ' 道客观题未作答，确定交卷？')) return;
        EXAM.submit(S, paper, mode); save(); renderCounts(); renderPractice(mode); toast('已生成本项报告');
      } else if (act === 'restart') {
        if (confirm('重新开始会清空本项答案与结果，确定？')) { EXAM.restart(S, paper, mode); st.i = 0; st.revealed = {}; save(); renderPractice(mode); }
      } else if (act === 'play') playListening(paper, items[st.i]);
      else if (act === 'stop') { speechToken++; try { speechSynthesis.cancel(); } catch (e) {} }
      return;
    }
    if (mode === 'writing') {
      if (act === 'write-tab') { saveWritingDraft(); UI.writing.tab = b.dataset.tab; UI.writing.showRef = false; renderWriting(); }
      else if (act === 'save-draft') { saveWritingDraft(); toast('草稿已保存在本机'); renderWriting(); }
      else if (act === 'finish-draft') { saveWritingDraft(); UI.writing.showRef = true; renderWriting(); }
      else if (act === 'self') { saveWritingDraft(b.dataset.value); UI.writing.showRef = true; renderWriting(); toast('已记录自评：' + b.dataset.value); }
      return;
    }
    if (mode === 'import') {
      if (act === 'import-kind') { UI.importer.kind = b.dataset.kind; UI.importer.preview = null; renderImport(); }
      else if (act === 'choose-file') $id('examImportFile').click();
      else if (act === 'preview') previewImport();
      else if (act === 'do-import') doImport();
      else if (act === 'template') {
        if (b.dataset.kind === 'bank') download('wordshore-bank-template.json', BANK_TEMPLATE, 'application/json');
        else if (b.dataset.kind === 'qwerty') download('wordshore-qwerty-words.json', JSON.stringify([{ name: 'abundant', trans: ['adj. 丰富的；充裕的'] }], null, 2), 'application/json');
        else download('wordshore-words-template.csv', WORD_TEMPLATE, 'text/csv');
      }
      return;
    }
    if (mode === 'notes') {
      if (act === 'new-note') { UI.notes.editing = ''; UI.notes.prefill = null; renderNotes(); }
      else if (act === 'save-note') {
        const note = EXAM.saveNote(S, { id: b.dataset.id, title: $id('noteTitle').value, kind: $id('noteKind').value, ref: $id('noteRef').value, text: $id('noteText').value });
        UI.notes.editing = note.id; save(); renderCounts(); renderNotes(); toast('笔记已保存');
      } else if (act === 'edit-note') { UI.notes.editing = b.dataset.id; renderNotes(); }
      else if (act === 'delete-note') { if (confirm('删除这条笔记？')) { delete S.exam.notes[b.dataset.id]; UI.notes.editing = ''; save(); renderCounts(); renderNotes(); } }
      else if (act === 'export-notes') download('wordshore-notes-' + dayKey() + '.json', JSON.stringify(EXAM.noteList(S), null, 2), 'application/json');
      return;
    }
    if (mode === 'mistakes') {
      if (act === 'toggle-mist-practice') { UI.mistakes.practice = !UI.mistakes.practice; renderMistakes(); }
      else if (act === 'check-mistake') checkMistake(b.dataset.key);
      else if (act === 'remove-mistake') { if (confirm('把本题移出错题本？')) { delete S.exam.mistakes[b.dataset.key]; save(); renderCounts(); renderMistakes(); } }
    }
  }
  function handleChange(root, mode, ev) {
    const t = ev.target;
    if (t.classList.contains('exam-paper')) {
      const m = t.dataset.mode; UI[m].paperId = t.value; UI[m].i = 0; UI[m].revealed = {}; UI[m].showRef = false;
      if (m === 'writing') renderWriting(); else renderPractice(m); return;
    }
    if ((mode === 'reading' || mode === 'listening' || mode === 'exam') && t.hasAttribute('data-answer-input')) {
      const paper = paperOf(mode), it = EXAM.itemsFor(paper, mode)[UI[mode].i];
      S.exam.progress[EXAM.sessionKey(paper.id, mode)].answers[answerKey(it)] = t.value; saveAnswer(mode); return;
    }
    if (mode === 'exam' && t.classList.contains('exam-essay')) {
      const paper = paperOf('exam'), session = S.exam.progress[EXAM.sessionKey(paper.id, 'exam')];
      session.essays[t.dataset.section] = t.value; saveAnswer('exam'); return;
    }
    if (mode === 'listening' && t.classList.contains('listen-rate')) UI.listening.rate = Number(t.value) || 0.85;
    if (mode === 'listening' && t.classList.contains('listen-chunk')) UI.listening.chunk = Number(t.value) || 0;
    if (mode === 'import' && t.id === 'examImportFile') readImportFile(t.files && t.files[0]);
  }
  function handleInput(root, mode, ev) {
    const t = ev.target;
    if ((mode === 'reading' || mode === 'listening' || mode === 'exam') && t.hasAttribute('data-answer-input')) {
      const paper = paperOf(mode), it = paper && EXAM.itemsFor(paper, mode)[UI[mode].i];
      const session = paper && S.exam.progress[EXAM.sessionKey(paper.id, mode)];
      if (paper && it && session) { session.answers[answerKey(it)] = t.value; saveAnswer(mode); }
      return;
    }
    if (mode === 'exam' && t.classList.contains('exam-essay')) {
      const paper = paperOf('exam'), session = paper && S.exam.progress[EXAM.sessionKey(paper.id, 'exam')];
      if (session) { session.essays[t.dataset.section] = t.value; saveAnswer('exam'); }
      return;
    }
    if (mode === 'writing' && t.id === 'writingDraft') {
      const { section } = currentWriting(), stats = EXAM.writingStats(t.value);
      const box = $id('writingStats'), limit = section ? (section.wordLimit || (section.type === 'writing' ? 120 : 0)) : 0;
      if (box) box.innerHTML = writingStatsHTML(stats, limit);
    }
    if (mode === 'notes' && t.id === 'noteSearch') { UI.notes.q = t.value; $id('noteList').innerHTML = noteListHTML(); }
    if (mode === 'import' && t.id === 'importText') UI.importer.text = t.value;
  }
  function playListening(paper, item) {
    const section = sectionOf(paper, item.sectionId), chunks = EXAM.listeningChunks(section, item.question);
    const text = chunks[Math.min(UI.listening.chunk, Math.max(0, chunks.length - 1))] || chunks.join('\n');
    if (!text) { toast('本段没有文字稿'); return; }
    if (!('speechSynthesis' in window)) {
      const d = document.querySelector('#listeningRoot .exam-transcript'); if (d) d.open = true;
      toast('本机无语音合成，已展开文字稿'); return;
    }
    const token = ++speechToken;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = UI.listening.rate;
      const loop = document.querySelector('#listeningRoot .listen-loop-check');
      u.onend = () => { if (token === speechToken && loop && loop.checked) setTimeout(() => { if (token === speechToken) playListening(paper, item); }, 350); };
      speechSynthesis.speak(u);
    } catch (e) { toast('语音播放不可用，请阅读文字稿'); }
  }
  function tick() {
    // 计时属于会话而非可见视图：离开模考页后仍持续计时，时间到立即交卷。
    let expired = 0;
    Object.keys(S.exam.progress).forEach(key => {
      if (!key.endsWith('@exam')) return;
      const session = S.exam.progress[key], paper = EXAM.getPaper(S, key.slice(0, -5));
      if (!paper || !session || session.submitted) return;
      if (EXAM.timeLeft(paper, session) <= 0) { EXAM.submit(S, paper, 'exam'); expired++; }
    });
    const pane = $id('pane-exam'), active = pane && pane.classList.contains('active');
    const paper = paperOf('exam'), session = paper && S.exam.progress[EXAM.sessionKey(paper.id, 'exam')];
    if (expired) {
      save(); renderCounts(); if (active) renderPractice('exam');
      toast('时间到，已自动交卷' + (expired > 1 ? '（' + expired + ' 套）' : '')); return;
    }
    if (active && paper && session && !session.submitted) {
      const clock = $id('examClock'); if (clock) clock.textContent = '剩余时间 ' + fmtTime(EXAM.timeLeft(paper, session));
    }
  }
  function bind() {
    Object.keys(ROOT).forEach(mode => {
      const root = document.querySelector(ROOT[mode]); if (!root) return;
      root.addEventListener('click', ev => handleClick(root, mode, ev));
      root.addEventListener('change', ev => handleChange(root, mode, ev));
      root.addEventListener('input', ev => handleInput(root, mode, ev));
    });
    const drop = $id('importDrop');
    document.addEventListener('dragover', ev => { const z = ev.target.closest && ev.target.closest('#importDrop'); if (z) { ev.preventDefault(); z.classList.add('drag'); } });
    document.addEventListener('dragleave', ev => { const z = ev.target.closest && ev.target.closest('#importDrop'); if (z) z.classList.remove('drag'); });
    document.addEventListener('drop', ev => { const z = ev.target.closest && ev.target.closest('#importDrop'); if (z) { ev.preventDefault(); z.classList.remove('drag'); readImportFile(ev.dataTransfer.files && ev.dataTransfer.files[0]); } });
    setInterval(tick, 1000);
  }
  function render(view) {
    if (view === 'reading' || view === 'listening' || view === 'exam') renderPractice(view);
    else if (view === 'writing') renderWriting();
    else if (view === 'import') renderImport();
    else if (view === 'notes') renderNotes();
    else if (view === 'mistakes') renderMistakes();
    renderCounts();
  }
  function boot() { renderCounts(); }
  return { bind, boot, render, renderCounts, startNote, renderPractice, renderWriting, renderImport, renderNotes, renderMistakes, tick, UI, answerKey };
})();
window.EXAMUI = EXAMUI;