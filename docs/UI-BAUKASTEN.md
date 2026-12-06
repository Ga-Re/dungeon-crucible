# UI-Baukasten – der Aufbau der Oberfläche zum Wiederverwenden

Diese Beschreibung fasst zusammen, wie die Oberfläche von Dungeon Crucible aufgebaut ist – unabhängig vom
Inhalt der App, sodass sie sich auf andere Desktop-Werkzeuge übertragen lässt (Editor, Verwaltung, Planung).
Vorbild ist die Ergonomie von CAD-Programmen wie Autodesk Fusion 360: eine Arbeitsfläche in der Mitte, Werkzeuge
in einem Ribbon, alles Weitere in andockbaren Panels. Die verbindlichen Regeln für dieses Projekt stehen in
`.claude/skills/ui-design/SKILL.md`; die Werte unten stammen aus `app/src/theme/theme.css` und
`app/src/dock/dock.css`.

## 1. Grundgerüst

Das Fenster ist ein Raster aus vier Zeilen, von oben nach unten:

| Zeile | Höhe | Inhalt |
| --- | --- | --- |
| Titelleiste | 34 px | Marke, Start, Speichern, Export, Rückgängig/Wiederholen, Name des Dokuments mit Speicherstand, Dokument-Tabs, rechts Menü „Fenster“, Statusanzeige, Einstellungen |
| Ribbon | nach Inhalt | links der Arbeitsbereichs-Umschalter, daneben Reiter und darunter Werkzeuggruppen |
| Dock-Bereich | Rest | Arbeitsfläche in der Mitte, Panel-Zonen links, rechts und unten |
| Statusleiste | 22 px | kurze Fakten zum Zustand (Arbeitsbereich, Raster, Verbindung) |

```css
.app { display: grid; grid-template-rows: 34px auto 1fr 22px; height: 100%; }
```

Grundsätze:

- **Die Titelleiste enthält keine Werkzeuge**, nur das, was für das ganze Dokument gilt.
- **Werkzeuge stehen im Ribbon** ihres Arbeitsbereichs, nie in eigenen Werkzeugleisten irgendwo im Fenster.
- **Neue Funktionsbereiche werden Panels**, keine festen Bereiche und keine Überlagerungen der Arbeitsfläche.
- **Über der Arbeitsfläche** liegt nur wenig: ein einklappbarer Hinweis oben links, eine kleine Leiste unten
  mittig (Raster, Einrasten, Auswählen, Verschieben, Einpassen), ein Zustands-Abzeichen nur, solange ein
  besonderer Zustand gilt.

## 2. Arbeitsbereiche und Ribbon

Die App ist in **Arbeitsbereiche** gegliedert (hier: Kartenschmiede, Game-Orchestrator, Asset-Vault,
Kreaturen). Jeder Arbeitsbereich bringt mit:

- seine **Ribbon-Reiter** mit Gruppen von Werkzeugen,
- seine **Standard-Anordnung** der Panels (Mitte, links, rechts, unten, schwebend),
- die Liste der Panels, die er überhaupt anbietet.

Das wird als Daten beschrieben, nicht in Komponenten verstreut (`app/src/app/workspaces.ts`):

```ts
interface Workspace {
  tabs: { label: string; groups: { label: string; buttons: { id: string; icon: string; label: string }[] }[] }[];
  layout: { center: string; left: string[]; right: string[]; bottom: string[]; floating: { id: string; width: number; height: number }[] };
}
```

Aussehen des Ribbons:

- **Umschalter links:** kleines Etikett „ARBEITSBEREICH“ in Großbuchstaben über dem Namen (Kopfschrift, 16 px,
  fett), davor ein 28-px-Symbol auf Akzentfläche; ein Klick öffnet das Menü der Arbeitsbereiche mit Name und
  einer Zeile Beschreibung.
- **Reiter:** Kopfschrift 12,5 px, Großbuchstaben mit Sperrung; der aktive hat eine 2 px starke Akzentlinie unten.
- **Werkzeug:** großer Knopf, 66 px breit – Symbol 26 px oben, darunter eine kurze Beschriftung (10,5 px,
  höchstens zwei Zeilen). Zustände: Überfahren (hellere Fläche), gewählt (blaue Fläche mit 1-px-Rand), aktiv
  geschaltet (Akzentfarbe).
