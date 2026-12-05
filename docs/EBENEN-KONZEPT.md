# Konzept: Ebenen, Höhen und Geschosse

Stand: 2026-12-03 · vom DM entschieden (E-112: alle sechs Punkte wie empfohlen) · umgesetzt: Ebenen-Eigenschaften
(DC-198) und Durchblick (DC-199); offen: Decken (DC-200), Gebäudegeschosse (DC-201), TV folgt der Gruppe (DC-202)

## 1. Ausgangslage

Heute (E-109, DC-160) ist ein Stockwerk eine vollständige eigene Karte im selben Kartenordner: eigener
Untergrund, eigene Wände, Gebäude, Höhle, Bereiche, Lichter, eigener Startnebel. Stockwerke haben nur eine
**Reihenfolge** (von unten nach oben), keine Höhe und keine eigenen Einstellungen. Verbunden sind sie über

- **Löcher**: wo oben nichts gebaut ist, zeigt der TV das Stockwerk darunter,
- **Übergänge**: ein Punktpaar, über das eine Figur das Stockwerk wechselt,
- **„Darunter zeigen“**: das Stockwerk darunter gedämpft im DM-Fenster,
- **TV-Stockwerk** je Szene.

Was daran unintuitiv ist (Rückmeldung des DM):

1. Eine **Klippe** im Erdgeschoss trennt zwei Höhen, aber beide liegen auf demselben Stockwerk. In die Klippe
   lässt sich keine Höhle graben, weil „unter dem Oberen“ nichts existiert.
2. Ein **Untergeschoss** ist von oben nur dort zu sehen, wo oben zufällig nichts gebaut ist. Einen gewollten
   **Ausschnitt** („hier sieht man hinunter“) kann man nicht zeichnen.
3. Ein **Gebäude** mit Keller, 1. OG, 2. OG ist kein zusammenhängendes Ding: jedes Geschoss ist ein
   unverbundenes Gebäude auf einem anderen Stockwerk.
4. Stockwerke haben **keine eigenen Eigenschaften** (Licht, Nebel, Höhe).

## 2. Leitidee

Drei Begriffe, die sich an dem orientieren, was der DM baut, nicht an der Datei:

| Begriff | Was es ist | Beispiel |
|---|---|---|
| **Ebene** | eine Höhenlage der ganzen Karte, mit Höhe und eigenen Einstellungen | Keller (−10 ft), Boden (0 ft), Plateau (+20 ft) |
| **Durchblick** | eine gezeichnete Fläche, durch die man von einer Ebene auf die darunter sieht | Schacht, Grube, Balkon, Innenhof |
| **Geschoss** | der Teil eines Gebäudes auf einer Ebene; alle Geschosse eines Gebäudes gehören zusammen | Turm: Keller, EG, 1. OG, 2. OG |

Dazu eine vierte Sache, die das Klippen-Problem löst:

| Begriff | Was es ist | Beispiel |
|---|---|---|
| **Decke** | ein Stück einer Ebene, das wie ein Dach über der Ebene darunter liegt und sich für Spieler darunter ausblendet | Plateau über einer Höhle, Brücke, Felsüberhang |

## 3. Ebenen mit Eigenschaften

Jede Ebene bekommt ein Eigenschaften-Feld (im Browser anklickbar, wie jedes andere Element):

- **Name** und **Höhe** in Fuß (für Reihenfolge, Schatten und Sicht nach unten)
- **Art**: Freiland / Innen / Untergrund – setzt sinnvolle Vorgaben für die nächsten drei Punkte
- **Umgebungslicht**: hell oder dunkel (heute kartenweit)
- **Nebel-Biom und Stärke** (heute kartenweit oder je Bereich)
- **Füllung**: womit die Ebene beginnt – offen (nichts), Untergrund, oder Fels überall (Höhlenebene)
- **Sonne wirft Schatten**: ja/nein (im Untergrund nein)

Die Kartenwerte bleiben die Vorgabe; eine Ebene überschreibt nur, was sie anders haben will.

**Bedienung:** Die Ebenenleiste wandert aus dem Panel an den Kartenrand, immer sichtbar, mit Vorschaubild
je Ebene. Bild-auf/Bild-ab wechselt. „Darunter zeigen“ wird ein Regler in beide Richtungen
(„Nachbarn zeigen“: darunter und darüber, Stärke einstellbar).

