# Neuer Karteneditor – Dateien und Ordner (E-102)

Stand: **vom DM freigegeben am 2026-11-30.** Grundlage ist E-102 in `docs/TASKS.md`. Feldnamen sind
englisch wie im übrigen Code; Beispiele sind gekürzt.

## 1. Überblick

```
<Wurzelordner>/
  library/
    maps/<kategorie …>/testkarte/     eine Karte ist ein Ordner (E-106, DC-169; `docs/BIBLIOTHEK-STRUKTUR.md`)
      map.json                          Kartendatei, Version 24 (Stockwerke; 20: Lage einer Wand; 21: Pfade, Gebäude;
                                        22: Wasser; 23: die Karte als Ordner; 24: Id und Verweise per Id, E-107)
      eg.ground.webp                    Bild oder Video von Stockwerk „eg“ (nur bei Bildkarten)
      eg.weights.png                    Untergrund-Gewichte von „eg“ (Slots 1–4)
      eg.weights2.png                   … Slots 5–8, nur wenn erweitert
      eg.cave.png                       Höhlenmaske von „eg“ (8 Punkte je Feld, Version 26, DC-155)
      eg.render.webp                    beim Speichern gerendertes Bild von „eg“ (140 px je Feld)
    maps/wachturm/                    eine gebaute Karte ohne Bild: dieselben Dateien ohne Bild
    packs/                            neu: Packs (E-102), jeder in seiner eigenen Ordnung
      Mein-Pack/
        pack.json                       optional: Name, Herkunft, Regeln (siehe 4.)
        terrain/ patterns/ walls/ openings/ paths/ materials/   Art-Ordner (eigene Packs)
        objects/ …                      alles andere: Assets (Vault)
      Forgotten-Adventures/             fremde Ordnung, Zuordnung über Regeln in pack.json
  campaigns/<kampagne>/scenes/*.scene.json   Szenendateien, Version 18 (`map`: Verweis auf die Karte, E-107)
```

Gerätedaten (Fenster, Kalibrierung …) bleiben wie bisher im Datenordner der App, nie im Wurzelordner.

## 2. Kartendatei, Version 24

**Verweise (E-107):** Die Karte trägt oben ihre feste `id`. Verweise in die Bibliothek stehen als
`{ "id": "…", "path": "library/…" }` – die Id des Dings, der Pfad als Rückfall und für Menschen lesbar: platzierte
Assets (`assetPath`), Klänge (`sound`), in Szenen auch die Karte (`map`) und die Ambience (`path`), das Bild einer
anderen Karte (`resource`, mit deren Id). Eingebaute (`builtin:…`) und Pack-Verweise (`pack:…`) bleiben Text.

Was für die ganze Karte gilt, bleibt oben: Name, Typ, Untertyp, Biom, Tags, Nebel-Art, Umgebungslicht, Übergang,
Kartenklang, **Größe und Raster** (alle Stockwerke teilen Fläche und Raster, wie die Levels in Dungeondraft). Alles,
was man baut oder setzt, liegt **je Stockwerk** in `storeys`:

```json
{
  "kind": "map", "schemaVersion": 19, "name": "Wachturm am Fluss",
  "mapType": "building", "widthPx": 2100, "heightPx": 1540, "grid": { "cellWidth": 70, "feetPerCell": 5 },
  "storeys": [
    {
      "id": "eg", "name": "Erdgeschoss",
      "ground": {
        "media": { "resource": "library/testkarte.png", "isVideo": false },
        "slots": ["pack:Grundset/terrain/temperate-earth.webp", "pack:Grundset/terrain/temperate-grass.webp"],
        "blend": "organic"
      },
      "patterns": [
        { "id": "pt-…", "texture": "builtin:textures/patterns/wood", "drawLayer": 100,
          "shape": [{ "outer": [[350,150],[490,150],[490,400],[350,400]], "holes": [] }],
          "rotation": 0, "opacity": 1, "outline": false, "softEdge": 0 }
      ],
      "walls": [
        { "id": "w-…", "style": "builtin:textures/walls/dungeon-stone", "thickness": 16, "shadow": true,
          "rounded": false, "align": "center", "order": "over", "sight": "block", "closed": true,
          "points": [{ "x": 350, "y": 150 }, { "x": 650, "y": 150, "bend": 0 }, { "x": 650, "y": 400 }] }
      ],
      "openings": [
        { "id": "o-…", "kind": "door", "look": "builtin:textures/openings/door-wood",
          "wall": "w-…", "at": 410, "width": 44, "flipped": false, "open": false }
      ],
      "buildings": [
        { "id": "building-…", "shape": [{ "outer": [[700,150],[980,150],[980,430],[700,430]], "holes": [] }],
          "floor": "pack:Grundset/patterns/wood.webp", "wall": "pack:Grundset/walls/brick.webp",
          "thickness": 17.5, "shadow": true }
      ],
      "paths": [], "zones": [], "pois": [], "lights": [], "sounds": [], "assets": [],
      "startFog": { "revealed": [], "remembered": [] }
    }
  ]
}
```

