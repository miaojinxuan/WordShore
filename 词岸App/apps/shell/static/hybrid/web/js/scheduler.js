/* ============================================================
 * js/scheduler.js · SM-2 间隔重复调度器（核心模块引擎）
 * 参考 SuperMemo-2 算法（P. Wozniak, 1990）：
 *   质量分 q ∈ {2 再学, 3 困难, 4 良好, 5 简单}
 *   EF' = EF + (0.1 - (5-q)*(0.08 + (5-q)*0.02))，下限 1.3
 *   通过后先更新 EF，再计算间隔：第1次 1 天，第2次 6 天，此后 × EF
 *   困难（q=3）使用更保守的第2次 3 天、此后 ×1.2，避免间隔虚高
 *   未通过（再学）：reps 归零、标记 learning、10 分钟后可重新入队
 * ============================================================ */

/** 公共日期键：YYYY-MM-DD。app.js / stats.js 复用这一份实现，避免多份不一致。 */
function fmtDayKey(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

const SM2 = (() => {

  /** 对单词状态施加一次评分；now 可注入，保证日志、打卡、调度使用同一时刻 */
  function schedule(st, q, now) {
    now = typeof now === 'number' ? now : Date.now();
    st = Object.assign({}, st);
    const oldEf = st.ef || 2.5;
    st.ef = Math.max(1.3, oldEf + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
    if (q < 3) {                       // 再学：本环节内重学
      st.reps = 0;
      st.interval = 0;
      st.learning = true;
      st.due = now + 10 * 60 * 1000;
      st.lapses = (st.lapses || 0) + 1;
    } else {
      const previousInterval = Math.max(1, st.interval || 0);   // 防御异常导入值；正常路径此处 ≥ 3
      st.reps = (st.reps || 0) + 1;
      st.learning = false;
      if (st.reps === 1) st.interval = 1;
      else if (st.reps === 2) st.interval = q === 3 ? 3 : 6;
      else if (q === 3) st.interval = Math.round(previousInterval * 1.2 * 10) / 10;
      else st.interval = Math.round(previousInterval * st.ef * 10) / 10;
      st.due = now + st.interval * 864e5;
    }
    st.last = now;
    return st;
  }

  /** 新词初始状态 */
  function fresh(now) {
    now = typeof now === 'number' ? now : Date.now();
    return { ef: 2.5, interval: 0, reps: 0, due: now, last: 0, lapses: 0, learning: false };
  }

  /** 掌握判定：间隔 ≥ 21 天视为已掌握 */
  function mastered(st) { return !!st && st.interval >= 21; }

  /** 单词掌握度 0~1（用于看板分项聚合） */
  function mastery(st) { return st ? Math.min(1, st.interval / 21) : 0; }

  /** 到期判断：due ≤ now 即到期（learning 等待期内 due 在未来，天然不满足） */
  function due(st, now) {
    now = typeof now === 'number' ? now : Date.now();
    return !!st && st.due <= now;
  }

  return { schedule, fresh, mastered, mastery, due };
})();

/** FSRS 可选档位（功能优化方案 P1）：FSRS-5 默认参数的简化实现。
 *  与 SM-2 共用状态外形（interval/due/reps/learning/lapses），另存 st.fsrs={s,d}；
 *  SM-2 的 ef 字段不被 FSRS 触碰，切回 SM-2 时从当前间隔继续，两套互不污染。
 *  简化边界：仅长期记忆分支 + 同日短期分支，不含 FSRS 优化器训练；再学沿用 10 分钟等待不变量。 */
const FSRS = (() => {
  const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575,
    0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
  const FACTOR = 19 / 81, DECAY = -0.5;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const initD = g => clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10);
  /** 遗忘曲线：R = (1 + FACTOR * t/S)^DECAY */
  function retrievability(elapsedDays, s) { return Math.pow(1 + FACTOR * Math.max(0, elapsedDays) / Math.max(0.1, s), DECAY); }
  /** 目标记忆率反解间隔：t = S * (target^(1/DECAY) - 1) / FACTOR；target=0.9 时间隔≈S */
  function nextInterval(s, target) {
    const t = clamp(typeof target === 'number' ? target : 0.9, 0.7, 0.99);
    return Math.max(1, Math.round(s * (Math.pow(t, 1 / DECAY) - 1) / FACTOR));
  }
  function fresh(now) {
    now = typeof now === 'number' ? now : Date.now();
    return { ef: 2.5, interval: 0, reps: 0, due: now, last: 0, lapses: 0, learning: false, fsrs: null };
  }
  /** q 沿用全局口径 {2,3,4,5}，内部映射 FSRS 评级 g=q-1 ∈ {1,2,3,4} */
  function schedule(st, q, now, target) {
    now = typeof now === 'number' ? now : Date.now();
    st = Object.assign({}, st);
    const g = clamp(q - 1, 1, 4);
    const prev = st.fsrs;
    const elapsed = prev && st.last ? Math.max(0, (now - st.last) / 864e5) : 0;
    let s = prev ? prev.s : (st.interval > 0 ? Math.max(0.1, st.interval) : W[g - 1]);
    let d = prev ? prev.d : initD(g);
    const R = prev ? retrievability(elapsed, s) : 1;
    if (g === 1) {                                  // 再学：与 SM-2 同一等待不变量
      const sFail = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - R));
      s = clamp(sFail, 0.1, 36500);
      st.reps = 0; st.interval = 0; st.learning = true;
      st.due = now + 10 * 60 * 1000;
      st.lapses = (st.lapses || 0) + 1;
    } else {
      const sNew = (prev && elapsed < 1)
        ? s * Math.exp(W[17] * (g - 3 + W[18]))     // 同日短期稳定性
        : s * (Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - R)) - 1) * (g === 2 ? W[15] : g === 4 ? W[16] : 1) + 1);
      s = clamp(sNew, 0.1, 36500);
      st.reps = (st.reps || 0) + 1; st.learning = false;
      st.interval = nextInterval(s, target);
      st.due = now + st.interval * 864e5;
    }
    d = clamp(d - W[6] * (g - 3), 1, 10);
    d = clamp(W[7] * initD(4) + (1 - W[7]) * d, 1, 10);   // 难度均值回归
    st.fsrs = { s: Math.round(s * 1000) / 1000, d: Math.round(d * 1000) / 1000 };
    st.last = now;
    return st;
  }
  return { schedule, fresh, retrievability, nextInterval };
})();

