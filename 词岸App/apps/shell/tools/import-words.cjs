/* eslint-disable no-console */
// 将 KyleBing/english-vocabulary 的四级 JSONL 转为词岸 WORDS。
// 仅使用 Node.js 内置模块；源文件不随作品分发，导入结果保留来源与许可信息。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const SOURCE_COMMIT = '731240a848dca14e2cf17510f384312b788863c1';
const SOURCE_BLOB = '029a4494ca12779bb762d9de2b34c67ebb43c9d8';
const SOURCE_URL = 'https://github.com/KyleBing/english-vocabulary/blob/' + SOURCE_COMMIT + '/full_line_jsonl/full/%E6%AD%A3%E5%BA%8F/%E5%9B%9B%E7%BA%A7.jsonl';
const TARGET_TOTAL = 1000;

const args = process.argv.slice(2);
if (args.length < 2) {
  console.error('用法: node import-words.cjs <四级.jsonl> <当前 words.js> [输出 words.js] [报告.json]');
  process.exit(2);
}
const sourcePath = path.resolve(args[0]);
const currentPath = path.resolve(args[1]);
const outputPath = path.resolve(args[2] || currentPath);
const reportPath = path.resolve(args[3] || path.join(path.dirname(outputPath), 'word-import-report.json'));

const sourceBytes = fs.readFileSync(sourcePath);
const actualBlob = crypto.createHash('sha1').update('blob ' + sourceBytes.length + '\0').update(sourceBytes).digest('hex');
if (actualBlob !== SOURCE_BLOB) throw new Error(`源文件 Git blob 校验失败：${actualBlob}`);
const sourceSha256 = crypto.createHash('sha256').update(sourceBytes).digest('hex');

function clean(value) {
  return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}