- **ground:** `media` ist das Bild oder Video einer Bildkarte (fehlt bei gebauten Karten): im eigenen Kartenordner
  nur mit seinem Namen (`eg.ground.webp`, so darf der Ordner wandern), das Bild einer anderen Karte (mehrere Karten
  auf einem Bild, E-32) als Verweis auf jene Karte (Version 24); `slots` sind die 0–8
  Untergrund-Texturen, ihre Gewichte liegen als PNG im Kartenordner als `<stockwerk>.weights.png` (RGBA = Slot 1–4,
  `weights2.png` = Slot 5–8, nur geschrieben, sobald einer davon bemalt ist). Die Kanäle sind unabhängige Gewichte
  0–255 (nicht vormultipliert), 8 Texel je Feld, über die ganze Karte gestreckt (DC-146). Eine Gewichte-Datei, die
  sich nicht lesen lässt, wird nie überschrieben. Papierkorb, „Duplizieren mit allem“ und der Kampagnen-Export
  nehmen den ganzen Kartenordner mit (im Archiv `library/maps/<…>/<karte>/…`).
- **walls:** Linienzüge statt einzelner Strecken; `bend` an einem Punkt biegt die Strecke **ab diesem Punkt** bis zum
  nächsten (Shift beim Zeichnen): so viele Pixel weicht ihre Mitte von der Geraden ab, **positiv nach links** in
  Zeichenrichtung (y nach unten); `thickness` in Pixeln (fehlt sie: ein Viertel Feld); `style: null` ist eine **unsichtbare Sichtwand** (so werden alle Wände bisheriger Bildkarten);
  `sight: "block" | "none"` (E-102: jede Wand ist Sichtwand, abschaltbar); `align: "left" | "center" | "right"` sagt,
  wo die Wand zum gezeichneten Strich liegt (fehlt es: mittig; Version 20, DM 2026-11-30).
- **openings:** `kind` = `door | window | secret-door | hole`, `look` = Aussehen (getrennt wählbar). In einer Wand:
  `wall` + `at` + `width` (fehlt sie: ein Feld). `at` ist die **Mitte** der Öffnung, gemessen in px entlang der
  Wandmitte (der Sichtlinie, also nach `align` versetzt) vom ersten Punkt der Wand an. Die Öffnung bleibt auf dem geraden
  Stück, auf dem `at` liegt: nahe einer Ecke (Knick über 30°) oder einem Ende rückt sie nach innen, ist das Stück kürzer
  als sie, wird sie so breit wie das Stück. Frei stehend: die beiden Endpunkte `from`, `to` (exakt, ohne Rundung;
  Mitte, Drehung und Breite leiten sich daraus ab).
- **paths:** auch Klippen (`kind: "cliff"`; die höhere Seite liegt links der Zeichenrichtung). `texture` ist ein
  Pfad-Streifen im Format von Dungeondraft (entlang des Pfads wiederholt, über die Breite gestreckt), `width` in px
  (fehlt: ein Feld). Version 21 (DC-156): `smooth` (0–1, Ecken gerundet), `start`/`end` (`hard` | `fade` | `grow`:
  abgeschnitten, ausgeblendet, schmal zulaufend; fehlt: hart), `order` (`over` | `under` unter den Pfaden; fehlt:
  über), `blockLight` (wirkt wie eine Wand für Sicht, Licht und Klang; eine Klippe blockiert immer von unten),
  `closed` (auf dem Anfangspunkt beendet: eine Schleife, auch dort gerundet, ohne Enden – wie in Dungeondraft). Eine
  spitze Ecke wird weiter gerundet, damit der Streifen nicht umklappt (abhängig von `width`).
