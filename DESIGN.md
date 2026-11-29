# Design

## Direction

An Apple-like aesthetic, not a copy of any Apple app. The owner rejected an App Store / System Settings lookalike (2026-11-30). Airy true-black canvas, soft borderless surfaces, large quiet two-tone headlines, generous space, one blue.

## Color

Tokens live in `client/src/styles.css` (`@theme`): canvas `#000`, surface `#161617`, hover `#1d1d1f`, raised `#2c2c2e`; label `#f5f5f7`, body `#d2d2d7`, secondary `#a1a1a6`, tertiary `#86868b`; accent `#2997ff`, filled buttons `#0071e3`. Update is the inverted (light) button. Category is a small coloured dot. The one large colour field is the featured brand block (deep violet gradient).

## Type

System stack, no web fonts. Headline 34px semibold, second half in tertiary. Card title 20px, detail title 36px, body 13-15px. No all-caps labels.

## Layout

- Sticky frosted top bar: wordmark, centred tabs (Discover, Library, Brands, Settings), search. Centred column, max 1152px.
- Discover: category chips and quiet selects over an auto-fill card grid (min 290px, 22px radius, no borders, no artwork placeholders).
- Details: a large centred sheet that rises from the bottom.
- Library and Settings: borderless grouped surfaces. Brands: centred hero, then tiles.

## Motion

Sheet rises (360ms ease-out); cards lift 2px on hover. Reduced motion removes both.

## Brands

Featured brands are listed in `client/src/brands.ts`. Pralaya has a name only; add a logo, description or links only when the owner supplies them.
