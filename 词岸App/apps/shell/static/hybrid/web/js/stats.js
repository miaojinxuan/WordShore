/* ============================================================
 * js/stats.js · 学习统计聚合（数据看板模块引擎）
 * 全部指标由本机复习日志（S.log / S.marks / S.words）实时计算
 * ============================================================ */
const CET4_WEIGHTS = Object.freeze({ listen: 0.35, read: 0.35, write: 0.15, trans: 0.15 });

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
  if (!(S.marks || {})[fmtDayKey(d)]) d.setDate(d.getDate() - 1);  // 今天尚未打卡则从昨天起算
  while ((S.marks || {})[fmtDayKey(d)] > 0) { streak++; d.setDate(d.getDate() - 1); }

  // —— 12 周热力格（84 天，旧→新） ——
  const cells = [];
  for (let i = 83; i >= 0; i--) {
    const dd = new Date(); dd.setDate(dd.getDate() - i);
    cells.push((S.marks || {})[fmtDayKey(dd)] || 0);
  }

  // —— 分项掌握度：按题型标签聚合（对齐分值权重：听读 35% / 写译 15%） ——
  // 权重只在「已有学习记录的题型」上归一：某题型一个词都没学时不再把它当 0 分拖低总分；
  // 完全没有带题型标签的已学词时，退化为全部已学词的整体掌握度，避免“已掌握 N 词、总掌握度 0%”。
  const tags = ['listen', 'read', 'write', 'trans'];
  const tm = {};
  const tmSeen = {};
  tags.forEach(t => {
    const ws = WORDS.filter(e => e.tag.includes(t));
    const seen = ws.filter(e => S.words[e.w]);
    tmSeen[t] = seen.length;
    tm[t] = seen.length ? Math.round(seen.reduce((a, e) => a + SM2.mastery(S.words[e.w]), 0) / seen.length * 100) : 0;
  });
  const activeTags = tags.filter(t => tmSeen[t] > 0);
  let weightedMastery;
  if (activeTags.length) {
    const weightSum = activeTags.reduce((a, t) => a + CET4_WEIGHTS[t], 0);
    weightedMastery = Math.round(activeTags.reduce((a, t) => a + tm[t] * CET4_WEIGHTS[t], 0) / weightSum);
  } else {
    const allSeen = WORDS.filter(e => S.words[e.w]);
    weightedMastery = allSeen.length ? Math.round(allSeen.reduce((a, e) => a + SM2.mastery(S.words[e.w]), 0) / allSeen.length * 100) : 0;
  }

  return { total, week: week.length, correctRate, mastered, learned, streak, cells, tm, weights: CET4_WEIGHTS, weightedMastery };
}
