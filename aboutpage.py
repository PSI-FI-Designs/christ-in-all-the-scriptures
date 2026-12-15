"""About, method and credits page (/about/, /es/about/, /da/about/).

The wording lives in CONTENT below, one entry per language. Numbers (patterns, connections,
labels, coverage and the next book) are filled in at build time from data/map.json, so the page
stays true as the study moves on. Nothing here publishes or deploys.
"""

from __future__ import annotations

import json
import re
from html import escape as _esc
from pathlib import Path

import i18n
import og_card
import seo

ROOT = Path(__file__).resolve().parent
HARRISON_URL = "https://www.chrisharrison.net/index.php/Visualizations/BibleViz"
EXAMPLE_ID = "christ-our-passover-lamb"

TITLES = {
    "en": "About this map: method, sources and credits",
    "es": "Acerca de este mapa: método, fuentes y créditos",
    "da": "Om dette kort: metode, kilder og kreditering",
}
FOOTER_LINK = {"en": "About, method and credits", "es": "Acerca de, método y créditos", "da": "Om kortet, metode og kreditering"}
BACK = {"en": "Back to the map", "es": "Volver al mapa", "da": "Tilbage til kortet"}
ALL_OF = {"en": "all of {b}", "es": "todo {b}", "da": "hele {b}"}
NEXT_DONE = {
    "en": "{b} is next.",
    "es": "{b} es el siguiente.",
    "da": "Næste bog er {b}.",
}
NEXT_PART = {
    "en": "The study is now in {b}.",
    "es": "El estudio está ahora en {b}.",
    "da": "Studiet er nu i {b}.",
}
LICENSE_NAME = {
    "en": "Creative Commons Attribution 4.0 International (CC BY 4.0)",
    "es": "Creative Commons Atribución 4.0 Internacional (CC BY 4.0)",
    "da": "Creative Commons Kreditering 4.0 International (CC BY 4.0)",
}
NUM = {"en": "63,779", "es": "63 779", "da": "63.779"}

