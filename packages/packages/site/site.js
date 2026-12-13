// Catalogue website: filters and search, the app version from the fragment, and "install in my app".
// The app version comes only in the fragment (#app=X.Y.Z), which no server sees; the app address stays in
// localStorage of this browser. Nothing is sent anywhere.
(function () {
  "use strict";
  var body = document.body;
  var texts = {};
  try {
    texts = JSON.parse(body.getAttribute("data-texts") || "{}");
  } catch (e) {
    // Storage not available (private mode, blocked): go on without it.
  }

  // App version from the fragment, kept for the next visit; the fragment is removed from the address.
  var m = /(?:^#|&)app=(\d+\.\d+\.\d+)/.exec(location.hash);
  if (m) {
    try {
      localStorage.setItem("app-version", m[1]);
    } catch (e) {
      // Storage not available (private mode, blocked): go on without it.
    }
    history.replaceState(null, "", location.pathname + location.search);
  }
  var appVersion = null;
  try {
    appVersion = localStorage.getItem("app-version");
  } catch (e) {
    // Storage not available (private mode, blocked): go on without it.
  }

  function parts(v) {
    return v.split(".").map(Number);
  }
  function compare(a, b) {
    var x = parts(a),
      y = parts(b);
    for (var i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return 0;
  }
  // Same ranges as the package manager: >=, >, =, ^, ~ and an optional upper bound " <X.Y.Z".
  function fits(version, range) {
    var r = /^(>=|>|=|\^|~)?(\d+\.\d+\.\d+)( <(\d+\.\d+\.\d+))?$/.exec(range || "");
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

  if (appVersion) {
    document.querySelectorAll("[data-app]").forEach(function (el) {
      if (fits(appVersion, el.getAttribute("data-app"))) return;
      if (el.classList.contains("tile")) {
        el.classList.add("too-new");
        el.title = texts.tooNew || "";
      } else {
        el.disabled = true;
        var note = el.parentNode.querySelector("[data-too-new]");
        if (note) {
          note.textContent = texts.tooNew || "";
          note.hidden = false;
        }
      }
    });
  }

  // Filters: category, with code, search. Without JavaScript every package is simply listed.
  var filters = document.querySelector("[data-filters]");
  if (filters) {
    filters.hidden = false;
    var category = "";
    var search = filters.querySelector("[data-search]");
    var codeOnly = filters.querySelector("[data-code-only]");
    var none = document.querySelector("[data-none]");
    var apply = function () {
      var q = (search.value || "").trim().toLowerCase();
      var shown = 0;
      document.querySelectorAll("[data-all] .tile").forEach(function (t) {
        var ok =
          (!category ||
            (" " + t.getAttribute("data-categories") + " ").indexOf(" " + category + " ") >= 0) &&
          (!codeOnly.checked || t.getAttribute("data-code") === "true") &&
          (!q || t.getAttribute("data-search").indexOf(q) >= 0);
        t.hidden = !ok;
        if (ok) shown++;
      });
      none.hidden = shown > 0;
    };
    filters.querySelectorAll("[data-category]").forEach(function (b) {
      b.addEventListener("click", function () {
        category = b.getAttribute("data-category");
        filters.querySelectorAll("[data-category]").forEach(function (x) {
          x.setAttribute("aria-pressed", String(x === b));
        });
        apply();
      });
    });
    search.addEventListener("input", apply);
    codeOnly.addEventListener("change", apply);
  }

  // Address of one's own app, only in this browser.
  var dialog = document.getElementById("app-dialog");
  var input = document.getElementById("app-url");
  var error = document.getElementById("app-error");
  var pending = null;
  function address() {
    try {
      return localStorage.getItem("app-address");
    } catch (e) {
      return null;
    }
  }
  function ask(then) {
    pending = then || null;
    input.value = address() || "";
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
    try {
      localStorage.setItem("app-address", v);
    } catch (e) {
      // Storage not available (private mode, blocked): go on without it.
    }
    if (pending) pending(v);
  });
  document.querySelectorAll("[data-app-address]").forEach(function (b) {
    b.addEventListener("click", function () {
      ask(null);
    });
  });
  document.querySelectorAll("[data-install]").forEach(function (b) {
    b.addEventListener("click", function () {
      var what = b.getAttribute("data-install");
      var go = function (a) {
        location.href = a + body.getAttribute("data-install-path") + encodeURIComponent(what);
      };
      var a = address();
      if (a) go(a);
      else ask(go);
    });
  });
})();