## 4. Durchblick: der gewollte Ausschnitt

Ein neues Werkzeug „Durchblick“ zeichnet auf der oberen Ebene eine Fläche (Rechteck, Ellipse, frei, Pinsel –
wie die anderen Flächenwerkzeuge). Innerhalb der Fläche:

- wird die obere Ebene nicht gezeichnet, die Ebene darunter scheint durch,
- wird die untere Ebene nach **Tiefe abgedunkelt** (aus dem Höhenunterschied), damit „unten“ lesbar ist,
- bekommt der Rand wahlweise einen **Randstreifen** (Klippenkante, Mauerkrone, Geländer) und einen Schatten
  nach unten,
- sehen Figuren oben hinunter (mit ihrer Sicht), Figuren unten sind dort für oben sichtbar.

Der Durchblick ersetzt die heutige Regel „wo nichts gebaut ist, sieht man hinunter“ nicht zwingend. Zwei
Wege, siehe Entscheidung 1.

Mehrere Ebenen tief funktioniert von selbst: ein Durchblick auf Ebene 2 und einer auf Ebene 1 an derselben
Stelle zeigen Ebene 0 – das Bild „Karte mit drei Lagen“.

**Assistent:** „Untergeschoss anlegen“ legt die Ebene darunter mit Füllung Fels an und fragt, ob an der
aktuellen Auswahl gleich ein Durchblick mit Übergang (Treppe/Leiter) entstehen soll.

## 5. Decken: Höhle unter der Klippe

Das Klippen-Problem entsteht, weil das Obere und das Untere dieselbe Ebene sind. Lösung:

- Eine **Höhenstufe** ist eine Fläche, die auf der Ebene darüber liegt. Das Klippenwerkzeug bekommt den
  Schalter „als Höhenstufe“: die geschlossene oder an den Kartenrand geführte Klippenlinie erzeugt die Fläche
  auf der Ebene darüber (die Ebene wird bei Bedarf angelegt, Höhe = Klippenhöhe) und malt dort den
  Untergrund weiter.
- Diese Fläche ist eine **Decke**: unten liegt darunter standardmäßig **Fels**. Dort kann der DM mit dem
  Höhlenwerkzeug hineingraben – die Höhle liegt auf der unteren Ebene, unter dem Plateau.
- Für den DM ist die Decke beim Bearbeiten der unteren Ebene durchscheinend (wie Dächer heute: aus /
  durchscheinend / voll).
- Auf dem TV verhält sie sich wie ein Dach: sie deckt die Höhle zu, bis eine Spielerfigur darunter steht;
  dann blendet sie sich aus und die Höhle ist zu sehen. Das nutzt die vorhandene Dachlogik.

So bleibt die Klippe das, was der DM zeichnet, und „oben“ ist trotzdem eine echte Ebene, auf der Figuren
stehen, Gebäude gebaut und Durchblicke gezeichnet werden können.

## 6. Gebäude mit Geschossen

Ein Gebäude wird zu einem Ding über mehrere Ebenen:

- In den Eigenschaften des Gebäudes steht eine **Geschossliste** (Keller, EG, 1. OG …). „Geschoss darüber“
  und „Geschoss darunter“ übernehmen den Umriss und die Wandart; jedes Geschoss kann danach abweichen.
- Jedes Geschoss liegt auf einer Ebene (über die Höhe zugeordnet; fehlt die Ebene, wird sie angelegt). In
  der Datei ist es ein Gebäude-Eintrag auf dieser Ebene mit einem gemeinsamen Kennzeichen.
- **Gebäude-Fokus:** Doppelklick auf ein Gebäude zeigt in der Ebenenleiste nur seine Geschosse; alles
  außerhalb wird gedämpft. Esc verlässt den Fokus.
- **Treppen** sind ein Bauteil des Gebäudes: eine Treppe auf einem Geschoss legt den Übergang zum Geschoss
  darüber oder darunter samt Gegenstück selbst an.
- Das **Dach** gehört zum obersten Geschoss. Obergeschosse wirken für die Ebene darunter wie eine Decke
  (blenden aus, wenn eine Spielerfigur darin steht).