/** 构建今日学习队列：到期复习优先，新词受每日上限约束
 *  @param words  WORDS 词库
 *  @param S      用户状态 {words:{词:状态}, dailyNew, newToday}
 *  @param deckFilter 词书过滤器 fn(entry)->bool
 *  @returns {{due:Array,new:Array,queue:Array}}
 */
function buildQueue(words, S, deckFilter, now) {
  now = typeof now === 'number' ? now : Date.now();
  // 熟词过滤（P1，默认关闭）：掌握度达阈值的词不进入当日队列，把额度留给薄弱词
  const filterOn = !!S.filterMastered;
  const th = typeof S.filterThreshold === 'number' ? S.filterThreshold : 1;
  const notKnown = e => {
    const st = S.words[e.w];
    return !(filterOn && st && SM2.mastery(st) >= th);
  };
  const pool = words.filter(deckFilter).filter(notKnown);
  const seen = new Set();
  const unique = list => list.filter(e => {
    if (seen.has(e.w)) return false;
    seen.add(e.w);
    return true;
  });
  const due = unique(pool.filter(e => {
    const st = S.words[e.w];
    return st && SM2.due(st, now);
  })).sort((a, b) => S.words[a.w].due - S.words[b.w].due);

  const configuredDailyNew = typeof S.dailyNew === 'number' ? S.dailyNew : 12;
  const dk = fmtDayKey(new Date(now));
  const usedToday = S.newToday && S.newToday.date === dk ? Math.max(0, Number(S.newToday.n) || 0) : 0;
  const newLeft = Math.max(0, configuredDailyNew - usedToday);
  const fresh = unique(pool.filter(e => !S.words[e.w])).slice(0, newLeft);

  return { due, fresh, queue: due.concat(fresh) };
}

/** 错词本队列（P1）：仍在错词本中的词，按失分次数降序、最近失分时间升序。
 *  不消耗每日新词额度；毕业（连续两次良好）后由 updateMistakes 移除。 */
function buildMistakeQueue(words, S) {
  const m = S && isPlainObjectSafe(S.mistakes) ? S.mistakes : {};
  return words.filter(e => m[e.w]).sort((a, b) => {
    const ma = m[a.w], mb = m[b.w];
    return ((mb.miss || 0) - (ma.miss || 0)) || ((ma.ts || 0) - (mb.ts || 0));
  });
}
function isPlainObjectSafe(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

/** 听写只抽已学过的词，不消耗每日新词额度；等待中的再学词不重复抽取。 */
function buildDictationQueue(words, S, deckFilter, now) {
  now = typeof now === 'number' ? now : Date.now();
  return words.filter(deckFilter).filter(e => {
    const st = S.words[e.w];
    return st && !(st.learning && st.due > now);
  }).sort((a, b) => {
    const ad = SM2.due(S.words[a.w], now) ? 0 : 1;
    const bd = SM2.due(S.words[b.w], now) ? 0 : 1;
    return ad - bd || (S.words[a.w].due || 0) - (S.words[b.w].due || 0);
  });
}
