/**
 * cloud.js · H5 内核云同步适配层（增量接入，不动核心逻辑）
 *
 * 设计原则：
 *  1) 纯增量：cloudBridge 不存在 / 未启用时，页面功能与纯 H5 版完全一致；
 *  2) 单向数据流：上传 = 读 localStorage → 桥；恢复 = 桥 → 校验 → 写 localStorage；
 *  3) 超时 8 秒必降级，绝不阻塞 UI。
 */
(function () {
  'use strict';
  var TIMEOUT = 8000;

  function detectBridge() {
    // uni-app x web-view 环境会注入 uni.webView；纯浏览器无此对象 → 云功能静默关闭
    return typeof window.uni !== 'undefined' && window.uni.webView;
  }

  var bridge = {
    available: detectBridge(),
    nativeReady: false,

    send: function (type, payload) {
      if (!this.available) return false;
      try {
        window.uni.webView.postMessage(JSON.stringify({ type: type, payload: payload }));
        return true;
      } catch (e) { return false; }
    },

    _handlers: {},
    on: function (type, fn) { (this._handlers[type] = this._handlers[type] || []).push(fn); },
    dispatch: function (msg) {
      var hs = this._handlers[msg.type] || [];
      for (var i = 0; i < hs.length; i++) { try { hs[i](msg.payload); } catch (e) { } }
    },

    once: function (type, fn) {
      (this._handlers[type] = this._handlers[type] || []).push(function (p) {
        var hs = bridge._handlers[type];
        // 触发后自移除（简易 once）
        for (var j = hs.length - 1; j >= 0; j--) {
          if (hs[j] === this) { hs.splice(j, 1); break; }
        }
        fn(p);
      });
    },

    /** 上传备份：读取 localStorage 全量状态经桥上传 */
    uploadBackup: function (cb) {
      if (!this.available) { cb(false, '当前环境为纯浏览器，请使用数据管理页的 JSON 导出'); return; }
      var raw = null;
      try { raw = localStorage.getItem('wordshore.cet4.v1'); } catch (e) { }
      if (!raw) { cb(false, '本地无学习数据'); return; }
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; cb(false, '上传超时，已保留本地数据'); } }, TIMEOUT);
      this.once('backup.ok', function (p) { if (done) return; done = true; clearTimeout(timer); cb(true, p); });
      this.once('backup.fail', function (p) { if (done) return; done = true; clearTimeout(timer); cb(false, p || '云端上传失败'); });
      this.send('backup.upload', raw);
    },

    /** 云端恢复：请求拉取并回写 */
    downloadBackup: function (cb) {
      if (!this.available) { cb(false, '当前环境为纯浏览器，请用 JSON 导入恢复'); return; }
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; cb(false, '恢复超时'); } }, TIMEOUT);
      this.once('backup.data', function (p) {
        if (done) return; done = true; clearTimeout(timer);
        try {
          var o = JSON.parse(p);
          if (!o || typeof o.words !== 'object') throw 'bad';
          localStorage.setItem('wordshore.cet4.v1', p);
          cb(true, '已恢复，即将刷新');
          setTimeout(function () { location.reload(); }, 600);
        } catch (e) { cb(false, '云端备份校验未通过，本地数据未动'); }
      });
      this.once('backup.fail', function (p) { if (done) return; done = true; clearTimeout(timer); cb(false, p || '云端拉取失败'); });
      this.send('backup.download', '');
    },

    /** 云端 AI：发问题，云端答案或降级本地（null = 本地） */
    askAI: function (question, word, entry, cb) {
      if (!this.available) { cb(null); return; }
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; cb(null); } }, TIMEOUT);
      this.once('ai.answer', function (p) { if (done) return; done = true; clearTimeout(timer); cb(String(p)); });
      this.once('ai.local', function () { if (done) return; done = true; clearTimeout(timer); cb(null); });
      this.send('ai.ask', JSON.stringify({ q: question, word: word || '', entry: entry || {} }));
    },

    ready: function () { this.send('ready', ''); this.nativeReady = true; }
  };

  window.__WORDSHORE__ = {
    onNativeMessage: function (msg) { bridge.dispatch(msg); },
    bridge: bridge
  };
  window.cloudBridge = bridge;
  if (document.readyState !== 'loading') bridge.ready();
  else document.addEventListener('DOMContentLoaded', function () { bridge.ready(); });
})();
