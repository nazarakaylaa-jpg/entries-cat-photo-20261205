// Cutest Cat Photo Contest — a tiny orange tabby kitten peeking out of a
// cardboard box, paws on the rim, a ball of red yarn beside it.
// Procedural flat illustration, rendered pixel by pixel with Node stdlib only.
// Deterministic: fixed-seed PRNG, no network, no clock, no environment input.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const W = 1024, H = 1024;
const outDir = process.env.MAKEFUN_OUTPUT_DIR;
if (!outDir) { console.error('MAKEFUN_OUTPUT_DIR not set'); process.exit(1); }

// ---- deterministic PRNG (mulberry32, fixed seed) ----
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261205);

// ---- pixel buffer (RGBA, opaque) ----
const buf = Buffer.alloc(W * H * 4);
function setPx(x, y, r, g, b, a) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 4;
  if (a >= 255) { buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255; return; }
  const s = a / 255, d = 1 - s;
  buf[i] = Math.round(r * s + buf[i] * d);
  buf[i + 1] = Math.round(g * s + buf[i + 1] * d);
  buf[i + 2] = Math.round(b * s + buf[i + 2] * d);
  buf[i + 3] = 255;
}
function ellipse(cx, cy, rx, ry, r, g, b, a) {
  const x0 = Math.max(0, Math.floor(cx - rx)), x1 = Math.min(W - 1, Math.ceil(cx + rx));
  const y0 = Math.max(0, Math.floor(cy - ry)), y1 = Math.min(H - 1, Math.ceil(cy + ry));
  for (let y = y0; y <= y1; y++) {
    const dy = (y - cy) / ry;
    for (let x = x0; x <= x1; x++) {
      const dx = (x - cx) / rx;
      if (dx * dx + dy * dy <= 1) setPx(x, y, r, g, b, a);
    }
  }
}
function circle(cx, cy, rad, r, g, b, a) { ellipse(cx, cy, rad, rad, r, g, b, a); }
function ellipseRot(cx, cy, rx, ry, ang, r, g, b, a) {
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const x0 = Math.max(0, Math.floor(cx - rx - ry)), x1 = Math.min(W - 1, Math.ceil(cx + rx + ry));
  const y0 = Math.max(0, Math.floor(cy - rx - ry)), y1 = Math.min(H - 1, Math.ceil(cy + rx + ry));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx, dy = y - cy;
      const u = (dx * ca + dy * sa) / rx;
      const v = (-dx * sa + dy * ca) / ry;
      if (u * u + v * v <= 1) setPx(x, y, r, g, b, a);
    }
  }
}
function distSeg(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - x0) * dx + (py - y0) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const qx = x0 + t * dx, qy = y0 + t * dy;
  return Math.hypot(px - qx, py - qy);
}
function thickLine(x0, y0, x1, y1, w, r, g, b, a) {
  const x0i = Math.max(0, Math.floor(Math.min(x0, x1) - w)), x1i = Math.min(W - 1, Math.ceil(Math.max(x0, x1) + w));
  const y0i = Math.max(0, Math.floor(Math.min(y0, y1) - w)), y1i = Math.min(H - 1, Math.ceil(Math.max(y0, y1) + w));
  const hw = w / 2;
  for (let y = y0i; y <= y1i; y++) {
    for (let x = x0i; x <= x1i; x++) {
      if (distSeg(x, y, x0, y0, x1, y1) <= hw) setPx(x, y, r, g, b, a);
    }
  }
}
function poly(pts, r, g, b, a) {
  let minY = H, maxY = 0;
  for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  minY = Math.max(0, Math.floor(minY)); maxY = Math.min(H - 1, Math.ceil(maxY));
  for (let y = minY; y <= maxY; y++) {
    const ys = y + 0.5, xs = [];
    for (let i = 0; i < pts.length; i++) {
      const p0 = pts[i], p1 = pts[(i + 1) % pts.length];
      if ((p0[1] <= ys && p1[1] > ys) || (p1[1] <= ys && p0[1] > ys)) {
        xs.push(p0[0] + (ys - p0[1]) * (p1[0] - p0[0]) / (p1[1] - p0[1]));
      }
    }
    xs.sort((m, n) => m - n);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(W - 1, Math.floor(xs[k + 1])); x++) {
        setPx(x, y, r, g, b, a);
      }
    }
  }
}
function quadStroke(p0, c, p1, w, r, g, b, a) {
  let px = p0[0], py = p0[1];
  for (let i = 1; i <= 24; i++) {
    const t = i / 24, mt = 1 - t;
    const x = mt * mt * p0[0] + 2 * mt * t * c[0] + t * t * p1[0];
    const y = mt * mt * p0[1] + 2 * mt * t * c[1] + t * t * p1[1];
    thickLine(px, py, x, y, w, r, g, b, a);
    px = x; py = y;
  }
}
function rect(x0, y0, x1, y1, r, g, b, a) {
  for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++)
    for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) setPx(x, y, r, g, b, a);
}
function sparkle(cx, cy, s, r, g, b, a) {
  thickLine(cx - s, cy, cx + s, cy, 4, r, g, b, a);
  thickLine(cx, cy - s, cx, cy + s, 4, r, g, b, a);
  circle(cx, cy, 4, r, g, b, a);
}