- **Gruppe:** Werkzeuge nebeneinander, darunter mittig die Gruppenbezeichnung (10 px, Großbuchstaben, blass);
  Gruppen trennt eine dünne senkrechte Linie.

## 3. Docking und Panels

- **Mitte:** die Arbeitsfläche (Karte, Katalog, Editor). Sie wird nie von außen verschoben oder in der Größe
  verändert; Einpassen und Zoomen rechnen mit ihrer tatsächlichen Größe.
- **Zonen** links, rechts, unten: Gruppen von Panels als Akkordeon übereinander, mit Trennern zum Ziehen. Eine
  Zone lässt sich auf eine 24 px breite Leiste einklappen; ihre Reiter öffnen das Panel dann als **Flyout** beim
  Überfahren.
- **Schwebende Panels** liegen in echten Fenstern und dürfen auf andere Bildschirme.
- **Panel-Kopf:** 24 px hoch, Titel in Kopfschrift 11 px, Großbuchstaben; rechts Einklappen/Lösen.
- **Panel-Inhalt:** `padding: 8px`, rollt selbst (`overflow: auto`). Abschnitte bekommen eine Überschrift mit
  Linie dahinter (siehe `.sec` unten).
- Die Anordnung merkt sich das Gerät je Arbeitsbereich; ein Menü „Fenster“ blendet Panels ein und aus.

Wichtig für die Umsetzung: Code in einem Panel benutzt immer **sein eigenes Dokument und Fenster**
(`el.ownerDocument`, `.defaultView`) für Ereignisse, Messen und Klicks außerhalb – nie das globale `document`,
sonst bricht es im schwebenden Fenster.

## 4. Wo welche Bedienung hingehört

| Bedarf | Ort |
| --- | --- |
| Werkzeug wählen | Ribbon |
| Zeichnen, Verschieben, Platzieren | direkt auf der Arbeitsfläche |
| Werkzeug mit Einstellungen (Bereich anlegen, Raster einmessen, Platzieren mit Optionen) | kleines **Befehls-Panel** mit OK / Abbrechen: schwebend oben rechts über der Arbeitsfläche oder im Werkzeug-Panel |
| Fakten und einfache Felder des Gewählten | Panel „Eigenschaften“ |
| Gliederung des Dokuments, Auswahl, Sichtbarkeit | Panel „Browser“ (Baum) |
| Einstellungen eines Objekts | Doppelklick oder Kontextmenü im Browser bzw. Katalog |
| Entscheidung mit voller Aufmerksamkeit (Neu, Export, Löschen mit Folgen) | modaler Dialog, mittig |
| Rückfrage zu einer Aktion | möglichst **in der Zeile**, in der die Aktion begann, statt als Dialog |

**Befehls-Panel:** 270 px breit, Kopf mit Titel und Schließen, Körper mit gestapelten Feldern
(Beschriftung über dem Feld, 9 px Abstand), Fuß mit „Abbrechen“ und „OK“ rechts. Enter bestätigt, Esc bricht ab.

**Katalog-Ansichten** (Asset-Vault, Kartenkatalog): Suchfeld und Filter oben fest, darunter ein Raster
gleich großer Karten (quadratisches Bild, darunter eine Namenszeile), links ein Browser mit Arten und Ordnern
samt Zählern, rechts die Eigenschaften der Auswahl. Lange Listen bauen **nur die sichtbaren Karten** auf
(`app/src/core/gridWindow.ts`, `app/src/ui/useGridWindow.ts`).

## 5. Aussehen

### Farben und Schriften als Tokens

Jede Farbe kommt aus einer Variablen; ein Thema ist ein Block, der die Variablen neu setzt
(`data-skin` am `<html>`). Nie Farben, Schriften oder z-Index in Komponenten fest eintragen. Fehlt ein Token,
wird es zuerst in allen Themen angelegt.

