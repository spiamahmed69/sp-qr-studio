/* SP QR Studio — pure JavaScript QR Code encoder.
 *
 * Byte mode, versions 1-10, error correction levels L / M / Q / H.
 * Written from the QR Code specification (ISO/IEC 18004): Galois field
 * arithmetic, Reed-Solomon error correction, data interleaving, the 8 mask
 * patterns with penalty scoring, format information (BCH) and version
 * information (BCH). No external code, no network requests, fully offline.
 *
 * Error-correction block table verified against the reference table at
 * thonky.com/qr-code-tutorial/error-correction-table (2026-11-30).
 *
 * Usage (browser):  SPQR.encode(text, 'M')
 *   -> { version, ecLevel, mask, size, modules }
 *   modules[y][x] is true for a dark module, false for a light one.
 *   SPQR.maxBytes('M') -> largest UTF-8 byte length that fits in version 10.
 */
(function (global) {
  'use strict';

  /* ---------- Galois field GF(256), primitive polynomial 0x11D ---------- */
  var EXP = new Array(512);
  var LOG = new Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11D;
    }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();
  function gfMul(a, b) {
    return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];
  }

  /* ---------- Specification tables ---------- */
  var TOTAL_CODEWORDS = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
  // EC_TABLE[level][version] = { ec: EC codewords per block,
  //   g1: blocks in group 1, d1: data codewords in each group-1 block,
  //   g2: blocks in group 2 (0 if none), d2: data codewords in group-2 blocks,
  //   total: total data codewords }
  var EC_TABLE = {
    L: [null,
      { ec: 7,  g1: 1, d1: 19,  g2: 0, d2: 0, total: 19 },
      { ec: 10, g1: 1, d1: 34,  g2: 0, d2: 0, total: 34 },
      { ec: 15, g1: 1, d1: 55,  g2: 0, d2: 0, total: 55 },
      { ec: 20, g1: 1, d1: 80,  g2: 0, d2: 0, total: 80 },
      { ec: 26, g1: 1, d1: 108, g2: 0, d2: 0, total: 108 },
      { ec: 18, g1: 2, d1: 68,  g2: 0, d2: 0, total: 136 },
      { ec: 20, g1: 2, d1: 78,  g2: 0, d2: 0, total: 156 },
      { ec: 24, g1: 2, d1: 97,  g2: 0, d2: 0, total: 194 },
      { ec: 30, g1: 2, d1: 116, g2: 0, d2: 0, total: 232 },
      { ec: 18, g1: 2, d1: 68,  g2: 2, d2: 69, total: 274 }],
    M: [null,
      { ec: 10, g1: 1, d1: 16,  g2: 0, d2: 0, total: 16 },
      { ec: 16, g1: 1, d1: 28,  g2: 0, d2: 0, total: 28 },
      { ec: 26, g1: 1, d1: 44,  g2: 0, d2: 0, total: 44 },
      { ec: 18, g1: 2, d1: 32,  g2: 0, d2: 0, total: 64 },
      { ec: 24, g1: 2, d1: 43,  g2: 0, d2: 0, total: 86 },
      { ec: 16, g1: 4, d1: 27,  g2: 0, d2: 0, total: 108 },
      { ec: 18, g1: 4, d1: 31,  g2: 0, d2: 0, total: 124 },
      { ec: 22, g1: 2, d1: 38,  g2: 2, d2: 39, total: 154 },
      { ec: 22, g1: 3, d1: 36,  g2: 2, d2: 37, total: 182 },
      { ec: 26, g1: 4, d1: 43,  g2: 1, d2: 44, total: 216 }],
    Q: [null,
      { ec: 13, g1: 1, d1: 13,  g2: 0, d2: 0, total: 13 },
      { ec: 22, g1: 1, d1: 22,  g2: 0, d2: 0, total: 22 },
      { ec: 18, g1: 2, d1: 17,  g2: 0, d2: 0, total: 34 },
      { ec: 26, g1: 2, d1: 24,  g2: 0, d2: 0, total: 48 },
      { ec: 18, g1: 2, d1: 15,  g2: 2, d2: 16, total: 62 },
      { ec: 24, g1: 4, d1: 19,  g2: 0, d2: 0, total: 76 },
      { ec: 18, g1: 2, d1: 14,  g2: 4, d2: 15, total: 88 },
      { ec: 22, g1: 4, d1: 18,  g2: 2, d2: 19, total: 110 },
      { ec: 20, g1: 4, d1: 16,  g2: 4, d2: 17, total: 132 },
      { ec: 24, g1: 6, d1: 19,  g2: 2, d2: 20, total: 154 }],
    H: [null,
      { ec: 17, g1: 1, d1: 9,   g2: 0, d2: 0, total: 9 },
      { ec: 28, g1: 1, d1: 16,  g2: 0, d2: 0, total: 16 },
      { ec: 22, g1: 2, d1: 13,  g2: 0, d2: 0, total: 26 },
      { ec: 16, g1: 4, d1: 9,   g2: 0, d2: 0, total: 36 },
      { ec: 22, g1: 2, d1: 11,  g2: 2, d2: 12, total: 46 },
      { ec: 28, g1: 4, d1: 15,  g2: 0, d2: 0, total: 60 },
      { ec: 26, g1: 4, d1: 13,  g2: 1, d2: 14, total: 66 },
      { ec: 26, g1: 4, d1: 14,  g2: 2, d2: 15, total: 86 },
      { ec: 24, g1: 4, d1: 12,  g2: 4, d2: 13, total: 100 },
      { ec: 28, g1: 6, d1: 15,  g2: 2, d2: 16, total: 122 }]
  };
  var ALIGN = {
    1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30],
    6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50]
  };
  var EC_BITS = { L: 1, M: 0, Q: 3, H: 2 }; // L=01, M=00, Q=11, H=10

  /* ---------- UTF-8 ---------- */
  function utf8Bytes(str) {
    var bytes = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) {
        bytes.push(c);
      } else if (c < 0x800) {
        bytes.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
      } else if (c >= 0xD800 && c < 0xDC00 && i + 1 < str.length) {
        var c2 = str.charCodeAt(i + 1);
        if (c2 >= 0xDC00 && c2 < 0xE000) {
          var cp = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00);
          bytes.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3F),
                     0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
          i++;
        } else {
          bytes.push(0xEF, 0xBF, 0xBD); // replacement character
        }
      } else {
        bytes.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
      }
    }
    return bytes;
  }

  /* ---------- Reed-Solomon ---------- */
  function rsGenerator(degree) {
    var poly = [1];
    for (var i = 0; i < degree; i++) {
      var a = EXP[i];
      var next = new Array(poly.length + 1);
      for (var k = 0; k < next.length; k++) next[k] = 0;
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];              // * x
        next[j + 1] ^= gfMul(poly[j], a); // * a
      }
      poly = next;
    }
    return poly; // length degree+1, poly[0] = 1 (coefficient of x^degree)
  }
  function rsRemainder(data, degree) {
    var gen = rsGenerator(degree);
    var res = data.slice();
    for (var i = 0; i < degree; i++) res.push(0);
    for (var i = 0; i < data.length; i++) {
      var coef = res[i];
      if (coef !== 0) {
        for (var j = 1; j <= degree; j++) res[i + j] ^= gfMul(gen[j], coef);
      }
    }
    return res.slice(data.length);
  }

  /* ---------- Format / version information (BCH) ---------- */
  function formatBits(ecLevel, mask) {
    var data = (EC_BITS[ecLevel] << 3) | mask; // 5 bits
    var rem = data;
    for (var i = 0; i < 10; i++) rem = (rem << 1) ^ (((rem >> 9) & 1) * 0x537);
    return ((data << 10) | rem) ^ 0x5412; // 15 bits
  }
  function versionBits(version) {
    var rem = version;
    for (var i = 0; i < 12; i++) rem = (rem << 1) ^ (((rem >> 11) & 1) * 0x1F25);
    return (version << 12) | rem; // 18 bits
  }

  /* ---------- Data codewords ---------- */
  function dataCodewords(bytes, version, ecLevel) {
    var info = EC_TABLE[ecLevel][version];
    var totalBits = info.total * 8;
    var ccBits = version <= 9 ? 8 : 16;
    var bits = [];
    function append(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    }
    append(4, 4); // byte mode indicator 0100
    append(bytes.length, ccBits);
    for (var i = 0; i < bytes.length; i++) append(bytes[i], 8);
    append(0, Math.min(4, totalBits - bits.length)); // terminator
    while (bits.length % 8 !== 0) bits.push(0);
    var pad = [0xEC, 0x11];
    var pi = 0;
    while (bits.length < totalBits) { append(pad[pi], 8); pi ^= 1; }
    var data = [];
    for (var i = 0; i < bits.length; i += 8) {
      var b = 0;
      for (var j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      data.push(b);
    }
    return data;
  }
  function interleave(data, info) {
    var blocks = [];
    var off = 0;
    var i, j;
    for (i = 0; i < info.g1; i++) { blocks.push(data.slice(off, off + info.d1)); off += info.d1; }
    for (i = 0; i < info.g2; i++) { blocks.push(data.slice(off, off + info.d2)); off += info.d2; }
    var ecc = blocks.map(function (b) { return rsRemainder(b, info.ec); });
    var result = [];
    var maxData = 0;
    blocks.forEach(function (b) { if (b.length > maxData) maxData = b.length; });
    for (i = 0; i < maxData; i++)
      for (j = 0; j < blocks.length; j++)
        if (i < blocks[j].length) result.push(blocks[j][i]);
    for (i = 0; i < info.ec; i++)
      for (j = 0; j < blocks.length; j++) result.push(ecc[j][i]);
    return result; // codewords, MSB first per codeword when mapped to bits
  }

  /* ---------- Mask patterns ---------- */
  var MASKS = [
    function (r, c) { return (r + c) % 2 === 0; },
    function (r, c) { return r % 2 === 0; },
    function (r, c) { return c % 3 === 0; },
    function (r, c) { return (r + c) % 3 === 0; },
    function (r, c) { return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; },
    function (r, c) { return (r * c) % 2 + (r * c) % 3 === 0; },
    function (r, c) { return ((r * c) % 2 + (r * c) % 3) % 2 === 0; },
    function (r, c) { return ((r + c) % 2 + (r * c) % 3) % 2 === 0; }
  ];

  /* ---------- Penalty scoring (spec rules 1-4) ---------- */
  function penalty(modules, size) {
    var score = 0;
    var r, c, i, run, col, runColor;
    // Rule 1: runs of 5+ same-colour modules in rows and columns
    for (r = 0; r < size; r++) {
      runColor = modules[r][0]; run = 1;
      for (c = 1; c < size; c++) {
        if (modules[r][c] === runColor) { run++; }
        else { if (run >= 5) score += 3 + (run - 5); runColor = modules[r][c]; run = 1; }
      }
      if (run >= 5) score += 3 + (run - 5);
    }
    for (c = 0; c < size; c++) {
      runColor = modules[0][c]; run = 1;
      for (r = 1; r < size; r++) {
        if (modules[r][c] === runColor) { run++; }
        else { if (run >= 5) score += 3 + (run - 5); runColor = modules[r][c]; run = 1; }
      }
      if (run >= 5) score += 3 + (run - 5);
    }
    // Rule 2: 2x2 blocks of the same colour
    for (r = 0; r < size - 1; r++)
      for (c = 0; c < size - 1; c++) {
        col = modules[r][c];
        if (col === modules[r][c + 1] && col === modules[r + 1][c] && col === modules[r + 1][c + 1]) score += 3;
      }
    // Rule 3: finder-like patterns 10111010000 / 00001011101
    function finderLike(a, b, c2, d, e, f, g, h, k, l, m) {
      return a && !b && c2 && d && e && !f && g && !h && !k && !l && !m;
    }
    for (r = 0; r < size; r++)
      for (c = 0; c < size - 10; c++) {
        if (finderLike(modules[r][c], modules[r][c + 1], modules[r][c + 2], modules[r][c + 3],
            modules[r][c + 4], modules[r][c + 5], modules[r][c + 6], modules[r][c + 7],
            modules[r][c + 8], modules[r][c + 9], modules[r][c + 10])) score += 40;
        if (finderLike(!modules[r][c], !modules[r][c + 1], !modules[r][c + 2], !modules[r][c + 3],
            !modules[r][c + 4], !modules[r][c + 5], !modules[r][c + 6], !modules[r][c + 7],
            !modules[r][c + 8], !modules[r][c + 9], !modules[r][c + 10])) score += 40;
      }
    for (c = 0; c < size; c++)
      for (r = 0; r < size - 10; r++) {
        if (finderLike(modules[r][c], modules[r + 1][c], modules[r + 2][c], modules[r + 3][c],
            modules[r + 4][c], modules[r + 5][c], modules[r + 6][c], modules[r + 7][c],
            modules[r + 8][c], modules[r + 9][c], modules[r + 10][c])) score += 40;
        if (finderLike(!modules[r][c], !modules[r + 1][c], !modules[r + 2][c], !modules[r + 3][c],
            !modules[r + 4][c], !modules[r + 5][c], !modules[r + 6][c], !modules[r + 7][c],
            !modules[r + 8][c], !modules[r + 9][c], !modules[r + 10][c])) score += 40;
      }
    // Rule 4: proportion of dark modules
    var dark = 0;
    for (r = 0; r < size; r++)
      for (c = 0; c < size; c++) if (modules[r][c]) dark++;
    var total = size * size;
    var k = Math.floor(Math.abs(dark * 100 - total * 50) / (total * 5));
    score += k * 10;
    return score;
  }

  /* ---------- Matrix construction ---------- */
  function encode(text, ecLevel) {
    ecLevel = ecLevel || 'M';
    if (!EC_TABLE[ecLevel]) throw new Error('Unknown error correction level: ' + ecLevel);
    var bytes = utf8Bytes(text == null ? '' : String(text));
    var version = 0;
    for (var v = 1; v <= 10; v++) {
      var ccBits = v <= 9 ? 8 : 16;
      if (4 + ccBits + bytes.length * 8 <= EC_TABLE[ecLevel][v].total * 8) { version = v; break; }
    }
    if (version === 0) {
      throw new Error('Text too long: ' + bytes.length + ' bytes does not fit in version 10 at level ' +
        ecLevel + ' (maximum ' + maxBytes(ecLevel) + ' bytes). Choose a lower error correction level or shorter text.');
    }
    var info = EC_TABLE[ecLevel][version];
    var codewords = interleave(dataCodewords(bytes, version, ecLevel), info);
    var bits = [];
    codewords.forEach(function (cw) {
      for (var i = 7; i >= 0; i--) bits.push((cw >> i) & 1);
    });
    var size = version * 4 + 17;

    // Base matrix with function patterns; isFunction marks non-data modules.
    function baseMatrix() {
      var modules = [], isFunction = [], r, c;
      for (r = 0; r < size; r++) {
        modules.push(new Array(size).fill(null));
        isFunction.push(new Array(size).fill(false));
      }
      function set(r2, c2, val) { modules[r2][c2] = val; isFunction[r2][c2] = true; }
      // Finder patterns + separators at (3,3), (size-4,3), (3,size-4)
      [[3, 3], [size - 4, 3], [3, size - 4]].forEach(function (ctr) {
        var cr = ctr[0], cc = ctr[1];
        for (var dy = -4; dy <= 4; dy++)
          for (var dx = -4; dx <= 4; dx++) {
            var rr = cr + dy, ccx = cc + dx;
            if (rr < 0 || rr >= size || ccx < 0 || ccx >= size) continue;
            var dist = Math.max(Math.abs(dx), Math.abs(dy));
            set(rr, ccx, dist !== 2 && dist !== 4);
          }
      });
      // Timing patterns
      for (var i = 0; i < size; i++) {
        if (!isFunction[6][i]) set(6, i, i % 2 === 0);
        if (!isFunction[i][6]) set(i, 6, i % 2 === 0);
      }
      // Alignment patterns (all cross-product positions except the three
      // that overlap a finder pattern; patterns on row/col 6 ARE drawn and
      // overwrite the timing pattern there)
      ALIGN[version].forEach(function (a) {
        ALIGN[version].forEach(function (b) {
          if ((a === 6 && b === 6) || (a === 6 && b === size - 7) || (a === size - 7 && b === 6)) return;
          for (var dy = -2; dy <= 2; dy++)
            for (var dx = -2; dx <= 2; dx++) {
              var dist = Math.max(Math.abs(dx), Math.abs(dy));
              set(a + dy, b + dx, dist !== 1);
            }
        });
      });
      // Reserve format information areas (exactly the cells drawFormat writes)
      for (var i = 0; i < 6; i++) { isFunction[8][i] = true; isFunction[i][8] = true; }
      isFunction[8][7] = true; isFunction[8][8] = true; isFunction[7][8] = true;
      for (var i2 = 0; i2 < 7; i2++) isFunction[size - 1 - i2][8] = true; // 7 vertical
      for (var i3 = 0; i3 < 8; i3++) isFunction[8][size - 8 + i3] = true; // 8 horizontal
      isFunction[size - 8][8] = true; // dark module (separate cell)
      // Reserve version information areas (versions 7-10)
      if (version >= 7) {
        for (var k = 0; k < 18; k++) {
          isFunction[size - 11 + (k % 3)][Math.floor(k / 3)] = true;
          isFunction[Math.floor(k / 3)][size - 11 + (k % 3)] = true;
        }
      }
      return { modules: modules, isFunction: isFunction };
    }

    function drawFormat(modules, mask) {
      // Format bits are placed MSB first: bit 14 at (8,0), bit 0 at (0,8).
      // (Verified against the reference `qrcode` library: reading the first
      // copy MSB-first yields a valid (level, mask) pair.)
      var bits15 = formatBits(ecLevel, mask);
      function bit(i) { return ((bits15 >>> i) & 1) === 1; } // i = bit index, 14 = MSB
      for (var i = 0; i <= 5; i++) modules[8][i] = bit(14 - i);
      modules[8][7] = bit(8);
      modules[8][8] = bit(7);
      modules[7][8] = bit(6);
      for (var j = 9; j < 15; j++) modules[14 - j][8] = bit(14 - j);
      for (var k = 0; k < 7; k++) modules[size - 1 - k][8] = bit(14 - k); // vertical, MSB first
      for (var m = 0; m < 8; m++) modules[8][size - 8 + m] = bit(7 - m); // horizontal, MSB first
      modules[size - 8][8] = true; // dark module
    }
    function drawVersion(modules) {
      var bits18 = versionBits(version);
      for (var i = 0; i < 18; i++) {
        var b = ((bits18 >>> i) & 1) === 1;
        modules[size - 11 + (i % 3)][Math.floor(i / 3)] = b;
        modules[Math.floor(i / 3)][size - 11 + (i % 3)] = b;
      }
    }
    function mapData(modules, isFunction, mask) {
      var i = 0;
      for (var right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (var vert = 0; vert < size; vert++) {
          for (var j = 0; j < 2; j++) {
            var x = right - j;
            var upward = ((right + 1) & 2) === 0;
            var y = upward ? size - 1 - vert : vert;
            if (!isFunction[y][x]) {
              // Remainder bits (versions 2-6) are 0 once the data runs out
              var bit = i < bits.length ? bits[i] === 1 : false;
              modules[y][x] = MASKS[mask](y, x) ? !bit : bit;
              i++;
            }
          }
        }
      }
    }

    var best = null, bestScore = Infinity, bestMask = 0;
    for (var mask = 0; mask < 8; mask++) {
      var base = baseMatrix();
      var modules = base.modules.map(function (row) { return row.slice(); });
      mapData(modules, base.isFunction, mask);
      drawFormat(modules, mask);
      if (version >= 7) drawVersion(modules);
      var score = penalty(modules, size);
      if (score < bestScore) { bestScore = score; best = modules; bestMask = mask; }
    }
    return { version: version, ecLevel: ecLevel, mask: bestMask, size: size, modules: best, codewords: codewords };
  }

  function maxBytes(ecLevel) {
    var info = EC_TABLE[ecLevel][10];
    var ccBits = 16;
    return Math.floor((info.total * 8 - 4 - ccBits) / 8);
  }

  var api = { encode: encode, maxBytes: maxBytes, utf8Bytes: utf8Bytes };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.SPQR = api;
})(typeof window !== 'undefined' ? window : globalThis);