// palette
const FUR = [240, 178, 110];       // orange tabby
const FUR_DK = [212, 128, 62];     // tabby stripes, shading
const FUR_LT = [249, 208, 152];    // forehead / cheek light
const WHITE = [255, 250, 242];     // muzzle, chest, paws
const EAR_PINK = [247, 176, 182];  // inner ear
const NOSE_PINK = [238, 128, 144];// nose
const DARK = [52, 33, 24];         // eyes
const BOX = [199, 153, 97];        // cardboard
const BOX_DK = [172, 124, 70];     // cardboard shade
const BOX_LT = [216, 178, 124];    // cardboard light / tape
const YARN = [216, 76, 76];        // yarn ball
const YARN_DK = [182, 48, 48];
const BLUSH = [243, 158, 158];
const WHISK = [255, 255, 255];

// ---- background: warm sunny gradient, cream -> soft peach ----
for (let y = 0; y < H; y++) {
  const t = y / H;
  const r = Math.round(254 - 6 * t), g = Math.round(242 - 38 * t), b = Math.round(214 - 48 * t);
  for (let x = 0; x < W; x++) setPx(x, y, r, g, b, 255);
}
// soft sun glow, top-left
for (let k = 0; k < 26; k++) {
  const rad = 380 - k * 13;
  ellipse(180, 130, rad, rad * 0.85, 255, 246, 214, 7);
}
// gentle bokeh dots
const bokeh = [
  [140, 300, 62, 255, 255, 255, 20], [890, 170, 52, 255, 255, 255, 22],
  [110, 640, 74, 255, 255, 255, 15], [905, 620, 66, 255, 255, 255, 17],
  [840, 110, 38, 255, 255, 255, 22], [210, 470, 34, 255, 220, 200, 18],
  [880, 420, 44, 255, 210, 190, 17], [150, 830, 40, 255, 210, 190, 14],
];
for (const [bx, by, br, r, g, b, a] of bokeh) circle(bx, by, br, r, g, b, a);
sparkle(212, 268, 15, 255, 255, 255, 150);
sparkle(836, 300, 12, 255, 255, 255, 150);
sparkle(858, 540, 10, 255, 255, 255, 130);
sparkle(300, 120, 11, 255, 255, 255, 140);
sparkle(724, 132, 10, 255, 255, 255, 140);

// ---- ground shadow under the box ----
ellipse(512, 1000, 360, 34, 190, 130, 80, 50);

// ---- cardboard box: back flaps peeking behind the kitten ----
poly([[190, 780], [150, 700], [330, 690], [330, 780]], BOX_DK[0], BOX_DK[1], BOX_DK[2], 255);
poly([[834, 780], [874, 700], [694, 690], [694, 780]], BOX_DK[0], BOX_DK[1], BOX_DK[2], 255);

// ---- kitten tail curling out of the box, left side ----
quadStroke([240, 960], [138, 930], [172, 806], 40, FUR[0], FUR[1], FUR[2], 255);
quadStroke([240, 960], [138, 930], [172, 806], 24, FUR_LT[0], FUR_LT[1], FUR_LT[2], 140);
circle(172, 802, 20, FUR[0], FUR[1], FUR[2], 255);
thickLine(146, 884, 178, 872, 9, FUR_DK[0], FUR_DK[1], FUR_DK[2], 210);
thickLine(158, 836, 188, 828, 9, FUR_DK[0], FUR_DK[1], FUR_DK[2], 210);

// ---- kitten body inside the box (chest peeking over the rim) ----
ellipse(512, 830, 200, 130, FUR[0], FUR[1], FUR[2], 255);
ellipse(512, 850, 110, 78, WHITE[0], WHITE[1], WHITE[2], 255);