```css
:root, :root[data-skin='dark'] {
  --bg: #17191d;        /* Hintergrund hinter allem */
  --shell: #22252a;     /* Titelleiste, Statusleiste, Dialoge */
  --ribbon: #2a2d33;
  --panel: #2b2f35;     /* Panel-Fläche */
  --panel-2: #343840;   /* Knöpfe, Überfahren, Karten */
  --input: #1d2024;     /* Eingabefelder */
  --line: #3e434b;      /* Linien und Ränder */
  --line-soft: #30343a; /* leise Trennlinien */
  --edge: #111316;      /* Kante zwischen den großen Bereichen */
  --canvas: #0e0f11;    /* Arbeitsfläche */
  --overlay: rgba(34, 37, 42, 0.93); /* Schleier unter Text über der Arbeitsfläche */
  --fg: #dadee4; --fg-dim: #9aa2ad; --fg-faint: #69717c;
  --accent: #e2a03c;    /* EIN Akzent: Hauptaktion, aktiv */
  --accent-soft: rgba(226, 160, 60, 0.16);
  --sel: #3f9de2;       /* Fokus und Auswahl */
  --sel-soft: rgba(63, 157, 226, 0.18);
  --ok: #5db776; --warn: #e3b341; --crit: #e2554c; --arcane: #a77bf3;
  --font-ui: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
  --font-head: 'Barlow Semi Condensed', 'Arial Narrow', system-ui, sans-serif;
  --font-mono: 'JetBrains Mono', ui-monospace, Consolas, monospace;
}
```

Dazu gibt es ein helles Thema und ein warmes „Pergament“-Thema mit denselben Namen und anderen Werten. Für
eine andere App genügt es meist, `--accent` (und für das dritte Thema die Flächen) zu ersetzen.

### Regeln

- **Zurückhaltend:** dünne 1-px-Linien statt Kästen und schwerer Schatten; kleine Radien (2–6 px); weiche
  Schatten nur an Schwebendem (Menüs, Flyouts, Dialoge, schwebende Fenster).
- **Ein Akzent** für die Hauptaktion und aktive Zustände; **Blau (`--sel`)** für Fokus und Auswahl. Rot nur für
  Gefährliches, Grün/Gelb nur für Zustand.
- **Schrift:** Grundgröße 12,5 px. `--font-ui` für Beschriftungen und Text; `--font-head` (schmal) für
  Überschriften, Panel-Titel und Gruppenbezeichnungen – klein, Großbuchstaben, gesperrt; `--font-mono` nur für
  Dateinamen, Pfade und Zahlenwerte.
- **Symbole:** ein einziger Satz Strich-Symbole (24×24, Strichstärke 1,6, runde Enden), als Pfade in einer
  Komponente (`app/src/ui/Icon.tsx`); keine Emoji.
- **Lesbarkeit zuerst:** Kontrast nach WCAG AA in jedem Thema; Text über der Arbeitsfläche bekommt einen
  Schleier (`--overlay`).
- **Bewegung:** höchstens 120 ms für die Oberfläche, abgeschaltet bei `prefers-reduced-motion`.

### Ebenen (z-index)

Arbeitsfläche 0 · Leisten 4, Trenner 5, Griffe 6 · Flyouts 15 · schwebende Panels 20 (beim Ziehen 25) ·
Ablage-Anzeiger 30 · modale Dialoge 50 · Arbeitsbereichs-Menü 60 · Menüs und Popover 90. Neue Ebenen ordnen
sich hier ein, statt neue Zahlen zu erfinden.

## 6. Bausteine