- Räume (DC-190) entstehen je Geschoss und heißen nach dem Geschoss („1. OG – Raum 2“).

## 7. Was sich für den TV ändert

- Die Ebene der Gruppe bestimmt, was gezeigt wird (heute: von Hand je Szene). Neu: „TV folgt der Gruppe“
  als Vorgabe; steht die Gruppe auf mehreren Ebenen, gilt die Ebene der Mehrheit oder die von Hand gewählte.
- Durchblicke zeigen die Ebene darunter mit Tiefenabdunklung.
- Decken und Obergeschosse blenden wie Dächer aus.
- An der Regel „der TV sieht nie Verborgenes“ ändert sich nichts: alles läuft weiter über die Projektion.

## 7a. Abgleich mit dem Beispiel des DM (Karte in drei Lagen)

Der DM hat eine gekaufte Karte mit drei Lagen als Vorbild gezeigt (nicht im Repository: lizenziert). So
entstünde sie mit diesem Konzept:

| Lage im Beispiel | Im Konzept |
|---|---|
| **Oberfläche:** Schneefeld mit Klippenlinien, dahinter das höhere Plateau; ein großes Loch, durch das man einen Eissee sieht | Ebene „Boden“ (0 ft) mit dem tiefen Gelände, darüber die **Höhenstufe** „Plateau“ aus der Klippenlinie. Das Loch ist ein **Durchblick** im Plateau, mit Randstreifen und Tiefenabdunklung. |
| **Mittlere Lage:** dasselbe tiefe Gelände vorn, aber statt des Plateaus sieht man die Höhle darunter mit ihrem Eingang in der Klippe und dem Eissee | Dieselbe Ebene „Boden“: das Plateau ist eine **Decke** und ausgeblendet. Die Höhle ist mit dem Höhlenwerkzeug in den Fels unter dem Plateau gegraben; der Eingang liegt an der Klippenlinie. Kein eigenes Stockwerk nötig. |
| **Untere Lage:** eine tiefere, geschlossene Höhle | Ebene „Untergrund“ (z. B. −20 ft) mit Füllung Fels, verbunden über Übergänge (Leiter, Schacht) und, wo gewünscht, einen Durchblick. |

Wichtig am Beispiel: Oberfläche und mittlere Lage sind **dieselbe Ebene**, einmal mit und einmal ohne
Decke. Genau das macht Abschnitt 5 – der DM zeichnet eine Karte und schaltet die Decke, statt zwei Lagen
deckungsgleich zu pflegen. Am TV blendet sich das Plateau von selbst aus, sobald eine Spielerfigur die
Höhle betritt.

Für diesen Anwendungsfall reichen also die Bausteine Durchblick und Decke; Gebäudegeschosse sind davon
unabhängig.

## 8. Daten und Aufwand

| Baustein | Datei | Aufwand | Abhängig von |
|---|---|---|---|
| Ebenen-Eigenschaften, Leiste am Kartenrand, Nachbarn zeigen | neue optionale Felder je Stockwerk | klein | – |
| Durchblick-Werkzeug mit Tiefenabdunklung und Rand | neue Liste je Stockwerk | mittel | Ebenenhöhe |
| Gebäude-Geschosse, Fokus, Treppen | Kennzeichen am Gebäude, Treppen-Bauteil | mittel bis groß | Ebenenhöhe |
| Decken und Höhenstufen aus Klippen | Kennzeichen an Flächen der oberen Ebene | groß | Durchblick, Dachlogik |
| TV folgt der Gruppe | Feld in der Szene | klein | – |

Alles sind zusätzliche, optionale Felder; bestehende Karten bleiben lesbar. Empfohlene Reihenfolge wie in
der Tabelle: zuerst das, was sofort Orientierung bringt, zuletzt die Decken, weil sie auf dem Durchblick und
der Dachlogik aufbauen.

## 9. Entscheidungen für den DM

1. **Sicht nach unten:** (a) nur noch durch gezeichnete Durchblicke – klar und vorhersehbar, bestehende Karten
   bekommen ihre heutigen Löcher einmalig als Durchblicke; (b) wie heute überall, wo nichts gebaut ist, und
   Durchblicke zusätzlich. *Empfehlung: (a).*