- **buildings** (Version 21, DC-154): ein Umriss (`shape`, Polygone mit Löchern wie bei den Mustern) mit Boden und
  Wänden. `floor` ist eine Muster-Textur, `wall` ein Wandstil; je eins darf `null` sein (nur Wände, nur Boden).
  `thickness` der Wände in px (fehlt: ein Viertel Feld), `floorRotation`, `floorColor`, `wallColor`, `rounded`,
  `shadow`. Die Wände liegen mittig auf dem Umriss, ein geschlossener Wandzug je Ring (erst die Außenlinie, dann die
  Löcher, über alle Teile durchgezählt); sie heißen `<gebäude-id>~<n>` und werden nicht gespeichert, sondern aus dem
  Umriss berechnet. Eine Öffnung in einer Gebäudewand hat `"wall": "<gebäude-id>~<n>"`.
- **waters** (Version 22, DC-157, E-104): Wasserflächen als Umriss (`shape`, Polygone mit Löchern wie bei den
  Mustern) mit `shallowColor` und `deepColor` (`#rrggbb`), `depth` (Übergangsbreite in px: am Ufer flach, nach
  `depth` tief), `shore` (`{ "width": px, "color": "#rrggbb" }` oder `null`: keine Uferlinie), optional `kind` (`"lava"`: Lava –
  undurchsichtig, Kruste statt Uferlinie (E-105), dazu optional `crust`: eine Pfad-Textur als Kruste entlang des
  Randes, so breit wie `shore`, fehlt: die Farbe; fehlt `kind`: Wasser; nur gleiche Art verschmilzt). Liegen über den
  Mustern, unter Pfaden und Wänden; nur Optik, vorerst still (DM 2026-12-01: keine Bewegung, kein Licht).
- **cave** (Version 26, DC-155, E-108): je Stockwerk optional die Einstellungen der Höhle; die Fläche selbst ist eine
  gemalte Maske `<stockwerk>.cave.png` im Kartenordner (Graustufen, 8 Punkte je Feld, hell = gegraben), wie die
  Untergrund-Gewichte. Felder: `rock` (`"all"`: das Stockwerk ist Fels, gegraben wird hinein; `"band"`: Fels nur
  `bandCells` Felder breit um die Höhle; `"under"`: Fels, wo die Ebene darüber Boden hat – unter einer Erhebung
  oder einem vollen Stockwerk, ein Gang endet am Rand des Felsens offen), `rockColor` (`#rrggbb`), `rockTexture` (optional, mit `rockColor` getönt),
  `floorTexture` (optional, fehlt: der Untergrund der Karte), `edgeTexture` (optional, Streifen entlang der Kante),
  `edgeWidth` (px), `roughness` (0–1: geglättet bis rau), `shadow` (0–1: Schatten des Felsens nach innen), `rim` (0–1:
  Fels zur Kante hin dunkler). Die Höhle liegt über dem Untergrund und unter Mustern, Wasser, Pfaden, Gebäuden, Wänden
  und Assets. Aus der Maske berechnet und nicht gespeichert: Boden, Fels, Saum, Schatten, Randstreifen und die
  Sichtwände entlang der Kante (blockieren Sicht und Licht wie Wände; kleine Inseln ausgelassen). Auf dem TV ist der
  Fels schwarz.
- **transitions** (Version 27, DC-160, E-109): Übergänge zwischen Stockwerken – je Eintrag `id`, `x`, `y` (px),
  `to` (Ziel-Stockwerk) und `toId` (der Gegenpunkt dort; beide Enden verweisen aufeinander). Nur der DM sieht sie.
