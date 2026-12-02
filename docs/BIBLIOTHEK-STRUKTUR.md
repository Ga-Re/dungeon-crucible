# Bibliothek – neue Ordnerstruktur (E-106)

Stand: **vom DM entschieden am 2026-12-01 (Interview, E-106 in `docs/TASKS.md`); Stufe 1 umgesetzt (DC-169).** Ändert
Ordneraufbau und Dateiformate der Bibliothek und löst damit Teile von E-1 („flach“), E-27, E-31 und E-102 ab; die
Entscheidungen im Einzelnen stehen in §10, die Tasks in `docs/TASKS.md` (DC-169 ff.). Bis zur ersten Version gibt
es keine Migration (E-103): Testinhalte werden neu angelegt.

## 1. Ziele

- Jeder Typ hat seinen Platz; man findet eine Sache im Finder/Explorer ohne die App.
- **Hinzufügen** heißt: Datei oder Ordner an die richtige Stelle legen (oder in die App ziehen).
- **Anpassen** heißt: eine Sache ist an einer Stelle – ihre Einstellungen liegen bei ihr.
- **Exportieren** heißt: einen Ordner weitergeben; was die Sache braucht, kommt mit.
- Ein Asset bringt mit, was zu ihm gehört: Bild, Varianten, Licht, Klang (die Fackel).
- Kreaturen und Spielercharaktere sind getrennt.

## 2. Drei Regeln, die für alles gelten

**Regel 1 – Ein Ordner mit Hauptdatei ist ein Ding, ein Ordner ohne ist eine Kategorie.**
Liegt in einem Ordner `map.json`, `asset.json`, `creature.json` oder `character.json`, ist der ganze Ordner eine
Karte, ein Asset, eine Kreatur, ein Charakter – mit allem, was dazugehört. Jeder andere Ordner sortiert nur.

**Regel 2 – Einfache Dinge bleiben einzelne Dateien.**
Ein Bild in `assets/` ist ein Asset, eine Tondatei in `audio/` ein Klang, ein Bild in `textures/` eine Textur –
ohne weitere Datei. Einstellungen, falls nötig, stehen in `<datei>.dm.json` daneben (wie heute). Erst wenn ein
Ding eigene weitere Dateien bekommt (Varianten, eigener Klang), macht die App daraus einen Ordner nach Regel 1.

**Regel 3 – Ordner geben Art und Unterart vor, alles Tiefere wird zu Tags.**
Erste Ebene = Typ (fest, englisch, klein geschrieben), zweite Ebene = Unterart (Vorschlagsliste, in der App
übersetzt, eigene erlaubt), tiefere Ebenen = frei, erscheinen als Tags. Was in der Datei selbst steht, hat Vorrang.
Tags, Sammlungen und Favoriten bleiben für alles, was quer zu den Ordnern liegt.

## 3. Überblick

```
<Wurzelordner>/
  library/
    maps/                      Karten: ein Ordner je Karte
    assets/                    Platzierbares: Gegenstände, Gebäude, Effekte
    audio/                     Klänge: ambient, music, sfx
    textures/                  Texturen: terrain, patterns, walls, openings, paths, materials
    creatures/                 Monster und NSC
    players/                   Spieler mit ihren Charakteren
    handouts/                  Bilder und Texte für die Spieler
    packs/                     Fremde und fertige Sammlungen (jedes Pack: eine Bibliothek im Kleinen)
    library.json               Einstellungen der Bibliothek (Version 2): Textur-Favoriten, zuletzt benutzte Texturen
                               (DC-176, E-110), Material-Voreinstellungen (DC-161, E-111)
  campaigns/                   unverändert
  .trash/                      unverändert
```

## 4. Die Typen

### 4.1 Karten – `maps/`

```
maps/
  dungeons/                          Kategorie (frei, z. B. nach Kartentyp oder Region)
    krypta-von-vhal/
      map.json                       die Kartendatei (Version 23: das eigene Bild nur mit seinem Namen)
      eg.ground.webp                 Bild oder Video eines Stockwerks (bei Bildkarten)
      eg.weights.png                 gemalter Untergrund
      eg.render.webp                 gerendertes Bild für TV und Katalog
      og.ground.mp4 …                weitere Stockwerke
```

- Ersetzt `bild.png` + `bild.png.dm.json` + `bild.png.dm.data/` und `name.map.json` + `name.map.data/`: es gibt nur
  noch **eine** Form von Karte. Eine Bildkarte ist eine Karte, deren Stockwerk ein `ground`-Bild hat.
