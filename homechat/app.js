
(function () {
  "use strict";

  var BASE = "";
  if (location.protocol === "file:") BASE = localStorage.getItem("hc.base") || "";
  else if (/\.github\.io$/i.test(location.hostname)) BASE = "https://dressed-friday-voices-from.trycloudflare.com";
  function api(p) { return BASE + p; }

  var store = {
    get: function (k, d) {
      try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); }
      catch (e) { return d; }
    },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  var me = store.get("hc.me", null);
  var state = {
    chats: [], ver: 0, chat: null, lastId: 0, reply: null, sheetMsg: null,
    gen: 0, rendered: {}, pollTok: 0, friends: [], statuses: [], busy: false,
    stData: null, stViewItem: null, q: "", botHidden: false, regLink: "",
    modelNames: {}, efforts: [], prevUnread: {}, away: 0,
    searchUsers: [], frFound: [], frQ: ""
  };

  function $(id) { return document.getElementById(id); }
  function show(id, on) { $(id).classList.toggle("on", !!on); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function hm(ts) {
    var d = new Date(ts * 1000), h = d.getHours(), m = d.getMinutes();
    return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m;
  }
  function dm(ts) {
    if (!ts) return "";
    var d = new Date(ts * 1000), t = new Date();
    var s = (d.getDate() < 10 ? "0" : "") + d.getDate() + "." +
            (d.getMonth() + 1 < 10 ? "0" : "") + (d.getMonth() + 1);
    if (d.getFullYear() !== t.getFullYear()) s += "." + d.getFullYear();
    return s + " " + hm(ts);
  }
  function listTime(ts) {
    if (!ts) return "";
    var d = new Date(ts * 1000), t = new Date();
    if (d.toDateString() === t.toDateString()) return hm(ts);
    var s = (d.getDate() < 10 ? "0" : "") + d.getDate() + "." +
            (d.getMonth() + 1 < 10 ? "0" : "") + (d.getMonth() + 1);
    if (d.getFullYear() !== t.getFullYear()) s += "." + d.getFullYear();
    return s;
  }
  function day(ts) {
    var d = new Date(ts * 1000), t = new Date();
    if (d.toDateString() === t.toDateString()) return "сегодня " + hm(ts);
    return d.getDate() + "." + (d.getMonth() + 1) + " " + hm(ts);
  }
  function initials(s) {
    s = String(s || "?").trim().split(/\s+/);
    return ((s[0] || "?")[0] + (s[1] ? s[1][0] : "")).toUpperCase();
  }
  var PALETTE = ["#3fb950", "#2f81f7", "#d29922", "#db6d28", "#a371f7",
                 "#39c5cf", "#f778ba", "#8b949e"];
  function colorOf(name) {
    var h = 0, s = String(name || "");
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973;
    return PALETTE[h % PALETTE.length];
  }
  function absUrl(u) {
    return (u && u.charAt(0) === "/" && BASE) ? BASE + u : u;
  }
  function avatarHtml(name, cls, ava) {
    if (ava) {
      return '<div class="ava ' + (cls || "") + '" style="background-image:url(\'' +
        esc(absUrl(ava)) + '\');background-size:cover;background-position:center"></div>';
    }
    return '<div class="ava ' + (cls || "") + '" style="background:' +
      colorOf(name) + '">' + esc(initials(name)) + "</div>";
  }
  function paintAva(el, name, ava) {
    if (!el) return;
    if (ava) {
      el.textContent = "";
      el.style.background = "";
      el.style.backgroundImage = "url('" + absUrl(ava) + "')";
      el.style.backgroundSize = "cover";
      el.style.backgroundPosition = "center";
    } else {
      el.style.backgroundImage = "";
      el.style.backgroundSize = "";
      el.style.backgroundPosition = "";
      el.textContent = initials(name);
      el.style.background = colorOf(name);
    }
  }

  function dot(cls) {
    var d = $("dot0"); if (d) d.className = "dot " + cls;
    var b = $("netBar"); if (b) b.classList.toggle("on", cls === "bad");
  }

  function req(method, path, data, timeoutMs) {
    var x = new XMLHttpRequest();
    x.open(method, api(path), true);
    x.timeout = timeoutMs || 45000;
    if (data) x.setRequestHeader("Content-Type", "application/json");
    x.send(data ? JSON.stringify(data) : null);
    return new Promise(function (res, rej) {
      x.onload = function () {
        var r = null;
        try { r = JSON.parse(x.responseText); } catch (e) {}
        if (x.status >= 200 && x.status < 300 && r) res(r);
        else rej(r || { err: "http " + x.status });
      };
      x.onerror = function () { rej({ err: "offline" }); };
      x.ontimeout = function () { rej({ err: "timeout" }); };
    });
  }

  function isTransient(err) {
    var e = (err && err.err) || "";
    return e === "offline" || e === "timeout" || /^http 5/.test(e);
  }

  function retryPost(path, data, timeoutMs, tries) {
    tries = tries || 3;
    function attempt(n) {
      return req("POST", path, data, timeoutMs).catch(function (err) {
        if (n < tries && isTransient(err)) {
          return new Promise(function (res) {
            setTimeout(function () { res(attempt(n + 1)); }, 900 * n);
          });
        }
        throw err;
      });
    }
    return attempt(1);
  }

  function errText(err, fallback) {
    if (err && err.err === "too large") return "Слишком большой файл";
    if (err && err.err === "timeout") return "Сервер не ответил вовремя — попробуйте ещё раз";
    if (err && (err.err === "offline" || /^http 5/.test(err.err || ""))) {
      return "Нет связи с сервером — проверьте интернет и повторите";
    }
    return fallback;
  }

  function makeClientId() {
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  function compressImage(img, maxSide, startQuality, maxRawBytes) {
    var w = img.width, h = img.height;
    if (!w || !h) return "";
    if (w > maxSide || h > maxSide) {
      var k = Math.min(maxSide / w, maxSide / h);
      w = Math.round(w * k);
      h = Math.round(h * k);
    }
    var q = startQuality;
    var data = "";
    for (var step = 0; step < 8; step++) {
      var cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      cv.getContext("2d").drawImage(img, 0, 0, w, h);
      data = cv.toDataURL("image/jpeg", q);
      var b64Len = data.length - data.indexOf(",") - 1;
      var rawBytes = Math.floor(b64Len * 0.75);
      if (rawBytes <= maxRawBytes) break;
      if (q > 0.5) {
        q = Math.max(0.45, q - 0.12);
      } else if (w > 240 && h > 240) {
        w = Math.max(240, Math.round(w * 0.8));
        h = Math.max(240, Math.round(h * 0.8));
        q = 0.62;
      } else {
        break;
      }
    }
    return data;
  }

  // ---------------------------------------------------------- старт
  function applyTheme(t) {
    document.body.classList.toggle("light", t === "day");
    try { localStorage.setItem("hc.theme", t); } catch (e) {}
    var n = $("thNight"), d = $("thDay");
    if (n && d) {
      n.style.background = t === "day" ? "var(--panel2)" : "var(--accent)";
      n.style.color = t === "day" ? "var(--ink)" : "#08120a";
      d.style.background = t === "day" ? "var(--accent)" : "var(--panel2)";
      d.style.color = t === "day" ? "#08120a" : "var(--ink)";
    }
  }
  try { applyTheme(localStorage.getItem("hc.theme") || "night"); } catch (e) {}

  function boot() {
    // перенос профиля при переключении на другой адрес
    (function adopt() {
      try {
        var q = location.search || "";
        if (!q) return;
        var m = {};
        q.slice(1).split("&").forEach(function (p) {
          var kv = p.split("=");
          if (kv[0]) m[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || "");
        });
        if (m.uid && m.code) {
          me = { uid: m.uid, code: m.code, name: m.name || "Мой телефон",
                 ava: m.ava || "" };
          store.set("hc.me", me);
          history.replaceState(null, "", location.pathname);
        }
      } catch (e) {}
    })();
    if (!me || !me.uid) { startRegistration(); return; }
    req("GET", "/api/user?uid=" + encodeURIComponent(me.uid)).then(function (r) {
      if (!r || !r.ok) return;
      var changed = false;
      if (r.name && r.name !== me.name) { me.name = r.name; changed = true; }
      if ((r.ava || "") !== (me.ava || "")) { me.ava = r.ava || ""; changed = true; }
      if (changed) {
        store.set("hc.me", me);
        paintAva($("meAva"), me.name, me.ava);
      }
    }).catch(function () {});
    paintAva($("meAva"), me.name, me.ava);
    $("myCode").textContent = "код " + me.code;
    show("v-start", false);
    show("v-list", true);
    pollChats(0);
    loadFriends();
    loadStatuses();
    loadInfo();
    askNotify();
    setInterval(loadStatuses, 30000);
    setInterval(loadFriends, 30000);
  }

  function loadInfo() {
    req("GET", "/api/info").then(function (r) {
      state.regLink = r.reg || "";
      if (r.public) state.regLink = r.public + "/register";
      var pub = r.public || "";
      var a = document.getElementById("regLinkHint");
      if (a && state.regLink) a.textContent = state.regLink.replace(/^https?:\/\//, "");
      if ($("setRegLink")) $("setRegLink").textContent = (state.regLink || "").replace(/^https?:\/\//, "");
      if ($("setPub") && pub) $("setPub").value = pub;
      if (r.version) state.version = r.version;
      state.forum = r.forum || "";
      var fb = document.getElementById("btnForum");
      if (fb && state.forum) fb.href = state.forum;
    }).catch(function () {});
  }

  var pushInfo = { ok: false, count: 0, err: "", tried: false };

  function setNotifMsg(t) {
    var el = $("notifMsg");
    if (el) el.textContent = t || "";
  }

  function pushErrText(err) {
    if (!err) return "ошибка";
    if (typeof err === "string") return err;
    return err.message || err.err || "ошибка";
  }

  function notifStateText() {
    try {
      if (!("Notification" in window)) {
        return "Этот браузер не умеет уведомления. На iPhone добавьте сайт на экран «Домой» (iOS 16.4+) и откройте его оттуда.";
      }
      if (Notification.permission === "denied") return "Уведомления запрещены — разрешите их в настройках браузера для этого сайта.";
      if (Notification.permission !== "granted") return "Уведомления не включены — нажмите «Включить уведомления».";
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        return "Уведомления включены ✓ · push этот браузер не поддерживает (уведомления только при открытой вкладке).";
      }
      if (pushInfo.ok) {
        return "Уведомления включены ✓ · push активен" + (pushInfo.count > 0 ? " (устройств: " + pushInfo.count + ")" : "") + ".";
      }
      if (pushInfo.tried && pushInfo.err) {
        return "Уведомления включены ✓ · push не подключён: " + pushInfo.err;
      }
      return "Уведомления включены ✓ · push ещё не подключён — нажмите «Включить уведомления».";
    } catch (e) { return ""; }
  }

  function refreshNotifUi() {
    var el = $("notifState");
    if (el) el.textContent = notifStateText();
  }

  function urlBase64ToUint8Array(base64String) {
    var padding = "=".repeat((4 - base64String.length % 4) % 4);
    var base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    var raw = atob(base64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function initPush() {
    try {
      if (!me || !me.uid) return Promise.resolve(null);
      if (!("Notification" in window) || Notification.permission !== "granted") {
        refreshNotifUi();
        return Promise.resolve(null);
      }
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        pushInfo.tried = true;
        pushInfo.ok = false;
        pushInfo.err = "браузер не поддерживает push";
        refreshNotifUi();
        return Promise.resolve(null);
      }
      pushInfo.tried = true;
      return navigator.serviceWorker.ready.then(function (reg) {
        return req("GET", "/api/push/key").then(function (r) {
          if (!r || !r.ok || !r.key) throw new Error("сервер не дал ключ push");
          return reg.pushManager.getSubscription().then(function (sub) {
            if (sub) return sub;
            return reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(r.key)
            });
          });
        }).then(function (sub) {
          if (!sub) throw new Error("нет подписки");
          return req("POST", "/api/push/subscribe",
                     { uid: me.uid, sub: JSON.parse(JSON.stringify(sub)) });
        }).then(function (res) {
          pushInfo.ok = true;
          pushInfo.err = "";
          pushInfo.count = (res && res.count) || 0;
          refreshNotifUi();
          return res;
        });
      }).catch(function (err) {
        pushInfo.ok = false;
        pushInfo.err = pushErrText(err);
        refreshNotifUi();
        return null;
      });
    } catch (e) {
      pushInfo.tried = true;
      pushInfo.ok = false;
      pushInfo.err = pushErrText(e);
      refreshNotifUi();
      return Promise.resolve(null);
    }
  }

  function askNotify() {
    try {
      if (!("Notification" in window)) { refreshNotifUi(); return; }
      if (Notification.permission === "default") {
        var p = Notification.requestPermission(function () { refreshNotifUi(); initPush(); });
        if (p && p.then) p.then(function () { refreshNotifUi(); initPush(); }).catch(function () {});
      } else {
        refreshNotifUi();
        if (Notification.permission === "granted") initPush();
      }
    } catch (e) {}
  }

  function updateBadge() {
    try {
      var n = 0;
      (state.chats || []).forEach(function (c) { n += c.unread || 0; });
      if (navigator.setAppBadge) {
        if (n > 0) navigator.setAppBadge(n).catch(function () {});
        else if (navigator.clearAppBadge) navigator.clearAppBadge().catch(function () {});
      }
    } catch (e) {}
  }

  function notifyMsg(c) {
    try {
      var title = c.title || "HomeChat";
      var body = c.last ? ((c.last.from || "") + ": " + (c.last.text || "")).slice(0, 140) : "Новое сообщение";
      try { if (navigator.vibrate) navigator.vibrate([180, 80, 180]); } catch (e2) {}
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      var opts = { body: body, tag: "hc-" + c.id, icon: "/homechat/icon-192.png",
                   badge: "/homechat/icon-192.png", vibrate: [180, 80, 180] };
      if (navigator.serviceWorker && navigator.serviceWorker.ready) {
        navigator.serviceWorker.ready.then(function (reg) {
          if (reg && reg.showNotification) reg.showNotification(title, opts);
          else new Notification(title, opts);
        }).catch(function () {});
      } else {
        new Notification(title, opts);
      }
    } catch (e) {}
  }

  function startRegistration() {
    if (location.protocol === "file:" && !BASE) $("srvbar2").style.display = "block";
    $("srv2").value = (BASE || "").replace(/^http:\/\//, "");
    $("srv2Go").onclick = function () {
      var h = $("srv2").value.trim();
      if (!h) return;
      BASE = "http://" + h.replace(/^https?:\/\//, "").replace(/\/+$/, "");
      try { localStorage.setItem("hc.base", BASE); } catch (e) {}
      $("srvbar2").style.display = "none";
    };
    $("regGo").onclick = function () {
      var name = $("regName").value.trim() || "Мой телефон";
      $("regErr").textContent = "";
      $("regGo").disabled = true;
      req("POST", "/api/register", { name: name }).then(function (r) {
        me = { uid: r.uid, code: r.code, name: r.name, ava: r.ava || "" };
        store.set("hc.me", me);
        $("regGo").disabled = false;
        boot();
      }).catch(function () {
        $("regGo").disabled = false;
        $("regErr").textContent = "Нет связи с сервером";
      });
    };
    $("regLogin").onclick = function () {
      var code = $("regCode").value.trim().replace(/^#/, "");
      if (!code) return;
      $("regErr2").textContent = "";
      $("regLogin").disabled = true;
      req("POST", "/api/login", { code: code }).then(function (r) {
        me = { uid: r.uid, code: r.code, name: r.name, ava: r.ava || "" };
        store.set("hc.me", me);
        $("regLogin").disabled = false;
        boot();
      }).catch(function (e) {
        $("regLogin").disabled = false;
        $("regErr2").textContent =
          (e && e.err === "no such code") ? "Код не найден" : "Нет связи с сервером";
      });
    };
    loadInfo();
  }

  // ---------------------------------------------------------- чаты
  function pollChats(since) {
    req("GET", "/api/chats?uid=" + encodeURIComponent(me.uid) +
        "&since=" + (since || 0) + "&wait=20").then(function (r) {
      dot("on");
      state.botHidden = !!r.bot_hidden;
      var fresh = r.chats || [];
      var pu = {};
      fresh.forEach(function (c) {
        var prev = state.prevUnread[c.id] || 0;
        var cur = c.unread || 0;
        if (since !== 0 && cur > prev && (!state.chat || state.chat.id !== c.id || document.hidden)) {
          notifyMsg(c);
        }
        pu[c.id] = cur;
      });
      state.prevUnread = pu;
      if (r.me) {
        var newAva = r.me.ava || "";
        if (newAva !== (me.ava || "") || (r.me.name && r.me.name !== me.name)) {
          me.ava = newAva;
          if (r.me.name) me.name = r.me.name;
          store.set("hc.me", me);
          paintAva($("meAva"), me.name, me.ava);
        }
      }
      var ver = r.ver || 0;
      if (since === 0 || JSON.stringify(r.chats) !== JSON.stringify(state.chats)) {
        state.chats = r.chats || [];
        state.ver = ver;
        renderList();
        updateBadge();
        if (state.chat) {
          var upd = null;
          state.chats.forEach(function (x) { if (x.id === state.chat.id) upd = x; });
          if (upd) {
            var namesChanged = !!(state.chat && state.chat.peer && upd.peer &&
              (upd.peer.name !== state.chat.peer.name ||
               JSON.stringify(upd.members) !== JSON.stringify(state.chat.members)));
            state.chat = upd;
            if ($("v-chat").classList.contains("on")) {
              paintChatHeader(upd);
              applyComposer(upd);
            }
            if (namesChanged) reloadChat();
          } else if ($("v-chat").classList.contains("on")) {
            state.chat = null;
            state.reply = null;
            show("v-chat", false);
            $("replyBar").style.display = "none";
          }
        }
      }
      setTimeout(function () { pollChats(state.ver); }, 300);
    }).catch(function () {
      dot("bad");
      state.fails = (state.fails || 0) + 1;
      setTimeout(function () { pollChats(state.ver); }, 3000);
    });
  }

  function renderList() {
    var box = $("list");
    box.innerHTML = "";
    var q = (state.q || "").trim().toLowerCase();
    if (!state.chats.length && !q) {
      box.innerHTML = '<div class="hint" style="text-align:center;padding:30px 20px">' +
        'Чатов пока нет. Нажмите «+».</div>';
      return;
    }
    var items = state.chats.filter(function (c) {
      return !q || String(c.title || "").toLowerCase().indexOf(q) >= 0;
    });
    items.forEach(function (c) {
      var el = document.createElement("div");
      el.className = "chat";
      var prev = c.last ? (c.last.from + ": " + c.last.text) : "нет сообщений";
      el.innerHTML =
        avatarHtml(c.title, "", c.ava) +
        '<div class="body"><div class="t"><span class="name">' + esc(c.title) +
        '</span><span class="time">' + (c.last ? listTime(c.last.ts) : "") + "</span></div>" +
        '<div class="prev">' + esc(prev) +
        (c.unread ? '<span class="badge">' + c.unread + "</span>" : "") + "</div></div>";
      el.onclick = function () { openChat(c); };
      box.appendChild(el);
    });
    if (q && state.searchUsers && state.searchUsers.length) {
      var hdr = document.createElement("div");
      hdr.className = "hint";
      hdr.style.cssText = "padding:10px 12px 4px";
      hdr.textContent = "Люди по коду и имени";
      box.appendChild(hdr);
      state.searchUsers.forEach(function (u) { box.appendChild(userRow(u)); });
    }
    if (q && !items.length && !(state.searchUsers && state.searchUsers.length)) {
      var hint = document.createElement("div");
      hint.className = "hint";
      hint.style.cssText = "text-align:center;padding:30px 20px";
      hint.textContent = state.botHidden
        ? "Ничего не найдено. MultiTool скрыт — включите его в настройках (⚙)."
        : "Ничего не найдено. Проверьте код пользователя.";
      box.appendChild(hint);
    }
  }

  function userRow(u) {
    var el = document.createElement("div");
    el.className = "fr";
    var isFriend = (state.friends || []).some(function (f) { return f.uid === u.uid; });
    el.innerHTML = avatarHtml(u.name || "?", "sm", u.ava) +
      '<div class="body"><div class="nm">' + esc(u.name || "?") +
      (u.bot ? ' <span class="cd">· бот</span>' : "") + "</div>" +
      '<div class="cd">код ' + esc(u.code || "") + "</div></div>";
    var bWrite = document.createElement("button");
    bWrite.type = "button";
    bWrite.className = "adm";
    bWrite.textContent = u.bot ? "Открыть" : "Написать";
    bWrite.onclick = function (ev) {
      ev.stopPropagation();
      if (u.bot) { openBot(); return; }
      openDirect({ uid: u.uid, name: u.name, code: u.code });
    };
    el.appendChild(bWrite);
    if (!isFriend && !u.bot) {
      var bAdd = document.createElement("button");
      bAdd.type = "button";
      bAdd.className = "adm";
      bAdd.textContent = "В друзья";
      bAdd.onclick = function (ev) {
        ev.stopPropagation();
        req("POST", "/api/friend", { uid: me.uid, code: u.code }).then(function () {
          loadFriends();
          renderList();
        }).catch(function () {});
      };
      el.appendChild(bAdd);
    }
    return el;
  }

  var searchTimer = null;
  function searchPeople(qq) {
    clearTimeout(searchTimer);
    var q = (qq || "").trim();
    if (!q) { state.searchUsers = []; renderList(); return; }
    searchTimer = setTimeout(function () {
      req("GET", "/api/search?uid=" + encodeURIComponent(me.uid) + "&q=" + encodeURIComponent(q))
        .then(function (r) {
          if ((state.q || "").trim() !== q) return;
          state.searchUsers = (r && r.users) || [];
          renderList();
        }).catch(function () {});
    }, 250);
  }

  function openBot() {
    req("POST", "/api/bot/start", { uid: me.uid }).then(function (r) {
      if (!r || !r.chat) return;
      req("GET", "/api/chats?uid=" + encodeURIComponent(me.uid) + "&since=0").then(function (res) {
        state.chats = res.chats || [];
        state.ver = res.ver || 0;
        state.botHidden = !!res.bot_hidden;
        renderList();
        var found = null;
        state.chats.forEach(function (x) { if (x.id === r.chat) found = x; });
        if (found) openChat(found);
      }).catch(function () {});
    }).catch(function () {});
  }

  function canManageChat(c) {
    if (!c || !me) return false;
    if (c.bot || c.peer) return false;
    if (c.creator === me.uid) return true;
    return (c.admins || []).indexOf(me.uid) >= 0;
  }

  function agoText(ts) {
    if (!ts) return "";
    var d = Math.max(0, Math.floor(Date.now() / 1000 - ts));
    if (d < 60) return "только что";
    if (d < 3600) return Math.floor(d / 60) + " мин назад";
    if (d < 86400) return Math.floor(d / 3600) + " ч назад";
    return Math.floor(d / 86400) + " дн назад";
  }
  function presenceText(u) {
    if (!u) return "";
    if (u.online) return "в сети";
    if (u.last_seen) return "был(а) " + agoText(u.last_seen);
    return "не в сети";
  }
  function chatSubText(c) {
    if (!c) return "";
    if (c.bot) return "ИИ-помощник";
    if (c.peer) return presenceText(c.peer);
    if (c.public) {
      return "публичный чат" + (c.post_mode === "admins"
        ? " · пишут только админы" : " · могут писать все");
    }
    var ms = c.members || [];
    var on = 0;
    for (var i = 0; i < ms.length; i++) if (ms[i].online) on++;
    return ms.length + " участн." + (on > 0 ? " · " + on + " в сети" : "");
  }

  function paintChatHeader(c) {
    paintAva($("chatAva"), c.title, c.ava);
    $("chatTitle").firstChild.nodeValue = c.title;
    $("chatSub").textContent = chatSubText(c);
  }

  function canPostInChat(c) {
    if (!c) return false;
    if (c.public && c.post_mode === "admins") return canManageChat(c);
    return true;
  }

  function applyComposer(c) {
    var can = canPostInChat(c);
    $("txt").disabled = !can;
    $("send").disabled = !can;
    $("attachBtn").disabled = !can;
    $("emojiBtn").disabled = !can;
    $("txt").placeholder = can ? "Сообщение" : "Писать могут только админы";
    if (!can) {
      $("emojiPanel").classList.remove("on");
      show("attachSheet", false);
    }
  }

  function showBotBar(c) {
    var bar = $("botBar");
    if (!c || !c.bot) { bar.classList.remove("on"); return; }
    bar.classList.add("on");
    var sel = $("botModel");
    var esel = $("botEffort");
    var csel = $("botChat");
    sel.innerHTML = "";
    esel.innerHTML = "";
    csel.innerHTML = "";
    req("GET", "/api/bot/mtchats?uid=" + encodeURIComponent(me.uid) +
        "&chat=" + encodeURIComponent(c.id)).then(function (r) {
      var o0 = document.createElement("option");
      o0.value = "";
      o0.textContent = "Выбрать чат…";
      csel.appendChild(o0);
      (r.chats || []).forEach(function (x) {
        var o1 = document.createElement("option");
        o1.value = x.id;
        o1.textContent = x.title || "Чат";
        csel.appendChild(o1);
      });
      var on = document.createElement("option");
      on.value = "__new__";
      on.textContent = "＋ Новый чат";
      csel.appendChild(on);
      csel.value = r.current || "";
    }).catch(function () {
      var o0 = document.createElement("option");
      o0.value = "";
      o0.textContent = "Выбрать чат…";
      csel.appendChild(o0);
    });
    req("GET", "/api/bot/models?uid=" + encodeURIComponent(me.uid) +
        "&chat=" + encodeURIComponent(c.id)).then(function (r) {
      state.modelNames = {};
      (r.models || []).forEach(function (m) {
        state.modelNames[m.id] = m.name || m.id;
        var o = document.createElement("option");
        o.value = m.id;
        o.textContent = m.name || m.id;
        sel.appendChild(o);
      });
      if (r.current) sel.value = r.current;
      esel.innerHTML = "";
      (r.efforts || [{ id: "low", name: "Низкая" }, { id: "medium", name: "Средняя" },
                     { id: "high", name: "Высокая" }]).forEach(function (e) {
        var o2 = document.createElement("option");
        o2.value = e.id;
        o2.textContent = e.name || e.id;
        esel.appendChild(o2);
      });
      esel.value = r.effort || "medium";
      var bb = $("botBridge");
      if (bb) {
        bb.dataset.on = r.bridge ? "1" : "";
        bb.textContent = r.bridge ? "Связь вкл" : "Связать с ПК";
      }
    }).catch(function () {});
  }

  $("botBridge").onclick = function () {
    if (!state.chat || !state.chat.bot) return;
    var on = this.dataset.on !== "1";
    req("POST", "/api/bot/bridge", { uid: me.uid, chat: state.chat.id, on: on }).then(function (r) {
      if (!r || !r.ok) {
        alert(r && r.err === "no multitool chat" ? "Нет чатов MultiTool на компьютере" : "Не удалось");
        return;
      }
      var bb = $("botBridge");
      bb.dataset.on = r.bridge ? "1" : "";
      bb.textContent = r.bridge ? "Связь вкл" : "Связать с ПК";
    }).catch(function () {});
  };

  // ---------------------------------------------------------- чат
  function openChat(c) {
    state.chat = c;
    state.lastId = 0;
    state.reply = null;
    state.gen++;
    state.rendered = {};
    // убрать всё, что относится к прежнему чату
    ["chatMenu", "attachSheet", "sheet", "fwdSheet", "bgSheet", "emojiPanel"].forEach(function (id) {
      var el = $(id); if (el) el.classList.remove("on");
    });
    $("botBar").classList.remove("on");
    $("botModel").innerHTML = "";
    $("botEffort").innerHTML = "";
    $("botChat").innerHTML = "";
    show("v-chat", true);
    paintChatHeader(c);
    applyComposer(c);
    showBotBar(c);
    $("log").innerHTML = "";
    applyBg(c.id);
    $("replyBar").style.display = "none";
    updateJump();
    state.pollTok++;
    pollMsgs(0, state.gen, state.pollTok);
  }

  function pollMsgs(since, gen, tok) {
    if (!state.chat || gen !== state.gen || tok !== state.pollTok) return;
    req("GET", "/api/messages?uid=" + encodeURIComponent(me.uid) +
        "&chat=" + encodeURIComponent(state.chat.id) + "&since=" + (since || 0) +
        "&wait=25").then(function (r) {
      if (gen !== state.gen || tok !== state.pollTok) return;
      dot("on");
      var list = r.msgs || [];
      if (list.length) {
        var stick = nearBottom();
        list.forEach(function (m) {
          if (m.id > state.lastId) state.lastId = m.id;
          addMsg(m);
        });
        if (stick) scrollBottom();
        updateJump();
        markRead();
      }
      setTimeout(function () { pollMsgs(state.lastId, gen, tok); }, 250);
    }).catch(function () {
      if (gen !== state.gen || tok !== state.pollTok) return;
      dot("bad");
      setTimeout(function () { pollMsgs(state.lastId, gen, tok); }, 3000);
    });
  }

  function pokeChat() {
    if (!state.chat) return;
    state.pollTok++;
    var g = state.gen, t = state.pollTok;
    setTimeout(function () {
      if (state.chat && g === state.gen) pollMsgs(state.lastId, g, t);
    }, 10);
  }

  function nearBottom() {
    var l = $("log");
    return l.scrollHeight - l.scrollTop - l.clientHeight < 150;
  }
  function scrollBottom() { var l = $("log"); l.scrollTop = l.scrollHeight; }
  function updateJump() {
    var b = $("jumpBottom");
    if (!b) return;
    var l = $("log");
    var vc = $("v-chat");
    var far = l.scrollHeight - l.scrollTop - l.clientHeight > 80;
    var on = !!(state.chat && vc && vc.classList.contains("on") && far);
    b.classList.toggle("on", on);
    if (on) {
      var off = $("composer") ? $("composer").offsetHeight + 12 : 74;
      var rb = $("replyBar");
      if (rb && getComputedStyle(rb).display !== "none") off += rb.offsetHeight;
      var bb = $("botBar");
      if (bb && bb.classList.contains("on")) off += bb.offsetHeight;
      b.style.bottom = off + "px";
    }
  }
  $("jumpBottom").onclick = function () { scrollBottom(); updateJump(); };
  $("log").addEventListener("scroll", updateJump);
  window.addEventListener("resize", updateJump);
  function markRead() {
    if (!state.chat || !state.lastId) return;
    req("POST", "/api/read", { uid: me.uid, chat: state.chat.id, id: state.lastId })
      .catch(function () {});
  }

  function isEmojiOnly(t) {
    if (!t) return false;
    var s = String(t).replace(/\s+/g, "");
    if (!s || s.length > 12) return false;
    return !/[0-9A-Za-zА-Яа-яЁё]/.test(s);
  }

  function addMsg(m, force) {
    if (!force && state.rendered[m.id]) return;
    state.rendered[m.id] = 1;

    if (m.system) {
      var sys = document.createElement("div");
      sys.className = "sys";
      sys.innerHTML = esc(m.text) + '<span class="sys-time">' + dm(m.ts) + "</span>";
      $("log").appendChild(sys);
      return;
    }

    var row = document.createElement("div");
    row.className = "row" + (m.mine ? " mine" : "");
    var inner = "";
    if (!m.mine && state.chat && state.chat.members && state.chat.members.length > 2) {
      inner += '<div class="ava sm" style="background:' + colorOf(m.from) + '">' +
        esc(initials(m.from)) + "</div>";
    }
    var bigEmoji = !m.deleted && !m.media && !m.poll && isEmojiOnly(m.text);
    var body = '<div class="m' + (m.mine ? " mine" : "") +
      (m.deleted ? " deleted" : "") + (bigEmoji ? " bigemoji" : "") +
      (m.bot ? " botm" : "") + '">';
    if (!m.mine) body += '<span class="who">' + esc(m.from) + (m.bot ? " · бот" : "") + "</span>";
    if (m.reply) {
      body += '<div class="q"><b>' + esc(m.reply.from) + "</b>" + esc(m.reply.text) + "</div>";
    }
    if (m.media && m.kind === "file") {
      var fsrc = (String(m.media).indexOf("data:") === 0 ||
                  String(m.media).indexOf("http") === 0)
        ? m.media : api("/media/" + m.media);
      body += '<a class="filechip" href="' + fsrc + '" download="' +
        esc(m.fname || "файл") + '">📎 <span>' + esc(m.fname || "файл") +
        '</span></a>';
    } else if (m.media) {
      var src = (String(m.media).indexOf("data:") === 0 ||
                 String(m.media).indexOf("http") === 0)
        ? m.media : api("/media/" + m.media);
      if (m.kind === "video") {
        body += '<video controls preload="metadata" src="' + src + '"></video>';
      } else {
        body += '<img src="' + src + '" alt="">';
      }
    }
    if (m.poll) {
      body += '<div class="poll"><div class="pq">' + esc(m.poll.q) + "</div>";
      m.poll.opts.forEach(function (o, i) {
        var pct = m.poll.total ? Math.round(o.n / m.poll.total * 100) : 0;
        body += '<button class="popt' + (o.me ? " me" : "") + '" data-opt="' + i + '">' +
          '<span class="bar" style="width:' + pct + '%"></span>' +
          '<span class="lbl"><span>' + esc(o.t) + "</span><b>" + o.n + "</b></span></button>";
      });
      body += '<div class="pt">' + m.poll.total + " голосов</div></div>";
    }
    var textHtml = m.deleted ? "сообщение удалено"
      : esc(m.text || "").replace(/\n/g, "<br>");
    body += textHtml;
    if (m.reactions && m.reactions.length) {
      body += '<div class="chips">';
      m.reactions.forEach(function (r) {
        body += '<span class="chip' + (m.myReact === r.e ? " me" : "") +
          '" data-r="' + esc(r.e) + '">' + esc(r.e) + " " + r.n + "</span>";
      });
      body += "</div>";
    }
    var mlabel = "";
    if (m.bot && m.model) {
      mlabel = state.modelNames[m.model] || m.model;
      if (m.effort && m.model !== "MultiTool") {
        var ef = { low: "низкая", medium: "средняя", high: "высокая" }[m.effort];
        if (ef) mlabel += " · " + ef;
      }
    }
    body += '<span class="meta">' + dm(m.ts) +
      (mlabel ? " · " + esc(mlabel) : "") + "</span></div>";
    row.innerHTML = inner + body;
    var bubble = row.querySelector(".m");
    bubble.onclick = function () { openSheet(m); };
    var fl = bubble.querySelector(".filechip");
    if (fl) fl.onclick = function (ev) { ev.stopPropagation(); };
    var chips = bubble.querySelectorAll(".chip");
    for (var ci = 0; ci < chips.length; ci++) {
      chips[ci].onclick = function (ev) {
        ev.stopPropagation();
        toggleReact(m, this.getAttribute("data-r"));
      };
    }
    var opts = bubble.querySelectorAll(".popt");
    for (var k = 0; k < opts.length; k++) {
      opts[k].onclick = function (ev) {
        ev.stopPropagation();
        var idx = parseInt(this.getAttribute("data-opt"), 10);
        req("POST", "/api/vote",
            { uid: me.uid, chat: state.chat.id, id: m.id, opt: idx })
          .then(reloadChat).catch(function () {});
      };
    }
    $("log").appendChild(row);
  }

  function toggleReact(m, emoji) {
    if (!state.chat) return;
    req("POST", "/api/react",
        { uid: me.uid, chat: state.chat.id, id: m.id, emoji: emoji })
      .then(reloadChat)
      .catch(function () {});
  }

  var reactButtons = document.querySelectorAll("#reactRow [data-r]");
  for (var ri = 0; ri < reactButtons.length; ri++) {
    reactButtons[ri].onclick = function () {
      var m = state.sheetMsg;
      show("sheet", false);
      if (m) toggleReact(m, this.getAttribute("data-r"));
    };
  }

  // ---------------------------------------------------------- меню сообщения
  function openSheet(m) {
    if (m.deleted) return;
    state.sheetMsg = m;
    $("sheetWho").textContent = m.from + " · " + hm(m.ts);
    var isAdmin = me && canManageChat(state.chat);
    $("actDelMe").style.display = "block";
    $("actDelAll").style.display = (m.mine || isAdmin) ? "block" : "none";
    show("sheet", true);
  }
  $("actClose").onclick = function () { show("sheet", false); };
  $("actReply").onclick = function () {
    var m = state.sheetMsg;
    show("sheet", false);
    if (!m) return;
    state.reply = m;
    $("replyText").textContent = "ответ " + m.from + ": " + (m.text || "").slice(0, 50);
    $("replyBar").style.display = "flex";
    $("txt").focus();
  };
  $("actCopy").onclick = function () {
    var m = state.sheetMsg;
    show("sheet", false);
    if (!m) return;
    copyText(m.text || "");
  };
  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).catch(function () { fallbackCopy(t); });
    } else fallbackCopy(t);
  }
  function fallbackCopy(t) {
    var ta = document.createElement("textarea");
    ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(ta);
  }
  function doDelete(mode) {
    var m = state.sheetMsg;
    show("sheet", false);
    if (!m || !state.chat) return;
    req("POST", "/api/delete",
        { uid: me.uid, chat: state.chat.id, id: m.id, mode: mode })
      .then(reloadChat)
      .catch(function () { alert("Не удалось удалить"); });
  }
  $("actDelMe").onclick = function () { doDelete("me"); };
  $("actDelAll").onclick = function () { doDelete("all"); };
  $("actFwd").onclick = function () {
    var m = state.sheetMsg;
    show("sheet", false);
    if (!m) return;
    openForward(m);
  };
  $("replyCancel").onclick = function () {
    state.reply = null;
    $("replyBar").style.display = "none";
  };

  function openForward(m) {
    var box = $("fwdList");
    box.innerHTML = "";
    state.chats.forEach(function (c) {
      var b = document.createElement("button");
      b.textContent = c.title;
      b.style.cssText = "display:block;width:100%;text-align:left;background:none;" +
        "border:0;border-bottom:1px solid var(--line);color:var(--ink);" +
        "font:inherit;padding:13px 18px";
      b.onclick = function () {
        show("fwdSheet", false);
        var text = m.deleted ? "" : (m.text || "");
        var payload = { uid: me.uid, chat: c.id, text: text };
        if (m.deleted) {
          alert("Сообщение удалено");
          return;
        }
        if (m.media) {
          payload.media = m.media;
          payload.kind = m.kind || "image";
          if (m.fname) payload.fname = m.fname;
        } else if (text) {
          payload.text = "↪ " + text;
        }
        if (!payload.text && !payload.media) {
          alert("Это сообщение нельзя переслать");
          return;
        }
        payload.cid = makeClientId();
        retryPost("/api/message", payload, 60000, 3)
          .then(function () {
            if (state.chat && state.chat.id === c.id) pokeChat();
          })
          .catch(function (err) { alert(errText(err, "Не удалось переслать — попробуйте ещё раз")); });
      };
      box.appendChild(b);
    });
    show("fwdSheet", true);
  }
  $("fwdClose").onclick = function () { show("fwdSheet", false); };

  function reloadChat() {
    if (!state.chat) return;
    $("log").innerHTML = "";
    state.lastId = 0;
    state.rendered = {};
    state.pollTok++;
    pollMsgs(0, state.gen, state.pollTok);
  }

  // ---------------------------------------------------------- отправка
  function sendMsg() {
    var t = $("txt").value.trim();
    if (!t || !state.chat || state.busy || !canPostInChat(state.chat)) return;
    state.busy = true;
    var chatId = state.chat.id;
    var payload = { uid: me.uid, chat: chatId, text: t, cid: makeClientId() };
    if (state.reply) payload.reply = state.reply.id;
    var saved = state.reply;
    $("txt").value = "";
    $("txt").style.height = "42px";
    state.reply = null;
    $("replyBar").style.display = "none";
    retryPost("/api/message", payload, 60000, 3).then(function (r) {
      state.busy = false;
      if (!state.chat || state.chat.id !== chatId) return;
      if (!state.rendered[r.id]) {
        addMsg({ id: r.id, ts: r.ts, uid: me.uid, from: me.name, text: t,
                 mine: true, reply: saved ? {
                   id: saved.id, uid: saved.uid, from: saved.from,
                   text: (saved.text || "").slice(0, 120)
                 } : null }, true);
      }
      if (r.id > state.lastId) state.lastId = r.id;
      scrollBottom();
      updateJump();
      markRead();
    }).catch(function (e) {
      state.busy = false;
      if (!state.chat || state.chat.id !== chatId) return;
      if (!$("txt").value.trim()) $("txt").value = t;
      if (saved && !state.reply) {
        state.reply = saved;
        $("replyText").textContent = "ответ " + saved.from + ": " + (saved.text || "").slice(0, 50);
        $("replyBar").style.display = "flex";
      }
      alert(errText(e, "Не отправлено — попробуйте ещё раз"));
    });
  }
  $("send").onclick = function () { askNotify(); sendMsg(); };

  // -------- эмодзи
  var EMOJI = ("😀 😄 😁 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😎 🤔 🤨 😐 "
    + "😴 🥱 😮 😱 😡 😭 😤 🥳 🤗 🤫 😬 🙄 🤯 🥶 🤠 😈 "
    + "❤️ 🧡 💚 💙 💜 🖤 🤍 💔 💯 🔥 ⭐ ✨ 🎉 🎁 👍 👎 "
    + "👌 ✌️ 🤝 🙏 💪 👀 🍕 🍔 ☕ 🍺 🌙 ☀️ ⚡ 🚀 ⚽ 🎵").split(" ");

  var grid = $("emojiGrid");
  EMOJI.forEach(function (ch) {
    var b = document.createElement("button");
    b.type = "button";
    b.textContent = ch;
    b.onclick = function (ev) {
      ev.preventDefault();
      insertAtCursor(ch);
    };
    grid.appendChild(b);
  });

  function insertAtCursor(ch) {
    var t = $("txt");
    var start = t.selectionStart == null ? t.value.length : t.selectionStart;
    var end = t.selectionEnd == null ? t.value.length : t.selectionEnd;
    t.value = t.value.slice(0, start) + ch + t.value.slice(end);
    t.selectionStart = t.selectionEnd = start + ch.length;
    t.focus();
    t.style.height = "42px";
    t.style.height = Math.min(110, t.scrollHeight + 2) + "px";
  }

  $("emojiBtn").onclick = function (ev) {
    ev.preventDefault();
    $("emojiPanel").classList.toggle("on");
  };
  $("txt").addEventListener("focus", function () {
    $("emojiPanel").classList.remove("on");
  });
  $("txt").addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMsg(); }
  });
  $("txt").addEventListener("input", function () {
    this.style.height = "42px";
    this.style.height = Math.min(110, this.scrollHeight + 2) + "px";
  });

  // ---------------------------------------------------------- вложения
  $("attachBtn").onclick = function (ev) {
    ev.preventDefault();
    $("emojiPanel").classList.remove("on");
    show("attachSheet", true);
  };
  $("atClose").onclick = function () { show("attachSheet", false); };
  $("atCamPhoto").onclick = function () { show("attachSheet", false); openCamera("photo", "chat"); };
  $("atCamVideo").onclick = function () { show("attachSheet", false); openCamera("video", "chat"); };
  $("atPhoto").onclick = function () {
    show("attachSheet", false);
    $("filePhoto").click();
  };
  $("atVideo").onclick = function () {
    show("attachSheet", false);
    $("fileVideo").click();
  };
  $("filePhoto").onchange = function () {
    if (this.files && this.files[0]) sendMedia(this.files[0], "image");
    this.value = "";
  };
  $("atFile").onclick = function () {
    show("attachSheet", false);
    $("fileAny").click();
  };
  $("fileAny").onchange = function () {
    if (this.files && this.files[0]) sendMedia(this.files[0], "file");
    this.value = "";
  };
  $("fileVideo").onchange = function () {
    if (this.files && this.files[0]) sendMedia(this.files[0], "video");
    this.value = "";
  };

  function sendMedia(file, kind) {
    if (!state.chat || state.busy || !canPostInChat(state.chat)) return;
    if (kind === "video" && file.size > 6 * 1024 * 1024) {
      alert("Видео больше 6 МБ — выберите короче");
      return;
    }
    if (kind === "file" && file.size > 8 * 1024 * 1024) {
      alert("Файл больше 8 МБ — выберите меньший");
      return;
    }
    state.busy = true;
    var chatId = state.chat.id;
    var mediaCid = makeClientId();
    var reader = new FileReader();
    reader.onload = function (e) {
      var data = e.target.result;

      function upload(payload) {
        req("POST", "/api/media",
            { uid: me.uid, kind: kind, data: payload, name: file.name || "файл" }, 180000)
          .then(function (r) {
            return retryPost("/api/message",
              { uid: me.uid, chat: chatId, text: "", cid: mediaCid,
                media: r.file, kind: kind, fname: r.name || file.name || "файл" },
              60000, 3);
          })
          .then(function () {
            state.busy = false;
            if (state.chat && state.chat.id === chatId) pokeChat();
            else pollChats(0);
          })
          .catch(function (err) {
            state.busy = false;
            alert(errText(err, "Не удалось отправить файл — попробуйте ещё раз"));
          });
      }

      if (kind === "image") {
        var img = new Image();
        img.onload = function () {
          var dataUrl = compressImage(img, 1000, 0.75, 900 * 1024);
          if (!dataUrl) { state.busy = false; alert("Файл не читается"); return; }
          upload(dataUrl);
        };
        img.onerror = function () {
          state.busy = false;
          alert("Не удалось прочитать фото. Если это HEIC — попробуйте выбрать фото через «Настройки → Формат фото: Наиболее совместимый» или сделать скриншот.");
        };
        img.src = data;
      } else {
        upload(data);
      }
    };
    reader.onerror = function () { state.busy = false; alert("Файл не читается"); };
    reader.readAsDataURL(file);
  }

  function uploadMediaData(dataUrl, kind, name) {
    if (!state.chat || state.busy || !canPostInChat(state.chat)) return;
    state.busy = true;
    var chatId = state.chat.id;
    var mediaCid = makeClientId();
    req("POST", "/api/media", { uid: me.uid, kind: kind, data: dataUrl, name: name || "файл" }, 180000)
      .then(function (r) {
        return retryPost("/api/message",
          { uid: me.uid, chat: chatId, text: "", cid: mediaCid,
            media: r.file, kind: kind, fname: r.name || name || "файл" }, 60000, 3);
      })
      .then(function () {
        state.busy = false;
        if (state.chat && state.chat.id === chatId) pokeChat();
        else pollChats(0);
      })
      .catch(function (err) {
        state.busy = false;
        alert(errText(err, "Не удалось отправить файл — попробуйте ещё раз"));
      });
  }

  // ---------- опрос
  $("atPoll").onclick = function () {
    show("attachSheet", false);
    $("pollQ").value = "";
    $("pollOpts").value = "";
    $("pollErr").textContent = "";
    show("mPoll", true);
  };
  $("pollCancel").onclick = function () { show("mPoll", false); };
  $("pollGo").onclick = function () {
    if (!state.chat || state.busy) return;
    var q = $("pollQ").value.trim();
    var opts = $("pollOpts").value.split("\n")
      .map(function (x) { return x.trim(); })
      .filter(function (x) { return x.length > 0; });
    if (!q || opts.length < 2) {
      $("pollErr").textContent = "Нужен вопрос и минимум два варианта";
      return;
    }
    state.busy = true;
    req("POST", "/api/poll",
        { uid: me.uid, chat: state.chat.id, q: q, options: opts })
      .then(function () {
        state.busy = false;
        show("mPoll", false);
        pokeChat();
      })
      .catch(function () {
        state.busy = false;
        $("pollErr").textContent = "Не получилось создать опрос";
      });
  };

  // ---------------------------------------------------------- навигация
  $("btnBack").onclick = function () {
    state.chat = null;
    show("v-chat", false);
  };
  $("btnChatMenu").onclick = function () {
    if (!state.chat) return;
    var c = state.chat;
    var canManage = canManageChat(c);
    var isBot = !!c.bot;
    $("cmWho").textContent = c.title;
    $("cmNames").style.display = c.peer ? "" : "none";
    $("cmMode").style.display = (c.public && canManage) ? "" : "none";
    if (c.public) {
      $("cmMode").textContent = c.post_mode === "admins"
        ? "Писать могут: только админы" : "Писать могут: все";
    }
    $("cmRename").style.display = (!c.peer && !isBot && canManage) ? "" : "none";
    $("cmMembers").style.display = isBot ? "none" : "";
    $("cmInvite").style.display = isBot ? "none" : "";
    $("cmMtChats").style.display = isBot ? "" : "none";
    $("cmDelete").style.display = "";
    $("cmDelete").textContent = isBot ? "Скрыть" : "Удалить чат";
    show("chatMenu", true);
  };
  $("cmMode").onclick = function () {
    if (!state.chat || !state.chat.public || !canManageChat(state.chat)) return;
    var mode = state.chat.post_mode === "admins" ? "all" : "admins";
    show("chatMenu", false);
    req("POST", "/api/chatmode", { uid: me.uid, chat: state.chat.id, mode: mode })
      .then(function (r) {
        if (state.chat) {
          state.chat.post_mode = r.post_mode;
          paintChatHeader(state.chat);
          applyComposer(state.chat);
        }
        pollChats(0);
      }).catch(function () { alert("Не получилось изменить режим"); });
  };
  $("cmRename").onclick = function () {
    if (!state.chat || !canManageChat(state.chat)) return;
    show("chatMenu", false);
    $("ctTitle").value = state.chat.title || "";
    $("ctErr").textContent = "";
    show("mChatTitle", true);
  };
  $("ctCancel").onclick = function () { show("mChatTitle", false); };
  $("ctGo").onclick = function () {
    if (!state.chat || state.busy) return;
    var t = $("ctTitle").value.trim();
    if (!t) { $("ctErr").textContent = "Введите название"; return; }
    state.busy = true;
    req("POST", "/api/chatrename", { uid: me.uid, chat: state.chat.id, title: t })
      .then(function (r) {
        state.busy = false;
        show("mChatTitle", false);
        if (state.chat) {
          state.chat.title = r.title || t;
          $("chatTitle").firstChild.nodeValue = state.chat.title;
          $("cmWho").textContent = state.chat.title;
        }
        pollChats(0);
      }).catch(function (e) {
        state.busy = false;
        $("ctErr").textContent = e && e.err === "only admin" ? "Только для админов" : "Не получилось";
      });
  };
  $("cmDelete").onclick = function () {
    if (!state.chat || state.chat.public) return;
    var cid = state.chat.id;
    if (state.chat.bot) {
      show("chatMenu", false);
      req("POST", "/api/bot/hide", { uid: me.uid }).then(function () {
        state.chat = null;
        state.reply = null;
        show("v-chat", false);
        $("replyBar").style.display = "none";
        pollChats(0);
      }).catch(function () { alert("Не удалось скрыть"); });
      return;
    }
    show("chatMenu", false);
    if (!confirm("Удалить чат? История будет скрыта у вас.")) return;
    req("POST", "/api/chat/delete", { uid: me.uid, chat: cid })
      .then(function () {
        if (state.chat && state.chat.id === cid) {
          state.chat = null;
          state.reply = null;
          show("v-chat", false);
          $("replyBar").style.display = "none";
        }
        pollChats(0);
      }).catch(function () { alert("Не удалось удалить чат"); });
  };
  $("cmNames").onclick = function () {
    if (!state.chat || !state.chat.peer) return;
    show("chatMenu", false);
    var myName = me.name;
    (state.chat.members || []).forEach(function (m) {
      if (m.uid === me.uid) myName = m.name;
    });
    $("nmMe").value = myName;
    $("nmPeer").value = state.chat.peer.name || "";
    $("nmErr").textContent = "";
    show("mNames", true);
  };
  $("nmCancel").onclick = function () { show("mNames", false); };
  $("nmGo").onclick = function () {
    if (!state.chat || !state.chat.peer || state.busy) return;
    var myName = $("nmMe").value.trim();
    var peerName = $("nmPeer").value.trim();
    if (!myName) { $("nmErr").textContent = "Введите ваше имя"; return; }
    state.busy = true;
    req("POST", "/api/chatnames",
        { uid: me.uid, chat: state.chat.id, me: myName, peer: peerName })
      .then(function (r) {
        state.busy = false;
        show("mNames", false);
        if (r.me) {
          me.name = r.me;
          store.set("hc.me", me);
          paintAva($("meAva"), me.name, me.ava);
          paintAva($("setAva"), me.name, me.ava);
        }
        pollChats(0);
        reloadChat();
      }).catch(function (e) {
        state.busy = false;
        $("nmErr").textContent = e && e.err === "only personal"
          ? "Только для личного чата" : "Не получилось сохранить";
      });
  };
  $("cmClose").onclick = function () { show("chatMenu", false); };
  $("cmMembers").onclick = function () {
    show("chatMenu", false);
    showMembers();
  };

  // ---------- чаты MultiTool: удалить (скрыть), восстановить, удалить навсегда
  var mtState = { chats: [], hidden: [], purged: [], mtchat: "" };

  function mtPost(action, data) {
    if (!state.chat || !state.chat.bot) return;
    var body = { uid: me.uid, chat: state.chat.id };
    if (data) Object.keys(data).forEach(function (k) { body[k] = data[k]; });
    req("POST", "/api/bot/" + action, body).then(function (r) {
      if (r && r.ok) {
        mtState.chats = r.chats || [];
        mtState.hidden = r.hidden || [];
        mtState.purged = r.purged || [];
        mtState.mtchat = r.mtchat || "";
        renderMtChats();
        if (state.chat && state.chat.bot) showBotBar(state.chat);
      }
    }).catch(function () { alert("Не удалось"); });
  }

  function renderMtChats() {
    var box = $("mtChatsList");
    box.innerHTML = "";
    function row(c, buttons) {
      var d = document.createElement("div");
      d.className = "fr";
      d.style.cssText = "border:0;padding:6px 0";
      d.innerHTML = '<div class="body"><div class="nm">' + esc(c.title || "Чат") + "</div>" +
        '<div class="cd">' + dm(c.ts || 0) + "</div></div>";
      buttons.forEach(function (b) {
        var bt = document.createElement("button");
        bt.type = "button";
        bt.className = "adm";
        bt.textContent = b.label;
        if (b.color) bt.style.color = b.color;
        bt.onclick = b.fn;
        d.appendChild(bt);
      });
      box.appendChild(d);
    }
    if (!mtState.chats.length && !mtState.hidden.length && !mtState.purged.length) {
      box.innerHTML = '<div class="hint" style="padding:8px 0">Чатов MultiTool на компьютере не нашлось.</div>';
      return;
    }
    if (mtState.chats.length) {
      var h1 = document.createElement("div");
      h1.className = "hint";
      h1.style.cssText = "margin:2px 0 2px";
      h1.textContent = "Чаты в списке";
      box.appendChild(h1);
      mtState.chats.forEach(function (c) {
        row(c, [{ label: "Удалить", fn: function () { mtPost("mt_hide", { mtid: c.id }); } }]);
      });
    }
    if (mtState.hidden.length) {
      var h2 = document.createElement("div");
      h2.className = "hint";
      h2.style.cssText = "margin:8px 0 2px";
      h2.textContent = "Скрытые (на компьютере остались)";
      box.appendChild(h2);
      mtState.hidden.forEach(function (c) {
        row(c, [
          { label: "Восстановить", fn: function () { mtPost("mt_restore", { mtid: c.id }); } },
          { label: "Удалить навсегда", color: "var(--bad)", fn: function () {
            if (confirm("Удалить чат «" + (c.title || "") + "» навсегда из HomeChat? На компьютере чат останется.")) {
              mtPost("mt_purge", { mtid: c.id });
            }
          } }
        ]);
      });
    }
    if (mtState.purged.length) {
      var h3 = document.createElement("div");
      h3.className = "hint";
      h3.style.cssText = "margin:8px 0 2px";
      h3.textContent = "Удалённые навсегда";
      box.appendChild(h3);
      mtState.purged.forEach(function (c) {
        row(c, [{ label: "Восстановить", fn: function () { mtPost("mt_restore", { mtid: c.id }); } }]);
      });
    }
  }

  function openMtChats() {
    if (!state.chat || !state.chat.bot) return;
    req("GET", "/api/bot/mtchats?uid=" + encodeURIComponent(me.uid) +
        "&chat=" + encodeURIComponent(state.chat.id)).then(function (r) {
      mtState.chats = r.chats || [];
      mtState.hidden = r.hidden || [];
      mtState.purged = r.purged || [];
      mtState.mtchat = r.current || "";
      renderMtChats();
      show("mMtChats", true);
    }).catch(function () { alert("Не удалось получить список чатов"); });
  }
  $("cmMtChats").onclick = function () {
    show("chatMenu", false);
    openMtChats();
  };
  $("mtSync").onclick = function () { openMtChats(); };
  $("mtRestoreAll").onclick = function () { mtPost("mt_restore", {}); };
  $("mtPurgeAll").onclick = function () {
    if (!mtState.chats.length && !mtState.hidden.length) return;
    if (!confirm("Удалить навсегда из HomeChat все чаты MultiTool (на компьютере они останутся)?")) return;
    var all = mtState.chats.concat(mtState.hidden).map(function (c) { return c.id; });
    (function step(i) {
      if (i >= all.length) return;
      req("POST", "/api/bot/mt_purge", { uid: me.uid, chat: state.chat.id, mtid: all[i] })
        .then(function (r) {
          if (r && r.ok) {
            mtState.chats = r.chats || [];
            mtState.hidden = r.hidden || [];
            mtState.purged = r.purged || [];
          }
          renderMtChats();
          step(i + 1);
        }).catch(function () { step(i + 1); });
    })(0);
  };
  $("mtClose").onclick = function () { show("mMtChats", false); };
  $("cmInvite").onclick = function () {
    show("chatMenu", false);
    askInvite();
  };
  $("cmBg").onclick = function () {
    show("chatMenu", false);
    show("bgSheet", true);
  };
  $("bgClose").onclick = function () { show("bgSheet", false); };

  // ---------- фон на каждый чат отдельно
  function bgMap() { return store.get("hc.bg", {}); }
  function applyBg(cid) {
    var map = bgMap();
    var log = $("log");
    log.className = "";
    var name = map[cid] || "emerald";
    if (name !== "emerald") log.className = "bg-" + name;
  }
  var bgButtons = document.querySelectorAll("#bgSheet [data-bg]");
  for (var bi = 0; bi < bgButtons.length; bi++) {
    bgButtons[bi].onclick = function () {
      if (!state.chat) return;
      var map = bgMap();
      map[state.chat.id] = this.getAttribute("data-bg");
      store.set("hc.bg", map);
      applyBg(state.chat.id);
      show("bgSheet", false);
    };
  }

  // ---------------------------------------------------------- создание чата
  function openNewChat() {
    $("newTitle").value = "";
    $("newCodes").value = state.friends.map(function (f) { return f.code; }).join(", ");
    $("newPublic").checked = false;
    $("newMode").value = "all";
    $("newCodesWrap").style.display = "block";
    $("newModeWrap").style.display = "none";
    $("newErr").textContent = "";
    show("mNew", true);
  }
  $("btnNew").onclick = openNewChat;
  $("newPublic").onchange = function () {
    var pub = this.checked;
    $("newCodesWrap").style.display = pub ? "none" : "block";
    $("newModeWrap").style.display = pub ? "block" : "none";
  };
  $("newCancel").onclick = function () { show("mNew", false); };
  $("newGo").onclick = function () {
    if (state.busy) return;
    var title = $("newTitle").value.trim();
    var isPub = $("newPublic").checked;
    var codes = isPub ? [] : $("newCodes").value.split(/[\s,]+/).filter(Boolean);
    if (!title) { $("newErr").textContent = "Введите название"; return; }
    state.busy = true;
    $("newGo").disabled = true;
    req("POST", "/api/chat",
        { uid: me.uid, title: title, codes: codes,
          public: isPub, post_mode: $("newMode").value })
      .then(function () {
        state.busy = false;
        $("newGo").disabled = false;
        show("mNew", false);
        pollChats(0);
      })
      .catch(function () {
        state.busy = false;
        $("newGo").disabled = false;
        $("newErr").textContent = "Не получилось";
      });
  };

  // -------- бот MultiTool (ИИ-помощник)
  $("botGo").onclick = function () {
    if (state.busy) return;
    state.busy = true;
    req("POST", "/api/bot/start", { uid: me.uid }).then(function (r) {
      state.busy = false;
      show("mNew", false);
      if (!r || !r.chat) return;
      req("GET", "/api/chats?uid=" + encodeURIComponent(me.uid) + "&since=0").then(function (res) {
        state.chats = res.chats || [];
        state.ver = res.ver || 0;
        renderList();
        var found = null;
        state.chats.forEach(function (x) { if (x.id === r.chat) found = x; });
        if (found) openChat(found);
      }).catch(function () {});
    }).catch(function () {
      state.busy = false;
      $("newErr").textContent = "Не получилось открыть ИИ";
    });
  };

  function saveBotModel() {
    if (!state.chat) return;
    req("POST", "/api/bot/model",
        { uid: me.uid, chat: state.chat.id, model: $("botModel").value,
          effort: $("botEffort").value }).catch(function () {});
  }
  $("botModel").onchange = saveBotModel;
  $("botEffort").onchange = saveBotModel;

  $("botChat").onchange = function () {
    var cid = this.value;
    if (!state.chat || !state.chat.bot) return;
    if (cid === "__new__") {
      this.value = "";
      openNewChat();
      return;
    }
    req("POST", "/api/bot/mtchat",
        { uid: me.uid, chat: state.chat.id, mtchat: cid }).then(function () {
      reloadChat();
    }).catch(function () {
      alert("Не удалось выбрать чат");
    });
  };

  // ---------------------------------------------------------- приглашение
  function askInvite() {
    $("invCode").value = "";
    $("invErr").textContent = "";
    show("mInvite", true);
  }
  $("invCancel").onclick = function () { show("mInvite", false); };
  $("invGo").onclick = function () {
    var code = $("invCode").value.trim();
    if (!code || !state.chat || state.busy) return;
    state.busy = true;
    req("POST", "/api/invite", { uid: me.uid, chat: state.chat.id, code: code })
      .then(function () {
        state.busy = false;
        show("mInvite", false);
        pollChats(0);
      })
      .catch(function (e) {
        state.busy = false;
        var t = e && e.err;
        $("invErr").textContent =
          t === "no such code" ? "Код не найден" :
          t === "already member" ? "Уже в чате" : "Ошибка";
      });
  };

  // ---------------------------------------------------------- участники
  function isAdmin(uid) {
    var c = state.chat || {};
    var list = c.admins || [];
    return list.indexOf(uid) >= 0 || uid === c.creator;
  }

  var memberRenameTarget = null;

  function showMembers() {
    if (!state.chat) return;
    var isPersonal = !!state.chat.peer;
    var canManage = canManageChat(state.chat);
    var html = "";
    (state.chat.members || []).forEach(function (m) {
      var admin = !isPersonal && isAdmin(m.uid);
      var btns = "";
      if (canManage && !isPersonal && m.uid !== me.uid && m.uid !== state.chat.creator) {
        btns += '<button class="adm" data-t="' + esc(m.uid) + '" data-a="' +
          (admin ? "remove" : "add") + '" title="' +
          (admin ? "Снять админа" : "Сделать админом") + '">' +
          (admin ? "Снять" : "Админ") + "</button>";
      }
      if (canManage) {
        btns += '<button class="adm" data-rn="' + esc(m.uid) + '" data-nm="' +
          esc(m.name) + '">Имя</button>';
      }
      html += '<div class="fr" style="border:0;padding:8px 0">' +
        avatarHtml(m.name, "sm", m.ava) +
        '<div class="body"><div class="nm">' + esc(m.name) +
        (m.uid === me.uid ? " <span style='color:var(--muted)'>(вы)</span>" : "") +
        (admin ? " <span class='cd'>· админ</span>" : "") +
        '</div><div class="cd">' + esc(m.code) + "</div></div>" + btns + "</div>";
    });
    if (canManage) {
      html += '<div class="hint" style="margin-top:6px">' +
        "Вы админ: можете менять название чата (в группах), имена участников, удалять чужие сообщения и назначать/снимать других админов. Создателя снять нельзя.";
      html += "</div>";
    }
    $("memList").innerHTML = html;
    show("mMembers", true);

    var btns = $("memList").querySelectorAll(".adm[data-a]");
    for (var i = 0; i < btns.length; i++) {
      btns[i].onclick = function (ev) {
        ev.stopPropagation();
        var target = this.getAttribute("data-t");
        var action = this.getAttribute("data-a");
        this.disabled = true;
        req("POST", "/api/admin",
            { uid: me.uid, chat: state.chat.id, target: target, action: action })
          .then(function (r) {
            state.chat.admins = r.admins || [];
            showMembers();
          })
          .catch(function (e) {
            alert(e && (e.err === "only admin" || e.err === "only creator")
                  ? "Менять админов может только админ чата"
                  : e && e.err === "creator stays admin" ? "Создателя снять нельзя"
                  : e && e.err === "not a member" ? "Пользователь не найден в чате"
                  : e && e.err === "already admin" ? "Уже админ"
                  : e && e.err === "not admin" ? "Пользователь не админ"
                  : "Не получилось");
          });
      };
    }
    var rnBtns = $("memList").querySelectorAll(".adm[data-rn]");
    for (var j = 0; j < rnBtns.length; j++) {
      rnBtns[j].onclick = function (ev) {
        ev.stopPropagation();
        memberRenameTarget = this.getAttribute("data-rn");
        $("mnName").value = this.getAttribute("data-nm") || "";
        $("mnErr").textContent = "";
        show("mMemberName", true);
      };
    }
  }
  $("memClose").onclick = function () { show("mMembers", false); };
  $("memInvite").onclick = function () { show("mMembers", false); askInvite(); };
  $("mnCancel").onclick = function () { show("mMemberName", false); };
  $("mnGo").onclick = function () {
    if (!memberRenameTarget || !state.chat || state.busy) return;
    var nm = $("mnName").value.trim();
    if (!nm) { $("mnErr").textContent = "Введите имя"; return; }
    state.busy = true;
    req("POST", "/api/chatmembername",
        { uid: me.uid, chat: state.chat.id, target: memberRenameTarget, name: nm })
      .then(function (r) {
        state.busy = false;
        show("mMemberName", false);
        if (r.uid === me.uid && r.name) {
          me.name = r.name;
          store.set("hc.me", me);
          paintAva($("meAva"), me.name, me.ava);
          paintAva($("setAva"), me.name, me.ava);
        }
        (state.chat.members || []).forEach(function (x) {
          if (x.uid === r.uid) x.name = r.name;
        });
        if (state.chat.peer && state.chat.peer.uid === r.uid) {
          state.chat.peer.name = r.name;
          state.chat.title = r.name;
          $("chatTitle").firstChild.nodeValue = r.name;
        }
        showMembers();
        pollChats(0);
        reloadChat();
      }).catch(function (e) {
        state.busy = false;
        $("mnErr").textContent = e && e.err === "only admin"
          ? "Только для админов" : "Не получилось сохранить";
      });
  };

  // ---------------------------------------------------------- друзья
  function loadFriends() {
    req("GET", "/api/friends?uid=" + encodeURIComponent(me.uid)).then(function (r) {
      state.friends = r.friends || [];
      renderFriends();
      $("myCode2").textContent = "код " + me.code;
    }).catch(function () {});
  }

  function renderFriends() {
    var box = $("frList");
    box.innerHTML = "";
    var q = (state.frQ || "").trim().toLowerCase();
    var list = state.friends.filter(function (f) {
      return !q || String(f.name || "").toLowerCase().indexOf(q) >= 0 ||
        String(f.code || "").toLowerCase().indexOf(q) >= 0;
    });
    if (!state.friends.length && !(q && state.frFound.length)) {
      box.innerHTML = '<div class="hint" style="text-align:center;padding:20px">' +
        "Пока пусто. Введите код друга.</div>";
      return;
    }
    list.forEach(function (f) {
      var el = document.createElement("div");
      el.className = "fr";
      var fst = presenceText(f);
      el.innerHTML = avatarHtml(f.name) +
        '<div class="body"><div class="nm">' + esc(f.name) + "</div>" +
        '<div class="cd">' + esc(f.code) + (fst ? " · " + esc(fst) : "") + "</div></div>" +
        '<button class="del">Убрать</button>';
      el.querySelector(".body").onclick = function () { openDirect(f); };
      el.querySelector(".del").onclick = function (ev) {
        ev.stopPropagation();
        req("POST", "/api/unfriend", { uid: me.uid, target: f.uid })
          .then(loadFriends).catch(function () {});
      };
      box.appendChild(el);
    });
    if (q && state.frFound && state.frFound.length) {
      var found = state.frFound.filter(function (u) {
        return !state.friends.some(function (f) { return f.uid === u.uid; });
      });
      if (found.length) {
        var hdr = document.createElement("div");
        hdr.className = "hint";
        hdr.style.cssText = "padding:10px 12px 4px";
        hdr.textContent = "Найдены по коду и имени";
        box.appendChild(hdr);
        found.forEach(function (u) { box.appendChild(userRow(u)); });
      }
    }
    if (q && !list.length && !(state.frFound && state.frFound.length)) {
      var hint = document.createElement("div");
      hint.className = "hint";
      hint.style.cssText = "text-align:center;padding:20px";
      hint.textContent = "Никого не нашли. Проверьте код.";
      box.appendChild(hint);
    }
  }

  function openDirect(f) {
    var found = null;
    state.chats.forEach(function (c) {
      var ms = c.members || [];
      if (ms.length === 2 && ms.some(function (m) { return m.uid === f.uid; })) found = c;
    });
    if (found) { show("v-friends", false); openChat(found); return; }
    req("POST", "/api/chat", { uid: me.uid, title: f.name, codes: [f.code] })
      .then(function (r) {
        show("v-friends", false);
        pollChats(0);
        openChat({ id: r.id, title: f.name, members: [
          { uid: me.uid, name: me.name, code: me.code },
          { uid: f.uid, name: f.name, code: f.code }
        ], unread: 0, last: null });
      })
      .catch(function () { alert("Не удалось открыть чат"); });
  }

  $("btnFriends").onclick = function () {
    $("frSearch").value = "";
    state.frQ = "";
    state.frFound = [];
    loadFriends();
    show("v-friends", true);
  };
  $("btnBackF").onclick = function () { show("v-friends", false); };
  var frTimer = null;
  $("frSearch").addEventListener("input", function () {
    state.frQ = this.value || "";
    renderFriends();
    clearTimeout(frTimer);
    var q = (state.frQ || "").trim();
    if (!q) { state.frFound = []; renderFriends(); return; }
    frTimer = setTimeout(function () {
      req("GET", "/api/search?uid=" + encodeURIComponent(me.uid) + "&q=" + encodeURIComponent(q))
        .then(function (r) {
          if ((state.frQ || "").trim() !== q) return;
          state.frFound = (r && r.users) || [];
          renderFriends();
        }).catch(function () {});
    }, 250);
  });
  $("frAdd").onclick = function () {
    var code = $("frCode").value.trim();
    if (!code) return;
    $("frErr").textContent = "";
    req("POST", "/api/friend", { uid: me.uid, code: code }).then(function () {
      $("frCode").value = "";
      loadFriends();
    }).catch(function (e) {
      var t = e && e.err;
      $("frErr").textContent =
        t === "no such code" ? "Код не найден" :
        t === "already friend" ? "Уже в друзьях" :
        t === "this is you" ? "Это ваш код" : "Ошибка";
    });
  };

  // ---------------------------------------------------------- статусы
  function loadStatuses() {
    if (!me || !me.uid) return;
    req("GET", "/api/statuses?uid=" + encodeURIComponent(me.uid)).then(function (r) {
      state.statuses = r.statuses || [];
      renderStatuses();
    }).catch(function () {});
  }

  function renderStatuses() {
    var box = $("statusRow");
    box.innerHTML = "";
    var add = document.createElement("div");
    add.className = "st";
    add.innerHTML = '<div class="ring" style="background:var(--line)">' +
      '<div class="thumb" style="background:none;font-size:24px">＋</div></div>' +
      '<div class="nm">Статус</div>';
    add.onclick = openStatusEditor;
    box.appendChild(add);

    var seen = store.get("hc.seenStatuses", {});
    state.statuses.forEach(function (s) {
      var el = document.createElement("div");
      el.className = "st";
      var cls = seen[s.id] ? "ring seen" : "ring";
      var th = "";
      if (s.kind === "video") {
        th = '<div class="thumb" style="background:none;font-size:22px">▶</div>';
      } else if (s.kind === "text" || !s.url) {
        th = '<div class="thumb" style="background:none;font-size:18px">Aa</div>';
      } else {
        th = '<div class="thumb" style="background-image:url(' +
          "'" + absUrl(s.url) + "'" + ')"></div>';
      }
      el.innerHTML = '<div class="' + cls + '">' + th + '</div>' +
        '<div class="nm">' + esc(s.mine ? "Вы" : s.name) + "</div>";
      el.onclick = function () {
        seen[s.id] = 1;
        store.set("hc.seenStatuses", seen);
        renderStatuses();
        showStatus(s);
      };
      box.appendChild(el);
    });
  }

  var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var camStream = null;
  var camMode = "photo";
  var camTarget = "status";
  var camRecorder = null;
  var camChunks = [];
  var camCancel = false;

  function stopCamera() {
    if (camRecorder) {
      camCancel = true;
      try { if (camRecorder.state !== "inactive") camRecorder.stop(); } catch (e) {}
      camRecorder = null;
    }
    camChunks = [];
    if (camStream) {
      try {
        camStream.getTracks().forEach(function (t) { t.stop(); });
      } catch (e) {}
      camStream = null;
    }
    var v = $("camVideo");
    if (v) {
      try { v.pause(); } catch (e) {}
      v.srcObject = null;
    }
    var rb = $("camRec");
    if (rb) { rb.classList.remove("rec"); rb.textContent = "● Записать"; }
    show("camModal", false);
    var er = $("camErr");
    if (er) { er.textContent = ""; er.classList.remove("on"); }
  }

  function camError(msg) {
    var er = $("camErr");
    er.textContent = msg;
    er.classList.add("on");
  }

  function openCamera(mode, target) {
    camMode = mode || "photo";
    camTarget = target || "status";
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert("Камера в браузере доступна только по HTTPS или на localhost. Откройте https://homechat-lev.loca.lt");
      return;
    }
    stopCamera();
    show("camModal", true);
    $("camTitle").textContent = camMode === "video" ? "Запись видео с камеры" : "Снимок с камеры";
    $("camShot").style.display = camMode === "video" ? "none" : "inline-block";
    $("camRec").style.display = camMode === "video" ? "inline-block" : "none";
    navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: camMode === "video"
    }).then(function (stream) {
      camStream = stream;
      var v = $("camVideo");
      v.srcObject = stream;
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    }).catch(function (err) {
      var name = err && err.name;
      var msg = "Не удалось включить камеру";
      if (name === "NotAllowedError" || name === "SecurityError") {
        msg = "Разрешите доступ к камере в настройках браузера и попробуйте снова";
      } else if (name === "NotFoundError" || name === "OverconstrainedError") {
        msg = "Камера не найдена";
      } else if (name === "NotReadableError") {
        msg = "Камера занята другим приложением";
      }
      camError(msg);
    });
  }

  $("camClose").onclick = stopCamera;
  $("camStop").onclick = stopCamera;
  $("camShot").onclick = function () {
    var v = $("camVideo");
    if (!v.videoWidth || !v.videoHeight) {
      camError("Камера ещё не готова — подождите секунду");
      return;
    }
    var max = 900;
    var w = v.videoWidth, h = v.videoHeight;
    if (w > max || h > max) {
      var k = Math.min(max / w, max / h);
      w = Math.round(w * k);
      h = Math.round(h * k);
    }
    var cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    var ctx = cv.getContext("2d");
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(v, 0, 0, w, h);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    var dataUrl = compressImage(cv, 900, 0.72, 600 * 1024);
    if (!dataUrl) { camError("Не удалось сделать снимок"); return; }
    processImageData(dataUrl);
  };
  $("camRec").onclick = function () {
    var rb = $("camRec");
    if (camRecorder && camRecorder.state === "recording") {
      camCancel = false;
      try { camRecorder.stop(); } catch (e) { camRecorder = null; }
      rb.classList.remove("rec");
      rb.textContent = "● Записать";
      return;
    }
    if (!window.MediaRecorder || !camStream) {
      camError("Запись видео не поддерживается этим браузером");
      return;
    }
    var types = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
    var mt = "";
    for (var i = 0; i < types.length; i++) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(types[i])) { mt = types[i]; break; }
    }
    var rec = null;
    try {
      rec = mt ? new MediaRecorder(camStream, { mimeType: mt }) : new MediaRecorder(camStream);
    } catch (e) {
      camError("Не удалось начать запись");
      return;
    }
    camRecorder = rec;
    camChunks = [];
    camCancel = false;
    rec.ondataavailable = function (e) { if (e.data && e.data.size > 0) camChunks.push(e.data); };
    rec.onstop = function () {
      var chunks = camChunks;
      camChunks = [];
      if (camRecorder === rec) camRecorder = null;
      if (camCancel) return;
      var mime = rec.mimeType || mt || "video/webm";
      var blob = new Blob(chunks, { type: mime });
      if (!blob.size) { camError("Запись пустая"); return; }
      if (blob.size > 6 * 1024 * 1024) { camError("Видео больше 6 МБ — запишите короче"); return; }
      var reader = new FileReader();
      reader.onload = function (ev) {
        var durl = ev.target.result;
        if (camTarget === "chat") {
          stopCamera();
          uploadMediaData(durl, "video", mime.indexOf("mp4") >= 0 ? "video.mp4" : "video.webm");
        } else {
          processVideoData(durl);
        }
      };
      reader.onerror = function () { camError("Не удалось прочитать запись"); };
      reader.readAsDataURL(blob);
    };
    rec.start();
    rb.classList.add("rec");
    rb.textContent = "■ Стоп";
  };

  function processImageData(dataUrl) {
    stopCamera();
    if (camTarget === "chat") {
      uploadMediaData(dataUrl, "image", "photo.jpg");
    } else {
      state.stData = dataUrl;
      state.stKind = "image";
      state.stCid = null;
      $("stVid").style.display = "none";
      $("stVid").removeAttribute("src");
      $("stImg").src = dataUrl;
      $("stImg").style.display = "block";
      $("stPick").style.display = "none";
    }
  }

  function processVideoData(dataUrl) {
    stopCamera();
    state.stData = dataUrl;
    state.stKind = "video";
    state.stCid = null;
    $("stImg").style.display = "none";
    $("stImg").removeAttribute("src");
    $("stVid").src = dataUrl;
    $("stVid").style.display = "block";
    $("stPick").style.display = "none";
  }
  window.addEventListener("pagehide", stopCamera);

  function openStatusEditor() {
    stopCamera();
    state.stData = null;
    state.stKind = "image";
    state.stCid = null;
    $("stImg").style.display = "none";
    $("stImg").removeAttribute("src");
    $("stVid").style.display = "none";
    $("stVid").removeAttribute("src");
    $("stPick").style.display = "flex";
    $("stCamera").style.display = isIOS ? "none" : "inline-block";
    $("stVideoCam").style.display = isIOS ? "none" : "inline-block";
    $("stCap").value = "";
    $("stCount").textContent = "0/200";
    show("stEditor", true);
  }
  $("stCancel").onclick = function () { stopCamera(); show("stEditor", false); };
  $("stPick").onclick = function () { $("stFile").click(); };
  $("stCamera").onclick = function (ev) {
    ev.stopPropagation();
    openCamera("photo", "status");
  };
  $("stVideoCam").onclick = function (ev) {
    ev.stopPropagation();
    openCamera("video", "status");
  };
  $("stVideoPick").onclick = function (ev) {
    ev.stopPropagation();
    $("stFileVid").click();
  };
  $("stFileVid").onchange = function () {
    var f = this.files && this.files[0];
    this.value = "";
    if (!f) return;
    if (f.size > 2500000) { alert("Видео больше 2,5 МБ — выберите короче"); return; }
    var reader = new FileReader();
    reader.onload = function (e) { processVideoData(e.target.result); };
    reader.onerror = function () { alert("Файл не читается"); };
    reader.readAsDataURL(f);
  };
  $("stFile").onchange = function () {
    var f = this.files && this.files[0];
    this.value = "";
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function (e) {
      var img = new Image();
      img.onload = function () {
        var dataUrl = compressImage(img, 900, 0.72, 600 * 1024);
        if (!dataUrl) { alert("Фото не читается"); return; }
        state.stData = dataUrl;
        state.stKind = "image";
        state.stCid = null;
        $("stVid").style.display = "none";
        $("stVid").removeAttribute("src");
        $("stImg").src = state.stData;
        $("stImg").style.display = "block";
        $("stPick").style.display = "none";
      };
      img.onerror = function () {
        alert("Не удалось прочитать фото. Если это HEIC — попробуйте выбрать фото через «Настройки → Формат фото: Наиболее совместимый» или сделать скриншот.");
      };
      img.src = e.target.result;
    };
    reader.onerror = function () { alert("Файл не читается"); };
    reader.readAsDataURL(f);
  };
  $("stCap").addEventListener("input", function () {
    $("stCount").textContent = this.value.length + "/200";
  });
  $("stPublish").onclick = function () {
    var cap = $("stCap").value.trim();
    if (!state.stData && !cap) { alert("Выберите фото/видео или напишите подпись"); return; }
    if (state.busy) return;
    state.busy = true;
    $("stPublish").disabled = true;
    if (!state.stCid) state.stCid = makeClientId();
    retryPost("/api/status",
        { uid: me.uid, image: state.stData || "", caption: cap, cid: state.stCid },
        180000, 3)
      .then(function () {
        state.busy = false;
        state.stCid = null;
        $("stPublish").disabled = false;
        stopCamera();
        show("stEditor", false);
        loadStatuses();
      })
      .catch(function (err) {
        state.busy = false;
        $("stPublish").disabled = false;
        alert(errText(err, "Не удалось опубликовать — попробуйте ещё раз"));
      });
  };

  var stTimer = null;
  function showStatus(s) {
    state.stViewItem = s;
    paintAva($("stAva"), s.name);
    $("stName").textContent = s.name;
    var hoursLeft = Math.max(0, Math.round((s.left || 0) / 3600));
    $("stTime").textContent = day(s.ts) + " · исчезнет через " + hoursLeft + " ч";
    var sv = $("stShowVid");
    if (s.kind === "video" && s.url) {
      $("stShowImg").style.display = "none";
      $("stShowImg").removeAttribute("src");
      sv.src = absUrl(s.url);
      sv.style.display = "block";
      try { var pp = sv.play(); if (pp && pp.catch) pp.catch(function () {}); } catch (e) {}
    } else if (s.url && s.kind !== "text") {
      try { sv.pause(); } catch (e) {}
      sv.style.display = "none";
      sv.removeAttribute("src");
      $("stShowImg").style.display = "block";
      $("stShowImg").src = absUrl(s.url);
    } else {
      try { sv.pause(); } catch (e) {}
      sv.style.display = "none";
      sv.removeAttribute("src");
      $("stShowImg").style.display = "none";
      $("stShowImg").removeAttribute("src");
    }
    $("stCapText").textContent = s.caption || "";
    $("stDel").style.display = s.mine ? "flex" : "none";
    $("stLike").textContent = "❤ " + (s.likes || 0);
    $("stLike").style.opacity = s.liked ? "1" : "0.75";
    $("stLike").onclick = function () {
      req("POST", "/api/status/like", { uid: me.uid, id: s.id })
        .then(function (r) {
          s.likes = r.likes;
          s.liked = r.liked;
          $("stLike").textContent = "❤ " + r.likes;
          $("stLike").style.opacity = r.liked ? "1" : "0.75";
          loadStatuses();
        })
        .catch(function () {});
    };
    show("stView", true);
    clearTimeout(stTimer);
    stTimer = setTimeout(function () { show("stView", false); }, 7000);
  }
  $("stClose").onclick = function () {
    clearTimeout(stTimer);
    try { $("stShowVid").pause(); } catch (e) {}
    show("stView", false);
  };
  $("stDel").onclick = function () {
    var s = state.stViewItem;
    if (!s) return;
    req("POST", "/api/status/delete", { uid: me.uid, id: s.id }).then(function () {
      show("stView", false);
      loadStatuses();
    }).catch(function () {});
  };

  // ---------------------------------------------------------- настройки
  function openSettings() {
    $("setName").value = me.name;
    paintAva($("setAva"), me.name, me.ava);
    $("setCode").textContent = me.code;
    $("setSrv").value = (BASE || location.origin || "").replace(/^https?:\/\//, "");
    $("setInfo").textContent = "";
    if ($("setBotWrap")) $("setBotWrap").style.display = state.botHidden ? "block" : "none";
    var rl = document.getElementById("setRegLink");
    if (rl) rl.textContent = (state.regLink || "").replace(/^https?:\/\//, "");
    req("GET", "/api/info").then(function (r) {
      state.regLink = r.public ? (r.public + "/register") : (r.reg || state.regLink);
      if (rl) rl.textContent = (state.regLink || "").replace(/^https?:\/\//, "");
      if ($("setPub")) $("setPub").value = r.public || "";
      $("setInfo").textContent = "HomeChat " + (r.version || "2.17.9") +
        " · пользователей: " + r.users + " · чатов: " + r.chats;
    }).catch(function () {});
    refreshNotifUi();
    if ("Notification" in window && Notification.permission === "granted") initPush();
    show("v-settings", true);
  }
  $("btnSettings").onclick = openSettings;
  $("notifOn").onclick = function () {
    setNotifMsg("Запрашиваю разрешение...");
    if ("Notification" in window && Notification.permission === "granted") {
      initPush().then(function () {
        if (pushInfo.ok) setNotifMsg("Push-подписка сохранена на сервере (устройств: " + pushInfo.count + ").");
        else setNotifMsg("Push не подключён: " + (pushInfo.err || "не удалось подписаться"));
      });
    } else {
      askNotify();
      refreshNotifUi();
    }
  };
  $("notifTest").onclick = function () {
    try {
      if (!("Notification" in window)) {
        setNotifMsg("Браузер не поддерживает уведомления");
        return;
      }
      if (Notification.permission === "denied") {
        setNotifMsg("Уведомления запрещены в настройках браузера для этого сайта");
        return;
      }
      if (Notification.permission !== "granted") {
        askNotify();
        setNotifMsg("Сначала нажмите «Включить уведомления» и разрешите их");
        return;
      }
      setNotifMsg("Отправляю тестовое уведомление...");
      var localTest = function () {
        notifyMsg({ id: "test", title: "HomeChat", last: { from: "Проверка", text: "Уведомления работают" } });
      };
      initPush().then(function () {
        return req("POST", "/api/push/test", { uid: me.uid }).then(function (r) {
          var sent = (r && r.sent) || 0;
          if (sent > 0) {
            setNotifMsg("Push отправлен на устройств: " + sent + ". Если уведомление не появилось — проверьте разрешения браузера и системы.");
          } else if (pushInfo.ok) {
            localTest();
            setNotifMsg("Push-подписка есть, но сервер не смог отправить push — показано локальное уведомление.");
          } else {
            localTest();
            setNotifMsg("Push не подключён (" + (pushInfo.err || "нет подписки") + ") — показано локальное уведомление.");
          }
        });
      }).catch(function (e) {
        localTest();
        setNotifMsg("Не удалось проверить push: " + pushErrText(e) + ". Показано локальное уведомление.");
      });
    } catch (e) {
      setNotifMsg("Ошибка: " + pushErrText(e));
    }
  };
  $("setShowBot").onclick = function () {
    req("POST", "/api/bot/show", { uid: me.uid }).then(function () {
      state.botHidden = false;
      $("setBotWrap").style.display = "none";
      pollChats(0);
    }).catch(function () {});
  };
  $("setPubSave").onclick = function () {
    var u = $("setPub").value.trim();
    req("POST", "/api/public_url", { uid: me.uid, url: u }).then(function (r) {
      if (r && r.ok) {
        state.regLink = r.url ? (r.url + "/register") : "";
        if ($("setRegLink")) $("setRegLink").textContent = (state.regLink || "").replace(/^https?:\/\//, "");
        if ($("regLinkHint")) $("regLinkHint").textContent = (state.regLink || "").replace(/^https?:\/\//, "");
        alert("Сохранено");
      } else {
        alert("Неверный адрес");
      }
    }).catch(function () { alert("Не удалось сохранить"); });
  };
  $("setBack").onclick = function () { show("v-settings", false); };
  $("thNight").onclick = function () { applyTheme("night"); };
  $("thDay").onclick = function () { applyTheme("day"); };
  $("setSave").onclick = function () {
    var n = $("setName").value.trim();
    if (!n || state.busy) return;
    state.busy = true;
    req("POST", "/api/rename", { uid: me.uid, name: n }).then(function () {
      state.busy = false;
      me.name = n;
      store.set("hc.me", me);
      paintAva($("setAva"), n, me.ava);
      paintAva($("meAva"), n, me.ava);
      pollChats(0);
    }).catch(function () { state.busy = false; });
  };
  $("setAvaPick").onclick = function () { $("fileAva").click(); };
  $("fileAva").onchange = function () {
    var f = this.files && this.files[0];
    this.value = "";
    if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      var img = new Image();
      img.onload = function () {
        var size = 256;
        var cv = document.createElement("canvas");
        cv.width = size;
        cv.height = size;
        var ctx = cv.getContext("2d");
        var s = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
        var data = cv.toDataURL("image/jpeg", 0.85);
        state.busy = true;
        req("POST", "/api/avatar", { uid: me.uid, data: data }, 90000).then(function (r) {
          state.busy = false;
          me.ava = r.ava || "";
          store.set("hc.me", me);
          paintAva($("setAva"), me.name, me.ava);
          paintAva($("meAva"), me.name, me.ava);
          pollChats(0);
        }).catch(function () { state.busy = false; });
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(f);
  };
  $("setAvaDel").onclick = function () {
    req("POST", "/api/avatar", { uid: me.uid, data: "" }).then(function () {
      me.ava = "";
      store.set("hc.me", me);
      paintAva($("setAva"), me.name);
      paintAva($("meAva"), me.name);
      pollChats(0);
    }).catch(function () {});
  };
  $("setSrvSave").onclick = function () {
    var raw = $("setSrv").value.trim();
    if (!raw) return;
    var scheme = "";
    if (/^https:\/\//i.test(raw)) scheme = "https://";
    else if (/^http:\/\//i.test(raw)) scheme = "http://";
    var h = raw.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    if (!h) return;
    if (!scheme) {
      var isLocal = /^(\d{1,3}\.){3}\d{1,3}(:\d+)?$/.test(h) ||
                    /^localhost(:\d+)?$/i.test(h);
      scheme = isLocal ? "http://" : "https://";
    }
    var base = scheme + h;
    try { localStorage.setItem("hc.base", base); } catch (e) {}
    if (location.protocol === "file:") { location.reload(); return; }
    var q = "?uid=" + encodeURIComponent(me.uid) +
            "&code=" + encodeURIComponent(me.code) +
            "&name=" + encodeURIComponent(me.name) +
            "&ava=" + encodeURIComponent(me.ava || "");
    location.href = base + "/" + q;
  };
  $("setReset").onclick = function () {
    try {
      localStorage.removeItem("hc.me");
      localStorage.removeItem("hc.base");
      localStorage.removeItem("hc.seenStatuses");
      localStorage.removeItem("hc.servers");
      if (navigator.clearAppBadge) navigator.clearAppBadge().catch(function () {});
    } catch (e) {}
    location.reload();
  };

  $("btnRefreshList").onclick = function () { pollChats(0); loadFriends(); loadStatuses(); loadInfo(); };
  $("btnRefreshChat").onclick = function () { reloadChat(); };
  $("chatSearch").addEventListener("input", function () {
    state.q = this.value || "";
    renderList();
    searchPeople(state.q);
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js?v=11").catch(function () {});
    });
    navigator.serviceWorker.addEventListener("message", function (ev) {
      var d = ev.data || {};
      if (d.type === "open-chat" && d.chat) {
        var found = null;
        state.chats.forEach(function (c) { if (c.id === d.chat) found = c; });
        if (found) {
          show("v-settings", false);
          show("v-friends", false);
          openChat(found);
        }
      }
    });
  }

  var rh = document.getElementById("regLinkHint");
  if (rh) rh.textContent = (BASE || location.origin || "").replace(/^https?:\/\//, "") + "/register";
  if (location.pathname === "/register") {
    var rn = document.getElementById("regName");
    if (rn) rn.focus();
  }
  boot();
})();
