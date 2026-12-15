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

## Licence

The map's data and notes are CC BY 4.0 (credit PSI-FI Designs); see [LICENSE-DATA.md](LICENSE-DATA.md). Scripture quotations remain under their own copyright.

## Search files

`build.py` also writes `sitemap.xml`, `robots.txt` and `llms.txt`, plus the title, description, Open Graph and JSON-LD tags on each page (`seo.py`). To verify the site with Google or Bing, add `"searchVerification": {"google": "<token>", "bing": "<token>"}` to `data/map.json`; the tags are emitted only when set.

Hosted on GitHub Pages from the `main` branch, site root.
