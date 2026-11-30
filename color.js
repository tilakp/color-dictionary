// Color math. No dependencies.

// ---------- sRGB ----------
function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function rgbToHex(rgb) { return '#' + rgb.map(v => Math.round(Math.min(255, Math.max(0, v || 0))).toString(16).padStart(2, '0')).join(''); }
const toLinear = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const fromLinear = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const linearRgb = hex => hexToRgb(hex).map(toLinear);

// ---------- CIE Lab (D65), used to match colors to the dictionary ----------
function rgbToLab(rgb) {
  const [r, g, b] = rgb.map(toLinear);
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047);
  const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const toLab = hex => rgbToLab(hexToRgb(hex));
function toLch(hex) { const [L, a, b] = toLab(hex); return { L, C: Math.hypot(a, b), h: (Math.atan2(b, a) * 180 / Math.PI + 360) % 360 }; }
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// ---------- OKLab / OKLCH (Björn Ottosson, 2020), used to generate palettes ----------
function toOklch(hex) {
  const [r, g, b] = linearRgb(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return { L, C: Math.hypot(A, B), h: (Math.atan2(B, A) * 180 / Math.PI + 360) % 360 };
}
function oklchToLinear(L, C, h) {
  const A = C * Math.cos(h * Math.PI / 180), B = C * Math.sin(h * Math.PI / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}
// Keeps lightness and hue, and lowers chroma until the color fits in sRGB
function fromOklch(L, C, h) {
  L = Math.min(1, Math.max(0, L));
  const inGamut = c => oklchToLinear(L, c, h).every(v => v >= -1e-4 && v <= 1 + 1e-4);
  if (!inGamut(C)) {
    let lo = 0, hi = C;
    for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (inGamut(mid)) lo = mid; else hi = mid; }
    C = lo;
  }
  return rgbToHex(oklchToLinear(L, C, h).map(v => fromLinear(Math.min(1, Math.max(0, v)))));
}

// ---------- WCAG 2.2 contrast ----------
function luminance(hex) { const [r, g, b] = linearRgb(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
function contrast(a, b) { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }
// Black or white, whichever has more contrast (always at least 4.5:1)
const textOn = hex => contrast(hex, '#000000') >= contrast(hex, '#ffffff') ? '#000000' : '#ffffff';
// Round down, so "4.5:1" is never shown for a ratio that fails 4.5
const ratio1 = r => (Math.floor(r * 10) / 10).toFixed(1);
const level = r => r >= 7 ? 'AAA' : r >= 4.5 ? 'AA' : r >= 3 ? 'AA Large' : 'Fail';
// The pair of colors with the highest contrast. fg is the darker one.
function bestPair(hexes) {
  let best = { r: 0, fg: 0, bg: 0 };
  for (let i = 0; i < hexes.length; i++) for (let j = i + 1; j < hexes.length; j++) {
    const r = contrast(hexes[i], hexes[j]);
    if (r > best.r) best = luminance(hexes[i]) < luminance(hexes[j]) ? { r, fg: i, bg: j } : { r, fg: j, bg: i };
  }
  return best;
}

// ---------- Color vision deficiency (Machado, Oliveira & Fernandes, 2009, severity 1.0) ----------
const CVD = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
};
function simulate(hex, type) {
  if (!type || type === 'normal') return hex;
  const lin = linearRgb(hex);
  if (type === 'achromatopsia') { const y = luminance(hex); return rgbToHex([y, y, y].map(fromLinear)); }
  const m = CVD[type];
  return rgbToHex(m.map(row => fromLinear(Math.min(1, Math.max(0, row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2])))));
}

// ---------- Dominant colors of an image (k-means in Lab) ----------
function dominantColors(pixels, k = 6) {
  if (!pixels.length) return [];
  // pixels: array of [r, g, b]
  const pts = pixels.map(p => ({ rgb: p, lab: rgbToLab(p) }));
  let centers = [];
  // Spread the first centers: each new one is the point farthest from the others
  centers.push(pts[Math.floor(pts.length / 2)].lab);
  while (centers.length < k) {
    let far = null, fd = -1;
    for (let i = 0; i < pts.length; i += 7) {
      const d = Math.min(...centers.map(c => dist(c, pts[i].lab)));
      if (d > fd) { fd = d; far = pts[i].lab; }
    }
    centers.push(far);
  }
  let groups = [];
  for (let iter = 0; iter < 12; iter++) {
    groups = centers.map(() => []);
    for (const p of pts) {
      let bi = 0, bd = Infinity;
      centers.forEach((c, i) => { const d = dist(c, p.lab); if (d < bd) { bd = d; bi = i; } });
      groups[bi].push(p);
    }
    centers = groups.map((g, i) => g.length ? [0, 1, 2].map(j => g.reduce((s, p) => s + p.lab[j], 0) / g.length) : centers[i]);
  }
  return groups
    .map(g => g.length ? { hex: rgbToHex([0, 1, 2].map(j => g.reduce((s, p) => s + p.rgb[j], 0) / g.length)), share: g.length / pts.length } : null)
    .filter(Boolean)
    .sort((a, b) => b.share - a.share);
}
