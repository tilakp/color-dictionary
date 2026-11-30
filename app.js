// ---------- Color math ----------
function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
// sRGB hex -> CIE Lab (D65)
function toLab(hex) {
  const [r, g, b] = hexToRgb(hex).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047);
  const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
function toLch(hex) { const [L, a, b] = toLab(hex); return { L, C: Math.hypot(a, b), h: (Math.atan2(b, a) * 180 / Math.PI + 360) % 360 }; }
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// WCAG 2 relative luminance and contrast ratio
function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }
// Black or white, whichever has more contrast (always at least 4.5:1)
const textOn = hex => contrast(hex, '#000000') >= contrast(hex, '#ffffff') ? '#000000' : '#ffffff';
// Round down, so "4.5:1" is never shown for a ratio that fails 4.5
const ratio1 = r => (Math.floor(r * 10) / 10).toFixed(1);
const level = r => r >= 7 ? 'AAA' : r >= 4.5 ? 'AA' : r >= 3 ? 'AA Large' : 'Fail';
// The pair of palette colors with the highest contrast
function bestPair(hexes) {
  let best = { r: 0 };
  for (let i = 0; i < hexes.length; i++) for (let j = i + 1; j < hexes.length; j++) {
    const r = contrast(hexes[i], hexes[j]);
    if (r > best.r) best = luminance(hexes[i]) < luminance(hexes[j]) ? { r, fg: i, bg: j } : { r, fg: j, bg: i };
  }
  return best;
}

// ---------- Wada's patterns (estimated) ----------
const GRAY = 7; // chroma below this counts as a gray (no hue)
function tone({ L, C }) {
  if (L < 38) return 'Dark';
  if (C >= 45) return 'Rich/Deep';
  if (L >= 72 && C < 30) return 'Pale';
  if (L >= 60) return 'Light';
  return C < 25 ? 'Pale' : 'Rich/Deep';
}
function temp({ C, h }) {
  if (C < GRAY) return 'neutral';
  if (h < 100 || h >= 330) return 'warm';
  if (h >= 160 && h < 300) return 'cool';
  return 'mid';
}
function analyse(colors) {
  const p = colors.map(c => toLch(c.hex));
  const chrom = p.filter(x => x.C >= GRAY);
  let spread = 0;
  for (const a of chrom) for (const b of chrom) { const d = Math.abs(a.h - b.h); spread = Math.max(spread, Math.min(d, 360 - d)); }
  const family = spread <= 60 ? 'Similar' : 'Contrasting';
  const tones = p.map(tone);
  const t = new Set(tones).size === 1 ? tones[0] : 'Pan';
  const temps = new Set(p.map(temp).filter(x => x === 'warm' || x === 'cool'));
  const temperature = temps.size === 2 ? 'Warm + cool' : temps.size ? (temps.has('warm') ? 'Warm' : 'Cool') : 'Neutral';
  const hueText = chrom.length < 2 ? 'One hue with grays' : `Hues ${Math.round(spread)}° apart`;
  return { family, tone: t, pattern: `${family} · ${t}`, tones, temperature, why: `${hueText} · ${temperature.toLowerCase()}` };
}

// ---------- Data ----------
COLORS.forEach(c => { c.lab = toLab(c.hex); c.lch = toLch(c.hex); });
const COMBOS = {}, INFO = {};
COLORS.forEach(c => c.combos.forEach(n => (COMBOS[n] ||= []).push(c)));
for (const n in COMBOS) INFO[n] = analyse(COMBOS[n]);
// Area weights for "Wada proportions": main, second, accent
const WEIGHTS = { 2: [7, 3], 3: [6, 3, 1], 4: [5, 3, 1.5, 0.5] };

// ---------- State ----------
const $ = id => document.getElementById(id);
const state = { hex: '#c0504d', selected: null, near: [], view: 'swatch' };

function setColor(hex, fromDictionary) {
  state.hex = hex;
  $('picker').value = hex;
  if (document.activeElement !== $('hex')) $('hex').value = hex;
  const lab = toLab(hex);
  state.near = COLORS.map(c => ({ c, d: dist(lab, c.lab) })).sort((a, b) => a.d - b.d).slice(0, 5);
  state.selected = fromDictionary || state.near[0].c;
  document.documentElement.style.setProperty('--accent', hex);
  document.documentElement.style.setProperty('--on-accent', textOn(hex));
  history.replaceState(null, '', '#' + hex.slice(1));
  render();
}