| Baustein | Maße und Aussehen |
| --- | --- |
| Knopf `.btn` | 26 px hoch, Fläche `--panel-2`, Rand `--line`, Radius 3 px; `.pri` Akzentfläche mit dunkler Schrift; `.danger` rote Schrift; `.sm` 22 px |
| Symbolknopf `.ab-btn` | 26×26 px, ohne Rand, Fläche erst beim Überfahren; braucht `title` und `aria-label` |
| Eingabefeld | Fläche `--input`, Rand `--line`, Radius 3 px, `padding: 4px 6px`; Fokus: 2 px Umriss in `--sel` |
| Formularzeile `.row` | Raster `110px 1fr`: Beschriftung (blasser, 11,5 px) links, Feld rechts, 6 px Abstand |
| Abschnitt `.sec` | Kopfschrift 11,5 px, Großbuchstaben, blass, dahinter eine Linie bis zum Rand |
| Umschalter `.seg` | verbundene Knöpfe in einem Rahmen; der gewählte mit `--sel-soft` |
| Chip `.chip` | 20 px hoch, Radius 10 px, für Filter und Schlagworte; gewählt mit `--sel`-Rand |
| Baumzeile `.tn` | 23 px hoch, Symbol 14 px, Name, rechts blasse Zahl; gewählt `--sel-soft`; Kinder 14 px eingerückt |
| Karte im Katalog | Rand `--line-soft`, Radius 4 px, Bild quadratisch auf Schachbrett, Namenszeile 11,5 px; gewählt blauer Rand und `--sel-soft` |
| Pille `.pill` | 24 px hoch, runder Rand, farbiger Punkt für den Zustand (grün an, rot gesperrt, grau aus) |
| Hinweis `.hint` | 11 px, `--fg-faint`, Zeilenhöhe 1,45 |
| Dialog | mittig auf halbtransparentem Schwarz, Breite 460 px (breiter nur mit Grund), Fläche `--shell`, Radius 6 px, Überschrift 20 px Kopfschrift, Knöpfe unten rechts |
| Ablageziel | gestrichelter 2-px-Umriss in Akzentfarbe, nach innen versetzt |

## 7. Verhalten

- **Tastatur:** alles mit Tab, Enter/Leertaste und Esc erreichbar und bedienbar; der Fokus ist immer sichtbar.
- **Texte:** keine festen Texte in Komponenten – jede Beschriftung, jeder Tooltip und jedes `aria-label` kommt
  aus Sprachdateien; die Oberfläche folgt der Systemsprache.
- **Dokument-Tabs** in der Titelleiste: jedes geöffnete Dokument ein Reiter mit Symbol für seine Art, Punkt bei
  ungespeicherten Änderungen, Schließen per Kreuz oder Mittelklick; ein Klick wechselt in den passenden
  Arbeitsbereich. Sind es mehr als hineinpassen, schiebt das Mausrad die Leiste (kein Rollbalken).
- **Rückmeldung:** was die App tut, steht in einem Protokoll-Panel in ganzen, handlungsleitenden Sätzen; Fehler
  werden nie verschluckt.
- **Rückgängig** für alles, was das Dokument ändert; ein Verlaufs-Panel zeigt die Schritte.

## 8. Vorgehen bei einer neuen Funktion

1. Bestand ansehen: gibt es das Muster schon (Panel, Befehls-Panel, Katalog, Dialog)?
2. Den Ort bestimmen nach Abschnitt 4 – Ribbon-Reiter welches Arbeitsbereichs, welches Panel in welcher
   Standard-Zone, oder Dialog.
3. Mit Tokens gestalten und in allen Themen prüfen.
4. Tastatur, Texte in allen Sprachen und das Verhalten im schwebenden Fenster prüfen; zum Schluss in der
   laufenden App ansehen.

## 9. Was man in eine andere App mitnimmt

- das Vier-Zeilen-Gerüst und die Regel „Werkzeuge ins Ribbon, Bereiche in Panels“,
- Arbeitsbereiche als Daten (Reiter, Gruppen, Standard-Anordnung),
- den Token-Block mit eigenem Akzent,
- die Bausteine aus Abschnitt 6 und die Ebenen aus Abschnitt 5,
- die Verhaltensregeln aus Abschnitt 7.

Das Docking-System selbst (`app/src/dock/`) ist eigener Code dieses Projekts ohne fremde Abhängigkeit; es lässt
sich übernehmen oder durch eine einfachere feste Aufteilung (Mitte plus einklappbare Seiten) ersetzen, solange
die Regeln oben gelten.