CONTENT = {
"en": {
 "lead": "Christ in All the Scriptures is a map of how the Bible points to Jesus Christ. It follows the Old Testament people, events, institutions and patterns that foreshadow him and are fulfilled in him, and shows each one with its Scripture references and an honest label for how firm the connection is. The interactive wheel that joins the books of the Bible is called the Typewheel.",
 "sections": [
  ("What the map is", [
   "This is a study in Christ-centered typology. A type is a person, event, institution or pattern in the Old Testament that foreshadows Christ and finds its fulfillment in him (Luke 24:27; Hebrews 10:1). Each entry on the map is one such pattern: a short summary, the Old Testament passage, the New Testament passage that fulfills or reads it, and the notes behind the connection.",
   "It is read through the lens of covenant theology: the covenants of Scripture unfold from the promise in Genesis 3:15 to the new covenant in Christ. The study is done in the Reformed Baptist tradition, and the Second London Baptist Confession of 1689 is cited where it speaks to a connection. You do not need to share that tradition to use the map; every connection can be checked against the text.",
  ]),
  ("How patterns are chosen and sourced", [
   "The study moves through Scripture one book at a time, in order. A pattern is added where a New Testament author draws the connection, where the ESV cross-references join the two passages, or where the historic Reformed reading sees the pattern clearly. Nothing is placed on the map without a source that the study has already covered.",
   "Every connection carries one of three labels, so that you can tell what Scripture says itself from what is interpretation:",
   ("ul", [
    "Explicit in the New Testament: a New Testament author makes the link.",
    "Strong Reformed reading: a well-established reading, including where the 1689 Confession speaks, even when the New Testament does not cite the verse.",
    "Suggestive or speculative: a fitting or traditional reading, offered cautiously and not to be treated as settled doctrine.",
   ]),
   "Some entries are not true types of Christ: faith and warning examples, genealogies, or passages joined by a New Testament quotation. These carry a section called “How it leads to Christ” that says so plainly and names a verse that carries the line to him.",
   "Scripture on these pages is quoted from the English Standard Version (ESV). The Spanish pages quote the Reina-Valera 1909, and the Danish pages the Danish Bible (Old Testament 1871, New Testament 1907). The study notes are written in English and translated into Spanish and Danish. AI tools help organize the notes and keep the map current, and the author reviews every connection before it is added. Scripture is the final authority, so check everything against the Word (Acts 17:11).",
  ]),
  ("What is covered, and what comes next", [
   "The map now covers {coverage}: {full}. It holds {n} patterns, joined by {e} story connections. By label, {a} are explicit in the New Testament, {s} are strong Reformed readings and {g} are suggestive or speculative.",
   "The study continues one book at a time, from Genesis toward Revelation. {next} Books not yet studied show no lines on the Typewheel.",
  ]),
  ("How to cite and reuse", [
   "The map’s data and notes are licensed under {license}. You may copy, share and adapt them, including in teaching and in your own tools, as long as you give credit and note any changes.",
   "Suggested credit: {credit}",
   "The complete data is a single file, [data/map.json|{data_url}] (in English). Each pattern also has its own page, such as [{example}|{example_url}], which can be cited by its address. Scripture quotations are not covered by this licence and stay under the copyright of their publishers; the ESV is © Crossway.",
  ]),
  ("An inspiration: the Bible cross-reference chart", [
   "This map was inspired by a well-known picture of the Bible. In 2007 the designer Chris Harrison and Pastor Christoph Römhild made a visualization of the {num} cross-references found in the King James Bible. Römhild had assembled the data, and Harrison drew each cross-reference as a single colored arc between the chapters it joins, from Genesis to Revelation, with no text on the graphic. The result shows at a glance how thoroughly the Scriptures refer to one another. The chart and its story are on [Chris Harrison’s page|{harrison}] (in English).",
   "The two works do different things. Their chart is about breadth: every cross-reference, tens of thousands of them, drawn together so that the whole Bible can be seen at once. This map is about one line of connection: a curated set of typological patterns that point to Christ, each with an explanation, Scripture references and story connections, read book by book. Their chart shows how much the Bible is connected; this map follows the thread that runs through it to Christ. With thanks to both of them for the idea of seeing the whole Bible in one picture. This map is independent of their work and is not affiliated with it.",
  ]),
  ("Credit", [
   "Map by PSI-FI Designs. Daily posts and updates are on X at [@InterDweller|https://x.com/InterDweller].",
  ]),
 ],
},
"es": {
 "lead": "Cristo en todas las Escrituras es un mapa de cómo la Biblia señala a Jesucristo. Sigue a las personas, los acontecimientos, las instituciones y los patrones del Antiguo Testamento que lo prefiguran y se cumplen en él, y muestra cada uno con sus referencias bíblicas y una etiqueta honesta sobre la firmeza del vínculo. La rueda interactiva que une los libros de la Biblia se llama Typewheel.",
 "sections": [
  ("Qué es el mapa", [
   "Es un estudio de tipología centrada en Cristo. Un tipo es una persona, un acontecimiento, una institución o un patrón del Antiguo Testamento que prefigura a Cristo y halla su cumplimiento en él (Lucas 24:27; Hebreos 10:1). Cada entrada del mapa es uno de estos patrones: un breve resumen, el pasaje del Antiguo Testamento, el pasaje del Nuevo Testamento que lo cumple o lo lee, y las notas que respaldan el vínculo.",
   "Se lee desde la teología del pacto: los pactos de la Escritura se despliegan desde la promesa de Génesis 3:15 hasta el nuevo pacto en Cristo. El estudio se hace en la tradición bautista reformada, y la Segunda Confesión Bautista de Londres de 1689 se cita donde habla de un vínculo. No hace falta compartir esa tradición para usar el mapa; cada vínculo se puede comprobar con el texto.",
  ]),
  ("Cómo se eligen los patrones y de dónde vienen", [
   "El estudio avanza por la Escritura libro a libro, en orden. Se añade un patrón cuando un autor del Nuevo Testamento establece el vínculo, cuando las referencias cruzadas de la ESV unen los dos pasajes, o cuando la lectura reformada histórica ve el patrón con claridad. Nada se coloca en el mapa sin una fuente que el estudio ya haya tratado.",
   "Cada vínculo lleva una de tres etiquetas, para distinguir lo que dice la Escritura misma de lo que es interpretación:",
   ("ul", [
    "Explícito en el NT: un autor del Nuevo Testamento establece el vínculo.",
    "Lectura reformada sólida: una lectura bien establecida, incluso donde habla la Confesión de 1689, aunque el Nuevo Testamento no cite el versículo.",
    "Sugerente o especulativo: una lectura armoniosa o tradicional, ofrecida con cautela y que no debe tomarse como doctrina establecida.",
   ]),
   "Algunas entradas no son tipos verdaderos de Cristo: ejemplos de fe y de advertencia, genealogías, o pasajes unidos por una cita del Nuevo Testamento. Llevan una sección titulada «Cómo lleva a Cristo» que lo dice con claridad y nombra un versículo que lleva la línea hasta él.",
   "Las citas bíblicas de estas páginas son de la Reina-Valera 1909; las páginas en inglés citan la English Standard Version (ESV) y las páginas en danés, la Biblia danesa (Antiguo Testamento 1871, Nuevo Testamento 1907). Las notas de estudio se escriben en inglés y se traducen al español y al danés. Las herramientas de IA ayudan a organizar las notas y a mantener el mapa al día, y el autor revisa cada vínculo antes de añadirlo. La Escritura es la autoridad final, así que compruébalo todo con la Palabra (Hechos 17:11).",
  ]),
  ("Qué abarca y qué sigue", [
   "El mapa abarca ahora {coverage}: {full}. Contiene {n} patrones, unidos por {e} conexiones de relato. Por etiqueta, {a} son explícitos en el Nuevo Testamento, {s} son lecturas reformadas sólidas y {g} son sugerentes o especulativos.",
   "El estudio continúa libro a libro, de Génesis hacia Apocalipsis. {next} Los libros que aún no se han estudiado no muestran líneas en la Typewheel.",
  ]),
  ("Cómo citar y reutilizar", [
   "Los datos y las notas del mapa se publican bajo la licencia {license}. Se pueden copiar, compartir y adaptar, también para la enseñanza y en herramientas propias, siempre que se dé crédito y se indiquen los cambios.",
   "Crédito sugerido: {credit}",
   "Todos los datos están en un solo archivo, [data/map.json|{data_url}] (en inglés). Cada patrón tiene además su propia página, como [{example}|{example_url}], que se puede citar por su dirección. Las citas bíblicas no están cubiertas por esta licencia y siguen bajo los derechos de sus editores; la ESV es © Crossway.",
  ]),
  ("Una inspiración: el gráfico de referencias cruzadas de la Biblia", [
   "Este mapa se inspiró en una imagen muy conocida de la Biblia. En 2007, el diseñador Chris Harrison y el pastor Christoph Römhild crearon una visualización de las {num} referencias cruzadas de la Biblia del Rey Jacobo (King James). Römhild había reunido los datos, y Harrison dibujó cada referencia cruzada como un único arco de color entre los capítulos que une, de Génesis a Apocalipsis, sin texto alguno en la imagen. El resultado muestra de un vistazo hasta qué punto las Escrituras se remiten unas a otras. El gráfico y su historia están en la [página de Chris Harrison|{harrison}] (en inglés).",
   "Las dos obras hacen cosas distintas. Su gráfico trata de la amplitud: todas las referencias cruzadas, decenas de miles, dibujadas juntas para ver la Biblia entera de una vez. Este mapa trata de una sola línea de conexión: un conjunto seleccionado de patrones tipológicos que apuntan a Cristo, cada uno con una explicación, referencias bíblicas y conexiones de relato, leídos libro por libro. Su gráfico muestra cuánto se entrelaza la Biblia; este mapa sigue el hilo que la atraviesa hasta Cristo. Gracias a ambos por la idea de ver la Biblia entera en una sola imagen. Este mapa es independiente de su trabajo y no está afiliado a él.",
  ]),
  ("Créditos", [
   "Mapa de PSI-FI Designs. Las publicaciones diarias y las novedades están en X, en [@InterDweller|https://x.com/InterDweller].",
  ]),
 ],
},
"da": {
 "lead": "Kristus i alle Skrifterne er et kort over, hvordan Bibelen peger på Jesus Kristus. Det følger de personer, begivenheder, institutioner og mønstre i Det Gamle Testamente, som varsler ham og opfyldes i ham, og viser hvert enkelt med dets skriftsteder og en ærlig mærkat for, hvor fast forbindelsen er. Det interaktive hjul, der forbinder Bibelens bøger, hedder Typewheel.",
 "sections": [
  ("Hvad kortet er", [
   "Det er et studium i kristuscentreret typologi. Et forbillede er en person, en begivenhed, en institution eller et mønster i Det Gamle Testamente, som varsler Kristus og finder sin opfyldelse i ham (Lukasevangeliet 24:27; Hebræerbrevet 10:1). Hver post på kortet er sådan et mønster: et kort resumé, stedet i Det Gamle Testamente, stedet i Det Nye Testamente, der opfylder eller læser det, og de noter, der ligger bag forbindelsen.",
   "Det læses gennem pagtsteologien: Skriftens pagter folder sig ud fra løftet i 1 Mosebog 3:15 til den nye pagt i Kristus. Studiet foregår i den reformerte baptistiske tradition, og den anden baptistiske London-bekendelse af 1689 nævnes, hvor den har noget at sige om en forbindelse. Man behøver ikke dele den tradition for at bruge kortet; hver forbindelse kan prøves mod teksten.",
  ]),
  ("Hvordan mønstrene udvælges og belægges", [
   "Studiet går gennem Skriften én bog ad gangen, i rækkefølge. Et mønster tilføjes, hvor en forfatter i Det Nye Testamente drager forbindelsen, hvor ESV’s krydshenvisninger forbinder de to steder, eller hvor den historiske reformerte læsning tydeligt ser mønstret. Intet placeres på kortet uden en kilde, som studiet allerede har gennemgået.",
   "Hver forbindelse har en af tre mærkater, så man kan skelne, hvad Skriften selv siger, fra hvad der er fortolkning:",
   ("ul", [
    "Udtrykkeligt i NT: en forfatter i Det Nye Testamente drager selv forbindelsen.",
    "Stærk reformert læsning: en vel etableret læsning, også hvor bekendelsen af 1689 taler, selv når Det Nye Testamente ikke citerer verset.",
    "Antydet eller spekulativt: en passende eller traditionel læsning, fremsat med forsigtighed og ikke at regne for fastslået lære.",
   ]),
   "Nogle poster er ikke egentlige forbilleder på Kristus: eksempler på tro og advarsel, slægtsregistre eller steder, der er knyttet sammen af et citat i Det Nye Testamente. De har et afsnit, der hedder »Hvordan det leder til Kristus«, som siger det ligeud og nævner et vers, der fører linjen frem til ham.",
   "Bibelcitaterne på de danske sider er fra den danske Bibel (Det Gamle Testamente 1871, Det Nye Testamente 1907); de engelske sider citerer English Standard Version (ESV) og de spanske sider Reina-Valera 1909. Studienoterne er skrevet på engelsk og oversat til spansk og dansk. AI-værktøjer hjælper med at ordne noterne og holde kortet ajour, og forfatteren gennemgår hver forbindelse, før den tilføjes. Skriften er den endelige autoritet, så prøv alt med Ordet (Apostlenes Gerninger 17:11).",
  ]),
  ("Hvad der er dækket, og hvad der kommer næste", [
   "Kortet dækker nu {coverage}: {full}. Det rummer {n} mønstre, forbundet af {e} fortællingsforbindelser. Efter mærkat er {a} udtrykkelige i Det Nye Testamente, {s} er stærke reformerte læsninger og {g} er antydede eller spekulative.",
   "Studiet fortsætter én bog ad gangen, fra 1 Mosebog mod Johannes’ Åbenbaring. {next} Bøger, der endnu ikke er studeret, viser ingen linjer på Typewheel.",
  ]),
  ("Sådan citerer og genbruger du", [
   "Kortets data og noter er udgivet under {license}. De må kopieres, deles og tilpasses, også i undervisning og i egne værktøjer, så længe man giver kredit og angiver ændringer.",
   "Foreslået kreditering: {credit}",
   "Alle data ligger i én fil, [data/map.json|{data_url}] (på engelsk). Hvert mønster har desuden sin egen side, for eksempel [{example}|{example_url}], som kan citeres ved sin adresse. Bibelcitater er ikke dækket af denne licens og forbliver under udgivernes ophavsret; ESV er © Crossway.",
  ]),
  ("En inspiration: Bibelens krydshenvisningsdiagram", [
   "Dette kort er inspireret af et kendt billede af Bibelen. I 2007 lavede designeren Chris Harrison og pastor Christoph Römhild en visualisering af de {num} krydshenvisninger i King James-Bibelen. Römhild havde samlet data, og Harrison tegnede hver krydshenvisning som én farvet bue mellem de kapitler, den forbinder, fra 1 Mosebog til Johannes’ Åbenbaring, uden nogen tekst på grafikken. Resultatet viser med ét blik, hvor grundigt Skrifterne henviser til hinanden. Diagrammet og dets historie findes på [Chris Harrisons side|{harrison}] (på engelsk).",
   "De to værker gør forskellige ting. Deres diagram handler om bredde: alle krydshenvisninger, titusinder af dem, tegnet sammen, så hele Bibelen kan ses på én gang. Dette kort handler om én forbindelseslinje: et udvalgt sæt typologiske mønstre, der peger på Kristus, hver med en forklaring, skriftsteder og fortællingsforbindelser, læst bog for bog. Deres diagram viser, hvor meget Bibelen hænger sammen; dette kort følger den tråd, der løber gennem den til Kristus. Tak til dem begge for tanken om at se hele Bibelen i ét billede. Dette kort er uafhængigt af deres arbejde og ikke tilknyttet det.",
  ]),
  ("Kreditering", [
   "Kort af PSI-FI Designs. Daglige opslag og opdateringer findes på X hos [@InterDweller|https://x.com/InterDweller].",
  ]),
 ],
},
}


