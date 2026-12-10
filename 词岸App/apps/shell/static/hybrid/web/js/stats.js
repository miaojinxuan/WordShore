/* ============================================================
 * js/stats.js · 学习统计聚合（数据看板模块引擎）
 * 全部指标由本机复习日志（S.log / S.marks / S.words）实时计算
 * ============================================================ */
function computeStats(WORDS, S) {
  const now = Date.now();
  const dayMs = 864e5;

  // —— 基础量 ——
  const total = (S.log || []).length;                        // 累计复习次数
  const week = (S.log || []).filter(l => now - l.ts < 7 * dayMs);
  const weekOk = week.filter(l => l.q >= 3).length;
  const correctRate = week.length ? Math.round(weekOk / week.length * 100) : 0;
  const mastered = Object.values(S.words || {}).filter(st => SM2.mastered(st)).length;
  const learned = Object.keys(S.words || {}).length;

  // —— 连续打卡：从今天（或昨天）往回数有记录的日期 ——
  let streak = 0;
  const d = new Date();
  const key = dd => dd.getFullYear() + '-' + String(dd.getMonth() + 1).padStart(2, '0') + '-' + String(dd.getDate()).padStart(2, '0');
  if (!(S.marks || {})[key(d)]) d.setDate(d.getDate() - 1);  // 今天尚未打卡则从昨天起算
  while ((S.marks || {})[key(d)] > 0) { streak++; d.setDate(d.getDate() - 1); }

  // —— 12 周热力格（84 天，旧→新） ——
  const cells = [];
  for (let i = 83; i >= 0; i--) {
    const dd = new Date(); dd.setDate(dd.getDate() - i);
    cells.push((S.marks || {})[key(dd)] || 0);
  }

  // —— 分项掌握度：按题型标签聚合（对齐分值权重：听读 35% / 写译 15%） ——
  const tags = ['listen', 'read', 'write', 'trans'];
  const tm = {};
  tags.forEach(t => {
    const ws = WORDS.filter(e => e.tag.includes(t));
    const seen = ws.filter(e => S.words[e.w]);
    tm[t] = seen.length ? Math.round(seen.reduce((a, e) => a + SM2.mastery(S.words[e.w]), 0) / seen.length * 100) : 0;
  });

  return { total, week: week.length, correctRate, mastered, learned, streak, cells, tm };
}
