# Color & Type

**Live site: https://tilakp.github.io/color-dictionary/**

A free color and type tool for designers. Pick one color, choose a palette from Sanzo Wada's *A Dictionary of Color Combinations* (配色総鑑, 1933–34) or a color-wheel harmony, and see it as slides, posters or a website with free fonts, contrast checks and color-blindness simulation. Two visual guides explain the rules of color and type, and credit each source.

![Screenshot of the site](docs/screenshot.png)

## What it does

The site follows the steps of the work: pick a color, choose a palette, then design with it. The top tabs are **Palettes**, **Design**, **Guide** and **♥ Saved**. Palettes and Guide each have a switch for their views. First-time visitors see a big hero and 3 steps; after that, every view starts with the compact hero, so palettes show at once. Back and Forward return to where you were on each view.

**Palettes** has three views:
- **For your color:** finds the 5 dictionary colors nearest to your color (CIELAB distance) and shows every palette from the book that uses them. Your exact color can replace the book color. When a color has fewer than 6 palettes, the view adds palettes of the next nearest colors and 3 new harmonies. The pattern menu lists only the patterns of the selected color, with their counts.
- **Whole book:** all 348 palettes: every palette in the book, sorted by how close it is to your color (or in book order, by contrast or by lightness). A dot marks the band nearest to your color. Filters for size, Wada pattern, tone, warm or cool, and readable text, plus search by color name.
- **New harmonies:** complementary, analogous, split complementary, triadic, square and monochromatic palettes, calculated in OKLCH. The other colors also change in lightness, so most palettes have a readable text pair and the hues stay visible. "Snap to Wada's colors" uses only colors from the book. "Your color, light to dark" is a 10-step scale (50 to 900) that can be copied as CSS variables.

**Design:** the palette you work with is always shown as dots on the Design tab. It follows your color (a suggested Wada palette with your color in it) until you pick one: use the Design button on any palette card, or the "Try another palette" chips. A new color goes back to the suggestion. Four large buttons ("See it as") show the palette as a 4-slide deck, 3 posters, a website or clothes (5 looks: everyday, suit, jacket and dress, sportswear and kimono, drawn as ink doodles, with a 60 · 30 · 10 proportion bar), each in 3 options (Light, Dark, Color) with a badge that says whether the text is readable. Change the fonts, simulate color vision deficiency, read the WCAG checks, copy the theme as CSS (colors by role plus fonts), export the palette, save it, or copy a link that opens the same design.

**Guide** has two parts:
- **Color:** a timeline and 11 short chapters with live demos that use your color: Munsell and Ostwald, Wada's ten patterns, Chevreul and Albers, Itten's seven contrasts, Moon & Spencer and Ou & Luo, color-wheel harmonies, PCCS and Kobayashi, the 60-30-10 rule, CIELAB and OKLCH, WCAG 2.2 contrast, and color vision deficiency.
- **Type:** choose what you are making (long reading, apps and UI, slides and talks, headlines, brand and marketing, easy to read, code and data, Japanese and more). Each choice shows 3 pairings of free Google Fonts as live samples in your palette, with a link to each font and a "Copy CSS" button (`@import` plus `font-family` rules). You can type your own headline. "Use in Design" opens the pairing in Design. Below it, a type guide with live demos: serif or sans, free alternatives to Helvetica, a modular scale (copy as CSS), line length, line height (WCAG text spacing), pairing fonts, type on color, type for slides and loading fonts (with the GDPR note on Google Fonts).

**On every palette:**
- Wada pattern label in plain words (Similar or Contrasting, with a Light, Dark, Pale, Deep or Mixed tone; Wada calls Mixed "Pan"). Wada did not label his palettes, so the site estimates it. The tooltip explains the label.
- Readability of the best text pair (Readable, Large text or Low contrast), with the WCAG 2.2 level in the tooltip, and Wada's palette number (No. 160)
- **Design:** opens the palette in Design (slides, posters, website)
- **Export:** CSS variables, Tailwind v4 `@theme`, W3C design tokens (JSON) or SVG, to copy or download
- "Wada proportions" (unequal areas) and a poster view

**Save and share:**
- Tap the heart on any palette to save it. Saved palettes are in the ♥ tab and are kept in your browser (localStorage). No account.
- The link icon in Design or Export copies a link to one palette: `?p=w284` for a book palette, or `?p=c0504d-31625e-7390ac` for any other. The link opens that palette in Design. From Design, the link also keeps the format, option and fonts (`&d=poster.dark.edit-1`).
- **SVG for Figma:** Export has an SVG format and a Download button. Paste the SVG into Figma: each color becomes a named group with a swatch, its name and its hex code.

**Colors from an image:** finds the main colors of an image. The image stays in your browser.

The color is kept in the URL (`?c=4f7d8a`), so you can share a link to it.

## Run it

It is a static site with no build step. Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server
```

Before each commit, run `python3 tools/stamp.py`. It adds a content hash to the script and stylesheet links in `index.html` (`app.js?v=1a2b3c4d`), so browsers never mix a new page with cached old files.

## Files

| File | Contents |
|---|---|
| `index.html` | Page structure |
| `style.css` | Styles |
| `app.js` | Pages, pattern labels, preview, export, image colors |
| `color.js` | Color math: CIELAB, OKLCH, WCAG contrast, color-blindness simulation, k-means |
| `colors.js` | The 159 colors with names, hex, CMYK and palette numbers |

## Credits

- Colors and combinations: Sanzo Wada, *配色総鑑* (1933–34), reprinted by Seigensha as *A Dictionary of Color Combinations*.
- Color data: [mattdesl/dictionary-of-colour-combinations](https://github.com/mattdesl/dictionary-of-colour-combinations), MIT License. See [LICENSE-data.md](LICENSE-data.md).
- Wada's rules are summarized from his commentary "概説と其活用" (Overview and How to Use It).
- The guide summarizes Goethe, Chevreul, Munsell, Ostwald, the CIE, Moon & Spencer, Itten, Albers, the Japan Color Research Institute (PCCS), Kobayashi, Ou & Luo, Machado, Oliveira & Fernandes (color-blindness model), Björn Ottosson (Oklab) and the W3C (WCAG 2.2). The full list with links is in the "Sources and credits" section of the Guide.
- The type guide summarizes Robert Bringhurst, Matthew Butterick, Tim Brown, Arditi & Cho, the W3C (WCAG 2.2, CSS Fonts 4) and others. The full list is in "Sources and credits" on the Type page.
- Clothes illustrations: drawn for this site. The style is inspired by [Open Doodles](https://www.opendoodles.com/) by Pablo Stanley (CC0).
- Fonts: from [Google Fonts](https://fonts.google.com), under the SIL Open Font License. The site hosts its own copies in [fonts/](fonts/README.md), so it makes no requests to Google.

Screen colors are approximations of the printed book.

## License

The site code is under the [MIT License](LICENSE). The color data in `colors.js` is under its own MIT License, see [LICENSE-data.md](LICENSE-data.md).