- **roofs** (Version 27, DC-160, E-109): Dächer – `building` (Id eines Gebäudes, dessen Umriss das Dach nimmt) oder
  `shape` (eigener Umriss), `form` (`gable` | `hip` | `flat` | `cone`), `texture`, `color`, `overhang` (px), `ridge`
  (Grad, Satteldach). Kartenweit `sun` (Grad: woher das Licht für die Schattierung kommt).
  Gebäude: `group` (DC-201, E-112; optional, Version bleibt 29) – Einträge auf benachbarten Ebenen mit demselben
  Kennzeichen sind die Geschosse eines Gebäudes.
  Decken stehen nicht in der Datei (seit Version 30, E-113): sie ergeben sich aus dem Boden der Ebene darüber
  (`land`) und aus den Geschossen eines Gebäudes.
- **Editor-Merkmale** (Version 28, DC-177, E-110): jedes Element (Muster, Gebäude, Wasser, Wände als Linien, Öffnungen,
  Pfade, Dächer, Übergänge, Bereiche, Licht, Klänge, Assets) kann `name` (eigener Name; nicht bei Bereichen, die haben
  ihren), `editorHidden` (in der Kartenschmiede ausgeblendet) und `locked` (dort nicht anklickbar) tragen; fehlt: kein
  Name, sichtbar, frei. Nur die Kartenschmiede beim Bearbeiten der Karte beachtet sie (auch ihre Werkzeuge lassen solche
  Elemente in Ruhe); Spieltisch, Stockwerk-Bild und TV nicht. Eine Wand oder Klippe mit einem davon bleibt eine Linie (kein einfaches Segment).
- **materials** (Version 29, DC-161, E-111): Materialien – `shape` (Polygone mit Löchern), `fill` (Textur der Füllung),
  `rotation`, `color`, `opacity`, `softEdge` (px, weich zum Rand), `edge` (Randtextur oder `null`), `edgeWidth` (px),
  `edgeSide` (`outside` | `center` | `inside`); dazu die Editor-Merkmale. Liegt über Untergrund und Höhle, unter den
  Mustern.
- **height**, **sunShadows** (DC-198, E-112; optional, Version bleibt 29): Höhe der Ebene in Fuß (fehlt: 10 ft über
  der Ebene darunter, die erste Ebene der Karte bei 0) und ob Wände den Schatten der Sonne werfen (fehlt: ja).
- **land** (Version 30, DC-204, E-113; optional): wo die Ebene Boden hat – Stücke mit `shape` (Polygone mit Löchern),
  optional `fill` (Textur der Oberfläche) und der Rand (DC-206): `rim` (`"cliff"` – auch ohne Angabe –, `"wall"`,
  `"slope"`, `"none"`), `rimTexture` (Streifen innen am Umriss), `rimWidth` (px; ohne Angabe ein halbes Feld),
  `rimSight` (ob die Kante von unten die Sicht sperrt; ohne Angabe: Klippe und Mauer ja), das Gestein der Erhebung,
  wie die Ebene darunter sie zeigt (DM 2026-12-04, alle optional): `rockTexture`, `rockColor` (ohne beides: das
  Höhlen-Aussehen der Ebene darunter), `roughness` (Rauheit des Umrisses), `shadow` (Schatten nach außen auf den
  Boden), `darken` (dunkler zum Umriss hin), je 0–1 – dazu die Editor-Merkmale. **Fehlt das Feld, hat die Ebene überall Boden**;
  eine leere Liste heißt: nirgends (Luft). Gebäude der Ebene zählen als Boden. Wo kein Boden ist, wird nichts von der
  Ebene gezeichnet und die Ebene darunter zeigt sich; unter dem Boden liegt die Ebene darunter verdeckt (als Decke,
  nicht in der Datei). Ersetzt `cutouts` (DC-199).
- Ids sind wie bisher klein geschrieben, zufällig, nie wiederverwendet, **über alle Stockwerke eindeutig** – darum
  bleiben die Szenen-Zustände (Türen, Licht, versteckte Elemente) nach Id unverändert gültig.

## 3. Szenendatei, Version 16

- `fog` wird zu `fogs: { "<stockwerk>": { revealed, remembered } }`, ebenso `start.fog` → `start.fogs` (Nebel je
  Stockwerk, E-102).
