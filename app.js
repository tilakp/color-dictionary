// Interface. Color math is in color.js, data in colors.js.
const $ = id => document.getElementById(id);
const $$ = sel => [...document.querySelectorAll(sel)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- Wada's patterns (estimated) ----------
const GRAY = 7; // CIELAB chroma below this counts as a gray (no hue)
function tone({ L, C }) {
  if (L < 38) return 'Dark';
  if (C >= 45) return 'Deep';
  if (L >= 72 && C < 30) return 'Pale';
  if (L >= 60) return 'Light';
  return C < 25 ? 'Pale' : 'Deep';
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
  const t = new Set(tones).size === 1 ? tones[0] : 'Mixed';
  const temps = new Set(p.map(temp).filter(x => x === 'warm' || x === 'cool'));
  const temperature = temps.size === 2 ? 'Warm + cool' : temps.size ? (temps.has('warm') ? 'Warm' : 'Cool') : 'Neutral';
  const hueText = chrom.length < 2 ? 'One hue with grays' : `Hues ${Math.round(spread)}° apart`;
  return { family, tone: t, pattern: `${family} · ${t}`, tones, temperature, why: `${hueText} · ${temperature.toLowerCase()}` };
}

const FAMILY_TEXT = { Similar: 'Similar: the hues are close on the color wheel.', Contrasting: 'Contrasting: the hues are far apart on the color wheel.' };
const TONE_TEXT = { Light: 'Light: bright colors of the same strength.', Dark: 'Dark: all colors are dark.', Pale: 'Pale: soft, weak colors.', Deep: 'Deep: strong, intense colors.', Mixed: 'Mixed: light, dark, pale and deep colors together.' };
const explainPattern = (family, t) => `${FAMILY_TEXT[family]} ${TONE_TEXT[t]} These are Wada's patterns, estimated by this site.`;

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
const nearDist = n => { const lab = toLab(state.hex); return Math.min(...COMBOS[n].map(c => dist(lab, c.lab))); };
const nearest = hex => { const lab = toLab(hex); return COLORS.reduce((b, c) => dist(lab, c.lab) < dist(lab, b.lab) ? c : b); };

// ---------- State ----------
const state = { hex: '#c0504d', selected: null, near: [], art: 'swatch', ratio: false, page: 'find', browseLimit: 36 };

function setColor(hex, fromDictionary) {
  state.hex = hex;
  if (picked && state.page === 'design') toast('Back to the suggested palette for this color', hex);
  picked = null;
  $('picker').value = hex;
  if (document.activeElement !== $('hex')) $('hex').value = hex;
  const lab = toLab(hex);
  state.near = COLORS.map(c => ({ c, d: dist(lab, c.lab) })).sort((a, b) => a.d - b.d).slice(0, 5);
  state.selected = fromDictionary || state.near[0].c;
  const root = document.documentElement.style;
  root.setProperty('--accent', hex);
  root.setProperty('--on-accent', textOn(hex));
  root.setProperty('--accent-ink', inkOn(hex));
  // Safari limits replaceState calls, and the picker fires many events: update the URL after a pause
  clearTimeout(urlTimer);
  urlTimer = setTimeout(() => { urlTimer = 0; history.replaceState(history.state, '', shareUrl()); }, 250);
  // At most one render per 16 ms (about one per frame) while the picker is dragged
  if (!frame) frame = setTimeout(() => { frame = 0; renderSpine(); updateWorkDots(); renderPage(true); }, 16);
}
let frame = 0, urlTimer = 0, scrollTimer = 0, introSeen = false;
try { introSeen = localStorage.getItem('intro-seen') === '1'; } catch {}
const shareUrl = () => `${location.pathname}?c=${state.hex.slice(1)}${picked ? `&p=${paletteCode(picked)}` : ''}${picked || location.hash === '#design' ? `&d=${designParam()}` : ''}${location.hash}`;
// The accent made dark enough to read as text on the page (4.5:1 or more), same hue
function inkOn(hex, bg = '#f4efe6') {
  let { L, C, h } = toOklch(hex), x = hex;
  while (contrast(x, bg) < 4.5 && L > 0) { L -= 0.02; x = fromOklch(L, C, h); }
  return x;
}
// Replays the entrance animation only when the list itself changes, not on a color change
function setList(el, key, html) {
  el.classList.toggle('no-enter', el.dataset.key === key);
  el.dataset.key = key;
  el.innerHTML = html;
}

// ---------- Pages ----------
const PAGES = ['find', 'browse', 'generate', 'design', 'type', 'guide', 'saved'];
// Top tabs follow the steps: Palettes (3 views), Design, Guide (color and type), Saved
let lastPalettes = 'find';
try { if (['find', 'browse', 'generate'].includes(sessionStorage.getItem('palettes-view'))) lastPalettes = sessionStorage.getItem('palettes-view'); } catch {}
const TAB_OF = { find: 'palettes', browse: 'palettes', generate: 'palettes', design: 'design', guide: 'guide', type: 'guide', saved: 'saved' };
function showPage() {
  const h = location.hash.slice(1), from = document.activeElement;
  state.page = PAGES.includes(h) ? h : 'find';
  // The big hero is for the first visit only; after that every view uses the compact hero
  if (state.page !== 'find') markIntroSeen();
  document.body.className = `p-${state.page}${state.page !== 'find' || introSeen ? ' compact' : ''}`;
  $$('[data-page]').forEach(el => el.hidden = el.dataset.page !== state.page);
  // The Palettes tab and the "More palettes" link go back to the palettes view used last
  if (TAB_OF[state.page] === 'palettes') { lastPalettes = state.page; try { sessionStorage.setItem('palettes-view', lastPalettes); } catch {} }
  $$('[data-tab=palettes], #morePalettes').forEach(a => a.setAttribute('href', '#' + lastPalettes));
  $$('[data-tab]').forEach(el => { const on = el.dataset.tab === TAB_OF[state.page]; el.classList.toggle('on', on); if (on) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current'); });
  // A view switch link hides itself with its view: move focus to the same switch in the new view
  if (from && from.closest('.view-switch')) document.querySelector(`[data-page="${state.page}"] .view-switch [aria-current]`)?.focus();
  renderPage();
}
function renderPage(fromColor) {
  if (fromColor && (state.page === 'saved' || (state.page === 'browse' && $('bSort').value !== 'near'))) return;
  ({ find: renderFind, browse: renderBrowse, generate: renderGenerate, design: renderDesign, type: renderType, guide: renderGuide, saved: renderSaved })[state.page]();
}
// popstate fires for hash changes and for Back/Forward between ?c= values
window.addEventListener('popstate', () => {
  // A save that is still waiting belongs to the view we left: drop it
  clearTimeout(scrollTimer);
  const h = location.hash.slice(1);
  if (h && !PAGES.includes(h)) return;
  const c = new URLSearchParams(location.search).get('c');
  if (urlTimer) {
    // A color change is not in the URL yet (tab clicked during the delay): write it now, keep the color
    clearTimeout(urlTimer); urlTimer = 0;
    history.replaceState(history.state, '', shareUrl());
  } else if (c && /^[0-9a-f]{6}$/i.test(c) && '#' + c.toLowerCase() !== state.hex) setColor('#' + c.toLowerCase());
  showPage();
  // Wait for the render of a color change (16 ms) before the scroll
  const y = history.state?.y || 0;
  setTimeout(() => window.scrollTo({ top: y, behavior: 'instant' }), 40);
});
// Each history entry keeps its scroll position (saved when scrolling stops, and before a link changes the view)
history.scrollRestoration = 'manual';
const saveScroll = () => { clearTimeout(scrollTimer); history.replaceState({ ...history.state, y: Math.round(scrollY) }, ''); };
window.addEventListener('scroll', () => { clearTimeout(scrollTimer); scrollTimer = setTimeout(saveScroll, 300); }, { passive: true });
document.addEventListener('click', e => { if (e.target.closest('a[href^="#"]')) saveScroll(); }, true);

// ---------- Spine: every color, sorted by hue ----------
const spineOrder = [...COLORS].sort((a, b) => {
  const na = a.lch.C < GRAY, nb = b.lch.C < GRAY;
  if (na !== nb) return na - nb;
  return na ? b.lch.L - a.lch.L : a.lch.h - b.lch.h;
});
$('spine').innerHTML = spineOrder.map(c => `<button style="background:${c.hex}" title="${c.name}" aria-label="${c.name}" data-i="${COLORS.indexOf(c)}"></button>`).join('');
$('spine').onclick = e => { const i = e.target.dataset.i; if (i) { const c = COLORS[i]; setColor(c.hex, c); } };
function renderSpine() {
  for (const b of $('spine').children) {
    const on = COLORS[b.dataset.i] === state.selected;
    b.classList.toggle('on', on);
    // On touch screens the spine scrolls: keep the selected color in view
    if (on && matchMedia('(hover: none)').matches) b.scrollIntoView({ inline: 'center', block: 'nearest' });
  }
}

// ---------- Palette card (used by Find, Browse and Generate) ----------
// p: { hexes, names, title, num, why, tones, mine (index of the user's color), k }
// Color first: names and hex codes show on hover, tools are icons,
// and the details are in tooltips and on the Design page.
const ICONS = {
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  design: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M7 13h6M7 16h4"/></svg>',
  export: '<svg viewBox="0 0 24 24"><path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/></svg>',
  save: '<svg viewBox="0 0 24 24"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
};
function card(p) {
  const w = state.ratio ? WEIGHTS[p.hexes.length] : p.hexes.map(() => 1);
  const art = state.art === 'poster' ? poster(p.hexes) : `<div class="bands">${p.hexes.map((h, i) => `
    <button class="band${i === p.mine ? ' mine' : ''}${i === p.near ? ' near' : ''}" data-hex="${h}" aria-label="Copy ${esc(p.names[i])} ${h}${i === p.near ? ', closest to your color' : ''}"
      style="--w:${w[i]};background:${h};color:${textOn(h)}"><span><b>${esc(i === p.mine ? 'Your color' : p.names[i])}</b>${h}</span></button>`).join('')}</div>`;
  const on = isSaved(p.hexes);
  const tools = [['save', on ? 'Remove from saved' : 'Save this palette'], ['copy', 'Copy all hex codes'], ['export', 'Export as CSS, Tailwind or design tokens']]
    .map(([a, label]) => `<button data-act="${a}" title="${label}" aria-label="${label}"${a === 'save' ? ` aria-pressed="${on}"` : ''}>${ICONS[a]}</button>`).join('');
  const cur = keyOf(workPalette().hexes) === keyOf(p.hexes);
  return `<article class="combo${on ? ' saved' : ''}${cur ? ' current' : ''}" style="--i:${Math.min(p.k || 0, 12)}" data-num="${p.num || ''}" data-hexes="${p.hexes.join(',')}" data-names="${esc(JSON.stringify(p.names))}" data-title="${esc(p.title)}" data-why="${esc(p.why || '')}">
    <div class="art">${art}<div class="tools">${tools}</div></div>
    <div class="meta"><span class="pattern" title="${esc(p.explain || p.why || '')}">${esc(p.title)}</span>${p.num ? `<span class="num" title="Palette No. ${p.num} in Wada's book">No. ${p.num}</span>` : ''}
      <div class="meta-row">${contrastPill(p.hexes, p.names)}<button class="design-btn" data-act="design" title="See this palette as slides, posters or a website">${cur ? 'In Design ✓' : 'Design →'}</button></div></div>
  </article>`;
}
function wadaCard(n, k, useMine, markNear) {
  const cs = COMBOS[n], info = INFO[n], sel = state.selected;
  const mine = useMine ? cs.indexOf(sel) : -1;
  const lab = toLab(state.hex);
  const near = markNear ? cs.reduce((b, c, i) => dist(lab, c.lab) < dist(lab, cs[b].lab) ? i : b, 0) : -1;
  return card({ near,
    hexes: cs.map((c, i) => i === mine ? state.hex : c.hex), names: cs.map(c => c.name), mine,
    title: info.pattern, num: n, why: `${info.why} · tones: ${info.tones.join(', ')}`, explain: explainPattern(info.family, info.tone), tones: info.tones, k,
  });
}
// Best text pair as a small "Aa" sample and its WCAG level. Details in the tooltip.
function contrastPill(hexes, names) {
  const p = bestPair(hexes), lv = level(p.r), fail = lv === 'Fail';
  const tip = fail ? `Text in these colors is hard to read: the best pair is only ${ratio1(p.r)}:1. Use black or white text.`
    : lv === 'AA Large' ? `${names[p.fg]} on ${names[p.bg]} (${ratio1(p.r)}:1) is readable only for large text, 24px or more (WCAG AA Large).`
    : `${names[p.fg]} on ${names[p.bg]} (${ratio1(p.r)}:1) is readable for body text (WCAG ${lv}).`;
  return `<span class="aa-pill${fail ? ' fail' : ''}" title="${esc(tip)}"><b style="background:${hexes[p.bg]};color:${hexes[p.fg]}">Aa</b>${fail ? 'Low contrast' : lv === 'AA Large' ? 'Large text' : 'Readable'}</span>`;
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
const closeness = d => d < 2 ? 'exact' : d < 5 ? 'very close' : d < 10 ? 'close' : d < 20 ? 'similar' : 'far';
function renderFind() {
  $('matches').innerHTML = state.near.map(({ c, d }, i) => `
    <button class="match${c === state.selected ? ' on' : ''}" data-i="${i}" aria-pressed="${c === state.selected}">
      <span class="chip" style="background:${c.hex}"></span>
      <span><b>${c.name}</b><small title="Color difference ${d.toFixed(1)} (CIELAB ΔE). Below 5 is hard to see.">${c.hex} · ${closeness(d)}</small></span>
    </button>`).join('');
  const useMine = $('useMine').checked, readable = $('readable').checked, sel = state.selected;
  const base = sel.combos.filter(n => {
    if (!readable) return true;
    const hexes = COMBOS[n].map(c => useMine && c === sel ? state.hex : c.hex);
    return bestPair(hexes).r >= 4.5;
  });
  const filter = patternOptions(base);
  const list = base.filter(n => !filter || INFO[n].pattern === filter);
  $('comboTitle').innerHTML = `${list.length} palette${list.length === 1 ? '' : 's'} with <em>${sel.name}</em>`;
  setList($('combos'), [sel.name, filter, readable, useMine, state.art, state.ratio].join('|'), list.map((n, k) => wadaCard(n, k, useMine)).join('')
    || `<p class="empty">No palettes with ${sel.name} match these filters. Try "All patterns" or turn off "Readable".</p>`);
  renderFindMore(list, filter, readable);
}
// Fewer than 6 palettes: add palettes of the next nearest Wada colors, then three new harmonies
const FILL_TO = 9;
function renderFindMore(list, filter, readable) {
  const sel = state.selected, shown = new Set(list), groups = [];
  let room = list.length < 6 ? FILL_TO - list.length : 0;
  for (const { c } of state.near) {
    if (room <= 0) break;
    if (c === sel) continue;
    const ns = c.combos.filter(n => !shown.has(n) && (!filter || INFO[n].pattern === filter) && (!readable || INFO[n].best >= 4.5)).slice(0, room);
    if (!ns.length) continue;
    ns.forEach(n => shown.add(n));
    room -= ns.length;
    groups.push({ c, ns });
  }
  const showHarmonies = list.length < 6;
  const key = [sel.name, filter, readable, state.art, state.ratio, groups.map(g => g.c.name).join()].join('|');
  setList($('findMore'), key, groups.map(({ c, ns }) => `<div class="more-group">
      <h3 class="group-label"><i style="background:${c.hex}"></i>${c.name}</h3>
      <div class="combos">${ns.map((n, k) => wadaCard(n, k, false, true)).join('')}</div></div>`).join('')
    + (showHarmonies ? `<div class="more-group">
      <h3 class="group-label"><i class="wheel-dot"></i><a href="#generate">New harmonies</a></h3>
      <div class="combos">${harmonyList().filter(p => ['Complementary', 'Analogous', 'Triadic'].includes(p.title)).map((p, k) => card({ ...p, k })).join('')}</div></div>` : ''));
}
$('matches').onclick = e => {
  const b = e.target.closest('.match'); if (!b) return;
  state.selected = state.near[b.dataset.i].c; picked = null; renderSpine(); renderFind(); updateWorkDots(); syncUrl();
};
// The pattern menu lists only the patterns of this color's palettes, with their count.
// It returns the selected pattern, or '' when that pattern is not in the list any more.
function patternOptions(base) {
  const counts = {};
  base.forEach(n => counts[INFO[n].pattern] = (counts[INFO[n].pattern] || 0) + 1);
  const cur = counts[$('filter').value] ? $('filter').value : '';
  const label = n => `${n} palette${n === 1 ? '' : 's'}`;
  $('filter').innerHTML = `<option value="">All patterns (${label(base.length)})</option>`
    + Object.keys(counts).sort().map(p => `<option value="${p}"${p === cur ? ' selected' : ''}>${p} (${label(counts[p])})</option>`).join('');
  return cur;
}
['useMine', 'filter', 'readable'].forEach(id => $(id).onchange = renderFind);

// ---------- Browse ----------
function browseList() {
  const q = $('bSearch').value.trim().toLowerCase(), size = $('bSize').value, fam = $('bFamily').value,
    tn = $('bTone').value, tp = $('bTemp').value, sort = $('bSort').value, readable = $('bReadable').checked;
  const list = NUMS.filter(n => {
    const i = INFO[n], cs = COMBOS[n];
    return (!q || cs.some(c => c.name.toLowerCase().includes(q))) && (!size || cs.length == size) && (!fam || i.family === fam)
      && (!tn || i.tone === tn) && (!tp || i.temperature === tp) && (!readable || i.best >= 4.5);
  });
  const by = { near: nearDist, contrast: n => -INFO[n].best, light: n => -INFO[n].light, dark: n => INFO[n].light }[sort];
  if (by) list.sort((a, b) => by(a) - by(b));
  return list;
}
function renderBrowse() {
  const list = browseList();
  $('browseTitle').textContent = list.length === 348 ? 'All 348 palettes' : `${list.length} of 348 palettes`;
  const near = $('bSort').value === 'near';
  const key = ['bSearch', 'bSize', 'bFamily', 'bTone', 'bTemp', 'bSort'].map(id => $(id).value).concat($('bReadable').checked, state.art, state.ratio).join('|');
  setList($('browseGrid'), key, list.slice(0, state.browseLimit).map((n, k) => wadaCard(n, k % 12, false, near)).join('')
    || `<p class="empty">No palettes match these filters.</p>`);
  $('bMore').hidden = list.length <= state.browseLimit;
}
['bSize', 'bFamily', 'bTone', 'bTemp', 'bSort', 'bReadable'].forEach(id => $(id).onchange = () => { state.browseLimit = 36; renderBrowse(); });
$('bSearch').oninput = () => { state.browseLimit = 36; renderBrowse(); };
// Show more adds only the new cards, so the visible ones do not animate again
$('bMore').onclick = () => {
  const list = browseList(), from = state.browseLimit;
  state.browseLimit += 36;
  $('browseGrid').insertAdjacentHTML('beforeend', list.slice(from, state.browseLimit).map((n, k) => wadaCard(n, k % 12, false, $('bSort').value === 'near')).join(''));
  $('bMore').hidden = list.length <= state.browseLimit;
};

// ---------- Generate ----------
const HARMONIES = [
  ['Complementary', [0, 180], 'Opposite hues. Itten\'s complementary contrast.'],
  ['Analogous', [-30, 0, 30], 'Neighbor hues. Calm, like Wada\'s Similar family.'],
  ['Split complementary', [0, 150, 210], 'The two neighbors of the opposite hue. Softer than complementary.'],
  ['Triadic', [0, 120, 240], 'Three equal steps around the wheel. Lively.'],
  ['Square', [0, 90, 180, 270], 'Four equal steps. Let one color lead.'],
];
function harmonyList() {
  const base = toOklch(state.hex), snap = $('snap').checked, readable = $('gReadable').checked;
  const make = (title, desc, hexes, labels, mine) => {
    let names = labels;
    if (snap) {
      hexes = hexes.map((h, i) => i === mine ? h : nearest(h).hex);
      names = hexes.map((h, i) => i === mine ? 'Your color' : nearest(h).name);
      // Two steps can snap to the same Wada color: keep it once
      const keep = hexes.map((h, i) => hexes.indexOf(h) === i);
      names = names.filter((_, i) => keep[i]); mine = keep.slice(0, mine + 1).filter(Boolean).length - 1; hexes = hexes.filter((_, i) => keep[i]);
    }
    const info = analyse(hexes);
    return { title, why: `${desc} Wada pattern: ${info.pattern}.`, hexes, names, mine, tones: info.tones };
  };
  // Hue alone gives no contrast, so the other colors also move in lightness
  // (Itten's light-dark contrast): first far, then a little, then the other way.
  // We try lighter and darker, and keep the readable one with the most color strength.
  // If neither is readable (common for mid-tone colors), use smaller steps so the hues stay visible.
  const build = (angles, dir, offsets) => { let j = 0; return angles.map(a => a === 0 ? state.hex
    : fromOklch(Math.min(0.95, Math.max(0.2, base.L + dir * offsets[j++])), base.C, base.h + a)); };
  const strength = hs => hs.reduce((sum, h) => sum + toOklch(h).C, 0);
  const list = HARMONIES.map(([title, angles, desc]) => {
    // Default: stay close to your lightness, so the hue relationship is easy to see
    if (!readable) return make(title, desc, build(angles, base.L > 0.55 ? -1 : 1, [0.1, -0.08, 0.05]), angles.map(a => a === 0 ? 'Your color' : `${a > 0 ? '+' : ''}${a}° hue`), angles.indexOf(0));
    const [a, b] = [build(angles, 1, [0.45, 0.22, -0.12]), build(angles, -1, [0.45, 0.22, -0.12])];
    const ra = bestPair(a).r >= 4.5, rb = bestPair(b).r >= 4.5;
    const hexes = ra && rb ? (strength(a) >= strength(b) ? a : b) : ra ? a : rb ? b
      : build(angles, base.L > 0.55 ? -1 : 1, [0.33, 0.18, -0.1]);
    return make(title, desc, hexes, angles.map(a => a === 0 ? 'Your color' : `${a > 0 ? '+' : ''}${a}° hue`), angles.indexOf(0));
  });
  // Monochromatic: one hue, four lightness steps
  const Ls = [0.25, 0.45, 0.7, 0.93];
  const mono = Ls.map(L => fromOklch(L, base.C * (1 - Math.abs(L - base.L)), base.h));
  const mi = Ls.reduce((b, L, i) => Math.abs(L - base.L) < Math.abs(Ls[b] - base.L) ? i : b, 0);
  mono[mi] = state.hex;
  list.push(make('Monochromatic', 'One hue in four lightness steps.', mono, Ls.map((L, i) => i === mi ? 'Your color' : `Lightness ${Math.round(L * 100)}%`), mi));
  return list;
}
function renderGenerate() {
  setList($('harmonies'), [$('snap').checked, $('gReadable').checked, state.art, state.ratio].join('|'), harmonyList().map((p, k) => card({ ...p, k })).join(''));

  // Tonal scale
  $('scale').innerHTML = tonalScale(state.hex).map(s => `<button class="step${s.closest ? ' you' : ''}" data-hex="${s.hex}" style="background:${s.hex};color:${textOn(s.hex)}">
    <b>${s.step}</b><span>${s.hex}</span></button>`).join('');
}
function tonalScale(hex) {
  const base = toOklch(hex);
  const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];
  const Ls = [0.97, 0.93, 0.86, 0.78, 0.69, 0.6, 0.51, 0.42, 0.33, 0.24];
  const ci = Ls.reduce((b, L, i) => Math.abs(L - base.L) < Math.abs(Ls[b] - base.L) ? i : b, 0);
  return Ls.map((L, i) => ({ step: steps[i], closest: i === ci, hex: i === ci ? hex : fromOklch(L, base.C * Math.max(0.15, 1 - Math.abs(L - base.L) * 1.2), base.h) }));
}
$('snap').onchange = $('gReadable').onchange = renderGenerate;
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
$('timeline').innerHTML = TIMELINE.map(([y, who, what, ch], i) => `<li><button data-goto="${ch}" title="${who}: ${what}"><i style="--c:${fromOklch(0.68, 0.14, 20 + i * 22)}"></i><b>${y}</b><span>${who}</span><small>${what}</small></button></li>`).join('');

const TONES = [
  ['Light', '明', 'Bright colors of the same strength.'],
  ['Dark', '暗', 'Dark colors with a similar feeling.'],
  ['Pale', '淡', 'Related colors, made softer and weaker.'],
  ['Deep', '濃', 'Strong, intense colors, as in old dyed cloth. Wada: 濃又深, rich and deep.'],
  ['Mixed', '汎', 'A free mix of light, dark, pale and deep. Wada: 汎, "pan", meaning all.'],
];
$('toneCards').innerHTML = TONES.map(([t, kanji, desc]) => {
  const ns = NUMS.filter(n => INFO[n].tone === t);
  const ex = ns.find(n => COMBOS[n].length === 3) || ns[0];
  return `<a class="tone" href="#browse" data-tone="${t}" title="${desc} Click to browse them."><div class="ex">${COMBOS[ex].map(c => `<div style="background:${c.hex}"></div>`).join('')}</div>
    <div class="txt"><b>${kanji}</b><span>${t}</span><small>${ns.length}</small></div></a>`;
}).join('');
// Clicking a tone card opens Browse with that tone
$('toneCards').onclick = e => { const a = e.target.closest('[data-tone]'); if (a) { ['bSearch', 'bSize', 'bFamily', 'bTemp'].forEach(id => $(id).value = ''); $('bReadable').checked = false; $('bTone').value = a.dataset.tone; state.browseLimit = 36; } };

const WHEEL = { Complementary: [0, 180], Analogous: [-30, 0, 30], 'Split complementary': [0, 150, 210], Triadic: [0, 120, 240], Square: [0, 90, 180, 270] };
let wheelKind = 'Triadic';
// Approximate PCCS-style tones: [name, OKLCH lightness, share of full chroma]
const PCCS = [['pale', .92, .25], ['light', .85, .55], ['bright', .76, .85], ['vivid', .66, 1],
  ['light grayish', .8, .12], ['soft', .72, .42], ['strong', .6, .8], ['deep', .45, .75],
  ['grayish', .56, .14], ['dull', .55, .4], ['dark grayish', .33, .1], ['dark', .32, .45]];

function renderGuide() {
  const hex = state.hex, lch = toLch(hex), ok = toOklch(hex);
  const swatch = (h, label, extra = '') => `<button class="tile" data-hex="${h}" style="background:${h};color:${textOn(h)}" ${extra}><span>${label}</span></button>`;

  // Three numbers
  const bar = (label, value, max, text) => `<div class="meter"><span>${label}</span><div><i style="width:${Math.min(100, value / max * 100)}%"></i></div><b>${text}</b></div>`;
  $('demoHvc').innerHTML = `<div class="demo-row"><div class="swatch-lg" style="background:${hex}"></div><div class="meters">
    ${lch.C < GRAY ? bar('Hue', 0, 360, '—') : bar('Hue', lch.h, 360, `${Math.round(lch.h)}°`)}${bar('Lightness', lch.L, 100, Math.round(lch.L))}${bar('Chroma', lch.C, 130, Math.round(lch.C))}
    <p class="tag-line"><span>${tone(lch)}</span><span>${temp(lch)}</span></p></div></div>`;

  // Albers: the same color on two grounds
  const g1 = fromOklch(Math.min(0.95, ok.L + 0.3), ok.C * 0.6, ok.h + 180), g2 = fromOklch(Math.max(0.15, ok.L - 0.35), ok.C, ok.h + 30);
  $('demoAlbers').innerHTML = `<div class="albers"><div style="background:${g1}"><span style="background:${hex}"></span></div>
    <div style="background:${g2}"><span style="background:${hex}"></span></div></div>`;

  // Itten: seven contrasts made from your color
  const at = (dL, dC, dh) => fromOklch(Math.min(0.97, Math.max(0.15, ok.L + dL)), Math.max(0, ok.C * dC), ok.h + dh);
  const pair = (a, b) => `<div class="pair"><i style="background:${a}"></i><i style="background:${b}"></i></div>`;
  const tiles = [
    ['Hue', `<div class="pair">${[0, 120, 240].map(d => `<i style="background:${fromOklch(Math.max(ok.L, .6), Math.max(ok.C, .12), ok.h + d)}"></i>`).join('')}</div>`],
    ['Light–dark', pair(at(0.35, 0.5, 0), at(-0.35, 1, 0))],
    ['Cold–warm', pair(fromOklch(.65, .14, 45), fromOklch(.6, .12, 230))],
    ['Complementary', pair(hex, fromOklch(ok.L, ok.C, ok.h + 180))],
    ['Simultaneous', `<div class="simul"><div style="background:${at(0, 1, 0)}"><span></span></div><div style="background:${at(0, 1, 180)}"><span></span></div></div>`],
    ['Saturation', pair(fromOklch(ok.L, Math.max(ok.C, .15), ok.h), fromOklch(ok.L, .02, ok.h))],
    ['Extension', `<div class="pair"><i style="flex:1;background:#f6d000"></i><i style="flex:3;background:#6a3d9a"></i></div>`],
  ];
  const goethe = [['#f6d000', 3, '#6a3d9a', 9], ['#f28c28', 4, '#2756a8', 8], ['#d8312f', 6, '#2e8b57', 6]];
  $('demoItten').innerHTML = `<div class="contrasts">${tiles.map(([n, art], i) => `<div class="ct">${art}<small>${i + 1}. ${n}</small></div>`).join('')}</div>
    <div class="goethe" title="Goethe's balanced areas, as used by Itten: yellow:violet 1:3, orange:blue 1:2, red:green 1:1">${goethe.map(([a, aw, b, bw]) => `<div><i style="flex:${aw};background:${a}"></i><i style="flex:${bw};background:${b}"></i></div>`).join('')}</div>`;

  // Moon & Spencer: identity, similarity, ambiguity, contrast
  const rel = [['Same', hex, 'ok'], ['Similar', at(0.06, 1, 12), 'ok'], ['Almost the same', at(0.12, 1, 40), 'no'], ['Contrast', at(ok.L > .6 ? -0.4 : 0.35, 1, 180), 'ok']];
  $('demoOrder').innerHTML = `<div class="rel">${rel.map(([n, b, v]) => `<div class="${v}"><div class="pair"><i style="background:${hex}"></i><i style="background:${b}"></i></div><small>${v === 'no' ? '✕' : '✓'} ${n}</small></div>`).join('')}</div>`;

  // Color wheel with the harmony angles of your color
  const ring = Array.from({ length: 24 }, (_, i) => fromOklch(0.72, 0.13, i * 15)).join(',');
  $('demoWheel').innerHTML = `<div class="wheel-wrap"><div class="wheel" style="--ring:conic-gradient(from 90deg, ${ring}, ${ring.split(',')[0]})">
      ${'<span class="wdot"></span>'.repeat(4)}<div class="hub" style="background:${hex}"></div></div>
    <div class="wheel-side"><div class="seg wheel-kinds">${Object.keys(WHEEL).map(k => `<button data-wheel="${k}">${k}</button>`).join('')}</div>
      <div class="pair big"></div></div></div>`;
  updateWheel();

  // Tones of your hue with PCCS-style names
  const fullC = Math.max(ok.C, 0.12);
  $('demoTone').innerHTML = `<div class="tone-grid">${PCCS.map(([n, L, c]) => swatch(fromOklch(L, fullC * c * 1.4, ok.h), n)).join('')}</div>`;

  // 60-30-10 with the first Wada palette of the color
  const n = state.selected.combos.find(x => COMBOS[x].length >= 3) || state.selected.combos[0];
  const cs = COMBOS[n].map(c => c === state.selected ? hex : c.hex);
  const parts = cs.length >= 3 ? [60, 30, 10] : [70, 30];
  $('demoArea').innerHTML = `<div class="room" style="background:${cs[0]}"><div class="sofa" style="background:${cs[1]}"></div>${cs[2] ? `<div class="pillow" style="background:${cs[2]}"></div><div class="pillow two" style="background:${cs[2]}"></div>` : ''}<div class="lamp" style="background:${cs[2] || cs[1]}"></div></div>
    <div class="ext">${parts.map((p, i) => `<div style="flex:${p};background:${cs[i]};color:${textOn(cs[i])}">${p}%</div>`).join('')}</div>`;

  // HSL lightness does not match what we see
  const hsl = [['#ffff00', 'Yellow'], ['#00ff00', 'Green'], ['#ff00ff', 'Magenta'], ['#0000ff', 'Blue']];
  $('demoSpace').innerHTML = `<div class="ext tall">${hsl.map(([h, nm]) => `<div style="background:${h};color:${textOn(h)}"><b>${nm}</b><small>HSL 50%</small><small>OKLCH ${Math.round(toOklch(h).L * 100)}%</small></div>`).join('')}</div>
    <div class="ext gray">${hsl.map(([h]) => { const y = simulate(h, 'achromatopsia'); return `<div style="background:${y}"></div>`; }).join('')}</div>`;

  // Contrast of your color with black and white text
  $('demoContrast').innerHTML = `<div class="ext tall">${['#000000', '#ffffff'].map(t => { const r = contrast(hex, t); return `<div style="background:${hex};color:${t}"><b class="huge">Aa</b><small>${ratio1(r)}:1 · ${level(r)}</small></div>`; }).join('')}</div>`;

  // Color blindness: your color and two harmony colors of the same lightness
  const comp = fromOklch(ok.L, ok.C, ok.h + 180), tri = fromOklch(ok.L, ok.C, ok.h + 120);
  const types = [['normal', 'Typical'], ['protanopia', 'Protan'], ['deuteranopia', 'Deutan'], ['tritanopia', 'Tritan'], ['achromatopsia', 'No color']];
  $('demoCvd').innerHTML = `<div class="cvd">${types.map(([t, label]) => `<div><div class="trio">${[hex, comp, tri].map(h => `<span style="background:${simulate(h, t)}"></span>`).join('')}</div><small>${label}</small></div>`).join('')}</div>`;
}
// Moves the existing dots, so they spring to their new angles
function updateWheel() {
  const ok = toOklch(state.hex), angles = WHEEL[wheelKind];
  const hexes = angles.map(a => a === 0 ? state.hex : fromOklch(ok.L, ok.C, ok.h + a));
  $$('#demoWheel .wdot').forEach((d, i) => {
    const a = angles[i] ?? 0;
    d.style.setProperty('--a', `${ok.h + a}deg`);
    d.style.background = hexes[i] || state.hex;
    d.style.opacity = i < angles.length ? 1 : 0;
    d.title = a === 0 ? 'Your color' : `${a}°`;
  });
  $$('#demoWheel [data-wheel]').forEach(b => { b.classList.toggle('on', b.dataset.wheel === wheelKind); b.setAttribute('aria-pressed', b.dataset.wheel === wheelKind); });
  document.querySelector('#demoWheel .pair').innerHTML = hexes.map(h => `<i style="background:${h}"></i>`).join('');
}
$('demoWheel').onclick = e => { const b = e.target.closest('[data-wheel]'); if (b) { wheelKind = b.dataset.wheel; updateWheel(); } };

// ---------- Type ----------
// Free fonts from Google Fonts: [css2 spec, fallback stack, heading weight, already loaded by this page]
const FONTS = {
  'Literata': ['Literata:wght@400;700', 'Georgia, serif'],
  'Source Serif 4': ['Source+Serif+4:wght@400;700', 'Georgia, serif'],
  'Source Sans 3': ['Source+Sans+3:wght@400;700', 'system-ui, sans-serif'],
  'Newsreader': ['Newsreader:wght@400;700', 'Georgia, serif', 400],
  'Inter': ['Inter:wght@100..900', 'system-ui, sans-serif'],
  'system-ui': [null, '-apple-system, "Segoe UI", Roboto, sans-serif'],
  'Public Sans': ['Public+Sans:wght@400;700', 'system-ui, sans-serif'],
  'Fraunces': ['Fraunces:wght@400;700', 'Georgia, serif', 400, true],
  'DM Sans': ['DM+Sans:wght@400;700', 'system-ui, sans-serif', 600, true],
  'Playfair Display': ['Playfair+Display:wght@400;700', 'Georgia, serif'],
  'Instrument Serif': ['Instrument+Serif', 'Georgia, serif', 400],
  'Space Grotesk': ['Space+Grotesk:wght@400;700', 'system-ui, sans-serif'],
  'Bricolage Grotesque': ['Bricolage+Grotesque:wght@400;700', 'system-ui, sans-serif'],
  'Manrope': ['Manrope:wght@400;700', 'system-ui, sans-serif'],
  'IBM Plex Sans': ['IBM+Plex+Sans:wght@400;700', 'system-ui, sans-serif'],
  'Atkinson Hyperlegible': ['Atkinson+Hyperlegible:wght@400;700', 'system-ui, sans-serif'],
  'Lexend': ['Lexend:wght@400;700', 'system-ui, sans-serif'],
  'Andika': ['Andika:wght@400;700', 'system-ui, sans-serif'],
  'JetBrains Mono': ['JetBrains+Mono:wght@400;700', 'ui-monospace, monospace'],
  'IBM Plex Mono': ['IBM+Plex+Mono:wght@400;700', 'ui-monospace, monospace'],
  'Fira Code': ['Fira+Code:wght@400;700', 'ui-monospace, monospace'],
  'Fira Sans': ['Fira+Sans:wght@400;700', 'system-ui, sans-serif'],
  'Noto Sans JP': ['Noto+Sans+JP:wght@400;700', 'sans-serif'],
  'Noto Serif JP': ['Noto+Serif+JP:wght@400;700', 'serif'],
  'Zen Kaku Gothic New': ['Zen+Kaku+Gothic+New:wght@400;700', 'sans-serif'],
  'Roboto': ['Roboto:wght@400;700', 'system-ui, sans-serif'],
  'Arimo': ['Arimo:wght@400;700', 'system-ui, sans-serif'],
};
const stack = f => f === 'system-ui' ? `system-ui, ${FONTS[f][1]}` : `"${f}", ${FONTS[f][1]}`;
const headWeight = f => FONTS[f][2] || 700;
// One stylesheet per family from fonts/ (this site hosts its fonts), added once.
// The browser downloads a font file only when text uses it.
const loadedFonts = new Set();
function loadFonts(...families) {
  families.forEach(f => {
    const [spec, , , preloaded] = FONTS[f];
    if (!spec || preloaded || loadedFonts.has(f)) return;
    loadedFonts.add(f);
    document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="fonts/${f.toLowerCase().replaceAll(' ', '-')}.css">`);
  });
}
const fontLink = f => f === 'system-ui' ? '<span>System font</span>' : `<a href="https://fonts.google.com/specimen/${f.replaceAll(' ', '+')}" target="_blank" rel="noopener" title="Open ${f} on Google Fonts">${f}</a>`;
function fontImport(h, b) {
  const specs = [...new Set([h, b])].map(f => FONTS[f][0]).filter(Boolean);
  return `/* ${h === b ? h : `${h} + ${b}`}${specs.length ? ', free from Google Fonts' : ''} */\n`
    + (specs.length ? `/* For visitors in the EU, download the fonts and host them yourself. */\n@import url("https://fonts.googleapis.com/css2?${specs.map(s => 'family=' + s).join('&')}&display=swap");\n` : '');
}
function fontCss(h, b) {
  return fontImport(h, b) + `\nbody { font-family: ${stack(b)}; line-height: 1.5; }\nh1, h2, h3 { font-family: ${stack(h)}; font-weight: ${headWeight(h)}; line-height: 1.15; }`;
}

// What people make, and three pairings for each: [heading font, text font, why]
const USES = [
  { id: 'read', label: 'Long reading', ex: 'Articles, books, docs', glyph: 'Aa',
    head: 'The color of old cloth', body: 'Wada printed his palettes in 1933. He chose colors from kimono, paintings and the street, and he put them side by side.',
    pairs: [['Literata', 'Literata', 'Made for long reading on screens, for Google Play Books.'],
      ['Source Sans 3', 'Source Serif 4', 'Made as a set: sans for titles, serif for text.'],
      ['Newsreader', 'Newsreader', 'Made for news text. Strong at small sizes.']] },
  { id: 'ui', label: 'Apps and UI', ex: 'Dashboards, forms, settings', glyph: 'Aa',
    head: 'Account settings', body: 'Choose how often we send you email. You can change this at any time.', ui: true,
    pairs: [['Inter', 'Inter', 'Made for screens. A free font with the plain feel of Helvetica.'],
      ['system-ui', 'system-ui', 'No download. Each device uses its own font: San Francisco, Segoe UI or Roboto.'],
      ['Public Sans', 'Public Sans', 'Neutral and plain. From the US Web Design System.']] },
  { id: 'slides', label: 'Slides and talks', ex: 'Decks, keynotes, classes', glyph: 'Aa', slides: true,
    pairs: [['Space Grotesk', 'Inter', 'Strong titles that read from the back of the room.'],
      ['Fraunces', 'DM Sans', 'Warm serif titles, plain text for bullets. This site uses this pair.'],
      ['Atkinson Hyperlegible', 'Atkinson Hyperlegible', 'Clear letters for large rooms and low vision.']] },
  { id: 'edit', label: 'Headlines', ex: 'Magazines, portfolios, events', glyph: 'Aa',
    head: 'Spring in Kyoto', body: 'Twelve photographers and the colors of one season.',
    pairs: [['Playfair Display', 'Source Sans 3', 'High contrast for big titles. Use it at 28px or more.'],
      ['Fraunces', 'DM Sans', 'Soft and warm. This site uses this pair.'],
      ['Instrument Serif', 'Inter', 'Narrow and elegant. It has one weight, so use it only for titles.']] },
  { id: 'brand', label: 'Brand and marketing', ex: 'Landing pages, products', glyph: 'Aa',
    head: 'Design faster', body: 'Palettes, fonts and checks in one place. Free for everyone.', ui: true,
    pairs: [['Space Grotesk', 'IBM Plex Sans', 'Unusual shapes for tech brands.'],
      ['Bricolage Grotesque', 'Inter', 'Bold and playful at large sizes.'],
      ['Manrope', 'Manrope', 'Modern and clean. One family for everything.']] },
  { id: 'access', label: 'Easy to read', ex: 'Public services, schools, low vision', glyph: 'Il1',
    head: 'Get a library card', body: 'Fill in the form. It takes about 5 minutes.', glyphs: 'Il1 O0 rn m',
    pairs: [['Atkinson Hyperlegible', 'Atkinson Hyperlegible', 'Made by the Braille Institute: I, l and 1 all look different.'],
      ['Lexend', 'Lexend', 'Wide letters and spacing. Its makers say this helps some readers.'],
      ['Andika', 'Andika', 'Made by SIL for people who learn to read.']] },
  { id: 'code', label: 'Code and data', ex: 'Docs, terminals, tables', glyph: '{ }', code: true,
    head: 'Use your color', glyphs: 'Il1 O0 {}',
    pairs: [['Inter', 'JetBrains Mono', 'Tall letters. 0 and O, 1 and l look different.'],
      ['IBM Plex Sans', 'IBM Plex Mono', 'Made as a set: the mono fits the sans.'],
      ['Fira Sans', 'Fira Code', 'Ligatures: => and != show as one symbol.']] },
  { id: 'jp', label: 'Japanese and more', ex: 'Many languages', glyph: 'あ',
    head: '色の組み合わせ', body: '和田三造『配色総鑑』1933. Colors that work together.',
    pairs: [['Noto Sans JP', 'Noto Sans JP', 'Japanese and Latin. The Noto family covers most languages.'],
      ['Noto Serif JP', 'Noto Serif JP', 'Mincho (serif) style for long or formal text.'],
      ['Zen Kaku Gothic New', 'Zen Kaku Gothic New', 'Gothic (sans) style with a soft, modern feel.']] },
];
let typeUse = 'read', scaleRatio = 1.25, lineH = 1.5, weight = 400;
$('uses').innerHTML = USES.map(u => `<button class="use" data-use="${u.id}" aria-pressed="false"><b style="font-family:${esc(stack(u.pairs[0][0]))}">${u.glyph}</b><span>${u.label}</span><small>${u.ex}</small></button>`).join('');
$('uses').onclick = e => { const b = e.target.closest('[data-use]'); if (b) { typeUse = b.dataset.use; renderSpecs(); } };
$('tSample').oninput = () => renderSpecs();

// Your color in its first Wada palette with 3 or more colors
function wadaPalette() {
  const n = state.selected.combos.find(x => COMBOS[x].length >= 3) || state.selected.combos[0];
  const cs = COMBOS[n];
  return { n, hexes: cs.map(c => c === state.selected ? state.hex : c.hex), names: cs.map(c => c === state.selected ? 'Your color' : c.name), title: `Wada No. ${n} with your color`, num: n };
}
// Five chart bars in the palette colors that show on the background
const bars = (r, hexes) => { const cs = hexes.filter(x => x !== r.bg); const list = cs.length ? cs : [r.text]; return Array.from({ length: 5 }, (_, i) => list[i % list.length]); };
// Title slide: text on the background, a block of the accent, and the palette as a thin strip
function titleSlide(r, s, hexes, title = 'Colors that work together') {
  return `<div class="slide s-title" style="background:${s(r.bg)};color:${s(r.text)}"><i class="s-block" style="background:${s(r.accent)}"></i>
    <small>Design review · 2026</small><h4>${esc(title)}</h4><p>Studio Kaze</p>
    <div class="s-strip">${hexes.map(x => `<i style="background:${s(x)}"></i>`).join('')}</div></div>`;
}
// A short deck: title, bullets, chart and quote. r = color roles, s = vision filter.
function slidesHtml(r, s, [h, b], hexes) {
  return `<div class="deck" style="--hf:${esc(stack(h))};--bf:${esc(stack(b))};--hw:${headWeight(h)}">
    ${titleSlide(r, s, hexes)}
    <div class="slide" style="background:${s(r.bg)};color:${s(r.text)}"><h4>What we learned</h4><ul style="--dot:${s(r.accent)}"><li>Fewer colors, more contrast</li><li>One font family for text</li><li>Big type reads from far away</li></ul></div>
    <div class="slide" style="background:${s(r.bg)};color:${s(r.text)}"><h4>Visitors grew 42%</h4><div class="chart">${bars(r, hexes).map((x, i) => `<i style="height:${[38, 52, 46, 70, 92][i]}%;background:${s(x)}"></i>`).join('')}</div></div>
    <div class="slide s-quote" style="background:${s(r.surface)};color:${s(r.surfaceText)}"><blockquote>“This fact makes color the most relative medium in art.”</blockquote><small>Josef Albers, 1963</small></div>
  </div>`;
}
// [name, foreground, background, needed ratio, kind]. Only text checks decide "Readable".
const SLIDE_CHECKS = r => [
  ['Text on slides', r.text, r.bg, 4.5, 'text'],
  ['Quote text', r.surfaceText, r.surface, 4.5, 'text'],
  ['Color block against slide', r.accent, r.bg, 3, 'shape'],
];
const KIND = { text: 'for text', large: 'for large text', shape: 'for shapes' };
const checksTable = checks => `<table><tr><th>Check</th><th>Colors</th><th>Contrast</th><th>Needs</th><th>Result</th></tr>
  ${checks.map(([name, fg, bg, need, kind]) => { const c = contrast(fg, bg), pass = c >= need, shape = kind === 'shape';
    return `<tr><td>${name}</td><td><i style="background:${fg}"></i> on <i style="background:${bg}"></i></td>
    <td>${ratio1(c)}:1</td><td>${need}:1 <small>${KIND[kind]}</small></td><td class="${pass ? 'pass' : shape ? 'weak' : 'failc'}">${pass ? (shape ? 'Clear' : 'Pass') : shape ? 'Hard to see' : 'Fail'}</td></tr>`; }).join('')}</table>`;

const USE_FORMAT = { slides: 'slides', edit: 'poster', brand: 'poster' };
function renderSpecs() {
  const u = USES.find(x => x.id === typeUse), p = workPalette();
  $$('#uses [data-use]').forEach(b => b.setAttribute('aria-pressed', b.dataset.use === typeUse));
  loadFonts(...USES.map(x => x.pairs[0][0]), ...u.pairs.flat().filter(f => FONTS[f]));
  const own = $('tSample').value.trim();
  $('specs').innerHTML = u.pairs.map(([h, b, why], i) => {
    const r = themeRoles(p.hexes, ['light', 'color', 'dark'][i]);
    const kick = contrast(r.accent, r.bg) >= 3 ? r.accent : r.text;
    const vars = `--hf:${esc(stack(h))};--bf:${esc(stack(b))};--hw:${headWeight(h)}`;
    const code = `<pre><span style="color:${kick}">const</span> accent = "${r.accent}";\n<span style="color:${kick}">if</span> (ratio >= 4.5) ship();</pre>`;
    const art = u.slides
      ? `<div class="spec-art spec-slide" style="${vars}">${titleSlide(r, x => x, p.hexes, own || 'Colors that work together')}</div>`
      : `<div class="spec-art" style="background:${r.bg};color:${r.text};${vars}">
        <small style="color:${kick}">${esc(u.label)}</small>
        <h3>${esc(own || u.head)}</h3>
        ${u.code ? code : `<p>${esc(u.body)}</p>`}
        <div class="spec-ui">${u.ui ? `<span class="spec-btn" style="background:${r.accent};color:${r.accentText}">Save changes</span>` : ''}${u.glyphs ? `<span class="glyphs">${u.glyphs}</span>` : ''}</div>
      </div>`;
    return `<article class="spec">${art}
      <div class="spec-meta">
        <div class="spec-names">${h === b ? fontLink(h) : `${fontLink(h)} <i>+</i> ${fontLink(b)}`}</div>
        <p class="spec-why">${why}</p>
        <div class="spec-actions"><button class="btn" data-design="${i}">Use in Design</button><button class="btn ghost" data-css="${i}">Copy CSS</button></div>
      </div></article>`;
  }).join('');
}
$('specs').onclick = e => {
  const u = USES.find(x => x.id === typeUse);
  const c = e.target.closest('[data-css]');
  if (c) { const [h, b] = u.pairs[c.dataset.css]; return copy(fontCss(h, b), state.hex, 'Copied font CSS'); }
  const d = e.target.closest('[data-design]');
  if (d) { design.format = USE_FORMAT[typeUse] || 'site'; design.font = `${typeUse}:${d.dataset.design}`; design.theme = ['light', 'color', 'dark'][d.dataset.design]; location.hash = 'design'; }
};

// The rules, each with a small demo made from your color
const RATIOS = [[1.2, 'Minor third'], [1.25, 'Major third'], [1.333, 'Perfect fourth'], [1.5, 'Perfect fifth'], [1.618, 'Golden ratio']];
const STEPS = [['display', 4], ['h1', 3], ['h2', 2], ['h3', 1], ['body', 0], ['small', -1]];
const MEASURE_TEXT = 'Short lines make the eye jump back too often, and long lines make it hard to find the next line. '.repeat(4);
function renderType() {
  renderSpecs();
  const hex = state.hex, ink = inkOn(hex, '#fffdf9');
  loadFonts('Source Serif 4', 'Inter', 'JetBrains Mono', 'Playfair Display', 'Roboto', 'Arimo', 'Source Sans 3', 'Space Grotesk');
  // Serif, sans, mono, display
  $('demoSerif').innerHTML = `<div class="voices">${[['Source Serif 4', 'Serif', 'classic, literary'], ['Inter', 'Sans', 'neutral, modern'], ['JetBrains Mono', 'Mono', 'technical'], ['Playfair Display', 'Display', 'loud, for titles']]
    .map(([f, n, v], i) => `<div><b style="font-family:${esc(stack(f))};${i === 0 ? `color:${ink}` : ''}">Ag</b><span>${n}</span><small>${v}</small></div>`).join('')}</div>`;
  // Helvetica and free look-alikes
  $('demoHelv').innerHTML = `<div class="lookalike">${[['Helvetica', 'Helvetica, if your device has it', 'Helvetica, Arial, sans-serif'], ['Inter', 'Inter · free', stack('Inter')], ['Roboto', 'Roboto · free', stack('Roboto')], ['Arimo', 'Arimo · free, same widths as Arial', stack('Arimo')], ['System', 'system-ui · no download', stack('system-ui')]]
    .map(([n, label, fam]) => `<div><b style="font-family:${esc(fam)}">Rag Grotesque 1957</b><small>${label}</small></div>`).join('')}</div>`;
  // Modular scale
  $('demoScale').innerHTML = `<div class="seg ratios" role="group" aria-label="Ratio">${RATIOS.map(([r, n]) => `<button data-ratio="${r}" title="${n}" class="${r === scaleRatio ? 'on' : ''}" aria-pressed="${r === scaleRatio}">${r}</button>`).join('')}</div>
    <div class="steps">${STEPS.map(([n, k]) => { const px = 16 * scaleRatio ** k; return `<div><small>${n} · ${px.toFixed(1)}px</small><b style="font-size:${px}px;${k === 4 ? `color:${ink}` : ''}">Color and type</b></div>`; }).join('')}</div>
    <button class="btn ghost" id="copyType">Copy as CSS</button>`;
  // Line length
  $('demoMeasure').innerHTML = `<div class="measure">${[[25, 'Too short', 'no'], [66, 'Good', 'ok'], [110, 'Too long', 'no']].map(([n, t, v]) => `<div class="${v}"><p aria-hidden="true" style="width:${n}ch">${MEASURE_TEXT}</p><small>${v === 'ok' ? '✓' : '✕'} ${n} characters · ${t}</small></div>`).join('')}</div>`;
  // Line height
  $('demoLeading').innerHTML = `<p class="leading" id="leadText" style="line-height:${lineH}">Wada put colors side by side so that each one looks better. Space between lines does the same for words: it helps the eye find the next line.</p>
    <label class="slider"><span>Line height</span><input type="range" id="leadRange" min="1" max="2.2" step="0.05" value="${lineH}"><b id="leadOut"></b></label>`;
  leadLabel();
  // Pairs
  const pairDemo = [['Playfair Display', 'Source Sans 3', 700, 'ok', 'Clear contrast'], ['Inter', 'Roboto', 700, 'no', 'Too similar'], ['Inter', 'Inter', 800, 'ok', 'One family, two weights']];
  $('demoPair').innerHTML = `<div class="rel pairs">${pairDemo.map(([h, b, w, v, t]) => `<div class="${v}"><div class="pair-box"><b style="font-family:${esc(stack(h))};font-weight:${w};color:${ink}">Spring</b><p style="font-family:${esc(stack(b))}">Colors of one season</p><span>${h} + ${b}</span></div><small>${v === 'ok' ? '✓' : '✕'} ${t}</small></div>`).join('')}</div>`;
  // Type on color
  const rows = [['Body · 16px', 16, 400, 4.5], ['Bold · 19px', 19, 700, 3], ['Large · 24px', 24, 400, 3]];
  $('demoOnColor').innerHTML = `<div class="oncolor">${[['#fffdf9', hex, 'Your color on white'], [hex, textOn(hex), `${textOn(hex) === '#ffffff' ? 'White' : 'Black'} on your color`]].map(([bg, fg, cap]) => {
    const r = contrast(fg, bg);
    return `<div style="background:${bg};color:${fg}"><small class="cap">${cap} · ${ratio1(r)}:1</small>${rows.map(([n, px, w, need]) => `<p style="font-size:${px}px;font-weight:${w}">${n}<span class="${r >= need ? 'pass' : 'failc'}">${r >= need ? '✓' : '✕'} ${need}:1</span></p>`).join('')}</div>`;
  }).join('')}</div>`;
  // Slides from far away
  const p = workPalette(), rr = roles(p.hexes, false);
  $('demoSlides').innerHTML = `<div class="far" style="background:${rr.bg};color:${rr.text}">${[[12, 'no'], [18, 'no'], [24, 'ok'], [36, 'ok']].map(([pt, v]) => `<p style="font-size:calc(${pt} / 845 * 100cqw)"><span class="${v === 'ok' ? 'pass' : 'failc'}">${v === 'ok' ? '✓' : '✕'}</span> ${pt} pt text on a slide</p>`).join('')}</div>`;
  // Variable font weight
  $('demoWeight').innerHTML = `<div class="weight"><b id="wSample" style="font-weight:${weight};color:${ink}">Aa</b><label class="slider"><span>Weight</span><input type="range" id="wRange" min="100" max="900" step="1" value="${weight}"><b id="wOut">${weight}</b></label><small>Inter: one variable file holds every weight from 100 to 900.</small></div>`;
}
function leadLabel() {
  $('leadOut').textContent = `${lineH.toFixed(2)} · ${lineH < 1.3 ? 'too tight' : lineH > 1.75 ? 'too loose' : 'good'}`;
}
$('page-type').addEventListener('input', e => {
  if (e.target.id === 'leadRange') { lineH = Number(e.target.value); $('leadText').style.lineHeight = lineH; leadLabel(); }
  if (e.target.id === 'wRange') { weight = Number(e.target.value); $('wSample').style.fontWeight = weight; $('wOut').textContent = weight; }
});
$('page-type').addEventListener('click', e => {
  const r = e.target.closest('[data-ratio]');
  if (r) { scaleRatio = Number(r.dataset.ratio); renderType(); }
  if (e.target.closest('#copyType')) copy(`:root {\n${STEPS.map(([n, k]) => `  --text-${n}: ${+(scaleRatio ** k).toFixed(3)}rem;`).join('\n')}\n}`, state.hex, 'Copied type scale');
});

// ---------- Export window ----------
const modal = $('modal');
let current = null; // { hexes, names, title }
function openModal(p, tab) {
  current = p;
  $('mKicker').textContent = p.names.join(' · ');
  $('mTitle').textContent = p.title;
  $('mWhy').textContent = p.why || '';
  syncModalSave();
  setTab(tab);
  modal.showModal();
}
function setTab() { renderExport(); }
// Give each palette color a role: background, text, accent, surface.
// When no palette color is light (or dark) enough, the background is a near-white
// (or near-black) in the hue of the palette's strongest color.
const strongest = hexes => hexes.reduce((x, y) => toOklch(y).C > toOklch(x).C ? y : x);
function roles(hexes, dark) {
  const byLight = [...hexes].sort((a, b) => luminance(b) - luminance(a));
  let bg = dark ? byLight.at(-1) : byLight[0];
  const L = toOklch(bg).L;
  if (dark ? L > 0.35 : L < 0.8) bg = fromOklch(dark ? 0.2 : 0.97, 0.015, toOklch(strongest(hexes)).h);
  return rolesOn(bg, hexes);
}
function rolesOn(bg, hexes) {
  let rest = hexes.filter(h => h !== bg);
  const readable = rest.filter(h => contrast(h, bg) >= 4.5);
  const text = readable.length ? best(bg, readable) : textOn(bg);
  rest = rest.filter(h => h !== text);
  const accent = rest.length ? strongest(rest) : text;
  const accentText = best(accent, [...hexes, '#000000', '#ffffff']);
  // A card color: a palette color, or the background made a little lighter or darker
  const ok = toOklch(bg);
  const surface = rest.find(h => h !== accent) || fromOklch(ok.L > 0.5 ? ok.L - 0.06 : ok.L + 0.08, ok.C, ok.h);
  const surfaceText = [text, ...hexes, '#000000', '#ffffff'].find(h => contrast(h, surface) >= 4.5) || textOn(surface);
  return { bg, text, accent, accentText, surface, surfaceText };
}
// ---------- Design: one working palette, shown as slides, posters or a website ----------
// The working palette follows your color (a suggested Wada palette) until you pick one.
// Picking a new color goes back to the suggestion for that color.
let picked = null;
const design = { format: 'slides', theme: 'light', font: '', vision: 'normal' };
const FORMAT_FONT = { slides: 'slides:0', poster: 'edit:0', site: 'ui:0', clothes: 'edit:1' };
const FORMATS = [['slides', 'Slides', '4-slide deck'], ['poster', 'Poster', '3 layouts'], ['site', 'Website', 'Landing page'], ['clothes', 'Clothes', '3 outfits']];
// A small picture of each format, drawn in the palette colors
function formatIcon(f, hexes) {
  const [a, b = a, c = b] = hexes;
  const shape = {
    slides: `<rect x="2" y="8" width="44" height="26" rx="3" fill="${a}"/><rect x="8" y="15" width="18" height="4" rx="1" fill="${c}"/><rect x="8" y="22" width="12" height="3" rx="1" fill="${c}"/><rect x="32" y="8" width="14" height="26" fill="${b}"/>`,
    poster: `<rect x="11" y="2" width="26" height="38" rx="3" fill="${a}"/><circle cx="29" cy="14" r="8" fill="${b}"/><rect x="15" y="27" width="16" height="4" rx="1" fill="${c}"/><rect x="15" y="33" width="10" height="3" rx="1" fill="${c}"/>`,
    clothes: `<path d="M16 6 L24 9 L32 6 L44 14 L39 22 L35 19 L35 38 L13 38 L13 19 L9 22 L4 14 Z" fill="${a}"/><path d="M19 7 L24 13 L29 7" fill="none" stroke="${c}" stroke-width="2.5"/><rect x="13" y="30" width="22" height="3" fill="${b}"/>`,
    site: `<rect x="2" y="6" width="44" height="30" rx="3" fill="${a}"/><rect x="2" y="6" width="44" height="6" rx="3" fill="${b}"/><rect x="8" y="17" width="16" height="4" rx="1" fill="${c}"/><rect x="8" y="25" width="10" height="5" rx="2" fill="${b}"/><rect x="30" y="17" width="11" height="13" rx="2" fill="${c}"/>`,
  }[f];
  return `<svg viewBox="0 0 48 42" aria-hidden="true">${shape}</svg>`;
}
const workPalette = () => picked || suggestedPalette();
function suggestedPalette() {
  const p = wadaPalette();
  return { ...p, why: `${INFO[p.num].pattern} · Suggested for your color` };
}
// Keep the address bar in step with the palette and design, unless a color change is pending
function syncUrl() { if (!urlTimer) history.replaceState(history.state, '', shareUrl()); }
function pickPalette(p, go = true) {
  const book = p.num && COMBOS[p.num], mine = book && keyOf(book.map(c => c.hex)) !== keyOf(p.hexes);
  picked = { hexes: p.hexes, names: mine ? book.map(c => p.hexes.includes(c.hex) ? c.name : 'Your color') : p.names,
    title: book ? `Wada No. ${p.num}${mine ? ' with your color' : ''}` : p.title, why: book ? INFO[p.num].pattern : p.why || '', num: p.num || 0 };
  updateWorkDots();
  if (go) location.hash = 'design'; else { renderPage(); syncUrl(); }
}
const fontKey = () => design.font || FORMAT_FONT[design.format];
function fontPair(key = fontKey()) {
  const [id, i] = key.split(':');
  return (USES.find(u => u.id === id) || USES[0]).pairs[i] || USES[0].pairs[0];
}

// Three color themes for one palette: light, dark, and the strongest color as background
function colorRoles(hexes) {
  // The strongest color that is not already the light or the dark background
  const byLight = [...hexes].sort((a, b) => luminance(b) - luminance(a));
  const middle = hexes.filter(h => h !== byLight[0] && h !== byLight.at(-1));
  return rolesOn(strongest(middle.length ? middle : hexes), hexes);
}
const best = (bg, list) => list.reduce((x, y) => contrast(y, bg) > contrast(x, bg) ? y : x);
const THEMES = [['light', 'Light'], ['dark', 'Dark'], ['color', 'Color']];
// Themes whose background is not the same as an earlier one (two-color palettes can give two)
function themesFor(hexes) {
  const seen = new Set();
  return THEMES.filter(([t]) => { const bg = themeRoles(hexes, t).bg; if (seen.has(bg)) return false; seen.add(bg); return true; });
}
const themeRoles = (hexes, theme) => theme === 'color' ? colorRoles(hexes) : roles(hexes, theme === 'dark');

// Website sample
function siteHtml(r, s, [h, b], hexes) {
  return `<div class="site" style="background:${s(r.bg)};color:${s(r.text)};--hf:${esc(stack(h))};--bf:${esc(stack(b))};--hw:${headWeight(h)}">
    <div class="site-nav"><b>Studio Kaze</b><span>Shop</span><span>Journal</span><span class="site-pill" style="border-color:${s(r.accent)}">Visit us</span></div>
    <div class="site-body">
      <div><h4>The spring collection</h4>
        <p>Cloth dyed by hand with plants, in the colors of Kyoto's old streets. Made in small batches.</p>
        <button style="background:${s(r.accent)};color:${s(r.accentText)}">Shop now</button>
        <button class="outline" style="border-color:${s(r.text)};color:${s(r.text)}">Our story</button></div>
      <div class="site-card" style="background:${s(r.surface)};color:${s(r.surfaceText)}"><small>Sold this week</small><b>1,248</b>
        <div class="chart">${bars({ bg: r.surface, text: r.surfaceText }, hexes).map((x, i) => `<i style="height:${[40, 62, 48, 80, 95][i]}%;background:${s(x)}"></i>`).join('')}</div></div>
    </div></div>`;
}
// Three poster layouts, 3:4
function postersHtml(r, s, [h, b], hexes) {
  const others = hexes.filter(x => x !== r.bg), vars = `--hf:${esc(stack(h))};--bf:${esc(stack(b))};--hw:${headWeight(h)}`;
  const base = `background:${s(r.bg)};color:${s(r.text)};${vars}`;
  return `<div class="posters">
    <div class="poster-lg p-grid" style="${base}"><small>Exhibition · 2026</small><h4>Color<br>Week</h4>
      <div class="blocks">${others.map(x => `<i style="background:${s(x)}"></i>`).join('')}</div><p>Kyoto · 12–18 May</p></div>
    <div class="poster-lg p-sun" style="${base}"><i class="sun" style="background:${s(r.accent)}"></i><h4>Spring<br>colors</h4><p>Twelve artists, one season</p></div>
    <div class="poster-lg p-bands" style="${vars}"><div style="background:${s(r.bg)};color:${s(r.text)}"><small>Talk · 7 pm</small><h4>Wada's<br>palettes</h4></div>
      ${others.map((x, i) => `<i style="background:${s(x)};flex:${others.length - i}"></i>`).join('')}</div>
  </div>`;
}
// Five looks drawn as ink doodles (style inspired by Open Doodles, CC0). Main piece = background
// color of the theme (about 60%), second piece = text color (about 30%), accent = accent color
// (about 10%), extra = surface. Lines are black ink; a small turbulence filter makes them wobble
// like a pen line. Skin is white with an ink outline, as in most doodle sets.
const INK = '#1d1b18', PAPER = '#fffdf9';
let svgId = 0;
// The card color: a soft tint in the hue of the palette's strongest color
const lookTint = (r, s) => { const ok = toOklch(s(strongest([r.bg, r.text, r.accent, r.surface]))); return fromOklch(0.93, Math.min(0.05, ok.C), ok.h); };
function outfitSvg(kind, r, s, mini = false) {
  const m = s(r.bg), sec = s(r.text), acc = s(r.accent), ext = s(r.surface), id = 'd' + (++svgId);
  // Ink on dark cloth: patterns use white ink there, so they stay visible
  const on = c => contrast(c, INK) < 3 ? PAPER : INK;
  const sh = (d, fill) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>`;
  const line = (d, w = 1.5, c = INK) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  // A limb or sleeve: a wide ink stroke, then the color on top, so the shape has an outline
  const tube = (pts, w, fill, pat) => `<polyline points="${pts}" fill="none" stroke="${INK}" stroke-width="${w + 3.6}" stroke-linecap="round" stroke-linejoin="round"/><polyline points="${pts}" fill="none" stroke="${fill}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>${pat ? `<polyline points="${pts}" fill="none" stroke="url(#${pat})" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>` : ''}`;
  const hand = (x, y) => `<circle cx="${x}" cy="${y}" r="4.2" fill="${PAPER}" stroke="${INK}" stroke-width="1.8"/>`;
  const face = (x, y) => `<circle cx="${x - 4}" cy="${y}" r="1.25" fill="${INK}"/><circle cx="${x + 4}" cy="${y}" r="1.25" fill="${INK}"/>${line(`M${x - 3} ${y + 5.5} Q${x} ${y + 8} ${x + 3} ${y + 5.5}`, 1.3)}`;
  const head = (x, y, hair) => `${tube(`${x},${y + 12} ${x},${y + 19}`, 6, PAPER)}<circle cx="${x}" cy="${y}" r="12" fill="${PAPER}" stroke="${INK}" stroke-width="1.8"/>${hair}${face(x, y + 1)}`;
  const defs = `<defs>
    <filter id="${id}w" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="1.8"/></filter>
    <pattern id="${id}s" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><path d="M0 3.5 Q1.75 1.5 3.5 3.5 T7 3.5" fill="none" stroke="${on(sec)}" stroke-width="1"/></pattern>
    <pattern id="${id}d" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.3" fill="${on(m)}"/><circle cx="7" cy="6.5" r="1" fill="${on(m)}"/></pattern>
    <pattern id="${id}t" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(-15)"><path d="M2 7 L4.5 2.5 L7 7 Z" fill="${on(sec)}"/></pattern>
  </defs>`;
  const hairShort = (x, y) => sh(`M${x - 12} ${y - 1} Q${x - 13} ${y - 15} ${x} ${y - 14} Q${x + 13} ${y - 15} ${x + 12} ${y - 2} Q${x + 6} ${y - 8} ${x - 3} ${y - 6} Q${x - 8} ${y - 4} ${x - 12} ${y - 1} Z`, INK);
  const hairBob = (x, y) => sh(`M${x - 13} ${y + 8} Q${x - 16} ${y - 15} ${x} ${y - 14} Q${x + 16} ${y - 15} ${x + 13} ${y + 8} L${x + 9} ${y + 8} Q${x + 10} ${y - 5} ${x} ${y - 6} Q${x - 10} ${y - 5} ${x - 9} ${y + 8} Z`, INK);
  const hairBun = (x, y) => `<circle cx="${x + 2}" cy="${y - 15}" r="6" fill="${INK}"/>${sh(`M${x - 12} ${y} Q${x - 12} ${y - 13} ${x} ${y - 13} Q${x + 12} ${y - 13} ${x + 12} ${y} Q${x + 4} ${y - 6} ${x - 12} ${y} Z`, INK)}`;
  const hairPony = (x, y) => `${sh(`M${x - 8} ${y - 8} Q${x - 22} ${y - 6} ${x - 30} ${y + 6} Q${x - 22} ${y + 2} ${x - 12} ${y + 2} Z`, INK)}${hairShort(x, y)}`;
  const marks = c => `<g fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round">${c}</g>`;
  const fig = {
    // Walking, with a tote bag
    everyday: `
      ${tube('75,112 66,148 58,182', 14, sec, id + 's')}${sh('M47 184 Q49 178 60 181 L66 186 Q62 192 50 191 Q45 190 47 184 Z', ext)}
      ${tube('86,112 95,147 101,180', 14, sec, id + 's')}${sh('M96 180 L110 183 Q114 187 111 191 L97 190 Q93 186 96 180 Z', ext)}
      ${sh('M68 104 L93 104 L95 118 L66 118 Z', sec)}
      ${tube('70,62 62,85 57,104', 10, m)}${hand(56, 108)}
      ${sh('M66 58 Q80 51 95 58 L97 111 Q81 116 64 111 Z', m)}${line('M66 104 Q81 108 96 104', 1.2)}
      ${head(80, 36, hairShort(80, 36))}${sh('M73 56 Q80 62 87 56 Q80 59 73 56 Z', ext)}
      ${tube('91,62 100,84 105,100', 10, m)}${hand(106, 103)}
      ${line('M101 104 Q108 92 115 104', 1.8)}${sh('M98 104 L122 104 L120 132 L100 132 Z', acc)}${line('M103 112 L117 112', 1.1, on(acc))}
      ${marks('<path d="M36 70 L42 74 M38 80 L44 80"/><path d="M128 58 l4 4 m0 -4 l-4 4"/><path d="M30 120 q4 -6 8 0"/>')}`,
    // Standing, one hand in the pocket, coffee in the other
    suit: `
      ${tube('74,114 73,150 71,182', 14, m)}${tube('87,114 88,150 90,182', 14, m)}${line('M73 122 L72 178 M88 122 L89 178', 1, on(m))}
      ${sh('M60 183 Q62 178 74 180 L77 186 Q73 191 62 190 Q58 188 60 183 Z', ext)}${sh('M86 180 Q98 178 100 183 Q102 188 98 190 Q87 191 84 186 Z', ext)}
      ${tube('68,62 61,86 66,104', 10, m)}
      ${sh('M64 58 Q80 51 96 58 L98 120 L62 120 Z', m)}${sh('M72 56 L80 82 L88 56 Z', sec)}
      ${sh('M78.5 58 L81.5 58 L83 76 L80 81 L77 76 Z', acc)}
      ${sh('M72 56 L80 82 L74 72 L68 62 Z', m)}${sh('M88 56 L80 82 L86 72 L92 62 Z', m)}
      <circle cx="80" cy="94" r="1.5" fill="${on(m)}"/><circle cx="80" cy="104" r="1.5" fill="${on(m)}"/>${line('M66 108 L74 108 M86 108 L94 108', 1.4, on(m))}
      ${sh('M88 68 L94 66 L94.5 70 L88.5 71 Z', acc)}
      ${head(80, 36, hairShort(80, 36))}${line('M72 37 a3.6 3.6 0 1 0 7.2 0 a3.6 3.6 0 1 0 -7.2 0 M80.8 37 a3.6 3.6 0 1 0 7.2 0 a3.6 3.6 0 1 0 -7.2 0 M79.2 37 L80.8 37', 1.2)}
      ${tube('92,62 104,88 95,80', 10, m)}${sh('M88 66 L100 66 L98 82 L90 82 Z', PAPER)}${sh('M87 63 L101 63 L101 67 L87 67 Z', ext)}${hand(95, 80)}
      ${marks('<path d="M92 56 q2 -5 0 -9 M97 56 q2 -5 0 -9"/><path d="M36 92 l5 0 m-2.5 -2.5 l0 5"/><path d="M126 120 q-4 4 0 8"/>')}`,
    // Hand on hip, scarf in the wind
    jacket: `
      ${tube('74,146 72,182', 7, PAPER)}${tube('86,146 88,182', 7, PAPER)}
      ${sh('M64 180 L76 180 L77 190 L62 190 Q60 186 64 180 Z', ext)}${sh('M84 180 L96 180 Q100 186 98 190 L83 190 Z', ext)}
      ${sh('M68 68 L92 68 L106 148 Q80 155 54 148 Z', sec)}<path d="M68 70 L92 70 L106 148 Q80 155 54 148 Z" fill="url(#${id}t)"/>
      ${sh('M64 58 Q72 55 77 56 L79 118 L62 116 Z', m)}${sh('M96 58 Q88 55 83 56 L81 118 L98 116 Z', m)}
      ${line('M77 56 L74 76 L67 64 M83 56 L86 76 L93 64', 1.4)}
      ${tube('67,62 54,84 66,99', 10, m)}${hand(68, 100)}
      ${tube('94,62 99,90 101,112', 10, m)}${hand(101, 116)}
      ${head(80, 36, hairBob(80, 36))}
      ${sh('M73 54 Q80 59 87 54 L86 61 Q80 64 74 61 Z', acc)}${sh('M84 60 Q96 70 116 66 Q108 74 118 80 Q98 82 84 66 Z', acc)}
      ${marks('<path d="M122 62 q6 -2 10 2 M120 72 q6 0 9 4"/><path d="M34 140 l4 -6 l4 6 z"/><path d="M40 52 l4 4 m0 -4 l-4 4"/>')}`,
    // Jogging
    sport: `
      ${tube('76,110 64,134 50,148', 14, sec)}${line('M75 112 L63 134 L50 146', 2.4, acc)}${sh('M36 146 Q40 140 50 143 L56 150 Q52 156 40 155 Q34 153 36 146 Z', ext)}${line('M38 152 L54 153', 2, acc)}
      ${tube('86,110 102,124 98,156', 14, sec)}${line('M86 112 L101 125 L97 154', 2.4, acc)}${sh('M92 156 L108 156 Q114 160 111 165 L92 165 Q88 160 92 156 Z', ext)}${line('M92 162 L111 162', 2, acc)}
      ${sh('M68 102 L92 102 L94 116 L66 116 Z', sec)}
      ${tube('71,62 58,80 66,94', 10, m)}${line('M69 64 L58 80', 2.2, acc)}${hand(67, 96)}
      ${sh('M67 56 Q81 50 95 57 L95 108 L67 108 Z', m)}${sh('M73 50 L88 50 L89 59 Q81 62 72 59 Z', m)}${line('M81 52 L81 108', 1.4, on(m))}${sh('M66 102 L96 102 L96 108 L66 108 Z', acc)}
      ${head(81, 34, hairPony(81, 34))}
      ${tube('92,62 104,80 96,66', 10, m)}${line('M93 64 L104 80', 2.2, acc)}${hand(95, 64)}
      ${marks('<path d="M28 100 L40 100 M24 110 L38 110 M30 120 L40 120"/><path d="M120 140 q4 -4 8 0"/><path d="M118 48 l5 0 m-2.5 -2.5 l0 5"/>')}`,
    // Kimono, with a folding fan
    kimono: `
      ${sh('M66 186 L78 186 L78 192 L65 192 Z M82 186 L94 186 L95 192 L82 192 Z', PAPER)}${sh('M63 192 L80 192 L80 196 L62 196 Z M80 192 L97 192 L98 196 L80 196 Z', acc)}
      ${sh('M48 64 L64 58 L64 120 Q54 128 47 120 Z', m)}<path d="M48 64 L64 58 L64 120 Q54 128 47 120 Z" fill="url(#${id}d)"/>
      ${sh('M64 58 Q80 52 96 58 L98 187 L62 187 Z', m)}<path d="M64 58 Q80 52 96 58 L98 187 L62 187 Z" fill="url(#${id}d)"/>
      ${line('M78 100 L75 186', 1.2)}${sh('M62 176 L98 176 L98 187 L62 187 Z', sec)}
      ${sh('M74 55 L80 70 L86 55 Z', PAPER)}${sh('M73 55 L84 100 L79 100 L70 57 Z', sec)}${sh('M87 55 L77 86 L81 86 L90 57 Z', sec)}
      ${sh('M62 92 L98 92 L98 110 L62 110 Z', acc)}${line('M62 101 L98 101', 2.2, sec)}${sh('M76 98 L84 98 L83 104 L77 104 Z', sec)}
      ${sh('M96 58 L112 50 L122 86 L106 94 Z', m)}<path d="M96 58 L112 50 L122 86 L106 94 Z" fill="url(#${id}d)"/>${hand(116, 50)}
      ${sh('M116 48 L100 22 Q118 12 136 26 Z', acc)}${line('M116 48 L104 22 M116 48 L111 18 M116 48 L119 18 M116 48 L127 20 M116 48 L133 24', 1.1, on(acc))}
      ${head(80, 34, hairBun(80, 34))}
      ${marks('<path d="M34 60 q4 -6 8 0 q4 6 8 0"/><path d="M134 110 l4 4 m0 -4 l-4 4"/><path d="M30 150 l6 0"/>')}`,
  }[kind];
  const blob = mini ? '' : `<path d="M80 40 Q132 38 136 100 Q140 168 82 176 Q22 182 24 112 Q22 46 80 40 Z" fill="${PAPER}" opacity=".85"/>`;
  return `<svg viewBox="0 0 160 205" role="img" aria-label="${kind} outfit">${defs}${blob}
    <ellipse cx="80" cy="197" rx="38" ry="3.5" fill="rgba(0,0,0,.1)"/><g filter="url(#${id}w)">${fig}</g></svg>`;
}
const OUTFITS = [['everyday', 'Everyday'], ['suit', 'Suit'], ['jacket', 'Jacket and dress'], ['sport', 'Sportswear'], ['kimono', 'Kimono']];
function clothesHtml(r, s, [h]) {
  return `<div class="looks">${OUTFITS.map(([k, name], i) => `<figure class="outfit" style="background:${lookTint(r, s)};--hf:${esc(stack(h))};--hw:${headWeight(h)}">
    ${outfitSvg(k, r, s)}<figcaption><small>Look ${String(i + 1).padStart(2, '0')}</small>${name}</figcaption></figure>`).join('')}</div>`;
}
// Main piece, second piece and accent, with Wada's proportions
function proportionsHtml(r, s) {
  const parts = [['Main piece', r.bg, 60], ['Second piece', r.text, 30], ['Accent', r.accent, 10]];
  return `<div class="prop">${parts.map(([n, h, w]) => `<div style="flex:${w};background:${s(h)};color:${textOn(s(h))}"><b>${w}%</b><span>${n} · ${h}</span></div>`).join('')}</div>`;
}
// A small preview of one theme, for the option buttons
function thumbHtml(format, r, fonts, hexes) {
  const id = x => x, vars = `--hf:${esc(stack(fonts[0]))};--bf:${esc(stack(fonts[1]))};--hw:${headWeight(fonts[0])}`;
  if (format === 'slides') return `<div style="${vars}">${titleSlide(r, id, hexes, 'Colors')}</div>`;
  if (format === 'clothes') return `<div class="outfit mini" style="background:${lookTint(r, id)}">${['everyday', 'suit', 'sport'].map(k => outfitSvg(k, r, id, true)).join('')}</div>`;
  if (format === 'poster') return `<div class="poster-lg p-sun mini" style="background:${r.bg};color:${r.text};${vars}"><i class="sun" style="background:${r.accent}"></i><h4>Spring</h4></div>`;
  return `<div class="mini-site" style="background:${r.bg};color:${r.text};${vars}"><i style="background:${r.surface}"></i><h4>The spring collection</h4><b style="background:${r.accent};color:${r.accentText}">Shop now</b></div>`;
}
function designChecks(format, r) {
  if (format === 'clothes') return [];
  if (format === 'slides') return SLIDE_CHECKS(r);
  if (format === 'poster') return [
    ['Text on poster', r.text, r.bg, 4.5, 'text'],
    ['Shapes against background', r.accent, r.bg, 3, 'shape'],
  ];
  return [
    ['Body text on background', r.text, r.bg, 4.5, 'text'],
    ['Button label on button', r.accentText, r.accent, 4.5, 'text'],
    ['Card text on card', r.surfaceText, r.surface, 4.5, 'text'],
    ['Button against background', r.accent, r.bg, 3, 'shape'],
  ];
}
const readableAll = checks => checks.every(([, fg, bg, need, kind]) => kind === 'shape' || contrast(fg, bg) >= need);

// Other palettes to try: Wada palettes with your color, then three harmonies
function choices() {
  const sel = state.selected, mine = $('useMine').checked;
  const wada = sel.combos.map(n => {
    const cs = COMBOS[n], hexes = cs.map(c => c === sel && mine ? state.hex : c.hex);
    return { hexes, names: cs.map(c => c === sel && mine ? 'Your color' : c.name), title: `Wada No. ${n}`, why: INFO[n].pattern, num: n };
  });
  const harm = harmonyList().filter(p => ['Complementary', 'Analogous', 'Triadic'].includes(p.title));
  const all = [...wada, ...harm], work = workPalette();
  return all.some(c => keyOf(c.hexes) === keyOf(work.hexes)) ? all : [work, ...all];
}
function renderDesign() {
  const p = workPalette(), fonts = fontPair(), s = h => simulate(h, design.vision);
  const on = isSaved(p.hexes);
  loadFonts(fonts[0], fonts[1]);
  // Your palette
  $('dKicker').textContent = picked ? 'Your palette' : 'Suggested for your color';
  $('dTitle').textContent = p.title;
  $('dWhy').textContent = picked ? p.why || '' : `From Wada's book, with your color in it. ${INFO[p.num].pattern}. Pick another palette below or on any palette card.`;
  $('dSwatches').innerHTML = p.hexes.map((h, i) => `<button class="dsw" data-hex="${h}" style="background:${h};color:${textOn(h)}" title="Copy ${esc(p.names[i])} ${h}"><b>${esc(p.names[i])}</b><span>${h}</span></button>`).join('');
  const key = keyOf(p.hexes), list = choices();
  $('dChoices').innerHTML = list.map((c, i) => `<button class="chip${keyOf(c.hexes) === key ? ' on' : ''}" data-choice="${i}" title="${esc(c.title)}: ${esc(c.why || c.names.join(', '))}" aria-pressed="${keyOf(c.hexes) === key}"><span>${c.hexes.map(h => `<i style="background:${h}"></i>`).join('')}</span><small>${c.num ? `No. ${c.num}` : esc(c.title.split(' ')[0])}</small></button>`).join('');
  $('dSave').setAttribute('aria-pressed', on);
  $('dSave').title = on ? 'Remove from saved' : 'Save this palette';
  // Controls
  $('dFormats').innerHTML = FORMATS.map(([f, label, hint]) => `<button class="format${f === design.format ? ' on' : ''}" data-format="${f}" aria-pressed="${f === design.format}">
    ${formatIcon(f, p.hexes)}<span><b>${label}</b><small>${hint}</small></span></button>`).join('');
  $('dFont').value = fontKey();
  $('dVision').value = design.vision;
  // Options: one per theme
  const themes = themesFor(p.hexes);
  if (!themes.some(([t]) => t === design.theme)) design.theme = themes[0][0];
  const r = themeRoles(p.hexes, design.theme);
  $('dOptions').innerHTML = themes.map(([t, label]) => {
    const ok = readableAll(designChecks(design.format, themeRoles(p.hexes, t))), clothes = design.format === 'clothes';
    const badge = clothes ? `<small>${{ light: 'Light main piece', dark: 'Dark main piece', color: 'Strong main piece' }[t]}</small>`
      : `<small class="${ok ? 'pass' : 'failc'}">${ok ? '✓ Readable' : '✕ Text hard to read'}</small>`;
    return `<button class="option${t === design.theme ? ' on' : ''}" data-theme="${t}" aria-pressed="${t === design.theme}" aria-label="${label} option, ${clothes ? `${t} main piece` : ok ? 'text is readable' : 'some text is hard to read'}">
      <div class="thumb" aria-hidden="true">${thumbHtml(design.format, themeRoles(p.hexes, t), fonts, p.hexes)}</div>
      <span><b>${label}</b>${badge}</span></button>`;
  }).join('');
  // Canvas
  $('dCanvas').className = 'canvas c-' + design.format;
  $('dCanvas').innerHTML = design.format === 'slides' ? slidesHtml(r, s, fonts, p.hexes)
    : design.format === 'poster' ? postersHtml(r, s, fonts, p.hexes)
    : design.format === 'clothes' ? clothesHtml(r, s, fonts) : siteHtml(r, s, fonts, p.hexes);
  let minD = Infinity;
  const sim = p.hexes.map(h => toLab(s(h)));
  for (let i = 0; i < sim.length; i++) for (let j = i + 1; j < sim.length; j++) minD = Math.min(minD, dist(sim[i], sim[j]));
  const visionNote = design.vision === 'normal' ? '' : minD < 12 ? ' For this vision type, two palette colors look almost the same.' : ' For this vision type, all palette colors stay easy to tell apart.';
  if (design.format === 'clothes') {
    $('dChecks').innerHTML = proportionsHtml(r, s) + `<p class="note">Wear about 60% of the main color, 30% of the second and 10% of the accent. Wada wrote that a color on a large area looks lighter and weaker than in a small swatch, and that Similar · Mixed palettes are the safest for clothes.${visionNote}</p>`;
    return;
  }
  $('dChecks').innerHTML = checksTable(designChecks(design.format, r))
    + `<p class="note">Contrast follows WCAG 2.2 and uses the true colors. Shapes that only decorate do not need contrast.${design.format === 'slides' ? ' Projectors make colors paler, so aim higher than 4.5:1 for slide text. Sizes follow 36pt titles and 24pt text on a 16:9 slide.' : ''}${design.vision === 'normal' ? '' : minD < 12 ? ' For this vision type, two palette colors look almost the same. Do not use color alone to show meaning.' : ' For this vision type, all palette colors stay easy to tell apart.'}</p>`;
}
// Palette roles and fonts as CSS, ready for a project
function themeCss() {
  const p = workPalette(), [h, b] = fontPair(), r = themeRoles(p.hexes, design.theme);
  return `${fontImport(h, b)}

/* ${p.title} · ${THEMES.find(t => t[0] === design.theme)[1]} theme */
:root {
  --bg: ${r.bg};
  --text: ${r.text};
  --accent: ${r.accent};
  --on-accent: ${r.accentText};
  --surface: ${r.surface};
  --on-surface: ${r.surfaceText};
}
body { background: var(--bg); color: var(--text); font-family: ${stack(b)}; line-height: 1.5; }
h1, h2, h3 { font-family: ${stack(h)}; font-weight: ${headWeight(h)}; line-height: 1.15; }
.button { background: var(--accent); color: var(--on-accent); }
.card { background: var(--surface); color: var(--on-surface); }`;
}
// Design state in the share link: &d=slides.light.slides-0
const designParam = () => `${design.format}.${design.theme}.${(design.font || '').replace(':', '-')}`;
function readDesignParam() {
  const [f, t, k] = (new URLSearchParams(location.search).get('d') || '').split('.');
  if (FORMAT_FONT[f]) design.format = f;
  if (THEMES.some(x => x[0] === t)) design.theme = t;
  const key = (k || '').replace('-', ':'), [id, i] = key.split(':');
  if (USES.some(u => u.id === id && u.pairs[i])) design.font = key;
}
// The Design tab shows the working palette as small dots
function updateWorkDots() {
  $('tabPal').innerHTML = workPalette().hexes.map(h => `<i style="background:${h}"></i>`).join('');
}
$('dFont').innerHTML = USES.map(u => `<optgroup label="${u.label}">${u.pairs.map(([h, b], i) => `<option value="${u.id}:${i}">${h === b ? h : `${h} + ${b}`}</option>`).join('')}</optgroup>`).join('');
$('page-design').addEventListener('click', e => {
  const t = e.target;
  keyClick = e.detail === 0;
  const f = t.closest('[data-format]');
  if (f) { design.format = f.dataset.format; renderDesign(); syncUrl(); return refocus(`[data-format="${f.dataset.format}"]`); }
  const th = t.closest('[data-theme]');
  if (th) { design.theme = th.dataset.theme; renderDesign(); syncUrl(); return refocus(`[data-theme="${th.dataset.theme}"]`); }
  const c = t.closest('[data-choice]');
  if (c) { pickPalette(choices()[c.dataset.choice], false); return refocus(`[data-choice="${c.dataset.choice}"]`); }
  if (t.closest('#dSave')) return toggleSave(workPalette());
  if (t.closest('#dShare')) return copy(`${location.origin}${location.pathname}?c=${state.hex.slice(1)}&p=${paletteCode(workPalette())}&d=${designParam()}#design`, state.hex, 'Link to this design copied');
  if (t.closest('#dCss')) return copy(themeCss(), state.hex, 'Copied theme CSS');
  if (t.closest('#dExport')) return openModal(workPalette(), 'export');
});
$('dFont').onchange = () => { design.font = $('dFont').value; renderDesign(); syncUrl(); };
// Rendering replaces the buttons, so give focus back to the one that was used
let keyClick = false;
const refocus = sel => { const el = keyClick && document.querySelector('#page-design ' + sel); if (el) el.focus({ preventScroll: true }); };
$('dVision').onchange = () => { design.vision = $('dVision').value; renderDesign(); };

const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'color';
function slugs(names) {
  const seen = {};
  return names.map(n => { const s = slugify(n.replace(/^\+/, 'plus ').replace(/^-/, 'minus ')); seen[s] = (seen[s] || 0) + 1; return seen[s] > 1 ? `${s}-${seen[s]}` : s; });
}
let fmt = 'css';
// One named group per color (swatch, name, hex). Figma uses the id as the layer name.
function paletteSvg(hexes, names) {
  const W = 160, G = 16, H = 160, width = hexes.length * (W + G) - G;
  const x = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const groups = hexes.map((h, i) => {
    const left = i * (W + G);
    return `  <g id="${x(names[i])} ${h.slice(1)}">
    <rect x="${left}" y="0" width="${W}" height="${H}" rx="12" fill="${h}"/>
    <text x="${left}" y="${H + 26}" font-family="Helvetica, Arial, sans-serif" font-size="14" font-weight="600" fill="#1d1b18">${x(names[i])}</text>
    <text x="${left}" y="${H + 46}" font-family="Menlo, Consolas, monospace" font-size="12" fill="#6b6459">${h}</text>
  </g>`;
  }).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${H + 56}" viewBox="0 0 ${width} ${H + 56}">\n${groups}\n</svg>`;
}
function renderExport() {
  const ns = slugs(current.names), hs = current.hexes;
  const code = {
    css: `:root {\n${hs.map((h, i) => `  --${ns[i]}: ${h};`).join('\n')}\n}`,
    tailwind: `@theme {\n${hs.map((h, i) => `  --color-${ns[i]}: ${h};`).join('\n')}\n}`,
    tokens: JSON.stringify({ palette: Object.fromEntries(hs.map((h, i) => [ns[i], { $type: 'color', $value: h }])) }, null, 2),
    svg: paletteSvg(hs, current.names),
  }[fmt];
  $('mCode').textContent = code;
  $$('[data-fmt]').forEach(b => b.classList.toggle('on', b.dataset.fmt === fmt));
}
$$('[data-fmt]').forEach(b => b.onclick = () => { fmt = b.dataset.fmt; renderExport(); });
$('mCopy').onclick = () => copy($('mCode').textContent, current.hexes[0], 'Copied code');
$('mClose').onclick = () => modal.close();
$('mSave').onclick = () => toggleSave(current);
$('mShare').onclick = () => copy(paletteUrl(current), current.hexes[0], 'Link to this palette copied');
function syncModalSave() {
  const on = isSaved(current.hexes);
  $('mSave').setAttribute('aria-pressed', on);
  $('mSave').title = on ? 'Remove from saved' : 'Save this palette';
}
// Download the current export as a file
$('mDownload').onclick = () => {
  const ext = { css: 'css', tailwind: 'css', tokens: 'json', svg: 'svg' }[fmt];
  const type = { css: 'text/css', json: 'application/json', svg: 'image/svg+xml' }[ext];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([$('mCode').textContent], { type }));
  a.download = `${slugify(current.num ? `wada-${current.num}` : current.title)}${fmt === 'tailwind' ? '-tailwind' : ''}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`Downloaded ${a.download}`, current.hexes[0]);
};
modal.onclick = e => {
  const r = modal.getBoundingClientRect();
  if (e.target === modal && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) modal.close();
};

// ---------- Saved palettes (kept in this browser with localStorage) ----------
const keyOf = hexes => hexes.join(',');
let saved = [];
try { saved = JSON.parse((localStorage.getItem('saved-palettes') || '[]').replaceAll(' · Pan', ' · Mixed').replaceAll('Rich/Deep', 'Deep')).filter(p => Array.isArray(p.hexes) && p.hexes.every(h => /^#[0-9a-f]{6}$/.test(h)) && Array.isArray(p.names) && p.names.length === p.hexes.length); } catch { saved = []; }
const isSaved = hexes => saved.some(p => keyOf(p.hexes) === keyOf(hexes));
function toggleSave(p) {
  const k = keyOf(p.hexes), was = isSaved(p.hexes);
  saved = was ? saved.filter(s => keyOf(s.hexes) !== k)
    : [{ hexes: p.hexes, names: p.names, title: p.title, why: p.why || '', num: p.num || 0 }, ...saved];
  try { localStorage.setItem('saved-palettes', JSON.stringify(saved)); } catch { toast('Could not save. Your browser blocks storage.'); }
  // Update every card of this palette, the count and the dialog
  $$('.combo').forEach(c => {
    if (c.dataset.hexes !== k) return;
    c.classList.toggle('saved', !was);
    const b = c.querySelector('[data-act=save]');
    const label = !was ? 'Remove from saved' : 'Save this palette';
    b.setAttribute('aria-pressed', !was); b.title = label; b.setAttribute('aria-label', label);
  });
  updateSavedCount();
  if (current && keyOf(current.hexes) === k) syncModalSave();
  if (state.page === 'saved') renderSaved();
  if (state.page === 'design') renderDesign();
  toast(was ? 'Removed from saved' : 'Saved', p.hexes[0]);
}
function updateSavedCount() {
  $('savedTab').setAttribute('aria-label', saved.length ? `Saved palettes: ${saved.length}` : 'Saved palettes');
  $('savedCount').textContent = saved.length || '';
  $('savedTab').classList.toggle('has', saved.length > 0);
}
function renderSaved() {
  $('savedEmpty').hidden = saved.length > 0;
  setList($('savedGrid'), ['saved', saved.length, state.art, state.ratio].join('|'), saved.map((p, k) => card({ ...p, k, mine: -1 })).join(''));
}

// A link that opens one palette. Book palettes use their number; others list their colors.
function paletteCode(p) {
  const book = p.num && COMBOS[p.num] && keyOf(COMBOS[p.num].map(c => c.hex)) === keyOf(p.hexes);
  return book ? `w${p.num}` : p.hexes.map(h => h.slice(1)).join('-') + `&t=${encodeURIComponent(p.title)}`;
}
const paletteUrl = p => `${location.origin}${location.pathname}?c=${state.hex.slice(1)}&p=${paletteCode(p)}${location.hash}`;
function paletteFromUrl() {
  const params = new URLSearchParams(location.search), v = (params.get('p') || '').toLowerCase();
  const m = v.match(/^w(\d+)$/);
  if (m && COMBOS[m[1]]) {
    const n = Number(m[1]), cs = COMBOS[n], info = INFO[n];
    return { hexes: cs.map(c => c.hex), names: cs.map(c => c.name), title: info.pattern, why: `Wada No. ${n} · ${info.why}`, num: n };
  }
  if (/^[0-9a-f]{6}(-[0-9a-f]{6}){1,3}$/.test(v)) {
    const hexes = v.split('-').map(h => '#' + h);
    return { hexes, names: hexes.map(h => COLORS.find(c => c.hex === h)?.name || h), title: (params.get('t') || 'Shared palette').slice(0, 60), why: '', num: 0 };
  }
  return null;
}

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
    if (!px.length) return toast('This image has no visible colors');
    const colors = dominantColors(px, 6);
    $('imageColors').hidden = false;
    $('imageColors').innerHTML = `<img src="${cv.toDataURL()}" alt="Your image"><div>${colors.map(c =>
      `<button data-pick="${c.hex}" title="${c.hex} · ${Math.round(c.share * 100)}% of the image" style="background:${c.hex}"></button>`).join('')}</div><small>Click a color to use it</small>`;
    setColor(colors[0].hex);
  };
  img.onerror = () => { URL.revokeObjectURL(img.src); toast('Could not read this image'); };
  img.src = URL.createObjectURL(file);
}
$('imageFile').onchange = e => { readImage(e.target.files[0]); e.target.value = ''; };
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
function copy(text, hex, message) { navigator.clipboard.writeText(text).then(() => toast(message || `Copied ${text}`, hex), () => toast('Copy failed. Your browser blocked the clipboard.')); }

document.addEventListener('click', e => {
  const t = e.target;
  const goto = t.closest('[data-goto]');
  if (goto) {
    e.preventDefault();
    const page = $(goto.dataset.goto).closest('[data-page]').dataset.page;
    if (state.page !== page) location.hash = page;
    setTimeout(() => { const el = $(goto.dataset.goto); if (el.tagName === 'DETAILS') el.open = true; el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, 50);
    return;
  }
  const pick = t.closest('[data-pick]');
  if (pick) return setColor(pick.dataset.pick);
  const sw = t.closest('[data-hex]');
  if (sw) return copy(sw.dataset.hex, sw.dataset.hex);
  const act = t.closest('[data-act]');
  if (act) {
    const c = act.closest('.combo');
    const p = { hexes: c.dataset.hexes.split(','), names: JSON.parse(c.dataset.names), title: c.dataset.title, why: c.dataset.why, num: Number(c.dataset.num) || 0 };
    if (act.dataset.act === 'save') return toggleSave(p);
    if (act.dataset.act === 'design') return pickPalette(p);
    return act.dataset.act === 'copy' ? copy(p.hexes.join(', '), p.hexes[0]) : openModal(p, act.dataset.act);
  }
  const art = t.closest('[data-art]');
  if (art) {
    state.art = art.dataset.art;
    $$('[data-art]').forEach(b => { b.classList.toggle('on', b.dataset.art === state.art); b.setAttribute('aria-pressed', b.dataset.art === state.art); });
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
// R picks a random Wada color, unless the user is typing
document.addEventListener('keydown', e => { if (e.key?.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.closest('input, textarea, select, [contenteditable]') && !modal.open) $('random').click(); });
$('share').onclick = () => copy(location.origin + shareUrl(), state.hex, 'Link copied');

// ---------- First visit ----------
// The steps and the big hero show until the visitor closes the steps or opens another view
function markIntroSeen() {
  if (introSeen) return;
  introSeen = true; $('intro').hidden = true;
  try { localStorage.setItem('intro-seen', '1'); } catch {}
}
$('intro').hidden = introSeen;
$('introClose').onclick = () => { markIntroSeen(); showPage(); };
// The skip link moves focus only; it does not change the view
document.querySelector('.skip').onclick = e => { e.preventDefault(); $('main').focus(); };

// ---------- Start ----------
// Color from ?c=, or from an old link like #c0504d
const param = new URLSearchParams(location.search).get('c');
const legacy = /^#[0-9a-f]{6}$/i.test(location.hash) ? location.hash.toLowerCase() : null;
if (legacy) history.replaceState(history.state, '', location.pathname + '#find');
else if (!PAGES.includes(location.hash.slice(1))) history.replaceState(history.state, '', location.pathname + location.search + '#find');
const startHex = param && /^[0-9a-f]{6}$/i.test(param) ? '#' + param.toLowerCase() : legacy || state.hex;
setColor(startHex);
const shared = paletteFromUrl();
readDesignParam();
if (shared) {
  pickPalette(shared, false);
  history.replaceState(history.state, '', location.pathname + location.search + '#design');
}
showPage();
updateWorkDots();
updateSavedCount();
