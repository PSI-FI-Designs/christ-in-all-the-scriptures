# How the map is built

The live site is a static page. The patterns, threads, eras, edges, and confidence labels are stored in [`data/map.json`](../data/map.json). The About text is stored in [`about.md`](../about.md) and is included in the built page.

`./build.sh` (which runs `build.py`) rebuilds `index.html` and related site files from those sources. It does not invent new findings, and it does not overwrite `about.md`.

`./deploy.sh` rebuilds the site, and if anything changed it commits and pushes to `main`. GitHub Pages serves the site from the `main` branch at the repository root. Adding this `docs/` folder does not change that flow.

The map grows one day at a time as Scripture is read. Each day's study can add connections. When the map is updated, the coverage sentence in the About text is kept in step with the latest research (for example, which chapters are now included). The rest of the approved About wording stays as written. Every connection is reviewed before it is added.

AI tools help organize notes and keep the map current. Scripture is the final authority, so readers should check everything against the Word (Acts 17:11).

## The Book ring

The Book ring is a second view of the same data. At build time, `radial.py` reads the Old and New Testament references in each pattern in `data/map.json` and turns them into lines between books and chapters; nothing is maintained by hand. The wheel always shows all 66 books in canonical order, with chapter ticks for the selected book only. A book with no lines yet is simply empty. It is drawn in the browser as SVG (`src/radial.js`); there is no server.

Daily posts and updates are on X at [@InterDweller](https://x.com/InterDweller).
