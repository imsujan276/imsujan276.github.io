/* Download several files as one ZIP, made in the browser.
   downloadZip([{ name, blob }], "pictures.zip")                             */
(function () {
  "use strict";

  // A plain ZIP file without compression: the pictures are compressed already.
  var table = null;
  function crc32(b) {
    if (!table) {
      table = new Uint32Array(256);
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        table[n] = c >>> 0;
      }
    }
    var r = 0xFFFFFFFF;
    for (var i = 0; i < b.length; i++) r = table[(r ^ b[i]) & 255] ^ (r >>> 8);
    return (r ^ 0xFFFFFFFF) >>> 0;
  }

  function zip(files) {
    var parts = [], list = [], at = 0, now = new Date();
    var time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1;
    var date = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate();
    files.forEach(function (f) {
      var nm = new TextEncoder().encode(f.name), crc = crc32(f.data);
      var common = function (v, o) {           // fields that both headers share
        v.setUint16(o, 20, true);
        v.setUint16(o + 2, 0x0800, true);      // file name is UTF-8, so Nepali names work
        v.setUint16(o + 4, 0, true);
        v.setUint16(o + 6, time, true);
        v.setUint16(o + 8, date, true);
        v.setUint32(o + 10, crc, true);
        v.setUint32(o + 14, f.data.length, true);
        v.setUint32(o + 18, f.data.length, true);
        v.setUint16(o + 22, nm.length, true);
      };
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true);
      common(h, 4);
      parts.push(h.buffer, nm, f.data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true);
      c.setUint16(4, 20, true);
      common(c, 6);
      c.setUint32(42, at, true);
      list.push(c.buffer, nm);
      at += 30 + nm.length + f.data.length;
    });
    var dir = list.reduce(function (t, p) { return t + p.byteLength; }, 0);
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true);
    e.setUint16(8, files.length, true);
    e.setUint16(10, files.length, true);
    e.setUint32(12, dir, true);
    e.setUint32(16, at, true);
    return new Blob(parts.concat(list, [e.buffer]), { type: "application/zip" });
  }

  // Two files with the same name would overwrite each other when unpacked.
  function unique(files) {
    var used = {};
    return files.map(function (f) {
      var n = f.name, i = 2;
      while (used[n.toLowerCase()]) n = f.name.replace(/(\.[^.]*)?$/, "-" + i++ + "$1");
      used[n.toLowerCase()] = true;
      return { name: n, blob: f.blob };
    });
  }

  window.downloadZip = function (files, zipName) {
    return Promise.all(unique(files).map(function (f) {
      return f.blob.arrayBuffer().then(function (b) { return { name: f.name, data: new Uint8Array(b) }; });
    })).then(function (list) {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(zip(list));
      a.download = zipName;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    });
  };
})();