- neu `tvStorey`: welches Stockwerk der TV zeigt (fehlt: das erste – DM 2026-12-02; der TV folgt nicht dem, das der DM gerade ansieht; DC-160).
- Version 20 (DC-160): `roofs` – je Dach-Id von Hand geöffnet (`true`) oder geschlossen (`false`); fehlt: wie die
  Figuren es ergeben.
- Figuren bekommen `storey` (fehlt: das erste).
- `added` (Wände, Bereiche, Licht, Klänge nur dieser Szene) wird je Stockwerk abgelegt (`added.<stockwerk>`). Darin
  und in `overrides` bleiben Wände vorerst Strecken (`x1 … y2`); sie werden mit dem neuen Wand-Werkzeug (DC-148)
  umgestellt.
- Türen, Licht, versteckte Elemente, Effekte, Innenansichten: unverändert nach Id.

Die TV-Projektion bekommt nur das TV-Stockwerk; was auf anderen Stockwerken liegt, erreicht den TV nie.

## 4. Texturbibliothek

**Nachtrag DM 2026-11-30 – Packs außerhalb des Wurzelordners:** Ein Button **„Paket hinzufügen“** meldet einen
Paketordner an (Systemdialog, je Gerät im Datenordner der App gemerkt, entfernbar). Solche Packs werden nur gelesen
(Scan und Asset-Protokoll prüfen den echten Pfad) und nie beschrieben. Karten verweisen auf Pack-Texturen mit
**`pack:<Packname>/<Pfad im Pack>`**, egal wo das Pack liegt; fehlt es auf einem Gerät, zeigt die Karte einen
Platzhalter mit Hinweis, und der Kampagnen-Export nimmt die benutzten Texturen mit. Die Einstellungen jedes Packs
(Arten, Regeln, Herkunft) liegen im Wurzelordner unter `library/packs/<Packname>.pack.json`; eine `pack.json`, die
ein Pack selbst mitbringt, gilt als Vorgabe (eine Änderung des DM übernimmt ihre Regeln). Schutz (Review DC-144): aus
einem angemeldeten Ordner werden nur Bilder und Videos ausgeliefert, nichts Verstecktes; abgelehnt werden
Laufwerkswurzeln, Ordner, die den Wurzelordner oder die App-Daten enthalten, Ordner im Wurzelordner (dafür gibt es
`library/packs/`), Namen, die nicht überall als Dateiname taugen, und ein Name, den schon ein Pack trägt (Verweise
gehen über den Namen) – das Protokoll sagt jeweils, warum.

- **Ein Pack ist ein Ordner** unter `library/packs/` und bleibt in seiner **Originalordnung** (kein Umkopieren; ein
  Pack-Update heißt: Ordner ersetzen). Texturbibliothek und Vault lesen denselben Ordner: Bilder mit einer
  Textur-Art erscheinen in der Texturbibliothek, alles andere als Assets im Vault.
- **Welche Art ein Bild hat**, entscheidet in dieser Reihenfolge: (1) ein Eintrag in `files` der `pack.json`, (2) die
  erste passende Regel in `rules`, (3) ein Art-Ordner im Pfad (`terrain`, `patterns`, `walls`, `openings`, `paths`,
  `materials` – nur englisch, E-102), (4) sonst Asset. Die Art lässt sich je Bild ändern (schreibt nach `files`).
- **Doppelte Bilder:** liegt ein Bild als WebP und als PNG (oder JPG) vor, nimmt die App das WebP und blendet die
  anderen aus.
- **Fertige Regeln für bekannte Packs:** für die Forgotten-Adventures-Ordnung bringt die App die Regeln mit
  (`**/Textures/**` → Muster, `**/Misc_Paths/**` und `**/Shadow_Paths/**` → Pfade, Rest → Assets); sie gelten,
  solange die Einstellungen des Packs keine eigenen Regeln haben.
- **`pack.json`** (optional):

```json
{
  "kind": "pack", "schemaVersion": 1, "name": "Forgotten Adventures Core",
  "origin": { "source": "dungeondraft", "file": "Burgen.dungeondraft_pack", "version": "1.2" },
  "rules": [
    { "folder": "**/Textures/**", "art": "patterns" },
    { "folder": "**/Misc_Paths/**", "art": "paths" }
  ],
  "files": { "FA_Assets_Webp/!Core_Settlements/Textures/Roof/roof_01.webp": { "art": "terrain" } }
}
```

  `origin` hält die Herkunft (z. B. das entpackte Dungeondraft-Pack, E-102).