2. **Höhe:** (a) jede Ebene hat eine Höhe in Fuß; (b) nur Reihenfolge wie heute, Tiefenabdunklung in festen
   Stufen. *Empfehlung: (a), mit sinnvollen Vorgaben (10 ft je Ebene).*
3. **Gebäudegeschosse:** (a) an Kartenebenen gebunden wie beschrieben; (b) eigene, von den Ebenen
   unabhängige Geschosse nur innerhalb des Gebäudes. *Empfehlung: (a) – Figuren, Sicht und TV kennen dann
   nur ein System.*
4. **Klippen:** (a) Höhenstufe als echte Ebene mit Decke wie beschrieben; (b) Klippe bleibt eine Linie, und
   die Höhle darunter wird über einen Durchblick „von der Seite“ gelöst (einfacher, aber oben kann dann
   nichts stehen). *Empfehlung: (a).*
5. **TV-Ebene:** folgt der Gruppe als Vorgabe, oder weiter nur von Hand? *Empfehlung: folgt der Gruppe,
   von Hand überschreibbar.*
6. **Womit anfangen?** *Empfehlung: Ebenen-Eigenschaften und Leiste, dann der Durchblick.*

## 10. Neufassung: Gelände in Stufen (DM 2026-12-04, E-113)

Durchblick, Decke und „Als Höhenstufe“ (§4, §5) haben sich als nicht eingängig erwiesen: man musste auf zwei
Ebenen von Hand Passendes zeichnen. Sie werden durch **ein** Modell ersetzt.

### 10.1 Leitidee

Jede Stelle der Karte hat eine Höhe in Stufen; jede Stufe ist eine Ebene. Gespeichert wird je Ebene nur,
**wo sie Boden hat** (das Erdgeschoss: überall, außer wo vertieft wurde; jede andere Ebene: nur wo erhoben
wurde) und **wo unter ihrem Boden ausgehöhlt ist**. Alles andere ergibt sich:

- Wo die gezeigte Ebene keinen Boden hat, scheint abgedunkelt die Ebene darunter durch (früher: Durchblick).
- Wo die Ebene darüber Boden hat, liegt sie als Masse auf der gezeigten Ebene: ihre Oberfläche, mit Kante und
  Schatten (früher: Decke). Unter ihr ist **Masse** – keine Figur, keine Sicht –, außer wo ausgehöhlt wurde.
- Die Kante gehört zum Boden der oberen Ebene und folgt ihm, wenn er sich ändert.

### 10.2 Werkzeuge (Ribbon GELÄNDE, Gruppe „Höhe“)

| Werkzeug | Wirkung |
|---|---|
| **Erhebung** | Die gezeichnete Fläche liegt eine Stufe höher als die Stelle, an der man ansetzt. Fehlt die Ebene, wird sie angelegt. |
| **Vertiefung** | Die Fläche liegt eine Stufe tiefer als die Stelle, an der man ansetzt: auf einem Plateau nimmt sie es weg, auf der untersten Ebene entsteht eine Ebene darunter. |
| **Aushöhlen** (= Höhlenwerkzeug, DM 2026-12-04) | Macht auf der gezeigten Ebene in der Masse unter dem Boden der Ebene darüber einen begehbaren Hohlraum. |

Regeln:

- **Es zählt der Startpunkt** (dort, wo man ansetzt, die oberste Ebene mit Boden, höchstens die gezeigte): die
  ganze Form kommt auf diese Stufe plus bzw. minus eins; was schon dort liegt, verschmilzt.
- Man **bleibt auf der gezeigten Ebene**; wechselt man, ist die Erhebung dort schon da und bearbeitbar.
- **Aushöhlen** wirkt nur, wo Masse ist. Ein Hohlraum hat Boden, ringsum Wand (sperrt die Sicht) und die Ebene
  darüber als Decke; wo er den Rand der Erhebung erreicht, ist er offen. Am TV ist er zu, bis eine Spielerfigur
  darin steht (Dachlogik).
- **Ebenen von Hand** bleiben: eine Ebene, die in der Ebenen-Leiste **unter** der untersten angelegt wird, liegt
  ganz unter dem Boden der Ebene darüber – sie ist Masse und wird ausgehöhlt (Untergeschoss, Dungeon). Eine von
  Hand **darüber** angelegte Ebene ist leer (Luft), bis man auf sie erhebt.