function unique(items) {
  const seen = new Set();
  return items.filter(item => {
    const key = item.toLowerCase();
    if (!item || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function list(value) { return Array.isArray(value) ? value : []; }
function validWord(value) {
  return /^[A-Za-z][A-Za-z'-]*(?: [A-Za-z][A-Za-z'-]*)*$/.test(value) && value.length <= 50;
}
function wordBoundaryMatch(sentence, word) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('\\b' + escaped + '\\b', 'i').test(sentence);
}

function transform(row, sourceIndex) {
  const wordData = row && row.content && row.content.word;
  const c = wordData && wordData.content;
  if (!c) return null;
  const word = clean(wordData.wordHead || row.headWord);
  if (!validWord(word)) return null;

  const translations = list(c.trans);
  const posParts = unique(translations.map(x => clean(x.pos)).filter(Boolean));
  const zhParts = unique(translations.map(x => clean(x.tranCn)).filter(Boolean));
  const zh = zhParts.slice(0, 2).join('；');
  const pos = posParts.length ? posParts.slice(0, 3).join('/') + '.' : '';
  const en = clean((translations.find(x => clean(x.tranOther)) || {}).tranOther);
  const ipaText = clean(c.ukphone || c.usphone);
  const ipa = ipaText ? '/' + ipaText.replace(/^\/+|\/+$/g, '') + '/' : '';

  const sentences = list(c.sentence && c.sentence.sentences).map(x => ({
    en: clean(x.sContent), zh: clean(x.sCn)
  })).filter(x => x.en && x.zh);
  const sentence = sentences.find(x => wordBoundaryMatch(x.en, word) && x.en.length <= 240)
    || sentences.find(x => x.en.length <= 240) || sentences[0] || { en: '', zh: '' };

  const syn = unique(list(c.syno && c.syno.synos).flatMap(group =>
    list(group.hwdws).map(x => clean(x.w))
  )).filter(x => validWord(x) && x.toLowerCase() !== word.toLowerCase()).slice(0, 4).join(', ');

  const coll = unique(list(c.phrase && c.phrase.phrases).map(x => clean(x.pContent)))
    .filter(x => x && x.length <= 70 && x.toLowerCase() !== word.toLowerCase()).slice(0, 3).join(' / ');

  // rel 是同根/派生词，不冒充语言学词根；root 仅保留可核验的词根资料。
  const rel = unique(list(c.relWord && c.relWord.rels).flatMap(group =>
    list(group.words).map(x => clean(x.hwd))
  )).filter(x => validWord(x) && x.toLowerCase() !== word.toLowerCase()).slice(0, 5).join(', ');

  const entry = {
    w: word, ipa, pos, zh, en, ex: sentence.en, exZh: sentence.zh,
    tag: ['read'], src: 'KyleBing 四级开放词库', syn, root: '', coll, rel
  };
  const quality = (syn ? 6 : 0) + (coll ? 5 : 0) + (rel ? 3 : 0)
    + (en ? 1 : 0) + (ipa ? 1 : 0) + (sentence.en ? 2 : 0);
  return { entry, quality, sourceIndex, wordRank: Number(row.wordRank) || sourceIndex + 1 };
}

const rows = fs.readFileSync(sourcePath, 'utf8').split(/\r?\n/).filter(Boolean);
const candidates = rows.map((line, index) => {
  try { return transform(JSON.parse(line), index); }
  catch (error) { throw new Error(`源文件第 ${index + 1} 行 JSON 解析失败：${error.message}`); }
}).filter(x => x && x.entry.ipa && x.entry.zh && x.entry.ex && x.entry.exZh);

const currentSource = fs.readFileSync(currentPath, 'utf8');
const sandbox = vm.createContext({ window: {} });
vm.runInContext(currentSource, sandbox, { filename: currentPath });
const existing = sandbox.window.WORDS;
if (!Array.isArray(existing)) throw new Error('当前 words.js 未导出 WORDS 数组');
const existingKeys = new Set(existing.map(x => x.w.toLowerCase()));
const seenCandidate = new Set();
const available = candidates.filter(x => {
  const k = x.entry.w.toLowerCase();
  if (existingKeys.has(k) || seenCandidate.has(k)) return false;
  seenCandidate.add(k);
  return true;
});
const needed = TARGET_TOTAL - existing.length;
if (needed < 0) throw new Error(`当前已有 ${existing.length} 词，超过目标 ${TARGET_TOTAL}`);
if (available.length < needed) throw new Error(`可用新增词条仅 ${available.length}，不足 ${needed}`);

// 保持原始词序并分成 needed 个连续区间，每区间选字段质量最高者。
// 这样覆盖整个字母表，同时优先保留近义、搭配、同根词和例句完整的数据。
const selected = [];
for (let i = 0; i < needed; i++) {
  const start = Math.floor(i * available.length / needed);
  const end = Math.max(start + 1, Math.floor((i + 1) * available.length / needed));
  const block = available.slice(start, end);
  block.sort((a, b) => b.quality - a.quality || a.wordRank - b.wordRank || a.entry.w.localeCompare(b.entry.w));
  selected.push(block[0]);
}
selected.sort((a, b) => a.wordRank - b.wordRank || a.sourceIndex - b.sourceIndex);

const existingCalls = currentSource.match(/^W\(.*\);$/gm) || [];
if (existingCalls.length !== existing.length) {
  throw new Error(`现有 W 调用 ${existingCalls.length} 条与词条 ${existing.length} 条不一致，停止写入`);
}
function call(entry) {
  return 'W(' + [entry.w, entry.ipa, entry.pos, entry.zh, entry.en, entry.ex, entry.exZh,
    entry.tag, entry.src, entry.syn, entry.root, entry.coll, entry.rel].map(x => JSON.stringify(x == null ? '' : x)).join(',') + ');';
}
const header = `/* ============================================================
 * 词岸 CET-4 参赛版 · 词库数据（${TARGET_TOTAL} 条）
 * 字段：w 单词 · ipa 音标 · pos 词性 · zh 中文释义 · en 英文释义
 *      ex 例句 · exZh 例句翻译 · tag 学习分组 · src 数据来源
 *      syn 近义词 · root 已核验词根 · coll 常见搭配 · rel 同根/派生词
 * 原有 ${existing.length} 条教学内容保留；新增 ${needed} 条取自：
 * KyleBing/english-vocabulary（BSD-3-Clause）
 * 固定提交：${SOURCE_COMMIT}
 * 源文件 Git blob：${SOURCE_BLOB}
 * 新增词条例句来自上述开放词库，不标注为历年真题原句。
 * 新增词条统一进入 read 学习分组；该分组不表示官方题型统计。
 * ============================================================ */
var WORDS = window.WORDS || [];
window.WORDS = WORDS;
function W(w, ipa, pos, zh, en, ex, exZh, tag, src, syn, root, coll, rel){
  if (WORDS.some(item => item.w.toLowerCase() === String(w).toLowerCase())) return false;
  WORDS.push({ w, ipa, pos, zh, en, ex, exZh, tag, src: src || '考纲核心词', syn: syn || '', root: root || '', coll: coll || '', rel: rel || '' });
  return true;
}
`;
const output = header
  + '/* ---------- 原有教学内容 ---------- */\n'
  + existingCalls.join('\n') + '\n'
  + '/* ---------- BSD-3-Clause 开放词库补充（按源词序分层选样） ---------- */\n'
  + selected.map(x => call(x.entry)).join('\n') + '\n';

const allEntries = existing.concat(selected.map(x => x.entry));
function coverage(field) {
  const count = allEntries.filter(x => clean(x[field])).length;
  return { count, total: allEntries.length, percent: Math.round(count / allEntries.length * 1000) / 10 };
}
const duplicates = allEntries.map(x => x.w.toLowerCase()).filter((w, i, a) => a.indexOf(w) !== i);
const missingRequired = allEntries.filter(x => !x.w || !x.ipa || !x.zh || !x.ex || !x.exZh);
if (allEntries.length !== TARGET_TOTAL || duplicates.length || missingRequired.length) {
  throw new Error(`导入结果校验失败：总数=${allEntries.length}，重复=${duplicates.length}，缺必填=${missingRequired.length}`);
}
const report = {
  generatedAt: new Date().toISOString(),
  targetTotal: TARGET_TOTAL,
  existingCount: existing.length,
  importedCount: selected.length,
  source: {
    repository: 'https://github.com/KyleBing/english-vocabulary',
    license: 'BSD-3-Clause', commit: SOURCE_COMMIT, blob: SOURCE_BLOB,
    sha256: sourceSha256, url: SOURCE_URL, sourceRows: rows.length,
    eligibleAfterFiltering: available.length
  },
  validation: { duplicateCount: 0, missingRequiredCount: 0 },
  coverage: {
    ipa: coverage('ipa'), zh: coverage('zh'), en: coverage('en'), example: coverage('ex'),
    syn: coverage('syn'), root: coverage('root'), coll: coverage('coll'), rel: coverage('rel')
  },
  selection: '保留现有词条；其余按源词序分层，在每段优先选择近义、搭配、同根词、例句等字段完整者'
};
fs.writeFileSync(outputPath, output, 'utf8');
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
console.log(JSON.stringify(report, null, 2));
