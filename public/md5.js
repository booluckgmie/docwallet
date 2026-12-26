/* MD5, to match Drive's md5Checksum when spotting duplicate uploads. Not used for security. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.md5Hex = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  var K = [];
  for (var i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
  return function md5Hex(bytes) {
    var n = bytes.length, size = (((n + 8) >> 6) + 1) * 64;
    var buf = new Uint8Array(size);
    buf.set(bytes);
    buf[n] = 0x80;
    var view = new DataView(buf.buffer);
    view.setUint32(size - 8, (n * 8) >>> 0, true);
    view.setUint32(size - 4, Math.floor(n / 536870912), true);
    var h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
    for (var off = 0; off < size; off += 64) {
      var a = h[0], b = h[1], c = h[2], d = h[3];
      for (var j = 0; j < 64; j++) {
        var f, g;
        if (j < 16) { f = (b & c) | (~b & d); g = j; }
        else if (j < 32) { f = (d & b) | (~d & c); g = (5 * j + 1) % 16; }
        else if (j < 48) { f = b ^ c ^ d; g = (3 * j + 5) % 16; }
        else { f = c ^ (b | ~d); g = (7 * j) % 16; }
        var x = (a + f + K[j] + view.getUint32(off + g * 4, true)) | 0;
        var r = S[(j >> 4) * 4 + (j % 4)];
        a = d; d = c; c = b;
        b = (b + ((x << r) | (x >>> (32 - r)))) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
    }
    var out = '';
    h.forEach(function (w) {
      for (var k = 0; k < 4; k++) out += ('0' + ((w >>> (k * 8)) & 255).toString(16)).slice(-2);
    });
    return out;
  };
});
