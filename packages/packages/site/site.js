// Catalogue website: search and filters, tiles or list, the fit mark for one's own app version, and "install in
// my app". From Ablago's package catalogue (motom001/dms-registry, werkzeuge/webseite.py, SKRIPT).
// The app version comes only in the fragment (#app=X.Y.Z), which no server sees, or is typed in; it and the app
// address stay in localStorage of this browser. Nothing is sent anywhere.
(function () {
  "use strict";
  var body = document.body;
  var texts = {};
  try {
    texts = JSON.parse(body.getAttribute("data-texts") || "{}");
  } catch (e) {
    // No texts: the marks stay empty.
  }
  function store(key, value) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch (e) {
      // Storage not available (private mode, blocked): only for now.
    }
  }
  function stored(key) {
    try {
      return localStorage.getItem(key) || "";
    } catch (e) {
      return "";
    }
  }
  function fill(s, v) {
    return String(s || "").replace(/\{(\w+)\}/g, function (_, k) {
      return v[k] === undefined ? "" : v[k];
    });
  }

  // App version from the fragment, kept for the next visit; the fragment is removed again, so that the version is
  // not passed on with a shared link.
  var VERSION = /^\d+\.\d+\.\d+$/;
  var m = /(?:^#|&)app=(\d+\.\d+\.\d+)(?:&|$)/.exec(location.hash);
  if (m) {
    store("app-version", m[1]);
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch (e) {
      // Not important.
    }
  }
  function appVersion() {
    var v = stored("app-version");
    return VERSION.test(v) ? v : "";
  }

  function parts(v) {
    return v.split(".").map(function (x) {
      return parseInt(x, 10) || 0;
    });
  }
  function compare(a, b) {
    var x = parts(a),
      y = parts(b);
    for (var i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return 0;
  }
  // Same ranges as the package manager: >=, >, =, ^, ~ and an optional upper bound " <X.Y.Z".
  var RANGE = /^(>=|>|=|\^|~)?(\d+\.\d+\.\d+)( <(\d+\.\d+\.\d+))?$/;
  function fits(version, range) {
    var r = RANGE.exec((range || "").trim());
    if (!r) return true;
    var op = r[1] || "=",
      low = r[2],
      c = compare(version, low),
      ok;
    var l = parts(low),
      v = parts(version);
    if (op === ">=") ok = c >= 0;
    else if (op === ">") ok = c > 0;
    else if (op === "=") ok = c === 0;
    else if (op === "^") ok = c >= 0 && (l[0] > 0 ? v[0] === l[0] : v[0] === 0 && v[1] === l[1]);
    else ok = c >= 0 && v[0] === l[0] && v[1] === l[1];
    if (ok && r[4]) ok = compare(version, r[4]) < 0;
    return ok;
  }
  window.basisFits = fits;
  function lowest(range) {
    var r = RANGE.exec((range || "").trim());
    return r ? r[2] : range;
  }
  // Per package: yes (the newest version fits) · older (an older one fits) · no; null without a version.
  function check(versions, app) {
    if (!app || !versions.length) return null;
    if (fits(app, versions[0][1])) return { fit: "yes", version: versions[0][0] };
    for (var i = 1; i < versions.length; i++)
      if (fits(app, versions[i][1]))
        return { fit: "older", version: versions[i][0], newest: versions[0] };
    return { fit: "no", newest: versions[0] };
  }
  function mark(r) {
    if (!r) return "";
    if (r.fit === "yes") return texts.fits;
    if (r.fit === "older") return texts.older;
    return fill(texts.needs, { version: lowest(r.newest[1]) });
  }

  // Overview: search, category, author, kind, "only fitting", "only local"; tiles or list.
  var search = document.getElementById("search");
  if (search) {
    var category = document.getElementById("category"),
      author = document.getElementById("author"),
      kind = document.getElementById("kind"),
      versionField = document.getElementById("app-version"),
      onlyFitting = document.getElementById("only-fitting"),
      onlyLocal = document.getElementById("only-local");
    var filter = function () {
      var q = (search.value || "").trim().toLowerCase(),
        cat = category.value,
        au = author.value,
        ki = kind.value,
        n = 0;
      var app = VERSION.test(versionField.value.trim()) ? versionField.value.trim() : "";
      onlyFitting.disabled = !app;
      if (!app) onlyFitting.checked = false;
      var filtered = !!(q || cat || au || ki || onlyFitting.checked || onlyLocal.checked);
      document.querySelectorAll(".tile").forEach(function (el) {
        var r = check(JSON.parse(el.getAttribute("data-versions") || "[]"), app);
        var f = el.querySelector(".fit");
        if (f) {
          f.hidden = !r;
          f.textContent = mark(r);
          f.className = "fit" + (r ? " " + r.fit : "");
          el.classList.toggle("with-fit", !!r);
        }
        var ok =
          (!el.hasAttribute("data-start") || filtered) &&
          (!q || el.getAttribute("data-search").indexOf(q) >= 0) &&
          (!cat ||
            (" " + el.getAttribute("data-categories") + " ").indexOf(" " + cat + " ") >= 0) &&
          (!au || el.getAttribute("data-author") === au) &&
          (!ki || el.getAttribute("data-kind") === ki) &&
          (!onlyFitting.checked || (r && r.fit === "yes")) &&
          (!onlyLocal.checked || el.getAttribute("data-net") === "local");
        if (el.closest("#start")) ok = true;
        el.hidden = !ok;
        if (ok && el.closest("#all")) n++;
      });
      // "For the start" only without search and filters, else hits would stand there twice.
      var start = document.getElementById("start");
      var withStart = !!start.querySelector(".tile");
      if (withStart) start.hidden = filtered;
      document.getElementById("all-text").hidden = filtered;
      var title = document.getElementById("all-title");
      title.textContent =
        withStart && !filtered ? title.getAttribute("data-more") : title.getAttribute("data-all");
      document.getElementById("none").hidden = n > 0;
      // Category, author and kind stand in the address (to share, and for Back in the browser); the version never.
      var p = new URLSearchParams(location.search);
      [
        ["category", cat],
        ["author", au],
        ["kind", ki],
      ].forEach(function (x) {
        if (x[1]) p.set(x[0], x[1]);
        else p.delete(x[0]);
      });
      var target = location.pathname + (p.toString() ? "?" + p.toString() : "");
      if (target !== location.pathname + location.search) {
        try {
          history.replaceState(null, "", target);
        } catch (e) {
          // Not important.
        }
      }
    };
    var p = new URLSearchParams(location.search);
    if (p.get("category")) category.value = p.get("category");
    if (p.get("author")) author.value = p.get("author");
    if (p.get("kind")) kind.value = p.get("kind");
    // Tiles or list: stays in this browser only.
    var view = function (w) {
      document.querySelectorAll(".tiles").forEach(function (x) {
        x.classList.toggle("list", w === "list");
      });
      document.querySelectorAll(".switch").forEach(function (b) {
        b.setAttribute("aria-pressed", String(b.getAttribute("data-view") === w));
      });
    };
    var switches = document.querySelector(".view");
    if (switches) switches.hidden = false;
    view(stored("catalogue-view") === "list" ? "list" : "tiles");
    document.querySelectorAll(".switch").forEach(function (b) {
      b.addEventListener("click", function () {
        view(b.getAttribute("data-view"));
        store("catalogue-view", b.getAttribute("data-view"));
      });
    });
    versionField.value = appVersion();
    [search, category, author, kind, versionField, onlyFitting, onlyLocal].forEach(function (x) {
      x.addEventListener(
        x.tagName === "INPUT" && x.type !== "checkbox" ? "input" : "change",
        function () {
          if (x === versionField) {
            var w = versionField.value.trim();
            if (!w || VERSION.test(w)) store("app-version", w);
          }
          filter();
        },
      );
    });
    filter();
  }

  // Package page: "fits / an older version fits / needs a newer app" under the head.
  var head = document.querySelector(".pkghead[data-versions]"),
    note = document.getElementById("app-fit");
  var showFit = function () {
    var versions = JSON.parse(head.getAttribute("data-versions") || "[]"),
      app = appVersion(),
      r = check(versions, app);
    note.className = "app-fit";
    note.textContent = "";
    if (!r) {
      var p = document.createElement("p");
      p.className = "quiet";
      p.textContent = texts.askVersion + " ";
      var input = document.createElement("input");
      input.inputMode = "decimal";
      input.placeholder = texts.versionPlaceholder || "";
      input.setAttribute("aria-label", texts.askVersion || "");
      input.addEventListener("change", function () {
        var w = input.value.trim();
        if (VERSION.test(w)) {
          store("app-version", w);
          showFit();
        }
      });
      p.appendChild(input);
      note.appendChild(p);
      return;
    }
    var text =
      r.fit === "yes"
        ? fill(texts.fitNote, { version: app })
        : r.fit === "older"
          ? fill(texts.olderNote, { version: app, needed: r.newest[1], fits: r.version })
          : fill(texts.noFitNote, { version: app, needed: lowest(r.newest[1]) });
    note.className = "app-fit " + r.fit;
    var line = document.createElement("p");
    line.textContent = text + " ";
    var change = document.createElement("button");
    change.type = "button";
    change.className = "link";
    change.textContent = texts.change || "";
    change.addEventListener("click", function () {
      store("app-version", "");
      showFit();
    });
    line.appendChild(change);
    note.appendChild(line);
    var button = head.querySelector(".install");
    if (button && r.fit === "older")
      button.setAttribute("data-install", head.getAttribute("data-package") + "@" + r.version);
  };
  if (head && note) showFit();

  // Address of one's own app, only in this browser.
  var dialog = document.getElementById("app-dialog");
  var input = document.getElementById("app-url");
  var error = document.getElementById("app-error");
  var pending = null;
  function ask(then) {
    pending = then || null;
    input.value = stored("app-address");
    error.hidden = true;
    dialog.showModal();
  }
  dialog.addEventListener("close", function () {
    if (dialog.returnValue !== "ok") return;
    var v = input.value.trim().replace(/\/+$/, "");
    if (!/^https?:\/\/[^\s/?#]+/i.test(v)) {
      error.textContent = texts.badAddress || "";
      error.hidden = false;
      dialog.showModal();
      return;
    }
    store("app-address", v);
    if (pending) pending(v);
  });
  document.addEventListener("click", function (ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    if (t.closest("[data-app-address]")) {
      ev.preventDefault();
      ask(null);
      return;
    }
    var b = t.closest("[data-install]");
    if (!b) return;
    ev.preventDefault();
    var what = b.getAttribute("data-install");
    var go = function (a) {
      // Only an http(s) address of the app: never a javascript: or data: address from storage.
      var url;
      try {
        url = new URL(a + body.getAttribute("data-install-path") + encodeURIComponent(what));
      } catch (e) {
        return;
      }
      if (url.protocol !== "https:" && url.protocol !== "http:") return;
      location.assign(url.href);
    };
    var a = stored("app-address");
    if (a) go(a);
    else ask(go);
  });
})();