- **Mehrere Karten auf einem Bild** (Tag/Nacht, andere Wände; bisher E-32): Das Bild liegt im Ordner der Karte,
  mit der es geladen wurde. „Neue Karte aus diesem Bild“ legt einen eigenen Kartenordner an, dessen Stockwerk per
  Id auf das Bild der Ursprungskarte verweist (`"media": { "map": "<id>", "file": "eg.ground.webp" }`) – kein
  Duplikat. Der Export nimmt das Bild mit. Wird die Ursprungskarte gelöscht, wandert das Bild vorher in den Ordner
  der nächsten Karte, die es benutzt.
- Duplizieren, Papierkorb und Export sind „den Ordner kopieren/verschieben/packen“ – die Sonderregeln für
  `.data`-Ordner entfallen.

### 4.2 Assets – `assets/`

Unterarten (Vorschlag): `objects/` (Möbel, Natur, Behälter, Lichtquellen …), `buildings/` (Häuser mit
Innenansicht, Kartenteile), `effects/` (animiert).

Einfach – ein Bild genügt:

```
assets/objects/furniture/fass.webp
assets/objects/furniture/fass.webp.dm.json      nur, wenn etwas eingestellt wurde
```

Als Paket – das Asset bringt alles mit:

```
assets/objects/lighting/fackel/
  asset.json
  fackel.webp                  Hauptvariante
  fackel-aus.webp              Variante „aus“
  knistern.ogg                 eigener Klang
```

`asset.json` (Version 6, wie das Sidecar einer Einzeldatei; umgesetzt mit DC-172) ersetzt die Objekt-Datei (E-31) und die Sidecars der Varianten:

```json
{
  "kind": "asset", "schemaVersion": 6, "id": "a-7k2m…", "name": "Fackel",
  "subkind": "lighting", "tags": ["wand"], "environments": ["dungeon"],
  "sizeCells": { "w": 1, "h": 1 },
  "main": "fackel.webp",
  "variants": [
    { "file": "fackel.webp", "name": "Brennend", "id": "l-4f9q…" },
    { "file": "fackel-aus.webp", "name": "Aus", "id": "l-8d2x…", "light": null, "sound": null }
  ],
  "anchor": { "x": 0.5, "y": 0.5, "wallSnap": true },
  "light": {
    "x": 0.5, "y": 0.5, "brightFt": 20, "dimFt": 40, "color": "#ffb060",
    "animation": { "kind": "flicker", "strength": 0.4, "speed": 1 }
  },
  "sound": { "file": "knistern.ogg", "radiusFt": 15, "volume": 0.5, "fade": true }
}
```

- **Licht:** heller und dämmriger Radius, Farbe, Lage im Asset; `animation.kind` = `steady` (durchgehend),
  `flicker` (flackern), `pulse` (pulsieren), `candle` (Kerze: sanft und langsam), `strobe` (Blitz: kurze helle
  Stöße in Abständen), `shift` (Farbwechsel zwischen `color` und `animation.color2`); `strength` und `speed`
  stellen jede Art ein. Ersetzt das heutige `flicker: 0–1`. Dieselben Arten gelten für Lichtquellen der Karte.
- **Klang:** eine eigene Datei im Paket (`file`) oder ein Verweis in die Klangbibliothek (`sound`, per Id wie jeder
  Klangverweis, E-107). „Eigene Klangdatei …“ im Asset-Editor kopiert eine Datei in den Ordner; ein einzelnes Asset
  wird dafür zum Paket.
- **Varianten** erben alles vom Asset und überschreiben einzelne Felder (`null` = „hat keins“). Überschreiben
  können sie Tags, Maske, Licht, Anker, Tür, Innenansicht, Effekt, Klang und Tönung; Art, Unterart, Größe,
  Umgebungen, Sammlungen und Favorit gelten für alle.
- **Hauptvariante:** Ihre Werte sind die des Assets (oben in der Datei). Eine Änderung an ihr gilt für die anderen
  Varianten, soweit sie das Feld nicht selbst festlegen; eine andere Hauptvariante zu wählen ändert keine Variante.
- **Ids:** Jede Variante hat ihre eigene Id (`variants[].id`), Platzierungen verweisen per Id auf sie (E-107); das
  Paket hat eine eigene (`id`). Eine Innenansicht im Paket steht mit ihrem Dateinamen da.
