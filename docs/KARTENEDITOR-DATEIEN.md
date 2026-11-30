# Neuer Karteneditor – Dateien, Ordner und Migration (E-102)

Stand: **vom DM freigegeben am 2026-11-30.** Grundlage ist E-102 in `docs/TASKS.md`. Feldnamen sind
englisch wie im übrigen Code; Beispiele sind gekürzt.

## 1. Überblick

```
<Wurzelordner>/
  library/
    testkarte.png                     Bild einer Bildkarte (unverändert)
    testkarte.png.dm.json             Kartendatei, ab jetzt Version 19 (Stockwerke)
    testkarte.png.dm.data/            neu: Dateien der Karte, die nicht ins JSON gehören
      eg.weights.png                    Untergrund-Gewichte von Stockwerk „eg“ (Slots 1–4)
      eg.weights2.png                   … Slots 5–8, nur wenn erweitert
      eg.render.webp                    beim Speichern gerendertes Bild von „eg“ (140 px je Feld)
    wachturm.map.json                 eine gebaute Karte ohne Bild
    wachturm.map.data/                …ihre Dateien wie oben
    packs/                            neu: Packs (E-102), jeder in seiner eigenen Ordnung
      Mein-Pack/
        pack.json                       optional: Name, Herkunft, Regeln (siehe 4.)
        terrain/ patterns/ walls/ openings/ paths/ materials/   Art-Ordner (eigene Packs)
        objects/ …                      alles andere: Assets (Vault)
      Forgotten-Adventures/             fremde Ordnung, Zuordnung über Regeln in pack.json
  campaigns/<kampagne>/scenes/*.scene.json   Szenendateien, ab jetzt Version 16
app/public/textures/                  Grundset, wird mit der App ausgeliefert („builtin:textures/…“)
```

Gerätedaten (Fenster, Kalibrierung …) bleiben wie bisher im Datenordner der App, nie im Wurzelordner.

