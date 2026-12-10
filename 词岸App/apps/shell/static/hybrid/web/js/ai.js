/* ============================================================
 * js/ai.js · 本地 AI 讲解引擎（离线规则版）
 * 基于词库结构化字段（词根/近义/搭配/例句）规则化生成讲解，
 * 不联网、数据不出本机；决赛环境可无缝切换 Ollama 本地模型。
 * ============================================================ */
const AI = (() => {

  const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /** 生成一个词条的完整讲解（用于「AI 讲解」抽屉首条消息） */
  function explain(e) {
    const L = [];
    if (e.root) L.push('<b>词根拆解</b>：' + esc(e.root) + '。先拆词根再记整词，遗忘率显著低于机械背诵。');
    if (e.syn) L.push('<b>近义辨析</b>：' + esc(e.syn) + '。写作中互换前先核对搭配，避免语义偏移。');
    if (e.coll) L.push('<b>高频搭配</b>：' + esc(e.coll) + '。这是考试出现率最高的组合，建议连同例句一起记。');
    if (e.ex) L.push('<b>例句精读</b>：' + esc(e.ex) + '<br>翻译：' + esc(e.exZh));
    L.push('<b>记忆建议</b>：' + esc(e.w) + '（' + esc(e.pos) + ' ' + esc(e.zh) + '）——今天再看一眼，明天再来一遍，间隔重复比时长更重要。');
    return L.join('<br><br>');
  }

  /** 规则问答：关键词路由到对应讲解段落 */
  function answer(q, e) {
    if (!e) return '先在速查里选中一个词，再来问我吧。';
    const s = String(q || '');
    if (/近义|辨析|区别|synon/.test(s)) return e.syn
      ? '「' + esc(e.w) + '」与 ' + esc(e.syn) + ' 的核心差异：前者更常出现在' + tagCN(e.tag[0]) + '语境。互换前先核对各自搭配' + (e.coll ? '（如 ' + esc(e.coll) + '）' : '') + '。'
      : '「' + esc(e.w) + '」词条暂未收录近义辨析，可先记搭配与例句。';
    if (/搭配|用法|coll/.test(s)) return e.coll
      ? '「' + esc(e.w) + '」高频搭配：<b>' + esc(e.coll) + '</b>——把它当作一个整体语块记忆，听力和写作反应会快很多。'
      : '本词条暂未收录搭配，试试问我「记忆法」或「例句」。';
    if (/记忆|词根|拆|怎么记|memo/.test(s)) return e.root
      ? '<b>' + esc(e.w) + '</b> = ' + esc(e.root) + '。按这个拆法再读一遍例句：' + esc(e.ex)
      : '「' + esc(e.w) + '」没有现成词根拆解，建议绑定例句记忆：' + esc(e.ex);
    if (/例句|句子|翻译|ex/.test(s)) return '例句：<b>' + esc(e.ex) + '</b><br>译文：' + esc(e.exZh) + '<br>出处标注：' + esc(e.src);
    // 兜底：完整讲解
    return explain(e);
  }

  function tagCN(t) {
    return { high: '高频', read: '阅读', listen: '听力', write: '写作', trans: '翻译' }[t] || '考试';
  }

  return { explain, answer };
})();