function render() { renderSpine(); renderMatches(); renderCombos(); }

// ---------- Spine: every color, sorted by hue ----------
const spineOrder = [...COLORS].sort((a, b) => {
  const na = a.lch.C < GRAY, nb = b.lch.C < GRAY;
  if (na !== nb) return na - nb;
  return na ? b.lch.L - a.lch.L : a.lch.h - b.lch.h;
});
$('spine').innerHTML = spineOrder.map(c => `<button style="background:${c.hex}" title="${c.name}" aria-label="${c.name}" data-i="${COLORS.indexOf(c)}"></button>`).join('');
$('spine').onclick = e => { const i = e.target.dataset.i; if (i) { const c = COLORS[i]; setColor(c.hex, c); } };
function renderSpine() {
  for (const b of $('spine').children) b.classList.toggle('on', COLORS[b.dataset.i] === state.selected);
}

// ---------- Nearest matches ----------
function renderMatches() {
  $('matches').innerHTML = state.near.map(({ c, d }, i) => `
    <button class="match${c === state.selected ? ' on' : ''}" data-i="${i}">
      <span class="chip" style="background:${c.hex}"></span>
      <span><b>${c.name}</b><small>${c.hex} · ${d < 2 ? 'exact' : 'Δ ' + d.toFixed(1)}</small></span>
    </button>`).join('');
}
$('matches').onclick = e => {
  const b = e.target.closest('.match'); if (!b) return;
  state.selected = state.near[b.dataset.i].c; render();
};

// ---------- Combination cards ----------
function renderCombos() {
  const mine = $('useMine').checked, ratio = $('ratio').checked, filter = $('filter').value;
  const sel = state.selected, readable = $('readable').checked;
  const hexesOf = n => COMBOS[n].map(c => mine && c === sel ? state.hex : c.hex);
  const list = sel.combos.filter(n => (!filter || INFO[n].pattern === filter) && (!readable || bestPair(hexesOf(n)).r >= 4.5));
  $('comboTitle').innerHTML = `${list.length} palette${list.length === 1 ? '' : 's'} with <em>${sel.name}</em>`;

  $('combos').innerHTML = list.map((n, k) => {
    const cs = COMBOS[n], w = ratio ? WEIGHTS[cs.length] : cs.map(() => 1), info = INFO[n];
    const hexes = hexesOf(n);
    const art = state.view === 'poster' ? poster(hexes) : `<div class="bands">${hexes.map((h, i) => `
      <button class="band${mine && cs[i] === sel ? ' mine' : ''}" data-hex="${h}" title="${mine && cs[i] === sel ? 'Your color' : cs[i].name}"
        style="--w:${w[i]};background:${h};color:${textOn(h)}"><span>${h}</span></button>`).join('')}</div>`;
    const chips = cs.map((c, i) => `<span title="${info.tones[i]}"><i style="background:${hexes[i]}"></i>${c.name}</span>`).join('');
    return `<article class="combo" style="--i:${Math.min(k, 12)}">
      ${art}
      <div class="meta">
        <div class="meta-top"><span class="pattern">${info.pattern}</span>
          <span><span class="num">No. ${n}</span> <button class="copy-all" data-all="${hexes.join(', ')}">Copy all</button></span></div>
        <div class="why">${info.why} · tones: ${info.tones.join(', ')}</div>
        ${contrastBadge(hexes, cs)}
        <div class="chips">${chips}</div>
      </div></article>`;
  }).join('') || `<p class="empty">No palettes with ${sel.name} match these filters. Try "All patterns" or turn off "Readable text only".</p>`;
}

// Shows the best text pair in the palette and its WCAG level
function contrastBadge(hexes, cs) {
  const p = bestPair(hexes), lv = level(p.r);
  const sample = `<span class="aa-sample" style="background:${hexes[p.bg]};color:${hexes[p.fg]}">Aa</span>`;
  const text = lv === 'Fail'
    ? `No text-safe pair (best ${ratio1(p.r)}:1). Use black or white text.`
    : `${cs[p.fg].name} on ${cs[p.bg].name} · ${ratio1(p.r)}:1`;
  return `<div class="aa ${lv === 'Fail' ? 'fail' : ''}">${lv === 'Fail' ? '' : sample}<span class="aa-level">${lv}</span><span>${text}</span></div>`;
}