// ---- ears (behind head) ----
poly([[330, 330], [392, 138], [478, 306]], FUR[0], FUR[1], FUR[2], 255);
poly([[694, 330], [632, 138], [546, 306]], FUR[0], FUR[1], FUR[2], 255);
poly([[362, 306], [398, 190], [452, 292]], EAR_PINK[0], EAR_PINK[1], EAR_PINK[2], 255);
poly([[662, 306], [626, 190], [572, 292]], EAR_PINK[0], EAR_PINK[1], EAR_PINK[2], 255);
// (ear tips stay clean points — no separate tuft triangles)

// ---- head ----
ellipse(512, 500, 258, 238, FUR[0], FUR[1], FUR[2], 255);
// forehead light
ellipse(512, 380, 150, 80, FUR_LT[0], FUR_LT[1], FUR_LT[2], 130);
// cheek shading
ellipse(330, 580, 88, 108, FUR_DK[0], FUR_DK[1], FUR_DK[2], 42);
ellipse(694, 580, 88, 108, FUR_DK[0], FUR_DK[1], FUR_DK[2], 42);
// tabby forehead stripes
thickLine(462, 300, 452, 356, 13, FUR_DK[0], FUR_DK[1], FUR_DK[2], 220);
thickLine(512, 292, 512, 352, 13, FUR_DK[0], FUR_DK[1], FUR_DK[2], 220);
thickLine(562, 300, 572, 356, 13, FUR_DK[0], FUR_DK[1], FUR_DK[2], 220);
// cheek stripes
thickLine(300, 520, 340, 536, 9, FUR_DK[0], FUR_DK[1], FUR_DK[2], 160);
thickLine(724, 520, 684, 536, 9, FUR_DK[0], FUR_DK[1], FUR_DK[2], 160);
thickLine(302, 566, 342, 578, 9, FUR_DK[0], FUR_DK[1], FUR_DK[2], 140);
thickLine(722, 566, 682, 578, 9, FUR_DK[0], FUR_DK[1], FUR_DK[2], 140);

// ---- muzzle ----
ellipse(512, 630, 152, 96, WHITE[0], WHITE[1], WHITE[2], 255);
ellipse(512, 668, 112, 52, 253, 246, 232, 200);

// ---- eyes: huge, glossy, dark brown ----
for (const ex of [406, 618]) {
  circle(ex, 490, 52, DARK[0], DARK[1], DARK[2], 255);
  // big catchlight, upper left
  circle(ex - 17, 470, 17, 255, 255, 255, 255);
  // small catchlight, lower right
  circle(ex + 19, 508, 7, 255, 255, 255, 230);
  circle(ex - 22, 512, 4, 255, 255, 255, 170);
}
// (eyes keep their dark glossy fill; no extra ring)

// ---- blush ----
ellipse(352, 596, 44, 26, BLUSH[0], BLUSH[1], BLUSH[2], 105);
ellipse(672, 596, 44, 26, BLUSH[0], BLUSH[1], BLUSH[2], 105);

// ---- nose: small pink triangle, rounded ----
ellipse(512, 578, 36, 18, NOSE_PINK[0], NOSE_PINK[1], NOSE_PINK[2], 255);
poly([[480, 576], [544, 576], [512, 612]], NOSE_PINK[0], NOSE_PINK[1], NOSE_PINK[2], 255);
circle(512, 612, 10, NOSE_PINK[0], NOSE_PINK[1], NOSE_PINK[2], 255);
// nose shine
ellipseRot(496, 572, 10, 5, -0.4, 255, 255, 255, 235);
// nostrils
ellipseRot(492, 598, 4, 7, -0.5, 120, 50, 60, 255);
ellipseRot(532, 598, 4, 7, 0.5, 120, 50, 60, 255);

// ---- mouth: tiny "w" ----
thickLine(512, 610, 512, 634, 6, 120, 70, 55, 255);
quadStroke([512, 632], [486, 660], [452, 650], 6, 120, 70, 55, 255);
quadStroke([512, 632], [538, 660], [572, 650], 6, 120, 70, 55, 255);

// ---- whiskers: fine, white ----
for (const s of [-1, 1]) {
  thickLine(512 + s * 108, 606, 512 + s * 236, 576, 3, WHISK[0], WHISK[1], WHISK[2], 210);
  thickLine(512 + s * 108, 626, 512 + s * 240, 622, 3, WHISK[0], WHISK[1], WHISK[2], 210);
  thickLine(512 + s * 108, 644, 512 + s * 232, 668, 3, WHISK[0], WHISK[1], WHISK[2], 210);
}

