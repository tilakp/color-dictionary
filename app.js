// Interface. Color math is in color.js, data in colors.js.
const $ = id => document.getElementById(id);
const $$ = sel => [...document.querySelectorAll(sel)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- Wada's patterns (estimated) ----------
const GRAY = 7; // CIELAB chroma below this counts as a gray (no hue)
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
function analyse(hexes) {
  const p = hexes.map(toLch);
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
for (const n in COMBOS) {
  const hexes = COMBOS[n].map(c => c.hex);
  INFO[n] = { ...analyse(hexes), best: bestPair(hexes).r, light: hexes.reduce((s, h) => s + toLch(h).L, 0) / hexes.length };
}
const NUMS = Object.keys(COMBOS).map(Number).sort((a, b) => a - b);
const WEIGHTS = { 2: [7, 3], 3: [6, 3, 1], 4: [5, 3, 1.5, 0.5] }; // main, second, accent
const nearest = hex => { const lab = toLab(hex); return COLORS.reduce((b, c) => dist(lab, c.lab) < dist(lab, b.lab) ? c : b); };

// ---------- State ----------
const state = { hex: '#c0504d', selected: null, near: [], art: 'swatch', ratio: false, page: 'find', browseLimit: 36 };

function setColor(hex, fromDictionary) {
  state.hex = hex;
  $('picker').value = hex;
  if (document.activeElement !== $('hex')) $('hex').value = hex;
  const lab = toLab(hex);
  state.near = COLORS.map(c => ({ c, d: dist(lab, c.lab) })).sort((a, b) => a.d - b.d).slice(0, 5);
  state.selected = fromDictionary || state.near[0].c;
  document.documentElement.style.setProperty('--accent', hex);
  document.documentElement.style.setProperty('--on-accent', textOn(hex));
  history.replaceState(null, '', `?c=${hex.slice(1)}${location.hash}`);
  renderSpine();
  renderPage();
}

// ---------- Pages ----------
const PAGES = ['find', 'browse', 'generate', 'guide'];
function showPage() {
  const h = location.hash.slice(1);
  state.page = PAGES.includes(h) ? h : 'find';
  document.body.className = 'p-' + state.page;
  $$('[data-page]').forEach(el => el.hidden = el.dataset.page !== state.page);
  $$('[data-tab]').forEach(el => el.classList.toggle('on', el.dataset.tab === state.page));
  renderPage();
}
function renderPage() {
  ({ find: renderFind, browse: renderBrowse, generate: renderGenerate, guide: renderGuide })[state.page]();
}
window.addEventListener('hashchange', () => { showPage(); window.scrollTo({ top: 0 }); });

// ---------- Spine: every color, sorted by hue ----------
const spineOrder = [...COLORS].sort((a, b) => {
  const na = a.lch.C < GRAY, nb = b.lch.C < GRAY;
  if (na !== nb) return na - nb;
  return na ? b.lch.L - a.lch.L : a.lch.h - b.lch.h;
});
$('spine').innerHTML = spineOrder.map(c => `<button style="background:${c.hex}" title="${c.name}" aria-label="${c.name}" data-i="${COLORS.indexOf(c)}"></button>`).join('');
$('spine').onclick = e => { const i = e.target.dataset.i; if (i) { const c = COLORS[i]; setColor(c.hex, c); } };
function renderSpine() { for (const b of $('spine').children) b.classList.toggle('on', COLORS[b.dataset.i] === state.selected); }

// ---------- Palette card (used by Find, Browse and Generate) ----------
// p: { hexes, names, title, num, why, tones, mine (index of the user's color), k }
function card(p) {
  const w = state.ratio ? WEIGHTS[p.hexes.length] : p.hexes.map(() => 1);
  const art = state.art === 'poster' ? poster(p.hexes) : `<div class="bands">${p.hexes.map((h, i) => `
    <button class="band${i === p.mine ? ' mine' : ''}" data-hex="${h}" title="${esc(i === p.mine ? 'Your color' : p.names[i])}"
      style="--w:${w[i]};background:${h};color:${textOn(h)}"><span>${h}</span></button>`).join('')}</div>`;
  const chips = p.names.map((n, i) => `<span${p.tones ? ` title="${p.tones[i]}"` : ''}><i style="background:${p.hexes[i]}"></i>${esc(n)}</span>`).join('');
  return `<article class="combo" style="--i:${Math.min(p.k || 0, 12)}" data-hexes="${p.hexes.join(',')}" data-names="${esc(p.names.join('|'))}" data-title="${esc(p.title)}">
    ${art}
    <div class="meta">
      <div class="meta-top"><span class="pattern">${esc(p.title)}</span>${p.num ? `<span class="num">No. ${p.num}</span>` : ''}</div>
      ${p.why ? `<div class="why">${p.why}</div>` : ''}
      ${contrastBadge(p.hexes, p.names)}
      <div class="chips">${chips}</div>
      <div class="actions">
        <button data-act="copy">Copy all</button>
        <button data-act="preview">Preview in UI</button>
        <button data-act="export">Export</button>
      </div>
    </div></article>`;
}
function wadaCard(n, k, useMine) {
  const cs = COMBOS[n], info = INFO[n], sel = state.selected;
  const mine = useMine ? cs.indexOf(sel) : -1;
  return card({
    hexes: cs.map((c, i) => i === mine ? state.hex : c.hex), names: cs.map(c => c.name), mine,
    title: info.pattern, num: n, why: `${info.why} · tones: ${info.tones.join(', ')}`, tones: info.tones, k,
  });
}
// Best text pair and its WCAG level
function contrastBadge(hexes, names) {
  const p = bestPair(hexes), lv = level(p.r);
  if (lv === 'Fail') return `<div class="aa fail"><span class="aa-level">Fail</span><span>No text-safe pair (best ${ratio1(p.r)}:1). Use black or white text.</span></div>`;
  return `<div class="aa"><span class="aa-sample" style="background:${hexes[p.bg]};color:${hexes[p.fg]}">Aa</span><span class="aa-level">${lv}</span><span>${esc(names[p.fg])} on ${esc(names[p.bg])} · ${ratio1(p.r)}:1</span></div>`;
}
// A small poster in the palette's order of importance. The word uses the
// palette color with the most contrast on the background, or black or white.
function poster(h) {
  const [a, b, c = b, d = c] = h;
  const word = h.slice(1).reduce((x, y) => contrast(y, a) > contrast(x, a) ? y : x);
  const ink = contrast(word, a) >= 4.5 ? word : textOn(a);
  return `<div class="poster" style="background:${a}">
    <div class="sun" style="background:${b}"></div><div class="bar" style="background:${c}"></div>
    <div class="dot" style="background:${d}"></div><span class="word" style="color:${ink}">Color</span></div>`;
}

// ---------- Find ----------
function renderFind() {
  $('matches').innerHTML = state.near.map(({ c, d }, i) => `
    <button class="match${c === state.selected ? ' on' : ''}" data-i="${i}">
      <span class="chip" style="background:${c.hex}"></span>
      <span><b>${c.name}</b><small>${c.hex} · ${d < 2 ? 'exact' : 'Δ ' + d.toFixed(1)}</small></span>
    </button>`).join('');
  const useMine = $('useMine').checked, filter = $('filter').value, readable = $('readable').checked, sel = state.selected;
  const list = sel.combos.filter(n => {
    if (filter && INFO[n].pattern !== filter) return false;
    if (!readable) return true;
    const hexes = COMBOS[n].map(c => useMine && c === sel ? state.hex : c.hex);
    return bestPair(hexes).r >= 4.5;
  });
  $('comboTitle').innerHTML = `${list.length} palette${list.length === 1 ? '' : 's'} with <em>${sel.name}</em>`;
  $('combos').innerHTML = list.map((n, k) => wadaCard(n, k, useMine)).join('')
    || `<p class="empty">No palettes with ${sel.name} match these filters. Try "All patterns" or turn off "Readable text only".</p>`;
}
$('matches').onclick = e => {
  const b = e.target.closest('.match'); if (!b) return;
  state.selected = state.near[b.dataset.i].c; renderSpine(); renderFind();
};
const counts = {};
Object.values(INFO).forEach(i => counts[i.pattern] = (counts[i.pattern] || 0) + 1);
Object.keys(counts).sort().forEach(p => $('filter').insertAdjacentHTML('beforeend', `<option value="${p}">${p} (${counts[p]})</option>`));
['useMine', 'filter', 'readable'].forEach(id => $(id).onchange = renderFind);

// ---------- Browse ----------
function renderBrowse() {
  const q = $('bSearch').value.trim().toLowerCase(), size = $('bSize').value, fam = $('bFamily').value,
    tn = $('bTone').value, tp = $('bTemp').value, sort = $('bSort').value, readable = $('bReadable').checked;
  const list = NUMS.filter(n => {
    const i = INFO[n], cs = COMBOS[n];
    return (!q || cs.some(c => c.name.toLowerCase().includes(q))) && (!size || cs.length == size) && (!fam || i.family === fam)
      && (!tn || i.tone === tn) && (!tp || i.temperature === tp) && (!readable || i.best >= 4.5);
  });
  const by = { contrast: n => -INFO[n].best, light: n => -INFO[n].light, dark: n => INFO[n].light }[sort];
  if (by) list.sort((a, b) => by(a) - by(b));
  $('browseTitle').textContent = list.length === 348 ? 'All 348 palettes' : `${list.length} of 348 palettes`;
  $('browseGrid').innerHTML = list.slice(0, state.browseLimit).map((n, k) => wadaCard(n, k % 12, false)).join('')
    || `<p class="empty">No palettes match these filters.</p>`;
  $('bMore').hidden = list.length <= state.browseLimit;
}
['bSize', 'bFamily', 'bTone', 'bTemp', 'bSort', 'bReadable'].forEach(id => $(id).onchange = () => { state.browseLimit = 36; renderBrowse(); });
$('bSearch').oninput = () => { state.browseLimit = 36; renderBrowse(); };
$('bMore').onclick = () => { state.browseLimit += 36; renderBrowse(); };

// ---------- Generate ----------
const HARMONIES = [
  ['Complementary', [0, 180], 'Opposite hues. Itten\'s complementary contrast.'],
  ['Analogous', [-30, 0, 30], 'Neighbor hues. Calm, like Wada\'s Similar family.'],
  ['Split complementary', [0, 150, 210], 'The two neighbors of the opposite hue. Softer than complementary.'],
  ['Triadic', [0, 120, 240], 'Three equal steps around the wheel. Lively.'],
  ['Square', [0, 90, 180, 270], 'Four equal steps. Let one color lead.'],
];
function renderGenerate() {
  const base = toOklch(state.hex), snap = $('snap').checked;
  const make = (title, desc, hexes, labels, mine) => {
    let names = labels;
    if (snap) {
      hexes = hexes.map((h, i) => i === mine ? h : nearest(h).hex);
      names = hexes.map((h, i) => i === mine ? 'Your color' : nearest(h).name);
    }
    const info = analyse(hexes);
    return { title, why: `${desc} Wada pattern: ${info.pattern}.`, hexes, names, mine, tones: info.tones };
  };
  // Hue alone gives no contrast, so the other colors also move in lightness
  // (Itten's light-dark contrast): first far, then a little, then the other way.
  const dir = base.L > 0.6 ? -1 : 1, offsets = [0.45, 0.22, -0.12];
  const list = HARMONIES.map(([title, angles, desc]) => {
    let j = 0;
    const hexes = angles.map(a => a === 0 ? state.hex
      : fromOklch(Math.min(0.97, Math.max(0.18, base.L + dir * offsets[j++])), base.C, base.h + a));
    return make(title, desc, hexes, angles.map(a => a === 0 ? 'Your color' : `${a > 0 ? '+' : ''}${a}° hue`), angles.indexOf(0));
  });
  // Monochromatic: one hue, four lightness steps
  const Ls = [0.25, 0.45, 0.7, 0.93];
  const mono = Ls.map(L => fromOklch(L, base.C * (1 - Math.abs(L - base.L)), base.h));
  const mi = Ls.reduce((b, L, i) => Math.abs(L - base.L) < Math.abs(Ls[b] - base.L) ? i : b, 0);
  mono[mi] = state.hex;
  list.push(make('Monochromatic', 'One hue in four lightness steps.', mono, Ls.map((L, i) => i === mi ? 'Your color' : `Lightness ${Math.round(L * 100)}%`), mi));
  $('harmonies').innerHTML = list.map((p, k) => card({ ...p, k })).join('');

  // Tonal scale
  $('scale').innerHTML = tonalScale(state.hex).map(s => `<button class="step${s.closest ? ' you' : ''}" data-hex="${s.hex}" style="background:${s.hex};color:${textOn(s.hex)}">
    <b>${s.step}</b><span>${s.hex}</span>${s.closest ? '<i>near your color</i>' : ''}</button>`).join('');
}
function tonalScale(hex) {
  const base = toOklch(hex);
  const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];
  const Ls = [0.97, 0.93, 0.86, 0.78, 0.69, 0.6, 0.51, 0.42, 0.33, 0.24];
  const ci = Ls.reduce((b, L, i) => Math.abs(L - base.L) < Math.abs(Ls[b] - base.L) ? i : b, 0);
  return Ls.map((L, i) => ({ step: steps[i], closest: i === ci, hex: fromOklch(L, base.C * Math.max(0.15, 1 - Math.abs(L - base.L) * 1.2), base.h) }));
}
$('snap').onchange = renderGenerate;
$('copyScale').onclick = () => {
  const slug = slugify(state.selected.name);
  copy(`:root {\n${tonalScale(state.hex).map(s => `  --${slug}-${s.step}: ${s.hex};`).join('\n')}\n}`, state.hex, 'Copied tonal scale');
};

// ---------- Guide ----------
const TIMELINE = [
  [1810, 'Goethe', 'Theory of Colours', 'ch-itten'], [1839, 'Chevreul', 'Simultaneous contrast', 'ch-albers'],
  [1905, 'Munsell', 'Hue, value, chroma', 'ch-hvc'], [1916, 'Ostwald', 'Color order system', 'ch-hvc'],
  [1931, 'CIE', 'XYZ color space', 'ch-hvc'], [1933, 'Wada', 'Dictionary of combinations', 'ch-wada'],
  [1944, 'Moon & Spencer', 'Harmony with numbers', 'ch-order'], [1961, 'Itten', 'Seven contrasts', 'ch-itten'],
  [1963, 'Albers', 'Interaction of Color', 'ch-albers'], [1964, 'PCCS', 'Hue and tone', 'ch-tone'],
  [1976, 'CIE', 'CIELAB', 'ch-space'], [1981, 'Kobayashi', 'Color Image Scale', 'ch-tone'],
  [2006, 'Ou & Luo', 'Harmony experiments', 'ch-order'], [2009, 'Machado et al.', 'Color-blindness model', 'ch-cvd'],
  [2020, 'Ottosson', 'Oklab / OKLCH', 'ch-space'], [2023, 'W3C', 'WCAG 2.2', 'ch-wcag'],
];
$('timeline').innerHTML = TIMELINE.map(([y, who, what, ch]) => `<li><button data-goto="${ch}"><b>${y}</b><span>${who}</span><small>${what}</small></button></li>`).join('');

const TONES = [
  ['Light', '明', 'Bright colors of the same strength.'],
  ['Dark', '暗', 'Dark colors with a similar feeling.'],
  ['Pale', '淡', 'Related colors, made softer and weaker.'],
  ['Rich/Deep', '濃', 'Strong, intense colors, as in old dyed cloth.'],
  ['Pan', '汎', 'A free mix of light, dark, pale and deep.'],
];
$('toneCards').innerHTML = TONES.map(([t, kanji, desc]) => {
  const ns = NUMS.filter(n => INFO[n].tone === t);
  const ex = ns.find(n => COMBOS[n].length === 3) || ns[0];
  return `<div class="tone"><div class="ex">${COMBOS[ex].map(c => `<div style="background:${c.hex}" title="${c.name}"></div>`).join('')}</div>
    <div class="txt"><h4>${kanji} ${t}<small>${ns.length} in book</small></h4><p>${desc}</p></div></div>`;
}).join('');

function renderGuide() {
  const hex = state.hex, lch = toLch(hex), ok = toOklch(hex);
  // 1. Three numbers
  const bar = (label, value, max, text) => `<div class="meter"><span>${label}</span><div><i style="width:${Math.min(100, value / max * 100)}%"></i></div><b>${text}</b></div>`;
  $('demoHvc').innerHTML = `<div class="demo-row"><div class="swatch-lg" style="background:${hex}"></div><div class="meters">
    ${bar('Hue', lch.h, 360, `${Math.round(lch.h)}°`)}${bar('Lightness', lch.L, 100, Math.round(lch.L))}${bar('Chroma', lch.C, 130, Math.round(lch.C))}
    <p class="note">Your color in CIELAB LCh, a modern version of Munsell's hue, value and chroma. Wada tone: <b>${tone(lch)}</b> · ${temp(lch)}.</p></div></div>`;

  // 3. Albers: the same color on two grounds
  const g1 = fromOklch(Math.min(0.95, ok.L + 0.3), ok.C * 0.6, ok.h + 180), g2 = fromOklch(Math.max(0.15, ok.L - 0.35), ok.C, ok.h + 30);
  $('demoAlbers').innerHTML = `<div class="albers"><div style="background:${g1}"><span style="background:${hex}"></span></div>
    <div style="background:${g2}"><span style="background:${hex}"></span></div></div>
    <p class="note">Both small squares are your color, ${hex}. Most people see them as two different colors.</p>`;

  // 4. Itten / Goethe: contrast of extension
  const goethe = [['#f6d000', 'Yellow', 3, '#6a3d9a', 'Violet', 9], ['#f28c28', 'Orange', 4, '#2756a8', 'Blue', 8], ['#d8312f', 'Red', 6, '#2e8b57', 'Green', 6]];
  $('demoExtension').innerHTML = goethe.map(([a, an, aw, b, bn, bw]) => `<div class="ext"><div style="flex:${aw};background:${a};color:${textOn(a)}">${an}</div>
    <div style="flex:${bw};background:${b};color:${textOn(b)}">${bn}</div></div>`).join('') + '<p class="note">Balanced areas from Goethe\'s light values, as used by Itten: 1:3, 1:2 and 1:1.</p>';

  // 8. 60-30-10 with the first Wada palette of the color
  const n = state.selected.combos.find(x => COMBOS[x].length >= 3) || state.selected.combos[0];
  const cs = COMBOS[n].map(c => c === state.selected ? hex : c.hex);
  const parts = cs.length >= 3 ? [60, 30, 10] : [70, 30];
  $('demoArea').innerHTML = `<div class="room" style="background:${cs[0]}"><div class="sofa" style="background:${cs[1]}"></div>${cs[2] ? `<div class="pillow" style="background:${cs[2]}"></div><div class="pillow two" style="background:${cs[2]}"></div>` : ''}</div>
    <div class="ext">${parts.map((p, i) => `<div style="flex:${p};background:${cs[i]};color:${textOn(cs[i])}">${p}%</div>`).join('')}</div>
    <p class="note">Wada palette No. ${n} with your color, in 60-30-10 areas.</p>`;

  // 9. HSL lightness does not match what we see
  const hsl = [['hsl(60 100% 50%)', '#ffff00', 'Yellow'], ['hsl(120 100% 50%)', '#00ff00', 'Green'], ['hsl(240 100% 50%)', '#0000ff', 'Blue'], ['hsl(300 100% 50%)', '#ff00ff', 'Magenta']];
  $('demoSpace').innerHTML = `<div class="ext tall">${hsl.map(([css, h, nm]) => `<div style="background:${h};color:${textOn(h)}"><b>${nm}</b><small>${css}</small><small>OKLCH L ${Math.round(toOklch(h).L * 100)}%</small></div>`).join('')}</div>
    <p class="note">All four have "50% lightness" in HSL. Their real lightness is very different.</p>`;

  // 10. Contrast of your color with black and white text
  $('demoContrast').innerHTML = `<div class="ext tall">${['#000000', '#ffffff'].map(t => { const r = contrast(hex, t); return `<div style="background:${hex};color:${t}"><b>Aa ${t === '#000000' ? 'Black' : 'White'} text</b><small>${ratio1(r)}:1 · ${level(r)}</small></div>`; }).join('')}</div>`;

  // 11. Color blindness: your color and two harmony colors
  const comp = fromOklch(ok.L, ok.C, ok.h + 180), tri = fromOklch(ok.L, ok.C, ok.h + 120);
  const types = [['normal', 'Typical'], ['protanopia', 'Protanopia'], ['deuteranopia', 'Deuteranopia'], ['tritanopia', 'Tritanopia'], ['achromatopsia', 'No color']];
  $('demoCvd').innerHTML = `<div class="cvd">${types.map(([t, label]) => `<div><div class="trio">${[hex, comp, tri].map(h => `<span style="background:${simulate(h, t)}"></span>`).join('')}</div><small>${label}</small></div>`).join('')}</div>
    <p class="note">Your color with two harmony colors of the same lightness, as each type of vision may see them. Without a lightness difference, some types cannot tell them apart.</p>`;
}

// ---------- Preview and export ----------
const modal = $('modal');
let current = null; // { hexes, names, title }
function openModal(p, tab) {
  current = p;
  $('mKicker').textContent = p.names.join(' · ');
  $('mTitle').textContent = p.title;
  setTab(tab);
  modal.showModal();
}
function setTab(tab) {
  $$('[data-mtab]').forEach(b => b.classList.toggle('on', b.dataset.mtab === tab));
  $('mPreview').hidden = tab !== 'preview'; $('mExport').hidden = tab !== 'export';
  tab === 'preview' ? renderPreview() : renderExport();
}
// Give each palette color a role in a sample website
function roles(hexes, dark) {
  const byLight = [...hexes].sort((a, b) => luminance(b) - luminance(a));
  const bg = dark ? byLight.at(-1) : byLight[0];
  let rest = hexes.filter(h => h !== bg);
  let text = rest.reduce((x, y) => contrast(y, bg) > contrast(x, bg) ? y : x, rest[0] || bg);
  if (contrast(text, bg) < 4.5) text = textOn(bg);
  rest = rest.filter(h => h !== text);
  const accent = rest.length ? rest.reduce((x, y) => toOklch(y).C > toOklch(x).C ? y : x) : text;
  const accentText = [...hexes, '#000000', '#ffffff'].reduce((x, y) => contrast(y, accent) > contrast(x, accent) ? y : x);
  const surface = rest.find(h => h !== accent) || bg;
  const surfaceText = [text, ...hexes, '#000000', '#ffffff'].find(h => contrast(h, surface) >= 4.5) || textOn(surface);
  return { bg, text, accent, accentText, surface, surfaceText };
}
function renderPreview() {
  const vision = $('mVision').value, r = roles(current.hexes, $('mDark').checked);
  const s = h => simulate(h, vision);
  $('mSite').innerHTML = `<div class="site" style="background:${s(r.bg)};color:${s(r.text)}">
    <div class="site-nav"><b>Studio</b><span>Work</span><span>About</span><span class="site-pill" style="border-color:${s(r.accent)}">Contact</span></div>
    <div class="site-body">
      <div><h4>Colors that work together</h4>
        <p>This sample page uses the palette. Read the text, look at the button and the chart, then check the numbers below.</p>
        <button style="background:${s(r.accent)};color:${s(r.accentText)}">Get started</button>
        <button class="outline" style="border-color:${s(r.text)};color:${s(r.text)}">Learn more</button></div>
      <div class="site-card" style="background:${s(r.surface)};color:${s(r.surfaceText)}"><small>Visitors</small><b>12,480</b>
        <div class="chart">${current.hexes.map((h, i) => `<i style="height:${40 + ((i * 37) % 55)}%;background:${s(h)}"></i>`).join('')}</div></div>
    </div></div>`;
  const checks = [
    ['Body text on background', r.text, r.bg, 4.5, 'SC 1.4.3'],
    ['Button label on button', r.accentText, r.accent, 4.5, 'SC 1.4.3'],
    ['Button against background', r.accent, r.bg, 3, 'SC 1.4.11'],
    ['Card text on card', r.surfaceText, r.surface, 4.5, 'SC 1.4.3'],
  ];
  // How different the palette colors stay for this vision type
  let minD = Infinity;
  const sim = current.hexes.map(h => toLab(s(h)));
  for (let i = 0; i < sim.length; i++) for (let j = i + 1; j < sim.length; j++) minD = Math.min(minD, dist(sim[i], sim[j]));
  $('mChecks').innerHTML = `<table><tr><th>Check</th><th>Colors</th><th>Ratio</th><th>Needs</th><th>Result</th></tr>
    ${checks.map(([name, fg, bg, need, sc]) => { const c = contrast(fg, bg); return `<tr><td>${name}</td><td><i style="background:${fg}"></i> on <i style="background:${bg}"></i></td>
      <td>${ratio1(c)}:1</td><td>${need}:1 <small>${sc}</small></td><td class="${c >= need ? 'pass' : 'failc'}">${c >= need ? 'Pass' : 'Fail'}</td></tr>`; }).join('')}</table>
    <p class="note">Contrast follows WCAG 2.2 and uses the true colors. ${vision === 'normal' ? '' : `For this vision type, the two closest palette colors are ΔE ${minD.toFixed(0)} apart${minD < 12 ? ', which can be hard to tell apart. Do not use color alone to show meaning.' : ', which is easy to tell apart.'}`}</p>`;
}
const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'color';
function slugs(names) {
  const seen = {};
  return names.map(n => { const s = slugify(n); seen[s] = (seen[s] || 0) + 1; return seen[s] > 1 ? `${s}-${seen[s]}` : s; });
}
let fmt = 'css';
function renderExport() {
  const ns = slugs(current.names), hs = current.hexes;
  const code = {
    css: `:root {\n${hs.map((h, i) => `  --${ns[i]}: ${h};`).join('\n')}\n}`,
    tailwind: `@theme {\n${hs.map((h, i) => `  --color-${ns[i]}: ${h};`).join('\n')}\n}`,
    tokens: JSON.stringify({ palette: Object.fromEntries(hs.map((h, i) => [ns[i], { $type: 'color', $value: h }])) }, null, 2),
  }[fmt];
  $('mCode').textContent = code;
  $$('[data-fmt]').forEach(b => b.classList.toggle('on', b.dataset.fmt === fmt));
}
$$('[data-mtab]').forEach(b => b.onclick = () => setTab(b.dataset.mtab));
$$('[data-fmt]').forEach(b => b.onclick = () => { fmt = b.dataset.fmt; renderExport(); });
$('mVision').onchange = $('mDark').onchange = renderPreview;
$('mCopy').onclick = () => copy($('mCode').textContent, current.hexes[0], 'Copied code');
$('mClose').onclick = () => modal.close();
modal.onclick = e => { if (e.target === modal) modal.close(); };

// ---------- Image colors (the image never leaves the browser) ----------
function readImage(file) {
  if (!file || !file.type.startsWith('image/')) return;
  const img = new Image();
  img.onload = () => {
    const scale = Math.min(1, 96 / Math.max(img.width, img.height));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.width * scale)); cv.height = Math.max(1, Math.round(img.height * scale));
    const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0, cv.width, cv.height);
    const d = ctx.getImageData(0, 0, cv.width, cv.height).data, px = [];
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) px.push([d[i], d[i + 1], d[i + 2]]);
    URL.revokeObjectURL(img.src);
    if (!px.length) return;
    const colors = dominantColors(px, 6);
    $('imageColors').hidden = false;
    $('imageColors').innerHTML = `<img src="${cv.toDataURL()}" alt="Your image"><div>${colors.map(c =>
      `<button data-pick="${c.hex}" title="${c.hex} · ${Math.round(c.share * 100)}% of the image" style="background:${c.hex}"></button>`).join('')}</div><small>Click a color to use it</small>`;
    setColor(colors[0].hex);
  };
  img.src = URL.createObjectURL(file);
}
$('imageFile').onchange = e => readImage(e.target.files[0]);
$('drop').ondragover = e => { e.preventDefault(); $('drop').classList.add('over'); };
$('drop').ondragleave = () => $('drop').classList.remove('over');
$('drop').ondrop = e => { e.preventDefault(); $('drop').classList.remove('over'); readImage(e.dataTransfer.files[0]); };

