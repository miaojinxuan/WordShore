/* ============================================================
 * js/scheduler.js · SM-2 间隔重复调度器（核心模块引擎）
 * 参考 SuperMemo-2 算法（P. Wozniak, 1990）：
 *   质量分 q ∈ {2 再学, 3 困难, 4 良好, 5 简单}
 *   EF' = EF + (0.1 - (5-q)*(0.08 + (5-q)*0.02))，下限 1.3
 *   通过后间隔：第1次 1 天，第2次 6 天，此后 × EF
 *   未通过（再学）：reps 归零、10 分钟后重新入队
 * ============================================================ */
const SM2 = (() => {

  /** 对单词状态施加一次评分，返回更新后的状态（纯函数） */
  function schedule(st, q) {
    st = Object.assign({}, st);
    if (q < 3) {                       // 再学：本环节内重学
      st.reps = 0;
      st.interval = 0;
      st.due = Date.now() + 10 * 60 * 1000;
      st.lapses = (st.lapses || 0) + 1;
    } else {
      st.reps = (st.reps || 0) + 1;
      if (st.reps === 1) st.interval = 1;
      else if (st.reps === 2) st.interval = 6;
      else st.interval = Math.max(1, Math.round(st.interval * st.ef * 10) / 10);
      st.due = Date.now() + st.interval * 864e5;
    }
    st.ef = Math.max(1.3, (st.ef || 2.5) + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
    st.last = Date.now();
    return st;
  }

  /** 新词初始状态 */
  function fresh() {
    return { ef: 2.5, interval: 0, reps: 0, due: Date.now(), last: 0, lapses: 0 };
  }

  /** 掌握判定：间隔 ≥ 21 天视为已掌握 */
  function mastered(st) { return !!st && st.interval >= 21; }

  /** 单词掌握度 0~1（用于看板分项聚合） */
  function mastery(st) { return st ? Math.min(1, st.interval / 21) : 0; }

  /** 到期判断 */
  function due(st, now) { return !!st && st.due <= (now || Date.now()); }

  return { schedule, fresh, mastered, mastery, due };
})();

/** 构建今日学习队列：到期复习优先，新词受每日上限约束
 *  @param words  WORDS 词库
 *  @param S      用户状态 {words:{词:状态}, dailyNew, newToday}
 *  @param deckFilter 词书过滤器 fn(entry)->bool
 *  @returns {{due:Array,new:Array,queue:Array}}
 */
function buildQueue(words, S, deckFilter) {
  const now = Date.now();
  const pool = words.filter(deckFilter);
  const due = pool.filter(e => {
    const st = S.words[e.w];
    return st && SM2.due(st, now);
  }).sort((a, b) => S.words[a.w].due - S.words[b.w].due);

  const newLeft = Math.max(0, (S.dailyNew || 12) - (S.newToday ? S.newToday.n : 0));
  const fresh = pool.filter(e => !S.words[e.w]).slice(0, newLeft);

  return { due, fresh, queue: due.concat(fresh) };
}