- **Große Packs:** die Forgotten-Adventures-Packs haben rund 2.200 Texturen und 146.000 Objekte. Bibliothek und Vault
  brauchen dafür einen Index (im Datenordner der App, nicht im Wurzelordner) und Vorschaubilder, die erst beim
  Ansehen entstehen.
- **Grundset:** die eigenen Texturen der alten Kartenschmiede (Higgsfield, vom DM abgenommen, Herkunft im
  README belegt) liegen in der App unter `app/src/textures/<art>/`. **Beim ersten Start** (sobald ein Wurzelordner da
  ist) legt die App sie als normales Pack `library/packs/Grundset/` an – seine Einstellungen in
  `library/packs/Grundset.pack.json` (Herkunft „Dungeon Crucible“, Version, Liste der einmal angelegten Dateien) – und
  der DM verwaltet sie wie jedes Pack. Eine neuere App-Version ergänzt nur
  Dateien, die das Pack noch nie hatte; Geändertes und Gelöschtes bleibt, wie der DM es hinterlassen hat (DM
  2026-11-30):

| Art | Aus dem Archiv |
|---|---|
| terrain | `terrain-<biom>-<klasse>` (5 Biome × Gras, hohes Gras, Erde, Fels, Kies, Moos, Laub, Pflaster, Schnee), `ground-*`, `terrain-ground-*` – ergibt die Biom-Sets |
| patterns | `floor-*` (Steinplatten, Fels, Kopfstein, Dielen, Teppich, Marmor, Kies, Erde, Moos) |
| walls | `wall-*` (Quader, Fels, Ziegel, Holz) und `line-*` (Palisade, Zaun, Trockenmauer, Hecke, Burgmauer) |
| openings | `door-wood`, `door-iron`, `door-portcullis`, `door-window`, `part-rubble` (Durchbruch) |
| paths | Pfad-Streifen (Trampelpfad, Fahrweg, Kopfstein, Bohlensteg), Übergänge, `band-*` als Klippen |
| materials / Wasser | `water-*`, `shore-*`, Bodenflecken (Moos, Laub, Pfütze) |
| (Assets, Vault) | `scatter-*` (Bäume, Felsen, Farne …) – das sind platzierbare Dinge, keine Texturen |

  Varianten (`*.1.webp` …) bleiben Varianten derselben Textur.

## 5. Kartenbild beim Speichern

- Je Stockwerk entsteht `<stockwerk>.render.webp` mit **140 px je Feld**: alles Gebaute (Untergrund-Slots, Muster,
  Wände, Pfade …), **durchsichtig, wo nichts gebaut ist**. Große Karten bekommen weniger px je Feld: das Bild hat
  höchstens 64 Mio. Pixel und 16 383 px je Seite (Grenze von WebP; DM 2026-11-30) – bis etwa 57 × 57 Felder bleibt es
  bei 140.
- **Türen und Fenster** sind nicht im Bild, nur ihre Lücke in der Wand: der TV zeichnet sie selbst mit ihrem Zustand
  (eine offene Tür sieht offen aus). Eine **Geheimtür ist im Bild Wand**; der TV zeigt sie erst, wenn sie offen ist,
  und schneidet dann ihre Lücke aus dem Bild (DM 2026-11-30) – über einem Kartenbild oder -video sieht man dort den
  Untergrund, bei einer gebauten Karte bleibt die Lücke vorerst schwarz. Ein Loch bleibt eine Lücke.
- Gemalt wird **nach jedem Speichern, bei dem sich Gebautes geändert hat** (DM 2026-11-30), außerhalb des
  Bildschirms und in Kacheln, damit die Karte nicht hängt.
- Der TV zeichnet `ground.media` (Bild oder **Video** – Videokarten bleiben bewegt) und darüber das Render-Bild; Nebel,
  Licht, Figuren, Assets und Dächer zeichnet er wie heute selbst darüber (Assets bleiben live, weil Szenen sie
  verstecken oder hinzufügen).
