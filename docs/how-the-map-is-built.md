# How the map is built

The live site is a static page. The patterns, threads, eras, edges, and confidence labels are stored in [`data/map.json`](../data/map.json). The About text is stored in [`about.md`](../about.md) and is included in the built page.

`./build.sh` (which runs `build.py`) rebuilds `index.html` and related site files from those sources. It does not invent new findings, and it does not overwrite `about.md`.

`./deploy.sh` rebuilds the site, and if anything changed it commits and pushes to `main`. GitHub Pages serves the site from the `main` branch at the repository root. Adding this `docs/` folder does not change that flow.

The map grows one day at a time as Scripture is read. Each day's study can add connections. When the map is updated, the coverage sentence in the About text is kept in step with the latest research (for example, which chapters are now included). The rest of the approved About wording stays as written. Every connection is reviewed before it is added.

AI tools help organize notes and keep the map current. Scripture is the final authority, so readers should check everything against the Word (Acts 17:11).

## "How it leads to Christ"

Not every connection is a type. Some link passages by a New Testament quotation or allusion, some are faith or warning examples, and some are genealogy or line links. These carry an optional field, `leadsToChrist` (one or two sentences), shown on the entry as **How it leads to Christ** below the summary. It states honestly that the entry is not a picture of Christ and names a real verse that carries the line from the entry to him. The confidence label is never changed by it.

- True types, and entries where Christ himself (or a promise of him) is the subject, do not have the field.
- The field is optional in `data/map.json`. Spanish and Danish text lives in `i18n/es.json` and `i18n/da.json` like the other pattern text, and `python3 i18n.py --check` reports it as missing or stale only when the English entry has it.
- Entries from Exodus onward include it for every non-type entry as they are added. The Genesis entries were reviewed in December 2026.

## Pattern pages

`patternpages.py` writes one static page per pattern and language (`/pattern/<id>/`, `/es/pattern/<id>/`, `/da/pattern/<id>/`), generated from the same data as the map, so they are never edited by hand. The id in `data/map.json` is the permanent address, so an id should not be renamed once published. Each page links to its connected patterns and has an "Open in the map" link (`?pattern=<id>`). All of them are listed in `sitemap.xml`.

## The Book ring

The Book ring is a second view of the same data. At build time, `radial.py` reads the Old and New Testament references in each pattern in `data/map.json` and turns them into lines between books and chapters; nothing is maintained by hand. The wheel always shows all 66 books in canonical order, with chapter ticks for the selected book only. A book with no lines yet is simply empty. It is drawn in the browser as SVG (`src/radial.js`); there is no server.

Daily posts and updates are on X at [@InterDweller](https://x.com/InterDweller).

## Installable app (PWA)

The site can be installed as an app on phones and computers.

- `manifest.webmanifest` (plus `es/` and `da/` copies) is written by `build.py`. All URLs are relative, so it works under the GitHub Pages subpath. Display is `standalone`, with the site's dark theme color.
- `sw.js` is written by `build.py` on every build. Its cache name (`typewheel-<hash>`) is a hash of everything shipped, so each publish creates a new cache and the old one is deleted. Pages, data and assets are fetched network-first, so installed copies pick up new publishes as soon as they are online; the cache is only the offline fallback.
- `icons/` holds the 192, 512, maskable and Apple touch icons, made from the Typewheel emblem (`favicon.svg`). They are static; they only change if the emblem changes.
- The "Get the app" button (in `src/app.js`, translated through `i18n/*.json` keys starting `install_`) uses the browser's install prompt on Android and Chrome and shows Add to Home Screen steps on iPhone Safari.