// ---- cardboard box front (in front of the body, below the rim) ----
rect(190, 782, 834, 1024, BOX[0], BOX[1], BOX[2], 255);
// top rim strip
rect(190, 782, 834, 800, BOX_DK[0], BOX_DK[1], BOX_DK[2], 255);
// vertical tape strip in the middle
rect(500, 800, 524, 1024, BOX_LT[0], BOX_LT[1], BOX_LT[2], 255);
rect(500, 800, 506, 1024, 190, 150, 96, 160);
// side shading
rect(190, 800, 210, 1024, BOX_DK[0], BOX_DK[1], BOX_DK[2], 90);
rect(814, 800, 834, 1024, BOX_DK[0], BOX_DK[1], BOX_DK[2], 90);
// little heart drawn on the box front
circle(330, 900, 26, 216, 76, 76, 255);
circle(382, 900, 26, 216, 76, 76, 255);
poly([[308, 912], [404, 912], [356, 968]], 216, 76, 76, 255);
circle(330, 892, 10, 255, 140, 140, 200);

// ---- paws gripping the box rim ----
for (const px of [392, 632]) {
  ellipse(px, 786, 72, 44, FUR[0], FUR[1], FUR[2], 255);
  ellipse(px, 790, 60, 34, WHITE[0], WHITE[1], WHITE[2], 255);
  thickLine(px - 22, 772, px - 22, 800, 4, 205, 158, 108, 170);
  thickLine(px + 22, 772, px + 22, 800, 4, 205, 158, 108, 170);
}

// ---- yarn ball, bottom right, with a loose strand to the box ----
circle(852, 906, 78, YARN[0], YARN[1], YARN[2], 255);
// wound-yarn strands: bold arcs across the ball, top to bottom
for (const [a0, a1, rr] of [[-2.6, -0.4, 78], [-0.5, 1.3, 74], [1.4, 3.2, 78], [2.4, 4.2, 70], [-2.9, -1.8, 62]]) {
  const steps = 30;
  let lx = 852 + Math.cos(a0) * rr, ly = 906 + Math.sin(a0) * rr;
  for (let i = 1; i <= steps; i++) {
    const a = a0 + (a1 - a0) * (i / steps);
    const x = 852 + Math.cos(a) * rr, y = 906 + Math.sin(a) * rr;
    thickLine(lx, ly, x, y, 7, YARN_DK[0], YARN_DK[1], YARN_DK[2], 235);
    lx = x; ly = y;
  }
}
circle(836, 884, 16, 255, 150, 150, 120);
// loose strand curving from the ball toward the box
quadStroke([800, 950], [720, 990], [640, 968], 7, YARN[0], YARN[1], YARN[2], 255);
quadStroke([800, 950], [720, 990], [640, 968], 3, YARN_DK[0], YARN_DK[1], YARN_DK[2], 200);

// ---- fur texture: short strokes along head edge ----
for (let i = 0; i < 60; i++) {
  const ang = rand() * Math.PI * 2;
  const ex = 512 + Math.cos(ang) * 250, ey = 500 + Math.sin(ang) * 230;
  const len = 10 + rand() * 10;
  const dx = Math.cos(ang + Math.PI / 2), dy = Math.sin(ang + Math.PI / 2);
  thickLine(ex - dx * len / 2, ey - dy * len / 2, ex + dx * len / 2, ey + dy * len / 2,
    4, FUR_DK[0], FUR_DK[1], FUR_DK[2], 70);
}

// ---- PNG encode: per-row filter choice (0/1/2), zlib deflate level 9, CRC32 ----
const crcTable = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[n] = c >>> 0;
}
function crc32(b) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
const raw = Buffer.alloc(H * (1 + W * 4));
const prevRow = Buffer.alloc(W * 4);
for (let y = 0; y < H; y++) {
  const row = buf.subarray(y * W * 4, (y + 1) * W * 4);
  const cands = [];
  for (let f = 0; f <= 2; f++) {
    const fr = Buffer.alloc(W * 4);
    let score = 0;
    for (let i = 0; i < W * 4; i++) {
      let v;
      if (f === 0) v = row[i];
      else if (f === 1) v = (row[i] - (i >= 4 ? row[i - 4] : 0)) & 0xFF;
      else v = (row[i] - prevRow[i]) & 0xFF;
      fr[i] = v;
      const s = v > 127 ? v - 256 : v;
      score += s < 0 ? -s : s;
    }
    cands.push([score, f, fr]);
  }
  cands.sort((a, b) => a[0] - b[0]);
  const off = y * (1 + W * 4);
  raw[off] = cands[0][1];
  cands[0][2].copy(raw, off + 1);
  row.copy(prevRow);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'entry.png'), png);
console.log('wrote entry.png', png.length, 'bytes');
