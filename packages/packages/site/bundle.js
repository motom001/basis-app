// Puts an offline bundle together in the browser: chosen packages with their dependencies, the unchanged archives
// (checked against the catalogue's SHA-256) and the signed catalogue, in one ZIP file the app reads with readBundle
// of @basis-app/packages. Nothing is sent anywhere; the files come from this website.
(function (root) {
  "use strict";
  var enc = new TextEncoder();

  var table = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(b) {
    var c = 0xffffffff;
    for (var i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  // ZIP without compression (the archives are compressed already), times set to zero.
  function zip(files) {
    var parts = [],
      central = [],
      offset = 0;
    files.forEach(function (f) {
      var name = enc.encode(f[0]),
        data = f[1],
        crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true);
      h.setUint16(4, 20, true);
      h.setUint16(6, 0x0800, true);
      h.setUint16(8, 0, true);
      h.setUint32(14, crc, true);
      h.setUint32(18, data.length, true);
      h.setUint32(22, data.length, true);
      h.setUint16(26, name.length, true);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true);
      c.setUint16(4, 20, true);
      c.setUint16(6, 20, true);
      c.setUint16(8, 0x0800, true);
      c.setUint32(16, crc, true);
      c.setUint32(20, data.length, true);
      c.setUint32(24, data.length, true);
      c.setUint16(28, name.length, true);
      c.setUint32(42, offset, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      central.push(new Uint8Array(c.buffer), name);
      offset += 30 + name.length + data.length;
    });
    var size = central.reduce(function (n, p) {
      return n + p.length;
    }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, size, true);
    end.setUint32(16, offset, true);
    var all = parts.concat(central, [new Uint8Array(end.buffer)]);
    var out = new Uint8Array(
      all.reduce(function (n, p) {
        return n + p.length;
      }, 0),
    );
    var at = 0;
    all.forEach(function (p) {
      out.set(p, at);
      at += p.length;
    });
    return out;
  }

  function newestFirst(a, b) {
    var x = a.version.split(".").map(Number),
      y = b.version.split(".").map(Number);
    for (var i = 0; i < 3; i++) if (x[i] !== y[i]) return y[i] - x[i];
    return 0;
  }

  // Chosen packages and their dependencies: newest version that fits the range and the app version.
  function resolve(catalogue, ids, app, fits) {
    var picked = {},
      order = [];
    function add(id, chosen, range) {
      var p = (catalogue.packages || []).filter(function (x) {
        return x.id === id;
      })[0];
      if (!p) throw new Error("not in the catalogue: " + id);
      if (picked[id]) {
        if (range && !fits(picked[id].v.version, range))
          throw new Error(id + " " + picked[id].v.version + " does not fit " + range);
        if (chosen) picked[id].chosen = true;
        return;
      }
      var v = (p.versions || [])
        .slice()
        .sort(newestFirst)
        .filter(function (x) {
          return (!app || fits(app, x.app)) && (!range || fits(x.version, range));
        })[0];
      if (!v) throw new Error("no version of " + id + " fits");
      picked[id] = { p: p, v: v, chosen: chosen };
      order.push(id);
      Object.keys(v.dependencies || {}).forEach(function (d) {
        add(d, false, v.dependencies[d]);
      });
    }
    ids.forEach(function (id) {
      add(id, true);
    });
    return order.sort().map(function (id) {
      return picked[id];
    });
  }

  async function hex(data) {
    var h = new Uint8Array(await root.crypto.subtle.digest("SHA-256", data));
    return Array.prototype.map
      .call(h, function (b) {
        return (b < 16 ? "0" : "") + b.toString(16);
      })
      .join("");
  }

  // Fetches catalogue, signature and archives relative to the catalogue address and builds the bundle.
  async function make(catalogueUrl, ids, app, get, fits, now) {
    var bytes = async function (url) {
      var r = await get(url);
      if (!r.ok) throw new Error(url + ": " + r.status);
      return new Uint8Array(await r.arrayBuffer());
    };
    var catalogueBytes = await bytes(catalogueUrl);
    var signature = await bytes(new URL("catalogue.sig", catalogueUrl).href);
    var catalogue = JSON.parse(new TextDecoder().decode(catalogueBytes));
    var list = resolve(catalogue, ids, app, fits);
    var entries = [],
      files = [];
    for (var i = 0; i < list.length; i++) {
      var x = list[i];
      var data = await bytes(new URL(x.v.archive, catalogueUrl).href);
      if ((await hex(data)) !== x.v.sha256)
        throw new Error(x.p.id + " " + x.v.version + ": the archive differs from the catalogue");
      var archive = "packages/" + x.p.id + "-" + x.v.version + ".zip";
      entries.push({
        id: x.p.id,
        version: x.v.version,
        name: x.p.name,
        archive: archive,
        sha256: x.v.sha256,
        size: data.length,
        chosen: x.chosen,
      });
      files.push([archive, data]);
    }
    var index = {
      kind: "basis-bundle",
      format: 1,
      created: new Date(now).toISOString(),
      source: catalogue.source || "",
      catalogue: catalogue.created || "",
      app: app || null,
      packages: entries,
    };
    var readme =
      [
        "basis-app offline bundle / Sammeldatei für die Offline-Installation",
        "",
        "Upload this file as it is. Do not unpack it.",
        "Lade diese Datei unverändert hoch. Nicht entpacken.",
        "",
      ]
        .concat(
          entries.map(function (p) {
            return (
              "- " + p.name + " " + p.version + (p.chosen ? "" : " (dependency / Abhängigkeit)")
            );
          }),
        )
        .join("\n") + "\n";
    return zip(
      [
        ["bundle.json", enc.encode(JSON.stringify(index, null, 2) + "\n")],
        ["README.txt", enc.encode(readme)],
        ["catalogue.json", catalogueBytes],
        ["catalogue.sig", signature],
      ].concat(files),
    );
  }

  root.BasisBundle = { crc32: crc32, zip: zip, resolve: resolve, make: make };

  var form = root.document && root.document.querySelector("[data-bundle]");
  if (!form) return;
  var button = form.querySelector("button");
  var status = form.querySelector("[data-status]");
  var chosen = function () {
    return Array.prototype.map.call(form.querySelectorAll("input[name=id]:checked"), function (i) {
      return i.value;
    });
  };
  form.addEventListener("change", function () {
    button.disabled = chosen().length === 0;
  });
  form.addEventListener("submit", async function (ev) {
    ev.preventDefault();
    button.disabled = true;
    status.textContent = "…";
    try {
      var app = null;
      try {
        app = localStorage.getItem("app-version");
      } catch (e) {
        // Storage not available (private mode, blocked): go on without it.
      }
      var url = new URL(form.getAttribute("data-catalogue"), location.href).href;
      var data = await make(url, chosen(), app, fetch, root.basisFits, Date.now());
      var a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([data], { type: "application/zip" }));
      a.download = "bundle-" + new Date().toISOString().slice(0, 10) + ".zip";
      document.body.appendChild(a);
      a.click();
      a.remove();
      status.textContent = (data.length / 1048576).toFixed(1) + " MB";
    } catch (e) {
      status.textContent = e.message;
    } finally {
      button.disabled = chosen().length === 0;
    }
  });
})(globalThis);
