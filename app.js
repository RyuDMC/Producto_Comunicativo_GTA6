(function () {
  "use strict";

  var CUT = "27/11/2026";
  var nf = new Intl.NumberFormat("es-ES");
  var embedded = window.__GTA6_DATA__ || null;
  var state = {
    claims: [],
    yt: [],
    pv: null,
    filter: "todos",
    query: "",
    window: "all",
    open: new Set(),
    compact: null,
    claimsWired: false,
    wikiIndex: null
  };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function byId(id) { return document.getElementById(id); }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function fmtInt(n) { return n == null || isNaN(n) ? "—" : nf.format(n); }

  function fmtCompact(n) {
    if (n == null || isNaN(n)) return "—";
    if (n >= 1e6) return (n / 1e6).toLocaleString("es-ES", { maximumFractionDigits: 1 }) + " M";
    if (n >= 1e3) return Math.round(n / 1e3).toLocaleString("es-ES") + " k";
    return nf.format(n);
  }

  function esDecimal(value) {
    return String(value).replace(/(\d)\.(\d{1,2})(?!\d)/g, "$1,$2");
  }

  function norm(value) {
    return String(value == null ? "" : value)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  function fmtKey(key) {
    return key.slice(6, 8) + "/" + key.slice(4, 6) + "/" + key.slice(0, 4);
  }

  function fmtDay(ts) {
    var d = new Date(ts);
    return String(d.getUTCDate()).padStart(2, "0") + "/" +
      String(d.getUTCMonth() + 1).padStart(2, "0") + "/" + d.getUTCFullYear();
  }

  function parseKey(key) {
    return Date.UTC(Number(key.slice(0, 4)), Number(key.slice(4, 6)) - 1, Number(key.slice(6, 8)));
  }

  function fetchText(path) {
    return fetch(path, { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error(res.status + " " + path);
      return res.text();
    });
  }

  function fetchJSON(path) {
    return fetchText(path).then(function (text) { return JSON.parse(text); });
  }

  /* --------------------------------------------------------------------- */
  /* Tooltip compartido                                                     */
  /* --------------------------------------------------------------------- */

  var tip = null;

  function ensureTip() {
    if (tip) return tip;
    tip = document.createElement("div");
    tip.className = "chart-tooltip is-fixed";
    tip.setAttribute("role", "status");
    tip.hidden = true;
    document.body.appendChild(tip);
    return tip;
  }

  function showTip(html, x, y) {
    var node = ensureTip();
    node.innerHTML = html;
    node.hidden = false;
    var box = node.getBoundingClientRect();
    var left = x + 14;
    var top = y - box.height - 12;
    if (left + box.width > window.innerWidth - 8) left = x - box.width - 14;
    if (left < 8) left = 8;
    if (top < 8) top = y + 18;
    if (top + box.height > window.innerHeight - 8) top = window.innerHeight - box.height - 8;
    node.style.left = left + "px";
    node.style.top = top + "px";
  }

  function hideTip() {
    if (tip) tip.hidden = true;
  }

  function legacyCopy(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;top:-2000px;left:-2000px;";
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, area.value.length);
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
    document.body.removeChild(area);
    return ok;
  }

  function flash(button, label) {
    if (!button) return;
    if (!button.dataset.original) button.dataset.original = button.textContent;
    button.textContent = label;
    button.classList.add("is-copied");
    clearTimeout(button._flashTimer);
    button._flashTimer = setTimeout(function () {
      button.textContent = button.dataset.original;
      button.classList.remove("is-copied");
    }, 1800);
  }

  function showCopyFallback(text, host) {
    var old = host.querySelector(".copy-fallback");
    if (old) old.remove();
    var box = document.createElement("div");
    box.className = "copy-fallback";
    box.innerHTML = '<p>Copiá manualmente (Ctrl+C / ⌘+C):</p><textarea readonly aria-label="Cita para copiar"></textarea>';
    var area = box.querySelector("textarea");
    area.value = text;
    host.appendChild(box);
    area.focus();
    area.select();
  }

  function copyText(text, button, fallbackHost) {
    var done = function (ok) {
      if (ok) {
        flash(button, "Copiado ✓");
        return;
      }
      if (fallbackHost) {
        showCopyFallback(text, fallbackHost);
        flash(button, "Copiá abajo");
      } else {
        window.prompt("Copiá el enlace:", text);
      }
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(legacyCopy(text)); });
    } else {
      done(legacyCopy(text));
    }
  }

  function shareUrl() {
    var url = new URL(window.location.href);
    url.hash = "";
    url.searchParams.set("utm_source", "dashboard");
    url.searchParams.set("utm_medium", "share");
    url.searchParams.set("utm_campaign", "gta6_dato");
    url.searchParams.set("utm_content", "cita");
    return url.toString();
  }

  /* --------------------------------------------------------------------- */
  /* Datos de pageviews                                                     */
  /* --------------------------------------------------------------------- */

  function parsePageviews(text) {
    var lines = text.trim().split(/\r?\n/);
    var head = lines.shift().split(",");
    var iDate = head.indexOf("date");
    var iLang = head.indexOf("lang");
    var iViews = head.indexOf("views");
    var map = new Map();
    lines.forEach(function (line) {
      if (!line) return;
      var cells = line.split(",");
      var key = cells[iDate];
      var lang = cells[iLang];
      var views = Number(cells[iViews]);
      if (!map.has(key)) map.set(key, { en: null, es: null });
      if (lang === "en" || lang === "es") map.get(key)[lang] = views;
    });
    var keys = Array.from(map.keys()).sort();
    return {
      keys: keys,
      times: keys.map(parseKey),
      en: keys.map(function (k) { return map.get(k).en; }),
      es: keys.map(function (k) { return map.get(k).es; }),
      map: map
    };
  }

  function niceMax(value) {
    if (!value || value <= 0) return 1;
    var exp = Math.floor(Math.log10(value));
    var base = Math.pow(10, exp);
    var fraction = value / base;
    var steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    var step = 10;
    for (var i = 0; i < steps.length; i += 1) {
      if (fraction <= steps[i]) { step = steps[i]; break; }
    }
    return step * base;
  }

  function nearestIndex(times, target) {
    var lo = 0, hi = times.length - 1;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (times[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && Math.abs(times[lo - 1] - target) <= Math.abs(times[lo] - target)) lo -= 1;
    return lo;
  }

  function chartLayout(compact, width) {
    if (compact) {
      return {
        w: Math.max(320, Math.min(720, Math.round(width || 360))),
        h: 356, l: 40, r: 8, p1: 28, p2: 178, ph: 116, axisY: 328
      };
    }
    return { w: 720, h: 430, l: 56, r: 16, p1: 38, p2: 228, ph: 150, axisY: 400 };
  }

  function renderWiki() {
    var host = byId("wiki-chart");
    var wavesHost = byId("wiki-waves");
    var tableHost = byId("wiki-table");
    var readout = byId("wiki-readout");
    if (!host || !state.pv) return;

    var hostWidth = host.clientWidth > 0 ? host.clientWidth : 360;
    var compact = hostWidth < 720;
    state.compact = compact;
    var L = chartLayout(compact, hostWidth);
    var allKeys = state.pv.keys;

    var start = 0;
    if (state.window === "30") {
      var lastT = state.pv.times[state.pv.times.length - 1];
      var cutoff = lastT - 30 * 86400000;
      for (var i = 0; i < state.pv.times.length; i += 1) {
        if (state.pv.times[i] >= cutoff) { start = i; break; }
      }
    }

    var keys = allKeys.slice(start);
    var times = state.pv.times.slice(start);
    var en = state.pv.en.slice(start);
    var es = state.pv.es.slice(start);
    if (!keys.length) {
      host.innerHTML = '<p class="notice">No hay datos en esta ventana.</p>';
      return;
    }

    var minT = times[0];
    var maxT = times[times.length - 1];
    var span = Math.max(1, maxT - minT);
    var plotW = L.w - L.l - L.r;
    var xPos = function (t) { return L.l + ((t - minT) / span) * plotW; };

    var maxEn = Math.max.apply(null, en.filter(function (v) { return v != null; }));
    var maxEs = Math.max.apply(null, es.filter(function (v) { return v != null; }));
    var yMaxEn = niceMax(maxEn * 1.06);
    var yMaxEs = niceMax(maxEs * 1.06);
    var yPos = function (value, panel, yMax) {
      return panel.y + panel.h - (value / yMax) * panel.h;
    };
    var panels = [
      { key: "en", label: "INGLÉS", y: L.p1, h: L.ph, max: yMaxEn, color: "#ff2e88" },
      { key: "es", label: "ESPAÑOL", y: L.p2, h: L.ph, max: yMaxEs, color: "#0891b2" }
    ];

    var fontAxis = compact ? 11 : 10;
    var fontPanel = compact ? 12 : 11;
    var fontPeak = compact ? 11 : 10;
    var fontWave = compact ? 10 : 9;
    var parts = [];
    parts.push('<svg viewBox="0 0 ' + L.w + " " + L.h + '" aria-hidden="true" focusable="false">');

    // Grid + etiquetas Y + rótulos de panel.
    panels.forEach(function (panel) {
      [0, 0.5, 1].forEach(function (ratio) {
        var y = panel.y + panel.h - ratio * panel.h;
        parts.push('<line class="grid-line" x1="' + L.l + '" y1="' + y + '" x2="' + (L.w - L.r) + '" y2="' + y + '"></line>');
        parts.push('<text class="axis-label" x="' + (L.l - 6) + '" y="' + (y + 3) + '" text-anchor="end" font-size="' + fontAxis + '">' + fmtCompact(panel.max * ratio) + "</text>");
      });
      parts.push('<text class="panel-label" x="' + L.l + '" y="' + (panel.y - 8) + '" font-size="' + fontPanel + '">' + panel.label + "</text>");
    });

    // Líneas de las tres olas.
    var annotations = [
      { key: "20231205", label: "Tráiler 1", short: "T1" },
      { key: "20250506", label: "Tráiler 2", short: "T2" },
      { key: "20261119", label: "Lanzamiento", short: "Lanz." }
    ].filter(function (a) {
      var t = parseKey(a.key);
      return t >= minT && t <= maxT;
    });

    annotations.forEach(function (a) {
      var x = xPos(parseKey(a.key));
      var launch = a.key === "20261119";
      parts.push('<line class="' + (launch ? "launch-line" : "wave-line") + '" x1="' + x + '" y1="' + (L.p1 - 4) + '" x2="' + x + '" y2="' + (L.p2 + L.ph + 4) + '"></line>');
      var anchor = x < L.l + 52 ? "start" : x > L.w - L.r - 52 ? "end" : "middle";
      var label = compact && !launch ? a.short : a.label;
      parts.push('<text class="' + (launch ? "launch-label" : "wave-label") + '" x="' + x + '" y="' + (compact ? 10 : 12) + '" text-anchor="' + anchor + '" font-size="' + fontWave + '">' + label + "</text>");
    });

    // Series.
    panels.forEach(function (panel) {
      var values = panel.key === "en" ? en : es;
      var d = "";
      var open = false;
      for (var i = 0; i < keys.length; i += 1) {
        var value = values[i];
        if (value == null) { open = false; continue; }
        var x = xPos(times[i]);
        var y = yPos(value, panel, panel.max);
        d += (open ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1) + " ";
        open = true;
      }
      parts.push('<path d="' + d.trim() + '" fill="none" stroke="' + panel.color + '" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"></path>');
    });

    // Puntos en las olas y etiqueta del pico de lanzamiento.
    annotations.forEach(function (a) {
      var t = parseKey(a.key);
      var idx = nearestIndex(times, t);
      if (times[idx] !== t) return;
      var x = xPos(t);
      panels.forEach(function (panel) {
        var value = (panel.key === "en" ? en : es)[idx];
        if (value == null) return;
        var y = yPos(value, panel, panel.max);
        parts.push('<circle cx="' + x + '" cy="' + y + '" r="2.6" fill="#ffffff" stroke="' + panel.color + '" stroke-width="1.5" vector-effect="non-scaling-stroke"></circle>');
        if (a.key === "20261119") {
          parts.push('<text class="peak-label" x="' + (x - 6) + '" y="' + (y - 7) + '" text-anchor="end" font-size="' + fontPeak + '">' + fmtInt(value) + "</text>");
        }
      });
    });

    // Eje X.
    parts.push('<line class="grid-line" x1="' + L.l + '" y1="' + L.axisY + '" x2="' + (L.w - L.r) + '" y2="' + L.axisY + '"></line>');
    var ticks = [];
    if (state.window === "30") {
      for (var k = 0; k < 5; k += 1) {
        var tickT = minT + (span * k) / 4;
        ticks.push({ t: tickT, label: fmtDay(tickT), anchor: k === 0 ? "start" : k === 4 ? "end" : "middle" });
      }
    } else {
      [2023, 2024, 2025, 2026].forEach(function (year) {
        var t = Date.UTC(year, 0, 1);
        if (t >= minT && t <= maxT) ticks.push({ t: t, label: String(year), anchor: t === minT ? "start" : "middle" });
      });
    }
    ticks.forEach(function (tick) {
      var x = xPos(tick.t);
      parts.push('<text class="axis-label" x="' + x + '" y="' + (L.axisY + 15) + '" text-anchor="' + tick.anchor + '" font-size="' + fontAxis + '">' + tick.label + "</text>");
    });

    // Capa de hover.
    parts.push('<g class="hover-group" visibility="hidden">');
    parts.push('<line class="hover-line" x1="0" y1="' + L.p1 + '" x2="0" y2="' + (L.p2 + L.ph) + '"></line>');
    parts.push('<circle class="hover-dot hover-en" cx="0" cy="0" r="3.4"></circle>');
    parts.push('<circle class="hover-dot hover-es" cx="0" cy="0" r="3.4"></circle>');
    parts.push("</g>");
    parts.push("</svg>");
    host.innerHTML = parts.join("");

    // Notas de las olas.
    if (wavesHost) {
      wavesHost.innerHTML = [
        { key: "20231205", name: "Tráiler 1" },
        { key: "20250506", name: "Tráiler 2" },
        { key: "20261119", name: "Lanzamiento" }
      ].map(function (wave) {
        var row = state.pv.map.get(wave.key);
        if (!row) return "";
        var extra = wave.key === "20250506" ? " · pico ES 07/05" : "";
        return '<div class="wave"><span class="wave-date">' + fmtKey(wave.key) + "</span><strong>" + wave.name + "</strong><span>EN " + fmtInt(row.en) + " · ES " + fmtInt(row.es) + extra + "</span></div>";
      }).join("");
    }

    // Tabla: picos + últimos 10 días.
    if (tableHost) {
      var peakKeys = ["20231205", "20250506", "20261119"];
      var last10 = allKeys.slice(-10);
      var rows = Array.from(new Set(peakKeys.concat(last10))).sort();
      var html = '<div class="table-wrap"><table><caption class="sr-only">Picos de las tres olas y últimos diez días</caption><thead><tr><th scope="col">Fecha</th><th scope="col">Inglés</th><th scope="col">Español</th><th scope="col">Hito</th></tr></thead><tbody>';
      rows.forEach(function (key) {
        var row = state.pv.map.get(key);
        var hit = key === "20231205" ? "Tráiler 1" : key === "20250506" ? "Tráiler 2" : key === "20261119" ? "Lanzamiento" : "—";
        html += '<tr' + (hit !== "—" ? ' class="is-peak"' : "") + '><th scope="row">' + fmtKey(key) + "</th><td>" + fmtInt(row.en) + "</td><td>" + fmtInt(row.es) + "</td><td>" + hit + "</td></tr>";
      });
      html += "</tbody></table></div>";
      tableHost.innerHTML = html;
    }

    var svg = host.querySelector("svg");
    var hoverGroup = host.querySelector(".hover-group");
    var hoverLine = host.querySelector(".hover-line");
    var dotEn = host.querySelector(".hover-en");
    var dotEs = host.querySelector(".hover-es");

    function showIndex(index, clientX, clientY) {
      if (!keys.length) return;
      index = Math.max(0, Math.min(keys.length - 1, index));
      state.wikiIndex = index;
      var x = xPos(times[index]);
      hoverGroup.setAttribute("visibility", "visible");
      hoverLine.setAttribute("x1", x);
      hoverLine.setAttribute("x2", x);

      var pairs = [
        { dot: dotEn, value: en[index], panel: panels[0] },
        { dot: dotEs, value: es[index], panel: panels[1] }
      ];
      pairs.forEach(function (pair) {
        if (pair.value == null) {
          pair.dot.setAttribute("visibility", "hidden");
        } else {
          pair.dot.setAttribute("visibility", "visible");
          pair.dot.setAttribute("cx", x);
          pair.dot.setAttribute("cy", yPos(pair.value, pair.panel, pair.panel.max));
        }
      });

      var date = fmtKey(keys[index]);
      var html = "<strong>" + date + "</strong>" +
        '<div class="tt-row"><span class="tt-en">Inglés</span><span>' + fmtInt(en[index]) + "</span></div>" +
        '<div class="tt-row"><span class="tt-es">Español</span><span>' + fmtInt(es[index]) + "</span></div>" +
        '<div class="tt-note">pageviews diarios</div>';
      showTip(html, clientX, clientY);

      if (readout) {
        readout.textContent = date + " · Inglés " + fmtInt(en[index]) + " · Español " + fmtInt(es[index]);
      }
    }

    function hide() {
      hoverGroup.setAttribute("visibility", "hidden");
      hideTip();
      if (readout) readout.textContent = "Recorré la serie con el mouse o con las flechas.";
    }

    function indexFromEvent(event) {
      var rect = svg.getBoundingClientRect();
      var sx = ((event.clientX - rect.left) / rect.width) * L.w;
      var ratio = (sx - L.l) / plotW;
      var t = minT + Math.max(0, Math.min(1, ratio)) * span;
      return nearestIndex(times, t);
    }

    svg.addEventListener("pointermove", function (event) {
      showIndex(indexFromEvent(event), event.clientX, event.clientY);
    });
    svg.addEventListener("pointerdown", function (event) {
      showIndex(indexFromEvent(event), event.clientX, event.clientY);
    });
    svg.addEventListener("pointerleave", hide);

    host.addEventListener("focus", function () {
      var index = state.wikiIndex == null ? keys.length - 1 : state.wikiIndex;
      var rect = host.getBoundingClientRect();
      showIndex(index, rect.left + rect.width / 2, rect.top + 34);
    });
    host.addEventListener("blur", hide);
    host.addEventListener("keydown", function (event) {
      var index = state.wikiIndex == null ? keys.length - 1 : state.wikiIndex;
      var handled = true;
      if (event.key === "ArrowRight") index += event.shiftKey ? 7 : 1;
      else if (event.key === "ArrowLeft") index -= event.shiftKey ? 7 : 1;
      else if (event.key === "Home") index = 0;
      else if (event.key === "End") index = keys.length - 1;
      else if (event.key === "Escape") { hide(); return; }
      else handled = false;
      if (!handled) return;
      event.preventDefault();
      var rect = host.getBoundingClientRect();
      var x = xPos(times[Math.max(0, Math.min(keys.length - 1, index))]);
      showIndex(index, rect.left + (x / L.w) * rect.width, rect.top + 34);
    });

    if (readout) readout.textContent = "Recorré la serie con el mouse o con las flechas.";
    hideTip();
  }

  /* --------------------------------------------------------------------- */
  /* YouTube                                                                */
  /* --------------------------------------------------------------------- */

  function renderYouTube() {
    var host = byId("youtube-chart");
    var tableHost = byId("youtube-table");
    if (!host) return;
    if (!state.yt.length) {
      host.innerHTML = '<p class="notice">No se pudieron cargar las vistas de YouTube.</p>';
      return;
    }
    var max = Math.max.apply(null, state.yt.map(function (v) { return v.views; }));
    var html = "";
    state.yt.forEach(function (video, index) {
      var pct = Math.max(1.2, (video.views / max) * 100);
      html += '<a class="bar-row" href="' + esc(video.url) + '" target="_blank" rel="noopener noreferrer" data-yt="' + index + '">' +
        '<span class="bar-meta"><span class="bar-title">' + esc(video.title) + '</span><span class="bar-channel">' + esc(video.channel) + " · " + fmtKey(video.published) + "</span></span>" +
        '<span class="bar-track" aria-hidden="true"><span class="bar-fill' + (index === 0 ? " top" : "") + '" style="width:' + pct.toFixed(2) + '%"></span></span>' +
        '<span class="bar-value">' + fmtInt(video.views) + "</span></a>";
    });
    host.innerHTML = html;

    var total = state.yt.reduce(function (sum, video) { return sum + video.views; }, 0);
    var totalHost = byId("yt-total");
    if (totalHost) {
      totalHost.textContent = "Los cinco videos suman " + fmtInt(total) + " vistas. Es aritmética sobre el snapshot; no son espectadores únicos.";
    }

    function tipHtml(video) {
      return "<strong>" + esc(video.title) + "</strong>" +
        '<div class="tt-row"><span>Canal</span><span>' + esc(video.channel) + "</span></div>" +
        '<div class="tt-row"><span>Publicado</span><span>' + fmtKey(video.published) + "</span></div>" +
        '<div class="tt-row"><span>Vistas</span><span>' + fmtInt(video.views) + "</span></div>" +
        '<div class="tt-note">Abrir en YouTube ↗</div>';
    }

    $$(".bar-row", host).forEach(function (row) {
      var video = state.yt[Number(row.dataset.yt)];
      row.addEventListener("pointerenter", function (event) { showTip(tipHtml(video), event.clientX, event.clientY); });
      row.addEventListener("pointermove", function (event) { showTip(tipHtml(video), event.clientX, event.clientY); });
      row.addEventListener("pointerleave", hideTip);
      row.addEventListener("focus", function () {
        var rect = row.getBoundingClientRect();
        showTip(tipHtml(video), rect.left + rect.width / 2, rect.top);
      });
      row.addEventListener("blur", hideTip);
    });

    if (tableHost) {
      var table = '<div class="table-wrap"><table><caption class="sr-only">Vistas de los cinco videos oficiales al 25 de noviembre de 2026</caption><thead><tr><th scope="col">Video</th><th scope="col">Canal</th><th scope="col">Publicado</th><th scope="col">Vistas</th></tr></thead><tbody>';
      state.yt.forEach(function (video) {
        table += "<tr><th scope=\"row\">" + esc(video.title) + "</th><td>" + esc(video.channel) + "</td><td>" + fmtKey(video.published) + "</td><td>" + fmtInt(video.views) + "</td></tr>";
      });
      table += "</tbody></table></div>";
      tableHost.innerHTML = table;
    }
  }

  /* --------------------------------------------------------------------- */
  /* Afirmaciones                                                           */
  /* --------------------------------------------------------------------- */

  function statusBadge(claim) {
    if (claim.id === 3) return "Oficial · estimación";
    return claim.status_label;
  }

  function citation(claim) {
    return "“" + claim.claim + ": " + esDecimal(claim.value) + ".” Fuente: " + claim.source_name + ", " + claim.source_date + ". Límite: " + claim.limitation + " Del ruido al dato, corte " + CUT + "." + (claim.source_url ? " " + claim.source_url : "");
  }

  function claimMarkup(claim) {
    var open = state.open.has(claim.id);
    var url = claim.source_url
      ? '<a class="btn-small" href="' + esc(claim.source_url) + '" target="_blank" rel="noopener noreferrer">Abrir fuente ↗</a>'
      : '<span class="btn-small is-disabled">URL no recuperada</span>';
    return '<article class="claim' + (open ? " is-open" : "") + '" id="claim-' + claim.id + '" data-status="' + esc(claim.status) + '" role="listitem">' +
      '<button class="claim-toggle" type="button" aria-expanded="' + open + '" aria-controls="claim-detail-' + claim.id + '">' +
        '<span class="claim-id">' + String(claim.id).padStart(2, "0") + "</span>" +
        '<span class="claim-main"><span class="claim-value">' + esc(esDecimal(claim.value)) + '</span><span class="claim-title">' + esc(claim.claim) + "</span></span>" +
        '<span class="claim-status"><span class="dot dot-' + esc(claim.status) + '"></span>' + esc(statusBadge(claim)) + "</span>" +
      "</button>" +
      '<div class="claim-detail" id="claim-detail-' + claim.id + '">' +
        '<p class="limit"><strong>Qué no prueba:</strong> ' + esc(claim.limitation) + "</p>" +
        '<div class="claim-meta"><span><strong>Fuente:</strong> ' + esc(claim.source_name) + "</span><span><strong>Fecha:</strong> " + esc(claim.source_date) + "</span><span><strong>Consulta:</strong> " + esc(claim.accessed) + "</span></div>" +
        (claim.source_note ? '<p class="claim-note">' + esc(claim.source_note) + "</p>" : "") +
        (claim.source_url ? '<p class="claim-url">' + esc(claim.source_url) + "</p>" : "") +
        '<div class="claim-actions">' + url + '<button class="btn-small primary" type="button" data-copy="' + claim.id + '">Copiar cita</button></div>' +
      "</div></article>";
  }

  function renderClaims() {
    var list = byId("claims-list");
    var count = byId("claim-count");
    var reset = byId("claim-reset");
    var search = byId("claim-search");
    if (!list) return;

    if (!state.claims.length) {
      list.innerHTML = '<div class="empty">No se pudo cargar la tabla. Los datos están en <a href="data/claims.json">data/claims.json</a>; recargá la página. Si abriste el archivo directamente, serví la carpeta con <code>python3 -m http.server</code>.</div>';
      if (count) count.textContent = "0 de 0";
      return;
    }

    var q = norm(state.query.trim());
    var filtered = state.claims.filter(function (claim) {
      if (state.filter !== "todos" && claim.status !== state.filter) return false;
      if (!q) return true;
      var haystack = [claim.claim, claim.value, claim.source_name, claim.status_label, claim.limitation, claim.category, claim.source_note].join(" ");
      return norm(haystack).indexOf(q) !== -1;
    });

    $$(".chip[data-filter]").forEach(function (chip) {
      var on = chip.dataset.filter === state.filter;
      chip.classList.toggle("is-active", on);
      chip.setAttribute("aria-pressed", String(on));
    });

    if (count) count.textContent = "Mostrando " + filtered.length + " de " + state.claims.length;
    if (reset) reset.disabled = state.filter === "todos" && !state.query.trim();

    if (!filtered.length) {
      list.innerHTML = '<div class="empty">No hay afirmaciones con ese filtro. Probá con “Todos”.</div>';
      return;
    }
    list.innerHTML = filtered.map(claimMarkup).join("");
  }

  function wireClaims() {
    if (state.claimsWired) return;
    state.claimsWired = true;
    var list = byId("claims-list");
    var search = byId("claim-search");
    var reset = byId("claim-reset");

    list.addEventListener("click", function (event) {
      var copy = event.target.closest("[data-copy]");
      if (copy) {
        var claim = state.claims.filter(function (c) { return c.id === Number(copy.dataset.copy); })[0];
        if (claim) copyText(citation(claim), copy, copy.closest(".claim-detail"));
        return;
      }
      var toggle = event.target.closest(".claim-toggle");
      if (!toggle) return;
      var article = toggle.closest(".claim");
      var id = Number(article.id.replace("claim-", ""));
      var isOpen = article.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(isOpen));
      if (isOpen) state.open.add(id); else state.open.delete(id);
    });

    if (search) {
      search.addEventListener("input", function () {
        state.query = search.value;
        renderClaims();
      });
    }

    $$(".chip[data-filter]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        state.filter = chip.dataset.filter;
        renderClaims();
      });
    });

    if (reset) {
      reset.addEventListener("click", function () {
        state.filter = "todos";
        state.query = "";
        if (search) search.value = "";
        renderClaims();
      });
    }
  }

  function openHashClaim() {
    var match = window.location.hash.match(/^#claim-(\d+)$/);
    if (!match) return;
    var id = Number(match[1]);
    if (!state.claims.some(function (c) { return c.id === id; })) return;
    state.filter = "todos";
    state.query = "";
    var search = byId("claim-search");
    if (search) search.value = "";
    state.open.add(id);
    renderClaims();
    var target = byId("claim-" + id);
    if (target) target.scrollIntoView({ block: "start" });
  }

  /* --------------------------------------------------------------------- */
  /* Arranque                                                               */
  /* --------------------------------------------------------------------- */

  function wireStatic() {
    var share = byId("share");
    if (share) {
      share.addEventListener("click", function () {
        copyText(shareUrl(), share, null);
      });
    }

    var cite = byId("cite-url");
    if (cite) {
      var clean = window.location.href.split("#")[0];
      try {
        var citedUrl = new URL(clean);
        citedUrl.search = "";
        clean = citedUrl.toString().replace(/\/index\.html$/, "/");
      } catch (err) { /* file:// u otro esquema */ }
      cite.href = clean;
      cite.textContent = clean.replace(/\/$/, "") || "esta página";
    }

    $$(".seg[data-window]").forEach(function (button) {
      button.addEventListener("click", function () {
        state.window = button.dataset.window;
        state.wikiIndex = null;
        $$(".seg[data-window]").forEach(function (other) {
          var on = other === button;
          other.classList.toggle("is-active", on);
          other.setAttribute("aria-pressed", String(on));
        });
        renderWiki();
      });
    });

    $$(".kpi").forEach(function (link) {
      link.addEventListener("click", function () {
        var match = link.getAttribute("href").match(/#claim-(\d+)/);
        if (!match) return;
        state.filter = "todos";
        state.query = "";
        var search = byId("claim-search");
        if (search) search.value = "";
        state.open.add(Number(match[1]));
        renderClaims();
      });
    });

    window.addEventListener("hashchange", openHashClaim);

    var resizeTimer;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        var host = byId("wiki-chart");
        if (!host || !state.pv) return;
        state.wikiIndex = null;
        renderWiki();
      }, 160);
    });
  }

  function applyClaims(claims) {
    if (!Array.isArray(claims)) throw new Error("claims inválidos");
    state.claims = claims;
    wireClaims();
    renderClaims();
    openHashClaim();
  }

  function applyYouTube(videos) {
    if (!Array.isArray(videos)) throw new Error("youtube inválido");
    state.yt = videos;
    renderYouTube();
  }

  function applyPageviews(text) {
    try {
      state.pv = parsePageviews(text);
      renderWiki();
    } catch (err) {
      console.error("pageviews.csv", err);
      var host = byId("wiki-chart");
      if (host) host.innerHTML = '<p class="notice">No se pudo leer la serie de pageviews. Los datos están en <a href="data/pageviews.csv">data/pageviews.csv</a>.</p>';
    }
  }

  async function init() {
    wireStatic();

    if (embedded) {
      try {
        applyClaims(embedded.claims);
      } catch (err) {
        console.error("claims", err);
        renderClaims();
      }
      try {
        applyYouTube(embedded.youtube);
      } catch (err) {
        console.error("youtube", err);
        renderYouTube();
      }
      if (typeof embedded.pageviews === "string") {
        applyPageviews(embedded.pageviews);
      } else {
        var chart = byId("wiki-chart");
        if (chart) chart.innerHTML = '<p class="notice">No se pudo cargar la serie de pageviews.</p>';
      }
      return;
    }

    var results = await Promise.allSettled([
      fetchJSON("data/claims.json"),
      fetchJSON("data/youtube.json"),
      fetchText("data/pageviews.csv")
    ]);

    if (results[0].status === "fulfilled") {
      try { applyClaims(results[0].value); }
      catch (err) { console.error("claims.json", err); renderClaims(); }
    } else {
      console.error("claims.json", results[0].reason);
      renderClaims();
    }

    if (results[1].status === "fulfilled") {
      try { applyYouTube(results[1].value); }
      catch (err) { console.error("youtube.json", err); renderYouTube(); }
    } else {
      console.error("youtube.json", results[1].reason);
      renderYouTube();
    }

    if (results[2].status === "fulfilled") {
      applyPageviews(results[2].value);
    } else {
      console.error("pageviews.csv", results[2].reason);
      var wiki = byId("wiki-chart");
      if (wiki) wiki.innerHTML = '<p class="notice">No se pudo cargar la serie de pageviews. Los datos están en <a href="data/pageviews.csv">data/pageviews.csv</a>. Si abriste el archivo directamente, serví la carpeta con <code>python3 -m http.server</code>.</p>';
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
