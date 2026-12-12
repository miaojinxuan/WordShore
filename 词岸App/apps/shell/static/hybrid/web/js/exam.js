/* ============================================================
 * js/exam.js · 阅读 / 听力 / 写作 / 套卷 / 导入 / 笔记 / 错题本数据层
 * 题库契约移植自 cypher-yht/dsh-plugins-exam-practice（MIT，f490490）。
 * 单词文本导入规则参考 Anki《Importing Text Files》；JSON 兼容 qwerty-learner。
 * 所有数据保存在本机 S.exam；不联网，不进入云故障核心路径。
 * ============================================================ */
'use strict';
var EXAM = (function () {
  const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
  const LEVEL_WEIGHT = { CET4: 4, CET6: 6 };
  const SECTION_TYPES = { writing: 1, listening: 1, reading: 1, translation: 1 };
  const stringOr = (v, f) => typeof v === 'string' ? v : (f === undefined ? '' : f);
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const lower = v => String(v == null ? '' : v).trim().toLowerCase();
  const clampInt = (v, f, lo, hi) => {
    const n = Math.round(Number(v));
    return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : f;
  };
  function byteLength(text) {
    try { return new Blob([String(text)]).size; }
    catch (e) { return unescape(encodeURIComponent(String(text))).length; }
  }

  /* ---------- 题库契约：与上游 Host normalize* 对齐 ---------- */
  function toPaperList(parsed) {
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.papers)) return parsed.papers;
    if (parsed && typeof parsed === 'object' && parsed.id) return [parsed];
    return [];
  }
  function normalizeQuestion(raw, sectionId, index) {
    if (!raw || typeof raw !== 'object') return null;
    const options = Array.isArray(raw.options)
      ? raw.options.map(o => String(o)).filter(o => o.trim().length > 0) : [];
    const kind = stringOr(raw.kind, options.length ? 'choice' : 'blank') === 'blank' ? 'blank' : 'choice';
    const answer = stringOr(raw.answer, '');
    if (!answer) return null;
    return {
      id: stringOr(raw.id, sectionId + '-q' + (index + 1)),
      kind,
      stem: stringOr(raw.stem, ''),
      transcript: stringOr(raw.transcript, ''),
      options,
      answer,
      explanation: stringOr(raw.explanation, '')
    };
  }
  function normalizeSection(raw, index) {
    if (!raw || typeof raw !== 'object') return null;
    const id = stringOr(raw.id, 'section-' + (index + 1));
    const questions = [];
    (Array.isArray(raw.questions) ? raw.questions : []).forEach((q, i) => {
      const n = normalizeQuestion(q, id, i);
      if (n) questions.push(n);
    });
    const wordLimit = Number(raw.wordLimit);
    const type0 = stringOr(raw.type, 'reading');
    return {
      id,
      title: stringOr(raw.title, id),
      type: SECTION_TYPES[type0] ? type0 : 'reading',
      prompt: stringOr(raw.prompt, ''),
      promptZh: stringOr(raw.promptZh, ''),
      reference: stringOr(raw.reference, ''),
      wordLimit: isFinite(wordLimit) && wordLimit > 0 ? wordLimit : undefined,
      note: stringOr(raw.note, ''),
      passage: stringOr(raw.passage, ''),
      audio: stringOr(raw.audio, ''),
      questions
    };
  }
  function normalizePaper(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id = stringOr(raw.id, '').trim();
    const title = stringOr(raw.title, '').trim();
    if (!id || !title) return null;
    const duration = Number(raw.durationMinutes);
    return {
      id, title,
      level: String(stringOr(raw.level, 'CET4')).toUpperCase() === 'CET6' ? 'CET6' : 'CET4',
      year: stringOr(raw.year, ''),
      durationMinutes: isFinite(duration) && duration > 0 ? Math.round(duration) : 130,
      tags: Array.isArray(raw.tags) ? raw.tags.filter(t => typeof t === 'string') : [],
      sections: (Array.isArray(raw.sections) ? raw.sections : []).map(normalizeSection).filter(Boolean)
    };
  }
  function comparePapers(a, b) {
    const d = (LEVEL_WEIGHT[a.level] || 0) - (LEVEL_WEIGHT[b.level] || 0);
    if (d) return d;
    if (a.year !== b.year) return String(b.year).localeCompare(String(a.year));
    return String(a.title).localeCompare(String(b.title), 'zh-Hans-CN');
  }
  function normalizeBank(parsed) {
    const warnings = [], papers = [], seen = new Set();
    const list = toPaperList(parsed);
    if (!list.length) warnings.push('没有发现 papers 数组或单套试卷');
    list.forEach((raw, i) => {
      const p = normalizePaper(raw);
      if (!p) { warnings.push('第 ' + (i + 1) + ' 套缺少 id/title，已跳过'); return; }
      if (seen.has(p.id)) { warnings.push('paper id 重复，已跳过 ' + p.id); return; }
      seen.add(p.id); papers.push(p);
    });
    papers.sort(comparePapers);
    return { papers, warnings };
  }

  /* ---------- 本机状态 ---------- */
  function blank() { return { imported: [], progress: {}, mistakes: {}, notes: {}, drafts: {}, words: [] }; }
  function normalizeExam(v) {
    const e = Object.assign(blank(), isObj(v) ? v : {});
    e.imported = Array.isArray(e.imported) ? e.imported.map(normalizePaper).filter(Boolean) : [];
    e.progress = isObj(e.progress) ? e.progress : {};
    Object.keys(e.progress).forEach(k => {
      const p = e.progress[k];
      if (!isObj(p)) { delete e.progress[k]; return; }
      p.answers = isObj(p.answers) ? p.answers : {};
      p.essays = isObj(p.essays) ? p.essays : {};
      p.self = isObj(p.self) ? p.self : {};
      p.submitted = !!p.submitted;
      p.startedAt = Number(p.startedAt) || 0;
      p.elapsedSec = Math.max(0, Number(p.elapsedSec) || 0);
      p.updatedAt = Number(p.updatedAt) || 0;
      p.score = isObj(p.score) ? p.score : null;
    });
    e.mistakes = isObj(e.mistakes) ? e.mistakes : {};
    e.notes = isObj(e.notes) ? e.notes : {};
    e.drafts = isObj(e.drafts) ? e.drafts : {};
    e.words = Array.isArray(e.words) ? e.words.map(normalizeWord).filter(Boolean) : [];
    return e;
  }
  function allPapers(state) {
    const map = new Map();
    ((window.EXAM_BANK && window.EXAM_BANK.papers) || []).forEach(p => map.set(p.id, p));
    (((state && state.exam) || {}).imported || []).forEach(p => map.set(p.id, p)); // 用户导入是同 id 的可移除覆盖层
    return Array.from(map.values()).sort(comparePapers);
  }
  function getPaper(state, id) { return allPapers(state).find(p => p.id === id) || null; }
  function sessionKey(paperId, mode) { return paperId + '@' + mode; }
  function ensureSession(state, paper, mode) {
    const key = sessionKey(paper.id, mode);
    let p = state.exam.progress[key];
    if (!p) {
      p = state.exam.progress[key] = {
        answers: {}, essays: {}, self: {}, submitted: false, score: null,
        startedAt: Date.now(), elapsedSec: 0, updatedAt: Date.now()
      };
    }
    if (!p.startedAt) p.startedAt = Date.now();
    p.updatedAt = Date.now();
    return p;
  }
  function sectionsFor(paper, mode) {
    const all = paper.sections || [];
    if (mode === 'reading') return all.filter(s => s.type === 'reading');
    if (mode === 'listening') return all.filter(s => s.type === 'listening');
    if (mode === 'writing') return all.filter(s => s.type === 'writing' || s.type === 'translation');
    return all.slice();
  }
  function itemsFor(paper, mode) {
    const out = [];
    sectionsFor(paper, mode).forEach(s => (s.questions || []).forEach(q => out.push({
      key: paper.id + '/' + s.id + '/' + q.id,
      paperId: paper.id, sectionId: s.id, questionId: q.id,
      sectionType: s.type, sectionTitle: s.title, note: s.note || s.passage || '',
      question: q
    })));
    return out;
  }
  function itemByKey(state, key) {
    const parts = String(key).split('/');
    const paper = getPaper(state, parts[0]);
    if (!paper) return null;
    const section = paper.sections.find(s => s.id === parts[1]);
    const q = section && section.questions.find(x => x.id === parts[2]);
    if (!q) return null;
    return { key, paperId: paper.id, sectionId: section.id, questionId: q.id,
      sectionType: section.type, sectionTitle: section.title, note: section.note || section.passage || '', question: q };
  }
  const normAnswer = v => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').toLowerCase();
  function isCorrect(q, answer) {
    if (q.kind === 'choice') return String(answer == null ? '' : answer).trim().toUpperCase() === String(q.answer).trim().toUpperCase();
    const given = normAnswer(answer);
    return !!given && String(q.answer).split('|').some(a => normAnswer(a) === given);
  }
  function answerKey(it) { return it.sectionId + '::' + it.questionId; }
  function grade(paper, session, mode) {
    const results = itemsFor(paper, mode).map(it => {
      const answer = session.answers[answerKey(it)] == null ? '' : String(session.answers[answerKey(it)]);
      return Object.assign({}, it, { answer, correct: isCorrect(it.question, answer) });
    });
    const correct = results.filter(r => r.correct).length;
    const total = results.length;
    return { correct, total, percent: total ? Math.round(correct * 100 / total) : 0, results };
  }
  function elapsedSec(session) {
    if (!session) return 0;
    if (session.submitted || !session.startedAt) return Math.max(0, Number(session.elapsedSec) || 0);
    return Math.max(0, (Number(session.elapsedSec) || 0) + (Date.now() - session.startedAt) / 1000);
  }
  function timeLeft(paper, session) {
    return Math.max(0, Math.round((paper.durationMinutes || 130) * 60 - elapsedSec(session)));
  }
  function recordMistakes(state, score) {
    score.results.forEach(r => {
      const key = r.key;
      const old = state.exam.mistakes[key];
      if (!r.correct) {
        state.exam.mistakes[key] = {
          paperId: r.paperId, sectionId: r.sectionId, questionId: r.questionId,
          miss: (old ? old.miss || 0 : 0) + 1, ok: 0, ts: Date.now(), lastAnswer: r.answer,
          stem: r.question.stem, options: r.question.options, answer: r.question.answer,
          explanation: r.question.explanation, kind: r.question.kind, sectionType: r.sectionType
        };
      } else if (old) {
        old.ok = (old.ok || 0) + 1; old.ts = Date.now(); old.lastAnswer = r.answer;
        if (old.ok >= 2) delete state.exam.mistakes[key]; // 连续答对两次毕业
      }
    });
  }
  function submit(state, paper, mode) {
    const session = ensureSession(state, paper, mode);
    session.elapsedSec = elapsedSec(session);
    session.startedAt = 0;
    const score = grade(paper, session, mode);
    session.score = { correct: score.correct, total: score.total, percent: score.percent };
    session.submitted = true; session.updatedAt = Date.now();
    recordMistakes(state, score);
    return score;
  }
  function restart(state, paper, mode) {
    delete state.exam.progress[sessionKey(paper.id, mode)];
    return ensureSession(state, paper, mode);
  }

  /* ---------- 听力材料：audio 优先，否则文字稿分段 ---------- */
  function listeningChunks(section, question) {
    if (question && question.transcript) return [question.transcript];
    const text = section.note || '';
    if (!text) return [];
    const chunks = text.split(/\n\s*\n+/).map(s => s.trim()).filter(Boolean);
    return chunks.length ? chunks : [text];
  }
  function wordCount(text) {
    const m = String(text || '').trim().match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g);
    return m ? m.length : 0;
  }
  function writingStats(text) {
    const t = String(text || '').trim();
    const sentences = t ? t.split(/[.!?]+/).filter(s => s.trim()).length : 0;
    const words = wordCount(t);
    const connectors = ['however', 'therefore', 'moreover', 'furthermore', 'in addition', 'for example', 'in conclusion', 'firstly', 'secondly', 'finally'];
    const used = connectors.filter(c => lower(t).includes(c));
    return { words, sentences, avg: sentences ? Math.round(words * 10 / sentences) / 10 : 0, connectors: used };
  }

  /* ---------- 笔记 ---------- */
  function saveNote(state, note) {
    const now = Date.now();
    const id = stringOr(note.id, '') || ('n' + now.toString(36) + Math.random().toString(36).slice(2, 6));
    state.exam.notes[id] = {
      id, kind: ['free', 'question', 'word'].includes(note.kind) ? note.kind : 'free',
      ref: stringOr(note.ref, ''), title: stringOr(note.title, '').trim() || '未命名笔记',
      text: stringOr(note.text, ''), ts: Number(note.ts) || now, updatedAt: now
    };
    return state.exam.notes[id];
  }
  function noteList(state) {
    return Object.values(state.exam.notes).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  /* ---------- 文本解析：Anki 文件头、引号、CSV/TSV/Quizlet/每行一词 ---------- */
  function detectSeparator(line) {
    const candidates = ['\t', ';', ','];
    let best = '', n = 0;
    candidates.forEach(s => { const c = line.split(s).length - 1; if (c > n) { n = c; best = s; } });
    return best;
  }
  function headerValue(value) {
    const v = String(value || '').trim().toLowerCase();
    return ({ tab: '\t', comma: ',', semicolon: ';', pipe: '|', space: ' ' })[v] || value;
  }
  function parseDelimited(text, forced) {
    const rows = []; let row = [], field = '', quoted = false;
    const sep = forced || ',';
    const s = String(text || '').replace(/^\uFEFF/, '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quoted) {
        if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
        else field += c;
      } else if (c === '"' && !field) quoted = true;
      else if (c === sep) { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && s[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += c;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    return rows.filter(r => r.some(x => String(x).trim() !== ''));
  }
  function parseWordText(text, options) {
    const opts = options || {}, warnings = [];
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    const headers = {}, body = [];
    lines.forEach(line => {
      const m = line.match(/^#([A-Za-z ]+):(.*)$/);
      if (m) headers[m[1].trim().toLowerCase()] = m[2].trim();
      else if (!/^\s*#/.test(line) && line.trim()) body.push(line);
    });
    if (!body.length) return { entries: [], warnings: ['没有可导入的词条'], headers };
    const sep = opts.separator || headerValue(headers.separator) || detectSeparator(body[0]);
    const rows = sep ? parseDelimited(body.join('\n'), sep) : body.map(l => [l.trim()]);
    const aliases = {
      word: 'w', w: 'w', name: 'w', term: 'w', '单词': 'w',
      zh: 'zh', trans: 'zh', translation: 'zh', definition: 'zh', '释义': 'zh',
      pos: 'pos', '词性': 'pos', ipa: 'ipa', phonetic: 'ipa', '音标': 'ipa',
      en: 'en', ex: 'ex', example: 'ex', exzh: 'exZh', tag: 'tag'
    };
    let columns = headers.columns ? headers.columns.split(sep || ',').map(x => aliases[lower(x)] || '') : null;
    if (!columns) {
      const n = Math.max(...rows.map(r => r.length));
      if (n <= 1) columns = ['w'];
      else if (n === 2) columns = ['w', 'zh'];
      else if (n === 3) {
        const second = String(rows[0][1] || '');
        columns = /^\/.*\/$|^[əæɒɔɛɜθðŋʃʒˈˌ]/.test(second) ? ['w', 'ipa', 'zh'] : ['w', 'pos', 'zh'];
      } else columns = ['w', 'ipa', 'pos', 'zh', 'ex', 'exZh'];
    }
    const entries = [];
    rows.forEach((r, i) => {
      const raw = {};
      columns.forEach((name, j) => { if (name && r[j] != null) raw[name] = String(r[j]).trim(); });
      if (!raw.w) { warnings.push('第 ' + (i + 1) + ' 行缺少单词，已跳过'); return; }
      if (!raw.zh) {
        // 单列「每行一词」允许先收集词形；释义可稍后用 CSV / JSON 更新，调度仍保留。
        if (columns.length === 1 && columns[0] === 'w') {
          raw.zh = '待补充释义';
          warnings.push('第 ' + (i + 1) + ' 行未提供释义，已用「待补充释义」占位');
        } else { warnings.push('第 ' + (i + 1) + ' 行缺少释义，已跳过'); return; }
      }
      entries.push(normalizeWord(raw));
    });
    return { entries, warnings, headers, separator: sep || 'line' };
  }
  function normalizeWord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const w = stringOr(raw.w || raw.word || raw.name || raw.term, '').trim();
    if (!w) return null;
    let zh = stringOr(raw.zh || raw.definition || raw.translation, '').trim();
    if (Array.isArray(raw.trans)) zh = raw.trans.map(String).join('；').trim();
    if (!zh) return null;
    const pos = stringOr(raw.pos, '').trim() || ((zh.match(/^(?:[a-z]+\.)/) || [])[0] || '');
    return {
      w, ipa: stringOr(raw.ipa || raw.phonetic, ''), pos,
      zh, en: stringOr(raw.en, ''), ex: stringOr(raw.ex || raw.example, ''),
      exZh: stringOr(raw.exZh, ''), tag: ['read'], src: '用户导入',
      syn: '', root: '', coll: '', rel: '', custom: true
    };
  }
  function parseWords(text) {
    const s = String(text || '').replace(/^\uFEFF/, '');
    if (/^\s*[\[{]/.test(s)) {
      try {
        const obj = JSON.parse(s);
        const list = Array.isArray(obj) ? obj : (Array.isArray(obj.words) ? obj.words : []);
        const warnings = [], entries = [];
        list.forEach((raw, i) => {
          const e = normalizeWord(raw);
          if (e) entries.push(e); else warnings.push('第 ' + (i + 1) + ' 条缺少单词或释义，已跳过');
        });
        if (!list.length) warnings.push('JSON 中没有词条数组');
        return { entries, warnings, format: 'json' };
      } catch (e) { return { entries: [], warnings: ['JSON 解析失败：' + e.message], format: 'json' }; }
    }
    return Object.assign(parseWordText(s), { format: 'text' });
  }
  function applyWords(state, entries, policy) {
    const result = { added: 0, updated: 0, skipped: 0 };
    entries.forEach(e => {
      const existing = WORDS.find(x => lower(x.w) === lower(e.w));
      if (existing) {
        if (policy !== 'update') { result.skipped++; return; }
        Object.assign(existing, e, { w: existing.w }); // 只更新内容，S.words 调度保持不变
        state.exam.words = state.exam.words.filter(x => lower(x.w) !== lower(e.w));
        state.exam.words.push(Object.assign({}, e, { w: existing.w }));
        result.updated++;
      } else {
        WORDS.push(Object.assign({}, e)); state.exam.words.push(Object.assign({}, e)); result.added++;
      }
    });
    return result;
  }
  function hydrateWords(state) {
    // 先恢复内置词库基线，再叠加本机保存的用户词条；重置/导入备份后不会残留上一次会话的导入词。
    if (BASE_WORDS.length) {
      WORDS.splice(0, WORDS.length);
      BASE_WORDS.forEach(e => WORDS.push(JSON.parse(JSON.stringify(e))));
    }
    (((state && state.exam) || {}).words || []).forEach(e => {
      const existing = WORDS.find(x => lower(x.w) === lower(e.w));
      if (existing) Object.assign(existing, e, { w: existing.w });
      else WORDS.push(Object.assign({}, e));
    });
  }
  function importBank(state, text, policy) {
    if (byteLength(text) > MAX_IMPORT_BYTES) return { papers: [], warnings: ['题库文件过大（上限 2MB）'], added: 0, updated: 0, skipped: 0 };
    let parsed;
    try { parsed = JSON.parse(text); }
    catch (e) { return { papers: [], warnings: ['JSON 解析失败：' + e.message], added: 0, updated: 0, skipped: 0 }; }
    const n = normalizeBank(parsed), result = Object.assign(n, { added: 0, updated: 0, skipped: 0 });
    n.papers.forEach(p => {
      const builtIn = ((window.EXAM_BANK && window.EXAM_BANK.papers) || []).some(x => x.id === p.id);
      const idx = state.exam.imported.findIndex(x => x.id === p.id);
      if ((builtIn || idx >= 0) && policy !== 'update') { result.skipped++; return; }
      if (idx >= 0) { state.exam.imported[idx] = p; result.updated++; }
      else { state.exam.imported.push(p); result.added++; }
    });
    state.exam.imported.sort(comparePapers);
    return result;
  }

  const BASE_WORDS = (typeof WORDS !== 'undefined' && Array.isArray(WORDS)) ? JSON.parse(JSON.stringify(WORDS)) : [];

  return {
    MAX_IMPORT_BYTES, blank, normalizeExam, normalizePaper, normalizeBank, toPaperList,
    allPapers, getPaper, sectionsFor, itemsFor, itemByKey, sessionKey, ensureSession, answerKey,
    grade, submit, restart, isCorrect, normAnswer, elapsedSec, timeLeft,
    listeningChunks, writingStats, wordCount, saveNote, noteList,
    parseDelimited, parseWordText, parseWords, normalizeWord, applyWords, hydrateWords,
    importBank, byteLength
  };
})();
window.EXAM = EXAM;