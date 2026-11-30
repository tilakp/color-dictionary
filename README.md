# Wada · Color combinations from 1933

**Live site: https://tilakp.github.io/color-dictionary/**

Pick one color. Get palettes from Sanzo Wada's *A Dictionary of Color Combinations* (配色総鑑, 1933–34): 159 colors and 348 combinations.

![Screenshot of the site](docs/screenshot.png)

## What it does

- Finds the 5 dictionary colors nearest to your color (CIE Lab distance) and shows every palette that uses them.
- Puts your exact color into the palettes, or shows the original book colors.
- Labels each palette with one of Wada's 10 patterns: **Similar** (同色調) or **Contrasting** (異色調), each in a Light, Dark, Pale, Rich/Deep or Pan tone. Wada did not label the palettes himself, so the site estimates the pattern from hue, chroma and lightness.
- **Wada proportions:** shows palettes with unequal areas (main color, second color, accent), as Wada recommends.
- **Posters:** shows each palette as a small poster.
- Click a swatch to copy its hex code. The color is kept in the URL, so you can share a link to it.

## Run it

It is a static site with no build step. Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server
```

## Files

| File | Contents |
|---|---|
| `index.html` | Page structure |
| `style.css` | Styles |
| `app.js` | Color matching, pattern labels, rendering |
| `colors.js` | The 159 colors with names, hex, CMYK and palette numbers |

## Credits

- Colors and combinations: Sanzo Wada, *配色総鑑* (1933–34), reprinted by Seigensha as *A Dictionary of Color Combinations*.
- Color data: [mattdesl/dictionary-of-colour-combinations](https://github.com/mattdesl/dictionary-of-colour-combinations), MIT License. See [LICENSE-data.md](LICENSE-data.md).
- Wada's rules are summarized from his commentary "概説と其活用" (Overview and How to Use It).

Screen colors are approximations of the printed book.

## License

The site code is under the [MIT License](LICENSE). The color data in `colors.js` is under its own MIT License, see [LICENSE-data.md](LICENSE-data.md).