- **Entstehen und Auflösen:** „Variante hinzufügen“ an einem einzelnen Asset legt daneben den Ordner an, verschiebt
  beide Dateien hinein und übernimmt ihre Sidecars (samt Ids) in `asset.json`; die Sidecars entfallen. Herausnehmen
  legt die Datei neben den Ordner, wieder mit eigenem Sidecar; bleibt nur eine Variante und sonst keine Datei,
  wird das Paket wieder eine Einzeldatei. Variantengruppen eines Pack-Imports werden gleich zu Paketen.
- Verschieben im Vault verschiebt das ganze Paket. Im Ordner liegende Dateien, die keine Variante sind, zählen als
  eigene Dateien des Pakets (Klang); die App listet sie nicht einzeln.
- Deckungsmaske, Tür, Innenansicht, Effekt-Verhalten und Tönung bleiben, wie sie sind.

**Je Platzierung anpassbar – Licht und Klang:** Eine Platzierung auf der Karte bekommt `overrides` – nur die
Felder von `light` und `sound`, die an dieser Stelle abweichen (Maske, Tür, Effekt-Verhalten, Tönung und Größe
bleiben Sache des Assets). So stellt man in den Asset-Einstellungen auf der Karte Radius, Farbe, Lichtart oder Lautstärke
für *diese* Fackel um, ohne das Asset der Bibliothek zu ändern:

```json
{ "id": "p-…", "assetPath": { "id": "l-4f9q…", "path": "library/assets/objects/lighting/fackel/fackel.webp" }, "x": 420, "y": 310, "rotation": 90,
  "overrides": { "light": { "brightFt": 10, "dimFt": 20, "animation": { "kind": "pulse" } } } }
```

Ob Licht, Klang und Effekt einer Platzierung gerade an sind, bleibt Zustand der Szene (wie heute).

### 4.3 Klänge – `audio/`

```
audio/
  ambient/   hoehlenwind.ogg, taverne.ogg       Schleifen (Karten, Szenen, Soundboard)
  music/     …
  sfx/       tuer-knarrt.ogg                    einmalige Geräusche (Pads, Assets)
```

Einzeldateien; `<datei>.dm.json` nur für Name, Tags, Standard-Lautstärke. Eigene oberste Ebene statt unter
`assets/`, weil Klänge von Karten, Szenen, Assets und Soundboard benutzt und nie selbst platziert werden
(Entscheidung L-4).

### 4.4 Texturen – `textures/`

```
textures/
  terrain/     temperate/ desert/ swamp/ winter/ dungeon/        Biome
  patterns/    floors/ water/ roofs/ cliff-faces/
  walls/       stone/ wood/ brick/ natural/ fences/
  openings/    doors/ windows/ gates/ rubble/
  paths/       roads/ trails/ cliffs/ stairs/ bridges/ rivers/
  materials/   shores/ decals/
```

- Erste Ebene wie heute (E-102), zweite Ebene neu als **Unterart**: Das Werkzeug-Panel filtert danach (das
  Pfad-Werkzeug zeigt „Klippen“, „Treppen“ …). Eine Unterart kann eine Spielwirkung vorschlagen (`cliffs`: Klippe,
  blockiert Sicht von unten).
- Varianten bleiben `name.1.webp`, `name.2.webp`.
- Hier liegen die **eigenen** Texturen des DM. Das Grundset und fremde Sammlungen bleiben Packs (§4.7).
- Karten verweisen auf eigene Texturen per Id (§5; die Id im Sidecar der Datei, DC-173), auf Pack-Texturen weiter mit
  `pack:<Pack>/<Pfad>`.

### 4.5 Kreaturen – `creatures/`

```
creatures/
  monsters/undead/ghul/
    creature.json            Werteblock (wie heute, Rolle monster oder npc)
    token.webp               Token-Bild
    portrait.webp            optional, zum Zeigen auf dem TV
  npcs/vhal/wirtin-mara/ …
```

### 4.6 Spieler – `players/`

```
players/
  anna/
    player.json              { "kind": "player", "id": "pl-…", "name": "Anna" }
    thorin/
      character.json         Werteblock (Rolle pc)
      token.webp
    lyra/ …
```

- Spieler gibt es einmal für alle Kampagnen. Die Kampagne hält nur noch: welche Spieler mitspielen, welcher
  Charakter je Spieler, wer heute anwesend ist.
- Charakter und Kreatur teilen das Werteblock-Format; getrennt sind Ordner, Hauptdatei und Katalog.

### 4.7 Packs – `packs/`