## 2. Kartendatei, Version 19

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
        "slots": ["builtin:textures/terrain/temperate-earth", "builtin:textures/terrain/temperate-grass"],
        "blend": "organic"
      },
      "patterns": [
        { "id": "pt-…", "texture": "builtin:textures/patterns/wood", "drawLayer": 100,
          "shape": [{ "outer": [[350,150],[490,150],[490,400],[350,400]], "holes": [] }],
          "rotation": 0, "opacity": 1, "outline": false, "softEdge": 0 }
      ],
      "walls": [
        { "id": "w-…", "style": "builtin:textures/walls/dungeon-stone", "thickness": 16, "shadow": true,
          "rounded": false, "order": "over", "sight": "block", "closed": true,
          "points": [{ "x": 350, "y": 150 }, { "x": 650, "y": 150, "bend": 0 }, { "x": 650, "y": 400 }] }
      ],
      "openings": [
        { "id": "o-…", "kind": "door", "look": "builtin:textures/openings/door-wood",
          "wall": "w-…", "at": 410, "width": 44, "flipped": false, "open": false }
      ],
      "paths": [], "zones": [], "pois": [], "lights": [], "sounds": [], "assets": [],
      "startFog": { "revealed": [], "remembered": [] }
    }
  ]
}
```

- **ground:** `media` ist das Bild oder Video einer Bildkarte (fehlt bei gebauten Karten); `slots` sind die 0–8
  Untergrund-Texturen, ihre Gewichte liegen als PNG in `<karte>.data/<stockwerk>.weights.png` (RGBA = Slot 1–4,
  `weights2.png` = Slot 5–8).
- **walls:** Linienzüge statt einzelner Strecken; `bend` biegt das Segment bis zum nächsten Punkt (Shift beim
  Zeichnen); `style: null` ist eine **unsichtbare Sichtwand** (so werden alle Wände bisheriger Bildkarten);
  `sight: "block" | "none"` (E-102: jede Wand ist Sichtwand, abschaltbar).
- **openings:** `kind` = `door | window | secret-door | hole`, `look` = Aussehen (getrennt wählbar). In einer Wand:
  `wall` + `at` (Abstand vom Wandanfang in px) + `width`; frei stehend: die beiden Endpunkte `from`, `to` (exakt, ohne
  Rundung; Mitte, Drehung und Breite leiten sich daraus ab).
- **paths:** auch Klippen (`kind: "cliff"`). Wasser, Gebäude, Höhlen, Dächer und Materialien kommen mit ihren Stufen
  als weitere Listen dazu (optional, die Version bleibt dann 19).
- Ids sind wie bisher klein geschrieben, zufällig, nie wiederverwendet, **über alle Stockwerke eindeutig** – darum
  bleiben die Szenen-Zustände (Türen, Licht, versteckte Elemente) nach Id unverändert gültig.

## 3. Szenendatei, Version 16

- `fog` wird zu `fogs: { "<stockwerk>": { revealed, remembered } }`, ebenso `start.fog` → `start.fogs` (Nebel je
  Stockwerk, E-102).
- neu `tvStorey`: welches Stockwerk der TV zeigt (fehlt: das erste).
- Figuren bekommen `storey` (fehlt: das erste).
- `added` (Wände, Bereiche, Licht, Klänge nur dieser Szene) wird je Stockwerk abgelegt (`added.<stockwerk>`). Darin
  und in `overrides` bleiben Wände vorerst Strecken (`x1 … y2`); sie werden mit dem neuen Wand-Werkzeug (DC-148)
  umgestellt.
- Türen, Licht, versteckte Elemente, Effekte, Innenansichten: unverändert nach Id.

Die TV-Projektion bekommt nur das TV-Stockwerk; was auf anderen Stockwerken liegt, erreicht den TV nie.

## 4. Texturbibliothek

- **Ein Pack ist ein Ordner** unter `library/packs/` und bleibt in seiner **Originalordnung** (kein Umkopieren; ein
  Pack-Update heißt: Ordner ersetzen). Texturbibliothek und Vault lesen denselben Ordner: Bilder mit einer
  Textur-Art erscheinen in der Texturbibliothek, alles andere als Assets im Vault.
- **Welche Art ein Bild hat**, entscheidet in dieser Reihenfolge: (1) ein Eintrag in `files` der `pack.json`, (2) die
  erste passende Regel in `rules`, (3) ein Art-Ordner im Pfad (`terrain`, `patterns`, `walls`, `openings`, `paths`,
  `materials` – nur englisch, E-102), (4) sonst Asset. Die Art lässt sich je Bild ändern (schreibt nach `files`).
- **Doppelte Bilder:** liegt ein Bild als WebP und als PNG (oder JPG) vor, nimmt die App das WebP und blendet die
  anderen aus.
- **Fertige Regeln für bekannte Packs:** für die Forgotten-Adventures-Ordnung bringt die App die Regeln mit
  (`*/Textures/**` → Muster, `*/Misc_Paths/**` und `*/Shadow_Paths/**` → Pfade, Rest → Assets); ein Pack ohne
  `pack.json`, dessen Ordnung erkannt wird, bekommt sie vorgeschlagen.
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
- **Grundset:** die 399 eigenen Texturen der alten Kartenschmiede (Higgsfield, vom DM abgenommen, Herkunft im
  Archiv-README belegt) ziehen aus `archive/kartenschmiede-v1` nach `app/public/textures/<art>/` und erscheinen als
  schreibgeschütztes Pack „Grundset“:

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
  Wände, Öffnungen, Pfade …), **durchsichtig, wo nichts gebaut ist**.
- Der TV zeichnet `ground.media` (Bild oder **Video** – Videokarten bleiben bewegt) und darüber das Render-Bild; Nebel,
  Licht, Figuren, Assets und Dächer zeichnet er wie heute selbst darüber (Assets bleiben live, weil Szenen sie
  verstecken oder hinzufügen).
- Ein Stockwerk ohne Gebautes hat kein Render-Bild; der Katalog nimmt Untergrund + Render-Bild als Vorschau.
- Das Render-Bild lässt sich jederzeit neu erzeugen; fehlt oder veraltet es (z. B. von Hand gelöscht), entsteht es beim
  nächsten Öffnen neu.

## 6. Migration 18 → 19 (Karte) und 15 → 16 (Szene)

Regeln (wie immer: beim Lesen im Speicher migriert, geschrieben erst beim Speichern; unbekannte Felder bleiben;
Dateien einer neueren Version werden nie überschrieben):

1. Ein Stockwerk `eg` „Erdgeschoss“ entsteht; `resource`/`isVideo` werden `ground.media`.
2. Jede Wandstrecke wird ein **eigener** Linienzug mit zwei Punkten, `style: null`, `sight: "block"`. Strecken werden
   **nicht** zusammengeführt, damit jede Id und jeder Szenen-Bezug darauf erhalten bleibt.
3. Tür-, Geheimtür- und Fensterstrecken werden **frei stehende Öffnungen** mit gleicher Id, ohne Aussehen (`look:
   null`), mit den Endpunkten der Strecke als `from`/`to`; ein gespeicherter Zustand `open` bleibt.
4. Klippenstrecken werden Pfade `kind: "cliff"` ohne Textur.
5. Bereiche, Orte, Licht, Klänge, Assets und Startnebel wandern unverändert ins Stockwerk.
6. Elemente auf Stockwerken oder Ebenen der alten Kartenschmiede (seit E-99 beiseitegelegt) bleiben mit ihrem
   `storey`/`layer`-Verweis in den Listen des Stockwerks „eg“ und werden beim Lesen weiter beiseitegelegt. Die alte
   Stockwerk-Liste der Karte (`storeys` aus E-40) heißt danach `legacyStoreys`, das alte TV-Stockwerk einer Szene
   (`tvStorey`, auch im Startzustand) `legacyTvStorey`; `storeyFog` bleibt als unbekanntes Feld. Nichts davon wählt
   ein Stockwerk aus.
7. Szene: `fog` → `fogs.eg`, `start.fog` → `start.fogs.eg`, `added` → `added.eg`, Figuren `storey: "eg"` (Figuren
   auf Stockwerken der alten Kartenschmiede behalten ihres und bleiben beiseite).
8. Die Vault-Art „Textur“: solche Bilder erscheinen in der Texturbibliothek als Muster (Art änderbar); ihre
   Asset-Dateien bleiben unverändert liegen.

**Beispiel – die Testkarte „testkarte“ (Version 18 → 19, gekürzt):**

```json
// vorher (18)
{ "schemaVersion": 18, "name": "testkarte", "resource": "library/testkarte.png", "isVideo": false,
  "walls": [ { "id": "wall-5iikgotv", "kind": "wall", "x1": 140, "y1": 140, "x2": 560, "y2": 140 }, … 3 weitere ],
  "lights": [ { "id": "light-r7x73010", "x": 350, "y": 280, "brightFt": 20, "dimFt": 40, "color": "#ffb14a" }, … ],
  "assets": [ { "id": "asset-n0o1rrfa", "assetPath": "library/holzstamm.webp", "x": 280, "y": 280 }, … ],
  "prefabs": [ … ] }

// nachher (19)
{ "schemaVersion": 19, "name": "testkarte",
  "prefabs": [ … ],                                       // unbekanntes Feld, bleibt erhalten
  "storeys": [ {
    "id": "eg", "name": "Erdgeschoss",
    "ground": { "media": { "resource": "library/testkarte.png", "isVideo": false }, "slots": [], "blend": "organic" },
    "walls": [ { "id": "wall-5iikgotv", "style": null, "sight": "block",
                 "points": [ { "x": 140, "y": 140 }, { "x": 560, "y": 140 } ] }, … 3 weitere ],
    "openings": [], "paths": [], "patterns": [],
    "lights": [ { "id": "light-r7x73010", … } ], "assets": [ { "id": "asset-n0o1rrfa", … } ] } ] }
```

Die Karte sieht danach genauso aus wie vorher (Bild, unsichtbare Sichtwände, Licht, Assets); im neuen Editor lassen
sich ihre Wände einen Stil geben und mit dem Wand-Werkzeug zu Linienzügen verbinden.

## 7. Was gleich bleibt

- Die TV-Projektion bleibt eine Positivliste (`app/src/core/projection.ts`); neu nur Untergrund-Medium + Render-Bild
  des TV-Stockwerks. Der TV bekommt nie Bilder anderer Stockwerke oder Editor-Daten.
- Alle Dateizugriffe bleiben im Wurzelordner; das Asset-Protokoll liefert weiter nur die Bibliothek (Texturen liegen
  darin), nie Kampagnendaten.
- Lizenzierte Packs (z. B. Forgotten Adventures) bleiben lokal; ins Repo kommt nur das eigene Grundset.

## 8. Wie die App damit arbeitet (DC-143)

Die App liest eine Karte in eine **flache Form** – das gezeigte Stockwerk, Wände, Türen, Fenster und Klippen als
Strecken, sein Bild als Kartenbild – und schreibt sie beim Speichern zurück (`app/src/core/storeys.ts`). Eine Szene
zeigt immer das Stockwerk, das ihre Karte zeigt (bis DC-160 das erste). Was die
heutigen Werkzeuge noch nicht bearbeiten können (weitere Stockwerke, Wände mit Stil, Kurven oder mehr Punkten,
Öffnungen in einer Wand oder mit Aussehen, Pfade mit Textur, Muster, Untergrund-Slots), liegt solange **beiseite**
und geht unverändert in die Datei zurück. Mit jedem neuen Werkzeug wird mehr davon bearbeitbar. Bekannte Grenze bis
dahin: Beiseitegelegtes wird beim ersten Speichern hinter die bearbeitbaren Elemente seiner Liste gestellt (die
Reihenfolge innerhalb einer Liste kann sich einmal ändern, der Inhalt nicht).

## 9. Entschieden beim Freigeben (DM, 2026-11-30)

- Packs bleiben in ihrer Originalordnung unter `library/packs/<Pack>/`; `pack.json` ordnet zu (siehe 4.).
- WebP hat Vorrang vor PNG/JPG.
- Das Grundset sind die eigenen Texturen aus dem Archiv; neue gemalte Texturen kommen später dazu.
