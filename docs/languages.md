# Languages

The map is published in three languages. Each has its own page, built from the same data:

| Language | Address |
| --- | --- |
| English | `/` |
| Español | `/es/` (or `/?lang=es`) |
| Dansk | `/da/` (or `/?lang=da`) |

A language switch at the top of every page changes language and remembers the choice in the browser. The `?ring=` link for the Book ring is the same in every language (`?ring=Heb` is Hebrews, Hebreos, and Hebræerbrevet). It also accepts the English book name or a clear start of it (for example `?ring=Exodus` or `?ring=Exod`), and each language's own name.

## What is translated

Everything a reader sees: the page text, the About section, the map and its labels, the Book ring (book names and abbreviations), every pattern (title, summary, notes, confidence explanations), and the Scripture quotations.

## Scripture wording

- **English:** English Standard Version (ESV).
- **Español:** Reina-Valera 1909, quoted word for word. It is the older text, so some spellings (for example *á* for *a*) are old-fashioned.
- **Dansk:** the Danish Bible, Old Testament 1871 and New Testament 1907, quoted word for word, in its original spelling (for example *Aand*, *Haand*). One exception to keep in mind: Danish Bibles number Psalm 76 one verse later than English ones, so the quotation is cited as Salme 76:3.

Everything that is not a quotation is a plain translation of the English study notes. Nothing is marked as a quotation unless it is one.

Where the English quotes a verse in the ESV, the Spanish and Danish pages quote the same verse in their own Bible, so the wording can differ slightly from the English (for example, Genesis 49:10 reads "until Shiloh comes" in older versions and "until tribute comes to him" in the ESV).

## How it works

The site is static. `python3 build.py` writes `index.html`, `es/index.html`, and `da/index.html`. The translations are plain data files in `i18n/` (`es.json`, `da.json`, and `about.es.md` / `about.da.md`), so a new day of study can be translated by adding entries to those files. `python3 i18n.py --check` lists anything that is missing or whose English changed after it was translated; until it is translated, a page shows the English text for that item.
