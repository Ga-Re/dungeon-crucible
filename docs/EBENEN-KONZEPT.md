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