- **Ein Pack ist eine Bibliothek im Kleinen:** Ein eigenes Pack hat denselben Aufbau (`textures/…`, `assets/…`,
  `audio/…`, `creatures/…`, `maps/…`) plus `pack.json`. Was im Pack liegt, erscheint in der App beim jeweiligen
  Typ, mit dem Pack als Herkunft.
- **Fremde Packs** (Forgotten Adventures) behalten ihre Ordnung; `pack.json` ordnet per Regeln zu (wie heute,
  erweitert um Unterart: `{ "folder": "**/Cliffs/**", "art": "paths", "subkind": "cliffs" }`).
- Packs werden nur gelesen. **Ein Pack-Asset anpassen** (einer Fackel aus einem fremden Pack Licht geben): Das Bild
  bleibt im Pack; die Einstellungen liegen als `asset.json` in der eigenen Bibliothek und verweisen auf das
  Pack-Bild (`"main": "pack:<Pack>/<Pfad>"`). Kein Duplikat, Pack-Updates bleiben möglich; fehlt das Pack auf einem
  Gerät, zeigt das Asset den Platzhalter. (Umgesetzt mit DC-173: „Anpassen …“ im Vault; Varianten eines Pakets dürfen Pack-Bilder sein,
  `"file": "pack:<Pack>/<Pfad>"`.) Packs außerhalb des Wurzelordners („Paket hinzufügen“) bleiben wie in
  E-102.
- Das **Grundset** bleibt ein Pack, bekommt aber den neuen Aufbau (`packs/Grundset/textures/terrain/…`).
- **Eigenes weitergeben:** „Als Pack exportieren“ kopiert die gewählten Dinge mit ihren Ordnern in ein neues Pack.

### 4.8 Handouts – `handouts/`

Bilder und Texte für die Spieler, als Einzeldateien; heute eine Asset-Art, aber nie platziert.

## 5. Verweise: Id statt Pfad

Heute verweisen Karten und Szenen auf **Pfade** (`library/fass.webp`). Mit Unterordnern, die der DM umsortiert,
bricht das bei jedem Verschieben. Entschieden (E-106, Einzelheiten E-107 in `docs/TASKS.md`: Umfang, doppelte Ids,
Fehlendes mit Zuordnen-Dialog, Verschieben in Katalog und Vault):

- Jedes Ding nach Regel 1 trägt eine feste **Id** in seiner Hauptdatei (wie Kreaturen seit DC-096).
- Einzeldateien (Regel 2) bekommen ihre Id im Sidecar, sobald zum ersten Mal auf sie verwiesen wird.
- Ein Verweis speichert **Id und zuletzt bekannten Pfad**: `{ "id": "a-7k2m…", "path": "assets/objects/lighting/fackel" }`.
  Die App sucht über die Id (Index im Datenordner der App) und nimmt den Pfad als Rückfall und für Menschen lesbar.
- Verschieben und Umbenennen im Finder kostet dann nichts. Fehlt ein Ding ganz: Platzhalter und Hinweis (wie bei
  fehlenden Packs).
- Pack-Inhalte bleiben bei `pack:<Pack>/<Pfad>` – Packs ändern ihre Ordnung nicht.

## 6. Hinzufügen, anpassen, exportieren

| Tun | Im Dateisystem | In der App |
|---|---|---|
| Bild als Asset | in `assets/<unterart>/…` legen | ziehen; die App fragt nur nach der Unterart |
| Fackel mit Licht und Klang | Ordner mit `asset.json` | im Asset-Editor Licht und Klang setzen; die App legt den Ordner an |
| Textur | in `textures/<art>/<unterart>/` legen | ziehen auf das Werkzeug-Panel |
| Karte | – | „Neue Karte“ / Bild importieren legt den Ordner an |
| Umsortieren | Ordner verschieben | ziehen im Katalog (verschiebt den Ordner) |
| Karte exportieren | – | Ordner als `.zip`, dazu die benutzten Assets, Texturen, Klänge |
| Asset, Kreatur, Charakter exportieren | Ordner kopieren | „Exportieren“ (`.zip` des Ordners) |
| Sammlung weitergeben | – | „Als Pack exportieren“ |

Der Kampagnen-Export bleibt, nimmt aber Ordner statt einzelner Dateien mit.

## 7. Sicherheit

