# Christ in All the Scriptures

A living typography map tracing how the whole Bible points to Jesus Christ, from the promise in Genesis 3:15 to the Lamb in Revelation.

**Live site:** https://psi-fi-designs.github.io/christ-in-all-the-scriptures/

Daily study by [@InterDweller](https://x.com/InterDweller). This repository is only the public, read-only map. Repo documentation (how the map is built, confidence labels, changelog) is in [`docs/`](docs/README.md). It is not part of the interactive Pages site.

## Rebuild and deploy

```bash
./build.sh          # rebuild the static site from data/map.json and about.md
./deploy.sh         # rebuild, commit if anything changed, and push to GitHub Pages
```

- `data/map.json` holds the patterns, threads, eras, edges, and confidence labels.
- `about.md` is the approved About text. Keep the wording as written; the build script does not overwrite it.
- `canonicalUrl` in `data/map.json` must stay set to the live site URL so Open Graph / X card tags use an absolute `og:image`.

Hosted on GitHub Pages from the `main` branch, site root.
