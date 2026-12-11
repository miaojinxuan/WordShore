/**
 * cloud.js · H5 内核云同步适配层（增量接入，不动核心逻辑）
 *
 * 设计原则：
 *  1) 纯增量：cloudBridge 不存在 / 未启用时，页面功能与纯 H5 版完全一致；
 *  2) 单向数据流：上传 = 读 localStorage → 桥；恢复 = 桥 → 校验 → 写 localStorage；
 *  3) 超时必降级，绝不阻塞 UI；且 H5 等待不低于原生壳（备份 14s ≥ 原生 12s，AI 22s ≥ 原生 20s），
 *     避免慢云端的回答还没到，H5 已经先行降级。
 */
(function () {
  'use strict';
  var TIMEOUT_BACKUP = 14000;
  var TIMEOUT_AI = 22000;

  function detectBridge() {
    // uni-app x web-view 环境会注入 uni.webView；纯浏览器无此对象 → 云功能静默关闭
    return typeof window.uni !== 'undefined' && window.uni.webView;
  }

  var bridge = {
    get available() { return !!detectBridge(); },
    nativeReady: false,

    isAvailable: function () {
      // uni.webview 可能后于本脚本注入，因此每次调用都重新检测
      return this.available;
    },

    send: function (type, payload) {
      if (!this.isAvailable()) return false;
      try {
        window.uni.webView.postMessage(JSON.stringify({ type: type, payload: payload }));
        return true;
      } catch (e) { return false; }
    },

    _handlers: {},
    on: function (type, fn) { (this._handlers[type] = this._handlers[type] || []).push(fn); },
    off: function (type, fn) {
      var hs = this._handlers[type] || [];
      for (var i = hs.length - 1; i >= 0; i--) if (hs[i] === fn) hs.splice(i, 1);
    },
    dispatch: function (msg) {
      // once() 会在回调前自移除；快照遍历避免原数组收缩导致后续监听器被跳过。
      var hs = (this._handlers[msg.type] || []).slice();
      for (var i = 0; i < hs.length; i++) { try { hs[i](msg.payload); } catch (e) { } }
    },

    once: function (type, fn) {
      var self = this;
      function wrapper(p) { self.off(type, wrapper); fn(p); }
      this.on(type, wrapper);
    },

    /** 上传备份：读取 localStorage 全量状态经桥上传 */
    uploadBackup: function (cb) {
      if (!this.isAvailable()) { cb(false, '当前环境为纯浏览器，请使用数据管理页的 JSON 导出'); return; }
      var raw = null;
      try { raw = localStorage.getItem('wordshore.cet4.v1'); } catch (e) { }
      if (!raw) { cb(false, '本地无学习数据'); return; }
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; cb(false, '上传超时，已保留本地数据'); } }, TIMEOUT_BACKUP);
      this.once('backup.ok', function (p) { if (done) return; done = true; clearTimeout(timer); cb(true, p); });
      this.once('backup.fail', function (p) { if (done) return; done = true; clearTimeout(timer); cb(false, p || '云端上传失败'); });
      if (!this.send('backup.upload', raw)) {
        done = true; clearTimeout(timer); cb(false, '原生云桥不可用，请使用 JSON 导出');
      }
    },

    /** 云端恢复：请求拉取并回写 */
    downloadBackup: function (cb) {
      if (!this.isAvailable()) { cb(false, '当前环境为纯浏览器，请用 JSON 导入恢复'); return; }
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; cb(false, '恢复超时'); } }, TIMEOUT_BACKUP);
      this.once('backup.data', function (p) {
        if (done) return; done = true; clearTimeout(timer);
        try {
          var o = JSON.parse(p);
          if (!o || typeof o !== 'object' || Array.isArray(o) || !o.words || typeof o.words !== 'object' || Array.isArray(o.words) || !Array.isArray(o.log)) throw 'bad';
          var local = null;
          try { local = JSON.parse(localStorage.getItem('wordshore.cet4.v1') || 'null'); } catch (ignore) { }
          if (local && Array.isArray(local.log)) {
            var remoteSaved = Number(o.savedAt) || 0, localSaved = Number(local.savedAt) || 0;
            // 仅以保存时间判定“旧”；日志条数只作为提示信息，不再单独触发覆盖确认
            var older = remoteSaved > 0 && localSaved > 0 && remoteSaved < localSaved;
            if (older && !window.confirm('云端备份保存时间早于本机（云端 ' + o.log.length + ' 条日志，本机 ' + local.log.length + ' 条）。仍要覆盖本机数据吗？')) {
              cb(false, '已取消旧备份覆盖，本机数据未改动'); return;
            }
          }
          localStorage.setItem('wordshore.cet4.v1', p);
          cb(true, '已恢复，即将刷新');
          setTimeout(function () { location.reload(); }, 600);
        } catch (e) { cb(false, '云端备份校验未通过，本地数据未动'); }
      });
      this.once('backup.fail', function (p) { if (done) return; done = true; clearTimeout(timer); cb(false, p || '云端拉取失败'); });
      if (!this.send('backup.download', '')) {
        done = true; clearTimeout(timer); cb(false, '原生云桥不可用，请用 JSON 导入');
      }
    },

    /** 云端 AI：发问题，云端答案或降级本地（null = 本地） */
    askAI: function (question, word, entry, cb) {
      if (!this.isAvailable()) { cb(null); return; }
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; cb(null); } }, TIMEOUT_AI);
      this.once('ai.answer', function (p) { if (done) return; done = true; clearTimeout(timer); cb(String(p)); });
      this.once('ai.local', function () { if (done) return; done = true; clearTimeout(timer); cb(null); });
      if (!this.send('ai.ask', JSON.stringify({ q: question, word: word || '', entry: entry || {} }))) {
        done = true; clearTimeout(timer); cb(null);
      }
    },

    ready: function () { this.nativeReady = this.send('ready', ''); }
  };

  window.__WORDSHORE__ = {
    onNativeMessage: function (msg) {
      if (typeof msg === 'string') { try { msg = JSON.parse(msg); } catch (e) { return; } }
      if (msg && msg.type) bridge.dispatch(msg);
    },
    bridge: bridge
  };
  window.cloudBridge = bridge;
  if (document.readyState !== 'loading') bridge.ready();
  else document.addEventListener('DOMContentLoaded', function () { bridge.ready(); });
})();