- Alle Zugriffe bleiben im Wurzelordner; das Asset-Protokoll liefert weiter nur die Bibliothek.
- Neu (DM-Freigabe Sicherheit, 2026-12-01): das Protokoll liefert **nur Medien** (Bilder, Videos, Klänge), nie
  `.json` – und nichts aus `creatures/` und `players/` außer Token- und Porträtbildern. Werteblöcke und
  Kartendateien erreichen so nie ein Fenster über das Protokoll.
- Die TV-Projektion ändert sich nicht.

## 8. Was im Code betroffen ist

| Bereich | Dateien | Umfang |
|---|---|---|
| Bibliothek lesen (rekursiv, Index) | `electron/library.ts`, `src/app/vault.ts`, `src/app/library.ts` | groß |
| Karten als Ordner | `electron/mapData.ts`, `src/app/mapPicture.ts`, `terrainFiles.ts`, `core/mapCatalog.ts`, `core/mapCopy.ts` | mittel, wird einfacher |
| Verweise per Id | `core/sidecar.ts`, `core/placement.ts`, `core/persistence.ts`, `src/app/campaign.ts` | groß |
| Asset-Paket, Licht-Animation, `overrides` | `core/sidecar.ts`, `core/assets.ts`, `panels/AssetEditor.tsx`, Renderer (Glows) | mittel |
| Kreaturen und Spieler | `src/app/campaign.ts`, `core/party.ts`, `panels/PartyPanel.tsx` | mittel |
| Texturen mit Unterart, Packs im neuen Aufbau | `core/packs.ts`, `electron/packs.ts`, `src/app/textureLibrary.ts`, Grundset | mittel |
| Export und Import | `electron/archive.ts` | mittel, wird einfacher |
| Asset-Protokoll | `electron/rootFolder.ts` | klein |

## 9. Reihenfolge

Vorher (DM 2026-12-01): die Fehler aus der Code-Einschätzung und der träge Muster-Pinsel (DC-165 – DC-168); der
Karteneditor (E-102) pausiert bis nach Stufe 2.

1. **Gerüst und Karten:** oberste Ordner, Karten als Ordner, eine Kartenform (Version 23).
2. **Verweise per Id** mit Index; Verschieben im Katalog.
3. **Kreaturen und Spieler** getrennt, als Ordner.
4. **Asset-Pakete:** `asset.json` Version 6, Licht-Animation, Klang im Paket, `overrides` je Platzierung.
5. **Texturen:** eigene Texturen in `textures/`, Unterarten, Grundset und Pack-Regeln im neuen Aufbau.
6. **Export** je Ding und „Als Pack exportieren“.

Jede Stufe ist für sich nutzbar. Stufe 1 und 2 sind die Grundlage für alles Weitere.

## 10. Entscheidungen (DM, Interview 2026-12-01)

| Nr. | Frage | Entschieden |
|---|---|---|
| L-1 | Ablageform | **Gemischt:** Ordner mit Hauptdatei = Ding, einfache Dinge als Einzeldatei (Regeln 1 und 2). |
| L-2 | Verweise | **Id mit Pfad als Rückfall** (§5). |
| L-3 | Bildkarten | Bild im Kartenordner; **weitere Karten auf demselben Bild verweisen per Id auf die Ursprungskarte** (§4.1). |
| L-4 | Klänge | Eigene oberste Ebene `audio/`. |
| L-5 | Spieler | Global in `library/players/`; die Kampagne verweist nur (wer mitspielt, welcher Charakter, wer anwesend ist). Ein Charakter hat in allen Kampagnen denselben Stand. |
| L-6 | Packs | Eigene Packs und das Grundset im Aufbau der Bibliothek; fremde Packs behalten ihre Ordnung (Regeln). |
| L-7 | Asset-Protokoll | Nur Medien, mit Ordnerregel für `creatures/` und `players/` (§7). |
| L-8 | Ordnernamen | Englisch und fest für die obersten zwei Ebenen, in der App übersetzt. |
| L-9 | Unterarten | Vorschlagsliste aus §4 (von der App angelegt und übersetzt) plus eigene Ordner. |
| L-10 | Lichtarten | Durchgehend, Flackern, Pulsieren, Kerze, Blitz, Farbwechsel (§4.2). |
| L-11 | Je Platzierung anpassbar | Licht und Klang (§4.2). |
| L-12 | Pack-Asset anpassen | Einstellungen in der eigenen Bibliothek, das Bild bleibt im Pack (§4.7). |
| L-13 | Reihenfolge | Erst die Fehler und der Muster-Pinsel, dann die Bibliothek Stufe 1 und 2; der Karteneditor pausiert solange. |
