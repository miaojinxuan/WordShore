/* ============================================================
 * js/dictation.js · 听写判分器
 * 大小写 / 首尾空白 / 多空格归一化；
 * 常见英美拼写变体归一（colour↔color 等 10 组）；
 * 返回 {ok, variant, expected}
 * ============================================================ */
const DICTATION = (() => {

  const VARIANTS = {
    'colour': 'color', 'behaviour': 'behavior', 'realise': 'realize',
    'organise': 'organize', 'apologise': 'apologize', 'centre': 'center',
    'metre': 'meter', 'travelled': 'traveled', 'favourite': 'favorite',
    'programme': 'program', 'grey': 'gray'
  };

  const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const canon = s => VARIANTS[norm(s)] || norm(s);

  function judge(input, word) {
    const a = norm(input), b = norm(word);
    if (a === b) return { ok: true, variant: false, expected: word };
    if (canon(a) === canon(b)) return { ok: true, variant: true, expected: word };
    return { ok: false, variant: false, expected: word };
  }

  /** 渐进提示：按已拼对的前缀长度返回下一格提示字符（首字母兜底） */
  function hint(typed, word) {
    const t = norm(typed), w = norm(word);
    let i = 0;
    while (i < t.length && i < w.length && t[i] === w[i]) i++;
    return w[i] || w[0];
  }

  return { judge, hint };
})();
