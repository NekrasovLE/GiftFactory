// Copyright NekrasovLE. All Rights Reserved.
// Offline zero-dependency ISO/IEC 18004 QR Code generator (Byte mode, UTF-8, ECC Level M, Versions 1–6).
// Exposes window.GiftFactoryQR = { encodeMatrix, toSvg } in browsers and module.exports in Node.js.
(function (root) {
  'use strict';

  // Error Correction Level M parameters for Versions 1..6 (max 106 UTF-8 bytes)
  var VERSIONS_M = [
    null,
    { version: 1, size: 21, totalData: 16, ecPerBlock: 10, blocks: [16], align: [] },
    { version: 2, size: 25, totalData: 28, ecPerBlock: 16, blocks: [28], align: [6, 18] },
    { version: 3, size: 29, totalData: 44, ecPerBlock: 26, blocks: [44], align: [6, 22] },
    { version: 4, size: 33, totalData: 64, ecPerBlock: 18, blocks: [32, 32], align: [6, 26] },
    { version: 5, size: 37, totalData: 86, ecPerBlock: 24, blocks: [43, 43], align: [6, 30] },
    { version: 6, size: 41, totalData: 108, ecPerBlock: 16, blocks: [27, 27, 27, 27], align: [6, 34] },
  ];

  // GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
  var GF_EXP = new Uint8Array(512);
  var GF_LOG = new Uint8Array(256);
  (function initGaloisField() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) {
      GF_EXP[j] = GF_EXP[j - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function polyMul(a, b) {
    var res = new Uint8Array(a.length + b.length - 1);
    for (var i = 0; i < a.length; i++) {
      for (var j = 0; j < b.length; j++) {
        res[i + j] ^= gfMul(a[i], b[j]);
      }
    }
    return res;
  }

  function rsGeneratorPoly(degree) {
    var poly = new Uint8Array([1]);
    for (var i = 0; i < degree; i++) {
      poly = polyMul(poly, new Uint8Array([1, GF_EXP[i]]));
    }
    return poly;
  }

  function rsComputeEc(data, ecCount) {
    var gen = rsGeneratorPoly(ecCount);
    var msg = new Uint8Array(data.length + ecCount);
    msg.set(data, 0);
    for (var i = 0; i < data.length; i++) {
      var factor = msg[i];
      if (factor !== 0) {
        for (var j = 0; j < gen.length; j++) {
          msg[i + j] ^= gfMul(gen[j], factor);
        }
      }
    }
    return msg.slice(data.length);
  }

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    var bytes = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) {
        bytes.push(c);
      } else if (c < 0x800) {
        bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else {
        bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return new Uint8Array(bytes);
  }

  function pickVersionSpec(byteLen) {
    // Byte mode header: 4 bits mode + 8 bits length (for versions 1..9) + 4 terminator bits max -> need ceil((12 + byteLen*8)/8) = byteLen + 2 bytes
    for (var v = 1; v < VERSIONS_M.length; v++) {
      if (byteLen + 2 <= VERSIONS_M[v].totalData) {
        return VERSIONS_M[v];
      }
    }
    throw new Error('QR payload too long (max 106 UTF-8 bytes): ' + byteLen);
  }

  function buildDataCodewords(bytes, spec) {
    var bits = [];
    function pushBits(val, count) {
      for (var i = count - 1; i >= 0; i--) {
        bits.push((val >>> i) & 1);
      }
    }

    // Mode indicator: Byte = 0100
    pushBits(0b0100, 4);
    // Character count indicator: 8 bits for Versions 1..9
    pushBits(bytes.length, 8);
    // Payload bytes
    for (var i = 0; i < bytes.length; i++) {
      pushBits(bytes[i], 8);
    }
    // Terminator (up to 4 zero bits)
    var totalBits = spec.totalData * 8;
    var termLen = Math.min(4, totalBits - bits.length);
    pushBits(0, termLen);
    // Pad to byte boundary
    while (bits.length % 8 !== 0) {
      bits.push(0);
    }

    var codewords = new Uint8Array(spec.totalData);
    var idx = 0;
    for (var b = 0; b < bits.length; b += 8) {
      var val = 0;
      for (var k = 0; k < 8; k++) {
        val = (val << 1) | bits[b + k];
      }
      codewords[idx++] = val;
    }

    // Alternate pad bytes 0xEC, 0x11
    var padIdx = 0;
    while (idx < spec.totalData) {
      codewords[idx++] = padIdx % 2 === 0 ? 0xec : 0x11;
      padIdx++;
    }
    return codewords;
  }

  function interleaveBlocks(dataCodewords, spec) {
    var dataBlocks = [];
    var ecBlocks = [];
    var offset = 0;
    var maxDataLen = 0;

    for (var b = 0; b < spec.blocks.length; b++) {
      var len = spec.blocks[b];
      var block = dataCodewords.slice(offset, offset + len);
      offset += len;
      dataBlocks.push(block);
      ecBlocks.push(rsComputeEc(block, spec.ecPerBlock));
      if (len > maxDataLen) maxDataLen = len;
    }

    var out = [];
    for (var i = 0; i < maxDataLen; i++) {
      for (var db = 0; db < dataBlocks.length; db++) {
        if (i < dataBlocks[db].length) out.push(dataBlocks[db][i]);
      }
    }
    for (var e = 0; e < spec.ecPerBlock; e++) {
      for (var eb = 0; eb < ecBlocks.length; eb++) {
        out.push(ecBlocks[eb][e]);
      }
    }
    return new Uint8Array(out);
  }

  function createEmptyGrid(size) {
    var g = new Array(size);
    for (var r = 0; r < size; r++) {
      g[r] = new Array(size).fill(false);
    }
    return g;
  }

  function setFunctionModule(modules, isFunc, r, c, dark) {
    if (r < 0 || c < 0 || r >= modules.length || c >= modules.length) return;
    modules[r][c] = Boolean(dark);
    isFunc[r][c] = true;
  }

  function placeFinderPattern(modules, isFunc, topR, leftC) {
    for (var dr = -1; dr <= 7; dr++) {
      for (var dc = -1; dc <= 7; dc++) {
        var r = topR + dr;
        var c = leftC + dc;
        if (r < 0 || c < 0 || r >= modules.length || c >= modules.length) continue;
        var inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        var dark = false;
        if (inOuter) {
          var onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          var inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          dark = onBorder || inCenter;
        }
        setFunctionModule(modules, isFunc, r, c, dark);
      }
    }
  }

  function placeAlignmentPattern(modules, isFunc, centerR, centerC) {
    for (var dr = -2; dr <= 2; dr++) {
      for (var dc = -2; dc <= 2; dc++) {
        var dist = Math.max(Math.abs(dr), Math.abs(dc));
        setFunctionModule(modules, isFunc, centerR + dr, centerC + dc, dist !== 1);
      }
    }
  }

  function buildBaseMatrix(spec) {
    var size = spec.size;
    var modules = createEmptyGrid(size);
    var isFunc = createEmptyGrid(size);

    // 1. Finder patterns + separators
    placeFinderPattern(modules, isFunc, 0, 0);
    placeFinderPattern(modules, isFunc, 0, size - 7);
    placeFinderPattern(modules, isFunc, size - 7, 0);

    // 2. Timing patterns
    for (var i = 8; i < size - 8; i++) {
      var dark = i % 2 === 0;
      setFunctionModule(modules, isFunc, 6, i, dark);
      setFunctionModule(modules, isFunc, i, 6, dark);
    }

    // 3. Alignment patterns (skip corners overlapping finders)
    var pos = spec.align;
    for (var ar = 0; ar < pos.length; ar++) {
      for (var ac = 0; ac < pos.length; ac++) {
        var cr = pos[ar];
        var cc = pos[ac];
        if (isFunc[cr][cc]) continue;
        placeAlignmentPattern(modules, isFunc, cr, cc);
      }
    }

    // 4. Reserve format info cells (values written later per mask)
    for (var f = 0; f <= 8; f++) {
      if (f !== 6) {
        isFunc[8][f] = true;
        isFunc[f][8] = true;
      }
    }
    for (var f2 = 0; f2 < 8; f2++) {
      isFunc[8][size - 1 - f2] = true;
      isFunc[size - 1 - f2][8] = true;
    }

    // 5. Dark module
    setFunctionModule(modules, isFunc, size - 8, 8, true);

    return { modules: modules, isFunc: isFunc };
  }

  function placeCodewords(modules, isFunc, allCodewords) {
    var size = modules.length;
    var bitIdx = 0;
    var totalBits = allCodewords.length * 8;
    var upward = true;

    for (var col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col -= 1; // Skip vertical timing column
      for (var step = 0; step < size; step++) {
        var r = upward ? size - 1 - step : step;
        for (var dx = 0; dx < 2; dx++) {
          var c = col - dx;
          if (isFunc[r][c]) continue;
          var bit = false;
          if (bitIdx < totalBits) {
            bit = ((allCodewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) !== 0;
            bitIdx++;
          }
          modules[r][c] = bit;
        }
      }
      upward = !upward;
    }
  }

  function maskCondition(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function computeFormatBits(mask) {
    // Error Correction Level M -> ecBits = 0b00
    var ecBits = 0b00;
    var data = (ecBits << 3) | mask;
    var rem = data << 10;
    for (var i = 14; i >= 10; i--) {
      if ((rem >>> i) & 1) {
        rem ^= 0x537 << (i - 10);
      }
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function writeFormatInfo(modules, mask) {
    var size = modules.length;
    var fmt = computeFormatBits(mask);
    var bit = function (idx) {
      return ((fmt >>> idx) & 1) !== 0;
    };

    // Copy 1 (top-left finder: MSB bit 14 at (8,0), LSB bit 0 at (0,8))
    modules[8][0] = bit(14);
    modules[8][1] = bit(13);
    modules[8][2] = bit(12);
    modules[8][3] = bit(11);
    modules[8][4] = bit(10);
    modules[8][5] = bit(9);
    modules[8][7] = bit(8);
    modules[8][8] = bit(7);
    modules[7][8] = bit(6);
    modules[5][8] = bit(5);
    modules[4][8] = bit(4);
    modules[3][8] = bit(3);
    modules[2][8] = bit(2);
    modules[1][8] = bit(1);
    modules[0][8] = bit(0);

    // Copy 2 (bottom-left column: bit 14..8, top-right row: bit 7..0)
    for (var i = 0; i < 7; i++) {
      modules[size - 1 - i][8] = bit(14 - i);
    }
    for (var j = 0; j < 8; j++) {
      modules[8][size - 8 + j] = bit(7 - j);
    }
  }

  function cloneAndApplyMask(base, isFunc, mask) {
    var size = base.length;
    var m = createEmptyGrid(size);
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        var v = base[r][c];
        if (!isFunc[r][c] && maskCondition(mask, r, c)) {
          v = !v;
        }
        m[r][c] = v;
      }
    }
    writeFormatInfo(m, mask);
    return m;
  }

  function evaluatePenalty(m) {
    var size = m.length;
    var penalty = 0;
    var r, c;

    // Rule 1: runs of 5+ same-color modules in rows and columns
    function scoreRun(len) {
      return len >= 5 ? 3 + (len - 5) : 0;
    }
    for (r = 0; r < size; r++) {
      var run = 1;
      for (c = 1; c < size; c++) {
        if (m[r][c] === m[r][c - 1]) {
          run++;
        } else {
          penalty += scoreRun(run);
          run = 1;
        }
      }
      penalty += scoreRun(run);
    }
    for (c = 0; c < size; c++) {
      var colRun = 1;
      for (r = 1; r < size; r++) {
        if (m[r][c] === m[r - 1][c]) {
          colRun++;
        } else {
          penalty += scoreRun(colRun);
          colRun = 1;
        }
      }
      penalty += scoreRun(colRun);
    }

    // Rule 2: 2x2 blocks of same color
    for (r = 0; r < size - 1; r++) {
      for (c = 0; c < size - 1; c++) {
        var val = m[r][c];
        if (val === m[r][c + 1] && val === m[r + 1][c] && val === m[r + 1][c + 1]) {
          penalty += 3;
        }
      }
    }

    // Rule 3: finder-like 1:1:3:1:1 patterns with 4 light modules on either side
    function matchFinderLike(arr) {
      var hits = 0;
      for (var i = 0; i <= arr.length - 11; i++) {
        var p1 =
          arr[i] && !arr[i + 1] && arr[i + 2] && arr[i + 3] && arr[i + 4] && !arr[i + 5] && arr[i + 6] &&
          !arr[i + 7] && !arr[i + 8] && !arr[i + 9] && !arr[i + 10];
        var p2 =
          !arr[i] && !arr[i + 1] && !arr[i + 2] && !arr[i + 3] &&
          arr[i + 4] && !arr[i + 5] && arr[i + 6] && arr[i + 7] && arr[i + 8] && !arr[i + 9] && arr[i + 10];
        if (p1 || p2) hits++;
      }
      return hits * 40;
    }
    for (r = 0; r < size; r++) {
      penalty += matchFinderLike(m[r]);
    }
    var colArr = new Array(size);
    for (c = 0; c < size; c++) {
      for (r = 0; r < size; r++) colArr[r] = m[r][c];
      penalty += matchFinderLike(colArr);
    }

    // Rule 4: dark module ratio deviation from 50%
    var darkCount = 0;
    for (r = 0; r < size; r++) {
      for (c = 0; c < size; c++) {
        if (m[r][c]) darkCount++;
      }
    }
    var total = size * size;
    var pct = (darkCount * 100) / total;
    var k = Math.floor(Math.abs(pct - 50) / 5);
    penalty += k * 10;

    return penalty;
  }

  function encodeMatrix(text) {
    var bytes = utf8Bytes(String(text || ''));
    var spec = pickVersionSpec(bytes.length);
    var dataCodewords = buildDataCodewords(bytes, spec);
    var allCodewords = interleaveBlocks(dataCodewords, spec);
    var base = buildBaseMatrix(spec);
    placeCodewords(base.modules, base.isFunc, allCodewords);

    var bestMask = 0;
    var bestPenalty = Infinity;
    var bestMatrix = null;
    for (var mask = 0; mask < 8; mask++) {
      var candidate = cloneAndApplyMask(base.modules, base.isFunc, mask);
      var score = evaluatePenalty(candidate);
      if (score < bestPenalty) {
        bestPenalty = score;
        bestMask = mask;
        bestMatrix = candidate;
      }
    }
    return bestMatrix;
  }

  function toSvg(text, options) {
    var opts = options || {};
    var margin = typeof opts.margin === 'number' && opts.margin >= 0 ? Math.floor(opts.margin) : 4;
    var dark = opts.dark || '#07111d';
    var light = opts.light || '#ffffff';
    var matrix = encodeMatrix(text);
    var size = matrix.length;
    var total = size + margin * 2;
    var pathParts = [];

    for (var r = 0; r < size; r++) {
      var c = 0;
      while (c < size) {
        if (!matrix[r][c]) {
          c++;
          continue;
        }
        var start = c;
        while (c < size && matrix[r][c]) c++;
        var width = c - start;
        pathParts.push('M' + (start + margin) + ',' + (r + margin) + 'h' + width + 'v1h-' + width + 'z');
      }
    }

    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '" ' +
      'width="100%" height="100%" shape-rendering="crispEdges" role="img" aria-label="QR-код">' +
      '<rect width="' + total + '" height="' + total + '" fill="' + light + '"/>' +
      '<path d="' + pathParts.join('') + '" fill="' + dark + '"/>' +
      '</svg>'
    );
  }

  var api = { encodeMatrix: encodeMatrix, toSvg: toSvg };
  if (root) {
    root.GiftFactoryQR = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