- Ein Stockwerk ohne Gebautes hat kein Render-Bild; wird alles Gebaute entfernt, wird es leer gemalt (ein altes Bild
  zeigt nie, was nicht mehr da ist). Der Katalog nimmt Untergrund + Render-Bild als Vorschau.
- Das Render-Bild lässt sich jederzeit neu erzeugen; fehlt oder veraltet es (z. B. von Hand gelöscht, oder die App
  wurde beendet, bevor es gemalt war – es ist dann älter als die Kartendatei), entsteht es beim nächsten Öffnen neu.
  Ging das Malen schief, wird es beim nächsten Speichern erneut versucht.
- Wartet die Karte des TV auf „Auf den TV“ (E-30), wird ihr Bild erst dann gemalt – der TV sieht vorher nichts davon.
- Duplizieren mit allem, Export und Import nehmen es mit, wie die Gewichte.

## 6. Ältere Dateien (E-103)

Bis zur ersten Version gibt es keine Migration (DM 2026-11-30, E-103): Dateien einer älteren Version (z. B. Karten
der Version 18) werden nicht gelesen und im Protokoll genannt; Testkampagnen werden neu angelegt. Im Kartenkatalog
zählt die Kartendatei eines Bildes in älterer Version als nicht vorhanden: Legt die App eine neue an (z. B. beim
Setzen von Typ oder Tags), wandert die alte vorher in den Papierkorb des Wurzelordners. Kaputte Dateien und Dateien
einer neueren Version werden nie ersetzt. (Die zuerst geplante Migration 18 → 19 wurde am 2026-11-30 an der
Testkarte gezeigt und mit E-103 wieder entfernt.)

## 7. Was gleich bleibt

- Die TV-Projektion bleibt eine Positivliste (`app/src/core/projection.ts`); neu nur Untergrund-Medium + Render-Bild
  des TV-Stockwerks. Der TV bekommt nie Bilder anderer Stockwerke oder Editor-Daten.
- Alle Dateizugriffe bleiben im Wurzelordner; das Asset-Protokoll liefert weiter nur die Bibliothek (Texturen liegen
  darin), nie Kampagnendaten.
- Lizenzierte Packs (z. B. Forgotten Adventures) bleiben lokal; ins Repo kommt nur das eigene Grundset.

## 8. Wie die App damit arbeitet (DC-143)

Die App liest eine Karte in eine **flache Form** – das gezeigte Stockwerk, einfache Wände und Klippen als
Strecken, sein Bild als Kartenbild – und schreibt sie beim Speichern zurück (`app/src/core/storeys.ts`). Eine Szene
zeigt immer das Stockwerk, das ihre Karte zeigt (bis DC-160 das erste). Was die
heutigen Werkzeuge noch nicht bearbeiten können (weitere Stockwerke, Wände mit Stil, Kurven oder mehr Punkten,
Öffnungen, Pfade mit Textur, Muster, Untergrund-Slots), liegt solange **beiseite**
und geht unverändert in die Datei zurück. Mit jedem neuen Werkzeug wird mehr davon bearbeitbar. Bekannte Grenze bis
dahin: Beiseitegelegtes wird beim ersten Speichern hinter die bearbeitbaren Elemente seiner Liste gestellt (die
Reihenfolge innerhalb einer Liste kann sich einmal ändern, der Inhalt nicht).

**Öffnungen liegen immer beiseite** (DC-149): auch eine frei stehende Tür ohne Bild wird keine Strecke, denn eine
Strecke hätte weder den Startzustand der Karte (`open`) noch die Bearbeitung über „Auswählen“. Ihr Zustand im Spiel
steht in den Türen der Szene (`doors`, nach Id); fehlt er, gilt `open` der Karte.

## 9. Entschieden beim Freigeben (DM, 2026-11-30)

- Packs bleiben in ihrer Originalordnung unter `library/packs/<Pack>/`; `pack.json` ordnet zu (siehe 4.).
- WebP hat Vorrang vor PNG/JPG.
- Das Grundset sind die eigenen Texturen aus dem Archiv; neue gemalte Texturen kommen später dazu.