def esc(s) -> str:
    return _esc(str(s), quote=True)


def inline(text: str) -> str:
    """Escape, then turn [label|url] into links."""
    out = esc(text)
    return re.sub(r"\[([^\]|]+)\|([^\]]+)\]", lambda m: f'<a href="{m.group(2)}">{m.group(1)}</a>', out)


def about_url(data: dict, code: str) -> str:
    return seo.page_url(data, code, "about/")


def about_dir(code: str) -> Path:
    return ROOT / i18n.LANG_META[code]["path"] / "about"


def parse_coverage(data: dict, pages: dict, code: str) -> dict:
    """Coverage text, 'all of X' phrase and next book, from data["coverage"] and the ring's book list."""
    en_books = pages["en"]["radial"]["books"]
    loc_books = pages[code]["radial"]["books"]
    parts = [x.strip() for x in str(data["coverage"]).split(";") if x.strip()]
    loc_parts, full, last_idx, last_complete = [], [], None, False
    for part in parts:
        m = re.match(r"^(.*?)\s+(\d+)\s*[–-]\s*(\d+)$", part)
        idx = next((i for i, b in enumerate(en_books) if m and b["name"] == m.group(1)), None)
        if not m or idx is None:
            loc_parts.append(part)
            continue
        lo, hi = int(m.group(2)), int(m.group(3))
        name = loc_books[idx]["name"]
        loc_parts.append(f"{name} {lo}–{hi}")
        last_idx = idx
        last_complete = lo == 1 and hi == en_books[idx]["ch"]
        if last_complete:
            full.append(ALL_OF[code].format(b=name))
    conj = seo.AND[code]
    coverage = loc_parts[0] if len(loc_parts) < 2 else ", ".join(loc_parts[:-1]) + f" {conj} " + loc_parts[-1]
    full_txt = full[0] if len(full) < 2 else ", ".join(full[:-1]) + f" {conj} " + full[-1]
    if len(full) != len(loc_parts):
        full_txt = ""  # some listed range is partial: skip the "all of ..." clause
    nxt = ""
    if last_idx is not None:
        if last_complete and last_idx + 1 < len(loc_books):
            nxt = NEXT_DONE[code].format(b=loc_books[last_idx + 1]["name"])
        elif not last_complete:
            nxt = NEXT_PART[code].format(b=loc_books[last_idx]["name"])
    return {"coverage": coverage, "full": full_txt, "next": nxt}