// ---------- Shared events ----------
function toast(text, hex) {
  const t = $('toast');
  t.innerHTML = `${hex ? `<i style="background:${hex}"></i>` : ''}${esc(text)}`;
  t.classList.add('show'); clearTimeout(t.timer);
  t.timer = setTimeout(() => t.classList.remove('show'), 1400);
}
function copy(text, hex, message) { navigator.clipboard.writeText(text).then(() => toast(message || `Copied ${text}`, hex)); }

document.addEventListener('click', e => {
  const t = e.target;
  const goto = t.closest('[data-goto]');
  if (goto) {
    e.preventDefault();
    if (state.page !== 'guide') location.hash = 'guide';
    setTimeout(() => $(goto.dataset.goto).scrollIntoView({ behavior: 'smooth' }), 50);
    return;
  }
  const pick = t.closest('[data-pick]');
  if (pick) return setColor(pick.dataset.pick);
  const sw = t.closest('[data-hex]');
  if (sw) return copy(sw.dataset.hex, sw.dataset.hex);
  const act = t.closest('[data-act]');
  if (act) {
    const c = act.closest('.combo');
    const p = { hexes: c.dataset.hexes.split(','), names: c.dataset.names.split('|'), title: c.dataset.title };
    return act.dataset.act === 'copy' ? copy(p.hexes.join(', '), p.hexes[0]) : openModal(p, act.dataset.act);
  }
  const art = t.closest('[data-art]');
  if (art) {
    state.art = art.dataset.art;
    $$('[data-art]').forEach(b => b.classList.toggle('on', b.dataset.art === state.art));
    renderPage();
  }
});
$$('.ratio').forEach(cb => cb.onchange = () => { state.ratio = cb.checked; $$('.ratio').forEach(x => x.checked = state.ratio); renderPage(); });
$('picker').oninput = e => setColor(e.target.value);
$('hex').oninput = e => {
  let v = e.target.value.trim(); if (!v.startsWith('#')) v = '#' + v;
  if (/^#[0-9a-f]{3}$/i.test(v)) v = '#' + [...v.slice(1)].map(x => x + x).join('');
  if (/^#[0-9a-f]{6}$/i.test(v)) setColor(v.toLowerCase());
};
$('hex').onblur = () => { $('hex').value = state.hex; };
$('random').onclick = () => { const c = COLORS[Math.floor(Math.random() * COLORS.length)]; setColor(c.hex, c); };
$('share').onclick = () => copy(location.href, state.hex, 'Link copied');

// ---------- Start ----------
// Color from ?c=, or from an old link like #c0504d
const param = new URLSearchParams(location.search).get('c');
const legacy = /^#[0-9a-f]{6}$/i.test(location.hash) ? location.hash.toLowerCase() : null;
if (legacy) history.replaceState(null, '', location.pathname + '#find');
const startHex = param && /^[0-9a-f]{6}$/i.test(param) ? '#' + param.toLowerCase() : legacy || state.hex;
setColor(startHex);
showPage();
