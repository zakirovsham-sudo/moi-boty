"use strict";
/* «Мои боты · демо» — Telegram Mini App владельца. Только показывает снимок, который бот положил в адрес кнопки
   (после «#», хостинг его не видит), и передаёт боту команды через Telegram.WebApp.sendData:
   {"c":"close","b":<система>,"t":<сделка>}, {"c":"pause","b":<система>}, {"c":"refresh"}.
   Ничего не закрывает сама: бот проверяет сделку по данным Freqtrade и спрашивает «Да, закрыть» в чате.
   Запросов в сеть нет; данные выводятся только через textContent. Только демо-счёт. */

// Адрес читаем первым делом, до telegram-web-app.js: Telegram дописывает в «#» свои параметры.
var RAW_HASH = (function () { try { return String(window.location.hash || ""); } catch (e) { return ""; } })();

(function () {
  var NBSP = " ";
  var STATES = { 0: ["работает", ""], 1: ["пауза входов", "pause"], 2: ["остановлена", "bad"], 3: ["не отвечает", "bad"], 4: ["пауза по лимиту", "pause"] };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  function $(id) { return document.getElementById(id); }

  function hashParam(hash, key) {
    var parts = hash.replace(/^#/, "").split("&");
    for (var i = 0; i < parts.length; i++) {
      var k = parts[i].split("=")[0];
      if (k === key) return parts[i].slice(k.length + 1);
    }
    return null;
  }

  function b64urlToBytes(s) {
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function decode(s) {
    if (!s || !/^[A-Za-z0-9_-]+$/.test(s)) return Promise.reject(new Error("нет данных"));
    if (typeof DecompressionStream === "undefined") return Promise.reject(new Error("старый браузер"));
    var stream = new Blob([b64urlToBytes(s)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Response(stream).text().then(function (t) { return JSON.parse(t); });
  }

  // ---------- числа по-русски ----------
  function group(intText) { return intText.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP); }
  function fixed(x, n) {
    var p = Math.abs(x).toFixed(n).split(".");
    return group(p[0]) + (p[1] ? "," + p[1] : "");
  }
  function sign(x) { return x > 0 ? "+" : x < 0 ? "−" : ""; }
  function money(x) { if (x === null || x === undefined || isNaN(x)) return "—"; return sign(x) + fixed(x, 2); }
  function pct(x) { if (x === null || x === undefined || isNaN(x)) return ""; return sign(x) + fixed(x, 1) + "%"; }
  function price(x) {
    if (x === null || x === undefined || isNaN(x)) return "—";
    var a = Math.abs(x);
    if (a >= 1000) return fixed(x, 2);
    var s = a >= 1 ? a.toFixed(4) : a >= 0.001 ? a.toFixed(6) : a.toPrecision(4);
    if (s.indexOf("e") < 0 && s.indexOf(".") >= 0) s = s.replace(/0+$/, "").replace(/\.$/, "");
    return (x < 0 ? "−" : "") + s.replace(".", ",");
  }
  function tone(x) { return x > 0 ? "gain" : x < 0 ? "loss" : ""; }
  function hhmm(sec) {
    var d = new Date(sec * 1000);
    return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }
  function dayTime(min) {
    if (!min) return "";
    var d = new Date(min * 60000);
    return ("0" + d.getDate()).slice(-2) + "." + ("0" + (d.getMonth() + 1)).slice(-2) + " " + hhmm(min * 60);
  }
  function duration(min) {
    if (!min) return "";
    if (min < 120) return min + " мин";
    if (min < 72 * 60) return Math.round(min / 60) + " ч";
    return Math.round(min / 1440) + " дн";
  }

  // История закрытых сделок системы: открывается кнопкой в карточке системы.
  function historyList(s) {
    var box = el("div", "hist");
    if (!s.hist.length) {
      box.appendChild(el("p", "hist-note", "История не поместилась в кнопку бота. Нажмите «Обновить» и откройте приложение снова."));
      return box;
    }
    var sum = 0, plus = 0;
    s.hist.forEach(function (h) { sum += h.res; if (h.res > 0) plus += 1; });
    var head = el("p", "hist-note");
    head.appendChild(document.createTextNode((s.hist.length < s.closedN ? "Последние " + s.hist.length + " из " + s.closedN : "Все " + s.hist.length) +
      ": итог "));
    head.appendChild(el("b", tone(sum), money(sum) + " USDT"));
    head.appendChild(document.createTextNode(", в плюсе " + plus + " из " + s.hist.length + "."));
    box.appendChild(head);
    s.hist.forEach(function (h) {
      var row = el("div", "hrow");
      var left = el("div", "hl");
      var title = el("div", "ht");
      title.appendChild(el("b", "", h.coin));
      title.appendChild(el("span", "", (h.short ? "шорт" : "лонг") + (h.lev > 1 ? " " + h.lev + "×" : "")));
      left.appendChild(title);
      left.appendChild(el("small", "", [dayTime(h.closed), duration(h.dur), h.how].filter(Boolean).join(", ")));
      var right = el("div", "hr");
      right.appendChild(el("b", tone(h.res), money(h.res)));
      right.appendChild(el("small", "", (h.pct !== null && h.pct !== undefined ? pct(h.pct) + " от " : "вложено ") +
        (h.stake !== null && h.stake !== undefined ? fixed(Number(h.stake), 2) : "—")));
      row.appendChild(left);
      row.appendChild(right);
      box.appendChild(row);
    });
    return box;
  }

  function num(name) { var m = String(name).match(/№\d+/); return m ? m[0] : ""; }

  // ---------- Telegram ----------
  var tg = null;
  function inTelegram() { return !!(tg && tg.platform && tg.platform !== "unknown"); }
  function notice(text) { var n = $("notice"); n.textContent = text; n.hidden = !text; }

  function send(cmd, btn, busyText) {
    if (!inTelegram()) { notice("Эта страница работает только внутри Telegram: откройте её кнопкой «📱 Мои боты» в чате с ботом."); return; }
    try { tg.HapticFeedback && tg.HapticFeedback.impactOccurred("medium"); } catch (e) { /* не важно */ }
    if (btn) { btn.disabled = true; btn.textContent = busyText || "Передаю боту…"; }
    try {
      tg.sendData(JSON.stringify(cmd));   // Telegram сам закроет приложение и передаст команду боту
    } catch (e) {
      if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label; }
      notice("Команда не ушла. Откройте приложение кнопкой «📱 Мои боты» внизу чата и нажмите ещё раз.");
      return;
    }
    // Если приложение открыто не кнопкой внизу чата, Telegram команду не примет и окно не закроется.
    setTimeout(function () {
      if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label; }
      notice("Команда не ушла: приложение нужно открывать кнопкой «📱 Мои боты» внизу чата.");
    }, 2500);
  }

  // ---------- данные ----------
  function prepare(p) {
    var systems = (Array.isArray(p.s) ? p.s : []).map(function (r) {
      return { id: String(r[0]), name: String(r[1]), st: Number(r[2]) || 0, closed: Number(r[3]) || 0,
               closedN: Number(r[4]) || 0, grp: !!r[5], acct: Number(r[6]) || 0, trades: [], hist: [] };
    });
    (Array.isArray(p.d) ? p.d : []).forEach(function (r) {
      var s = systems[Number(r[0])];
      if (!s) return;
      s.trades.push({ id: Number(r[1]), coin: String(r[2]), short: Number(r[3]) < 0, lev: Number(r[4]) || 1,
                      stake: r[5], res: Number(r[6]) || 0, pct: r[7], stop: r[8], stopSum: r[9],
                      entry: r[10], now: r[11], opened: r[12] });
    });
    (Array.isArray(p.h) ? p.h : []).forEach(function (r) {
      var s = systems[Number(r[0])];
      if (!s) return;
      s.hist.push({ coin: String(r[1]), short: Number(r[2]) < 0, lev: Number(r[3]) || 1, stake: r[4], res: Number(r[5]) || 0,
                    pct: r[6], how: String(r[7] || ""), closed: Number(r[8]) || 0, dur: Number(r[9]) || 0 });
    });
    systems.forEach(function (s) {
      s.open = s.trades.reduce(function (a, t) { return a + t.res; }, 0);
      s.sep = s.grp || s.closed < 0;   // как на странице «Мои боты»: группа или итог закрытых ниже нуля
    });
    return { t: Number(p.t) || 0, lvl: Number(p.lvl) || 0, systems: systems };
  }

  function renderTotals(data) {
    var box = $("totals");
    box.textContent = "";
    [["Прибыльные и пока без закрытых", "Прибыльные", false], ["Убыточные и серии с усреднением", "Убыточные", true]].forEach(function (b) {
      var list = data.systems.filter(function (s) { return s.sep === b[2]; });
      if (!list.length) return;
      var closed = 0, open = 0, n = 0, pool = 0;
      list.forEach(function (s) { closed += s.closed; open += s.open; n += s.trades.length; pool += s.acct; });
      var all = closed + open;
      var plate = el("article", "total");
      plate.setAttribute("aria-label", b[0]);
      plate.appendChild(el("span", "tab", b[1]));
      var big = el("div", "big");
      big.appendChild(el("b", tone(all), money(all)));
      big.appendChild(el("span", "", "USDT, итог"));
      plate.appendChild(big);
      var dl = el("dl");
      dl.appendChild(el("dt", "", "Закрытые сделки"));
      dl.appendChild(el("dd", tone(closed), money(closed)));
      dl.appendChild(el("dt", "", "Открытые сейчас (" + n + ")"));
      dl.appendChild(el("dd", tone(open), money(open)));
      dl.appendChild(el("dt", "", "Счёт систем"));
      dl.appendChild(el("dd", "", fixed(pool, 0) + " USDT"));
      plate.appendChild(dl);
      plate.appendChild(el("p", "nums", b[0] + ": " + list.map(function (s) { return num(s.name); }).filter(Boolean).join(", ")));
      box.appendChild(plate);
    });
  }

  function button(cls, label) {
    var b = el("button", cls, label);
    b.type = "button";
    b.dataset.label = label;
    return b;
  }

  function fact(dl, name, value, cls) {
    if (value === null || value === undefined || value === "" || value === "—") return;
    dl.appendChild(el("dt", "", name));
    dl.appendChild(el("dd", cls || "", value));
  }

  // Список ботов (владелец 29.11.2026: «чтобы шло название бота, нажимаешь — раскрывается, вылазят сделки по этому боту,
  // так же, как сделана история сделок: кратенько, аккуратненько. И на каждой сделке кнопка закрыть»).
  function tradeRow(s, t) {
    var row = el("div", "orow");
    var left = el("div", "ol");
    var title = el("div", "ht");
    title.appendChild(el("b", "", t.coin));
    title.appendChild(el("span", "", (t.short ? "шорт" : "лонг") + (t.lev > 1 ? " " + t.lev + "×" : "")));
    left.appendChild(title);
    var bits = [];
    if (t.stake !== null && t.stake !== undefined) bits.push("вложено " + fixed(Number(t.stake), 2));
    if (t.stopSum !== null && t.stopSum !== undefined) bits.push("если стоп ≈ " + money(Number(t.stopSum)));
    left.appendChild(el("small", "", bits.join(", ")));
    var mid = el("div", "om");
    mid.appendChild(el("b", tone(t.res), money(t.res)));
    mid.appendChild(el("small", "", t.pct !== null && t.pct !== undefined ? pct(t.pct) : ""));
    var b = button("close-sm", "Закрыть");
    b.setAttribute("aria-label", "Закрыть сделку " + t.coin + " в системе " + s.name);
    b.addEventListener("click", function () { send({ c: "close", b: s.id, t: t.id }, b, "…"); });
    row.appendChild(left);
    row.appendChild(mid);
    row.appendChild(b);
    return row;
  }

  function botPanel(s, data) {
    var panel = el("div", "bot-panel");
    if (data.lvl >= 2) {
      panel.appendChild(el("p", "hist-note", "Сделки не поместились в кнопку бота. Нажмите в чате «Мои боты» — там у каждой сделки есть «Закрыть»."));
    } else if (s.trades.length) {
      s.trades.forEach(function (t) { panel.appendChild(tradeRow(s, t)); });
    } else {
      panel.appendChild(el("p", "hist-note", "Открытых сделок нет."));
    }
    var actions = el("div", "bot-actions");
    if (s.closedN > 0) {
      var hb = button("hist-btn", "История сделок (" + s.closedN + ")");
      var list = null;
      hb.setAttribute("aria-expanded", "false");
      hb.addEventListener("click", function () {
        var open = hb.getAttribute("aria-expanded") !== "true";
        hb.setAttribute("aria-expanded", String(open));
        hb.textContent = open ? "Скрыть историю" : hb.dataset.label;
        if (open && !list) { list = historyList(s); panel.appendChild(list); }
        if (list) list.hidden = !open;
      });
      actions.appendChild(hb);
    }
    if (s.st === 0) {
      var pb = button("pause-btn", "Пауза входов");
      pb.setAttribute("aria-label", "Пауза входов: " + s.name);
      pb.addEventListener("click", function () { send({ c: "pause", b: s.id }, pb, "Передаю боту…"); });
      actions.appendChild(pb);
    }
    if (actions.childNodes.length) panel.appendChild(actions);   // история раскрывается ниже кнопок
    return panel;
  }

  function renderBots(data) {
    var box = $("bots");
    box.textContent = "";
    [["Прибыльные и пока без закрытых", false], ["Убыточные и серии с усреднением", true]].forEach(function (b) {
      var list = data.systems.filter(function (s) { return s.sep === b[1]; });
      if (!list.length) return;
      box.appendChild(el("h2", "block-title", b[0]));
      list.forEach(function (s) {
        var item = el("section", "bot");
        var head = button("bot-head", "");
        head.setAttribute("aria-expanded", "false");
        var name = el("span", "bot-name");
        name.appendChild(el("b", "", s.name));
        var st = STATES[s.st] || STATES[3];
        var sub = el("small", "state " + st[1]);
        sub.appendChild(el("i"));
        sub.appendChild(document.createTextNode(st[0] + (data.lvl >= 2 ? "" : s.trades.length ? ", открыто " + s.trades.length : ", открытых нет") +
          (s.closedN ? ", закрыто " + s.closedN + ": " + money(s.closed) : "")));
        name.appendChild(sub);
        var sum = el("span", "bot-sum");
        sum.appendChild(el("b", tone(s.open), data.lvl >= 2 ? "—" : money(s.open)));
        sum.appendChild(el("small", "", "сейчас, USDT"));
        var arrow = el("span", "chev");
        arrow.setAttribute("aria-hidden", "true");
        head.appendChild(name);
        head.appendChild(sum);
        head.appendChild(arrow);
        item.appendChild(head);
        var panel = null;
        head.addEventListener("click", function () {
          var open = head.getAttribute("aria-expanded") !== "true";
          head.setAttribute("aria-expanded", String(open));
          if (open && !panel) { panel = botPanel(s, data); item.appendChild(panel); }
          if (panel) panel.hidden = !open;
        });
        box.appendChild(item);
      });
    });
    var n = data.systems.reduce(function (a, s) { return a + s.trades.length; }, 0);
    $("n-open").textContent = data.lvl >= 2 ? "" : "Открытых сделок: " + n + ". Нажмите на бота, чтобы увидеть его сделки.";
  }

  function showAge(t) {
    var a = $("age");
    if (!t) { a.textContent = ""; return; }
    var min = Math.max(0, Math.round((Date.now() / 1000 - t) / 60));
    a.textContent = "Данные на " + hhmm(t) + (min >= 3 ? " — " + min + " мин назад, нажмите «Обновить»" : "");
    a.classList.toggle("old", min >= 3);
  }

  function start() {
    tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
    if (tg) {
      try { tg.ready(); tg.expand(); } catch (e) { /* вне Telegram */ }
      try { tg.setHeaderColor("#435664"); tg.setBackgroundColor("#435664"); } catch (e) { /* старый Telegram */ }
    }
    var r = $("refresh");
    r.dataset.label = "Обновить";
    r.addEventListener("click", function () { send({ c: "refresh" }, null); });
    // Данные ждём после «#». Запасной путь (после «?») включается в боте только после отдельной приёмки.
    var q = null;
    try { q = new URLSearchParams(window.location.search).get("d"); } catch (e) { q = null; }
    decode(hashParam(RAW_HASH, "d") || q).then(function (p) {
      var data = prepare(p);
      showAge(data.t);
      renderTotals(data);
      renderBots(data);
      setInterval(function () { showAge(data.t); }, 30000);
    }).catch(function (e) {
      $("bots").appendChild(el("p", "empty", e && e.message === "старый браузер"
        ? "Telegram на этом телефоне слишком старый для приложения. Обновите Telegram или пользуйтесь кнопками в чате."
        : "Нет данных. Откройте приложение кнопкой «📱 Мои боты» внизу чата с ботом или нажмите «Обновить»."));
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