def render_page(data: dict, pages: dict, code: str, badge_unused, emblem, gc_code: str) -> str:
    meta = i18n.LANG_META[code]
    pg = pages[code]
    ldata = pg["data"]
    ui = pg["ui"]["html"]
    u = {k: esc(v) for k, v in ui.items()}
    up = "../" if code == "en" else "../../"
    maproot = "../"
    base = seo.base_url(data)
    url = about_url(data, code)
    counts = {"explicit": 0, "strong": 0, "suggestive": 0}
    for p in data["patterns"]:
        counts[p["confidence"]] = counts.get(p["confidence"], 0) + 1
    ex = next(p for p in ldata["patterns"] if p["id"] == EXAMPLE_ID)
    site_title = seo.title_for(code).split(":")[0]
    cov = parse_coverage(data, pages, code)
    vals = {
        **cov, "n": len(data["patterns"]), "e": len(data.get("storyEdges", [])),
        "a": counts["explicit"], "s": counts["strong"], "g": counts["suggestive"],
        "license": LICENSE_NAME[code], "num": NUM[code], "harrison": HARRISON_URL,
        "data_url": base + "data/map.json", "example": ex["title"], "example_url": seo.page_url(data, code, f"pattern/{EXAMPLE_ID}/"),
        "credit": f"{site_title} (Typewheel), PSI-FI Designs, {seo.page_url(data, code)}, CC BY 4.0.",
    }
    c = CONTENT[code]
    title = TITLES[code]
    title_full = f"{title} | {site_title}"
    desc = c["lead"].split(". ")[0] + "."
    body = [f'<p class="ab-lead">{inline(c["lead"])}</p>']
    for h, blocks in c["sections"]:
        body.append(f'<h2 class="pp-h">{esc(h)}</h2>')
        for b in blocks:
            if isinstance(b, tuple):
                body.append("<ul class=\"ab-list\">" + "".join(f"<li>{inline(x)}</li>" for x in b[1]) + "</ul>")
            else:
                txt = b.format(**vals)
                txt = re.sub(r"\s+([:.])", r"\1", txt).replace(": .", ".") if False else txt
                body.append(f"<p>{inline(txt)}</p>")
    body_html = "\n    ".join(body).replace(": . ", ". ")
    alternates = "\n  ".join(
        f'<link rel="alternate" hreflang="{i18n.LANG_META[x]["html"]}" href="{esc(about_url(data, x))}">' for x in i18n.LANGS
    ) + f'\n  <link rel="alternate" hreflang="x-default" href="{esc(about_url(data, "en"))}">'
    lang_links = "\n".join(
        f'        <a href="{up + i18n.LANG_META[x]["path"] + "about/"}" lang="{i18n.LANG_META[x]["html"]}" hreflang="{i18n.LANG_META[x]["html"]}" '
        f'data-lang="{x}"{" aria-current=\"true\"" if x == code else ""}>{esc(i18n.LANG_META[x]["name"])}</a>'
        for x in i18n.LANGS
    )
    og_image = base + og_card.og_filename(code)
    graph = [
        {"@type": "Organization", "@id": base + "#publisher", "name": seo.PUBLISHER, "sameAs": [seo.X_URL]},
        {"@type": "WebSite", "@id": base + "#website", "name": seo.title_for(code), "url": base + meta["path"], "inLanguage": meta["html"],
         "publisher": {"@id": base + "#publisher"}},
        {"@type": "AboutPage", "@id": url, "url": url, "name": title_full, "description": desc, "inLanguage": meta["html"],
         "isPartOf": {"@id": base + "#website"}, "publisher": {"@id": base + "#publisher"},
         "license": seo.LICENSE_URL, "creditText": seo.PUBLISHER},
    ]
    ld = json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False, separators=(",", ":")).replace("</", "<" + chr(92) + "/")
    page_boot = """<script>(function(){document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest(".lang a");if(!a||a.getAttribute("aria-current"))return;try{localStorage.setItem("lang",a.getAttribute("data-lang"));}catch(_){}});})();</""" + "script>"
    return f"""<!DOCTYPE html>
<html lang="{meta["html"]}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  {page_boot}
  <title>{esc(title_full)}</title>
  <meta name="description" content="{esc(desc)}">
  <meta name="theme-color" content="#0a0712">
  <meta name="author" content="PSI-FI Designs (@InterDweller)">
  <link rel="canonical" href="{esc(url)}">
  {alternates}
  {seo.verification_meta(data)}
  <meta property="og:locale" content="{meta["locale"]}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="{esc(site_title)}">
  <meta property="og:title" content="{esc(title_full)}">
  <meta property="og:description" content="{esc(desc)}">
  <meta property="og:url" content="{esc(url)}">
  <meta property="og:image" content="{esc(og_image)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="@InterDweller">
  <meta name="twitter:title" content="{esc(title_full)}">
  <meta name="twitter:description" content="{esc(desc)}">
  <meta name="twitter:image" content="{esc(og_image)}">
  <script type="application/ld+json">{ld}</script>
  <link rel="icon" href="{up}favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="{up}icons/apple-touch-icon.png">
  <link rel="stylesheet" href="{up}styles.css">
</head>
<body class="pp-body">
  <header class="site-header">
    <div class="inner">
      <a class="brand" href="{maproot}">
        {emblem(34)}
        <span class="brand-text"><strong>{esc(ldata["title"])}</strong>
        <span>{esc(ldata["subtitle"])}</span></span>
      </a>
      <div class="lang" role="group" aria-label="{u["lang_label"]}">
{lang_links}
      </div>
    </div>
  </header>

  <main class="wrap-narrow pp ab" id="top">
    <p class="eyebrow">{esc(site_title)}</p>
    <h1 class="pp-title">{esc(title.split(":")[0])}</h1>
    {body_html}
    <p class="pp-open"><a class="btn" href="{maproot}">{esc(BACK[code])}</a></p>
  </main>

  <footer class="site-footer">
    <div class="wrap-narrow">
      <p>{u["footer_daily"]} <a href="https://x.com/InterDweller">@InterDweller</a>.</p>
      <p>{u["footer_public"]}</p>
      <p>{seo.footer_license_html(code)}</p>
    </div>
  </footer>
  <script data-goatcounter="https://{gc_code}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></""" + "script>" + r"""
</body>
</html>
"""


def write_all(pages: dict, data: dict, emblem, gc_code: str) -> list[dict[str, str]]:
    for code in i18n.LANGS:
        d = about_dir(code)
        d.mkdir(parents=True, exist_ok=True)
        (d / "index.html").write_text(render_page(data, pages, code, None, emblem, gc_code), encoding="utf-8")
    print("  wrote About pages (en, es, da)")
    return [{c: about_url(data, c) for c in i18n.LANGS}]