// A small poster made from the palette, in Wada's order of importance.
// The word uses the palette color with the most contrast on the background.
// If no palette color reaches 4.5:1, it uses black or white.
function poster(h) {
  const [a, b, c = b, d = c] = h;
  const word = h.slice(1).reduce((x, y) => contrast(y, a) > contrast(x, a) ? y : x);
  const ink = contrast(word, a) >= 4.5 ? word : textOn(a);
  return `<button class="poster" data-all="${h.join(', ')}" title="Copy all colors" style="background:${a}">
    <div class="sun" style="background:${b}"></div>
    <div class="bar" style="background:${c}"></div>
    <div class="dot" style="background:${d}"></div>
    <span class="word" style="color:${ink}">Wada</span></button>`;
}

// ---------- Rules section: one example palette per tone ----------
const TONES = [
  ['Light', '明', 'Bright colors of the same strength.'],
  ['Dark', '暗', 'Dark colors with a similar feeling.'],
  ['Pale', '淡', 'Related colors, made softer and weaker.'],
  ['Rich/Deep', '濃', 'Strong, intense colors, as in old dyed cloth.'],
  ['Pan', '汎', 'A free mix of light, dark, pale and deep.'],
];
$('toneCards').innerHTML = TONES.map(([t, kanji, desc]) => {
  const ns = Object.keys(INFO).filter(n => INFO[n].tone === t);
  const ex = ns.find(n => COMBOS[n].length === 3) || ns[0];
  return `<div class="tone"><div class="ex">${COMBOS[ex].map(c => `<div style="background:${c.hex}" title="${c.name}"></div>`).join('')}</div>
    <div class="txt"><h4>${kanji} ${t}<small>${ns.length} in book</small></h4><p>${desc}</p></div></div>`;
}).join('');

// Pattern filter: only patterns that exist in the book
const counts = {};
Object.values(INFO).forEach(i => counts[i.pattern] = (counts[i.pattern] || 0) + 1);
Object.keys(counts).sort().forEach(p => $('filter').insertAdjacentHTML('beforeend', `<option value="${p}">${p} (${counts[p]})</option>`));

// ---------- Events ----------
function toast(text, hex) {
  const t = $('toast');
  t.innerHTML = `${hex ? `<i style="background:${hex}"></i>` : ''}${text}`;
  t.classList.add('show'); clearTimeout(t.timer);
  t.timer = setTimeout(() => t.classList.remove('show'), 1400);
}
function copy(text, hex) { navigator.clipboard.writeText(text).then(() => toast(`Copied ${text}`, hex)); }

$('combos').onclick = e => {
  const el = e.target.closest('[data-hex],[data-all]'); if (!el) return;
  if (el.dataset.hex) copy(el.dataset.hex, el.dataset.hex);
  else copy(el.dataset.all, el.dataset.all.split(', ')[0]);
};
$('picker').oninput = e => setColor(e.target.value);
$('hex').oninput = e => {
  let v = e.target.value.trim(); if (!v.startsWith('#')) v = '#' + v;
  if (/^#[0-9a-f]{3}$/i.test(v)) v = '#' + [...v.slice(1)].map(x => x + x).join('');
  if (/^#[0-9a-f]{6}$/i.test(v)) setColor(v.toLowerCase());
};
$('random').onclick = () => { const c = COLORS[Math.floor(Math.random() * COLORS.length)]; setColor(c.hex, c); };
$('share').onclick = () => navigator.clipboard.writeText(location.href).then(() => toast('Link copied', state.hex));
document.querySelector('.seg').onclick = e => {
  const v = e.target.dataset.view; if (!v) return;
  state.view = v;
  document.querySelectorAll('.seg button').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  renderCombos();
};
$('useMine').onchange = $('ratio').onchange = $('filter').onchange = $('readable').onchange = renderCombos;

// Start from the color in the link, if there is one
const fromHash = '#' + location.hash.slice(1).toLowerCase();
setColor(/^#[0-9a-f]{6}$/.test(fromHash) ? fromHash : state.hex);
