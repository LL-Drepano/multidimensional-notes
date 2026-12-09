# MDN – MultiDimensional Notes · Brand kit

Concept "Il Prisma": three outlined pages, stacked in depth, crossed by one solid
vermilion block. It is the same note block living in many pages at once.

## Files

| Path | Use |
|---|---|
| `logo/mdn-symbol.svg` / `-white.svg` | Symbol only, for light / dark backgrounds (transparent) |
| `logo/mdn-logo-horizontal.svg` / `-white.svg` | Symbol + "mdn" wordmark (text outlined, no font needed) |
| `logo/png/` | PNG exports of the above |
| `app-icon/app-icon.svg` + `png/app-icon-1024.png`, `-512.png`, `icon-192.png` | Rounded app icon (web, desktop, generic) |
| `app-icon/app-icon-square.svg` + `png/ios-app-store-1024.png` | Full-bleed square, no alpha: iOS / App Store (the OS rounds it) |
| `png/apple-touch-icon-180.png` | `<link rel="apple-touch-icon">` |
| `app-icon/app-icon-maskable.svg` + `png/android-maskable-192/512.png` | Android adaptive / PWA `"purpose": "maskable"` (symbol in the safe zone) |
| `app-icon/favicon.svg`, `favicon.ico`, `png/favicon-16/32/48.png` | Favicons: simplified symbol (2 pages, thicker strokes) for small sizes |
| `github/social-preview.png` (1280×640) | GitHub › Settings › General › Social preview |
| `github/readme-banner-light.png` / `-dark.png` (+ SVG) | Header for README.md |

All SVGs are self-contained: text is converted to paths, so no font is required.

## Colours

| Name | Hex | Role |
|---|---|---|
| Ink navy | `#1B1F3B` | Lines, text, icon background |
| Paper | `#F4EFE6` | Light background; lines on dark |
| Vermilion | `#E4572E` | The block (front face) – the only accent |
| Vermilion light | `#F28C62` | Block top face |
| Vermilion dark | `#B23A1C` | Block side face |
| Grey text | `#565A6E` | Secondary text on Paper |

## Type

- Wordmark and headings: **Space Grotesk** 700 / 500 (Google Fonts, OFL)
- Body: **IBM Plex Sans** 400 (Google Fonts, OFL)

## Snippets

README header (light/dark aware):

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/github/readme-banner-dark.png">
  <img alt="MDN – MultiDimensional Notes" src="assets/brand/github/readme-banner-light.png">
</picture>
```

HTML head:

```html
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon-180.png">
<meta name="theme-color" content="#1B1F3B">
```

Web manifest icons:

```json
"icons": [
  { "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" },
  { "src": "/app-icon-512.png", "sizes": "512x512", "type": "image/png" },
  { "src": "/android-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
],
"theme_color": "#1B1F3B",
"background_color": "#F4EFE6"
```

## Rules

- Keep the block the only vermilion element; never recolour the pages.
- Minimum clear space around the logo: the height of the block's front face.
- Below 48 px use `favicon.svg` (simplified), not the full symbol.