- Auf der oberen Ebene zeigt eine gestrichelte Linie, wo darunter Hohlräume liegen.

### 10.3 Werkzeug-Panel und Eigenschaften

- **Erhebung / Vertiefung:** Form (Rechteck, Kreis, Freiform, Pinsel mit Größe), Alt kehrt um; Anzeige des Ziels
  („Hebt auf: Ebene 1 · 10 ft“), Stufenhöhe für eine neue Ebene; Rand (Klippe, Mauer, Böschung, ohne; Textur);
  Oberfläche (wie der Boden darunter, oder Textur).
- **Aushöhlen:** Form wie oben, Alt schüttet zu; Boden-Textur, Wand-Aussehen.
  Umgesetzt mit dem vorhandenen Höhlenwerkzeug (DC-205): Schalter „Graben / Auffüllen“, Fels „Unter der Ebene
  darüber“; Mauern in der Höhle zeichnet man mit dem Wand- oder Gebäudewerkzeug, der Fels schließt ruhig an.
- **Eigenschaften** einer gewählten Erhebung: Punkte, Rand, Oberfläche, „Darunter: massiv / frei“ (Brücke, Steg,
  Balkon). Vorgabe: massiv.
- **Browser:** je Ebene „Erhebungen“ und „Hohlräume“ mit Auge und Schloss.

### 10.4 Datei und TV

Kartendatei Version 30: je Ebene `land` (Stücke mit Boden; fehlt das Feld = überall, leere Liste = nirgends;
Gebäude zählen als Boden) und später `hollows`; `cutouts` und Dächer mit `ceiling` in der Datei entfallen. Vor
der ersten Veröffentlichung gibt es keine Migration (E-103). Der TV bekommt weiterhin nur die Projektion: der
Rahmen bleibt, wie er ist – `map.cutouts` trägt, wo die gezeigte Ebene keinen Boden hat, und die Decken kommen
als Dächer; beides wird jetzt aus `land` berechnet statt gezeichnet.

Eine neue Ebene übernimmt die Bodentexturen der gezeigten Ebene; jede gebaute Ebene zeigt ihre erste Textur
überall, wo sie Boden hat. Eine eigene Oberfläche (`fill`) lässt sich je Erhebung in den Eigenschaften wählen.

### 10.5 Reihenfolge

1. Modell, Erhebung und Vertiefung, Sicht nach unten und oben daraus.
2. Aushöhlen: Masse, Wand, Decke, Untergeschoss von Hand.
3. Rand-Aussehen und Aufgänge (Rampe, Treppe, Leiter an einer Kante). Rand umgesetzt (DC-206, DM 2026-12-04): je
   Erhebung Art, Streifen, Breite; Sicht wie eine Klippe. Aufgänge und „Darunter frei“ folgen als eigene Schritte.
4. Gebäudegeschosse auf dasselbe Modell.

## 11. Draufsicht über alle Ebenen (DM 2026-12-04, E-114)

- **Editor:** Die gewählte Ebene ist die Arbeitsebene. Darunter liegende Ebenen scheinen durch, wo sie offen ist;
  der Boden darüber wird nicht gezeichnet – eine Erhebung zeigt sich als Gestein (gewählte Textur, sonst
  schwarz) mit ihrem Randstreifen, aus dem das Höhlen-Werkzeug wegnimmt; die Decke bleibt. Eine Ebene höher zeigt
  sie am selben, rauen Umriss ihren Boden. Erhebung und Vertiefung zeigen sich schon beim Zeichnen so, wie sie
  werden. Eine Vertiefung, auf einer Erhebung angesetzt, nimmt aus ihr heraus. Nach dem Zeichnen bleibt die
  Ansicht auf der Ebene (in den Einstellungen umstellbar).
