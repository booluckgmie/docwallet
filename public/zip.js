/* A zip with stored (uncompressed) entries. PDFs and photos are already compressed. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.makeZip = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var table = [];
  for (var n = 0; n < 256; n++) {
    var c = n;
    for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  function crc32(data) {
    var c = 0xffffffff;
    for (var i = 0; i < data.length; i++) c = table[(c ^ data[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function header(size, fields) {
    var out = new Uint8Array(size), view = new DataView(out.buffer), at = 0;
    fields.forEach(function (f) {
      if (f[0] === 2) view.setUint16(at, f[1], true); else view.setUint32(at, f[1], true);
      at += f[0];
    });
    return out;
  }
  /* entries: [{name, data: Uint8Array}] */
  return function makeZip(entries) {
    var parts = [], central = [], offset = 0, centralSize = 0;
    var date = ((new Date().getFullYear() - 1980) << 9) | ((new Date().getMonth() + 1) << 5) | new Date().getDate();
    entries.forEach(function (e) {
      var name = new TextEncoder().encode(e.name), crc = crc32(e.data), len = e.data.length;
      var common = [[2, 20], [2, 0x0800], [2, 0], [2, 0], [2, date], [4, crc], [4, len], [4, len], [2, name.length], [2, 0]];
      parts.push(header(30, [[4, 0x04034b50]].concat(common)), name, e.data);
      central.push(header(46, [[4, 0x02014b50], [2, 20]].concat(common, [[2, 0], [2, 0], [2, 0], [4, 0], [4, offset]])), name);
      offset += 30 + name.length + len;
      centralSize += 46 + name.length;
    });
    var end = header(22, [[4, 0x06054b50], [2, 0], [2, 0], [2, entries.length], [2, entries.length], [4, centralSize], [4, offset], [2, 0]]);
    var all = parts.concat(central, [end]);
    var out = new Uint8Array(offset + centralSize + 22), at = 0;
    all.forEach(function (p) { out.set(p, at); at += p.length; });
    return out;
  };
});