- **Spiel:** Der TV zeigt die Welt von oben über alle Ebenen. Steht eine Spielerfigur unter Boden, öffnet sich
  örtlich das Stück darüber – wie ein Dach –, über so viele Ebenen, wie über ihr liegen; tritt sie ins Freie,
  schließt es sich. Beispiel (UG, EG, 1. OG, 2. OG): Figur im EG im Freien → alles sichtbar; sie betritt eine
  Höhle im EG → über der Höhle öffnen sich 1. und 2. OG; sie steigt ins UG → dort öffnet sich auch das EG; sie
  steigt in der Höhle ins 1. OG → das 1. OG ist an der Stelle wieder da, das 2. bleibt offen; sie tritt auf das
  Plateau hinaus → alles ist wieder geschlossen.
- **Erkunden:** Um eine geöffnete Höhle bleibt die Oberwelt abgedunkelt sichtbar, soweit sie schon erkundet ist.
  Höhlen müssen erkundet werden. Höheres Gelände zeigt sich nur, wenn die Karte ganz aufgedeckt ist oder es
  gesehen wurde.
- **Nach unten:** Geht eine Öffnung über mehrere Ebenen (offene Mine), sieht man durch sie alles, was in der
  Draufsicht zu sehen wäre und bereits erkundet ist (nicht abgedunkelt).
- **Wer entscheidet:** Der DM entscheidet, welche Ebene der TV zeigt; in seiner eigenen Ansicht blendet er jede
  andere Ebene ein, ohne dass sich der TV ändert. Eine geteilte Gruppe über Ebenen bekommt keine eigene
  Darstellung.
- **Reihenfolge:** DC-208 Editor-Ansicht, DC-209 Draufsicht am TV, DC-210 örtliches Öffnen.

## 12. Nebel und Sicht über Ebenen (DM 2026-12-05, DC-211)

- **Unten erkundet, oben sichtbar:** Was auf einer unteren Ebene aufgedeckt oder erinnert ist und von einer
  Ebene darüber aus zu sehen wäre (dort, wo sie offen ist), gilt auch dort – durch mehrere Ebenen.
- **Vom Erdgeschoss im Freien:** Alle Ebenen darüber werden gezeigt (Dach, Boden über einer Höhle, Plateau),
  nach der Nebel-Logik: alles aufgedeckt → alles sichtbar; sonst das Erkundete, nur Erinnertes abgedunkelt.
  Ein Plateau zeigt sich erst, wenn oben jemand erkundet hat.
- **Von oben nach unten:** Eine Figur auf einem Plateau deckt unten auf, was sie sieht. Die Kante verdeckt den Fuß
  der Klippe: je näher die Figur an der Kante steht, desto näher am Fuß sieht sie; direkt an der Kante senkrecht
  hinab.
- **Von unten nach oben:** Figuren auf einem Plateau sieht man erst, wenn man selbst oben ist – außer sie stehen
  nahe genug an der Kante (dieselbe Sichtlinie umgekehrt). Eigene Spielerfiguren zeigt der TV immer.
- **Unter einer Decke:** Es öffnet sich nur das Stück über der Gruppe; die übrige Oberwelt bleibt abgedunkelt,
  soweit erkundet (§11).
- **Von Hand aufgedeckt:** gilt nur auf der Ebene, auf der der DM aufdeckt – weder nach oben noch nach unten.
- **Häuser unten:** Von oben sieht man das Dach, nicht die Räume.
- **Geteilte Gruppe:** Eine Figur erkundet auch auf einer Ebene, die gerade nicht gezeigt wird; wen sie oben
  sieht, zeigt der TV.
- **Über der Kante:** Eine Figur, die über offener Fläche abgesetzt wird, kann der DM mit einer Nachfrage auf die
  Ebene darunter setzen.
- **Aufgänge:** Rampe, Treppe und Leiter sind ein Stück Kante der Erhebung. Rampe und Treppe öffnen die Sicht,
  eine Leiter nicht; eine Figur darauf wechselt nach Nachfrage die Ebene.
- **Licht:** Ein Licht oben beleuchtet unten, die Kante wirft Schatten wie bei der Sicht.
- **Feuer unten:** Was ein Licht auf einer Ebene darunter beleuchtet, sieht man von oben, wo man hinuntersieht.
- **DM-Ansicht:** Der DM sieht die Figuren aller Ebenen (die der anderen blass); höheres Gelände zeigt sich ihm
  im Spiel wie am TV nur, wo dort erkundet ist.
- **Sturz:** Über die Kante hinunter würfelt die App den Sturzschaden ins Log.
