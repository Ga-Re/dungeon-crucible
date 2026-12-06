# Dungeon Crucible – Abgleich mit Dungeon-Manager und Taskliste

Stand: 2026-11-24, ergänzt 2026-11-27 (E-46 – E-77 und DC-121 – DC-137: prozedurale Kartenschmiede). Grundlage: [Ga-Re/Dungeon-Manager](https://github.com/Ga-Re/Dungeon-Manager) (`docs/SPEC.md`,
`docs/ARCHITECTURE.md`, ADR-0001 bis ADR-0022, `TASKS.md` mit den dort festgehaltenen DM-Entscheidungen bis
2026-11-23) verglichen mit dem Stand von `main` plus Branch `feature/start-screen-map-forge`.

Verweise wie **T-176a** meinen die Task im Dungeon-Manager, **ADR-0012** dessen Entscheidungen. Tasks hier heißen
**DC-…**, Grundsatzentscheidungen **E-…** (Abschnitt 1). In den Abgleich-Tabellen (Abschnitt 2) steht ein Verweis
auf E-…, wo die Entscheidung das Ziel festlegt.

Legende Status: ✓ vorhanden · ◐ teilweise / anders gelöst · ✗ fehlt

---

## 1. Grundsatzentscheidungen (Interview 2026-11-24/25)

Geklärt im Interview mit dem DM (Skill `topic-interviewer`). „Wie DM“ heißt: wie in SPEC/ADRs des Dungeon-Managers.

| Nr. | Thema | Entscheidung | Abweichung von DM |
|---|---|---|---|
| E-1 | Bibliothek | **Globale Bibliothek** `library/` für Karten, Assets und Kreaturen; Kampagnen unter `campaigns/<slug>/` verweisen darauf. **Ein Wurzelordner** mit beiden, beim ersten Start gewählt (Vorschlag: Dokumente/Dungeon Crucible, Hinweis auf Sync per iCloud/Dropbox), in den Einstellungen änderbar. Bibliothek **flach**, geordnet über Tags, Typ und Suche. Löschen einer benutzten Datei: Warnung mit den nutzenden Kampagnen/Szenen, dann Papierkorb; Szenen zeigen einen Platzhalter. **Spielercharaktere global**, die Kampagne führt ihre Spieler und verknüpft deren Figuren. **Keine Migration** der bisherigen Test-Kampagnen. | Bibliothek flach statt Ordner/Packs; SC global + verknüpft statt `characters/` |
| E-2 | Karte vs. Szene | Szene verweist auf die Karte und **überschreibt einzelne Elemente per ID** (Wände, Türen, Bereiche, Lichter); Kartenänderungen erreichen alle Szenen, eine Szene auf dem TV erst nach Bestätigung; verwaiste Overrides werden gemeldet. | – |
| E-3 | Start- vs. Spielzustand | **Getrennt:** Atlas/Kartenschmiede bearbeiten den Startzustand (Nebel, Tokens, Türen, Lichter), der Orchestrator den Spielzustand; „Szene zurücksetzen“. | – |
| E-4 | Szenenstruktur | **Sessions** (geordnete Szenenlisten, eine Szene in mehreren Sessions möglich) und **Unterszenen**; **mehrere Szenen als Tabs** mit eigener Rückgängig-Historie; der TV wechselt nur auf „Szene auf den TV“. | – |
| E-5 | Sprache | Oberfläche folgt der **Systemsprache** (Deutsch oder Englisch). | DM: Deutsch zuerst |
| E-6 | Werkzeuge | **Gemischt:** Zeichnen und Spielen direkt auf der Karte; **Befehls-Panels** (OK/Abbrechen) für Werkzeuge mit Optionen (Bereich anlegen, Raster einmessen, Import); Objekt-Einstellungen aus dem Browser. | DM: alle Werkzeuge mit Befehls-Panel |
| E-7 | Raster einmessen | **N×N-Box** (Standard 3), Raster verschieben, Pfeiltasten-Feinschliff; die 3-Punkt-Kalibrierung entfällt. **Nur Quadratraster: das Hex-Raster wird entfernt.** | – |
| E-8 | TV-Kalibrierung | **Prüfquadrat** mit dem Lineal messen; Feldgröße in **Zoll oder cm**, Standard-Einheit in den Einstellungen. | – |
| E-9 | Tokens und Raster | Wie DM: Positionen in Rasterfeldern, **Rastermodus je Szene** (Kampagnen-Standard), **Kampfschalter** mit Einrasten, **Belegungsregeln** (bis 4 Winzige), Alt = frei. | – |
| E-10 | Sichtbarkeit | **Pro Element** sichtbar / verborgen / ungefähr, mit Standard je Typ. | – |
| E-11 | Dateiregeln | Wie DM: unbekannte Felder bleiben erhalten, neuere Dateiversionen werden nicht überschrieben, Migrationen schrittweise, IDs klein geschrieben. | – |
| E-12 | Plattform | **Electron bleibt** (echte schwebende Fenster mit geteiltem Zustand). | ADR-0002 (Tauri) gilt hier nicht |
| E-13 | Begleit-Webseite | Keine App: Spieler und DM scannen einen **QR-Code** und öffnen eine synchronisierte **Webseite, die der Rechner im WLAN ausliefert** (offline, nichts verlässt den Raum). Spätere Stufe. | – |
| E-14 | Notizen | **Markdown**, das mit **jedem Editor** funktioniert (Obsidian-kompatibel, aber nicht darauf angewiesen). | DM: Obsidian im Fokus |
| E-15 | Hardware | **Licht-Hardware** und **Kamera-Erkennung** werden als spätere Stufen eingeplant. | – |
| E-16 | Kartenschmiede | Die Kartenschmiede bearbeitet die **globale Karte** (Wände, Bereiche, Lichter, Raster); alle Szenen auf ihr erhalten die Änderung. Szenen-Overrides entstehen nur im Atlas/Orchestrator. | – |
| E-17 | Startzustand bis zum Atlas | Bis es den Kampagnen-Atlas gibt, wird der Startzustand im **Orchestrator per Schalter** „Startzustand bearbeiten“ bearbeitet (Nebel, Tokens, Türen, Lichter wirken dann auf den Start); später zieht das in den Atlas um. | Übergangslösung |
| E-18 | Ebenen | **Stockwerke** (eigenes Bild gleicher Größe, eigener Nebel, Freigabe auf dem TV) **und Zeichenebenen** (Wände, Bereiche, Props, Lichter … mit Sichtbarkeit und Sperre beim Bearbeiten). | Zeichenebenen zusätzlich |
| E-19 | TV außerhalb des Orchestrators | Der TV **läuft weiter** mit der Szene, die auf ihm ist; Pause nur per Knopf. Keine Einstellung dafür. | DM: Einstellung |
| E-20 | Gegenstände | Vorerst **nur im Handout-Stil** auf dem TV eingeblendet; kein eigenes Item-/Beute-System. | DM: Item-Karten (offen) |
| E-21 | Papierkorb | Nur **von Hand** leeren (Ansicht mit Wiederherstellen und Leeren); nichts verschwindet automatisch. | DM: 30 Tage automatisch |
| E-22 | Vorschau auf zusätzlichem Monitor | **Umschaltbar**: folgt der TV-Drehung oder immer aufrecht. | – |
| E-24 | Szeneneigene Elemente | **Eingeschränkt durch E-59 (2026-11-27):** szeneneigene Zeichnung nur noch Wege und Assets; unsichtbare Wände, Lichter und Bereiche bleiben. Eine Szene darf **eigene Wände, Lichter und Bereiche** haben, die es auf der Karte nicht gibt (z. B. ein eingestürzter Gang); die Karte bleibt unberührt. | DM: nur Overrides |
| E-25 | Kartenänderung und TV | Bis zu den Szenen-Tabs (DC-034) erscheinen Kartenänderungen aus der Kartenschmiede **sofort** auf dem TV; die Bestätigung vor dem Übernehmen kommt mit DC-034. | Übergang |
| E-26 | Was die Kartenschmiede zeigt | **Nur die Karte** mit allem, was zu ihr gehört (Raster, Wände, Bereiche, Lichter, Props, Assets, Eigenschaften) und ihrem **Start-Nebel** (dort gemalt; jede neue Szene auf der Karte beginnt damit, je Szene anpassbar über E-17). **Tokens gehören zur Szene** und erscheinen in der Schmiede nicht. | – |
| E-23 | Arbeitsweise | **Sammel-Branch** je Thema, ein PR am Ende, der DM gibt den Merge frei. Nachfragen bei Abhängigkeiten, Dateiformat/Ordnern, Abweichungen vom Plan, Sicherheit und wenn etwas nicht ganz klar ist. Regeln in `CLAUDE.md`; Skills `topic-interviewer`, `next-task`, `finish-task`, `ui-design` und Agent `reviewer` in `.claude/`. | DM: PR je Task, Agent merged selbst |
| E-27 | Assets | **Bibliothek zuerst**, dann Pack-Import, Asset-Editor, Platzieren, Deckung, szeneneigene Assets. **Arten fest** (Prop, Kartenteil, Textur, Effekt, Lichtquelle, Geräusch, Handout) mit **Unterarten** als Vorschlag plus eigene; **Umgebungen** als Vorschlagsliste plus eigene, mehrere je Asset. Der **Asset-Vault** zeigt alle Bibliotheksdateien außer Karten und Kreaturen (auch Audio). **Sidecar je Datei** (Asset-Format Version 2): Name, Art, Unterart, Tags, Umgebungen, Größe in Feldern, Gruppe (Varianten), Sammlungen, Favorit, später Maske/Licht/Effekt-Verhalten; „zuletzt benutzt“ ist Geräte-Einstellung. Formate PNG, WebP, JPG, WebM (mit Transparenz), MP4. Import: mehrere Dateien/Ziehen, Pack mit Unterordner-Wahl, aus Karte/Handout heraus; Duplikate per Hash; Ordnernamen → Tags plus „pack: …“; Größe aus „_2x2“, Art aus Dateityp, Varianten gebündelt (je Datei ein Asset, gemeinsame Gruppe); Namenskonflikte automatisch umbenennen. Vault: Vorschau-Raster in der Mitte, Filter/Sammlungen links, Eigenschaften mit 5-ft-Vorschau rechts; Mehrfachauswahl, Stern, Ziehen auf Sammlung, Sammlungen verwalten. **Vorschaubild-Cache im App-Datenordner**; das Asset-Protokoll liefert daraus nur Bilder und nur an das DM-Fenster (DM-Freigabe Sicherheit). Editor in der Vault-Mitte: Größe, Deckungsmaske (Kreis/Polygon, Vorschlag aus Transparenz), Licht (hell/dämmrig, Farbe, Flackern), Effekt-Verhalten je Effekt einstellbar (Dauerschleife an/aus, einmal auslösen, mit Licht/Ton). Platzieren auf der Karte, Szenen blenden aus; **szeneneigene Assets** als Ausnahme zu DC-103 (Start oder Spiel, Maske/Licht nur in der Szene). TV: Assets unter dem Nebel, Effekte animiert, ausgeblendete nie. | Bibliothek vor Durchstich; Varianten je Datei statt gebündelt im Sidecar |
| E-28 | Ebenen (Zeichenebenen) | **Eigene, benannte Ebenen** in der Kartenschmiede plus Grundebene „Karte“; Wände, Bereiche, Lichter und Assets gehören je zu einer Ebene. Zwei Schalter: **im Editor sichtbar** (nur DM-Fenster, Arbeitshilfe; dazu Sperre gegen Bearbeiten) und **in der Szene aktiv** (wirkt für Spieler: inaktive Ebenen gibt es für Sicht, Wände, Licht und TV nicht; je Szene, Start und Spiel getrennt). Standard aktiv/inaktiv je Ebene. Auslöser: von Hand im Orchestrator, optional automatisch über einen Bereich (Spielerfigur betritt ihn → aktiv; beim Verlassen wieder inaktiv, einstellbar). **Gegenebene** (Innen ↔ Außen): wird die eine aktiv, wird die andere inaktiv. Ein Element wirkt nur, wenn seine Ebene aktiv und es selbst nicht ausgeblendet ist (DC-103 bleibt). **Höhen-Level** = Zeichenreihenfolge der Assets (keine Höhe für die Sicht). Bedienung: Ebenenliste im Browser (anlegen, umbenennen, löschen → Elemente auf „Karte“, Reihenfolge, Auge, Schloss, im Orchestrator „aktiv“), aktuelle Ebene für Neues, Elemente verschieben, Einstellungen je Ebene. Format: Karte Version 4, Szene Version 6, mit Migration. | Eigene Ebenen statt fester Art-Ebenen; zusätzlich szenenwirksam |
| E-29 | Smart Prefabs und Innenräume | **Anker** am Asset (im Asset-Editor gesetzt): Drehpunkt, rastet am Raster und an Wänden ein (Ausrichtung entlang der Wand). **Tür-Asset**: bringt eine im Asset-Editor gezeichnete Türlinie mit; auf eine Wand gelegt, rastet es ein und schneidet die Wand dort auf; danach wie eine gezeichnete Tür (öffnen, schließen, verschlossen). **Innenräume als Asset-Varianten**: ein Haus-Asset wählt ein anderes Asset seiner Gruppe als Innenansicht und bringt Innenwände, -türen und -fenster mit (im Asset-Editor gezeichnet, gelten überall). Außen blockiert die Deckungsmaske (DC-108), innen gelten statt ihrer die Innenwände; Wechsel mit Überblendung. **Auslöser**: DM-Klick, Spielerfigur betritt das Haus, Spielerfigur kommt auf einen Abstand heran – je optional mit Rückfrage (Hinweis mit Ja/Nein im DM-Fenster, blockiert nicht, ohne Antwort bleibt es außen). Standard am Asset, je Platzierung abweichend einstellbar. Beim Verlassen aller Spielerfiguren wieder außen (einstellbar). **TV**: ist ein Haus innen, sieht ihn jeder; Sicht und Nebel regeln weiter, was drinnen sichtbar ist. **DM-Fenster**: Dächer für den DM per Schalter im Orchestrator durchsichtig. Format: Asset Version 3, Karte Version 5, Szene Version 7 (Innen/Außen je Haus und Türzustände der Asset-Türen; Start und Spiel getrennt), mit Migration. Reihenfolge: Anker → Tür → Innenräume. | Innenräume am Asset statt nur über Ebenen |
| E-30 | Dokument-Tabs und TV | **Alle Dokumente** werden Tabs, gestaffelt: DC-034 bringt die Tab-Leiste mit **Szenen und Karten**; Kreaturen, Assets, Notizen/Handouts folgen als eigene Aufgaben auf derselben Leiste. **Eine gemeinsame Tab-Leiste** (Titelleiste); ein Tab öffnet sich im passenden Arbeitsbereich, eine Szene bleibt im aktuellen Szenen-Bereich (Schmiede/Orchestrator). Jeder Tab behält seine Änderungen und sein Rückgängig. **TV nur per Befehl**: „Szene auf den TV“ (Menüband, Kontextmenü des Tabs), TV-Markierung am Tab; ein Tab-Wechsel ändert den TV nie – im Orchestrator fragt ein Hinweis „Auf den TV? Ja/Nein“ (blockiert nicht, ohne Antwort bleibt der TV). Die **TV-Szene läuft im Hintergrund** weiter (Sicht, Effekte, Darstellung), während ein anderer Tab bearbeitet wird. **Kartenänderungen** an der Karte der TV-Szene (Kartenschmiede) erreichen den TV erst über den Hinweis „Auf den TV übernehmen“ (löst E-25 ab); Szenenänderungen im Orchestrator gehen sofort hin. Schließen des Tabs der TV-Szene **fragt vorher**, danach ist der TV schwarz; eine Szene kommt **nie von selbst** auf den TV (DM-Entscheidung nach dem Review). Offene Tabs und TV-Szene werden **je Kampagne** als Geräte-Einstellung gemerkt; nach dem Start ist der TV **geschwärzt bis zur Freigabe**. | Alle Dokumente statt nur Szenen; TV-Szene live im Hintergrund statt nur bei aktivem Tab |
| E-31 | Asset-Objekte und Varianten | **Objekte mit Varianten**: eine eigene **Objekt-Datei** neben den Bildern (z. B. `library/dorf/einfache-huette.object.json`, neue Dateiart „object“ Version 1) mit Name, Hauptvariante (Vorschaubild, Standard beim Platzieren), Varianten (Datei + Variantenname wie „Innen“, „Zerstört“) und den **gemeinsamen Feldern** Art, Unterart, Umgebungen, Größe, Sammlungen, Favorit; **je Variante** im Sidecar der Datei: Tags, Maske, Licht, Anker, Tür, Innenraum. Ein **Einzelbild bleibt ein einfaches Asset**; mit der zweiten Variante entsteht die Objekt-Datei. Bestehende **Gruppen werden automatisch zu Objekten** (ab zwei Dateien; Name = Gruppe, gemeinsame Felder und Hauptvariante von der ersten Datei); der Pack-Import legt Objekte an. Vault: **eine Karte je Objekt**, die Varianten rechts zum Auswählen/Bearbeiten. **Unterarten** im Browser unter ihrer Art (mit Anzahl). **Suche mit Vorschlägen** beim Tippen (Präfix, z. B. „Bre“ → „Brennend“) aus Tags, Art/Unterart, Umgebungen, Sammlungen und Namen; ein Objekt passt, wenn eine seiner Varianten passt. **Zufällige Variante**: Schalter im Assets-Panel (Geräte-Einstellung), jedes Ablegen eines Objekts legt eine zufällige Variante (keine, die als Innenansicht dient). **Drehgriff** am ausgewählten Asset auf der Karte: stufenlos um den Anker (sonst die Mitte), ein Rückgängig-Schritt. Platzierungen verweisen weiter auf die Variante (Datei). | Objekt-Datei statt Gruppe je Datei (löst E-27 „Varianten je Datei“ ab) |
| E-32 | Kartenkatalog und Kartendateien | Die **Kartenschmiede** zeigt in der Mitte einen **Katalog aller Karten** der Bibliothek (Vorschaubilder), solange keine Karte offen ist; ein fester Tab **„Karten“** ganz links in der Tab-Leiste führt jederzeit dorthin. **Browser**: Kartentyp (mit Anzahl), Tags, Biom, benutzt/unbenutzt. **Details rechts**: Infos (Name, Typ, Tags direkt änderbar; Größe, Raster, Vorschau), **„Bearbeiten“** öffnet den Karteneditor (Karten-Tab) – ebenso Doppelklick und Rechtsklick › Öffnen; die Szenen der offenen Kampagne auf dieser Karte (Öffnen) plus Hinweis auf Szenen anderer Kampagnen; „Neue Szene auf dieser Karte“; Papierkorb (mit Hinweis, wo benutzt). **Kartenbilder sind fest**: eine neue Karte entsteht mit einem Bild, das nicht ausgetauscht wird. **Duplizieren** fragt „nur die Karte“ (Bild, Raster, Typ, Tags, Biom) oder „mit allem“ (auch Wände, Bereiche, Lichter, Assets, Ebenen, Start-Nebel; neue IDs); Szenen werden nicht kopiert. Eine Kopie ist eine **eigene Kartendatei `library/<name>.map.json`**, die auf das vorhandene Bild verweist (kein doppelter Speicher); bestehende Karten (`bild.dm.json`) bleiben gültig. | Kartenbild nicht ersetzbar; Duplikat als eigene Kartendatei statt Bildkopie |
| E-33 | Karten-Editor (DC-107, `docs/KARTENEDITOR.md`) | **Teilweise abgelöst (2026-11-27):** gezeichnete Mauern → Fels-Raster und Wandlinien (E-48); Zeichnen über Bildkarten bleibt (E-60). **Gezeichnete Karten ohne Bild** (neue Kartendatei `library/<name>.map.json` ohne Bild) **und Zeichnen über Bildkarten**, mit denselben Werkzeugen (Ergänzung zu E-32). **Gezeichnete Mauern sind die Quelle**: Linienzüge mit Stil, Dicke und Seed; Sicht- und Bewegungs-Wände werden daraus abgeleitet. Die heutigen unsichtbaren Wände bleiben unverändert und überall als zweites Werkzeug (Fenster, Klippen, Barrieren); keine Umwandlung alter Karten. **Türen sitzen auf der Mauer** (Position, Breite), offen/zu/geheim; „verschlossen“ später einheitlich für alle Türen. Geheime Tür: unentdeckt auf dem TV Mauer – je Tür optional ein dezenter **Riss** (Schalter, neu aus; bewusste Ausnahme vom TV-Grundsatz). **Fläche wächst mit** (Gezeichnetes plus Rand, auf Felder gerundet), in alle Richtungen über einen gespeicherten **Ursprung** (Koordinaten bleiben, Szenen unberührt), **ohne Größengrenze**. **Untergrund**: außen Fels, innen passend zur nächsten Mauer mit weichem Übergang; ein **Boden-Pinsel** malt Böden mit sauberem Übergang an Mauern. **Stile**: Dungeon-Stein, Höhlenfels, Ziegel, Holz. **Optik**: Formen, Ecken, Kreuzungen, Durchbrüche, Zittern, Schatten und Übergänge im eigenen Code (Seeds, keine neue Abhängigkeit); **Texturen** für Flächen und Einzelteile (Ecksteine, Türrahmen, Pfeiler) mit Higgsfield erzeugt und mit der App ausgeliefert (DM: Rechte geklärt). **Zeichnen**: Klick-Klick, Doppelklick/Enter beendet, Startpunkt schließt den Ring; rastet an Feldecken und Mauern ein, Alt frei; Modi Raster/halbes Raster/Winkel/frei. **Bearbeiten**: Punkte ziehen, einfügen, löschen; teilen und verbinden; Stil, Dicke, Seed im Eigenschaften-Panel. **Menüband**: neuer Tab „Bauen“ in der Kartenschmiede. **Szenen** dürfen eigene gezeichnete Mauern haben (wie E-24) und speichern Türzustände. Format: Karte Version 6, Szene Version 8, mit Migration. Reihenfolge: DC-107a → b → c; Wege, Flüsse, Brücken, Räume, Dächer und Streuung danach. | Kein Bild nötig (E-32); Texturen im Repo |
| E-34 | Gezeichnete Klippen und Abhänge (DC-107d) | **Abgelöst durch E-46 (2026-11-27):** Klippen entstehen aus Höhenstufen. **Wirkung wie heutige Klippen** (DC-014): Einweg-Sicht – von oben sieht man hinunter, von unten nicht hinauf; Bewegung darüber blockiert; ein flacher **Abhang** ist nur Optik. **Arten**: Felsklippe, Erdabhang, Grube/Senke, Plateau/Hügel, Schlucht/Graben, Geröllhalde, Terrassen/Stufen, Abgrund/Kluft. **Zeichnen**: offene Kante als Linie wie eine Mauer, die Oberseite per Pfeil („Richtung umdrehen“); ein geschlossener Ring ist Grube (innen tiefer) oder Plateau (innen höher); Schlucht: ein Strich mit Breite. **Aussehen nach Kartenbiom** (bzw. dem Biom eines Bereichs): Schnee, Moos, Sand – kein eigener Stil je Klippe. **Bewuchs** (Gras, Büsche, Moos) an der Oberkante automatisch nach Biom, mit festen Seeds, je Klippe abschaltbar. **Geröllhalde**: Optik und Markierung „schwieriges Gelände“ für den DM; Bewegungskosten entfallen (DM 2026-11-26, DC-026). **Wirkung** (Klarstellung 2026-11-26): Einweg-Sicht; Bewegung blockiert die App bisher nirgends (auch nicht bei Wänden). **Untergrund** (DM 2026-11-26): fern von Mauern (über 3 Felder, außerhalb geschlossener Mauerringe) natürlicher Boden nach Biom – Gras/Erde, Schnee, Sand (Wüste, Küste), Asche, Sumpf; nahe Mauern weiter deren Boden; Feinarbeit mit dem Boden-Pinsel (DC-107b). | Ergänzung zu E-33 (DM-Wunsch mit Beispielbildern) |
| E-35 | Karten-Editor wie Tiny Glade, Wasser, 2,5D (DC-107e–g) | **Teilweise abgelöst (2026-11-27):** Wasser → E-47, Lichtrichtung erweitert durch E-71; die Bedienung (Ziehen, Shift, Alt) bleibt (E-67). Vorbild im Bedienen und in der Automatik (ziehen, das Programm denkt mit, Details entstehen von selbst, alles organisch formbar) – **ohne** Aussehen oder Inhalte des Spiels zu übernehmen. **Zeichnen** (ändert E-33): Ziehen mit gedrückter Maus zeichnet frei (geglättet, danach bearbeitbare Punkte), **Shift** zieht gerade Linien, Klick-Klick bleibt – für alle Werkzeuge. **Wasser**: Fluss/Bach (Strich mit Breite und Fließrichtung; Strömung, Schaum an Steinen und Ufern), See/Teich (Fläche; sanfte Wellen), Meer/Küste (Brandung, Wellen zum Ufer), **Wasserfall automatisch**, wo ein Fluss eine Klippe von oben nach unten kreuzt; Animation **je Karte** an/aus; Wasser ist **nur Optik** (keine Regelwirkung). **2,5D von oben**: die Karte bleibt Draufsicht (Raster, TV, Nebel, Sicht unverändert), Mauern, Klippen und Gebäude zeigen ihre Höhe (Krone versetzt, sichtbare Seitenfläche, Schatten); **Lichtrichtung je Karte** einstellbar. **Automatik**: Türme an Mauerecken, Zinnen und Mauerkrone, Ufer-Details (Steine, Schilf, Kies, Schaum nach Biom), weiche Übergänge (Gras an Mauerfüßen, ausgetretene Kanten, Böden fließen ineinander), jeweils abschaltbar. **Fenster** in gezeichneten Mauern und Häusern (wie Türen auf der Mauer); sie verdecken weder Sicht noch Licht, inneres Licht scheint hinaus. Reihenfolge: Pinsel (DC-107e) → Wasser (DC-107f) → 2,5D mit Automatik und Fenstern (DC-107g). **Ergänzung** (DM 2026-11-26): Türme und Zinnen nur an Mauern mit dem Schalter **„Wehrmauer“** (je Mauer); **Höhe** je Stil vorgegeben (Holz niedrig, Stein/Ziegel mittel, Wehrmauer hoch), je Mauer änderbar; **Fenster** im Tür-Werkzeug (Tür / Geheimtür / Fenster). | DM-Wunsch 2026-11-26 |
| E-36 | Lebendige Karten: Varianz und Generator (DC-119) | **Teilweise abgelöst (2026-11-27):** „Optik überall neu“ bestätigt (E-51); der Generator entfällt mit dem Umbau und kommt später neu (E-66). **Optik überall neu** – gilt sofort für alle gezeichneten Karten, die Dateien bleiben unverändert (nur Formen und Seeds sind gespeichert). **Böden**: je Material mehrere Texturvarianten, je Feld deterministisch aus Position+Seed gewählt und gedreht/gespiegelt; Regel-Kacheln (Ränder an Mauern, Übergänge zwischen Materialien); Großflächen-Rauschen (zwei Lagen gemischt + große helle/dunkle Flecken); abgewetzte Wege zwischen Türen. **Mauern/Klippen**: Textur folgt der Linie (Steinreihen biegen sich mit der Spline), Kantenrauheit je Seed, **Verfallsgrad je Element** (Risse, fehlende Steine, Geröll – optionales Feld). **Wasser**: organische Uferlinie je Seed, Textur und Animation folgen der Strömung, Flachzonen mit sichtbarem Grund und Tiefenvarianz. **Generator** in zwei Formen: **Fläche füllen** (Bereich aufziehen, Werkzeug im Bauen-Tab) und **ganze Karte** („Karte generieren …“ im Kartenkatalog); Live-Regler mit sichtbarem Seed, gerechnet im Worker (Vorschau verkleinert, Reglerantwort < ~100 ms); erzeugt Mauern+Türen+Böden, Klippen+Wasser, Ausstattung/Details und Lichtquellen; Stile zum Start **Dungeon** (WFC) und **Höhle** (Cellular Automata + WFC-Detail), Gebäude/Burg und Wildnis später. **Übernehmen backt ein**: alles wird zu normalen Elementen, von Hand editierbar; Seed+Parameter bleiben als Metadaten-Notiz an der Karte (Nachwürfeln in der UI später). **Texturen**: alle Materialien in einem Higgsfield-Durchlauf (Varianten, Randkacheln, Übergänge). Grenzen: TV hält 60 FPS (Bench), nur optionale Zusatzfelder in der Kartendatei (v7, triviale Migration), der TV sieht weiterhin nur die Projektion. Reihenfolge: Optik zuerst (Böden → Mauern/Klippen → Wasser), dann Flächen-Generator, dann Ganz-Karte. **Präzisierung** (DM 2026-11-26): Der Dungeon-Stil nutzt einen **Raumgraph** (Räume platzieren, Gänge als Spannbaum – immer zusammenhängend, Regler wirken direkt); WFC bleibt für flächige Muster und das Höhlen-Detail. **Ohne Worker** (DM 2026-11-26): gemessen ~10 ms bei 120×90 Feldern; ein Worker kommt erst, wenn ein Stil spürbar teurer wird. | DM-Interview 2026-11-26 |
| E-37 | Klangquellen auf der Karte (DC-104) | **Hörposition**: die Spielerfiguren – jede Quelle klingt so laut wie für die ihr nächste Figur; ohne Figuren auf der Karte die Mitte des TV-Ausschnitts. **Zusätzlich** zur Szenen-Ambience des Soundboards (das bleibt unverändert). **Wiedergabe nur im Orchestrator** (Ausgabe des DM-Rechners), in der Kartenschmiede „Probehören“ je Quelle. **Wände dämpfen** (leiser und dumpfer, nicht stumm). **Im Spiel**: Quelle an/aus (Ausblenden, Ebenen), Lautstärke je Szene, globalen Sound überschreiben, szeneneigene Quellen; Start und Spiel getrennt. **TV nie** (Quellen nur im DM-Fenster als Symbol mit Radius), **Mono**. **Platzieren**: Geräusch-Assets aus dem Assets-Panel ziehen; auch die eingebauten Soundboard-Klänge als Quelle oder globaler Sound. **Format**: Karte v9 (Quellen, globaler Sound), Szene v11 (Steuerung), nur optionale Felder, triviale Migration. Reihenfolge: Quellen → Wände → Szene. **Nach dem Review** (DM 2026-11-26): Es klingt immer die **TV-Szene** (wie das Soundboard, E-30) – auch wenn ein anderer Tab vorbereitet wird oder die Kartenschmiede offen ist; ohne TV-Szene die im Orchestrator offene. Die **Lautstärke einer Quelle je Szene ist Spielzustand** wie An/Aus (Start und Spiel getrennt, „Szene zurücksetzen“ holt den Start). | DM-Interview 2026-11-26 |
| E-38 | Szenenübergang auf dem TV (DC-105) | **Arten** wie T-135: Überblenden (Standard), über Schwarz, sofort; thematische Übergänge später (T-147). **Standard je Karte** (Karteneinstellungen; ohne Angabe Überblenden, 1 s) und eine **einmalige Wahl für den nächsten Wechsel** (Panel „Tisch-Anzeige“ – das Menüband kennt nur einfache Knöpfe). **Videokarten**: das alte Bild steht während des Übergangs still (Standbild dessen, was die Spieler sahen) statt zweier laufender Videos. **Auch** Verdunkeln (aus- nach Schwarz) und Freigabe (aus Schwarz ein); „Kartenänderung übernehmen“ wechselt weiter hart. **TV-Grundsatz**: über die neue Szene kommen nur das Standbild des bisher Gezeigten und Schwarz; ein veralteter Frame beendet den Übergang sofort. Format: Karte v10 (`transition`, triviale Migration), Frame v5 (Zähler, Art, Dauer). | DM 2026-11-26 |
| E-39 | Panels je Arbeitsbereich (DC-120) | Jeder Arbeitsbereich bietet eine **eigene Auswahl an Panels** an: ein sinnvoller Standard je Bereich, den der DM ändert. **Einstellen im Menü „Fenster“** („Panels auswählen …“ mit Häkchen, „Standard wiederherstellen“). Ein **abgewähltes Panel verschwindet ganz** aus Layout und Menü dieses Bereichs, bis es wieder gewählt wird; ein Menüband-Knopf für ein solches Panel nimmt es wieder auf. Geräteeinstellung (App-Datenordner, wie die Layouts). | DM 2026-11-26 |
| E-40 | Stockwerke (DC-020) | Ein Stockwerk liegt **eine Ebene höher (oder als Keller tiefer)** im selben Koordinatenraum wie die Karte. Ist ein Stockwerk aktiv, ist **alles darunter weichgezeichnet und abgedunkelt** (je tiefer, desto stärker), alles darüber unsichtbar. Ein Stockwerk hat **eigene Elemente** (Wände, gezeichnete Mauern, Böden, Bereiche, Lichter, Klänge, Assets) und **eigenen Nebel**, optional ein **eigenes Bild** (z. B. PNG mit Transparenz) über der Karte; Zeichenebenen (E-28) gelten innerhalb jedes Stockwerks. **Figuren** stehen auf einem Stockwerk und werden von Hand umgesetzt (Treppen später, DC-026). **TV**: zeigt das vom DM gewählte Stockwerk (Arbeits- und TV-Stockwerk getrennt, eigener Befehl, mit Szenenübergang E-38); die Stockwerke darunter **nur mit ihrem Nebel** (nur Erkundetes), weichgezeichnet. Format: Karte und Szene bekommen Stockwerke als optionale Felder, mit Migration. **Grundfläche** (DM 2026-11-26): ein Stockwerk deckt nur seine Grundfläche ab – automatisch aus geschlossenen Mauern und Böden, von Hand erweiterbar; innerhalb gelten sein Nebel und Inhalt, außerhalb sieht man das Stockwerk darunter unscharf mit dessen Nebel. Reihenfolge: Varianten vor Stockwerken. **Initiative** (DM 2026-11-26, nach dem Review): gilt für das Arbeits-Stockwerk (die Figuren dort); Gruppe aufstellen und neue Szenen berücksichtigen trotzdem die Figuren aller Stockwerke. | DM-Interview 2026-11-26 |
| E-41 | Kartenvarianten (DC-023) | Eine Variante (Tag/Nacht, zerstört, geflutet …) bringt **ein anderes Bild je Stockwerk** und optional ein **anderes Umgebungslicht**; Wände, Bereiche und Nebel bleiben gemeinsam (bauliche Änderungen weiter über Zeichenebenen). **Wahl je Szene im Orchestrator**, Start und Spiel getrennt; ein Wechsel im Spiel blendet auf dem TV über (E-38). | DM-Interview 2026-11-26 |
| E-42 | Zuschneiden, Drehen, Bildanpassung (DC-022) | **Nicht-destruktiv**, Werte in der Kartendatei, TV und DM-Fenster sehen gleich aus. **Drehen in 90°-Schritten, alles dreht mit** (Bild, Raster, Wände, Bereiche, Lichter, Klänge, Assets, gezeichnete Elemente, Start-Nebel und der Nebel der Szenen). **Helligkeit, Kontrast, Sättigung, Farbton** und **Zuschnitt** (Rahmen auf der Karte) im Befehls-Panel „Bild anpassen“ mit Live-Vorschau. **Umsetzung bestätigt** (DM 2026-11-26): Drehen dreht die **Ansicht** (DM-Fenster und TV), die gespeicherten Daten bleiben unverändert; Beschriftungen im DM-Fenster bleiben aufrecht. | DM-Interview 2026-11-26 |
| E-43 | Leck-Prüfung (DC-025) | **Testfigur** in der Kartenschmiede: ziehbar, zeigt live, was eine Figur dort sähe (Dunkelsicht einstellbar), nur im DM-Fenster, nichts wird gespeichert. **Lücken markieren**: offene Wandenden, kleine Lücken zwischen Wänden, Türen ohne Anschluss – auf der Karte markiert und als klickbare Liste. Wände aus Bereichen (T-141) nicht jetzt. **UVTT-Import (DC-024) zurückgestellt** (DM 2026-11-26). | DM-Interview 2026-11-26 |
| E-44 | Treppen (DC-026) | Eine Treppe ist ein **Feld auf zwei Stockwerken** an derselben Stelle (Werkzeug „Treppe“: Felder aufziehen, Ziel = nächstes Stockwerk darüber, sonst darunter; Ziel und Richtung nach oben in den Eigenschaften). Eine Figur, die auf einer Treppe abgestellt wird, löst eine **Rückfrage** aus („… nach oben? Hinübergehen / Bleibt hier“, blockiert nicht). Sind danach **alle Spielerfiguren** auf dem neuen Stockwerk und ist die Szene auf dem TV, **folgt der TV** mit Übergang. Auf dem TV **gezeichnete Stufen** unter dem Nebel. Format: Karte v12 `stairs`. | DM 2026-11-26 |
| E-45 | Parametrische Räume (DC-026) | **Abgelöst durch E-48 (2026-11-27):** Räume schreiben ins Fels-Raster. **Formen**: Rechteck, Rund, Gang (Weg mit Breite) und Vieleck. Ein Raum **bleibt ein Raum** und ist jederzeit änderbar (Griffe an Ecken/Mittelpunkt/Rand/Punkten, verschieben, Stil, Dicke, Boden, Gangbreite); Mauern, Türen und Boden werden **daraus abgeleitet**, nicht gespeichert. Überlappende Räume verschmelzen zu einem Umriss; **an gemeinsamen Kanten** stoßender Räume steht eine Mauer **mit Tür** in der Mitte. **Hand-Mauern** werden dort abgeschnitten, wo ein Raum sie überdeckt (ihre Türen wandern mit). Nur in der Kartenschmiede (Bauen › Raum), je Stockwerk. „Räume in Mauern umwandeln“ macht die Räume des Stockwerks zu gewöhnlichen Mauern, Türen und Böden. Format: Karte v13 `rooms`. | DM 2026-11-26 |

**Bleibt aus Dungeon Crucible:** Pergament als drittes Theme, das eigene Docking mit echten Fenstern und
Hover-Flyout (statt dockview und Kanten-Leisten), Export/Import ganzer Kampagnen als Archiv – beim Export wählbar:
nur Kampagnendaten oder vollständig mit den benutzten Bibliotheksdateien (Duplikate beim Import erkennen).

**Reihenfolge:** Fundament zuerst (Dateiregeln, Wurzelordner und Bibliothek, Karte/Szene mit Overrides und
Startzustand), dann die Kartenschmiede auf dieser Basis.

### Nachtrag: Interview 2026-11-27 – Prozedurale Kartenschmiede

Geklärt im Interview mit dem DM nach dem Abgleich des Plans mit dem Code. Details, Begründungen, Datenformat v14 und
Roadmap: `docs/KARTENSCHMIEDE-PROZEDURAL.md` (Teil A gilt vorrangig).

| Nr. | Thema | Entscheidung | Verhältnis zu Bestehendem |
|---|---|---|---|
| E-46 | Höhenmodell | **Stufen-Raster + Feinhöhe + Böschung** (Teil B §7). Klippen entstehen nur aus Stufenwechseln, gezeichnete Klippen entfallen. | ersetzt E-34 |
| E-47 | Wasser | **Wasser-Raster** wie Teil B §12: Seen füllen bis zum Überlauf, Fließen nach Gefälle, bei flachem Gelände per Richtungsangabe; Wasserfälle an Stufenkanten; Quellen-Werkzeug. | ersetzt E-35 (Wasser-Teil) |
| E-48 | Fels und Dungeon | **Fels-Raster** (`solid`, `solidStyle`) mit Aushöhlen, Füllen und Raum-Werkzeug (Rechteck, Polygon, Kreis, Freihand) plus **Wandlinien** (Vektor) für dünne Wände und Linienbauten. Gezeichnete Mauern und parametrische Räume entfallen. | ersetzt E-33 (Mauer-Teil), E-45 |
| E-49 | Biome und Boden | **Biom- und Bodenklassen-Raster** mit weichen Übergängen. Der Boden-Pinsel mit 14 Polygon-Stilen entfällt. `fogBiome` bleibt für Living Fog und ist Standard-Biom neuer Karten. | ändert E-34 (Naturgrund) |
| E-50 | Regel-Engine | **Datengetriebene Regel-Engine** mit Streuung, Modulwahl und stabilen IDs ersetzt alle festen Automatiken (`autoShore`, `autoGrowth`, Bewuchs, Abnutzung). | neu |
| E-51 | Regelstand | **„Optik überall neu“ bleibt.** Keine Regelstand-Sperre. Fixierte Objekte bleiben eingefroren; verwaiste Overrides bleiben in der Datei, werden nicht angewandt und gemeldet. | bestätigt E-36 |
| E-52 | Rendering | **Neue Render-Pipeline für DM und TV**: Meshes, Splat-Shader, Instanzen, Chunk-Bakes, Schatten per Shader (Teil B §22). Die Canvas-2D-Kachelmalerei entfällt. Nur WebGL2 und GLSL. | ersetzt DC-107-Optik |
| E-53 | Rechnen | **Worker-Pool von Anfang an**, Daten per Transferables. Kein SharedArrayBuffer, kein WebAssembly, keine Änderung an CSP oder Headern. Malcode muss Worker-tauglich sein (OffscreenCanvas, kein DOM). | präzisiert E-36 („ohne Worker“ galt dem Generator) |
| E-54 | Code und Abhängigkeiten | **Kein Monorepo**, Ordnerstruktur von `app/` bleibt (A.7). Laufzeit-Algorithmen im eigenen Code. Jede neue Abhängigkeit einzeln mit Steckbrief. | wie CLAUDE.md, E-33 |
| E-55 | Speicherung | **Raster in der `.map.json` (Karte v14)**, je Block lauflängenkodiert und mit `CompressionStream` (Deflate) komprimiert, als Base64. Keine neue Dateiart. Die Rettungskopie wandert nach IndexedDB. Ab einer gemessenen Größe kommt eine Binärdatei als neue Entscheidung. | erweitert das Format |
| E-56 | Rückgängig | **Momentaufnahmen mit geteilten Raster-Blöcken** (copy-on-write). Historie bleibt je Tab; Ghosts nie in Historie oder Datei. | erweitert E-4, E-30 |
| E-57 | Umstellung | **Sofort umstellen, keine Migration.** Der alte Bau- und Mal-Code wird zu Beginn entfernt. Die Migration v13→v14 **löscht** `masonry`, `masonryDoors`, `cliffs`, `waters`, `floors`, `rooms` sowie dieselben Felder in Szenen-Zeichnungen, **ohne Sicherung**. Bis Phase 2 kann die Kartenschmiede keine Mauern, Klippen und kein Wasser. | DM-Entscheid; Hinweis: vorher Archiv-Export |
| E-58 | Varianten | **Raster-Patches je Zeichenebene**, z. B. Ebene „Damm gebrochen“ für Höhe und Wasser; Szenen schalten Ebenen wie heute. Stimmung (Winter, Nacht) über Variante bzw. Szenen-Stimmung. Die Kartenzustände aus Teil B §19.5 entfallen. | erweitert E-28, E-41 |
| E-59 | Szenen | Raster und Regel-Overrides gehören **nur zur Karte**. Szenen dürfen Wege, Assets, Lichter und Klang ausblenden, überschreiben und eigene haben; unsichtbare Wände und Bereiche nach E-24 bleiben. | ändert E-24, DC-107c |
| E-60 | Bild- und Videokarten | Das Raster funktioniert **auch über Bild- und Videokarten**, ausgerichtet am eingemessenen, auch gedrehten Raster. Gezeichnet wird nur Gemaltes, der Auto-Boden bleibt transparent. | erhält E-33 (Zeichnen über Bildkarten) |
| E-61 | TV-Übergabe | **Frame bleibt** (v6). Raster-Blöcke gehen nur bei Änderung mit Prüfsumme an den TV, vorher gefiltert nach Ebene, Stockwerk und geheimen Bereichen. Der TV berechnet die Optik selbst mit demselben Code. Kein Szenenpaket. | erweitert Projektion |
| E-62 | Höhlen- und Dungeon-Eingänge | Liegt an einer Klippe oder Ruine ein Eingang, wird beim Betreten das **darüberliegende Gelände über der Grundfläche des Untergrunds ausgeblendet** und die Höhlen- bzw. Dungeon-Ebene darunter gezeigt. **Tiefere Geschosse sind eigene Karten.** | erweitert E-40 (A.8) |
| E-63 | Wege | **Bézier-Splines** mit Tangenten-Anfassern und Breite je Punkt (eigenes Bearbeitungsmodell). | neu |
| E-64 | Gebäude | **Häuser bleiben Assets** (E-29). Neu ist ein **Haus-Generator im Asset-Editor**, der Bilder erzeugt und die Parameter behält (A.9). Palisade, Zaun, Hecke, Trockenmauer und Burgmauer sind **Stile der Wandlinie**. | erweitert E-29 |
| E-65 | Prefabs | Neue Dateiart **`prefab`** v1 (`library/<name>.prefab.json`) mit Raster-Ausschnitt, Assets und Parametern; Instanzen bleiben verknüpft, „Auflösen“ backt ein. „Prefab“ ist nicht „Smart Prefab“ aus E-29. | neue Dateiart |
| E-66 | Generator | Der Generator **entfällt mit dem Umbau** und kommt später neu: Dungeon, Höhle und Wildnis auf dem Raster. | ändert DC-119d/e |
| E-67 | Bedienung | **Projekt-Regeln** (ui-design, E-6, E-35, E-39): neue Ribbon-Tabs, Optionen im Befehls-Panel, Dock-Panels, Modifikatoren nach E-35, Kürzel mit DC-076 (A.10). | bestätigt |
| E-68 | Smart Assets | **Asset-Sidecar v4** mit optionalen Feldern (Grundfläche, Platzierungsort, Bedingungen, Geländewirkung, Klang, Schattenhöhe, Tönung, Herkunft); Varianten in der Objektdatei. | erweitert E-27, E-31 |
| E-69 | Biom-Pakete | **Hybrid:** Eine Basis (Boden-, Klippen-, Wasser-Slots, Regeln, Biom-Definition) kommt mit der App, große Objekt- und Decal-Sätze sind Bibliotheks-Packs. Regeln wählen Assets über Tags, Unterart und Umgebung, nicht über Pfade. | passt zu E-1, E-27 |
| E-70 | Texturen | **Slot-System erweitert** nach Teil B §24: 256 px/Feld, Höhen-Maps, Klippenbänder, Lippen, Decals; Mipmaps an; Master-PNGs außerhalb des Repos, ausgeliefert als WebP. | erweitert DC-107a |
| E-71 | Stimmung | `lightAngle` bleibt die Lichtrichtung, ergänzt um Sonnenhöhe, Tageszeit, Jahreszeit und Wetter. **Nur Optik**; `ambient` bleibt der Schalter für die Sichtregeln. Dunst und Wetter liegen unter dem Fog of War. | erweitert E-35 (`lightAngle`) |
| E-72 | Klang | **Abgeleitete Quellen in der bestehenden Engine** mit festen Schlüsseln (z. B. `water~fall~3_7`); Szenen regeln sie über `soundLevels`; Vorhören mit der Testfigur (E-43). Hörposition im Spiel bleibt nach E-37. | erweitert E-37 |
| E-73 | Prüfung | **TV-Benchmark erweitert** (große gezeichnete Karte, Wasser, Stockwerke, Streuung) plus **Playwright-Bildvergleiche** in der echten App. Playwright ist im Grundsatz freigegeben; Steckbrief beim Einführen. | erweitert CLAUDE.md „Checks“ |
| E-74 | Export | Zuerst Bild (PNG/WebP) und Foundry/UVTT, Druck als PNG-Serie, PDF später im eigenen Code. Geschrieben wird nur im Hauptprozess über einen Speichern-Dialog. | neu |
| E-75 | Asset-Erstellung | **Higgsfield nur während der Entwicklung.** Die Nachbearbeitung läuft im Entwickler-Werkzeug, die App bekommt nur fertige Assets. Kein Higgsfield-Zugriff zur Laufzeit. | präzisiert DC-107a |
| E-76 | Begriffe und Texte | Kollisionsfreie Namen (A.5). Alle Texte in `en.ts`/`de.ts`, auch Paket-, Regel- und Prefab-Namen. | wie CLAUDE.md |
| E-77 | Roadmap | Roadmap als DC-Tasks in `docs/TASKS.md` (A.11); ein Branch je Thema; Merge nur nach DM-Freigabe. | wie CLAUDE.md |

### Nachtrag: Start Phase 0 (DM, 2026-11-27)

| Nr. | Thema | Entscheidung | Verhältnis zu Bestehendem |
|---|---|---|---|
| E-78 | Standard-Geländebiom (O-A7) | Eine neue Karte vom Kartentyp „Dungeon“ startet im Geländebiom **Dungeon/Höhle**, jede andere nach ihrem Nebelbiom: nebel, kueste, arkan → Gemäßigt; schnee → Winter; wueste, asche → Wüste; sumpf → Sumpf; dunkel → Dungeon/Höhle. | beantwortet O-A7 |
| E-79 | Umfang Karte v14 | **Alle Felder aus A.6 jetzt**, als optionale Felder; die endgültigen Namen legt DC-121 fest (`app/src/core/build/intent.ts`). Bis zum Merge von Phase 0 dürfen DC-123 bis DC-125 sie noch anpassen. | wie A.6 |
| E-80 | Migration | Die Migration v13→v14 löscht zusätzlich `autoShore`, `autoGrowth` (E-50) und `generated` (E-66); in Szenen-Zeichnungen auch `hidden` (es verwies nur auf gelöschte Elemente). `waterAnimated`, `lightAngle` und `origin` bleiben. | ergänzt E-57 |
| E-81 | Vorab | Die Bench-Basis mit großer alter gezeichneter Karte **entfällt** (das Bench kann nur die Videokarte, DC-126 baut die neue Szene); Vergleichsbasis ist der Lauf vom 23.11. Der DM legt den Archiv-Export an, bevor die App auf dem Branch mit dem echten Wurzelordner startet. | ändert „Vorab“ in 3.9 |
| E-82 | Umbau ohne Bauwerkzeuge (DC-122) | Der Tab **„Bauen“ entfällt** in Kartenschmiede und Orchestrator, bis DC-129 ihn neu bringt. **„Neue gezeichnete Karte“ bleibt** im Katalog (eine leere Fläche, 20 × 20 Felder), „Karte generieren …“ entfällt (E-66). Der TV-Frame verliert seinen Teil `drawn` sofort. `dirty.ts`, `sight.ts`, `sceneDrawing.ts` und `playerDrawing.ts` werden **gelöscht** und mit DC-124, DC-125 und DC-129 neu gebaut; neutral weiterverwendet bleiben `editing.ts` (generisch, ohne Tür-Kopplung), `strokes.ts`, `noise2`/`jitterRing`, `hashNoise`/`variantBlobs`/`lineStrips` und das Textur-Slot-System (`textures.ts`, `variantSheet.ts`) samt WebP-Dateien. | ändert A.3 |
| E-83 | Rastergröße (O-A1) | **Vorerst keine Binärdatei**: die Raster bleiben in der `.map.json`. Gemessen (150 × 150 Felder): leer 1,6 KB, typisch 56–516 KB (je nach Feinhöhe), reines Rauschen ≈ 7,3 MB. Eine Kartendatei über 8 MB wird geschrieben und im Protokoll mit einem Hinweis gemeldet; erst eine echte Karte darüber macht die Binärdatei zur neuen Entscheidung. | beantwortet O-A1 |
| E-84 | Einbau der Raster | DC-123 liefert den reinen Kern (Blöcke, Codec, Patches, Rasterzustand mit geteilten Blöcken, Kodieren nur geänderter Blöcke) und die Rettungskopie in IndexedDB. Der **Einbau in Speichern, Öffnen und Rückgängig** kommt mit dem ersten Werkzeug in **DC-128**; bis dahin reisen die Raster kodiert mit (DC-121). | teilt DC-123 |
| E-85 | Raster auf dem TV | Der TV bekommt Rasterdaten **nur im Erkundeten** (aufgedeckt und erinnert) plus **2 Felder Rand**, nie einen unentdeckten geheimen Bereich und nie die Felder, die ihn berühren; alles andere ist „unbekannt“. Patches aktiver Ebenen werden beim DM **fertig verrechnet**, inaktive Ebenen verlassen den DM nie; nur der Stapel des gezeigten Stockwerks. **Übertragung per Prüfsumme**: der Frame nennt je Block eine Prüfsumme, ein eigener Einweg-Kanal (`table:raster`, DM → Hauptprozess → TV) bringt nur fehlende Blöcke; nach „TV geladen/geschlossen“ alles neu. Der TV nimmt einen Block nur ganz und mit passender Prüfsumme, ein fehlender bleibt schwarz. Umfang jetzt: alles außer dem Anschluss an den Rasterzustand (der kommt mit DC-128, E-84). Nach dem Review (DM 2026-11-27): als geheim gilt jedes Feld, durch das ein Rand des Bereichs läuft oder dessen Mitte darin liegt (auch schmale und schräge Bereiche); der Ring um einen geheimen Bereich im Erkundeten wird **aus dem nächsten bekannten Feld aufgefüllt** (keine Lücke in Form des Raums, nichts von ihm). | konkretisiert E-61 |
| E-86 | Reihenfolge Phase 0 | **DC-126 (Prüfwerkzeuge) kommt nach DC-128**: Bench-Szene und Bildvergleiche messen erst sinnvoll, wenn Gelände gemalt wird; die Bench-Szene wächst mit Wasser und Streuung. Als Nächstes DC-127; seine Referenzkarte (Klippe in Draufsicht) erzeugt Claude mit Higgsfield, abgelegt außerhalb des Repos. | ändert die Reihenfolge in 3.9 |
| E-87 | Gelände-Paket b (DC-128b) | **Klippen je Biom schon in b** (zieht einen Teil von e vor), auf der ganzen Karte nach ihrem Standard-Biom, bis c die Biom-Raster bringt: Gemäßigt Sandstein + Grasüberhang (abgenommen, DC-127), Dungeon Höhlenfels mit blanker Kante, Sumpf dunkle Erde + Moos/Schilf, Wüste heller Sandstein + Sandkante, Winter grauer Fels + Schneekappe. Darunter ein **Boden nach Biom**, alle fünf neu und passend zu den Bändern. Texturen erzeugt Claude mit Higgsfield; sie kommen als WebP-Slots mit Herkunft ins Repo wie die Wandtexturen vom 26.11.; Abnahme per Vergleichsbild vor dem Einbau. Werkzeug **Stufe** (Tab GELÄNDE, nur gezeichnete Karten, auf Bild-/Videokarten ausgegraut): Pinsel rund, eckig (Feldraster), Lasso; **Viertelfeld-Fang** als Schalter im Tab; Befehls-Panel Heben · Senken · Auf Stufe [Zahl] mit Pipette, Alt kehrt um, Shift gerade Linie, ein Strich setzt Startstufe ± 1; malt ins Grundraster des gezeigten Stockwerks (Ebenen-Patches DC-133). Vorschau in den Geräte-Einstellungen umstellbar, ab Werk **Live-Klippen**, sonst Umriss und Klippen beim Loslassen. **Jeder Stufenwechsel** sperrt Sicht und Licht einseitig (von oben hinunter ja, von unten hinauf nein). **Bandbreite je Karte** einstellbar (0,2–1,0, Standard 0,45): Karte v15 mit optionalem Feld, ältere Karten werden beim Lesen ohne Änderung hochgestuft. | konkretisiert DC-128, E-46, E-52, E-67 |
| E-88 | Gelände-Paket c (DC-128c) | **Alle neun Bodenklassen** (Gras, Hohes Gras, Erde, Fels, Sand/Kies, Moos, Laub, Pflaster, Schnee) nach der Tabelle in Teil B §13.1 – 35 konkrete Texturen; wo die Tabelle „–“ hat, zeigt die Palette die Klasse nicht und gemalt gilt dort Auto. **Auto** = Grundboden des Bioms, dazu Kies/Geröll in Flecken am Klippenfuß; die übrigen Regeln (Hang, Feuchte, Besonnung, Wege) mit d und DC-131. **Übergänge ausgefranst**: weiche Kante, durch Rauschen aufgebrochen (Inseln, Zungen), zwischen Bodenklassen wie zwischen Biomen. Bis zu vier Biome je Karte (Palette); an einer Klippe bestimmt das **Biom der Oberseite** Band und Kante, längs der Kante weich überblendet. Werkzeuge im Tab GELÄNDE: **Bodenklasse** (Palette mit der echten Textur des Bioms unter dem Zeiger, Stärke, Alt = zurück auf Auto), **Biom** (feldgenau, weich), **Füllen** (gleiche Fläche, Toleranz). Gegen Wiederholung je Textur ein Grundbild und **eine Variante**, in großen Flecken überblendet (auch für die fünf Grundböden). Texturen erzeugt Claude mit Higgsfield; Abnahme je Biom per Vergleichsbild vor dem Einbau. Nachtrag (DM 2026-11-27): Texturen abgenommen; **Pflaster ohne Variante** (verlegte Steine in zwei Maßstäben wirken unnatürlich). | konkretisiert DC-128, E-49, E-70 |
| E-89 | Gelände-Paket d (DC-128d) | **Schummerung + Schattenwurf + AO**: Hänge hell und dunkel nach dem Licht, Klippen und Hügel werfen weiche Schatten auf tieferes Gelände (Raymarching über die Höhe), Mulden und Klippenfuß dunkler; Objekte werfen Schatten, wenn es sie gibt. Sonnenhöhe fest 50°, Stärke fest und per Vergleichsbild abgenommen (Regler mit DC-134). **Böschung**: ab halber Stärke wird die Klippe zum Hang – Klippe und Einweg-Sicht entfallen dort, die Enden laufen spitz aus, die Schummerung zeigt den Hang. **Feinhöhe** mit allen fünf Modi: Heben/Senken (Alt), Glätten, Ebnen (auf die Höhe am Startpunkt), Aufrauen, Gefälle (A nach B). **Erosionskanten** (S9) schon in d: an steiler Feinhöhe kleine Abbruchbänder ohne Wand, ab Werk an, je Karte abschaltbar (optionales Feld der noch nicht ausgelieferten Karte v15). **Höhenlinien** (alle 2 ft) als Schalter im Tab GELÄNDE, nur in der DM-Ansicht. Nachtrag (DM 2026-11-28): **Gefälle auf ebenem Boden** (A und B gleich hoch) steigt um die eingestellte Höhe, mit Alt fällt es. | konkretisiert DC-128, E-46, E-52 |
| E-90 | Gelände-Paket e (DC-128e) | **Aufgeteilt in e1 (Technik) und e2 (Material)**, je einzeln abgenommen. **e1:** Raster über Bild- und Videokarten (E-60) mit **allem außer Schummerung und Schattenwurf** (das Bild hat eigene Schatten): alle Werkzeuge frei, Stufen zeichnen Klippen und sperren die Sicht einseitig, Gemaltes liegt über dem Bild, Auto-Boden durchsichtig. **Katalog-Vorschau** gezeichneter Karten als echtes Bild aus dem Renderer (256 px), abgelegt wie die Bild-Vorschauen im Geräte-Cache. Chunk-Bake und Detailstufen (Teil B §22.3). Module aus der Geometrie: **Ecken außen/innen** und **Auslauf** an Böschungen (Band verjüngt sich spitz), noch mit den heutigen Bändern. **e2:** die **volle Materialliste v1** (Teil B §11.4: Erde, Granit, Kalkstein, Sandstein, Lehm, Torf/Schlamm, Höhlenfels, Eis, Mauerwerk Quader/Bruchstein/Ziegel, Holz-Stützwand), **jedes mit einer Regel** nach Biom, Bodenklasse oben und Höhe (Vorschlag: Eis bei Winter mit Schnee oben ab 20 ft, Lehm bei Wüste mit Erde oben, Mauerwerk bei Pflaster oben mit Stil je Biom, Holz bei Sumpf mit Pflaster oder niedriger Stufe mit Laub; Feinschliff bei e2). **Drei Bandhöhen** wie Teil B §24.3 (niedrig ≤ 10 ft, hoch 20–30 ft, sehr hoch ≥ 40 ft). **Module gemischt:** Glatt A/B/C, Riss und Vorsprung (ab 20 ft) als Higgsfield-Stücke je Material und Höhe mit festen Strata-Höhen. Etwa 170 Bilder, Abnahme je Materialgruppe per Vergleichsbild. **Kein Material-Override** in e: der kommt mit DC-133. Nachtrag (DM 2026-11-28): Regeln (erste passende gilt) – **Pflaster oben**: Gemäßigt und Dungeon Quader, Wüste Ziegel, Winter Bruchstein, Sumpf Holz (Holz nur dort); **Gemäßigt**: Fels oben Kalkstein, Erde/Laub oben Erde, sonst Sandstein; **Dungeon**: Erde oben Erde, sonst Höhlenfels; **Sumpf**: bis 10 ft Torf/Schlamm, Fels oben Granit, sonst Erde; **Wüste**: Erde oben Lehm, Fels oben Granit, sonst Wüstensandstein; **Winter**: Schnee oben ab 20 ft Eis, Erde oben Erde, sonst Granit. **Wüstensandstein ist ein eigenes Material** (13 statt 12). Torf nur niedrig, Eis nur hoch/sehr hoch, Holz nicht sehr hoch. Nach dem Piloten (DM 2026-11-28): Sandstein abgenommen; **gebaute Wände laufen gerade** (Rauschen je Material nach Teil B §11.1, auch für die Sichtwand) und **hohe Klippen bekommen einen ruhigeren Fuß** – beides in e2. | konkretisiert DC-128, E-60, E-70 |
| E-91 | Prüfwerkzeuge (DC-126) | **Bildvergleiche selbst geschrieben** statt Playwright (DM 2026-11-28): Electron zeichnet feste Szenen unsichtbar, ein eigener Pixelvergleich prüft sie gegen Referenzbilder im Repo; lokal (`npm run visual`), nicht in CI (andere GPUs zeichnen anders). **Bench-Szene groß**: gezeichnete Karte 96 × 96 Felder mit vier Biomen (mehr erlaubt die Palette nicht, E-88), Klippen 10–40 ft in vielen Materialien, Bodenklassen, Feinhöhe, Erosion, Schatten, Nebel und Tokens; die Kamera fährt und zoomt bis in die gebackene Fernsicht; die Video-Szene bleibt daneben. Wasser und Streuung kommen mit DC-130/131, ein Stockwerk mit Raster mit DC-133. **Gemessen wird vom DM** am TV (`npm run bench` öffnet das TV-Fenster im Vollbild); Claude wertet aus und legt den Bericht in `docs/benchmarks` ab. | konkretisiert E-73, ändert die Werkzeugwahl |
| E-92 | Fels, Dungeon, Wandlinien (DC-129) | DM 2026-11-28: **Fünf Pakete**, je einzeln abgenommen: a) Fels-Raster (Aushöhlen, Füllen, Raum mit Rechteck, Polygon, Kreis, Freihand; Wände daraus), b) Wandlinien mit Stilen und Wehrmauer, c) Öffnungen, d) Räume, Leck-Prüfung, Bodenplatten per WFC, Stockwerk-Grundfläche, e) Untergrund mit Eingängen. **Sichtwände** entstehen aus Fels, Wandlinien und Öffnungen selbst (wie bei Klippen); die Hand-Wände in HINDERNISSE bleiben für Sonderfälle und Bildkarten. **Bewegung** wird nicht blockiert: die Sperre wird nur gespeichert (Export, Hinweis). **Fels-Look pro Karte**: Fels-Draufsicht (Standard), Schraffur oder Schwarz – Karte v16 mit optionalem Feld, ältere Karten werden beim Lesen ohne Änderung hochgestuft. **Texturen** mit Higgsfield, Abnahme per Vergleichsbild. **Start**: neue gezeichnete Dungeon- und Höhlenkarten sind voller Fels, Außenkarten ohne; Fels gibt es auf allen gezeichneten Karten. **O-A2**: Schießscharte – Durchsicht nur aus dem Feld direkt davor in einem schmalen Kegel, von weiter weg wie Wand (neue Wandart, Projektionstests); Fallgitter – Sicht immer frei, offen/zu ändern Bild und Markierung. **O-A3**: Untergrund mit eigenem Nebel (wie jedes Stockwerk); Überblendung je Untergrund (`fade`), Standard 0,8 s, weicher Rand; eine Treppe nach unten bietet den Szenenwechsel im Orchestrator an, der DM bestätigt. Nachtrag (DM 2026-11-28): **Untergrund wählen beim Anlegen** einer gezeichneten Karte – Fels (Dungeon, Höhle) oder offen (Außen); bei Fels gilt alles nicht Ausgehöhlte als Fels, auch wo die Karte wächst; umschaltbar in den Karteneinstellungen (`rockGround`, Karte v16). Bestehende Karten bleiben offen. Nachtrag (DM 2026-11-28, erster Look): **keine Schraffur** – der Fels zeigt Fels-Draufsicht oder Schwarz; Höhlenwände im Ton der Fels-Draufsicht. Nachtrag zu Paket b (DM 2026-11-28): Wandlinien nach dem Zeichnen mit Auswählen bearbeitbar – Stützpunkte ziehen, einfügen, löschen; Stil, Dicke, Wehrmauer im Eigenschaften-Panel; Linie löschen. **Kantenfang an Klippen und Treppenabsätze der Burgmauer erst mit DC-132.** Bilder: Stein, Ziegel, Holz aus den vorhandenen Draufsichten (DC-107), Palisade, Zaun, Trockenmauer, Hecke und Wehrmauer neu mit Higgsfield, Abnahme per Vergleichsbild. Nachtrag zu Paket c (DM 2026-11-28): **Türen im Fels** sitzen quer im Gang – ein Klick in einen Gang oder Durchgang, die Tür spannt sich von Felswand zu Felswand (Breite und Richtung aus der kürzesten Spanne); in Wandlinien sitzt sie in der Linie. **Offene Tür** aufgeschwenkt um 90° am Anschlag, zur gewählten Seite. Bilder der Öffnungen mit Higgsfield, Abnahme per Vergleichsbild. Nachtrag zu Paket d (DM 2026-11-28): **Räume** – Hohlräume, begrenzt durch Fels, Wandlinien und geschlossene Türen – mit **Name und Boden** pro Raum, gespeichert über einen **Ankerpunkt** (`rooms`: Punkt, Name, Boden; Karte v16): der Raum, in dem der Punkt liegt, trägt sie, auch wenn er wächst; wird er geteilt, behält der Teil mit dem Punkt sie; liegt der Punkt im Fels, verwaist der Eintrag (Hinweis). „Raum aufdecken“ deckt erkannte Räume auf; die Auswahl zeigt den Umriss. **Böden**: gemauert Steinplatten (Module 1×1 bis 2×2 Viertelfelder), Höhle natürlich, pro Raum wählbar (Steinplatten, Holzdielen, Höhle); gemalte Bodenklassen gehen vor. **Stockwerk-Grundfläche**: auf einem Stockwerk ist Unberührtes nichts, ausgehöhlte Räume zählen zur Grundfläche (zur gezeichneten dazu). **Durchbruch** als schwieriges Gelände nur als DM-Markierung. Nachtrag zu Paket d (DM 2026-11-28, nach dem Vergleichsbild): **Steinplatten in halben Feldern** (½ × ½ bis 1 × 1 Feld) statt Viertelfeldern; **Verlegung nach einem Zufallswert je Feld** statt WFC (DM und TV legen dasselbe; am Raum ausrichten später, falls nötig). Nachtrag zu Paket e (DM 2026-11-28): **Untergrund** = ein Keller (Stockwerk −1) mit dem Schalter „Untergrund (Durchblick)“ in den Stockwerk-Eigenschaften, dort auch die Überblendung (`fade` in Sekunden, Standard 0,8 s; weicher Rand fester Breite). **Eingang** von Hand (Werkzeug „Eingang“ in BAUEN: Bereich aufziehen, geheim ja/nein); das Klippen-Modul „Höhleneingang“ setzt erst DC-131. **Auslösen wie eine Treppe** (E-44): Rückfrage je Figur („hinab?“ oben, „hinauf?“ unten), die Figur wechselt das Stockwerk; sind alle Spielerfiguren unten, folgt der TV mit Überblendung; `confirm` und `leaveOff` bleiben ohne Wirkung. **Geheimer Eingang wie eine Geheimtür**: wirkt erst, wenn der DM ihn als gefunden markiert; bis dahin erfährt der TV nichts vom Untergrund dort. **Durchblick** am TV und im DM-Fenster: der Untergrund in seiner Grundfläche, außerhalb die Oberfläche **abgedunkelt und scharf** mit ihrem eigenen Nebel. **Tiefere Geschosse**: eine Treppe verweist in der Karte optional auf eine Karte (Karte v16), in der Szene optional je Treppe auf eine Zielszene (neues Feld der Szenendatei mit Migration; geht vor); tritt eine Spielerfigur darauf, bietet der Orchestrator „Weiter zu …“ an, der DM bestätigt, die Szene wechselt mit Überblendung (E-38); ohne Zielszene listet das Angebot die Szenen der verwiesenen Karte und „Neue Szene“. Nachtrag (DM 2026-11-28, nach dem Benchmark): ein Stockwerk, das unter einem anderen gezeigt wird – die abgedunkelte Karte um einen Untergrund wie die weichgezeichneten Stockwerke darunter (E-40) –, wird in **halber Auflösung** und mit **ruhendem Nebel** (weicher Rand, ohne lebenden Nebel und Treiben) gezeichnet; sonst hält der TV die 60 FPS in 4K nicht (`docs/benchmarks/2026-11-28-underground.md`). | entscheidet O-A2, O-A3; konkretisiert E-48, E-62, E-64 |
| E-93 | Wasser (DC-130) | DM 2026-11-28: **Vier Pakete**, je einzeln abgenommen: a) Wasser malen, Wasserkörper stehend (Spiegel bis zum Überlauf) und fließend, Wasser-Shader mit Tiefenverlauf und Uferschaum, TV, Wasser in der Bench-Szene; b) Fließfeld und Strömung, Werkzeug „Fließrichtung“, Wasserfälle mit Gischt; c) Quellen-Werkzeug (Fluss-Vorschlag als Ghost, OK übernimmt); d) Typ und Spiegel je Wasserkörper von Hand, Ufer-Saum, Eis, Klang. **Schon in DC-130**: Klang des Wassers (abgeleitete Quellen nach E-72), Eis, Ufer-Saum (bis DC-131 mit einer eigenen einfachen Regel aus Biom und Boden), Gischt. **Format** (Karte v17, ältere Karten ohne Änderung hochgestuft): `waterBodies` – Typ (klar, trüb, Moor, gefroren, trocken) und Spiegelhöhe über einen **Ankerpunkt** wie bei Räumen (verwaist, wenn der Körper austrocknet); `flowHints` – Pfeile (Punkt und Winkel) geben die Fließrichtung auf flachem Gelände an. **TV**: der DM leitet Wasserkörper, Spiegel, Fließfeld und Wasserfälle ab; der TV bekommt je erkundetem Körper nur Spiegel, Typ und Fließrichtung (ohne IDs), die Form aus seinen Rasterblöcken; Projektionstest. **Eis**: im Biom Winter frieren stehende Gewässer, Bäche und Wasserfälle bleiben offen; „gefroren“ von Hand überall (DC-134 hängt später die Jahreszeit daran). **Spielregeln**: Wasser blockiert weder Sicht noch Bewegung; tiefes und reißendes Wasser nur als DM-Markierung (Export mit DC-135). **Texturen**: Farbe, Bewegung, Uferschaum im Shader; Schaum, Eis, Saum, Gischt mit Higgsfield, Abnahme per Vergleichsbild; Wellen-Normalen selbst gerechnet. **Bench**: Wasser (See, Bach mit Wasserfall) schon mit Paket a in der Gelände-Szene; gemessen nach a und am Ende. | konkretisiert E-47, E-72, E-73 |
| E-94 | Regel-Engine und Gemäßigt (DC-131) | DM 2026-11-29: **Drei Pakete**, je einzeln abgenommen: a) Engine, Regel-Schema, Umweltfelder, Auto-Bodenregeln (steil → Erde, feucht und schattig → Moos, Klippenfuß → Kies), Streuung Punkt und Cluster, Darstellung, TV, erste Objekte; b) Klippen- und Linien-Regeln (hängend, Geröll, entlang Ufer und Kanten), Decals, Module inkl. Höhleneingang, Ufer-Saum als Regel; c) Overrides (löschen, verschieben, fixieren, Variante), Dichte-Pinsel, Bereich neu würfeln, Tab DETAILS, Regel-Debugger, Wald mit Kronendach, Emitter, ganzes Gemäßigt-Paket, Bench. **Objekte**: Grundsatz mit Higgsfield (freigestellte Draufsichten mit Kontur, S6), in der App ausgeliefert, Abnahme per Vergleichsbild; größere Sätze später als Bibliotheks-Packs (E-69). **Regeln**: JSON je Biom in der App, zod-Schema, Prüfung in CI; der DM steuert über Dichte-Pinsel und Overrides. **Umweltfelder**: Hang, Ausrichtung, Krümmung, Feuchte, Sonne, Abstand zu Klippenkante und -fuß, Wasser und Wänden, Kronendach; Wege mit DC-132, Schnee und Saison mit DC-134. **Darstellung**: Sprites aus einem Atlas mit Kontaktschatten (S1), weit draußen in die Block-Bakes (E-90). **TV** rechnet die Streuung selbst aus seinen Blöcken (F14), Overrides nur für Erkundetes; Projektionstest. **Spielwirkung**: Stämme und große Findlinge blockieren die Sicht (kleiner Kreis am Fuß); was die Sicht blockiert, hängt nur von lokalen Daten ab (DM und TV gleich); Bewegung bleibt frei. **Kronen** über den Figuren, über einer Figur durchsichtig. **Dichte-Pinsel** nach Gruppen (Bäume, Büsche, Totholz, Steine, Blumen, Bodendeko, Alles), Faktor 0 bis ×4. **Neu würfeln** im aufgezogenen Bereich, der Rest bleibt stehen. **Format**: Karte v18 – Seed-Bereiche und Dichte nach Gruppe in `derived`, ältere Karten ohne Änderung hochgestuft. **Abnahme**: Testkarte mit den Schritten 1–4, 7 und 8 von „Lager am Abbruch“ neben der Referenz (Karten im Ordner Testbilder, nur als Vorbild, nicht im Repo); Wege und Lagerplatz folgen mit DC-132/DC-133. Nachtrag (DM 2026-11-29, nach Paket c): **große Objekte nur von Hand** – automatische Platzierung ist zu ungenau. Bäume, Totbäume, Büsche, Findlinge, Stämme und Stümpfe streuen die Regeln nicht mehr, sie kommen als eingebaute Objekte von Hand (mit Sicht am Stamm, Krone über den Figuren). Automatisch bleibt Kleinkram ohne Spielwirkung (Gras, Kiesel, Blumen, Pilze, Zweige, Farne, Schilf, Decals, Efeu und Geröll an Klippen) sowie Auto-Boden, Ufer-Saum und Höhleneingang. Der automatische Wald entfällt; die Dichte-Gruppe „Bäume“ ebenso. | konkretisiert E-50, E-51, E-69 |
| E-95 | Wege und Übergänge (DC-132) | DM 2026-11-29: **Zwei Pakete**, je einzeln abgenommen: a) Wege – Freihand zu kubischem Bézier, Bearbeiten (Anfasser, Punkt einfügen/löschen, Breite je Punkt), fünf Wegtypen (Trampelpfad, Feldweg, Kopfstein, Steinplatten, Bohlenweg), Kreuzungsplätze, Wirkung auf die Umgebung, TV; b) Übergänge – Treppe, Rampe, Leiter an Klippen, Brücke, Steg, Furt am Wasser. **Optik**: Band mit Higgsfield-Textur je Wegtyp, Ränder per Rauschen ausgefranst, Steinplatten und Bohlen als einzelne Bilder entlang der Linie; Abnahme per Vergleichsbild. **Übergänge aus Wegen als Vorschlag**: kreuzt ein Weg eine Klippe oder Wasser, zeigt der Editor dort einen Ghost mit passendem Typ, ein Klick übernimmt ihn (`crossings` mit `path`); ohne Klick passiert nichts; Übergänge auch von Hand. **Ausweich-Routing später** – Wege folgen genau dem Strich. **Umgebung**: gestreuter Kleinkram weicht dem Weg samt Rand, der Rand wird zertrampelt (Gras kürzer, Erde blitzt durch); von Hand gesetzte Objekte bleiben. **Sicht**: wo eine Treppe oder Rampe eine Klippe kreuzt, entfällt die Einweg-Sichtwand auf ihrer Breite; Leitern lassen sie; Bewegung bleibt frei. **TV**: Wegstücke und Übergänge zugeschnitten aufs Erkundete, außerhalb unentdeckter geheimer Bereiche, ohne IDs; Projektionstest. **Format**: `paths` und `crossings` wie seit Karte v14. **Abnahme**: Vergleichsbild je Paket, Bench in 4K am Ende. Nachtrag (DM 2026-11-29, nach Paket a): **Bohlenweg als durchgehendes Band** mit Bohlen-Textur statt einzelner Bohlen (folgt Kurven ohne Lücken); Steinplatten bleiben einzelne Bilder. | konkretisiert E-63 |
| E-96 | Bearbeitung (DC-133) | DM 2026-11-29: **Zwei Pakete**, je einzeln abgenommen: a) Ebenen-Patches, Auswahl, Kopieren/Einfügen, Verlauf; b) Prefabs, Stempel, Asset-Sidecar v4. **Ebenen-Patches** (E-58): ist eine Ebene gewählt, malen alle Gelände-Werkzeuge in sie; „Karte“ ist die Grundebene; die Kartenschmiede zeigt die gewählte Ebene obenauf, sonst wie die Szene. **Auswahl**: Rechteck und Lasso (Umschalt hinzu, Alt ab); Zauberstab später. **Kopieren/Ausschneiden/Einfügen der Absicht** (Teil B §19.3): alles in der Auswahl – Raster (Stufe relativ zum Ankerpunkt), Wandlinien, Öffnungen, Wege, Übergänge, Assets, Lichter, Klänge, Bereiche; Linien und Bereiche werden zugeschnitten, Objekte nach ihrem Anker; Türen nur mit ihrer Wand. Einfügen mit Ghost, Befehls-Panel: 90° drehen, spiegeln, Stufe ±, Feder (Standard hart, Stufen immer hart); Ziel aktuelle Ebene und aktuelles Stockwerk, auch in anderen Karten-Tabs; die Zwischenablage nur im Speicher. **Verlauf-Panel**: benannte Schritte je Tab, Klick springt zurück oder vor. **Prefabs** (E-65): „Als Prefab speichern“ aus der Auswahl, neue Dateiart `library/<name>.prefab.json` v1; Instanzen verknüpft, auf der Karte nur als Ganzes änderbar (verschieben, 90° drehen, spiegeln, löschen), „Auflösen“ backt ein; mitgeliefert ein paar gemäßigte (Lagerplatz, Brunnen, Holzstapel, Steinkreis), fehlende Bilder mit Higgsfield. **Stempel**: Asset oder Prefab aus dem Browser, Klick setzt eins, Ziehen mit Abstand, Zufall für Drehung, Spiegelung, Variante, Größe. **Asset-Sidecar v4** (E-68, Migration 3 → 4 Identität): alle Felder mit Wirkung – `footprint` (räumt Streuung frei), `terrain` (Bodenklasse, plattgetreten), `sound` (dazu das vorhandene `light`), `shadow`, `tint`, `placeOn`, `requires`; bearbeitet im Asset-Editor. **Karte** unverändert (`prefabs` und Ebenen-Patches seit v14). **Abnahme**: der DM testet selbst in der App, Claude prüft vorher (Tests, Bildvergleiche, echte App); Bench in 4K am Ende mit einer Ebene. Nachtrag (DM 2026-11-29, Paket b): Ein Prefab enthält **Gelände und Assets** (Licht und Klang über die Assets), keine Wände, Wege oder Bereiche; mitgelieferte Prefabs werden **beim ersten Setzen in die Bibliothek kopiert** (danach eigene Datei, Kartenformat unverändert); `terrain` eines Assets ist **abgeleitet** und wandert mit dem Asset (Zeichnung, Auto-Boden, Streuung, TV). Asset-Platzierungen bekommen ein optionales Feld **`flip`** (gespiegelt; Karte bleibt v18, ältere Stände behalten es beim Speichern): Stempel, Einfügen und Prefab-Instanzen spiegeln damit auch das Bild, auch am TV. | konkretisiert E-58, E-65, E-68 |
| E-97 | Stimmung und Klang (DC-134) | DM 2026-11-29: **Ein Paket**, eine Abnahme am Ende. **Ort**: die Karte hat ihre Stimmung (`mood`, seit v14), eine Szene darf sie überschreiben – Szene v15 mit optionalem Feld, ältere Szenen ohne Änderung hochgestuft; im Spiel umschaltbar. **Licht**: Sonnenhöhe (Schattenlänge, Schummerung), Tageszeit (Morgen, Mittag, Abend, Dämmerung, Nacht) mit Farbstimmung; `lightAngle` bleibt die Richtung. **Nacht nur Optik** (E-71): dunkel und bläulich, Lichter tragen die Szene; steht die Karte auf „hell“, zeigt das Panel einen Hinweis, dass Dunkelsicht und Licht dann nicht zählen. **Wetter am TV**: Regen – nasser, dunklerer Boden, Ringe auf Wasser, sparsame Tropfen; Schnee – Schneedecke, sparsame Flocken; alles unter dem Fog of War. **Dunst und Wolkenschatten** ziehen langsam, auch am TV, mit dem Schalter „bewegt sich“ der Karte. **Jahreszeit**: Farbe von Laub und Gras im Shader, Eis auf stehendem Wasser im Winter, Schneedecke im Winter, Streuung je Jahreszeit über die Regeln (Blumen im Frühling, Laub im Herbst, weniger Grün im Winter); kahle Bäume erst mit neuen Bildern. **Klang** (E-72): abgeleitete Quellen für Wind (hohe, offene Stellen, Wetter verstärkt), Wald (von Hand gesetzte Bäume), Höhlentropfen, Regen überall (drinnen gedämpft); Sumpf, Nachtklänge und Raumton erst mit eigenen Loops (eigene Aufgabe). **Regler**: eine Liste je Szene mit allen Quellen (platzierte und abgeleitete), Lautstärke und Stumm (`soundLevels`); Vorhören in der Kartenschmiede mit der Testfigur (E-43). **Bedienung**: Dock-Panel „Stimmung“ in Kartenschmiede (Karte) und Orchestrator (Szene, „wie Karte“ setzt zurück), live am TV. **Abnahme**: der DM testet; vorher Tests, neue Bildvergleiche (Morgen, Abend, Nacht, Regen, Schnee, Herbst), echte App, Vergleichsbild; Bench in 4K mit Nacht, Regen, Dunst und Wolken. | konkretisiert E-71, E-72 |

### Nachtrag: Rückbau der Kartenschmiede (DM, 2026-11-29)

| Nr. | Thema | Entscheidung | Verhältnis zu Bestehendem |
|---|---|---|---|
| E-99 | Rückbau der Kartenschmiede | DM 2026-11-29: Der Karteneditor und seine Werkzeuge werden **komplett neu gedacht**. Der bisherige Stand (`main` plus der unfertige DC-135-Export nach E-98) liegt im Branch **`archive/kartenschmiede-v1`**. Auf `main` kann die Kartenschmiede danach nur noch: **Karten aus Bild- und Videodateien importieren**, **Karteneinstellungen und Rastereinmessung**, **Wände, Türen, Geheimtüren, Fenster, Klippen und Licht**, **Bereiche**, **Auswahl, Kopieren, Ausschneiden und Einfügen** (Wände, Bereiche, Licht, Klangquellen, Assets) und **Assets platzieren**. Nachtrag DM 2026-11-30: **Prefabs entfallen vorerst** (kommen mit dem neuen Editor); **Elemente und Figuren auf alten Stockwerken oder Ebenen werden beiseitegelegt** (nicht gezeigt, nie auf dem TV, unverändert zurückgeschrieben); **Klänge von Assets** bekommen wieder einen Pegel je Szene (Kartenklang-Panel). **Der Code wird gelöscht** (nicht nur ausgeblendet): die prozedurale Kartenschmiede (Gelände, Wasser, Fels und Dungeons, Wandlinien, Öffnungen, Untergrund, Wege und Übergänge, Streuung und Regeln, Ebenen-Patches, Stimmung und Wetter samt abgeleiteten Klängen, gezeichnete und neue leere Karten), außerdem Stockwerke, Treppen, Kartenvarianten, Zuschneiden/Drehen/Bildanpassung, Ebenen sowie Leck-Prüfung und Testfigur. Vorhandene Karten mit solchen Daten sind nicht wichtig (DM); ihre Felder bleiben beim Speichern als unbekannte Felder erhalten (`keepUnknown`), werden aber nicht mehr gezeigt; keine neue Dateiversion. Spiel, TV, Nebel, Tokens, Klangquellen, Soundboard, Szenen und die Asset-Funktionen (Türen, Licht, Effekte, Innenansicht) bleiben. | Hebt auf `main` E-28, E-40 – E-44 und E-46 – E-97 auf, soweit sie die Kartenschmiede betreffen; E-98 gilt nur im Archiv. Danach: Änderungen an der Kartenauswahl (DM). |
| E-100 | Kartenauswahl (DC-139) | DM 2026-11-30: Im Katalog öffnet ein **Rechtsklick** auf eine Karte auch **„Karte duplizieren“** und **„Karte löschen“**. Ein Knopf **„Neue Karte“** fragt: **Kartendatei laden** (Bild/Video in die Bibliothek) oder **aus einer bestehenden Karte** (das Duplizieren). **Filter** nach Typ, **Untertyp**, **Biom** und Tags sitzen **in einer Leiste über den Karten und im Browser links**. **Biom** ist ein neues Feld je Karte mit fester Liste (Wald, Gebirge, Wüste …), die der DM um eigene Einträge erweitern kann (eigener Text). **Untertyp** ist ein neues Feld je Karte, freier Text mit Vorschlägen aus den Karten desselben Typs (z. B. Typ Region → Regionsname); der Filter bietet die Untertypen der gewählten Typen. Beide Felder sind optional in der Kartendatei (`mapBiome`, `subtype`); ältere Dateien kommen ohne sie aus, keine neue Version. | Ergänzt E-32 (Katalog); die „Landschaft“ bleibt. |

### Nachtrag: Layouts und Einstellungen (DM, 2026-11-30)

| Nr. | Thema | Entscheidung | Verhältnis zu Bestehendem |
|---|---|---|---|
| E-101 | Zwei Layouts in der Kartenschmiede, Einstellungsdialog | DM 2026-11-30: Die Kartenschmiede hat **zwei Layouts**: die **Kartenbibliothek** (Katalog) zeigt nur **Browser** und **Eigenschaften**, der **Karteneditor** (eine Karte offen) sein bisheriges Layout mit Assets, Verlauf usw. Das Layout wechselt **von selbst** mit der Ansicht; jedes merkt sich seine Anpassungen und seine Panel-Auswahl („Fenster“) getrennt. **Theme und Sprache** verlassen die Titelleiste; oben rechts bleiben nur der **Tisch-Status** und ein **Zahnrad** für den neuen **Einstellungsdialog** (modal, Rubriken links): **Darstellung** (Theme, Sprache), **Nebel** (die Geräteeinstellungen: Ausbreitung, Übergang, Verdecken ab, Qualität, Rand, Bewegung, weiche Kanten) und **Tisch / TV** (Diagonale, Auflösung, Zoll je Feld, Feinabgleich). Änderungen wirken sofort. Die Felder verlassen ihre Panels; Nebel- und Tisch-Panel bekommen einen Knopf, der den Dialog an ihrer Rubrik öffnet. Die **Tisch-Kalibrierung wird Geräteeinstellung** (gilt in allen Kampagnen); `campaign.dm.json` behält den Block `table` unverändert als Rückfall für ältere Versionen (beim Speichern mit den Gerätewerten geschrieben). Ohne Gerätewert übernimmt das Gerät einmalig die Werte der ersten geöffneten Kampagne, die kalibriert war (nicht die Standardwerte). Die Drehung bleibt je Kampagne. Ein **Rechtsklick auf den Tisch-Status** öffnet ein Menü mit den wichtigsten Tisch-Befehlen. Nachtrag DM 2026-11-30: **Kalibriert wird mit dem Prüfquadrat** (E-8, DC-054): „Tisch kalibrieren …“ (nur bei offenem Tischfenster, sonst ausgegraut) zeigt auf dem TV **nur Schwarz und ein helles Quadrat** (ein Drittel der kürzeren Seite); ein kleines Popup nimmt die gemessene Seite in **cm oder Zoll** (umschaltbar, gemerkt) und übernimmt mit OK. **Diagonale und Lineal-Korrektur** verschwinden aus der Oberfläche (die Werte bleiben in den Daten). Die TV-Nachricht trägt dafür das Feld `checkSquarePx` (Frame-Version 13). | Ergänzt E-39 (Panels je Arbeitsbereich) um ein zweites Layout der Kartenschmiede; ändert, wo die Tisch-Kalibrierung gilt (kein neues Dateiformat). |

### Nachtrag: Interview 2026-11-30 – Neuer Karteneditor nach dem Vorbild Dungeondraft

| Nr. | Thema | Entscheidung | Verhältnis zu Bestehendem |
|---|---|---|---|
| E-102 | Neuer Karteneditor | DM 2026-11-30: Der Karteneditor wird **nach dem Vorbild Dungeondraft** gebaut (Bedienung und Funktionsweise, keine Grafiken, kein Code); die heutigen Hindernis-Werkzeuge werden ersetzt. **Bedienung:** Ribbon-Reiter Karte · Design · Terrain · Objekte · Nebel, darunter die Werkzeuge; das **Panel des gewählten Werkzeugs** (Optionen + Musterauswahl) öffnet sich **rechts**; **Eigenschaften** und **Ebenen** sind eigene Panels, ein- und ausblendbar. **Karte:** im Editor live gebaut; beim Speichern entsteht **je Stockwerk ein Bild mit 140 px je Feld** neben der Kartendatei (TV, Katalog); eine Bildkarte ist eine Karte mit Bild als Untergrund. **Stockwerke** wie Dungeondraft: der DM wählt das TV-Stockwerk, **Nebel je Stockwerk**, ein **Dach verschwindet auf dem TV**, sobald eine Spielerfigur das Gebäude betritt; Datenmodell ab Stufe 1, Bedienung mit den Dächern in Stufe 3. **Texturen:** eigene **Texturbibliothek** (keine Assets – Assets sind nur platzierbare Dinge: Gegenstände, Licht, Sound) aus **Packs unter `library/packs/<Pack>/`**, die ihre Originalordnung behalten (Nachtrag DM 2026-11-30); die Art eines Bildes kommt aus `pack.json` (Regeln je Ordner, z. B. fertig für Forgotten Adventures), sonst aus englischen Art-Ordnern (`terrain`, `patterns`, `walls`, `openings`, `paths`, `materials`), sonst ist es ein Asset; je Bild änderbar; WebP vor PNG/JPG; Dungeondraft-Packs werden einmal entpackt (mit Verweis auf das Herkunftspaket); **Grundset** sind die eigenen, abgenommenen Texturen der alten Kartenschmiede (Archiv), gemalte neue kommen später; Nachtrag DM 2026-11-30: die App legt das Grundset beim ersten Start als normales Pack `library/packs/Grundset/` an (verwaltbar wie jedes Pack; neuere App-Versionen ergänzen nur neue Dateien, Geändertes und Gelöschtes bleibt); Nachtrag DM 2026-11-30: Packs dürfen auch **außerhalb des Wurzelordners** liegen – ein Button **„Paket hinzufügen“** wählt den Paketordner (je Gerät gemerkt, nur gelesen, nie beschrieben); Karten verweisen auf Pack-Texturen mit **`pack:<Packname>/<Pfad>`** (fehlt das Pack auf einem Gerät: Platzhalter und Hinweis; der Kampagnen-Export nimmt die benutzten Texturen mit); die Einstellungen eines Packs liegen im Wurzelordner unter `library/packs/<Packname>.pack.json`; Dateien, Format und Migration: `docs/KARTENEDITOR-DATEIEN.md` (vom DM freigegeben); die Vault-Art „Textur“ zieht in die Texturbibliothek. **Spielwirkung:** jede Wand ist Sichtwand (je Wand abschaltbar); **Öffnungen** mit Art (Tür, Fenster, Geheimtür, Loch) und davon getrenntem Aussehen; Klippen sind eine Pfad-Art; Pfade mit „blockiert Licht“ wirken wie Wände. **Stufe 1:** Untergrund (4 Slots bis 8, Biom-Sets, organisch/weich), Muster (Rechteck, Kreis, frei, Pinsel; Löcher mit Alt; weiche Ränder), Wände (wie Dungeondraft, dazu T-/X-Kreuzungen und wählbare Stärke), Öffnungen, ein Auswahlwerkzeug für alles, Objekte (Assets, Streuen, Licht, Bereiche, Soundquellen). **Stufe 2:** Gebäude, Höhle, Pfade, Wasser. **Stufe 3:** Generator (Art, Rand, Komplexität, Dichte, Boden-/Wandstil, dazu Türen/Geheimtüren, Licht, Gangbreite und Einrichtung aus der Bibliothek; beim Anlegen einer Karte und jederzeit in einem gezogenen Bereich), Dächer und Stockwerk-Bedienung, Materialien. | Weicht von **E-6** ab (Werkzeug-Optionen im angedockten Panel statt im schwebenden Befehls-Panel); nimmt aus **E-99** die Entfernung der Stockwerke zurück; ersetzt die ruhenden Pläne aus 3.3 und 3.9 (E-46 – E-77) für den Editor. |
| E-103 | Keine Altstände bis zur ersten Version | DM 2026-11-30: Solange die App in Entwicklung ist, wird alles so behandelt, **als gäbe es keine alten Stände**: Dateien einer **älteren Version werden nicht gelesen**, Formatwechsel bekommen **keinen Migrationscode** (die Version steigt nur), und es gibt **keine Sonderlogik für frühere Entwicklungsstände** (z. B. Elemente auf Ebenen oder Stockwerken der alten Kartenschmiede). Testkampagnen werden bei Bedarf neu angelegt. Bleiben: Dateien einer **neueren** Version werden nie überschrieben, unbekannte Felder bleiben erhalten. Eine Datei älterer Version, an deren Stelle die App eine neue anlegt (z. B. die Kartendatei eines Bildes), wandert vorher in den Papierkorb des Wurzelordners. | Ändert die Dateiregel in `CLAUDE.md` bis zur ersten Version; hebt den E-99-Nachtrag zu beiseitegelegten Elementen und die Migrationen auf. |
| E-104 | Wasser (DC-157) | DM 2026-12-01 (Interview): Wasser sind **Umrisse wie Muster** (Rechteck, Kreis, Freiform, Pinsel; Pinselstriche verschmelzen, Alt schneidet aus, Punkte über „Auswählen“). **Aussehen je Fläche:** Flach- und Tiefwasserfarbe, **Tiefe nach Abstand zum Ufer** (Übergangsbreite), automatische **Uferlinie** (Farbe, Breite, abschaltbar), **Stärke der Bewegung** (ruhig bis kräftig); verschmelzende Flächen übernehmen das Aussehen der zuletzt gezeichneten; **Vorlagen** im Panel (Klar, Fluss, See, Meer, Moor, Trüb, Lava), die erste passend zum Biom. **Reihenfolge:** über Mustern, unter Pfaden und Wänden. **Bewegt im Editor und auf dem TV:** das Kartenbild enthält ruhendes Wasser, der TV legt leichte Wellen darüber, nur wo Wasser sichtbar ist (Pfade, Stege, Wände, Gebäude ausgespart); TV-Leistung per Bench. **Nur Optik** (blockiert weder Sicht, Licht noch Bewegung). Die Ebene „unter Wasser“ wartet auf die Ebenen. **Format:** Kartendatei Version 22, `waters` je Stockwerk. **TV:** nur die sichtbaren Wasserflächen seines Stockwerks ohne IDs mit ihrer Bewegung (nichts, was das Kartenbild nicht schon zeigt); Projektionstest. | konkretisiert E-102 (Stufe 2) und DC-153 (Wasser über Farben); E-93 gilt nur im Archiv |
| E-105 | Lava und Flüsse (DC-157) | DM 2026-12-01: **Lava ist eine Art je Fläche** (`kind`: Wasser oder Lava) mit **eigenem Werkzeug „Lava“ im Ribbon TERRAIN** und eigenem Panel (Nachtrag DM 2026-12-01; das Wasser-Werkzeug zeichnet nur Wasser); nur gleiche Art verschmilzt; Lava ist undurchsichtig, hat Kruste statt Schaum, brodelt (ersetzt „Blasen: brodelnd“) und gibt **echtes Licht**: sie beleuchtet ihre Umgebung wie eine Lichtquelle (dämmrig einige Felder weit, von Wänden begrenzt, Weite je Fläche einstellbar) und zählt für die Sicht der Figuren auf dem TV. **Flüsse als Linie**: Form „Fluss“ im Wasser-Panel, Punkte wie bei Pfaden, Breite und Glättung, die Zeichenrichtung ist die Fließrichtung; Strömung mit Schaumstreifen; ein Fluss behält sein eigenes Aussehen und läuft in einem See oder Meer über ein, zwei Felder aus (Strömung mit). Format: neue Felder bzw. eine Liste `rivers` in der Kartendatei. **Zurückgestellt (DM 2026-12-01):** vorerst nur Wasser und Lava zeichnen – keine Bewegung (Wellen, Blasen, Brodeln, auch nicht auf dem TV), kein Fluss-Werkzeug, kein Licht und Schein der Lava; die Umsetzung liegt im Verlauf (Commit `b72b794`) für später bereit. | erweitert E-104 |

### Nachtrag: Interview 2026-12-01 – Ordnerstruktur der Bibliothek

| Nr. | Thema | Entscheidung | Verhältnis zu Bestehendem |
|---|---|---|---|
| E-106 | Bibliothek mit Ordnern je Typ | DM 2026-12-01: Die Bibliothek bekommt **feste Ordner je Typ** – `maps/`, `assets/`, `audio/`, `textures/`, `creatures/`, `players/`, `handouts/`, `packs/` – mit **Unterarten** auf der zweiten Ebene (Vorschlagsliste, von der App angelegt und übersetzt, eigene erlaubt; Ordnernamen englisch und fest); tiefere Ordner werden Tags. **Ein Ordner mit Hauptdatei ist ein Ding** (`map.json`, `asset.json`, `creature.json`, `character.json`), einfache Dinge bleiben **Einzeldateien** mit optionalem Sidecar. **Karten** sind Ordner mit Kartendatei, Bild/Video, Untergrund-Gewichten und Render-Bild (eine Kartenform); weitere Karten auf demselben Bild **verweisen per Id auf die Ursprungskarte**. **Verweise** gehen über eine **feste Id**, der Pfad ist Rückfall (Verschieben im Finder bricht nichts); Pack-Inhalte bleiben bei `pack:<Pack>/<Pfad>`. **Assets als Paket** bringen Varianten, Licht und Klang mit; **Lichtarten** Durchgehend, Flackern, Pulsieren, Kerze, Blitz, Farbwechsel (mit Stärke und Tempo); **je Platzierung** lassen sich Licht und Klang abweichend einstellen. **Kreaturen und Spieler getrennt**; Spieler mit ihren Charakteren global, die Kampagne verweist nur. **Packs** eigener Herkunft und das Grundset haben den Aufbau der Bibliothek, fremde behalten ihre Ordnung; ein Pack-Asset wird über Einstellungen in der eigenen Bibliothek angepasst (das Bild bleibt im Pack). **Asset-Protokoll** (DM-Freigabe Sicherheit): nur Medien, nie `.json`, aus `creatures/` und `players/` nur Token- und Porträtbilder. **Reihenfolge:** erst die Fehler aus der Code-Einschätzung und der Muster-Pinsel, dann die Bibliothek; der Karteneditor pausiert bis nach Stufe 2. Dateien und Formate: `docs/BIBLIOTHEK-STRUKTUR.md`. | Löst aus **E-1** die flache Bibliothek ab, aus **E-27** das Sidecar je Datei als einzige Form und die Art „Geräusch“/„Handout“ als Asset, aus **E-31** die Objekt-Datei (geht in `asset.json` auf), aus **E-32** die Kartenkopie neben dem Bild, aus **E-102** `library/packs/<Pack>/` in freier Ordnung für eigene Packs und die `.data`-Ordner; die Spieler ziehen aus `campaign.dm.json` (DC-096) in die Bibliothek. |
| E-107 | Verweise per Id (DC-170) | DM 2026-12-01 (Interview): Auf **Id mit Pfad als Rückfall** (`{ "id": "…", "path": "…" }`, L-2) stellen um: die **Karte einer Szene**, das **Bild einer anderen Karte** (Kopien, E-32), **platzierte Assets** (Karte und Szene) und **alle Klangverweise** (Klangquellen, Kartenklang, Asset-Klang, Szenen-Ambience); Kreaturen mit DC-171, Paket-Varianten mit DC-172 (`variants[].id` in `asset.json`); Pack-Inhalte bleiben `pack:<Pack>/<Pfad>`. Die App sucht über einen **Index im Datenordner der App**. **Id vergeben:** Karten in `map.json`, Einzeldateien im Sidecar – ein Ding ohne Id bekommt sie **beim ersten Verweis**. **Doppelte Id** (im Finder kopiert): das Ding, auf das schon verwiesen wird, sonst das ältere, behält sie; das andere bekommt automatisch eine neue, mit Hinweis. **Fehlendes:** Platzhalter (Asset als Platzhalter-Kachel, Klang stumm, Karte leerer Hintergrund); beim Öffnen einer Karte oder Szene listet ein **Dialog** alles Fehlende, „Zuordnen …“ wählt Ersatz **aus der Bibliothek** und stellt alle Verweise darauf auf einmal um, „Später“ lässt die Platzhalter; der Verweis bleibt und greift wieder, sobald das Ding zurück ist. **Verschieben:** Karten zwischen Kategorien im Katalog, Assets, Klänge und Handouts zwischen Unterordnern im Vault – je „Verschieben nach …“ (Menü und Details) und Ziehen auf eine Kategorie bzw. einen Ordner im Browser; das Sidecar wandert mit. | konkretisiert **E-106** (§5 von `docs/BIBLIOTHEK-STRUKTUR.md`) |
| E-108 | Höhlen (DC-155) | DM 2026-12-01 (Interview): **gemalte Maske** je Stockwerk `<stockwerk>.cave.png` (8 Punkte je Feld, hell = gegraben); `map.json` Version 26 mit `cave` je Stockwerk: `rock` `all` (ganzes Stockwerk Fels) oder `band` (`bandCells` Felder um die Höhle), `rockColor` mit optionaler `rockTexture`, optional `floorTexture` (sonst Untergrund der Karte) und `edgeTexture` (Streifen entlang der Kante), `edgeWidth`, `roughness`, `shadow` (nach innen), `rim` (dunkler Saum außen). Liegt über dem Untergrund, unter allem anderen. **Werkzeug „Höhle“** (Ribbon TERRAIN): Pinsel, Rechteck, Ellipse, Polygon, Alt füllt; **Biom-Vorgaben** setzen Farben und Texturen. Aus der Maske berechnet: Boden, Fels, Saum, Schatten, Randstreifen und **Sichtwände** entlang der Kante (kleine Inseln ausgelassen). **TV**: Fels schwarz. Generator (DC-159) später. Bauen in Schritten (a) Maske, Datei, Pinsel/Formen, einfacher Look; (b) Rand, Saum, Schatten, Texturen, Biome; (c) Sichtwände und TV. | konkretisiert E-102 (Höhle als Maske, DM 2026-11-30) |
| E-109 | Stockwerke und Dächer (DC-160) | DM 2026-12-02 (Interview): **Stockwerk-Leiste** im Panel (hinzufügen, umbenennen, löschen, Reihenfolge von unten nach oben; ein Klick zeigt es), Schalter **„Darunter zeigen“** (das Stockwerk darunter gedämpft, nur im DM-Fenster). Stockwerke haben nur eine Reihenfolge, keine Höhe. **TV-Stockwerk je Szene** (`tvStorey`; ohne Wahl das erste, DM 2026-12-02), Nebel je Stockwerk; eine Figur wechselt über **„Auf Stockwerk …“** oder einen **Übergang**: ein Werkzeug setzt ein verbundenes Paar (Punkt hier, Zielpunkt auf einem anderen Stockwerk, hin und zurück; nur der DM sieht die Punkte), eine Figur, die darauf gezogen wird, wechselt nach Rückfrage (`transitions` je Stockwerk). **Dächer** am Gebäude oder frei gezeichnet (`roofs` je Stockwerk): Sattel, Walm, Flach, Kegel; Textur mit Farbe, Überstand, Firstwinkel, Ziegel quer zur Neigung, First- und Gratlinien, Schatten unter der Traufe; kartenweit `sun` (Richtung der Schattierung). Der DM schaltet Dächer aus / durchscheinend / voll; auf dem TV verschwindet ein Dach, solange eine Spielerfigur im Gebäude steht, je Szene auch von Hand (`roofs` in der Szenendatei). **Löcher**: wo oben nichts gebaut ist, zeigt der TV das Stockwerk darunter – mit der Sicht der Figuren oben, Figuren unten nur dort. Kartendatei Version 27, Szene Version 20. Schritte: (a) Stockwerke, TV-Stockwerk, Nebel, Figur umsetzen; (b) Übergänge; (c) Dächer; (d) Löcher. | konkretisiert E-102 (Stockwerke, Dächer) |
| E-110 | Oberfläche des Karteneditors (DC-175 – DC-178) | DM 2026-12-02 (Interview): **Reiter GEBÄUDE** im Ribbon mit Gebäude, Wände, Öffnungen, Dach (DESIGN behält Auswählen, Muster, Übergang, Bearbeiten). **Eigenschaften** zeigen nur das Gewählte mit allem, was sein Werkzeug einstellt, änderbar; nichts gewählt (oder der Kartenname im Browser): die Karte; mehrere: gemeinsame Felder gemeinsam (ein Rückgängig-Schritt, „verschieden“ bei ungleichen Werten). **Browser**: Kartenname → Stockwerke → Arten → Elemente; Klick wählt und fährt hin, Zeigen hebt hervor, Auge (im Editor ausblenden) und Schloss (sperren) je Eintrag und Gruppe, Umbenennen (Doppelklick, F2, Rechtsklick). Das Panel „Stockwerke“ entfällt überall: Stockwerke mit ihren Funktionen (TV-Knopf, „Darunter zeigen“, Dächer) im Browser, auch im Spieltisch; Reihenfolge per Ziehen, Rechtsklick → „Neues Stockwerk“. Kartendatei Version 28: je Element optional `name`, `editorHidden`, `locked` (der TV beachtet die beiden letzten nicht). **Texturauswahl** als herauslösbares Panel, standardmäßig eigenes schwebendes Fenster: ein Texturfeld (Vorschau und Name) öffnet es auf seine Art, es bleibt offen und setzt die Textur ins zuletzt angeklickte Feld; Suche, Filter Art, Unterart, Paket, Kachelgröße, Anzahl, zuletzt benutzt und Favoriten (im Wurzelordner, Bibliothekseinstellungen mit neuer Version); ersetzt das Panel „Texturen“. Reihenfolge DC-178 → DC-175 → DC-177 → DC-176. | konkretisiert E-102 (Oberfläche) |
| E-111 | Materialien (DC-161) | DM 2026-12-02 (Interview): Ein **Material** ist eine gemalte Fläche (Fülltextur) mit einem **Randstreifen** (Randtextur der Art „Materialien“, z. B. Uferrand); Füll- und Randtextur **frei kombiniert**, Kombinationen als **Voreinstellungen** in `library/library.json` (Version 2). **Malen** mit Pinsel, Formen (Rechteck, Kreis, frei) und **Füllen** eines von Wänden umschlossenen Raums; Alt radiert/schneidet; gleiches Material verschmilzt. **Rand:** Breite in Feldern, organisch ausgefranst, außen/mittig/innen, auch ohne Rand. **Optik:** Farbe (Tönung), Drehung der Füllung, Deckkraft, weicher Übergang innen. **Ebene:** über dem Untergrund, unter Mustern, Gebäuden und allem anderen; auf dem TV im Stockwerk-Bild. **Datei:** Liste `materials` je Stockwerk (Umrisse und Aussehen), Kartendatei Version 29; wählbar und bearbeitbar wie Wasser (Ecken, Eigenschaften, Mehrfachauswahl), im Browser (Auge, Schloss, Name), Werkzeuge schonen Gesperrtes. Werkzeug „Material“ im Reiter TERRAIN. | konkretisiert E-102 (Materialien) |
| E-112 | Ebenen, Durchblicke, Decken, Geschosse (DC-198 ff.) | DM 2026-12-03 („wie empfohlen“ zu `docs/EBENEN-KONZEPT.md` §9): (1) Nach unten sieht man durch **gezeichnete Durchblicke**; (2) jede Ebene hat eine **Höhe in Fuß** (Vorgabe 10 ft je Ebene); (3) **Gebäudegeschosse** sind an die Kartenebenen gebunden; (4) eine **Klippe als Höhenstufe** ist eine echte Ebene, die als **Decke** über der unteren liegt; (5) der **TV folgt der Gruppe**, von Hand überschreibbar; (6) Reihenfolge: Ebenen-Eigenschaften und Durchblick, dann Decke, zuletzt Gebäudegeschosse. In der Oberfläche heißen Stockwerke **Ebenen**. Neue Felder der Kartendatei sind optional, die Version bleibt 29 (bestehende Karten bleiben lesbar). | ersetzt in E-109 „Stockwerke haben nur eine Reihenfolge, keine Höhe“; ergänzt die Löcher-Regel |
| E-113 | Gelände in Stufen (DC-204 ff.) | DM 2026-12-04 (zu `docs/EBENEN-KONZEPT.md` §10): Durchblick, Decke und „Als Höhenstufe“ sind nicht eingängig genug und werden **ersetzt**: je Ebene steht in der Datei, **wo sie Boden hat** und **wo unter ihr ausgehöhlt ist**; Sicht nach unten und die Masse von unten ergeben sich daraus. Werkzeuge **Erhebung**, **Vertiefung**, **Aushöhlen** (GELÄNDE, Gruppe „Höhe“). (1) Es zählt der **Startpunkt**: eine Stufe hoch bzw. runter von dort; (2) die alten Werkzeuge entfallen, Kartendatei **Version 30** (keine Migration, E-103); (3) unter einer Erhebung ist **Masse** (Vorgabe; „frei“ wählbar); (4) Ebenen lassen sich weiter **von Hand** anlegen – eine Ebene unter der untersten ist Masse zum Aushöhlen (Untergeschoss); (5) Gebäudegeschosse bleiben vorerst, wie sie sind (Umstellung als letzter Schritt – Empfehlung, vom DM nicht ausdrücklich beantwortet). | ersetzt in E-112 die Punkte (1) Durchblicke und (4) Klippe als Höhenstufe / Decke |
| E-114 | Draufsicht über alle Ebenen (DC-208 ff.) | DM 2026-12-04 (zu `docs/EBENEN-KONZEPT.md` §11): **Editor:** die gewählte Ebene ist die Arbeitsebene – was darüber liegt, wird nicht gezeichnet (nur gestrichelter Umriss), damit man darunter aushöhlen kann; nach dem Zeichnen einer Erhebung wechselt die Ansicht zu ihrer Ebene, **abschaltbar in den Einstellungen** (dann bleibt man). **Spiel / TV:** gezeigt wird die Draufsicht über alle Ebenen; steht eine Spielerfigur unter Boden (Höhle), öffnet sich **örtlich** nur das Stück darüber (wie ein Dach), nicht ganze Ebenen – geteilte Gruppen bleiben darstellbar. Um eine geöffnete Höhle bleibt die Oberwelt **abgedunkelt** sichtbar, aber nur soweit **bereits erkundet**; Höhlen müssen weiterhin erkundet werden. Das Gelände höherer Ebenen (Plateau) zeigt sich nur, wenn die ganze Karte aufgedeckt ist; muss erkundet werden, bleibt es verdeckt, bis es gesehen wurde. Die „TV-Ebene je Szene“ bleibt als Übersteuerung für den DM. **Nachtrag DM 2026-12-04:** Eine **geteilte Gruppe über Ebenen** braucht keine eigene Darstellung – **der DM entscheidet, welche Ebene der TV zeigt**; in seiner eigenen Ansicht kann er jede andere Ebene einblenden, ohne dass sich der TV ändert. **Nach unten** sieht man durch eine Öffnung, die über mehrere Ebenen geht (offene Mine), alles, was in der Draufsicht zu sehen wäre und bereits erkundet ist. **Nachtrag 2 DM 2026-12-04 (Editor):** Auf der Ebene, auf der eine Erhebung steht, zeigt sie sich als **Masse**: gefüllt mit der gewählten Gesteinstextur, ohne Wahl **schwarz**; der blaue gestrichelte Umriss entfällt. Eine Ebene höher zeigt sich an derselben Stelle ihr Boden (Gras, Erde …). Das Höhlen-Werkzeug nimmt von der Masse weg, die Decke bleibt. |

---

## 2. Funktionsabgleich

### 2.1 Fundament, Daten, Sicherheit

| Funktion | DM | DC | Bemerkung |
|---|---|---|---|
| Desktop-App mit DM- und Tischfenster, fail-closed | ✓ | ✓ | DC: Whitelist-Frame, Herzschlag, eigenes Preload, Build-Prüfung |
| Kampagnenordner, Atomic Writes, Autosave | ✓ | ✓ | |
| Globale Bibliothek mit Katalog und Vorschaubildern | ✓ | ✗ | E-1 |
| Konfliktkopien von Cloud-Sync erkennen, Platzhalter-Dateien | ✓ | ✗ | |
| Papierkorb (`.trash`, 30 Tage, wiederherstellen) | ◐ | ✗ | DM: Ablegen fertig, Wiederherstellen/Leeren offen |
| Rettungskopie bei fehlgeschlagenem Speichern, Absturzerkennung | ✓ | ✗ | |
| Rückgängig/Wiederholen | ✓ je Dokument | ◐ global | |
| Startdialog mit zuletzt benutzten Kampagnen | ✓ | ✓ | DC: Startbildschirm, Neu/Öffnen/Archiv |
| Kampagne als Archiv exportieren/importieren | ◐ | ✓ | DM: Snapshot-ZIP je Session, `.dmmap` für Einzelkarten geplant |
| Migrationen, unbekannte Felder erhalten | ✓ | ✗ | E-11 |

### 2.2 Oberfläche

| Funktion | DM | DC | Bemerkung |
|---|---|---|---|
| Fünf Arbeitsbereiche mit eigenem Ribbon | ✓ | ✓ | |
| Andockbare Panels, Layout je Arbeitsbereich | ✓ | ✓ | DC: eigenes Docking nach Fusion, echte Fenster |
| Benannte Layouts | ✓ | ✗ | |
| Feste Arbeitsfläche je Arbeitsbereich (ADR-0021/0022) | ✓ | ◐ | DC: Canvas in der Mitte, Panels drumherum |
| Kanten-Leisten mit ausfahrbaren Panels | ✓ | ✓ | DC: Zonen-Einklappen mit Hover-Flyout |
| Befehls-Panels für Werkzeuge | ✓ | ✗ | E-6 |
| Dokument-Tabs (mehrere Szenen/Karten offen) | ✓ | ✗ | |
| Einstellungsdialog | ✓ | ✗ | DC: Einstellungen verstreut in Panels |
| Oberflächengröße 90–125 % | ✓ | ✗ | |
| Themes Dunkel/Hell | ✓ (2) | ✓ (3) | DC zusätzlich Pergament |

### 2.3 Kartenschmiede

| Funktion | DM | DC | Bemerkung |
|---|---|---|---|
| Karte importieren (Bild, Video), Kacheln über GPU-Limit | ✓ | ✓ | |
| Karte als Dokument öffnen, Karteneinstellungen-Dialog | ✓ | ◐ | DC: Eigenschaften-Panel |
| Name, Herkunft, Lizenz | ✓ | ◐ | DC: nur Name |
| Tags, Thema/Biom, Kartentyp, Suche | ✗ | ✗ | beide offen (T-126, T-176b) |
| Standard-Nebelbiom je Karte | ✓ | ✓ | |
| Ambient-Sound und Übergang als Kartendaten | ✗ | ✗ | T-176b |
| Raster Quadrat | ✓ | ✓ | |
| Raster Hex | ✗ | ✓ | wird entfernt (E-7, DC-098) |
| Rastereinmessung | ✓ N×N-Box | ✓ N×N-Box | E-7, DC-021 |
| Ebenen (Stockwerke) mit eigenem Bild, Freigabe auf dem TV | ✓ | ✗ | |
| Bereiche/Räume als Polygon, Ellipse, Lasso, je Ebene, geheim | ✓ | ◐ | DC: nur Rechtecke, Biom-Override ohne UI |
| Bereiche additiv zeichnen (Vereinigung) | ✓ | ✗ | |
| Wände, Türen, Geheimtüren, Fenster | ✗ | ✓ | DC weiter (DM: Stufe 5) |
| Wände bearbeiten (auswählen, verschieben, löschen) | ✗ | ✓ | DC-014: Befehls-Panel „Wände zeichnen“, Gelenke, Ketten |
| Lichtquellen der Karte | ✗ | ✓ | |
| Klippen/Galerien (Einweg), Deckung (Kreis/Polygon) | ✗ | ◐ | T-193; DC-014: Klippen ✓; Deckung am Asset: DC-108 |
| Automatische Wände, Leck-Prüfung, Testfigur | ✗ | ✗ | T-141, T-194 |
| Parametrische Räume, Gelände mit Bewegungskosten, Treppen | ✗ | ✗ | T-195–197 |
| Kartenvarianten (Tag/Nacht), Zuschneiden, Bildanpassung | ✗ | ✗ | T-191, T-192 |
| Karte aus Kacheln zusammensetzen, eigene Karten zeichnen | ✗ | ✗ | T-190 |
| UVTT-Import (`.dd2vtt`, `.uvtt`) | ✗ | ✗ | T-198 |
| Props auf der Karte (Stempel), Ebenen-Sichtbarkeit | ✗ | ✗ | T-144 |

### 2.4 Nebel, Sicht, Licht

| Funktion | DM | DC | Bemerkung |
|---|---|---|---|
| Werkzeuge Rechteck, Ellipse, Polygon, Lasso, Pinsel | ✓ | ✓ | |
| Raum mit einem Klick aufdecken, Raumliste | ✗ | ✓ | DC weiter (T-108c2 offen) |
| Geheimräume bleiben bei „alles aufdecken“ zu | ✗ | ✓ | |
| Erinnerungsnebel | ✗ | ✓ | |
| Weiche Kanten, Ausbreitung mit Geschwindigkeit, Living Fog, 8 Biome | ✓ | ✓ | aus DM übernommen |
| Nebel im DM-Fenster ausblenden | ✓ | ✓ | |
| Dynamische Sicht (Raycasting), Licht hell/dämmrig, Dunkelsicht | ✗ | ✓ | DC weiter (T-142/143) |
| Farbiges und flackerndes Licht, Tageszeit-Helligkeit | ✗ | ◐ | DC: Farbe, dunkel/hell |
| Nebel je Ebene | ✓ | ✗ | hängt an Ebenen |
| Verhalten von Spielerbewegung im Nebel je Karte | ✗ | ✗ | |

### 2.5 Tokens, Kreaturen, Kampf

| Funktion | DM | DC | Bemerkung |
|---|---|---|---|
| Tokens anlegen, bewegen, löschen, verbergen | ✓ | ✓ | |
| Tokens aus Kreaturen per Drag & Drop | ✗ | ✓ | |
| Kreaturen-Bibliothek mit 2024-Werteblock | ◐ | ✓ | DM: nur Schema; DC: Editor, aber je Kampagne (E-1) |
| Tokenbilder, Porträt, Token aus Porträt, animierte Tokens | ✗ | ✗ | T-203, T-226 |
| Klone mit Namen, Begegnungsgruppen, Gestalten | ✗ | ✗ | T-204–207 |
| SRD-Import von Werteblöcken | ✗ | ✗ | T-206 |
| Rastermodus, Kampfschalter, Belegungsregeln, Winzig-Anordnung | ✓ | ✗ | E-9 |
| Initiative mit Verzögern/Bereithalten, Schnelleingabe, Leiste auf dem TV | ✓ | ◐ | DC: Initiative, kein Verzögern, keine TV-Leiste |
| TP, temporäre TP, Zustände mit Rundendauer, Erschöpfung | ✓ | ◐ | DC: ohne Rundendauer/temp. TP prüfen |
| Begegnungs-Rechner nach EP-Budget | ✗ | ✓ | |
| Würfel mit Ausdrücken, verdeckt/offen, Protokoll | ✗ | ◐ | DC: Würfel und Protokoll, nicht auf dem TV |
| Zauberschablonen mit Trefferanzeige | ✗ | ✓ | |
| Animierte Zaubereffekte, Licht-Kopplung | ✗ | ✗ | SPEC §7 |

### 2.6 Tisch (TV)

| Funktion | DM | DC | Bemerkung |
|---|---|---|---|
| Vollbild auf gewähltem Monitor, Drehung, Blackout, Vorschau | ✓ | ✓ | |
| Echte Feldgröße per Kalibrierung | ✓ | ✓ | E-8 |
| Rasterlinien auf dem TV schaltbar | ✓ | ✓ | DC-055 |
| Ausschnitt des TV im DM-Fenster verschieben | ✓ | ✓ | DC-055 |
| Szenenübergänge (Überblenden, Schwarz, sofort) | ✗ | ◐ | DC: Blackout beim Szenenwechsel |
| Pause- und Titelbild | ✗ | ✗ | T-175 |
| Vorschau als Fenster auf weiterem DM-Monitor | ✗ | ◐ | DC: Vorschau-Panel als echtes Fenster abdockbar |
| Render-Auflösung wählbar | ✗ | ✗ | T-116 |
| Videokarten zwischen DM und TV synchron | ✗ | ✗ | T-128 |

### 2.7 Planung, Medien, Netzwerk

| Funktion | DM | DC | Bemerkung |
|---|---|---|---|
| Sessions, Unterszenen | ✓ | ✗ | E-4 |
| Notizen als Markdown (Obsidian), im Browser | ✓ | ✗ | E-14 |
| Kampagnen-Atlas: Explorer, Szenen-Editor, Weltkarte, Flussgraph, Wiki | ✗ | ✗ | „bald“-Panel in DC |
| Handouts auf dem TV, Generator, Kartenfragmente | ✗ | ✗ | T-137–139 |
| Soundboard: Ambience-Ebenen, SFX, Master, Ambience je Szene | ✗ | ✓ | DC weiter; Playlists fehlen |
| Asset-Vault: Bibliothek, Packs, Metadaten, Prefabs | ✗ | ✗ | |
| Zufallsgeneratoren, Kalender, Wetter, Session-Log mit Rückblick | ✗ | ✗ | |
| Begleit-App, DM-Fernbedienung (LAN, QR) | ✗ | ✗ | E-13 |
| Licht-Hardware, Ambilight | ✗ | ✗ | E-15 |
| Kamera-Erkennung | ✗ | ✗ | E-15 |

---

## 3. Taskliste

Reihenfolge: Abschnitt 3.0 zuerst, danach 3.1 und 3.2; innerhalb eines Abschnitts = vorgeschlagene Reihenfolge.
Verweise wie (E-1) nennen die Entscheidung aus Abschnitt 1, auf der eine Task beruht.

### Jetzt: Rückbau der Kartenschmiede (E-99)

Branch `feature/forge-reset`. Die Abschnitte 3.3 und 3.9 ruhen, bis der neue Karteneditor geplant ist.

- ✓ **DC-138 Rückbau der Kartenschmiede** (E-99): prozedurale Kartenschmiede, Stockwerke, Treppen, Varianten,
  Bildanpassung, Ebenen, Leck-Prüfung und Stimmung aus Code, Oberfläche, TV und Tests entfernt. Auswahl, Kopieren,
  Ausschneiden und Einfügen nehmen Wände (an der Auswahlkante geschnitten), Bereiche, Licht, Klangquellen und Assets
  mit. Prefabs entfallen vorerst (Prefab-Dateien und Instanzen in Karten bleiben unverändert liegen), ebenso die
  eingebauten Objekte. Elemente und Figuren auf alten Stockwerken oder Ebenen liegen beiseite: nicht gezeigt, nie auf
  dem TV, unverändert zurückgeschrieben; Zustände und Pegel, die zu nichts Gezeigtem gehören, bleiben im Szenenfile.
  Klänge von Assets haben einen Pegel je Szene (Kartenklang-Panel). Asset-Sidecar v4: nur noch Klang und Tönung
  wirken (Fußabdruck, Boden, Schatten, Standort-Regeln bleiben als unbekannte Felder in den Dateien). TV-Frame
  Version 12 ohne Raster, Stockwerke, Treppen, Stimmung; der Raster-Kanal zum TV (IPC) ist entfernt. Bench nur noch
  mit der Videokarte, `npm run visual` entfällt. Gezeichnete Karten erscheinen nicht mehr im Katalog (ihre
  Kartendatei gilt als unlesbar).
- ✓ **DC-139 Kartenauswahl überarbeiten** (E-100): Rechtsklick „Duplizieren“ und „Löschen“, Knopf „Neue Karte“ (Datei
  laden oder aus bestehender), Filterleiste und Browser mit Typ, Untertyp, Biom und Tags; neue Felder Biom und
  Untertyp in Karteneinstellungen und Katalog-Details. Nachtrag DM: die Bereiche des Browsers lassen sich einklappen
  (je Gerät gemerkt); ein Klick auf eine Karte blendet das Eigenschaften-Panel ein; Bilder und Videos aus Finder oder
  Explorer auf den Katalog ziehen lädt sie in die Bibliothek (als Bytes über den Import-Kanal des Vaults). Eine neu
  geladene Karte bekommt sofort ihre Kartendatei, ein älteres Bild ohne sie beim ersten Bearbeiten oder Duplizieren:
  Name, Typ, Untertyp, Biom und Tags sind gleich im Katalog setzbar. Dabei behoben: eine Karte, deren Tabs alle zu sind, wurde noch
  aus dem Zwischenstand der Tabs statt aus ihrer Datei gelesen (z. B. beim Duplizieren).

### Jetzt: Layouts und Einstellungen (E-101)

Branch `feature/settings-and-layouts`.

- ✓ **DC-140 Zwei Layouts in der Kartenschmiede** (E-101): Kartenbibliothek nur mit Browser und Eigenschaften,
  Karteneditor mit seinem bisherigen Layout; Wechsel mit der Ansicht (die Kartenansicht bleibt dabei erhalten),
  Anpassungen (`dc.dock.catalog`) und Panel-Auswahl im Menü „Fenster“ (`dc.panels.catalog`) je Layout.
- ✓ **DC-141 Einstellungsdialog** (E-101): Zahnrad in der Titelleiste und auf dem Startbildschirm, Dialog mit
  Rubriken Darstellung (Theme, Sprache), Nebel (Ausbreitung, Übergang, Verdecken ab, Qualität, Rand, Bewegung, weiche
  Kanten) und Tisch / TV (Kalibrierung); Änderungen wirken sofort. Theme und Sprache verlassen die Titelleiste; Nebel-
  und Tisch-Panel verlieren diese Felder und öffnen den Dialog an ihrer Rubrik.
- ✓ **DC-142 Tisch-Kalibrierung als Geräteeinstellung, Tisch-Menü** (E-101, PLAN §Geräte-Einstellungen): Kalibrierung
  im Gerätespeicher (`dc.table.calibration`), einmalige Übernahme aus der ersten geöffneten, kalibrierten Kampagne;
  eine Änderung macht die Kampagne nicht „ungespeichert“, `table` in `campaign.dm.json` bekommt die Gerätewerte beim
  nächsten Speichern als Rückfall. Rechtsklick auf den Tisch-Status: Tischfenster öffnen/schließen, Blackout, Drehung,
  Monitor, „Tisch kalibrieren …“, „Tisch / TV-Einstellungen …“. Der Ribbon-Knopf „Echte Größe“ öffnet die Rubrik
  Tisch / TV.
- ✓ **DC-054 (Teil) Kalibrierung per Prüfquadrat** (E-8, E-101): TV zeigt Schwarz und das Quadrat (Frame v13,
  `checkSquarePx`, nur mit leerer Szene), Popup mit gemessener Seite in cm oder Zoll, Ablehnung unplausibler Längen
  (TV unter 10″ oder über 200″). Dabei behoben: „Felder passen auf den Tisch“ rechnete die Korrektur verkehrt herum
  ein.

### Jetzt: Fehler aus der Code-Einschätzung (DM 2026-12-01)

Befunde der Code-Einschätzung vom 2026-12-01, vor dem Umbau der Bibliothek (E-106).

- ✓ **DC-165 Speichern verliert keine Änderung:** Eine Änderung während eines laufenden Speicherns galt danach als
  gespeichert (`writeCampaign` setzte `dirty` erst nach den Schreibvorgängen zurück). Jetzt zählt der Store die
  Änderungen; ein Speichern merkt sich den Stand beim Start, und ein Dokument, das danach geändert wurde, bleibt
  ungespeichert – das gezeigte wie ein inzwischen weggelegter Tab – und wird vom nächsten Speichern geschrieben.
- ✓ **DC-166 Tisch bleibt bei Fehlern schwarz:** Wirft beim Anwenden eines Frames ein Schritt, zeigt der TV Schwarz
  statt neuer Karte unter altem Nebel, bis ein anderer Frame klappt (`TableView`: Nebel, Erinnerung und Licht zuerst,
  Anwenden abgesichert, der Frame zählt erst nach Erfolg als gezeigt). Kann der Renderer einen Frame nicht zeichnen,
  blendet er seine Zeichenfläche sofort aus, bis wieder einer gelingt – auch bei Bildkarten (`drawFailed`). Tests für
  `src/table/` mit Ersatz-Renderer: kein Frame, Herzschlag fehlt, Blackout, ungültige Daten, Fehler in jedem Schritt,
  Zeichenfehler.
- ✓ **DC-167 „Nächster Zug“ ohne Figuren** wirft nicht mehr und ändert nichts; `noUncheckedIndexedAccess` im
  Typecheck, die 169 gemeldeten Stellen behoben. Dabei abgesichert: Platzieren mit „zufällige Variante“ ohne Auswahl,
  Kreatur-Tab einer fehlenden Kreatur, Wandeigenschaften ohne Wand; ein Katalogeintrag hat im Typ immer mindestens
  eine Variante.
- ✓ **DC-168 Muster-Pinsel flüssig:** Während des Malens zeichnet der Renderer nur den Strich als Band der gewählten
  Textur in Pinselbreite (`setPatternStroke`, unter 1 ms je Schritt statt 20 ms bei 50 und 390 ms bei 2000 Punkten);
  die genaue Fläche und ihr Verschmelzen mit gleichen Mustern werden einmal beim Loslassen berechnet. Ein Strich, der
  ausschneidet (Alt), zeigt sich als rotes Band auf der Überlagerung statt als Löcher schon beim Malen. Bekannt: bei
  Deckkraft unter 100 % wirkt das Band dunkler, wo der Strich sich selbst kreuzt (das Ergebnis nicht); das Loslassen
  eines sehr langen Strichs rechnet einmal bis etwa 0,4 s.

### Danach: Bibliothek mit Ordnern je Typ (E-106)

Dateien und Formate: `docs/BIBLIOTHEK-STRUKTUR.md`. Jede Stufe ist für sich nutzbar; keine Migration (E-103).

- ◐ **DC-169 Gerüst und Karten als Ordner:** die obersten Ordner; eine Karte ist `maps/<…>/<karte>/` mit `map.json`
  (Version 21), Bild/Video, Gewichten und Render-Bild; eine Kartenform statt Sidecar und `.map.json`; weitere Karten
  auf demselben Bild verweisen auf die Ursprungskarte; Katalog, Duplizieren, Papierkorb, Export und Import mit
  Ordnern. Asset-Protokoll nur noch für Medien. Stand: Die App legt die obersten Ordner an. Karten sind Ordner
  `library/maps/<kategorie …>/<karte>/` mit `map.json` (Kartendatei Version 23: das eigene Bild nur mit seinem
  Namen `<stockwerk>.ground.<ext>`, das Bild einer anderen Karte mit seinem Pfad; Szene Version 17, Feld `map`).
  **Kategorie beim Anlegen** (DM 2026-12-01): „Neue Karte“, „Kartendatei laden“, abgelegte Bilder und Duplizieren
  fragen nach ihr (Vorschläge `dungeons`, `buildings`, `regions`, `world`, `arenas` übersetzt, eigene erlaubt,
  auch `a/b`); der Katalog filtert nach Kategorie. „Karte importieren“ im Ribbon öffnet dieselbe Frage im Katalog.
  Duplizieren legt einen eigenen Ordner an, das Bild bleibt im Ordner der ersten Karte. Papierkorb: der ganze
  Ordner, solange keine Szene die Karte nutzt und keine andere auf ihrem Bild liegt. **Assets, Klänge und Handouts
  ziehen mit um** (DM 2026-12-01): Importe landen nach Art in `assets/objects/` (Bilder), `assets/effects/`
  (Videos), `audio/ambient/` bzw. `audio/sfx/`; Vault und Klangbrett lesen `assets/`, `audio/`, `handouts/` in
  jeder Tiefe; der Ordner gibt die Art vor (`effects/` Effekt, `assets/buildings/` Kartenteil, `handouts/`
  Handout, `audio/sfx/` Soundeffekt), die Datei hat Vorrang; ein Bild ohne Sidecar ist dort ein Asset. Objektdateien
  liegen neben ihrer Hauptvariante. Kampagnen-Export und -Import mit Pfaden und ganzen Kartenordnern (Umbenennen
  bei Gleichnamigem, Verweise folgen). Asset-Protokoll liefert nur Bilder, Videos und Klänge. Alte flache Dateien
  liest die App nicht mehr (E-103; der DM legt seine Karten neu an). Kreaturen bleiben bis DC-171 oben in
  `library/`. Offen: beim Löschen der Ursprungskarte wandert ihr Bild nicht weiter (sie ist gesperrt, solange eine
  andere Karte darauf liegt); tiefere Ordner als Tags (Regel 3); beim Import nach der Unterart fragen; Ordnerregel
  des Protokolls für `creatures/` und `players/` (mit DC-171); Prüfung durch den DM.
- ✓ **DC-170 Verweise per Id** (E-107), in drei Schritten, jeder für sich nutzbar:
  - ✓ **(a) Ids, Index, Verweisformat:** Id je Karte (`map.json`) und Einzeldatei (Sidecar, beim ersten Verweis);
    Index im Datenordner der App; Szene → Karte, Bild einer anderen Karte, platzierte Assets und Klangverweise als
    `{ id, path }`, aufgelöst über die Id, Pfad als Rückfall; doppelte Ids werden aufgelöst. Stand: Kartendatei
    Version 24, Szene 18, Asset-Sidecar 5 (Feld `id`). Im Speicher bleiben Verweise Pfade; beim Lesen und Schreiben
    werden `map`, `assetPath`, `sound`, die `path` der Ambience und `resource` (Bild einer anderen Karte) umgesetzt
    (`core/refs.ts`, `app/libraryIndex.ts`). Karten bekommen ihre Id beim Schreiben, Einzeldateien beim ersten
    Verweis (ohne Sidecar: eines mit ihren Vorgaben); nur Dateien der aktuellen Version werden beschrieben. Der Index
    entsteht aus jeder Bibliotheksliste und beim Öffnen einer Kampagne neu, gemerkt im Datenordner der App. Doppelte
    Id: die bisher bekannte, sonst die ältere behält sie, die andere bekommt eine neue (Protokoll). Kampagnen-Import:
    was umbenannt wird, bekommt eine eigene Id, Verweise der Kampagne folgen. In der App geprüft (Kartenordner und
    Asset im Dateisystem verschoben, Kampagne neu geöffnet: Karte und Asset gefunden).
  - ✓ **(b) Fehlendes:** Platzhalter; Dialog beim Öffnen mit „Zuordnen …“ aus der Bibliothek und „Später“. Stand:
    Öffnet eine Karte oder Szene, zählt als fehlend, was die Bibliothek (frisch gelistet) weder über die Id noch am
    Pfad hat; der Dialog „Nicht in der Bibliothek“ nennt Art und letzten Pfad, „Zuordnen“ wählt aus den Karten,
    Kartenbildern, Assets bzw. Klängen der Bibliothek und stellt alle Verweise der offenen Karte und Szene um
    (gespeichert mit dem nächsten Speichern). Asset als Platzhalter (wie bisher), Klang stumm. Fehlt die Karte einer
    Szene, öffnet die Szene erst mit einer zugeordneten Karte (ohne Raster und Größe lässt sie sich nicht zeigen). In
    der App geprüft.
  - ✓ **(c) Verschieben:** Karten zwischen Kategorien (Katalog), Assets, Klänge, Handouts zwischen Unterordnern
    (Vault) – Menü „Verschieben nach …“ und Ziehen im Browser. Stand: Katalog – „Verschieben nach …“ im
    Kontextmenü und in den Details (Kategorie wählen/tippen), Browser-Bereich „Kategorie“ als Baum (Klick filtert,
    eine Karte darauf gezogen wandert dorthin); nicht, solange die Karte oder eine Karte auf ihrem Bild in einem Tab
    offen ist (Hinweis). Vault – Browser-Bereich „Ordner“ als Baum (Klick filtert, Karten darauf gezogen wandern
    hinein, nur innerhalb ihrer Art), Feld „Ordner“ in den Eigenschaften; offene Karten und Szenen, Objekte und
    Auswahl folgen; nicht, solange das Asset im Editor offen ist. Der Hauptprozess verschiebt unter freiem Namen,
    nie über etwas, nie durch eine Verknüpfung hinaus. In der App geprüft (Menü und Feld; Ziehen nur über Tests).
    Offen: Undo-Schritte von vor dem Verschieben behalten den alten Pfad – zurückgenommen zeigen sie den Platzhalter,
    gespeichert verliert der Verweis seine Id (der Fehlend-Dialog ordnet ihn wieder zu).
- ◐ **DC-171 Kreaturen und Spieler:** `creatures/<…>/<kreatur>/creature.json` mit Token- und Porträtbild;
  `players/<spieler>/player.json` und `<charakter>/character.json`; die Kampagne verweist auf Spieler und Charakter.
  DM 2026-12-01: Token- und Porträtbild im Editor setzen, Figuren zeigen ihr Token-Bild auf Karte und TV (Porträt auf
  den TV später); ein Charakter ohne Spieler liegt in `players/_unassigned/` (in der App „ohne Spieler“) und zieht beim
  Zuordnen in den Ordner des Spielers; Monster und NSC liegen nach Rolle in `creatures/monsters/` bzw.
  `creatures/npcs/`, darunter eine Kategorie (verschiebbar). Stand: Werteblock Version 2 (`token.image`,
  `token.portrait`: Dateien im Ordner), Spielerdatei `player.json` Version 1, Kampagne Version 2 (Spieler per Id, mit
  Charakter und Anwesenheit; der Name steht in der Bibliothek). Beim Speichern folgt der Ordner Rolle, Spieler und
  Kategorie (Rollenwechsel benennt die Hauptdatei um); ein Umbenennen behält den Ordner. Eigenschaften der Kreatur:
  „Bilder und Ordner“ (Token, Porträt, Kategorie, Ordner). Gruppe: „Spieler aus der Bibliothek …“. Der TV bekommt
  Token-Bilder nur als Adresse des Asset-Protokolls für die Figuren, die er zeigt; das Protokoll liefert aus
  `creatures/` und `players/` nur `token.*` und `portrait.*`. Kampagnen-Export und -Import nehmen Werteblöcke,
  Bilder und Spielerdateien mit (beim Import behält die Bibliothek gleichnamige eigene). Alte `*.creature.json` liest
  die App nicht mehr (E-103). In der App geprüft (Token-Bild im Ring, Werteblock vom Protokoll abgewiesen). Offen:
  Kategorie beim Anlegen in einem Dialog statt im Editor-Feld; Porträt auf den TV; Prüfung durch den DM.
- ✓ **DC-172 Asset-Pakete:** `asset.json` Version 6 (Varianten, gemeinsame Felder, Licht mit Lichtart, Klang im
  Paket oder als Verweis), Einzelbild bleibt einfaches Asset; `overrides` für Licht und Klang je Platzierung mit
  Einstellungen auf der Karte; die sechs Lichtarten im Renderer (DM-Fenster und TV), auch für Lichtquellen der Karte.
  DM 2026-12-01: Pakete wie in `docs/BIBLIOTHEK-STRUKTUR.md` §4.2 – eine Datei je Ordner, keine Sidecars im Paket,
  ersetzt die Objektdateien (E-31) ganz. Stand: (a) Lichtarten `steady`, `flicker`, `pulse`, `candle`, `strobe`,
  `shift` mit Stärke, Tempo und zweiter Farbe (`core/lightAnimation.ts`) für Asset-Licht und Lichtquellen der Karte,
  im DM-Fenster und auf dem TV (Frame Version 19; Asset-Sidecar 6, Karte 25, Szene 19); (b) `overrides` je
  Platzierung, in den Eigenschaften „Licht hier“ und „Klang hier“ (wie das Asset, eigene Werte, hier keins);
  (c) Pakete: der Vault liest `assets/…/<asset>/asset.json` mit seinen Dateien; die Hauptvariante gibt die Werte des
  Pakets, die anderen Varianten halten nur ihre Abweichungen (`null` = keins), eine Änderung an der Hauptvariante
  erreicht sie, wo sie deren Wert hatten. „Variante hinzufügen“ legt den Ordner an und verschiebt die Dateien hinein
  (Sidecars und Ids gehen in `asset.json`), Herausnehmen legt die Datei mit eigenem Sidecar daneben, ein Paket mit
  nur noch einer Variante wird wieder Einzeldatei; Variantengruppen eines Pack-Imports werden Pakete; Verschieben
  im Vault nimmt das ganze Paket. Jede Variante hat ihre Id (Platzierungen finden sie auch nach Verschieben im
  Finder), eine Innenansicht steht mit ihrem Dateinamen im Paket. „Eigene Klangdatei …“ im Asset-Editor kopiert
  eine Tondatei in den Ordner (neue IPC `library:pickPackageSound`: Dateidialog, nur Tondateien, nur in einen
  Paketordner der Bibliothek); im Klangfeld stehen die eigenen Klänge unter „Im Asset“. Das Asset-Protokoll liefert
  die Medien des Pakets, `asset.json` nicht. In der App geprüft (Paket aus zwei Assets, eigener Klang im Editor
  gewählt und als `file` gespeichert). Ein einzelnes Asset kommt nur als Variante in einen Paketordner (das
  Ordnerfeld weist ihn ab); die letzte Variante eines Pakets mit eigenem Klang bleibt darin. Offen: Pakete im
  Kampagnen-Export (mit DC-174); eine herausgenommene Variante, die den eigenen Klang des Pakets nutzte, verweist
  weiter per Pfad darauf; Prüfung durch den DM.
- ✓ **DC-173 Texturen und Packs:** eigene Texturen in `textures/<art>/<unterart>/`, Unterarten in den
  Werkzeug-Panels; Grundset und eigene Packs im Aufbau der Bibliothek, Regeln fremder Packs mit Unterart; Pack-Assets
  über Einstellungen in der Bibliothek anpassen; `audio/` und `handouts/` als eigene Ebenen.
  DM 2026-12-01: Das **Grundset zieht um** in `packs/Grundset/textures/<art>/<unterart>/`; Kartenverweise auf den alten
  Aufbau (`pack:Grundset/<art>/<datei>`) bildet die App beim Lesen still auf die neuen ab (feste Tabelle, bewusste
  Ausnahme von E-103). **Eigene Texturen** in `library/textures/…` werden **per Id** verwiesen wie Assets (E-107).
  **Pack-Assets anpassen** (L-12) kommt mit DC-173. **Packs** im neuen Aufbau dürfen auch `audio/` und `handouts/`
  haben; die App zeigt deren Klänge und Handouts.
  Stand (a): Das Grundset liegt als `packs/Grundset/textures/<art>/<unterart>/` (Unterarten wie §4.4; Boden nach
  Biom); ein schon installiertes Grundset zieht beim Start um (neu hingelegt, alte Datei in den Papierkorb, vom DM
  gelöschte bleiben weg, Einstellungen je Datei folgen); `pack:Grundset/<art>/<datei>` in Karten und Szenen liest die
  App als den neuen Pfad (`STARTER_MOVED`). Pack-Texturen haben eine Unterart (Ordner unter dem Art-Ordner, oder
  `subkind` in Regel bzw. Datei-Einstellung von `pack.json`); die Werkzeug-Panels Boden, Muster, Wände, Öffnungen und
  Pfade filtern danach. In der App geprüft (Umzug im Testordner, alte Karte zeigt ihren Boden, Filter „Treppen“).
  (b): Eigene Texturen in `library/textures/<art>/<unterart>/` erscheinen in den Werkzeug-Panels (Art und Unterart
  aus den Ordnern, im Texturen-Panel „Eigene“, ohne Art-Menü); Karten verweisen per Id auf sie (Bodenslots, Muster,
  Wände, Öffnungen, Pfade, Gebäude, Lava-Kruste – `{id, path}`, die Id im Sidecar `assetKind: texture`, beim ersten
  Verweis); fehlt eine, bietet der Zuordnen-Dialog die eigenen Texturen an. In der App geprüft (Wand mit eigener
  Textur gezeichnet, per Id gespeichert).
  (c): DM 2026-12-01: Pack-Inhalte **live aus dem Pack**. Packs dürfen Klänge enthalten (Scan und Asset-Protokoll für
  hinzugefügte Packs: Bilder, Videos, Klänge); alles, was keine Textur ist, zeigt die App als Pack-Inhalt: Klänge,
  Handouts (Ordner `handouts`), Effekte (Videos), sonst Requisiten – mit Unterart aus `assets/<unterart>/` bzw.
  `audio/<unterart>/` und den Ordnern als Tags. Der Vault zeigt sie, wenn das Pack im Browser („Packs“) gewählt ist
  (nur lesen: Ändern und Verschieben weist er mit Hinweis ab); das Asset-Panel der Kartenschmiede wählt ein Pack, die
  Klangauswahl gruppiert Pack-Klänge je Pack. Platzierungen und Klänge verweisen mit `pack:<Pack>/<Pfad>`. In der App
  geprüft (Testpack mit Asset, Klang, Handout; Asset auf der Karte platziert und gespeichert, Klang lädt).
  (d) L-12: „Anpassen …“ an einem Pack-Asset (Requisite, Effekt) legt ein Paket in `assets/<unterart>/` an, dessen
  Variante das Pack-Bild ist (`"main": "pack:<Pack>/<Pfad>"`, nichts wird kopiert); seine Einstellungen (Licht, Klang,
  Maske …) gelten für alle Platzierungen des Pack-Bilds. Es erscheint als Asset der Bibliothek (nicht doppelt unter
  dem Pack), weitere Varianten – eigene oder Pack-Bilder – kommen wie sonst dazu; Herausnehmen der letzten entfernt
  die Anpassung. Pakete halten ihre Varianten dafür mit vollem Pfad. In der App geprüft (Truhe angepasst, Kerzenlicht
  im Paket, die platzierte Truhe hat es). Offen: Pack-Klänge im Soundboard selbst (heute über die Klangauswahl), das
  Grundset als Pack mit Assets und Klängen, Vorschaubilder von Pack-Assets nach einem Pack-Update neu erzeugen (sie
  tragen keine Größe und Zeit), Prüfung durch den DM.
- ✗ **DC-174 Export je Ding** (zurückgestellt, DM 2026-12-01: „Export vorerst verwerfen, kommt später“): Karte (mit
  benutzten Assets, Texturen, Klängen), Asset, Kreatur, Charakter als Archiv; „Als Pack exportieren“. Schon
  entschieden (Interview 2026-12-01): Import über „Archiv importieren“ und Ziehen auf Katalog/Vault; ins Archiv kommt
  nur Eigenes, benutzte Packs stehen als Liste darin (fehlende → Platzhalter); „Als Pack exportieren“ macht aus einer
  Auswahl eine `.zip` im Pack-Aufbau; ist ein Ding schon da (gleiche Id), fragt der Import je Ding „Ersetzen“ (alte
  Version in den Papierkorb) oder „Beide behalten“; Pack-Archive kommen nach `library/packs/<Name>/`; auslösen im
  Menü der Karte (Katalog), im Vault, bei Kreaturen/Charakteren und in einem zentralen Export-Dialog. Offen: Umfang
  einer Karte, Kampagnen-Export mit Assets/Texturen, Felder des Pack-Dialogs.

### Pausiert bis nach DC-170: Neuer Karteneditor (E-102)

Je Stufe soll der Editor schon brauchbare Karten erlauben. Dateien, Format und Migration: `docs/KARTENEDITOR-DATEIEN.md`
(vom DM an der Testkarte freigegeben, 2026-11-30). Abschnitte 3.3 und 3.9 bleiben ruhend.

**Stufe 1**

- ✓ **DC-162 Altstände entfernen** (E-103): alle Migrationen (Karte, Szene, Asset), ausgemusterte Felder und die
  Sonderlogik für frühere Entwicklungsstände (Elemente und Figuren auf Ebenen oder Stockwerken der alten
  Kartenschmiede) aus Code und Tests entfernt; Dateien älterer Version werden nicht gelesen (Grund „older“, Hinweis im
  Protokoll); die Kartendatei eines Bildes in älterer Version zählt im Katalog als nicht vorhanden und wandert beim
  Neuanlegen in den Papierkorb. Zustände nicht gezeigter Elemente bleiben nur noch für das Beiseitegelegte aus E-102
  erhalten.
- ✓ **DC-143 Datenmodell und Migration** (E-102): Kartendatei Version 19 mit Stockwerken (Untergrund, Muster,
  Wände als Linienzüge, Öffnungen, Pfade, Bereiche, Licht, Klänge, Assets, Startnebel je Stockwerk), Szene Version 16
  (Nebel, Startnebel und eigene Elemente je Stockwerk, `tvStorey`, Stockwerk je Figur); die zuerst gebaute
  Migration (an der Testkarte in der App geprüft) entfiel mit E-103 (DC-162). Die App arbeitet weiter auf der flachen Form
  des gezeigten Stockwerks; was die alten Werkzeuge nicht können, liegt beiseite und geht unverändert zurück (auch
  beim Duplizieren, dort mit neuen Ids). Frei stehende Öffnungen speichern ihre Endpunkte; Wände in `overrides` und
  `added` einer Szene bleiben bis DC-148 Strecken. Stockwerk wählen (TV, Nebel je Stockwerk) kommt mit DC-160.
- ◐ **DC-144 Texturbibliothek und Packs** (E-102): Packs in `library/packs/<Pack>/` und per „Paket hinzufügen“ angemeldete
  Ordner außerhalb (je Gerät in `packs.json` im Datenordner der App, nur gelesen; Asset-Protokoll und Scan prüfen
  den echten Pfad, Verweise nach außen zählen nicht); Art je Bild aus `library/packs/<Pack>.pack.json` (Einzelbild,
  Regeln, Art-Ordner, sonst Asset), fertige Regeln für Forgotten Adventures, WebP vor PNG/JPG; Verweise
  `pack:<Pack>/<Pfad>`; das Grundset wird beim ersten Start als Pack angelegt (nie überschreibend, Gelöschtes kommt
  nicht wieder, neuere Versionen ergänzen); Panel „Texturen“ in der Kartenschmiede (Pakete, Suche, Art-Filter,
  Kacheln, Rechtsklick „Art ändern“). Nach dem Review: angemeldete Ordner liefern nur Bilder und Videos aus;
  Laufwerkswurzeln, Ordner mit dem Wurzelordner oder den App-Daten, Ordner im Wurzelordner, ungeeignete und doppelte
  Paketnamen werden mit Begründung abgelehnt; Grundset-Dateien atomar. Offen: ein Index für große Packs (heute wird
  bei jedem Start neu gelesen), Vorschaubilder (heute die Bilder selbst, höchstens 240 auf einmal), die Vault-Art
  „Textur“ als Muster zeigen, die übrigen Bilder eines Packs als Assets im Vault.
- ◐ **DC-145 Ribbon und Werkzeug-Panels** (E-102): Reiter Karte · Design · Objekte · Nebel; je Werkzeug ein Panel
  rechts (Auswählen, Wände, Bereiche, Licht, Raster einmessen, Assets, Texturen, Nebel) – ein Ribbon-Knopf oder ein
  laufender Befehl öffnet sein Panel und klappt die anderen Werkzeug-Panels zu; die Befehle (Wand zeichnen, Bereich,
  Einfügen, Einmessen, Platzieren) stehen im Panel statt über der Karte (im Spiel bleibt Platzieren über der Karte);
  Browser und Eigenschaften links. Nachtrag DM 2026-11-30: alle geplanten Werkzeuge stehen im Ribbon (Karte:
  Generator; Design: Auswählen, Wände, Öffnungen, Muster, Gebäude, Höhle, Dach; Terrain: Untergrund, Wasser, Pfade,
  Material; Objekte: Assets, Streuen, Licht, Bereiche, Klänge), noch nicht gebaute ausgegraut mit ihrer Stufe; ein
  Werkzeug wählen macht es sofort aktiv, seine Optionen stehen immer im Panel (eine Änderung aktiviert das Werkzeug),
  nach OK bleibt es aktiv (Wände, Bereiche), Abbrechen verwirft nur die laufende Zeichnung, ein Werkzeugwechsel
  übernimmt schon gezeichnete Wände. Nachtrag DM 2026-12-01: im Karteneditor ist **nur das Panel des gewählten
  Werkzeugs** zu sehen, die übrigen Werkzeug-Panels sind ausgeblendet (nicht nur zugeklappt) und kommen mit ihrem
  Werkzeug an ihren Platz zurück; Werkzeuge ohne Panel (Auswählen in der Leiste, Verschieben, Messen) zeigen keines; ein
  beendeter Befehl lässt sein Panel stehen (Assets nach dem Platzieren); „Texturen“ zählt nicht als Werkzeug-Panel und
  bleibt, bis der DM es ausblendet (DM 2026-12-01).
  **Zeichenmarkierung** wie in Dungeondraft (DM 2026-12-01): ein kleiner Ring mit Punkt zeigt, wo der nächste Punkt
  hinkommt (Wände, Pfade, Gebäude, Muster außer Pinsel, Bereiche außer Lasso, frei stehende Öffnungen), eingerastet wie
  das Werkzeug einrastet; orange zeichnen, rot wenn Alt ausschneidet (Gebäude, Muster, Bereich abziehen), weiß wenn Alt
  frei setzt (Wände, Pfade, Bereiche, Öffnungen) – vom DM bestätigt. Offen: das Ebenen-Panel mit den Muster-Ebenen (DC-147), die
  Musterauswahl je Werkzeug mit den neuen Werkzeugen.
- ◐ **DC-146 Untergrund-Pinsel** (E-102): wie Dungeondrafts Terrain Brush – Panel „Untergrund“ (Ribbon TERRAIN):
  4 Slots bis 8 („Slots erweitern“), gewählter Slot hervorgehoben, Textur je Slot über die Rastertaste aus den
  Untergrund-Texturen der Bibliothek; Halten malt, je länger, desto mehr, Texturen ersetzen einander; Größe
  (Regler, `[` `]`, Shift+Rad – das Rad allein zoomt wie überall), Intensität, „Weiches Überblenden“ (aus:
  organisch, helle Teile einer Textur setzen sich zuerst durch); Biome (Gemäßigt, Wüste, Sumpf, Winter, Dungeon)
  setzen die ersten vier Slots; „Füllen“; Alt radiert nur bei Bildkarten (DM 2026-11-30). Eine Karte ohne Slots
  bietet die vier gemäßigten Slots an und behält sie beim ersten Malen. Slots und Überblenden stehen im Stockwerk
  der Kartendatei, die Gewichte als PNG in `<karte>.data/` (eigener PNG-Codec ohne Abhängigkeit, schmaler
  IPC-Kanal `map:writeData`: nur Kartendateien direkt in der Bibliothek, feste Namen, Größengrenze, Ordner
  wirklich in der Bibliothek, atomar – DM 2026-11-30). Ein Strich, ein Slot-Wechsel, ein Biom und „Füllen“ sind je
  ein Undo-Schritt. Die Ebene liegt über dem Kartenbild, unter Raster, Assets, Licht und Nebel – nur im DM-Fenster.
  Papierkorb, „Duplizieren mit allem“ und der Kampagnen-Export nehmen den `.data`-Ordner einer Karte mit, der
  Import legt ihn zur Kartendatei (umbenannt mit ihr; behält die Bibliothek ihre eigene Karte, bleibt deren
  Gemaltes; gleich ist eine Karte nur mit gleichem Gemaltem, sonst kommt sie umbenannt; ein zurückgebliebener
  `.data`-Ordner ohne Karte wird nie vermischt) – DM 2026-11-30. Offen: der TV zeigt den Untergrund erst mit dem Kartenbild beim Speichern (DC-152);
  Undo kopiert die Gewichte je Strich ganz und das Malen lädt beide Gewichte-Texturen je Bild neu hoch (bei sehr
  großen Karten speicher- und zeithungrig – später nur den geänderten Ausschnitt).
- ◐ **DC-147 Muster-Flächen** (E-102): wie Dungeondrafts Pattern Tool – Panel „Muster“ (Ribbon DESIGN): Rechteck,
  Kreis, Freiform (Punkte klicken, Shift biegt die zuletzt gezogene Linie zur Maus, Klick auf den ersten Punkt oder
  Enter schließt, Rücktaste nimmt den letzten Punkt zurück), Pinsel; Textur aus den Muster-Texturen der Bibliothek,
  Drehung, Farbe (Tönung, zurücksetzbar), Deckkraft, Umrandung, weicher Rand; „Punkte bearbeiten“ (Ecken ziehen,
  Klick auf eine Kante fügt eine hinzu, Entf löscht die Ecke unter dem Zeiger). Entscheidungen DM 2026-11-30:
  **erst ohne Ebenen** (alle Muster in Zeichenreihenfolge, `drawLayer` 100), **Alt schneidet Löcher in alle Muster**,
  die die Form berührt (auch mit dem Pinsel), **Pinselstriche verschmelzen** mit berührenden Mustern gleichen
  Aussehens, **Punkte bearbeiten mit DC-147**. Jede Form, jeder Strich, jede Punktänderung ist ein Undo-Schritt; die
  Muster stehen im gezeigten Stockwerk der Kartendatei. Darstellung über dem Untergrund, unter dem Raster – nur im
  DM-Fenster (TV mit DC-152). Eine Kachel deckt 2 Felder. Nach dem ersten Test (DM 2026-11-30): der Pinsel malt
  sofort sichtbar (das Muster wächst beim Malen, kein Pfad); in „Punkte bearbeiten“ wählt ein Klick einen Punkt
  (Entf löscht nur ihn) oder ein Muster (Entf löscht es ganz), ein Klick auf eine Kante setzt einen Punkt, der sich
  mit demselben Klick weiterziehen lässt; „Aussehen“ steht oben unter den Formen, die Texturen darunter. Offen:
  erneute Prüfung durch den DM; Ebenen und Ebenen-Panel
  später; Verschieben/Drehen/Löschen fertiger Muster mit dem Auswahlwerkzeug (DC-150); Dungeondrafts „reine Farbe“
  als Muster.
- ◐ **DC-148 Wände** (E-102): Stile, Stärke, Farbe, Schatten, runde Ecken, über/unter; Kurven mit Shift, Strg verbindet,
  T-/X-Kreuzungen; jede Wand Sichtwand (abschaltbar). Entscheidungen DM 2026-11-30: neue Wände **immer mit Textur**
  (wie Dungeondraft; „Nur Sicht“ als Stil wählbar); **Stärke im Panel**; **Lage links/mittig/rechts** vom gezeichneten
  Strich als Feld `align` (Kartendatei **Version 20**; Karten der Version 19 werden nach E-103 nicht mehr gelesen);
  Türen, Fenster, Geheimtüren und Klippen **sofort heraus** aus dem Wand-Werkzeug (Öffnungen mit DC-149, Klippen als
  Pfad in Stufe 2); Punkte bearbeiten über das Auswahlwerkzeug (DC-150). Sichtwände entstehen für die Sicht aus allen
  Wandlinien (auch gebogenen), nicht nur aus einfachen Strecken. Stand: das Wand-Werkzeug zeichnet Wandlinien wie
  Dungeondraft (Punkte klicken, Shift biegt die letzte Strecke, auf dem ersten Punkt schließt sich die Wand, Enter/
  Doppel-/Rechtsklick beendet, Rücktaste nimmt den letzten Punkt zurück, Strg an einem Ende setzt fort bzw. verbindet;
  Punkte rasten an Wandenden und Rasterecken, ohne Einrasten auch auf Wände für T-/X-Kreuzungen, Alt frei); Panel mit
  Stärke, Lage, Farbe, Reihenfolge, Schatten, runden Ecken, Sicht und den Wandstilen samt „Nur Sicht“; Wände gleichen
  Aussehens werden als eine Fläche gezeichnet (nahtlose Ecken und Kreuzungen), „Nur Sicht“-Wände zeigt die Kartenschmiede
  als Linie; jede Wand blockiert Sicht und Licht entlang ihrer Mitte (auch auf dem TV). Offen: Prüfung durch den DM;
  Öffnungen in Wänden (DC-149); Bearbeiten über die Auswahl (DC-150); die Wände auf dem TV als Bild (DC-152).
- ✓ **DC-150 vorgezogen** (DM 2026-11-30): direkt nach DC-148. **Das Auswahlwerkzeug ersetzt „Punkte bearbeiten“** in
  den Werkzeugen: ein ausgewähltes Element (Muster, Wand, Bereich …) zeigt seine Punkte – ziehen, Klick auf eine Kante
  fügt einen hinzu, Entf löscht den gewählten Punkt bzw. das ganze Element; die Zeichenwerkzeuge zeichnen nur noch
  („Punkte bearbeiten“ im Muster-Panel fällt dann weg). Stand: „Auswählen“ wählt in der Kartenschmiede auch Muster
  und Wandlinien (Wände vor Assets, Muster unter Assets und über Bereichen); ein gewähltes zeigt seine Punkte – ziehen
  (rastet am Raster, Alt frei), Klick auf eine Kante setzt einen Punkt und zieht ihn mit demselben Klick, Entf löscht
  den gewählten Punkt bzw. das Ganze; ein Muster verschiebt sich durch Ziehen, eine Wand mit **Strg + Ziehen** (DM
  2026-11-30: ein Druck auf eine gewählte Wand setzt einen Punkt), feldweise beim Einrasten; eine Biegung bleibt
  erhalten, wenn ein Punkt in sie gesetzt wird; Esc wählt ab; jede Änderung ein Undo-Schritt; eine andere Auswahl,
  ein Ebenen-/Szenenwechsel oder ein Undo, das das Element entfernt, hebt die Wahl auf; „Punkte bearbeiten“ ist aus dem
  Muster-Panel heraus. Im Eigenschaften-Panel lassen sich Stil bzw. Textur und das Aussehen eines gewählten Musters
  oder einer gewählten Wand tauschen (dieselben Optionen wie im Werkzeug; ein gezogener Regler ist ein Undo-Schritt)
  und das Element löschen. **Bereiche** gehen über dieselbe Punktbearbeitung: ein Klick wählt sie (Eigenschaften zeigen
  den Bereich), Punkte ziehen, Klick auf eine Kante setzt einen, Entf löscht Punkt bzw. Bereich, **Strg + Ziehen**
  verschiebt ihn (ein Raum wird sonst leicht versehentlich verschoben). **Einfache Wände früherer Karten** ebenso als
  Kette: ein Klick wählt die ganze Kette (Umschalt: einzelne Wände), ein Endpunkt zieht alle dort verbundenen Enden und
  ist danach gewählt, ein Druck auf die gewählte Kette setzt dort einen Punkt (die Wand wird geteilt) und zieht ihn,
  Entf löscht den gewählten Punkt (zwei Wände dort werden eine gerade, ein freies Ende nimmt seine Wand mit), Strg +
  Ziehen verschiebt die Kette. Der Doppelklick auf der Karte fällt weg (Bereich bearbeiten bleibt in den
  Eigenschaften und im Browser). Mehrfachauswahl, Drehen/Skalieren und Kopieren/Einfügen für Muster und Wandlinien
  sind vorerst nicht nötig (DM 2026-11-30). **Filter nach Art** (wie Dungeondrafts Auswahlfilter): das Panel
  „Auswählen“ (jetzt auch für das Werkzeug „Auswählen“) zeigt unter „Wählbar“ Assets, Wände, Öffnungen, Gebäude,
  Pfade, Wasser, Muster, Bereiche, Licht und Klänge; was aus ist, trifft ein Klick in der Kartenschmiede nicht (in
  der Szene wählt Auswählen weiter alles). In der App geprüft (Wände aus: Klick auf die Wand wählt nichts).
- ◐ **DC-149 Öffnungen** (E-102): Art (Tür, Fenster, Geheimtür, Loch) und Aussehen getrennt, in Wand oder frei, Breite,
  umdrehen, Startzustand. Stand: Panel „Öffnungen“ (Ribbon DESIGN) wie Dungeondrafts Portale – Art, Aussehen (Bilder der
  Bibliothek oder „Ohne Bild“; eine Art bringt ihr passendes mit), Breite, Umdrehen, „Startet offen“, frei stehend
  (ziehen von Ende zu Ende); ein Klick auf eine Wandlinie setzt die Öffnung auf deren Mitte (Vorschau beim Überfahren).
  Die Wand bekommt dort eine Lücke (Körper und Sicht), Tür/Fenster/Geheimtür füllen sie mit ihrer Sichtlinie (Tür zu:
  blockiert), ein Loch lässt sie offen; das Bild sitzt in der Lücke. Türen schalten wie bisher im Spiel; der Zustand
  steht in den Türen der Szene, sonst gilt der Startzustand der Karte. „Auswählen“ wählt eine Öffnung, schiebt sie
  entlang ihrer Wand (auch auf eine andere), ändert Art/Aussehen/Breite/Umdrehen/Startzustand (Eigenschaften), löscht
  sie; eine gelöschte Wand nimmt ihre Öffnungen mit (auch wenn sie über ihre Punkte verschwindet). Eine Wand, die am
  Anfang weitergezeichnet oder an eine andere gehängt wird, behält bzw. übernimmt deren Öffnungen an ihrer Stelle; eine
  Öffnung reicht nie um eine Ecke. Eine entdeckte Geheimzone öffnet auch die Geheimtüren dieses Werkzeugs. Öffnungen
  bleiben beim Laden immer Öffnungen (nie flache Strecken). Mit Einrasten (DM 2026-12-01) beginnt eine Öffnung auf
  einer Wand an der nächsten Rasterlinie – eine Tür von einem Feld füllt das Feld unter dem Zeiger, eine von zwei
  Feldern sitzt mittig auf einem Rasterpunkt –, beim Setzen wie beim Verschieben; Alt setzt sie frei. Frei stehende Öffnungen drehen (DM-Wunsch wie Dungeondraft): gewählt mit „Auswählen“, Umschalt + Mausrad um
  ihre Mitte, 15° je Raste, Alt 1°; schnelle Rasten sind ein Undo-Schritt (in der App geprüft). Offen: Prüfung durch den DM; Öffnungen auf den einfachen Wänden
  früherer Karten; Licht durch Fenster/offene Türen getrennt
  schaltbar („Block Light“).
- ✓ **DC-150 Auswahlwerkzeug** (E-102): ein Werkzeug für alles, Filter nach Art, verschieben/drehen/skalieren, Ebene und
  Stil tauschen, löschen, kopieren/einfügen. DM 2026-12-02: Ein **Rahmen**, mit „Auswählen“ ins Leere aufgezogen,
  wählt alles, was ganz darin liegt (nach dem Filter; Umschalt fügt hinzu, Alt nimmt weg) – auch verschiedene Arten
  zugleich. **Drehen und Skalieren** über Griffe an einem Rahmen um die Auswahl: Eckgriffe skalieren (Seitenverhältnis
  fest, Umschalt frei), ein Drehgriff dreht (15°-Raste, Alt frei); jeder Zug ein Undo-Schritt. **Ebene und Stil**
  ändern die Eigenschaften (schon vorhanden, auch für mehrere). Schritte: (a) gemischte Auswahl, Rahmen,
  Eigenschaften der gemischten Auswahl, Löschen, Strg-Ziehen bewegt alles Gewählte; (b) Griffe zum Drehen und
  Skalieren; (c) Kopieren/Einfügen des Gewählten als Ganzes.
  Stand (a): Ins Leere gezogen zieht „Auswählen“ einen Rahmen; gewählt wird, was ganz darin liegt (Filter, ohne
  Gesperrtes und Ausgeblendetes; einfache Wände früherer Karten nicht), Umschalt fügt hinzu, Alt nimmt weg. Eine Art
  bleibt deren gewohnte Auswahl (Eigenschaften mit gemeinsamen Feldern); mehrere Arten sind eine gemischte Auswahl:
  gestrichelt markiert, im Browser hervorgehoben, die Eigenschaften zeigen die Arten mit Anzahl (Klick wählt nur
  diese), Ausblenden, Sperren, Löschen. Umschalt-Klick fügt ein Element jeder Art hinzu oder nimmt es weg. Entf
  löscht alles Gewählte, Strg-Ziehen im Rahmen der Auswahl bewegt alles (feldweise beim Einrasten, Alt frei) –
  je ein Undo-Schritt; eine Wand nimmt ihre Öffnungen mit, ein Gebäude seine Dächer. Kern `core/transform.ts`
  (verschieben, drehen, skalieren je Art; Öffnungen behalten ihren Anteil an der Wand). In der App geprüft.
  Stand (b): Um das Gewählte liegt ein gestrichelter Rahmen (nicht bei einem einzelnen Asset, das seinen Drehgriff
  hat): Eckgriffe skalieren vom gegenüberliegenden Eck (gleichmäßig, Umschalt frei; nie durch das Eck hindurch), der
  runde Griff darüber dreht um die Mitte (15°-Raste, Alt frei); Assets drehen und wachsen mit, die Textur von Mustern,
  Materialien und Gebäudeböden dreht mit, ein Dachfirst ebenso. Je Zug ein Undo-Schritt. In der App geprüft.
  Stand (c): Strg+C/X (und Menü, Knöpfe im Panel „Auswahl“) nehmen ohne aufgezogene Auswahlfläche das Gewählte als
  Ganzes: alle Arten außer Übergängen (sie führen in ein anderes Stockwerk); eine Wand bringt ihre Öffnungen mit, ein
  Gebäude seine Dächer. Einfügen wie bisher mit Geist, 90°-Drehen und Spiegeln, alles mit neuen Ids; gespiegelt liegt
  eine Wand auf der anderen Seite ihrer Linie, eine Tür öffnet andersherum, eine Klippe behält ihre hohe Seite, eine
  Öffnung am Gebäude ihren Platz an der Wand. Eine Auswahlfläche kopiert wie bisher (E-96). In der App geprüft.
- ◐ **DC-151 Objekte** (E-102): Assets platzieren, Streuen (Pinsel mit Dichte und Zufall), Licht, Bereiche, Soundquellen in
  den neuen Panels. Entscheidungen (DM 2026-11-30): **Streuen** – im Panel mehrere Assets wählen, umschaltbar „Strich“
  (wie Dungeondraft: Klick setzt eines, Ziehen setzt viele mit Abstand) oder „Fläche“ (Pinselkreis mit Dichte je Feld);
  Drehung, Größe (von–bis) und Spiegeln zufällig; Alt löscht Gestreutes unter dem Pinsel. **Tasten** beim Platzieren
  bleiben (R, +/−, F; das Mausrad zoomt). **Klänge** bekommen ein eigenes Panel (Geräusche der Bibliothek, Suche,
  Vorhören; ein Klick setzt die Quelle; Reichweite, Lautstärke, Ein-/Ausblenden).
  Stand: Werkzeug und Panel „Streuen“ (Ribbon OBJEKTE): Assets der Bibliothek mehrfach wählen, Art Strich/Fläche,
  Pinselgröße, Dichte je Feld bzw. Abstand (0: nach Größe), Drehung und Größe von–bis, zufällig spiegeln; die Fläche
  zählt, was schon steht (erneutes Übermalen fügt nichts hinzu), Objekte halten Abstand; Alt entfernt die gewählten
  Assets unter dem Pinsel; ein Zug ist ein Rückgängig-Schritt. Werkzeug und Panel „Klänge“: eingebaute und
  Bibliotheks-Klänge (ohne Einmal-Effekte), Suche, Probehören, Radius, Lautstärke, „Zum Rand leiser“; ein Klick setzt
  die Quelle (rastet ein, Alt frei). Assets, Licht und Bereiche haben ihre Panels schon. In der Fläche halten Objekte
  jetzt auch Abstand nach ihrer Größe (größtes gewähltes bei mittlerer Größe, × 0,8) oder nach dem eingestellten
  Abstand, der in beiden Arten im Panel steht (in der App geprüft: 2×2-Fässer bei Dichte 3 liegen ~2 Felder
  auseinander). Offen: Prüfung durch den DM; Licht-Optionen wie Dungeondraft (Stärke, Schatten) erst mit
  Licht-Blockern.
- ◐ **DC-152 Kartenbild beim Speichern** (E-102): je Stockwerk 140 px je Feld neben der Kartendatei; TV und Katalog nutzen es.
  Entscheidungen (DM 2026-11-30): Türen und Fenster zeichnet der TV live mit ihrem Zustand (nicht im Bild), eine
  Geheimtür ist im Bild Wand und erscheint auf dem TV erst offen; große Karten bekommen weniger px je Feld (höchstens
  64 Mio. Pixel, 16 383 px je Seite); gemalt wird nach jedem Speichern mit geänderter Bebauung; die App darf dafür
  `<stockwerk>.render.webp` in den Datenordner der Karte schreiben, der TV bekommt nur das Bild seines Stockwerks.
  Stand: das Bild entsteht (Untergrund, Muster, Wände mit Lücken, Geheimtüren als Wand) außerhalb des Bildschirms in
  Kacheln, nach dem Speichern, nur bei Änderung; fehlt es beim Öffnen, wird es gemalt; Duplizieren, Export und Import
  nehmen es mit. Der TV zeichnet es über dem Kartenbild oder -video (eine gebaute Karte bekommt ihre Größe aus dem
  Frame, also auch Raster, Nebel und Licht); Tür- und Fensterbilder kommen live mit ihrem Zustand (offen um ihr
  Scharnier geschwenkt, wie jetzt auch in der Ansicht des DM), eine Geheimtür erst offen; solange die Kartenänderungen
  auf den DM warten (E-30), bleibt auf dem TV das Bild, das er mit der Karte bekam. Der Katalog zeigt als Vorschau
  Kartenbild + gebautes Bild (eine gebaute Karte das gebaute allein); die Vorschau entsteht neu, wenn sich eines der
  beiden ändert. Eine offene Geheimtür: der TV schneidet ihre Lücke aus dem Bild (DM 2026-11-30); bei einer gebauten
  Karte ist sie vorerst schwarz (offen: dort den Untergrund zeigen). Offen: Prüfung durch den DM (TV am echten Fernseher, große Karten); Stockwerke wählen (DC-160).
- ✓ **DC-164 Werkzeugleiste in der Karte** (DM 2026-11-30): eine kleine Leiste unten mittig über der Karte, wie die
  Navigationsleiste in Fusion 360 und die Leiste unter Dungeondrafts Karte – Raster an/aus, Einrasten an/aus (Schalter
  mit Punkt), Animation an/aus (DM 2026-12-01: nur im Fenster des DM; hält alles an – Flackern, lebenden Nebel,
  Videos), Auswählen, Verschieben, Einpassen; in Kartenschmiede und Spieltisch, sobald eine Karte offen ist (nicht
  über dem Katalog). Ergänzt die HUD-Regel der UI-Richtlinie (sonst nichts Dauerhaftes über der Karte).
- ◐ **DC-163 Leere Karte** (E-102, DM 2026-11-30): ein Klick auf „Neue Karte“ im Katalog legt eine Karte ohne
  Kartenbild an (der Pfeil daneben: „Kartendatei laden“, „Aus bestehender Karte“ – DM 2026-11-30), wie Dungeondraft: Name, Breite × Höhe in Feldern (1–200, Standard 30 × 20, Raster 70 px), ein
  Biom für den Untergrund. Es entsteht `library/<name>.map.json` ohne `ground.media`, mit den vier Slots des Bioms;
  ohne Gewichte-Datei füllt der erste Slot den Boden (nichts geschrieben, bis gemalt wird). Der Katalog zeigt sie
  ohne „Kopie“, mit Untergrund-Symbol; sie öffnet sich nach dem Anlegen sofort (wie jede neue Karte aus „Neue Karte“:
  aus Datei, aus bestehender Karte – DM 2026-11-30); Szenen lassen sich darauf anlegen; „Duplizieren → nur die Karte“ behält
  ihre Slots. Ein Name, dessen Karte im Papierkorb liegt, aber ihren `.data`-Ordner zurückließ, wird nicht neu
  vergeben (sonst erbte die neue Karte das alte Gemalte). Offen: der TV zeigt eine solche Karte erst
  mit dem Kartenbild beim Speichern (DC-152), bis dahin nur Nebel und Figuren; das Katalog-Vorschaubild ebenfalls
  mit DC-152. Mit behoben: aus dem Katalog geöffnet wurde eine Karte mit der Größe des Katalog-Layouts eingepasst
  und ragte unten aus der Ansicht; ändert sich die Ansicht kurz nach dem Einpassen, wird jetzt nachgepasst.
- ✓ **DC-153 Grundset** (E-102): 198 eigene Texturen aus `archive/kartenschmiede-v1` nach Art in
  `app/src/textures/<art>/` (Untergrund mit Biom-Sets, Muster, Wände, Öffnungen, Pfade, Materialien; die 156
  Klippen-Bänder bleiben im Archiv, DM 2026-11-30), Herkunft im README, Liste `builtin:textures/<art>/<name>` mit Varianten. Wasser wie Dungeondraft über
  Farben (DM 2026-11-30): Fluss, Tiefwasser und Eis sind Muster, Uferränder Materialien, Schaum ein Asset. Die 45
  Objekte des Archivs (Streu-Objekte, Säulen, Turm, Schaum) kommen mit den eingebauten Assets des Vaults (DC-151);
  neue gemalte Texturen später.

**Stufe 2** – Reihenfolge (DM 2026-11-30): Pfade → Gebäude → Wasser → Höhle (Pfade bringen die Klippen zurück, die
seit DC-148 nicht mehr gezeichnet werden können).

- ◐ **DC-154 Gebäude** (E-102): Umriss (Rechteck, Kreis, frei) → Boden und Wand, Alt schneidet heraus, Punkte bearbeiten.
  Entscheidung (DM 2026-11-30): ein Gebäude ist ein **eigenes Element** wie in Dungeondraft (Umriss + Bodentextur +
  Wandstil; Boden und Wände folgen gemeinsam dem Umriss; später hängt das Dach daran, DC-160) – neue Liste in der
  Kartendatei, neue Version. Weiter (DM 2026-11-30): Überlappt ein Gebäude ein gleich aussehendes, **verschmelzen** sie;
  die Wand liegt **mittig** auf dem Umriss. Weiter (DM 2026-12-01): Gebäude verschmelzen auch, wenn sie nur eine Kante
  teilen (nur eine Ecke: nicht), und auch bei anderem Aussehen – das ganze Gebäude übernimmt das zuletzt gezeichnete.
  Stand: Werkzeug und Panel „Gebäude“ (Ribbon DESIGN): Rechteck, Kreis, Freiform (Umschalt biegt, Enter oder Klick auf
  den ersten Punkt schließt), Alt schneidet aus allen berührten Gebäuden aus (ein Innenhof bekommt eine eigene
  Wand); Wände: Stärke, Farbe, Schatten, runde Ecken, Wandstil oder „Nur Boden“; Boden: Drehung, Farbe, Bodentextur
  (die Muster-Texturen) oder „Kein Boden“. Die Wände sind geschlossene Wandzüge je Ring des Umrisses
  (`<gebäude>~<n>`): sie blockieren die Sicht, werden wie Wände gezeichnet und nehmen Türen und Fenster auf (Werkzeug
  „Öffnungen“); ändert sich der Umriss (Verschmelzen, Ausschneiden, Punkte), bleibt eine Tür, wo sie auf der Karte war,
  und geht nur, wenn dort keine Wand mehr ist. Der Boden liegt unter den Mustern; beides kommt ins Kartenbild für den
  TV. „Auswählen“ wählt ein Gebäude auf seinen Wänden oder auf seinem Boden (liegt dort ein Bereich, gewinnt der
  Bereich): Punkte ziehen, Kante klicken setzt einen Punkt, Entf löscht Punkt oder Gebäude (mit seinen Türen),
  Strg+Ziehen verschiebt; im Eigenschaften-Panel bleiben Boden und Wände änderbar.
  Kartendatei Version 21 (`buildings` je Stockwerk; eine Öffnung darf auf `<gebäude>~<n>` verweisen). In der App geprüft.
  Offen: Prüfung durch den DM; das Dach (DC-160).
- ◐ **DC-155 Höhle** (E-102, E-108): Graben und Aufsprengen mit dem Pinsel, Wände entstehen aus der Fläche. Entscheidung
  (DM 2026-11-30): **wie Dungeondraft als gemalte Maske** (feines Raster neben der Kartendatei, wie die
  Untergrund-Gewichte); Rand, Boden und Sichtwände werden daraus berechnet; keine Punktbearbeitung. Einzelheiten E-108.
  Stand (a): Kartendatei Version 26 mit `cave` je Stockwerk, Maske `<stockwerk>.cave.png` (8 Punkte je Feld, gelesen
  beim Zeigen der Karte, geschrieben beim Speichern, wie die Untergrund-Gewichte; der Hauptprozess nimmt den Namen an).
  Werkzeug und Panel „Höhle“ (Ribbon TERRAIN): Pinsel (Größe, Shift+Rad, [ ]), Rechteck, Ellipse, Vieleck; Alt füllt
  zurück; das erste Graben gibt dem Stockwerk seine Höhle; ein Zug oder eine Form ist ein Rückgängig-Schritt. Aussehen:
  Fels überall oder als Band (Breite), Felsfarbe, „Höhle entfernen“. Der Renderer zeichnet den Fels über dem Untergrund,
  unter den Mustern, mit weicher Kante. In der App geprüft (Tunnel mit der Maus gegraben, Ellipse, Band).
  Stand (b): Felstextur (mit der Felsfarbe getönt), Boden-Textur (sonst der Untergrund), Saum (Fels zur Kante dunkler),
  Schatten des Felsens in die Höhle, Rauheit der Kante (Rauschen), Biom-Vorgaben (Gemäßigt, Wüste, Sumpf, Winter, Dungeon:
  Felsfarbe, Fels- und Bodentextur aus dem Grundset). Die Kante wird aus der Maske berechnet (Marching Squares,
  vereinfacht; Ringe und an der Kartengrenze offen endende Züge, Krümel ausgelassen); an ihr läuft der Rand-Streifen
  (eine Pfad-Textur, Breite einstellbar), gezeichnet wie die Lava-Kruste unter den Pfaden. In der App geprüft (Dungeon-
  und Winter-Biom, Rand-Streifen).
  Stand (c): Die Kante blockiert Sicht und Licht wie Wände (als abgeleitete Wände der gezeigten Szene, nie
  gespeichert; nach Graben, Rückgängig, Entfernen und Laden neu berechnet). Das Kartenbild für den TV (DC-152) enthält
  die Höhle mit schwarzem Fels, Boden, Schatten und Rand-Streifen wie gemalt. In der App geprüft (Kartenbild nach dem
  Speichern angesehen). Nach dem Review: Sicht bleibt **zu**, solange die Maske einer Höhle nicht gelesen (oder nicht
  lesbar) ist – nichts wird gesehen oder im Nebel gemerkt; die Wände gelten je Karte und Stockwerk auch für die
  TV-Szene aus einem anderen Tab oder der Kartenschmiede; Maske und Karte teilen einen Maßstab (die Maske über die Karte
  gestreckt); ein Graben ohne Änderung ist kein Schritt, Alt füllt ohne Höhle nichts; Formen werden zeilenweise
  gefüllt. Offen: Prüfung durch den DM; der Generator (DC-159) füllt die Maske später; auf sehr großen Karten (200×200
  Felder) Band und Kante nur im geänderten Ausschnitt neu rechnen und je Rückgängig-Schritt nur einen Kanal halten.
- ◐ **DC-156 Pfade** (E-102): Breite, Glättung, Übergänge, Ebene, über/unter, „blockiert Licht“; Klippen als Pfad-Art mit
  Klippen-Sicht. Entscheidungen (DM 2026-11-30): gezeichnet **wie Wände** (Punkte, Umschalt biegt, Enter/Doppel-/
  Rechtsklick beendet, Strg setzt fort) **plus Glättung** wie in Dungeondraft; Breite, Glättung und Übergänge bleiben
  **nachträglich änderbar** (Eigenschaften); **Klippen und Pfade nutzen Pfad-Texturen im Format von Dungeondraft**
  (Streifen, z. B. die Klippen-Pfade des DM in `TestBilder`, eingebunden als Paket – lizenzierte Bilder bleiben lokal).
  Die Ebene wartet auf die Ebenen (DC-147: erst ohne Ebenen); über/unter gilt unter den Pfaden. Neue Felder → Kartendatei
  Version 21.
  Stand: Werkzeug und Panel „Pfade“ (Ribbon TERRAIN): Pfad oder Klippe, Breite, Glättung, Anfang/Ende (hart,
  ausblenden, zulaufen), über/unter, blockiert Licht (Klippen blockieren immer von unten), die Pfad-Texturen der
  Bibliothek; gezeichnet mit dem Befehl der Wände (ein fortgesetzter Pfad behält Aussehen und Richtung). Ein Pfad ist
  ein Streifen der Textur (entlang wiederholt, über die Breite gestreckt), über den Mustern, unter den Wänden, auch im
  Kartenbild für den TV. Klippen blockieren die Sicht von unten, Pfade mit „blockiert Licht“ wie Wände. „Auswählen“
  wählt Pfade (auf ihrem Streifen): Punkte, Kanten, Strg+Ziehen, Entf; im Eigenschaften-Panel bleibt alles änderbar.
  Paket-Ordner, die auf `_Paths` enden, gelten als Pfad-Texturen. Mit den Klippen-Pfaden des DM geprüft. Ein Pfad, der
  auf seinem Anfangspunkt endet, schließt sich zur Schleife und wird auch dort gerundet, der Streifen ohne Naht; ein
  gewählter Pfad zeigt seine Punkte mit dem dünnen Vieleck zwischen ihnen (wie im Video des DM aus Dungeondraft,
  2026-12-01). Beim Zeichnen ist der Pfad schon zu sehen, wie er wird – bis zum Mauszeiger, auf dem Anfangspunkt als
  geschlossene Schleife (DM 2026-12-01). Beim Zeichnen von Wänden und Pfaden zeigt der Entwurf nur die geklickten
  Punkte und bei einem gebogenen Abschnitt dessen Mitte (nicht jedes Stück der Kurve); die gestrichelte Hilfslinie zum
  Mauszeiger lässt sich in den Einstellungen (Darstellung → Kartenschmiede) abschalten, je Gerät (DM 2026-12-01). Eine
  spitze Ecke biegt weiter aus (DM 2026-12-01): so weit, dass die Kurve an ihrer engsten Stelle Glättung × halbe Breite
  rund ist – sonst klappt ein breiter Streifen innen um; begrenzt durch die Länge der Abschnitte.
  Offen: Prüfung durch den DM; Ebenen.
- ◐ **DC-157 Wasser** (E-102, E-104, E-105): Pinsel und Formen, Flach-/Tiefwasserfarbe, Ufer; die Ebene „unter
  Wasser“ kommt mit den Ebenen. Stand: Kartendatei Version 22 (`waters` je Stockwerk). Werkzeuge und Panels „Wasser“
  und „Lava“ (Ribbon TERRAIN): Rechteck, Kreis, Freiform, Pinsel, Alt schneidet aus; Vorlagen (Wasser: Klar, Fluss,
  See, Meer, Moor, Trüb – die erste nach dem Biom der Karte; Lava: Lava, Magma) setzen das Aussehen: Flach- und
  Tiefwasserfarbe, „Tief nach“ (Felder), Uferlinie bzw. Kruste (Farbe, Breite, abschaltbar; die Kruste wahlweise als
  Pfad-Textur, Feld `crust`). Über Wasser gleicher Art oder an seine Kante gezeichnet verschmilzt es und übernimmt das
  zuletzt gewählte Aussehen; Lava und Wasser verschmelzen nie. „Auswählen“ wählt Wasser (über Mustern, unter Pfaden;
  Strg+Ziehen verschiebt), Punkte wie bei Mustern, Aussehen im Eigenschaften-Panel (ein gezogener Regler ein
  Undo-Schritt). Wasser ist durchscheinend (flach mehr, tief weniger), Lava undurchsichtig. Beim Zeichnen erscheint
  zuerst eine gelbe Maske (mit Alt rot), das Wasser erst beim Loslassen (wie Dungeondraft); Pinsel und Formen zeichnen
  einen ausgefransten Rand, Maske und Wasser gleich; Ausschneiden geht ohne Wartezeit; der Pinselkreis wird mit Alt
  rot. Der TV bekommt Wasser und Lava über das Kartenbild. **Vorerst still (DM 2026-12-01):** keine Wellen, Blasen
  oder Brodeln, kein Fluss-Werkzeug, kein Licht der Lava (E-105, zurückgestellt; Umsetzung im Verlauf, Commit
  `b72b794`). Offen: Prüfung durch den DM; die Durchsichtigkeit ist fest (Flach 55 %, Tief 80 % deckend); später
  Bewegung, Flüsse, Lavalicht, Wasserfälle an Klippen.
- **DC-158 Dungeondraft-Packs einlesen** (E-102): einmal in die Texturbibliothek entpacken, Herkunft in `pack.json`.

**Stufe 3**

- **DC-159 Generator** (E-102): Dungeon oder Höhle, Rand, Komplexität, Dichte, Stile, Türen/Geheimtüren, Licht,
  Gangbreite, Einrichtung; bei neuer Karte und als Werkzeug in einem Bereich; Vorschau, neu würfeln, ein Rückgängig-Schritt.
- ✓ **DC-160 Dächer und Stockwerke** (E-102, E-109): Dachtypen wie Dungeondraft; mehrere Stockwerke bedienen,
  TV-Stockwerk wählen, Nebel je Stockwerk, Dach verschwindet beim Eintreten. Einzelheiten E-109.
  Stand (a): Panel „Stockwerke“ (Kartenschmiede und Spieltisch): von oben nach unten, ein Klick zeigt ein Stockwerk (Karte
  und Szene auf ihm: Wände, Untergrund, Figuren, Nebel; der Verlauf beginnt neu), Doppelklick benennt um, Pfeile ordnen,
  Löschen nach Rückfrage (rückgängig möglich), „Stockwerk hinzufügen“; in einer Szene wählt der TV-Knopf das Stockwerk
  des TV (`tvStorey`; der TV zeigt es mit seinen Figuren, seinem Nebel und seinem Bild, auch wenn der DM ein anderes
  ansieht). „Darunter zeigen“ legt das Bild des Stockwerks darunter gedämpft unter das gezeigte (nur DM-Fenster). In der
  Initiative setzt „Auf Stockwerk …“ eine Figur auf ein anderes Stockwerk. Eine gebaute Karte füllt den Untergrund nur
  auf ihrem untersten Stockwerk (oben bleibt offen, wo nichts gebaut ist). In der App geprüft (Obergeschoss angelegt,
  Erdgeschoss darunter gezeigt).
  Stand (b): Kartendatei Version 27 mit `transitions` je Stockwerk. Werkzeug „Übergang“ (Ribbon DESIGN): Klick setzt das
  eine Ende, das Panel bietet das Ziel-Stockwerk an (zeigt es), ein Klick dort setzt das andere – ein Paar, hin und zurück,
  ein Rückgängig-Schritt; Alt+Klick entfernt ein Paar; Esc oder ein anderes Werkzeug verwirft ein halbes. Die Punkte
  zeichnet nur das DM-Fenster (Ring mit ⇅ und Ziel). Eine Figur, die auf einem Ende losgelassen wird, fragt „nach … wechseln?“;
  Ja setzt sie ans andere Ende auf das andere Stockwerk. In der App geprüft.
  Stand (c): `roofs` je Stockwerk, kartenweit `sun`, Szene Version 20 mit `roofs` (von Hand offen/zu). Werkzeug „Dach“
  (Ribbon DESIGN): Klick auf ein Gebäude deckt es (ein zweiter Klick wählt sein Dach), ein gezogenes Rechteck bekommt ein
  eigenes Dach (Ecken mit „Auswählen“). Optionen: Sattel/Walm/Flach/Kegel, Überstand, Farbe, Textur (Unterart „Dächer“
  zuerst; ohne Textur Ziegel in der Farbe), Sonne. Ein Satteldach bekommt den First längs der längeren Seite; in den
  Eigenschaften Form, First, Überstand, Farbe, Textur, Löschen. Gezeichnet per Shader: Ziegelreihen entlang der Traufe,
  Flächen zur Sonne heller, First- und Gratlinien, Rand am Flachdach, Schatten von der Sonne weg. Ein Dach geht mit seinem
  Gebäude. DM-Fenster: Dächer aus / durchscheinend / voll (Panel „Stockwerke“); „Auswählen“ trifft Dächer nur bei „voll“;
  im Spieltisch fehlen dort, wie auf dem TV, offene Dächer. TV (Frame Version 20): ein Dach ist zu, bis eine Spielerfigur
  auf seinem Grundriss steht, oder wie der DM es je Dach im Panel „Stockwerke“ stellt; gesendet wird nur ein Dach, von
  dem die Spieler einen Teil gesehen haben (dann ganz, über dem Nebel, dunkler wo nur erinnert oder ohne Licht). In der
  App geprüft (alle vier Formen, TV-Ansicht, Figur betritt das Haus → Dach weg).
  Stand (d): Zeigt der TV ein oberes Stockwerk, bekommt er das Stockwerk darunter (sein Kartenbild und sein gebautes Bild)
  und legt es unter das obere – es scheint durch, wo oben nichts gebaut ist (das Bild dort durchsichtig), unter dem Nebel
  der Figuren oben. Figuren von unten gehen nur mit, wo oben ein Loch ist und sie gesehen werden; das Loch liest die App
  aus dem Bild des oberen Stockwerks (verkleinert), bis dahin geht keine Figur von unten (schließt sicher). In der App
  geprüft (Obergeschoss mit einem Bodenstück über der Gruft: die Gruft mit ihren Figuren durch die Löcher).
- ✓ **DC-161 Materialien** (E-102, E-111): organische Flächen mit eigenem Rand. Schritte: (a) Format v29, Kern
  (Hinzufügen, Verschmelzen, Schneiden, Rand), Zeichnen in Ansicht und Stockwerk-Bild, Werkzeug mit Pinsel und Formen;
  (b) Füllen eines Raums, Auswahl, Eigenschaften, Browser; (c) Voreinstellungen.
  Stand (a): Kartendatei Version 29 mit `materials` je Stockwerk (`docs/KARTENEDITOR-DATEIEN.md`). Werkzeug „Material“
  (Reiter TERRAIN): Pinsel (Größe), Rechteck, Kreis, frei; der Rand ausgefranst; gleiches Aussehen verschmilzt, Alt
  radiert/schneidet; Gesperrtes und Ausgeblendetes bleibt unberührt. Panel: Füllung (Texturfeld, Drehung, Farbe,
  Deckkraft, weich zum Rand), Rand (Texturfeld der Art „Materialien“ oder kein Rand, Breite, außen/mittig/innen). Die
  Füllung zeichnet wie ein Muster, der Rand als Streifen entlang jedes Rings; beides über Untergrund und Höhle, unter
  den Mustern – in der Ansicht und im Stockwerk-Bild. In der App geprüft.
  Stand (b): „Füllen“ – ein Klick in einen von Wänden umschlossenen Raum füllt ihn bis zur Wandmitte (Türen, Fenster und
  Geheimtüren zählen als Wand, offen oder nicht), mit Alt wird der Raum aus den Materialien ausgeschnitten; ohne
  geschlossenen Raum eine Meldung. Materialien sind mit
  „Auswählen“ wählbar (Filter „Materialien“, unter den Mustern), Ecken und Kanten wie Wasser, Strg zieht, Umschalt
  wählt mehrere; die Eigenschaften zeigen Füllung und Rand wie das Werkzeug; im Browser als Gruppe mit Auge, Schloss
  und Namen. In der App geprüft.
  Stand (c): Voreinstellungen im Werkzeug – das Aussehen (Füllung, Drehung, Farbe, Deckkraft, weich, Rand, Breite,
  Seite) unter einem Namen gespeichert, angeklickt übernommen, entfernt; gleicher Name ersetzt. Sie liegen in
  `library/library.json` (Version 2, Liste `materials`); eine Datei der Version 1 wird ersetzt (E-103).

### Als Nächstes: Oberfläche des Karteneditors (DM 2026-12-02)

Wünsche des DM nach DC-160, entschieden in E-110. Reihenfolge: DC-178 → DC-175 → DC-177 → DC-176.

- ✓ **DC-175 Eigenschaften für alles Angeklickte** (E-110): Was in der Kartenschmiede angeklickt wird – Wand, Muster, Pfad,
  Gebäude, Wasser, Dach, Öffnung, Asset, Licht, Klang, Bereich, Übergang, Höhle –, zeigt das Panel „Eigenschaften“
  mit allem, was sein Werkzeug einstellt, und lässt es dort ändern (Beispiel Pfad: Textur, Art, Anfang, Ende,
  Glättung, Breite, Reihenfolge).
  Abgleich (2026-12-02): vollständig sind Gebäude, Wasser/Lava, Klänge, Licht, Wandlinien, Pfade, Dächer; es fehlen
  Muster-Zeichenebene, „geschlossen“ bei Wandlinien und Pfaden, Klang-Ausblenden und Variantenwahl bei Assets,
  Bearbeiten von Bereichen (heute nur lesbar), Übergänge (weder wählbar noch Eigenschaften); die Höhle gehört zu den
  Stockwerks-Eigenschaften (mit DC-177). Mehrfachauswahl gibt es nur bei einfachen Wänden.
  Stand (a): Ist etwas gewählt, zeigt das Panel nur das Gewählte, sonst die Karte (mit Hinweis); es ist immer nur eine
  Art gewählt (Licht, Klang, Asset, Wände, Bereich, Form – eine neue Wahl beendet die andere). In der App geprüft.
  Stand (b): Muster bekommen eine Reihenfolge (ganz unten, eins runter, eins hoch, ganz oben – statt der Zahl
  `drawLayer`); Wandlinien und Pfade „Geschlossen“; Bereiche werden in den Eigenschaften bearbeitet (Name, Farbe,
  Nebel-Art, geheim, löschen; die Form weiter mit „Bereich bearbeiten …“); Assets: „Zum Rand leiser“ beim eigenen Klang
  und die Variante als Auswahl nach Namen. Übergänge sind mit „Auswählen“ wählbar (Filter „Übergänge“), werden
  gezogen (das andere Ende bleibt), zeigen Ziel, „Anderes Ende zeigen“ und „Paar löschen“. In der App geprüft
  (Bereich), Übergänge im Test.
  Stand (c): Umschalt+Klick nimmt mit „Auswählen“ weitere derselben Art dazu (oder wieder heraus) – Muster, Wandlinien,
  Pfade, Öffnungen, Gebäude, Wasser, Dächer und Assets; die weiteren sind gestrichelt markiert (Assets wie gewählt).
  Die Eigenschaften zeigen „n gewählt – eine Änderung gilt für alle“ und welche Werte verschieden sind; die Felder
  zeigen die des ersten, eine Änderung gilt für alle (ein Rückgängig-Schritt), Entf löscht alle. Assets: Drehen,
  Skalieren, Spiegeln (auch R, +, −, F) und Löschen gemeinsam; Licht, Klang und Variante nur bei einem. Bereiche und
  Übergänge einzeln. Nicht dabei: Strg+Ziehen verschiebt nur das erste; verschiedene Arten zusammen. In der App
  geprüft (zwei Dächer).
- ✓ **DC-176 Texturauswahl als Fenster** (E-110): In Werkzeug-Panels und Eigenschaften nur noch Texturfelder (Vorschau und
  Name); ein Klick öffnet ein Fenster mit allen Texturen – Suche, Filter (Art, Unterart, Paket), Kachelgröße, Anzahl,
  ähnlich dem Asset-Manager (Skizze des DM: Suchzeile oben, darunter Filter, darunter das Raster). Es ersetzt das Panel
  „Texturen“.
  Stand: Werkzeuge (Muster, Wände, Öffnungen, Pfade, Gebäude, Dach, Lava-Kruste, Untergrund-Plätze, Höhle) und
  Eigenschaften zeigen Texturfelder (Bild und Name, „keine“ wo erlaubt). Ein Klick öffnet das Texturfenster – schwebend
  als eigenes Fenster, oder wo der DM es angedockt hat – auf die Art des Felds (Dach: Unterart „Dächer“, wenn vorhanden);
  es bleibt offen und setzt die angeklickte Textur ins zuletzt fragende Feld (ein anderes Element gewählt: ein anderes
  Feld). Im Fenster: Suche, „n von m Texturen“, Kachelgröße, Filter Art, Unterart, Paket und Favoriten, „Zuletzt
  benutzt“, ein Stern je Kachel, Rechtsklick (Favorit, Art ändern), die Pakete (hinzufügen, entfernen) zum Aufklappen.
  Favoriten und zuletzt benutzte Texturen in `library/library.json` (neue Datei, Art `library` Version 1). In der App
  geprüft. Nachgereicht (DM 2026-12-02): „Bestätigen“ unten (schließt das Fenster), „Zuletzt benutzt“ einklappbar und
  mit Trennstrich abgesetzt.
- ✓ **DC-177 Browser der Kartenschmiede** (E-110): listet alles, was auf der Karte liegt, gruppiert (Gebäude, Wände, Öffnungen,
  Dächer, Muster, Pfade, Wasser, Assets, Licht, Klänge, Bereiche, Übergänge); ganz oben der Kartenname – angeklickt
  zeigen die Eigenschaften die Karte, ein Eintrag wählt sein Element. Darin auch die Dächer mit Namen statt „Dach 1,
  2 …“ und Hervorheben auf der Karte beim Zeigen.
  Stand (a): Der Browser der Kartenschmiede zeigt den Kartennamen (Klick: nichts gewählt, die Eigenschaften zeigen die
  Karte), darunter die Stockwerke (oben zuerst; Klick zeigt eines, das gezeigte ist aufgeklappt) mit ihren Arten in der
  Reihenfolge aus E-110 und Anzahl; aufgeklappt die Elemente (Name, Textur oder Asset, sonst Art und Nummer). Ein Klick
  zeigt das Stockwerk, wählt das Element wie „Auswählen“ und fährt hin; Zeigen (Maus oder Fokus) lässt es auf der Karte
  leuchten. In der App geprüft.
  Stand (b): Das Panel „Stockwerke“ ist entfallen (gespeicherte Layouts lassen es einfach weg). Die Stockwerke stehen im
  Browser, in der Kartenschmiede und im Spieltisch: Klick zeigt, Doppelklick oder F2 benennt um, Ziehen auf ein anderes
  setzt es an dessen Platz (ein Rückgängig-Schritt), Rechtsklick (oder Menütaste) bietet Umbenennen, „Stockwerk
  hinzufügen“ (oben, „Stockwerk n“) und Löschen (nach Rückfrage); Rechtsklick auf den Kartennamen fügt ebenfalls eines
  hinzu. In einer Szene der TV-Knopf. Darunter „Darunter zeigen“, die Dächer-Ansicht und in einer Szene die Dächer auf
  dem TV. In der App geprüft.
  Stand (c): Kartendatei Version 28 (`docs/KARTENEDITOR-DATEIEN.md`): je Element `name`, `editorHidden`, `locked`. Im
  Browser je Element und je Gruppe ein Auge (im Editor ausblenden) und ein Schloss (sperren), Umbenennen per Doppelklick,
  F2 oder Rechtsklick (Bereiche ändern ihren Namen); der eigene Name steht vor Art und Nummer, Ausgeblendetes blass.
  Beim Bearbeiten der Karte wird Ausgeblendetes nicht gezeichnet (auch Boden und Wände eines Gebäudes) und nicht gewählt,
  Gesperrtes gezeichnet, aber nicht gewählt (aus dem Browser schon); Spieltisch, Stockwerk-Bild und TV zeigen alles wie
  bisher. Einfache Wände früherer Karten haben keinen Platz für die Merkmale. In der App geprüft (Bereiche).
  Nachgereicht (DM 2026-12-02, wie Dungeondraft): Ausgeblendetes und Gesperrtes lassen auch die Werkzeuge in Ruhe –
  Pinsel und Formen verschmelzen nicht damit, Alt-Schnitt und Ausschneiden lassen es stehen, Kopieren nimmt es nicht
  mit, der Streu-Radierer löscht es nicht, an seine Enden wird nicht angesetzt.
- ✓ **DC-178 Ribbon-Bereich „Gebäude“** (E-110): eigener Reiter GEBÄUDE (nach DESIGN) mit Gebäude, Wände, Öffnungen
  und Dach; DESIGN behält Auswählen, Muster, Übergang und Bearbeiten. In der App geprüft.
- ✓ **DC-179 Löcher vollständig** (aus dem Review von DC-160; DM 2026-12-02: „alles inkl. Licht von unten“): durch die
  Löcher auch Assets, Türen und Licht des Stockwerks darunter; Assets des oberen Stockwerks (Brücke, Teppich) zählen
  als gebaut, Figuren von unten liegen nicht darüber.
  Stand: Das Stockwerk darunter wird aus den Dokumenten der TV-Szene als eigene Szene gebaut (Versteckte, Türzustände,
  Lichter an/aus, seine Höhlenwände; neu nur nach Änderungen). Zum TV gehen seine Assets und Türbilder, deren Mitte in
  einem Loch liegt und gesehen oder erinnert ist – der TV legt sie über dessen Bilder, unter das obere Stockwerk –, und
  sein Licht (mit seinen Wänden berechnet) nur in den Löchern, die die Figuren oben jetzt sehen; die Löcher dafür als
  Flächen aus der Maske (einmal je Bild, etwa auf ein Zweihundertstel der Kartenbreite genau). Ein Asset oben deckt:
  darunter kein Loch, auch kein Licht von unten. Video-Assets von unten werden weggelassen (sie liefen ungesehen mit).
  Offen: eine offene Geheimtür unten zeigt ihr Türbild über der gemalten Wand (die Lücke im unteren Bild fehlt noch). In der App geprüft (Kohlebecken der Gruft leuchten durch die Löcher, ein Asset unten sichtbar); den
  Bench habe ich nicht laufen lassen (öffnet ein Fenster) – ohne Stockwerk darunter bleibt die neue Ebene leer.
- ✓ **DC-181 Pfad schließen durch Ziehen** (DM 2026-12-02): Wird mit „Auswählen“ das Ende eines offenen Pfads (ab vier
  Punkten) auf seinen Anfang gezogen (oder der Anfang aufs Ende, bis ein Fünftel Feld daneben), schließt er sich; der
  doppelte Punkt fällt weg, eine Biegung bleibt. Ebenso Wandlinien (DM 2026-12-02). Im Test geprüft.
- ✓ **DC-180 Stockwerk per Tastatur umbenennen** (aus dem Review von DC-160): mit DC-177 (b) – F2 und Rechtsklick im
  Browser.

### 3.0 Fundament (zuerst)

- ✓ **DC-090 Dateiregeln** (E-11): unbekannte Felder erhalten, neuere `schemaVersion` ablehnen, Migrationsgerüst,
  IDs klein geschrieben. Enthält DC-001 und DC-002.
- ✓ **DC-091 Wurzelordner** (E-1): beim ersten Start wählen (Vorschlag Dokumente/Dungeon Crucible, Sync-Hinweis),
  in den Einstellungen ändern; Struktur `library/` und `campaigns/<slug>/`; Main-Prozess begrenzt Zugriffe auf den
  Wurzelordner.
- ✓ **DC-092 Startbildschirm umbauen** (E-1): Kampagnen aus `campaigns/` statt frei gewählter Ordner; „Neue
  Kampagne“ ohne Ordnerdialog; „Kampagne öffnen“ entfällt oder wird zu „Wurzelordner wechseln“; Archiv-Import
  entpackt nach `campaigns/` und benutzte Dateien in die Bibliothek.
- ✓ **DC-093 Bibliothek** (E-1): Karten, Audio, Kreaturen flach in `library/`, Sidecars daneben; Import kopiert
  hinein, Duplikate per Hash erkennen; Kartenliste mit Suche (Name, Tags, Typ); Löschen mit Warnung und Papierkorb
  (benutzte Karten: nur das Bild, die Kartendaten bleiben). Vorschaubilder im Katalog kamen mit DC-117, Tags
  bearbeiten mit DC-011; Papierkorb wiederherstellen ist DC-035.
- ✓ **DC-094 Karte/Szene mit Overrides** (E-2, E-16, E-24, E-26): Szene = Kartenverweis + Overrides je Element-ID
  + eigene Elemente + Zustand (`resolveElements`/`diffElements`); die Kartenschmiede zeigt und bearbeitet die Karte
  (ohne Tokens, mit Start-Nebel), jeder andere Arbeitsbereich die Szene; der TV zeigt in der Schmiede weiter die
  Szene; verwaiste oder ungültige Overrides werden beim Öffnen gemeldet und bleiben in der Datei. Die Bestätigung
  vor dem Übernehmen auf den TV kommt mit DC-034 (E-25).
- ✓ **DC-103 Overrides bearbeiten**: je Element „Auf Karte zurücksetzen“, verwaiste Overrides anzeigen und aufräumen,
  Kennzeichnung geänderter Elemente im Orchestrator (T-145). DM-Entscheidungen (2026-11-25): Eine Szene kann
  Kartenelemente (Wände, Türen, Bereiche, Lichter) nur **ein- und ausblenden** – beim Vorbereiten
  („Startzustand bearbeiten“, später im Atlas) wirkt es auf den Start, im Spiel auf den Spielzustand; „Szene
  zurücksetzen“ übernimmt den Start (vorbereitet Ausgeblendetes bleibt weg, im Spiel Ausgeblendetes kommt
  zurück). Gespeichert als Liste `hidden` im Spielzustand und im Block `start`; Szene wird Version 4, alte
  `{ hidden: true }`-Overrides werden migriert. Kennzeichnung im Browser und auf der Karte; „Auf Karte
  zurücksetzen“ für geänderte Elemente; verwaiste Änderungen als Hinweis im Browser mit „Aufräumen“
  (Bestätigung, rückgängig machbar).
  Erledigt: Szenendatei Version 4 mit `hidden` im Spielzustand und im Start (Migration der alten Overrides);
  ausgeblendete Elemente liegen zur Laufzeit getrennt, Sicht, Licht und TV sehen sie nicht, ein ausgeblendeter
  geheimer Bereich bleibt für die Nebel-Werkzeuge gesperrt. Werkzeug „Ein-/ausblenden“ (Menüband Spiel › Szene):
  Klick auf Wand, Tür, Bereich oder Licht blendet aus oder wieder ein, rückgängig machbar; beim Bearbeiten des
  Startzustands wirkt es auf den Start. Auf der Karte: Ausgeblendetes gestrichelt und blass, Geändertes mit
  gelber Raute. Browser: Gruppe „In dieser Szene angepasst“ mit „Wieder einblenden“ bzw. „Auf Karte
  zurücksetzen“, Hinweis auf verwaiste/ungültige Änderungen mit IDs und „Aufräumen“ (Bestätigung, rückgängig
  machbar); verwaiste ausgeblendete IDs bleiben beim Speichern erhalten, bis aufgeräumt wird.
- ✓ **DC-095 Start- und Spielzustand** (E-3): die Szenendatei hält neben dem Spielzustand einen Block `start`
  (Nebel, Tokens, Türen, Lichter, entdeckte Bereiche, Ambience); bearbeitet im Orchestrator per Schalter
  „Startzustand bearbeiten“ (E-17, Hinweis auf der Karte; der TV zeigt weiter das Spiel). „Szene zurücksetzen“
  (mit Rückfrage, rückgängig machbar) setzt den Spielzustand auf den Start, dazu Kampf und Initiative auf Runde 1,
  entfernt Zauberschablonen und die Nebel-Art der Szene. Ältere Szenen starten beim ersten Öffnen im aktuellen
  Zustand. Der Start-Nebel neuer Szenen kommt aus der Karte (DC-094).
- ✓ **DC-096 Spielercharaktere** (E-1): Figuren sind Kreaturen der Bibliothek (Rolle SC) mit fester `id` (ältere
  Dateien bekommen ihren Namen als id, so bleiben Token-Verweise gültig). `campaign.dm.json` führt `players`
  (Name, verknüpfte Figur, am Tisch ja/nein). Panel „Gruppe“ im Orchestrator: Spieler anlegen, Figur wählen,
  anwesend setzen, entfernen; „Gruppe platzieren“ (Panel und Menüband) setzt fehlende Figuren der Anwesenden in
  die Szene (rückgängig machbar). Eine neue Szene bekommt die Gruppe, Figuren aus der bisherigen Szene mit ihren
  TP und Zuständen; ohne Spieler wie bisher die SC der Szene. Die Initiative zeigt den Spielernamen (nur DM).
- ✓ **DC-097 Archiv-Export mit Schalter**: nur Kampagne oder vollständig mit Bibliotheksdateien; Import legt
  Bibliotheksdateien ab (gleicher Inhalt wird nicht kopiert, Namenskonflikte bei Karten/Audio werden umbenannt und
  Verweise umgeschrieben).
- ✓ **DC-098 Hex-Raster entfernen** (E-7): Raster-Mathematik, Zeichnen (DM und TV), Schemas, Menüband,
  Eigenschaften, Statusleiste, Texte und Icons kennen nur noch das Quadratraster (der Knopf „Quadrat“ entfällt
  mit). Karten, die noch mit Hex gespeichert sind, werden als Quadratraster gelesen und so gespeichert.
- ✓ **DC-099 Systemsprache** als Standard (E-5): die Oberfläche nimmt die erste bevorzugte Sprache des Systems,
  die sie kennt (Deutsch oder Englisch, sonst Englisch), und folgt einem Wechsel zur Laufzeit. Die Auswahl in der
  Titelleiste bietet „System (…)“ als Standard und Deutsch/Englisch als feste Wahl; die Wahl gilt pro Gerät.
- ✓ **DC-100 Kreatur umbenennen**: nach dem Umbenennen wird die neue Datei geschrieben und die alte kommt in den
  Papierkorb; id, Token-Verweise und Spielerverknüpfungen bleiben (mit DC-096). Zwei Kreaturen gleichen Namens
  bekommen getrennte Dateien. Nebenbei behoben: neu angelegte Dokumente wurden nach einer Änderung im Speicher
  nicht mehr geschrieben.
- ✓ **DC-001 Kartendaten beim Speichern nicht mehr verlieren** (Teil von DC-090, erledigt mit ihr). Tags, Biom, Kartentyp, POIs und Assets aus dem
  Sidecar beim Laden übernehmen und unverändert zurückschreiben; unbekannte Felder erhalten (zod `passthrough`).
  Test: Rundreise einer Datei mit allen Feldern.
- ✓ **DC-002 Ältere/neuere Dateiversionen** (Teil von DC-090, erledigt mit ihr). Neuere `schemaVersion` ablehnen statt überschreiben;
  Migrationsgerüst für Kampagne, Karte, Szene, Kreatur.
- ✓ **DC-003 Rettungskopie bei fehlgeschlagenem Speichern** und Absturzerkennung. Nach T-114b, T-238.
  Entscheidungen des SL: Kopien liegen im App-Speicher des Geräts (nie im Wurzelordner, nie synchronisiert); sie
  werden **beim Öffnen der Kampagne** angeboten (Dialog je Dokument: Wiederherstellen / Verwerfen / Später
  entscheiden); nach einem Absturz zeigt der Startbildschirm **nur einen Hinweis**; wurde die Datei seit der Kopie
  geändert, **warnt** der Dialog und überschreibt erst nach „Trotzdem überschreiben“, eine Datei einer neueren
  App-Version nie. Umsetzung: `core/rescue.ts` (eine Kopie je Datei und Sitzung, die neueste – ein späteres
  Fehlschlagen überschreibt die Kopie einer früheren Sitzung nie; ein späteres erfolgreiches Speichern löscht nur
  eine Kopie derselben Sitzung; Fingerabdruck der Datei als Grundlage der Kopie), `app/rescue.ts` (Anschluss an
  `writeDoc`, Absturzmarke bis `beforeunload`), `RescueDialog.tsx`. Ein Speicherlauf versucht alle geänderten
  Dokumente, auch nach einem Fehler, damit jedes seine Kopie bekommt. Wiederherstellen schreibt die Datei zurück und
  liest die Kampagne ohne vorheriges Speichern neu ein. Der TV bleibt
  nach einem Neustart ohnehin dunkel, bis eine Szene auf ihn gelegt wird (DC-034).
- ✓ **DC-004 PixiJS-Warnung beim Kartenwechsel** („destroyed while still bound“): beim Abbau des lebendigen Nebels
  und der Nebel-Überblendung wurden Texturen vor ihrem Shader zerstört (bei der Überblendung hing das Aufräumen an
  der Ebene, die PixiJS erst nach ihren Kindern abbaut); jetzt geht der Shader zuerst, am Mesh selbst. Nebenbei:
  die Dunkelheit der Licht-Ebene gab ihre Maskentextur nie frei (Speicherleck je Lichtänderung) – behoben.
  Bekannt und nicht von uns lösbar: mit lebendigem Nebel warnt PixiJS weiter, wenn sich die Canvas-Größe ändert
  (sein `TexturePool` verwirft Filter-Texturen, die sein globaler Batch-Cache noch kennt; auch in 8.23).
- ✓ **DC-106 Benchmark-Anleitung aktualisieren**: `app/README.md` beschreibt für `npm run bench` noch `maps/` im
  Kampagnenordner; seit dem Wurzelordner liegen Karten in `library/`. Erledigt: Das Testvideo kommt nach
  `<Wurzelordner>/library/bench-4k.mp4` (die App liefert Medien nur aus der Bibliothek aus; der Wurzelordner wird
  beim Start aus den Geräteeinstellungen geladen); Schritte, Skript-Meldung (`bench/make-video.sh`) und die
  Kommentare in `src/bench/main.ts` und `src/platform/asset-url.ts` nachgezogen; Hinweis, dass das Video im
  Kartenkatalog auftaucht. Ein Benchmark mit großer **gezeichneter** Karte (statt Video) gibt es noch nicht.

### 3.2 Laufender Branch `feature/start-screen-map-forge`

- **DC-010 Startbildschirm** – ✓ Schritt 1 erledigt; Umbau auf Wurzelordner folgt mit DC-092.
- ✓ **DC-011 Karteneigenschaften**: Dialog „Karteneinstellungen“ in der Kartenschmiede (Menüband Karte › Karte,
  Doppelklick auf die Karte im Browser, Knopf im Eigenschaften-Panel) mit Name, Kartentyp, Landschaft und Tags (mit
  Vorschlägen aus der Bibliothek), Standard-Nebel und Umgebungslicht; Übernehmen ist ein rückgängig machbarer
  Schritt. Das Eigenschaften-Panel zeigt die Karte nur noch an. Die Bibliothekssuche findet auch die Landschaft und
  aktualisiert sich nach dem Speichern. DM-Entscheidungen (2026-11-25): Dialog statt Panel; Herkunft und Lizenz
  entfallen; Sound wird DC-104, der Übergang DC-105.
- **DC-104 Klangquellen auf der Karte** (DM-Wunsch 2026-11-25): Sounds aus der Bibliothek auf die Karte ziehen,
  je Quelle ein Radius; überlagerte Radien spielen beide; einstellbar, ob eine Quelle zum Rand hin leiser wird;
  dazu ein globaler Sound je Karte (z. B. Schneesturm, Wind). Später im Szeneneditor: Quellen ein-/ausschalten und
  den globalen Sound bei Bedarf überschreiben. Interview 2026-11-26: E-37. Pakete (ein Branch
  `feature/sound-sources`, ein PR):
  - ✓ **DC-104a Quellen und globaler Sound**: Geräusch-Assets aus dem Assets-Panel auf die Karte ziehen, Radius am
    Griff, Lautstärke, „zum Rand leiser“, Ebene; globaler Sound je Karte; eingebaute Klänge wählbar; Probehören in
    der Kartenschmiede; Wiedergabe im Orchestrator nach der nächsten Spielerfigur; Karte v9. Erledigt: Klangquellen
    sind eine vierte Elementart neben Wänden, Bereichen und Lichtern (`sounds` in Karte v9, `added.sounds` in Szene
    v11, triviale Migration) – Overrides, Ausblenden, Ebenen und szeneneigene Quellen laufen über die vorhandene
    Mechanik. Lautstärke rein in `core/sound.ts` (nächste Spielerfigur, sonst Mitte des TV-Ausschnitts; „zum Rand
    leiser“ quadratisch). Assets-Panel zeigt Geräusche und die fünf eingebauten Klänge; Klick/Ziehen/Enter setzt
    eine Quelle (auf die Feldmitte, Alt frei). Karte: Lautsprecher-Symbol, Radius-Ring (halber Ring bei „leiser“),
    Verschieben, Radius-Griff (5-ft-Schritte). Eigenschaften: Klang, Radius, Lautstärke (ein Schritt beim
    Loslassen), Rand-leiser, Ebene, Probehören (4 s), Entfernen. Karteneinstellungen: Klang der Karte und
    Lautstärke. Wiedergabe `app/mapSound.ts` nur im Orchestrator, eigene Schlüssel neben dem Soundboard; Projektion
    unverändert (Test: nichts davon im TV-Frame). Im Orchestrator kann eine Quelle schon verschoben, geändert und
    (Werkzeug Ausblenden) ausgeblendet werden; die eigene Bedienung dafür kommt mit DC-104c.
    **Eingebaute Klänge** (DM 2026-11-26): 12 nahtlose Loops mit Higgsfield erzeugt (Mirelo, je 25 s → 21 s
    Loop, −20 LUFS, Opus mono, zusammen 1,3 MB; Rechte vom DM bestätigt, Herkunft in
    `app/src/audio/sounds/README.md`) – Höhlenwind, Tropfen, Fackeln, Regen, Chor, Wasserfall, Bach, Lagerfeuer,
    Wald, Sturm, Brandung, Taverne. Sie ersetzen die synthetischen fünf (die bleiben als Rückfall, wenn eine Datei
    nicht abspielbar ist) und gelten auch im Soundboard.
  - ✓ **DC-104b Dämpfung durch Wände**: Wand zwischen Figur und Quelle → leiser und dumpfer (Tiefpass). Erledigt:
    Es zählen die Wände, die auch die Sicht nutzt (gezeichnete Mauern, Asset-Türen eingeschlossen): Wände und
    geschlossene Türen dämpfen je Wand auf 40 % (höchstens drei zählen), offene Türen, Fenster und Klippen nicht.
    Dumpfer über einen Tiefpass je Loop (eine Wand ~1,5 kHz, zwei oder mehr 500 Hz, sanft übergeblendet). Es zählt
    die Spielerfigur, die die Quelle am lautesten hört – der freie Weg schlägt den näheren durch die Wand. Rein in
    `core/sound.ts` (Tests); in der App geprüft (Wasserfall hinter der Wand neben Thorin: 1512 Hz, offene Quellen
    20 kHz).
  - ✓ **DC-104c Szenen-Steuerung**: Quelle an/aus (Ausblenden, Ebenen), Lautstärke je Szene, globalen Sound
    überschreiben oder stumm, szeneneigene Quellen; Start und Spiel getrennt; Szene v11. Erledigt: neues Panel
    **„Kartenklänge“** im Orchestrator (rechts; Menüband Audio): Klang der Szene (wie die Karte / stumm / eigener
    Klang mit Lautstärke; Szenendatei `ambientSound`, im Start getrennt, „Szene zurücksetzen“ holt den Start), alle
    Quellen mit An/Aus (= Ausblenden in der Szene, DC-103) und Lautstärke je Szene (Override), Klick auf den Namen
    markiert die Quelle auf der Karte. Ausgeschaltete Quellen lassen sich auf der Karte anklicken. Szeneneigene
    Quellen über das Assets-Panel im Orchestrator (`added.sounds`); Ebenen schalten Quellen wie andere Elemente.
    Das Eigenschaften-Panel zeigt dieselbe Bedienung, wenn es eingeblendet ist. Nach dem Review: Lautstärke je
    Szene als Zustand (`soundLevels` in Spiel und Start, kein Override); Kartenklänge folgen der TV-Szene;
    „Alles stoppen“ und der Schalter „Kartenklänge stumm“ im Panel schalten sie für die Sitzung stumm; Klick auf
    eine ausgeschaltete Quelle wählt sie nur aus (vorher Absturz); im Spiel gehen Lichter und Assets beim Klick
    vor; Stoß zweier Wandstücke zählt als eine Wand; Wände werden nur gerechnet, wenn jemand eine Quelle hört;
    nicht abspielbare Dateien stehen im Protokoll; Einmal-Effekte (sfx) sind keine Quellen. Das Soundboard-Panel ist für eine
    weitere Spalte zu schmal. ✓ Behoben (DM 2026-11-26, `feature/soundboard-layout`): Die Spalten des Soundboards
    überlappten in schmalen Panels; jetzt brechen sie unter 200 px Breite in Zeilen um, Regler und
    Effekt-Knöpfe passen sich an (in der App auf Deutsch geprüft: schmal untereinander, breit nebeneinander).
- ✓ **DC-120 Panels je Arbeitsbereich** (E-39, DM-Wunsch 2026-11-26): Das Menü „Fenster“ zeigt nur die Panels, die
  der Arbeitsbereich anbietet (vorher zusätzlich alle anderen unter „Weitere Panels“); „Panels auswählen …“ mit
  Häkchen und „Standard wiederherstellen“. `app/panelChoice.ts` (Standard je Bereich, Speicherung `dc.panels.<ws>`,
  Tests), `DockManager.setExcluded` (abgewählte Panels verlassen das Layout, wieder gewählte kommen an ihren
  Standardplatz oder verborgen zurück, Test). In der App geprüft: Log in der Kartenschmiede abgewählt (weg, im
  Orchestrator weiter da), Würfel dazugenommen, Standard wiederhergestellt.
- ✓ **DC-105 Szenenübergang** (T-135, E-38): Übergang beim Szenenwechsel auf dem TV (z. B. Ausblenden über Schwarz,
  Dauer), danach als Standard je Karte (T-176b). Erledigt: `core/transition.ts` (rein, Tests); Karte v10
  `transition`, Karteneinstellungen „Szenenübergang“ und „Dauer (s)“; Frame v5 `cut` (Zähler, Art, Dauer – keine
  Szenendaten); Store zählt bei Szenenwechsel (Karte der neuen Szene oder einmalige Wahl „Nächster Szenenwechsel“ in
  der Tisch-Anzeige), erster Szene/Freigabe („in“), Verdunkeln („out“). Das TV-Fenster legt ein Standbild
  (`Renderer.snapshot`, Videobild eingeschlossen, mit Schablonen/Pings) und Schwarz über die neue Szene. Dazu
  fail-closed: Beim Kartenwechsel wird das alte Kartenbild sofort entfernt (vorher stand es bis zum Laden des neuen
  unter dem neuen Nebel). In der App geprüft (Helligkeit des TV-Fensters über die Zeit): Überblenden 83→42,
  über Schwarz 34/12/16/58/83, Verdunkeln 52→0, Freigabe 24→83. Benchmark auf dem TV steht aus (ein Standbild je
  Übergang, eine 2D-Fläche für ~1 s). Nach dem Review: Beim Szenenwechsel auf derselben Karte kommt der Nebel der neuen
  Szene sofort (vorher wuchs er aus dem alten und zeigte die neue Szene kurz, wo die alte offen war); die einmalige
  Wahl gilt auch auf einer Karte mit „Sofort“; die Freigabe derselben Szene blendet nur ein und übernimmt keine
  Kartenänderungen (E-30); nach dem Verdunkeln bleibt keine Zeichenarbeit; der Übergang landet nur in der
  Kartendatei, wenn er vom Standard abweicht.
- **DC-012 Kartenkatalog der Bibliothek** – geht in DC-093 auf.
- ✓ **DC-013 Bereiche als Polygon/Ellipse/Lasso**, additiv zeichnen, bearbeiten, Biom-Override, Name, geheim
  (T-108c1, T-260); Begriff „Bereich“ (T-262); „Bereich anlegen“ als Befehls-Panel (E-6). DM-Entscheidungen
  (2026-11-25): Migration auf Version 2; nur „Bereich“ mit Schalter „geheim“; Ablauf wie Dungeon-Manager;
  Bearbeiten = Eigenschaften, Form erweitern/abziehen, Ecken verschieben, löschen.
  Erledigt (Schritt 1): Karten-Sidecar und Szene `schemaVersion` 2 – ein Bereich hat `shape` (Polygone mit
  Löchern, mehrere Teile) und `secret` statt `rect`/`kind`; Version-1-Dateien, Szenen-Overrides und
  szeneneigene Bereiche werden beim Lesen migriert und als Version 2 gespeichert; Nebel, Sperren geheimer
  Bereiche, Overlay (gerade/ungerade Füllung, Name an einem Punkt innerhalb) und Treffer rechnen mit Polygonen.
  Erledigt (Schritt 2): Befehls-Panel „Bereich anlegen“ (Menüband Bereiche) oben rechts über der Karte, nicht
  modal: Form (Rechteck, Ellipse, Polygon, Lasso), Hinzufügen/Abziehen, Name, geheim, Nebel-Art, Farbe; Teile
  verbinden sich, Abziehen schneidet aus (auch Löcher); Ecken rasten am Raster ein, Alt zeichnet frei (Lasso immer
  frei); Vorschau auf der Karte; OK speichert als ein rückgängig machbarer Schritt mit neuer zufälliger ID, Esc oder
  Abbrechen verwirft; ein anderes Werkzeug beendet den Befehl. Das alte Rechteck-Werkzeug „Zone“ ist entfernt,
  Texte sagen „Bereich“. Abweichung: „Abziehen“ ist ein Schalter im Panel, weil Alt fürs freie Zeichnen gilt.
  Erledigt (Schritt 3): „Bereich bearbeiten“ per Doppelklick auf den Bereich (Browser oder Karte) oder aus dem
  Eigenschaften-Panel – derselbe Befehl mit den Werten des Bereichs: Eigenschaften, Form erweitern/abziehen, Ecken
  ziehen (eingerastet, Alt frei; danach wird die Form bereinigt), Löschen mit Rückfrage im Panel (Szenen-Overrides
  verwaisen); OK ändert den Bereich unter derselben ID als ein Schritt. Das Eigenschaften-Panel zeigt den Bereich
  nur noch an. Nicht umgesetzt: das Panel verschieben (bleibt oben rechts); Ellipsen zeigen viele Eckgriffe.
- ✓ **DC-014 Wände bearbeiten**: auswählen, Endpunkte verschieben, löschen, Ketten; Objekte als Polygon; Einweg-Wände
  (Klippen/Galerien) und Deckung (T-193). DM-Entscheidungen (2026-11-25): drei Schritte auf `feature/map-forge`
  (1. Bearbeiten und Ketten, 2. Einweg-Wände, 3. Deckung); „Wände zeichnen“ als Befehls-Panel (Art, Kette,
  OK/Abbrechen), Bearbeiten direkt mit „Auswählen“ (Endpunkte ziehen, Entf löscht, Art im Eigenschaften-Panel);
  Ketten = Gelenke über gemeinsame Endpunkte, das Format der Wände bleibt; Klippen und Deckung bringen Karte und
  Szene auf Version 3 mit Migration. Klippe (DM, 2026-11-25): oben ist links der Zeichenrichtung, ein Pfeil zeigt
  zur unteren Seite, „Richtung umdrehen“ im Zeichnen- und im Eigenschaften-Panel; Licht verhält sich wie Sicht.
  Erledigt (Schritt 1): Befehls-Panel „Wände zeichnen“ (Menüband Wände) oben rechts über der Karte: Art (Wand,
  Tür, Geheimtür, Fenster) mit kurzer Erklärung, Kette an/aus (Wand und Fenster ketten, Türen nicht), letztes Stück
  entfernen (auch Rücktaste); Enden rasten an vorhandenen Wandenden und am Raster ein, Alt zeichnet frei;
  Doppelklick oder Esc beendet eine Kette, ein zweites Esc den Befehl; OK fügt alle Stücke als ein rückgängig
  machbarer Schritt mit neuen zufälligen IDs hinzu. Mit „Auswählen“ in der Kartenschmiede: Klick wählt eine Wand
  (Umschalt: mehrere), Doppelklick die ganze Kette; ein Ende ziehen bewegt alle Wände, die dort zusammenstoßen
  (Umschalt: nur das Ende der ausgewählten Wand), zusammengefallene Wände verschwinden; Entf löscht die Auswahl;
  das Eigenschaften-Panel zeigt Anzahl, Art (änderbar) und Länge. Die Einzel-Werkzeuge Wand/Tür/Geheimtür/Fenster
  und „Letzte entfernen“ sind entfernt. Abweichung: Das Gelenk löst Umschalt statt Alt, weil Alt beim Klick ein
  Ping ist und beim Ziehen frei setzt.
  Erledigt (Schritt 2): Wandart „Klippe oder Galerie“ – einseitig: von der oberen Seite (links der
  Zeichenrichtung) sieht man hinunter, von unten nicht hinauf; Licht ebenso (jeder Betrachter und jede Lichtquelle
  hat eigene Blocker). Im Zeichnen-Panel als fünfte Art (kettet), „Richtung umdrehen“ dort und im
  Eigenschaften-Panel; auf der Karte mit Schraffur und Pfeil zur unteren Seite. Karte und Szene sind
  `schemaVersion` 3 (Migration ohne Datenänderung: ältere App-Versionen schreiben solche Dateien nicht zurück).
  Schritt 3 (Deckung) entfällt hier – DM-Entscheidung (2026-11-25): Die Deckungsmaske gehört zum Asset und wird im
  Asset-Editor festgelegt; weiter mit DC-108.
- **DC-107 Kontextsensitiver Karten-Editor** – **entfallen mit E-57/DC-122** (neu geplant in 3.9); der Text bleibt als
  Geschichte, die offenen Bench-Läufe DC-107a/f entfallen (E-81). (DM-Wunsch 2026-11-25, `docs/KARTENEDITOR.md`): Dungeon- und
  Wildnis-/Stadtkarten selbst zeichnen – Wände, Wege, Flüsse, Gebäude, Türen, Brücken als editierbare Absichten
  (Intent-Modell mit Seeds), Regel-Pipeline für Ecken, Kreuzungen, Durchbrüche, Übergänge, handgezeichnete Optik und
  Detailstreuung, daraus Sicht- und Bewegungsdaten. Assets bleiben frei platzierbar (DC-041). DM-Entscheidung
  (2026-11-25): eigenes Thema nach DC-014; zu Beginn Interview und Entscheidung zum Datenmodell (u. a. Wände als
  Linienzüge, Türen auf Wänden – heute einzelne Strecken, also Migration). Umfasst DC-026 und DC-027 ganz oder teilweise.
  Interview 2026-11-25: E-33. Pakete:
  - ◐ **DC-107a Mauern und Türen**: Datenmodell (Karte v6), Graph mit Ecken/Kreuzungen, Türen auf Mauern
    (offen/zu/geheim, Riss-Schalter), Sicht und Bewegung abgeleitet, vier Stile mit Texturen, automatischer Untergrund,
    mitwachsende Fläche, „Neue gezeichnete Karte“ im Katalog, Tab „Bauen“, Zeichnen und Bearbeiten.
    Erledigt: Kern (`core/build/masonry.ts`: Linienzüge, Türen auf Mauern, abgeleitete Sicht-Wände, Graph, Umriss,
    Ausdehnung mit Ursprung); Format: Karte Version 6 (`masonry`, `masonryDoors`, `origin`), gezeichnete Karte =
    `library/<name>.map.json` mit `resource: "drawn:"`, im Katalog gelistet; Türzustände und „gefunden“
    (`<id>:found`) im `doors` der Szene (keine neue Szenenversion); Duplizieren: bei einer gezeichneten Karte gehört
    die Zeichnung zu „nur die Karte“, über einem Bild gezeichnete Mauern nur zu „mit allem“ (DM 2026-11-25).
    Anschluss: Sicht, Licht und Nebel nehmen die abgeleiteten Wände (Ebenen der Szene); Türen per Klick, eine
    geöffnete Geheimtür bleibt gefunden, ebenso beim Entdecken eines geheimen Bereichs. Gezeichnete Karten öffnen
    ohne Bild; der Renderer legt Karte, Raster, Licht, Erinnerung und Nebel an den Ursprung (`render/pixi/origin.ts`),
    über Bildkarten liegt die Zeichnung als eigene Ebene. TV: `map.drawn` im Frame (Version 4) nur mit Mauern aktiver
    Ebenen, sichtbaren Türen und eingeschalteten Rissen – eine unentdeckte Geheimtür wird nie gesendet (Test).
    Geprüft in der App (Kartenschmiede, Spiel, TV). Vorläufige flache Optik (`render/drawnMap.ts`).
    Darstellung (`render/drawnMap.ts`, `render/build/textures.ts`, `core/build/handDrawn.ts`): Böden nach der nächsten
    Mauer mit weichen Übergängen, Mauern mit Textur, zitterndem Umriss (ortsfest, flackert nicht), Schatten,
    Lichtkante und Kontur, Ecksteine/Pfeiler an Knoten, Türen, Risse und die Geheimtür-Markierung des DM als eigene
    kleine Bilder (ein Türklick malt die Karte nicht neu). Die Karte malt sich kachelweise (`PaintedImage`), also ohne
    Canvas-Grenze; gemessen: 200 × 200 Felder, 400 Räume – Öffnen blockiert ≤ 0,7 s. Textur-Plätze (11) mit
    erzeugten Mustern als Ersatz, bis die Higgsfield-Bilder da sind (DM lädt Credits auf; Free-Tarif: Rechte vor dem
    Einchecken prüfen).
    Tab „Bauen“ (`app/build.ts`, `core/build/editing.ts`, `panels/BuildCommandPanel.tsx`): Bearbeiten, Mauer, Tür,
    Einrasten. Mauer: Befehls-Panel mit Stil, Dicke (ft) und Einrasten (Raster, halbes Raster, 45°, frei; Alt frei),
    Klick für Klick, Doppelklick/Enter beendet, Klick auf den Anfang schließt den Ring, Rücktaste nimmt den letzten
    Punkt zurück; jede Mauer ist ein Schritt. Tür: Klick auf eine Mauer, mittig auf einem Feld, „geheim“ im Panel.
    Bearbeiten: Punkte ziehen (rasten an anderen Mauern ein), Klick auf die Linie der ausgewählten Mauer fügt einen
    Punkt ein, ein Ende auf ein anderes gezogen verbindet (auf das eigene: Ring), Entf löscht Punkt/Tür/Mauer, Türen
    entlang der Mauer ziehen; Türen behalten bei Änderungen ihren Platz. Eigenschaften: Stil, Dicke, „Neu würfeln“,
    „Hier teilen“, Löschen; Tür: Breite, geheim, Riss. Die Fläche einer gezeichneten Karte folgt dem Gezeichneten.
    Katalog: „Neue gezeichnete Karte“ (Karte mit offener Kampagne), Karte mit Mauer-Symbol statt Vorschaubild,
    „Kartendatei: Gezeichnete Karte“. Geprüft in der App (Raum mit Tür, Höhlenwand, Auswahl, Speichern).
    Texturen (2026-11-26): 11 Bilder mit Higgsfield (Seedream 5.5) erzeugt, als WebP (~650 KB) in
    `app/src/render/build/textures/`; Herkunft dort im README; Rechte laut DM durch den Higgsfield-Tarif geklärt.
    Mauern werden dunkler als jeder Boden gezeichnet (lesbar auch auf gleichem Stein).
    Katalog: gezeichnete Karten mit gemaltem Vorschaubild (verkleinert gemalt, nie in voller Größe), Karte und Details.
    Nur Geändertes neu malen (`core/build/dirty.ts`): eine Änderung malt nur den Bereich der geänderten Mauern, ihrer
    Türen und der Böden mit neuer nächster Mauer neu (Renderer `repaint`); Umrisse werden je Gruppe sich berührender
    Mauern zwischengespeichert. Gemessen (200 × 200 Felder, 400 Räume): eine Mauer zeichnen blockiert ~0,18 s (vorher
    ~0,7 s); wächst die Fläche, wird alles neu gemalt.
    Offen: `npm run bench` (braucht das 4K-Testvideo und den TV) – DM.
  - ✓ **DC-107b Boden-Pinsel** mit sauberem Übergang an Mauern. DM 2026-11-26: Böden = die 4 Mauerböden, die 5
    natürlichen und neu Teppich, Marmor, Kies, Lehmweg, Moos (Higgsfield); Rand weich, an Mauern sauber (endet unter
    der Mauer); Ziehen malt, Alt radiert, Shift gerade Bahnen, Größe in Feldern; gleicher Boden verschmilzt.
    Umgesetzt: Kern (`core/build/floors.ts`: gleicher Boden wird eine Fläche, Übermalen ersetzt, Radieren nimmt weg),
    Karte Version 6 um `floors` erweitert, TV-Freigabe (aktive Ebenen), Änderungsbereich und Fläche der Karte;
    Darstellung über den automatischen Böden mit weichem Rand, nahe Mauern scharf (dort deckt die Mauer ab);
    Werkzeug „Boden“ im Tab „Bauen“ mit Boden, Pinselgröße und Pinselvorschau. 5 Texturen mit Higgsfield.
    Nebenbei behoben: Alt löste in allen Bau-Werkzeugen einen Ping aus statt „frei“ bzw. „radieren“ (seit DC-107a).
    Geprüft in der App (Teppich, Lehmweg mit Shift, Radieren mit Alt).
  - ✓ **DC-107c Eigene Mauern in Szenen** (Szene v8). DM 2026-11-26: gezeichnet im Tab „Bauen“ des Spielleiters
    (Spielstand, oder mit „Startzustand bearbeiten“ der Start); eine Szene darf Mauern/Türen/Fenster, Klippen, Wasser
    und Böden haben und gezeichnete Elemente der Karte ausblenden. Umgesetzt: Szene Version 8 mit `drawing` im
    Spielstand und im Start (eigene Zeichnung + `hidden`), „Szene zurücksetzen“ holt die des Starts zurück;
    `core/build/sceneDrawing.ts` (was die Szene zeigt: Karte ohne Ausgeblendetes plus Eigenes) für Sicht, TV und
    DM-Fenster; die Werkzeuge zeichnen in die Szene, die Karte bleibt unberührt (ihre Fläche wächst nicht mit);
    Karten-Elemente werden in der Szene ausgewählt und mit Entf/„In dieser Szene ausblenden“ ausgeblendet,
    „Wieder zeigen“ im Kartenbereich. Geprüft in der App (Barrikade nur in der Szene, auf dem TV, Karte
    unverändert).
  - Review (2026-11-26) behoben: Bearbeiten in einer Szene kopierte Karten-Elemente in die Szene (blockierend);
    zurück auf eine unveränderte gezeichnete Karte blieb das Bild der vorigen Karte stehen (blockierend); Tür →
    Fenster malte nicht neu; Türbilder und bewegtes Wasser außerhalb der Kartenfläche lagen nicht unter dem Nebel
    (jetzt auf die Fläche begrenzt); leerer Rückgängig-Schritt beim Teilen eines Sees; Geröll-Markierung nach der
    Szene; ausgeblendete Ids geprüft; `freshId` kennt alle gezeichneten Listen. Neue Tests dafür (auch auf
    Frame-Ebene). Offen: Serialisieren je Frame bei sehr großen Karten (`npm run bench`, DM).
  - ✓ **DC-107d Klippen und Abhänge** (E-34, DM-Wunsch 2026-11-26): Klippen, Abhänge, Gruben, Plateaus, Schluchten,
    Geröllhalden, Terrassen und Abgründe zeichnen; Einweg-Sicht und Bewegungsblock wie die Klippen aus DC-014;
    Aussehen nach Biom, Bewuchs an der Oberkante. Reihenfolge der Pakete b–d wählt der DM.
    Stand 2026-11-26: Kern (`core/build/cliffs.ts`: Kanten mit Oberseite links, Schlucht, Terrassen, Ring als Grube
    oder Plateau, Einweg-Sichtlinien), Karte Version 6 um `cliffs` erweitert (leer als Vorgabe), TV-Freigabe (aktive
    Ebenen, Biom; Biom eines Bereichs, aber nie eines unentdeckten geheimen), Darstellung (`render/cliffsPaint.ts`:
    Wand der Klippe, Schatten, Lippe, Geröll, Abgrund, Schnee, Bewuchs nach Biom), natürlicher Boden nach Biom fern von
    Mauern, Werkzeug „Klippe“ im Tab „Bauen“ mit Befehls-Panel und Eigenschaften (Art, Form, steil, Breite, Stufen,
    innen, Bewuchs, Richtung umdrehen, neu würfeln, teilen, löschen). 14 Texturen mit Higgsfield erzeugt.
    Geröllhalde: im DM-Fenster als „schwieriges Gelände“ markiert (gestrichelt, nur DM). Eine Klippe wird auch auf
    ihrer Wand getroffen, nicht nur an der Oberkante; nach einem Werkzeugwechsel ist nichts ausgewählt, der erste
    Klick wählt aus (fügt nie einen Punkt ein). Geprüft in der App: alle Formen und Arten, Schnee-Biom, Zeichnen,
    Auswählen und Eigenschaften im Tab „Bauen“, Markierung. ✓ bis auf die Abnahme durch den DM.
  - ✓ **DC-107e Pinsel** (E-35): Ziehen zeichnet frei (geglättet zu bearbeitbaren Punkten), Shift gerade Linien,
    Klick-Klick bleibt – für Mauer, Klippe und die folgenden Werkzeuge. Umgesetzt (`core/build/strokes.ts`,
    `addBuildStroke`): ein Strich wird geglättet und auf wenige Punkte reduziert (Ramer–Douglas–Peucker, ein Achtel
    Feld), seine Enden rasten an Punkten anderer Linien ein; endet er am Anfang, wird er ein Ring (Klippe: Grube);
    für sich allein wird er sofort Mauer/Klippe, nach geklickten Punkten führt er die Linie fort. Shift + Ziehen:
    gerades Stück, eingerastet wie Klicks. Ein Klick ohne Bewegung bleibt ein Punkt. Vorschau beim Ziehen. Geprüft in
    der App (Wellenmauer, gerade Mauer mit Shift, Grube als Schleife).
  - ◐ **DC-107f Wasser** (E-35): Fluss/Bach, See/Teich, Meer/Küste, automatische Wasserfälle an Klippen; animierte
    Strömung, Wellen, Schaum und Brandung, je Karte abschaltbar; nur Optik. 60 FPS auf dem TV (`npm run bench`).
    Umgesetzt: Kern (`core/build/water.ts`: Fluss als Linie mit Breite, See/Meer als Ring, Wasserfälle wo ein Fluss
    eine steile Klippe von oben nach unten kreuzt, Rundung nach Chaikin), Karte Version 6 um `waters` und
    `waterAnimated` (an) erweitert, TV-Freigabe (aktive Ebenen); Ruhebild (`render/waterPaint.ts`: nasses Ufer, beim
    Meer Sandstreifen, zur Mitte tiefer, Schaumlinie, Wasserfall mit Gischt); bewegtes Wasser als eigene Ebene mit
    Shadern (`render/pixi/water-layer.ts`: Strömung in Zeichenrichtung mit Schaum an Uferstellen, Wellen und
    Glitzern, Wellen zum Ufer – Brandung beim Meer, sanft beim See –, fallendes Wasser), unter Figuren und Nebel;
    Werkzeug „Wasser“ im Tab „Bauen“ (Pinsel, Shift, Klicks; See/Meer schließen sich selbst), Eigenschaften (Art,
    Breite, Fließrichtung umdrehen, teilen, löschen), Schalter „Wasser bewegt sich (diese Karte)“. 3 Texturen mit
    Higgsfield. Geprüft in der App (alle Arten, Wasserfall, Bewegung, Zeichnen). Offen: `npm run bench` – DM.
  - ✓ **DC-107g 2,5D und Automatik** (E-35): Höhe und Seitenflächen von Mauern und Klippen, Lichtrichtung je Karte;
    Türme an Ecken, Zinnen, Ufer-Details, weiche Übergänge (je abschaltbar); Fenster in Mauern und Häusern.
    Umgesetzt: Karte Version 6 um `lightAngle` (45°), `autoShore`, `autoGrowth` erweitert, Mauern um `height` und
    `fortified`, Türen um `window`. Fenster: Fenster-Wand in der Lücke (verdeckt weder Sicht noch Licht), nie geheim,
    nie per Klick geöffnet, auf dem TV immer als Fenster. 2,5D (`render/drawnMap.ts`): Mauern stehen in ihrer Höhe
    (je Stil, Wehrmauer höher, je Mauer änderbar) mit Seitenfläche und angehobener Krone, Schatten in Lichtrichtung;
    Wehrmauern mit Zinnen und runden Türmen an Ecken, Enden und alle sechs Felder, nie in Toren oder Fenstern;
    Klippenwände je nach Licht hell oder im Schatten. Automatik (`render/detailsPaint.ts`): Steine und Schilf an Ufern
    (Meer nur Steine, kein Schilf in Schnee/Wüste), Bewuchs am Mauerfuß auf natürlichem Boden, ausgetretener Boden
    vor Türen; weiche Übergänge der Böden gab es schon. Bedienung: Tür-Werkzeug mit Tür/Geheimtür/Fenster, Mauer-
    Werkzeug mit „Wehrmauer“, Eigenschaften mit Höhe und Wehrmauer, Kartenbereich mit Lichtrichtung und den zwei
    Automatik-Schaltern. 2 Texturen mit Higgsfield. Geprüft in der App (Burg mit Toren, Fenster, Licht aus zwei
    Richtungen, Ufer). Hinweis: der Leistungstest in `cover.test.ts` schlägt unter starker Rechnerlast fehl, allein
    läuft er durch.
  - Danach (eigene Pakete): Wege/Flüsse/Brücken, Räume und Dächer, Detailstreuung, Wildnis-/Stadt-Modus → neu
    geplant in 3.9 (E-46 ff.).
- **DC-015 Assets und Ebenen** – Props siehe DC-041, Stockwerke DC-020, Zeichenebenen DC-101 (E-18).

### 3.3 Kartenschmiede (weiter)

- ✓ **DC-101 Ebenen** (E-18, E-28): eigene Ebenen mit Sichtbarkeit im Editor, Sperre, Aktiv-Schalter je Szene,
  Auslöse-Bereich, Gegenebene und Höhen-Level (Zeichenreihenfolge) – siehe E-28. Erledigt: Karte V4 und Szene V6
  mit Migration (alte Dateien: alles auf der Grundebene „Karte“). Kartenschmiede: Ebenenliste im Browser mit
  aktueller Ebene (neue Wände, Bereiche, Lichter und Assets landen darauf), Auge (im Editor ausblenden), Sperre,
  Höher/Tiefer und Einstellungen (Name, Höhe, anfangs aktiv, Auslöse-Bereich mit „beim Verlassen aus“,
  Gegenebene – gegenseitig, Löschen mit Rückfrage: Elemente gehen auf die Grundebene); „Ebene“-Auswahl in den
  Eigenschaften von Wänden, Bereichen, Lichtern und Assets. Szene/Orchestrator: Häkchen „aktiv“ je Ebene (Start und
  Spiel getrennt, Gegenebene schaltet mit), automatischer Auslöser beim Betreten eines Bereichs durch einen SC
  (aus beim Verlassen, wenn eingestellt), Protokolleintrag. Elemente inaktiver Ebenen fehlen in Sicht, Licht und
  TV-Projektion, werden aber nicht als ausgeblendet gespeichert; Assets werden nach Ebenenhöhe gezeichnet.
- ✓ **DC-119 Lebendige Karten** (E-36) – Varianz und Generator, Teilpakete (Generator, Fels und Malerei **entfallen
  mit E-57/E-66/DC-122**; Varianz-Funktionen und Texturen bleiben):
  - ✓ **DC-119a Böden**: Böden und Naturgrund wiederholen statt einer Textur einen komponierten Bogen aus 16×16
    Zellen: Flecken aus Varianten und Drehungen (`core/build/variance.ts`, deterministisch je Seed), phasengleich,
    sodass das Muster eines Fleckens in einem Stück weiterläuft – Kachelböden wechseln an Zellgrenzen in großen
    Flecken (die Fuge verdeckt den Wechsel, Dielen behalten ihre Richtung), Naturböden in weichen runden Flecken;
    Varianten werden auf die Helligkeit der Grundtextur eingeebnet; darüber großflächiges, mit dem Bogen nahtlos
    periodisches Hell/Dunkel und ein leiser Schatten je Kachel. Abgewetzte Wege zwischen Türen (A* um Mauern,
    durch Türöffnungen; im Geometrie-Cache), als weicher, leicht schlängelnder Pfad gemalt; aus mit dem
    Automatik-Schalter der Karte. 69 Varianten-Texturen (je 3 für alle Böden, Gründe, Mauern, Klippen, Wasser)
    mit Higgsfield erzeugt (~242 Credits, Herkunft im Textur-README); Mauern/Klippen/Wasser nutzen sie ab
    DC-119b/c. Offen aus der Ansicht: Dielen-Varianten unterscheiden sich im Maßstab (wirkt wie gewollter
    Bodenwechsel – beobachten); Rand-Trim an Mauern kommt mit DC-119b.
  - ✓ **DC-119b Mauern und Klippen**: Die Textur folgt der Linie – Scheiben des Bildes, je zur Laufrichtung
    gedreht, das Quellfenster wandert mit der Strecke (`lineStrips`, pur mit Tests); Mauerkronen und Klippenwände
    biegen sich mit, Varianten je Mauer/Klippe aus DC-119a. Kantenrauheit je Mauergruppe (Seed der Gruppe statt
    nur des Stils): keine zwei geraden Mauern wackeln gleich. **Verfallsgrad je Element** (Mauer und Klippe,
    Regler „Verfall“ in den Eigenschaften): Risse und fehlende Steine auf der Krone, Geröll am Fuß; Karte v7 und
    Szene v9 (optionales Feld `decay`, Leer-Migrationen), in der TV-Projektion mitgegeben (nur Optik). Dazu eine
    dunkle Fundamentlinie am Mauerfuß (der Rand-Trim aus DC-119a in schlichter Form). Nach dem Review: der
    Verfall-Regler schreibt erst beim Loslassen (ein Undo-Schritt). Beobachten: die Linien-Scheiben werden je
    GPU-Kachel nicht auf die Kachel beschnitten – auf sehr großen gezeichneten Karten ggf. Beschnitt nachrüsten.
  - ✓ **DC-119c Wasser**: Organische Uferlinie je Seed (`organicLine`, ortsbasiert und damit nahtfrei auf Ringen;
    lange Segmente werden erst unterteilt, damit auch schnurgerade Linien Buchten bekommen): Flüsse bekommen ein
    wanderndes Rückgrat und Ufer mit atmender Breite (`riverSpine`/`riverRibbon`), Seen/Meere Buchten und Zungen
    statt der glatten Offset-Linie; Anstrich, bewegtes Wasser und Ufer-Details bauen auf demselben Band auf und
    bleiben deckungsgleich. Die Flusstextur läuft in Scheiben **mit der Strömung** (die bewegte Schicht tat das
    schon über ihre UVs). **Flachzonen**: am Ufer schimmert der Grund durch (Meer: Sand, sonst Kies, zwei Bänder);
    die Wasserfläche nutzt ihre Texturvarianten je Seed (DC-119a). Tests für `organicLine`/`waterOutline`
    nachgezogen (Determinismus, Schranken).
  - ✓ **DC-119d Flächen-Generator**: Werkzeug „Generieren“ im Bauen-Tab: Bereich aufziehen (auf ganze Zellen
    gerastet, ab 4×4), der Generator füllt ihn – Stil **Dungeon** (Raumgraph: Räume, Gänge als Spannbaum, Türen an
    den Übergängen; alles zusammenhängend) oder **Höhle** (Cellular Automata, nur die größte Kaverne, organisch
    geglättete Wände); Dichte-Regler, Seed-Feld und „Neu würfeln“ wirken **sofort** auf die Vorschau in der Karte.
    Erzeugt gezeichnete Mauern (Ringe aus der Konturverfolgung), Türen darauf und eine Bodenfläche der offenen
    Form. „Fertig“ backt als **einen** Undo-Schritt ein, „Verwerfen“ (auch Werkzeugwechsel) stellt die Karte
    zurück. Kern pur mit Tests (`core/build/generate.ts`: Determinismus, Zusammenhang, Konturen, Elemente); Lichter
    und Seed-Notiz an der Karte folgen mit DC-119e. Nach dem Review abgedichtet: Ebenen-/Szenen-/Tab-Wechsel und
    `commitView` werfen die Vorschau vorher ab, **Speichern parkt sie** (nie auf der Platte), Undo/Redo während
    der Vorschau verwerfen nur sie (Verlauf unberührt), und ein alter Schnappschuss kann nie über spätere Arbeit
    zurückgeschrieben werden – alles mit Tests.
  - ✓ **DC-119e Ganz-Karten-Generator**: „Karte generieren …“ im Kartenkatalog öffnet einen Dialog mit Name,
    Stil (Dungeon/Höhle), Größe in Feldern, Dichte, Seed + „Neu würfeln“ und Schaltern für **Tümpel** (Höhle:
    Mulden abseits der Wände, nur zusammenhängende Teiche), **Fackeln** (Dungeon: 1–2 je Raum an der Wand; Höhle:
    sparsam an der Wand; mit Fackeln steht die Karte auf „Dunkel“) und **Verstreute Details** (Moos- bzw.
    Geröllflecken). Eine schematische **Live-Vorschau** zeichnet bei jeder Änderung neu. „Karte erzeugen“ backt
    alles als neue gezeichnete Karte in die Bibliothek (Mauern, Türen, Böden, Seen, Lichter; zufällige Ids) und öffnet sie;
    **Seed+Parameter** stehen als Notiz `generated` an der Karte (optionales Feld in v7). **Abweichung mit
    DM-Entscheid (2026-11-26): ohne Worker** – gemessen ~10 ms (Dungeon) / ~3 ms (Höhle) bei 120×90 Feldern,
    ein Worker käme erst, wenn ein Stil spürbar teurer wird. Klippen und Außen-Stile (Gebäude, Wildnis) folgen
    später als eigene Stile.
  - ✓ **DC-119f Massiver Fels** (DM-Wunsch 2026-11-26): Generierte Höhlen und Dungeons waren nur Mauern auf offenem
    Grund; jetzt liegen sie **eingelassen im Fels**. DM-Entscheidungen: **erhöhter Fels** (Felsoberfläche aus der
    Mauertextur, angehoben, mit Flanke zur Lichtrichtung und Schatten in die Gänge) und gespeichert als **Fels-Seite
    an geschlossenen Mauern**: optionales Feld `solid` (`outside` = Höhle/Dungeon im Stein, `inside` = Felsblock)
    und `solidReach` (wie weit der Fels außen reicht; ohne: bis zum Kartenrand). Karte v8 / Szene v10 mit
    Leer-Migrationen, TV-Projektion trägt beide Felder (nur Optik; Sicht und Bewegung bestimmen weiter die
    Mauern). Der Fels folgt den Mauern auch nach Handbearbeitung (`core/build/rock.ts`, rein, mit Tests: außen,
    Reichweite, Blöcke, zwei Höhlen füllen sich nie gegenseitig, Kartengrenze). Generator: äußere Ringe tragen Fels
    außen, Löcher (Säulen) sind Felsblöcke; der Flächen-Generator lässt den Fels nur 2,5 Felder um das Gegrabene
    reichen, die Ganz-Karte füllt bis zum Rand. In den Eigenschaften geschlossener Mauern: Auswahl „Fels“
    (keiner/außen/innen). Der Fels steht niedriger als die Mauerkrone, damit einfeldbreite Gänge lesbar bleiben.
    Nach dem Review: die Reichweite entsteht als Raster-Weitung des Rings (Kontur über die Kantenmitten geglättet,
    organischer Rand) statt als Pinselstrich – eine mittlere Höhle ~75 ms statt ~200 ms, eine 120×80-Höhle ~270 ms
    statt ~860 ms; das Ergebnis wird zwischengespeichert, Tür- und andere Mauer-Änderungen rechnen nichts neu. Die
    Katalog-Vorschau skaliert die Reichweite mit. Hinweise: ein „außen“ ohne Reichweite füllt bis zum Kartenrand;
    eine Höhle in einem Felsblock wird vom Block gefüllt; ein aufgetrennter Ring trägt keinen Fels, bis er wieder
    geschlossen ist.
- ✓ **DC-020 Ebenen (Stockwerke)** (E-40): anlegen, umbenennen, eigenes Bild gleicher Größe, Arbeitsebene vs. TV-Ebene,
  Freigabe, Nebel je Ebene (T-118a/c/d). Branch `feature/map-forge-more`. Erledigt in drei Schritten:
  (a) Karte v11 `storeys` (Name, Höhe, Bild, Grundfläche, Start-Nebel), `storey` an jedem Element und jeder
  Figur, Szene v12 `storeyFog` und `tvStorey`; eine Ansicht zeigt ein Stockwerk, die anderen werden beiseitegelegt
  und beim Speichern zusammengeführt; Browser › Stockwerke: arbeiten auf, darüber/Keller anlegen, umbenennen,
  löschen (mit allem darauf). (b) `core/storeyShape.ts` Grundfläche (geschlossene Mauern, Böden, von Hand) und
  Stockwerke darunter; TV-Frame mit `storeyClip` und `below` (je Stockwerk eigener Nebel), das TV-Fenster zeichnet
  darunter weichgezeichnet und schneidet oben auf die Grundfläche; DM-Fenster dieselbe Unterlage ohne Nebel.
  (c) „Dieses Stockwerk auf den TV“ (mit Übergang), ausgewählte Figur auf ein anderes Stockwerk setzen, Bereich zur
  Grundfläche übernehmen / gezeichnete Grundfläche leeren. In der App geprüft (Turm über der Krypta: unten
  weichgezeichnet mit eigenem Nebel, oben eigener Nebel). Bild je Stockwerk in der Kartenschmiede (Kartengröße, geprüft).
  Offen: Varianten je Stockwerk, Treppen (DC-026); die Grundfläche eines Stockwerks ist auf dem TV als
  Umriss erkennbar (folgt aus E-40). Nach dem Review: Türzustände auf anderen Stockwerken bleiben erhalten;
  Elemente/Figuren eines gelöschten Stockwerks werden nie gezeigt (aufbewahrt); die TV-Grundfläche kommt nur aus
  Sichtbarem (aktive Ebenen, nicht ausgeblendet); „Gruppe aufstellen“ und neue Szenen zählen Figuren aller
  Stockwerke; Kartenkopie erneuert Stockwerk- und Varianten-IDs; Entwürfe (Bild anpassen, Leck-Prüfung) enden beim
  Wechsel von Tab/Arbeitsbereich; Variantenname nie leer; Stockwerke darunter werden nur bei Dokumentänderungen
  neu gebaut (live, wenn der DM in der TV-Szene darunter arbeitet). Benchmark mit Stockwerk über 4K-Video steht
  aus (eigener Renderer je Stockwerk, CSS-Unschärfe).
- ✓ **DC-021 Rastereinmessung per N×N-Box** statt 3-Punkt, als Befehls-Panel; Raster verschieben; Schwenken während
  des Einmessens (T-177, T-251). Erledigt: Befehls-Panel „Raster einmessen“ (Menüband Karte › Raster): Felder je
  Seite 1–10 (Standard 3); ein auf der Karte aufgezogenes Quadrat über N×N Felder des gedruckten Rasters ergibt
  Zellgröße und Versatz, das Raster zeigt sich sofort (beim Einmessen immer sichtbar); innen ziehen verschiebt Box
  und Raster, Pfeiltasten 1 px (Umschalt 10 px), Zellgröße und Versatz auch als Zahl; OK speichert als ein
  rückgängig machbarer Schritt, Abbrechen/Esc oder ein anderes Werkzeug stellt das alte Raster wieder her, Speichern
  während des Einmessens schreibt die Vorschau nicht. Schwenken mit mittlerer/rechter Maustaste oder Leertaste. Die
  3-Punkt-Kalibrierung ist entfernt; die Box misst kein gedrehtes Raster (Drehung wird 0, das Feld bleibt in der
  Datei).
- ✓ **DC-022 Zuschneiden, Drehen, Bildanpassung** nicht-destruktiv (T-192, E-42). Branch `feature/map-forge-more`.
  Erledigt: Karte v11 `look` (Drehung 0/90/180/270, Zuschnitt, Helligkeit/Kontrast/Sättigung/Farbton). Drehen
  dreht die **Ansicht** (DM-Fenster über `render/viewTransform.ts`, TV über die Frame-Drehung = Tisch + Karte) –
  die Daten (Wände, Nebel, Figuren, Szenen) bleiben unverändert und drehen so alle mit. Zuschnitt und Anpassung
  wirken beim Laden auf eine Kopie des Bildes (`mapBinding`, Video nur Anpassung per CSS-Filter); außerhalb des
  Zuschnitts schwarz. Befehls-Panel „Bild anpassen“ (Karte › Karte) mit Vorschau, Zuschnitt auf der Karte
  aufziehen, OK als ein Schritt. Gezeichnete Karten: nur Drehen. In der App geprüft (DM-Fenster und TV).
- ✓ **DC-023 Kartenvarianten** je Ebene (Tag/Nacht/zerstört) (T-191, E-41). Branch `feature/map-forge-more`.
  Erledigt (für die Grundkarte; je Stockwerk kommt mit DC-020): Karte v11 `variants` (Name, Bild aus der
  Bibliothek in Kartengröße, optional Licht), Szene v12 `variant` in Spiel und Start. Karteneinstellungen:
  „Variante hinzufügen …“ prüft die Größe (verständliche Meldung), Name und Licht je Variante, entfernen. Im
  Orchestrator wählt der Browser unter der Karte die Variante; ihr Licht zählt für Sicht und TV, ein Wechsel im
  Spiel blendet auf dem TV über (Übergang der Karte). Das Bild der Variante wird wie das Kartenbild aufgelöst;
  bis dahin bleibt die Karte schwarz (nie kurz das andere Bild). In der App geprüft (falsche Größe abgelehnt,
  Nacht-Bild auf dem TV unter dem Nebel).
- **DC-024 UVTT-Import** mit Raster, Wänden, Türen, Lichtern (T-198). **Zurückgestellt** (DM 2026-11-26).
- ✓ **DC-025 Testfigur und Leck-Prüfung** für Wände (T-194, E-43); automatische Wände aus Bereichen (T-141) später.
  Branch `feature/map-forge-more`. Erledigt: `core/leaks.ts` (offene Wandenden, Lücken bis ½ Feld als eine
  Lücke, Türen ohne Anschluss; Klippen ausgenommen; Tests); Kartenschmiede › Hindernisse › „Leck-Prüfung“ öffnet
  ein Befehls-Panel mit Liste (Klick zeigt die Stelle) und Schalter „Testfigur“ mit Dunkelsicht; die Testfigur
  ist ziehbar, ihre Sicht wird wie die einer Spielerfigur gerechnet (Wände inkl. gezeichneter Mauern und
  Asset-Türen, Licht, Dunkelsicht) und hell gezeigt; Lücken rot markiert. Nichts davon wird gespeichert oder an
  den TV geschickt. In der App geprüft (Beispielkarte: keine Lücken, Sicht durch die Durchgänge).
- ✓ **DC-026 Parametrische Räume, Gelände mit Bewegungskosten, Treppen zwischen Ebenen** (T-195–197). Treppen
  erledigt (E-44, Branch `feature/stairs`): `core/stairs.ts` (Tests), Karte v12 `stairs`, Werkzeug „Treppe“
  (Kartenschmiede › Hindernisse), Eigenschaften (Ziel, Richtung, entfernen), Rückfrage beim Abstellen, TV folgt
  allen Spielerfiguren, Stufenbild im TV- und DM-Fenster (nur die Lage geht in den Frame). Kartenkopie erneuert
  Treppen-IDs. In der App geprüft. Parametrische Räume erledigt (E-45, Branch `feature/parametric-rooms`):
  `core/build/rooms.ts` (Ableitung, Griffe; Tests), Karte v13 `rooms`, Ableitung in `sceneMap` (Sicht, TV, DM-Bild),
  Werkzeug Bauen › Raum mit Befehls-Panel, Bearbeiten (Griffe, verschieben, Punkte einfügen/löschen),
  Eigenschaften, „Räume in Mauern umwandeln“; Türzustände der abgeleiteten Türen bleiben in der Szene. In der App
  geprüft. Gelände mit Bewegungskosten entfällt (DM 2026-11-26: wird nicht benötigt).
- **DC-027 Karte aus Kacheln, eigene Karten zeichnen** (T-190, Stufe 6) – geht in DC-107 (Zeichnen) und DC-119 (Generator) auf.
- **DC-028 Einzelkarte teilen als `.dmmap`** (T-148).

### 3.4 Kampagne, Szenen, Atlas

- **DC-030, DC-031, DC-032** – gehen in DC-091 bis DC-095 auf.
- **DC-033 Sessions und Unterszenen** im Browser (T-152, T-160a/b).
- ✓ **DC-034 Dokument-Tabs** für offene Szenen/Karten, „Szene auf den TV“ nur auf Befehl; Kartenänderungen an
  der Szene auf dem TV erst nach Bestätigung (E-25, E-30; T-223a/b, T-134b). Schritte: 1. Sitzungen je Dokument
  (Szene, Karten-/Szenendatei, Rückgängig, Speichern) und die Tab-Leiste für Szenen; 2. TV per Befehl, TV-Szene im
  Hintergrund, Rückfrage im Orchestrator, Schließen der TV-Szene; 3. Karten-Tabs und „Auf den TV übernehmen“;
  4. Tabs je Kampagne wiederherstellen, TV nach dem Start geschwärzt.
  Erledigt (Schritt 1): Jede offene Szene ist eine Sitzung (Karten- und Szenendatei, Rückgängig, ungespeicherter
  Zustand, Effekte, Rückfragen); die Tab-Leiste in der Titelleiste zeigt die offenen Szenen (aktive mit Akzentlinie
  und Punkt, solange nicht gespeichert), Klick wechselt (vorher wird gespeichert), ✕ oder Mittelklick schließt;
  eine Szene aus dem Browser oder eine neue Karte öffnet sich als Tab. Szenen auf derselben Karte teilen deren
  letzte Änderungen.
  Erledigt (Schritt 2): Der TV wechselt nur per Befehl – „Szene auf den TV“ (Menüband Spiel › Szene, Kontextmenü
  des Tabs); der Tab der TV-Szene trägt ein TV-Zeichen. Eine Szene kommt nie von selbst auf den TV (DM-Entscheidung
  nach dem Review). Während ein anderer Tab gezeigt wird, baut der TV seine Szene aus deren Dateien (sie ändert sich im
  Hintergrund nicht); die Tischmitte gehört zur Szene, Drehung/Schwärzung/Kalibrierung zum TV. Wechselt der DM im
  Orchestrator auf eine andere Szene, fragt unten rechts „… auch auf den TV?“ (blockiert nicht). Schließen des
  TV-Tabs fragt vorher, danach ist der TV schwarz (ohne Daten einer Szene im Bild). Die Hintergrundmusik gehört zur
  TV-Szene (was die Spieler hören): ein Tab-Wechsel ändert sie nicht, „Auf den TV“ übernimmt die der Szene.
  Nebenbei behoben: eine neu geöffnete Szene übernahm die Tischmitte der vorigen.
  Erledigt (Schritt 3): Karten-Tabs – ein Klick auf eine Bibliotheks-Karte öffnet sie allein als Tab (keine
  Szene); „Neue Szene auf dieser Karte“ im Kontextmenü der Karte und des Tabs. Ein Karten-Tab zeigt sich nur in der
  Kartenschmiede (Wechsel dorthin); im Orchestrator tritt die TV-Szene (sonst der letzte Szenen-Tab) an seine
  Stelle. Kartenänderungen an der Karte der TV-Szene (in deren Tab oder einem Karten-Tab derselben Karte) zeigt der
  TV erst nach „Auf den TV übernehmen“ (Hinweis unten rechts, Protokolleintrag); Szenenänderungen gehen sofort
  hin. Tabs haben eine Mindestbreite, die Leiste scrollt.
  Erledigt (Schritt 4): Offene Tabs, der gezeigte Tab und die TV-Szene werden je Kampagne als Geräte-Einstellung
  gemerkt (bei jedem Speichern, auch nur nach einem Tab-Wechsel) und beim Öffnen der Kampagne in ihrer Reihenfolge
  wiederhergestellt; fehlende Szenen/Karten bleiben zu (Protokolleintrag). Nach dem Öffnen ist der TV geschwärzt,
  bis der DM „Szene auf den TV“ wählt oder die Schwärzung aufhebt.
  Nach dem Review: Tabs im Hintergrund mit ungespeicherten Änderungen werden beim nächsten Speichern mitgeschrieben
  (Punkt am Tab), Speichern wartet auf ein laufendes Speichern; die Hintergrundmusik gehört der TV-Szene, ohne
  TV-Szene der gezeigten (Schließen der TV-Szene löscht keine Musik mehr aus einer Szenendatei); der TV ist beim
  Öffnen der Kampagne von Anfang an schwarz; sein Maßstab kommt aus dem Raster der TV-Szene; Rückgängig bleibt in
  der Ebene, in der es aufgezeichnet wurde; ein Karten-Tab erscheint nie im Orchestrator; Pings erreichen den TV
  auch, solange Kartenänderungen warten; ein geschlossener Tab kommt beim Öffnen nicht zurück.
- ✓ **DC-034b Kreaturen als Tabs** (E-30): Ein Klick in der Kreaturen-Liste und „Neue Kreatur/Neuer Charakter“
  öffnen die Kreatur als Tab (Figur-Symbol, Name folgt dem Werteblock) im Arbeitsbereich Kreaturen; die Szene oder
  Karte dahinter und der TV bleiben. Ein Szenen-/Karten-Tab führt zurück in Kartenschmiede bzw. Orchestrator (wo
  zuletzt); Schließen zeigt den Nachbarn; Kreatur-Tabs kommen je Kampagne wieder (gelöschte bleiben zu). Nebenbei
  behoben: eine neue Kreatur bekam die id ihrer Vorlage (jetzt neu und zufällig) und einen festen englischen Namen.
  Werteblock-Änderungen haben weiter kein Rückgängig.
- ✓ **DC-034c Assets als Tabs** (E-30): „Asset bearbeiten“ (Doppelklick, Eigenschaften) öffnet den Asset-Editor als
  Tab (Würfel-Symbol) im Asset-Vault. DM-Entscheidung (2026-11-25): Der Entwurf bleibt beim Wechseln und bei „Zurück
  zum Katalog“ im Tab (Punkt am Tab); OK speichert (der Tab bleibt), Abbrechen verwirft und schließt den Tab; das ✕
  fragt bei nicht gespeichertem Entwurf „Verwerfen?“. Asset-Tabs kommen je Kampagne wieder (fehlende bleiben zu).
  Nebenbei behoben: Tabs werden bei jeder Änderung der Tab-Leiste gemerkt (vorher nur beim Speichern – ein
  Kreatur-Tab ging beim Beenden verloren); beim Öffnen werden die gemerkten Tabs gelesen, bevor sich etwas öffnet.
- **DC-034d Notizen und Handouts als Tabs** – auf der Tab-Leiste aus DC-034; hängt an DC-037 (Notizen) und den
  Handouts.
- **DC-035 Papierkorb-Ansicht** mit Wiederherstellen (ohne Überschreiben) und „Papierkorb leeren“ von Hand; kein
  automatisches Löschen (E-21; T-122).
- **DC-036 Konfliktkopien und Platzhalter** von Cloud-Sync erkennen (T-103a).
- **DC-037 Notizen als Markdown** für jeden Editor (Obsidian-kompatibel), im Browser und Detail-Panel
  (T-161a/b, T-163).
- **DC-038 Atlas: Explorer, Szenen-Editor** mit Tokens, Props, Startzuständen, Fallen/Triggern, Phasen
  (T-181, T-209, T-210, T-227).
- **DC-039 Atlas-Planung**: Weltkarte mit Pins, Flussgraph, Checkliste, Suche, Zeitleiste, Beziehungen, Vorlagen
  (T-184, T-216–T-230).

### 3.5 Asset-Vault und Kreaturen

- ✓ **DC-040 Asset-Bibliothek** (E-27; T-178, T-179): Asset-Format Version 2 (Sidecar je Datei); Import mehrerer
  Dateien bzw. per Ziehen mit Duplikat-Erkennung, Art aus Dateityp, Größe aus „_2x2“; Asset-Vault mit
  Vorschau-Raster, Suche, Filtern (Art, Unterart, Umgebung, Tags, Sammlungen, Favoriten), Eigenschaften mit
  5-ft-Vorschau, Mehrfachauswahl, Stern, Sammlungen verwalten und Ziehen auf Sammlung; Audio der Bibliothek
  erscheint mit; Vorschaubild-Cache im App-Datenordner (Protokoll nur Bilder, nur DM-Fenster).
  Erledigt: Asset-Format 2 (alte Audio-Sidecars werden als Geräusch-Assets gelesen, das Soundboard schreibt
  Geräusch-Assets); Asset-Vault mit Katalog (Vorschaubilder auf Schachbrett, Größenregler, Suche, Stern,
  Mehrfachauswahl mit Umschalt/Strg), Browser (Arten mit Anzahl, Favoriten, Umgebungen, Sammlungen anlegen,
  umbenennen, löschen mit Bestätigung, Assets darauf ziehen), Eigenschaften (Name, Art, Unterart, Umgebungen,
  Tags, Größe, Gruppe, Sammlungen, Favorit; bei mehreren: gemeinsame Werte, „verschieden“, Änderungen gelten für
  alle) mit Vorschau auf dem 5-ft-Raster; Import per Dialog (mehrere Dateien) oder Ziehen ins Fenster (als Bytes,
  nie als Pfad), Duplikate per Hash. Vorschaubilder erzeugt das DM-Fenster, der Hauptprozess hält sie im
  App-Datenordner (nur PNG/WebP, Schlüssel aus Pfad/Größe/Zeit) – enger als freigegeben: ohne Änderung am
  Asset-Protokoll. Die Kartenliste der Schmiede zeigt keine Assets mehr. Änderungen im Vault sind nicht
  rückgängig machbar (direkt in die Sidecars). „Zuletzt benutzt“ kommt mit DC-041 (Platzieren). Import einer
  Datei, die die Bibliothek schon als Karte, unlesbar oder aus neuerer App-Version hat: bleibt unverändert,
  Hinweis im Log (keine Umwandlung in ein Asset).
- ✓ **DC-040b Pack-Import** (E-27; T-231): Ordner wählen, Unterordner ankreuzen, Fortschritt und Abbrechen ohne
  halbe Dateien; Ordnernamen → Tags plus „pack: …“; Varianten (oak_01, oak_02 …) als Gruppe; Namenskonflikte
  automatisch umbenennen. Import aus Karte/Handout heraus kommt mit DC-041 bzw. den Handouts.
  Erledigt: „Pack importieren“ (Menüband Asset): Ordner im nativen Dialog wählen; Dialog mit Pack-Name und
  Ordnerbaum (Häkchen, Unterordner folgen, Alle/Keine, Anzahl und Größe); Import Datei für Datei mit
  Fortschritt und Abbrechen (bis dahin kopierte Dateien bleiben, keine halbe Datei: erst daneben schreiben, dann
  verlinken); Duplikate über einen Größen-/Hash-Index der Bibliothek; Tags aus den Ordnern unter dem Pack plus
  „pack: <Name>“, Varianten (nummerierte Geschwister im selben Ordner) mit Gruppe „<Pack>: <Grundname>“; Größe aus
  „_2x2“. Versteckte Dateien, Sidecars, andere Dateitypen und Verknüpfungen werden übersprungen; das Fenster
  kennt nur ein Kennzeichen des Packs und Ordnernamen aus dem Scan. Schon vorhandene Dateien bleiben
  unverändert (keine Pack-Tags nachträglich).
- ✓ **DC-109 Asset-Editor** (E-27; T-202): in der Vault-Mitte – Größe in Feldern, Deckungsmaske (Kreis/Polygon,
  Vorschlag aus Transparenz), Licht (hell/dämmrig, Farbe, Flackern), Effekt-Verhalten (Dauerschleife an/aus,
  einmal auslösen, mit Licht/Ton). DM-Entscheidungen (2026-11-25): Deckung hält auch Licht auf (wie Sicht); vorerst
  nur volle Deckung.
  Erledigt: Doppelklick auf ein Asset (oder „Asset bearbeiten …“ im Asset-Panel) öffnet es in der Vault-Mitte
  auf dem 5-ft-Raster in seiner Größe; Befehls-Panel mit Größe, Deckungsmaske (Kreis aufziehen, Polygon klicken,
  „Aus Umriss vorschlagen“ aus dem Alphakanal – größter Umriss, vereinfacht –, Griffe ziehen, Entfernen), Licht
  (bei Lichtquellen immer, sonst „Bringt ein Licht mit“: hell/dämmrig, Farbe, Flackern, Position per Klick) und
  bei Effekten Dauerschleife bzw. einmal auslösen; OK speichert, Abbrechen/Esc verwirft. Format: `cover`,
  `light`, `effect` im Asset-Sidecar (Version 2, noch nicht in `main`, daher ohne Versionssprung); Masken und
  Licht in Feld-Koordinaten der Grundfläche. Ton am Effekt kommt mit DC-104; wirksam werden Maske und Licht mit
  DC-041/DC-108.
- ✓ **DC-212 Asset-Vault: Bestandsaufnahme und große Bibliotheken** (DM 2026-12-05): Vault und Editor in der App
  durchgesehen, mit 1500 erzeugten Assets und einem Pack mit 3000 Bildern gemessen.
  (1) **Katalog zeichnet nur die sichtbaren Karten** (`core/gridWindow.ts`, `ui/useGridWindow.ts`, selbst
  geschrieben, keine Abhängigkeit): bisher wurden alle Karten aufgebaut und für alle sofort Vorschaubilder
  angefordert. Gemessen (Software-Grafik der Testumgebung): Elemente im Fenster 15 400 → 800 (Pack: 30 400 →
  1100); alle sichtbaren Vorschaubilder da nach 0,8 s (vorher 4,8 s aus dem Zwischenspeicher, 15 s beim ersten
  Mal); Pack mit 3000 gezeigt nach 0,4 s (vorher 42 s); Bereichsauswahl 0,15–0,2 s (vorher 0,34 s). Auswahl und
  Suche kosten im Profil nur noch rund 20 ms eigene Rechenzeit, der Rest der gemessenen 0,2–0,35 s ist Zeichnen
  in der Software-Grafik. Bereichsauswahl über nicht gezeichnete Karten hinweg geprüft (853 gewählt).
  Worker/Shader: nicht nötig – die Arbeit entfällt.
  (2) **Eigenschaften-Panel** läuft nicht mehr rechts über (Felder und lange Pack-Pfade nehmen die Breite, die da
  ist). (3) **Statusleiste** zeigt Raster und „Erkundet“ nur, wo an einer Karte gearbeitet wird. (4) **Doppelklick
  auf ein Pack-Asset** sagt im Log, dass es nur lesbar ist und „Anpassen …“ ein eigenes anlegt.
  (5) **Doppelklick auf einen Klang** öffnet nicht mehr den Objekt-Editor (leere Bühne mit Feldgröße, Maske und
  Tür – nichts davon gibt es bei einem Klang).
  **Durchgesehen (Schritt 4):** Editor mit Maskenvorschlag, Licht, Anker und Türlinie, Effekt-Vorschau, Variante
  hinzufügen (Objekt mit zwei Varianten), Platzieren in der Kartenschmiede (Klick, rückgängig machbar) –
  funktioniert. Nicht geprüft: Import (Systemdialog lässt sich in der Testumgebung nicht bedienen), Innenraum
  zeichnen.
  **DM-Entscheidungen (2026-12-05) und Umsetzung:**
  (6) **Klänge anhören:** Abspielen/Stopp auf der Klang-Karte und in den Eigenschaften, Doppelklick spielt
  ebenfalls; Ambiente läuft bis Stopp, ein Soundeffekt einmal; nur am DM-Rechner.
  (7) **Varianten:** mehrere Karten wählen → „Als Varianten zusammenfassen“ (das zuerst gewählte ist die
  Hauptvariante; mit einem Paket gewählt kommen die einzelnen dazu); Assets auf eine Karte ziehen tut dasselbe
  (die Karte zeigt es beim Darüberziehen); „Variante hinzufügen …“ öffnet statt der Auswahlliste ein Fenster mit
  Suche und Vorschaubildern (zeichnet nur Sichtbares). Nicht angeboten wird, was nicht zusammengehört: andere
  Art, Klang, Pack-Asset, zwei Pakete.
  (8) **Asset-Auswahl der Kartenschmiede:** Suche und Arten stehen fest, die Kacheln rollen darunter und nur die
  sichtbaren werden aufgebaut; „Zuletzt benutzt“ ist eine Reihe; eingebaute Klänge stehen am Ende desselben
  Rasters. Gemessen mit 1500 Assets: 1513 → 9–13 Kacheln und Vorschaubilder, Elemente im Fenster 6921 → rund 480.
  Ein sehr niedriges Panel rollt weiter als Ganzes (die Kacheln behalten zwei Reihen Höhe). Die Höhe des Panels
  bestimmt das Docking des DM; die Standard-Anordnung blieb unverändert.
  Worker/Shader: nicht nötig – in (7) und (8) entfällt die Arbeit, statt verlagert zu werden.
  (9) **Handout-Editor** (DM 2026-12-05: eigener Editor statt Objekt-Editor; Typ + Rahmen, Papier, Titel und
  Bildunterschrift, Darstellung auf dem Schirm; in der Asset-Datei; erst Editor mit Vorschau, das Zeigen auf dem
  TV bleibt DC-059): Doppelklick auf ein Handout bzw. „Handout bearbeiten …“ öffnet ihn als Tab wie den
  Asset-Editor (Entwurf, OK, Abbrechen). Einstellbar: Typ (die Unterart: Brief, Karte, Bild, Porträt, eigene),
  Rahmen (keiner, schlichte Linie, Pergament, Holz, Gold), worauf es liegt (nichts, Pergament, dunkler Stoff),
  Titel, Bildunterschrift, Größe (mittig mit Rand / ganzer Schirm), zu gegenübersitzenden Spielern gedreht.
  Die Bühne zeigt den Spielerschirm im Kleinen (16:9) mit `ui/HandoutView.tsx` – dieselbe Darstellung nimmt
  später DC-059. **Dateiformat:** neuer optionaler Block `handout` in der Asset-Datei
  (`frame`, `paper`, `title?`, `caption?`, `size`, `rotated`); die **Version bleibt 6** – der Block ist ein
  zusätzliches optionales Feld, und eine höhere Version hätte alle vorhandenen Asset-Dateien der Bibliothek
  unlesbar gemacht (keine Migration vor dem ersten Release). Kein Footprint mehr im Entwurf eines Handouts.
  **Geprüft:** 9 neue Tests, alle 1207 grün, Build grün, alles in der App durchgespielt.
  (10) **Nachgezogen (DM 2026-12-06):** die **Tab-Leiste** hat keinen Rollbalken mehr über den Tabs – das
  Mausrad schiebt sie, der gezeigte Tab kommt von selbst ins Bild; der **Kartenkatalog** zeichnet wie der Vault
  nur die sichtbaren Karten; die **Größe** bleibt bewusst an beiden Stellen (Editor neben der Bühne,
  Eigenschaften für mehrere Assets zugleich). Der Dialog „Asset bearbeiten“ nutzt schon die ganze Höhe der Bühne
  und rollt nur, wenn sie nicht reicht – unverändert.
  (11) **Animierte Vorschau** (DM 2026-12-06): fährt der Zeiger über die Karte eines animierten Assets (Effekt
  als Video), läuft die Animation in der Karte, beim Verlassen steht wieder das Vorschaubild – im Vault und in
  der Asset-Auswahl der Kartenschmiede (`panels/AssetThumb.tsx`). Nur die Karte unter dem Zeiger lädt ihr Video;
  das Abspielen macht der Videodecoder des Browsers, kein eigener Zeichenaufwand. 2 neue Tests, in der App
  geprüft (Video läuft und endet beim Verlassen).
  **Offen:** das Grundset bringt keine Props mit (leerer Vault ab Werk).
- ✓ **DC-041 Assets auf der Karte** (E-27; T-144): in der Kartenschmiede platzieren (auch direkt eine Datei wählen),
  drehen in 15°-Schritten, skalieren, Varianten durchschalten; auf dem TV unter dem Nebel, Effekte animiert;
  Szenen blenden platzierte Assets aus wie andere Kartenelemente (DC-103).
  Erledigt: Panel „Assets“ in der Kartenschmiede (zuletzt benutzt – Geräte-Einstellung –, Suche, Arten, Import);
  Ziehen auf die Karte stellt das Asset in seiner Größe aus dem Vault (Felder × Zellgröße × Skalierung) und rastet
  ein (bei Vierteldrehungen Kanten am Raster, sonst Mitte auf einer Zelle). Mit „Auswählen“: Klick wählt, Ziehen
  verschiebt; R/Umschalt+R drehen um 15°, +/− skalieren, V nächste Variante der Gruppe, Entf entfernt; dasselbe im
  Eigenschaften-Panel; alles rückgängig machbar. Darstellung als eigene Ebene über dem Raster, unter Licht, Tokens
  und Nebel, im DM-Fenster und auf dem TV; Effekt-Videos laufen in Schleife. Der TV bekommt nur die nicht
  ausgeblendeten Platzierungen (Projektion). Fehlt die Datei, zeigt die Schmiede einen Platzhalter. Ausblenden im
  Orchestrator mit „Ein-/ausblenden“; Kartenformat unverändert (`assets` gab es schon). Maske und Licht der Assets
  wirken mit DC-108; Effekte einmal auslösen kommt mit DC-110 bzw. dem Orchestrator.
- ✓ **DC-110 Szeneneigene Assets** (E-27): Assets nur in einer Szene, beim Vorbereiten (Start) oder im Spiel
  (Spielzustand, „Szene zurücksetzen“ entfernt sie); Maske und Licht gelten nur in dieser Szene.
  DM-Entscheidungen (2026-11-25): Szene Version 5 (`assets` und `effects` im Spielzustand und im Start;
  Asset-Lichter im vorhandenen `lights`); dazu Asset-Lichter je Szene an/aus, Flackern darstellen, Effekte
  steuern (Schleife an/aus, einmal auslösen); Bedienung wie in der Schmiede (Panel „Assets“ auch im Orchestrator,
  mit „Auswählen“ nur szeneneigene Assets bearbeiten; Kartenassets nur ein-/ausblenden).
  Erledigt: Szenendatei Version 5; zur Laufzeit liegen die szeneneigenen Assets neben denen der Karte (Sicht,
  Licht, Darstellung, TV nehmen beide); beim Vorbereiten platziert gehören sie zum Start, im Spiel zum
  Spielzustand; „Szene zurücksetzen“ übernimmt den Start. Panel „Assets“ auch im Orchestrator (Ziehen/Enter);
  „Auswählen“ verschiebt, dreht, skaliert und löscht nur szeneneigene Assets. Ein Klick auf ein Asset schaltet sein
  Licht bzw. einen Schleifen-Effekt (rückgängig machbar, gespeichert) oder spielt einen Einmal-Effekt ab (nicht
  gespeichert; im DM-Fenster und auf dem TV einmal, dann verschwindet er); ein Effekt ohne Einstellung gilt als
  Schleife. Flackern der Asset-Lichter im DM-Fenster und auf dem TV. Robustheit: das Sichtpolygon wird immer
  aufgeräumt (ein Licht nahe einer Wandecke brachte die Clipping-Bibliothek zum Abbruch); scheitert das Zuschneiden
  eines Lichts für den TV, bleibt es dort dunkel. Bekannt: PixiJS prüft beim ersten Video mit einem `data:`-Video,
  das die CSP blockiert – harmlose Meldung in der Konsole, Pixi nimmt den Standard.
- ✓ **DC-042 Smart Prefabs, Innenräume als Asset-Varianten** (E-29; T-202, T-146). Masken, Lichter und Effekte
  am Asset sind mit DC-108/DC-109/DC-110 erledigt. Schritte: 1. Anker (Drehpunkt, Einrasten an Raster und Wänden);
  2. Tür-Asset (Türlinie, schneidet die Wand auf); 3. Innenräume (Innen-Asset, Innenwände, Auslöser mit Abstand und
  Rückfrage, Überblendung, Dächer für den DM durchsichtig). Format: Asset V3, Karte V5, Szene V7.
  Erledigt (Schritt 1): Asset Version 3 mit Anker (`anchor`: Punkt in Feldern, „an Wänden einrasten“). Im
  Asset-Editor „Anker setzen“ (rastet auf Viertelfelder ein, Griff zum Ziehen), Schalter und Entfernen. Platzierte
  Assets drehen und skalieren um den Anker; beim Ablegen rastet der Anker auf Ecken, Kantenmitten und Feldmitten
  ein – mit Wand-Rasten auf eine nahe Wand (Abstand Anker–Mitte plus ein halbes Feld), entlang gedreht, auf der
  Seite, auf der man es abgelegt hat. Platzierungen speichern weiter die Mitte (Karte unverändert).
  Erledigt (Schritt 2): Tür-Asset – im Asset-Editor „Ist eine Tür“ (Türlinie quer durch die Mitte, ohne Anker
  einer in der Mitte mit Wand-Rasten), Türlinie zeichnen und an den Enden ziehen (Viertelfelder). Platziert wird
  die Linie zur Tür; liegt sie auf einer Wand, bekommt die Wand dort eine Lücke. Beides wird beim Berechnen von
  Sicht und Licht abgeleitet – die Wände der Karte bleiben wie gezeichnet, Verschieben oder Löschen des Assets
  verschiebt bzw. schließt die Lücke. Öffnen/Schließen im Orchestrator per Klick auf Tür oder Asset (rückgängig
  machbar), gespeichert in den Türen der Szene unter `<Platzierung>:door` – dafür braucht es weder Karte V5 noch
  Szene V7. Der Anker rastet auch entlang der Wand auf das Halbfeld-Gitter (Türen sitzen mittig im Feld).
  Erledigt (Schritt 3): Innenräume – Asset Version 3 mit `interior` (Innen-Asset aus der Gruppe, Innenwände,
  -türen, -fenster in Feldern, Auslöser), Karte Version 5 (eigener Auslöser je Platzierung), Szene Version 7
  (`interiors` im Spielzustand und im Start), jeweils mit Migration. Im Asset-Editor: „Hat einen Innenraum“ (nur mit
  einem anderen Asset derselben Gruppe), Innen-Asset wählen, „Inneres zeigen und bearbeiten“ (Bühne zeigt das
  Innenbild), Wand/Tür/Fenster aufziehen (Viertelfelder), letzte entfernen; Auslöser: nur per Klick, beim Betreten,
  beim Nähern (Abstand in ft), „Vorher fragen“, „Wieder außen, wenn alle gegangen sind“. In der Kartenschmiede je
  Platzierung „Wie am Asset“ oder ein eigener Auslöser. Im Orchestrator: Klick auf das Haus schaltet innen/außen
  (rückgängig machbar, Protokoll); Spielerfiguren lösen beim Betreten/Nähern aus, mit Rückfrage als Hinweis mit
  „Zeigen“/„Jetzt nicht“ oben rechts auf der Karte (blockiert nicht). Innen: Innenbild statt Dach, Deckungsmaske
  aus, Innenwände zählen für Sicht und Licht, Innentüren öffnen per Klick (gespeichert unter `<Platzierung>:in<n>`).
  Der Wechsel wird überblendet (DM-Fenster und TV). „DM sieht durch Dächer“ im Panel Nebel (Standard an): außen
  zeigt das DM-Fenster das Innenbild unter einem halb durchsichtigen Dach; der TV nie. Die Kartenschmiede zeigt
  Häuser immer von außen. Rückfrage nur beim Hineingehen; Verlassen schaltet ohne Rückfrage zurück.
  Nach dem Review (DM-Entscheidung 2026-11-25): Das Innere gilt als unerforscht, bis es gesehen wird – beim
  Umschalten auf innen vergisst der Nebel die Erinnerung auf der Hausfläche (vom DM Aufgedecktes bleibt). Außerdem:
  Wand-Cache erkennt nachträglich ergänzte/geänderte Wände, Auslöser nach dem Laden der Bibliothek und nach
  Rückgängig neu bestimmt, Überblendung in richtiger Zeichenreihenfolge, Zustände gelöschter Häuser werden nicht
  gespeichert. „Verschlossen“ (E-29) gibt es noch nicht – auch nicht für gezeichnete Türen; kommt es, gilt es für
  Asset-Türen mit.
- ✓ **DC-108 Deckungsmasken am Asset** (T-193, T-202; DM-Wunsch 2026-11-25): Im Asset-Editor legt der DM die
  Deckungsmaske eines Assets fest (Kreis oder Polygon auf dem Bild – Baum, Säule, Statue); ein platziertes Asset ist
  automatisch maskiert: Die Maske dreht und skaliert mit, sie wird nur am Asset geändert und gilt dann überall
  (DM-Entscheidung 2026-11-25: keine Anpassung je Platzierung). In der Sicht wirft Deckung Schatten nach hinten, das
  Objekt selbst bleibt sichtbar. Hängt an DC-040 (Bibliothek), einem Asset-Editor und DC-041 (platzieren); das
  Asset-Thema: Interview geführt (E-27, 2026-11-25); Maske kommt aus DC-109, Platzieren aus DC-041.
  Erledigt: Masken platzierter Assets werden zu Polygonen auf der Karte (mit Drehung und Skalierung; Kreise als
  Vieleck); ihre Kanten halten Sicht und Licht auf wie Wände; die Deckung selbst gilt als gesehen bzw. beleuchtet,
  soweit Wände sie nicht verdecken (das Objekt bleibt sichtbar); wer in einer Maske steht (Figur oder Licht), für
  den wirkt sie nicht. Lichter der Assets werden Lichtquellen an der gedrehten Position (immer an). DM-Sicht und
  TV rechnen mit denselben Daten; ausgeblendete Assets zählen nicht. In der Schmiede zeigt das Overlay die Masken
  gestrichelt. Robustheit: Flächen mit Deckung werden auf 1/100 px gerundet (die Clipping-Bibliothek lief bei fast
  deckungsgleichen Kanten in eine Endlosrekursion); scheitert die Berechnung dennoch, rechnet die Figur bzw. das
  Licht ohne Masken weiter. Offen: Asset-Lichter je Szene schalten und das Flackern darstellen.
  Nach dem Review: Sicht mit vielen Masken beschleunigt (40 Masken ~120 statt ~600 ms, Test als Wächter); ein
  Fehler der Clipping-Bibliothek lässt die Masken blockierend (schließt, statt zu öffnen).
  DM-Entscheidungen (2026-11-25): Kartenschmiede-Änderungen (auch platzierte Assets) erscheinen bis DC-034 sofort
  auf dem TV (E-25). Figuren in einer Maske (Zelt, Wagen) sind für die Spieler verborgen, bis eine ihrer Figuren
  in derselben Maske steht – umgesetzt in der Projektion; die Innenansicht (Inneres zeigen, wenn jemand eintritt)
  kommt über die Ebenen in Kartenschmiede und Szeneneditor (DC-101, Innenräume DC-042).
- ✓ **DC-112 Objekte mit Varianten** (E-31): Objekt-Datei `library/<name>.object.json` (Dateiart „object“ Version 1,
  gelesen mit Prüfung; unlesbare werden gemeldet und ausgelassen). Beim Lesen der Bibliothek werden Gruppen ab zwei
  Dateien ohne Objekt zu Objekten (damit legt auch der Pack-Import Objekte an). Die gemeinsamen Felder des Objekts
  gelten für alle Varianten; eine Änderung daran (am Objekt oder an einer Variante) geht in die Objekt-Datei und an
  alle Varianten. Vault: eine Karte je Objekt (Bild der Hauptvariante, Anzahl), rechts Objekt (Name, Datei,
  Varianten mit Bild – Klick wählt eine, Stern = Hauptvariante, ✕ nimmt sie heraus), „Variante hinzufügen“ (aus
  einem Einzel-Asset entsteht so ein Objekt), darunter die Felder der Auswahl (Tags nur je Variante). Ein Objekt mit
  nur noch einer Variante löst sich auf (Datei in den Papierkorb, keine Gruppe bleibt zurück). Das Feld „Gruppe“
  entfällt in der Oberfläche. Das Assets-Panel zeigt Objekte einmal und legt die Hauptvariante. Der Dateiname eines
  Objekts folgt seinem Namen nicht (Umbenennen ändert nur den Namen).
- ✓ **DC-111 Unterarten im Browser** (E-31): unter jeder Art ihre Unterarten mit Anzahl (übersetzt sortiert), ein
  Klick filtert darauf; die Zahlen zählen den Katalog, wie er gezeigt wird (ein Objekt einmal).
- ✓ **DC-114 Suche mit Vorschlägen** (E-31): im Asset-Vault Vorschläge beim Tippen (Wortanfang, übersetzt) aus Tags,
  Arten, Unterarten, Umgebungen, Sammlungen, Namen (auch Objektnamen); Pfeiltasten/Enter oder Klick machen daraus
  einen Filter (Chip mit ✕). Ein Objekt passt über eine seiner Varianten oder seinen Namen; die Freitextsuche findet
  auch übersetzte Arten/Unterarten und Sammlungen. (Das Assets-Panel der Karte hat weiter die einfache Suche.)
- ✓ **DC-115 Zufällige Variante** (E-31): „Zufällige Variante“ – nach DM-Entscheidung im Platzier-Panel (DC-116)
  statt als Schalter im Assets-Panel; wählt nie eine Innenansicht.
- ✓ **DC-113 Drehgriff** (E-31): am ausgewählten Asset (Kartenschmiede; szeneneigene im Orchestrator) ein runder
  Griff über der Oberkante; ziehen dreht stufenlos um den Anker (sonst die Mitte), ein Rückgängig-Schritt.
- ✓ **DC-116 Platzier-Modus** (E-31; DM-Wunsch 2026-11-25): Ein Klick auf ein Asset im Assets-Panel öffnet ein
  Befehls-Panel „… platzieren“; über der Karte zeigt eine halb durchsichtige Vorschau, was der nächste Klick legt
  (Variante, Drehung, Größe schon ausgewürfelt), jeder Klick platziert eines (ein Rückgängig-Schritt je Asset), der
  Modus bleibt bis Esc, Rechtsklick, ✕/„Fertig“, einem anderen Werkzeug oder einem anderen Arbeitsbereich.
  Einstellungen (DM-Entscheidungen): Variante wählen oder „Zufällige Variante“ (ohne Innenansichten), zufällige
  Drehung in Schritten frei/15°/90° (sonst feste Drehung), zufällige Größe ± %, Einrasten am Raster. Der Schalter
  „Zufällige Variante“ aus DC-115 ist ins Panel gewandert; Ziehen aus der Seitenleiste legt die Hauptvariante. Die
  Vorschau erscheint nur im DM-Fenster. In der Kartenschmiede auf der Karte, im Orchestrator szeneneigen.
- ✓ **DC-117 Kartenkatalog** (E-32): Die Kartenschmiede zeigt ohne offene Karte/Szene (und über den festen Tab
  „Karten“ ganz links) den Katalog aller Bibliothekskarten mit Vorschaubildern und Suche; Browser: Kartentypen mit
  Anzahl, „In dieser Kampagne“ benutzt/unbenutzt, Landschaften, Tags. Details rechts: Vorschau, Name/Typ/Tags
  (änderbar, solange die Karte nicht offen ist – Dateiregeln), Datei, Größe, Raster, „Bearbeiten“ (Karten-Tab;
  ebenso Doppelklick, Enter, Rechtsklick › Öffnen), die Szenen der offenen Kampagne (öffnen) mit Hinweis auf andere
  Kampagnen, „Neue Szene auf dieser Karte“, Papierkorb mit Hinweis, wo benutzt. Die alte Kartenliste im Browser der
  Kartenschmiede entfällt.
- ✓ **DC-118 Karten duplizieren** (E-32): Eine Karte ist jetzt über ihre Kartendatei bestimmt (`state.mapFile`:
  `bild.dm.json` oder eine Kopie `library/<name>.map.json` auf demselben Bild) – Speichern, Karten-Tabs, geteilte
  Kartenstände, „Auf den TV übernehmen“ und neue Szenen richten sich danach; alte Tabs mit Bildpfad öffnen weiter.
  Im Katalog „Duplizieren“ mit Name und „Nur die Karte“ (Bild, Raster, Typ, Tags, Landschaft, Nebel-Aussehen) oder
  „Mit allem“ (auch Wände, Bereiche, Lichter, Assets, Ebenen, Punkte, Start-Nebel; neue IDs, Verweise – Ebene,
  Auslöse-Bereich, Gegenebene – folgen); offene Änderungen werden vorher gespeichert. Kopien stehen mit „Kopie“ im
  Katalog; eine unlesbare Kopie oder eine ohne Bild wird gemeldet und ausgelassen. Papierkorb: eine Kopie nur,
  solange keine Szene sie benutzt; ein Bild nicht, solange Kopien es benutzen (Hinweis).
  Nach dem Review (DM-Entscheidung 2026-11-25): Der Kampagnen-Export nimmt Kopien mit; der Import behandelt sie wie
  Kartendateien (fehlt: anlegen; gleicher Inhalt: benutzen; anderer Inhalt: freier Name `<name>-2.map.json`, die
  Szenen folgen; ein umbenanntes Bild wird in der Kopie nachgezogen). Außerdem: eine noch nie geöffnete Karte öffnet
  wieder (Bild aus dem Pfad); aus dem Katalog geht es zurück zur offenen Karte (Tab, „Bearbeiten“, Szene); eine
  Kopie überschreibt keine Datei der Bibliothek (auch keine unlesbare); solange eine Kopie unlesbar ist, kommt kein
  Bild in den Papierkorb; Tasten wirken nicht auf die Karte hinter dem Katalog, ein Werkzeug holt sie nach vorn;
  gemerkte Tabs mit Bildpfad werden auf die Kartendatei umgestellt.
- **DC-043 Kreaturen global** in der Bibliothek (Werteblock-Editor umziehen); Spielercharaktere siehe DC-096.
- **DC-044 Tokenbilder**: Token und Porträt, Token aus Porträt, Fraktionsring, ausgeschnittene Figur (T-203, T-208).
- **DC-045 Klone, Begegnungsgruppen, Gestalten, SRD-Import, eigene Footprints** (T-204–207, T-241).

### 3.6 Game-Orchestrator und Tisch

- **DC-050 Rastermodus je Szene, Kampfschalter mit Einrasten, Belegungsregeln** (T-233a–e, T-242, T-243);
  Positionen in Rasterfeldern.
- **DC-051 Initiative ergänzen**: Verzögern, Bereithalten, Schnelleingabe, Gruppenwürfe, Initiative-Leiste und
  aktiver Token auf dem TV (T-111a–d, T-213).
- **DC-052 Zustände mit Rundendauer, temporäre TP** (T-112a/b) – Stand in DC prüfen.
- **DC-053 Sichtbarkeit pro Element** mit „ungefähr“ für TP (T-110).
- ◐ **DC-054 TV-Kalibrierung per Prüfquadrat**, Feldgröße in Zoll oder cm, Standard-Einheit in den Einstellungen
  (T-106d). Prüfquadrat mit Messung in cm oder Zoll erledigt (E-101). **Feldgröße in cm oder Zoll** (DM
  2026-12-02): in den Einstellungen unter „Tisch / TV“ steht „Feldgröße auf dem Tisch“ mit Einheit cm/Zoll (1 Zoll
  ab Werk, z. B. 2 cm; Komma oder Punkt; 0,5–30 cm, sonst Hinweis und der Maßstab bleibt). Die Einheit ist die des
  Geräts, dieselbe wie beim Prüfquadrat; gespeichert wird weiter in Zoll (kein neues Format). In der App geprüft
  (2 cm, 2,5 cm, Wechsel auf Zoll: der TV stellt den Maßstab jeweils um). Offen: Prüfung am echten TV.
- ◐ **DC-055 TV-Ausschnitt im DM-Fenster ziehen, Rasterlinien auf dem TV** (T-106b/c; DM 2026-12-02): In wahrer
  Größe ist die Karte meist größer als der TV. Der Game-Orchestrator zeigt den Ausschnitt des TVs als Rahmen mit
  Schild „TV“ auf der Karte, solange das Tischfenster offen ist und die gezeigte Szene auf dem TV liegt (nicht beim
  Prüfquadrat und nicht, solange die Karte des TVs noch auf „Auf den TV“ wartet). Am **Rand** gezogen (Auswählen oder Verschieben; innen wird wie immer gearbeitet; beim Auswählen geht vor,
  was ein Klick dort nähme oder schaltete: Figur, Licht, Klangquelle, Asset, Tür, Alt-Ping) wandert der Ausschnitt, mit dem Verschieben-Werkzeug auch **ein Feld je Pfeiltaste**; die
  Mitte bleibt auf der Karte, Zoom, Drehung und Kalibrierung bleiben (`core/tvView.ts`, `tvFrame`, `moveTvView`).
  Die Mitte gilt wie bisher je offener Szene und wird nicht gespeichert. **Rasterlinien auf dem TV** haben einen
  eigenen Schalter „Raster auf dem TV“ (Reiter TISCH), ab Werk aus – der Raster-Schalter der Kartenleiste gilt nur
  noch fürs DM-Fenster. Geprüft: Tests; in der App (Beispiel-Gruft, 2,5 Zoll je Feld) Rahmen gezogen, der TV zeigt
  den gerahmten Ausschnitt mit Raster. Offen: Prüfung am echten TV durch den DM.
- **DC-056 Szenenübergänge** (Überblenden, durch Schwarz, sofort), Vorladen (T-135, später T-147).
- **DC-057 Pause- und Titelbild** per Knopf; der TV läuft außerhalb des Orchestrators weiter (E-19; T-175).
- **DC-058 Szenenleiste** mit Vorbereitung der nächsten Szene, Gruppenübersicht (T-182).
- ◐ **DC-059 Handouts auf dem TV** und Generator, Kartenfragmente; Gegenstände vorerst als Handout (E-20).
  **Handouts auf dem TV erledigt** (DM 2026-12-06: nur aus einem Panel im Orchestrator; über der Karte, bis
  verborgen; nicht gespeichert; Verdunkeln geht vor; der TV bekommt genau Bild-Adresse und Aussehen des einen
  gezeigten Handouts): Panel „Handouts“ im Game-Orchestrator (Ribbon „Tisch“, Standard rechts; Suche, Kacheln –
  nur die sichtbaren werden aufgebaut), ein Klick zeigt, ein weiterer oder „Verbergen“ nimmt es weg, ein anderes
  ersetzt es. Das TV-Bild (Version 25) trägt `handout: { imageUrl, look } | null`; der Tisch legt es mit
  `ui/HandoutView.tsx` über die Karte, unter den Bildwechsel, und nimmt es bei Verdunkelung, ungültigem oder
  ausbleibendem Bild weg (fail-closed). Das Aussehen kommt bei jedem Bild frisch aus der Bibliothek (eine
  Änderung im Handout-Editor zeigt sich sofort); ein aus der Bibliothek verschwundenes Handout wird nicht mehr
  gezeigt. Das Aussehen liegt in `core/handout.ts`, getrennt von den Dateischemata (der Tisch darf sie nicht
  enthalten; Bundle-Prüfung grün). Solange keine Szene auf dem TV liegt oder verdunkelt ist, bleibt der TV
  schwarz – auch mit gezeigtem Handout. Geprüft: 4 neue Tests (TV-Bild trägt nur das gezeigte, nichts von
  anderen Handouts; Tisch zeigt und verbirgt), in der App mit der Spieler-Vorschau durchgespielt.
  **Offen:** Generator, Kartenfragmente.
  (T-137–139).
- **DC-060 Würfel auf dem TV**, Würfe für viele Ziele (T-211, T-222).
- **DC-061 Videokarten synchron, Render-Auflösung, kein Webview-Kontextmenü** (T-128, T-116, T-239).
- **DC-102 Vorschau-Drehung umschaltbar** (E-22): Knopf an der Vorschau – folgt der TV-Drehung oder immer aufrecht.
- ◐ **DC-181 Figuren ohne Verzögerung auf dem TV** (DM 2026-12-02): Eine gezogene Figur lief auf dem TV sichtbar
  hinterher – ein Bild ging nur alle 100 ms hinaus, und der TV ließ jede neue Position 120 ms gleiten. Jetzt geht
  nach jeder Änderung sofort ein Bild hinaus (höchstens eines je 16 ms; nach einem teuren Bild wartet das nächste
  doppelt so lange, wie es gekostet hat; `core/framePacing.ts`), das Bild alle 100 ms bleibt als Lebenszeichen. Der TV
  zeigt eine Figur zwischen den Feldern (gezogen) sofort dort und lässt sie nur gleiten, wenn sie auf einer Feldmitte
  ankommt (Einrasten beim Loslassen, Zug in einem Schritt; `core/tokenGlide.ts`) – die Daten an den TV sind
  unverändert. Ohne Einrasten gibt es beim Loslassen keinen Sprung, also auch kein Gleiten. Geprüft: Tests; in der
  App (Beispiel-Gruft, Software-Grafik) kommen alle Zwischenpositionen eines Zugs am TV an und die Endposition ist
  eingerastet. Offen: Prüfung am echten TV durch den DM (Verzögerung dort nicht messbar gewesen), `npm run bench`;
  der Nebel folgt beim Ziehen weiter gedrosselt (Sichtberechnung, bei Bedarf als eigene Aufgabe in einen Worker).
- ◐ **DC-182 Nebel, Licht und Sicht folgen der Figur schneller** (DM 2026-12-02): Nach DC-181 hinken Nebel, Licht
  und Sicht beim Ziehen noch hinterher. Gemessen (Beispiel-Gruft, Profil im DM- und TV-Fenster): (1) die
  Sichtberechnung kostet je Schritt ~27 ms, fast alles in der Polygon-Bibliothek (`polyclip-ts` rechnet mit
  BigNumber); (2) jede Nebeländerung baut im DM-Fenster **und** am TV je drei weiche Masken neu (Nebel, Erinnerung,
  Dunkelheit: zeichnen, auslesen, schrumpfen, weichzeichnen, als Textur hochladen, dazu die Überblendung) – auf der
  CPU im Hauptthread, das DM-Fenster zuerst, erst danach geht das Bild zum TV. Erledigt: die Sicht einer Figur, die
  sich nicht bewegt hat, wird nicht neu gerechnet (Zwischenspeicher je Standort bei gleichen Wänden, Türen, Masken
  und Lichtern; ~27 → ~12 ms bei einer von drei Figuren). **Masken auf der Grafikkarte** (DM 2026-12-02: „alles,
  was Grafik ist, rechnet die Grafikkarte“): die aufgedeckten Flächen werden wie bisher exakt gezeichnet, Schrumpfen,
  Weichzeichnen, Überblenden, Kopieren und Verkleinern laufen als Shader (`render/pixi/gpu-mask.ts`), für Nebel,
  Erinnerung und Dunkelheit, im DM-Fenster und am TV; ausgelesen wird nur noch das kleine Raster für die
  Ausbreitungs-Reihenfolge, und das nicht beim Ziehen. Eine Nebeländerung, die einer Figur folgt, blendet ohne
  wandernde Front über und nie länger als die Zeit seit der Änderung davor (höchstens 150 ms) – der Nebel ist, wo die
  Figur ist. Nach verlorenem Grafikkontext werden die Masken neu gebaut. Der exakte harte Nebel liegt in der
  Spieleransicht weiter darunter. Geprüft: Shader-Masken gegen die bisherigen Funktionen (`softFogAlpha`,
  `spreadMix`, `shrink`; größte Abweichung 2 von 255, jeder voll vernebelte Texel bleibt voll vernebelt) – als Teil von `npm run bench`
  (`bench/mask-check.ts`), dort auf dem Gerät nachprüfbar; in der App (Beispiel-Gruft, Software-Grafik) sehen
  DM-Fenster und TV aus wie vorher, im Profil eines Zugs kommt keine Maskenrechnung mehr vor. Offen: Abnahme am
  echten TV und `npm run bench` (60 FPS) durch den DM; danach Schablonen und Pings des TVs in den Renderer.
  **Schnelle Schnitte** (DM 2026-12-02: Weg 1, `clipper2-ts`): die Schnitte und Vereinigungen, die mit jedem Schritt
  einer gezogenen Figur laufen – Sicht ∩ Sichtradius, Sicht ∩ Licht, Dunkelsicht ∪ beleuchtete Sicht (`vision.ts`,
  `sightPolygon`) und das Zuschneiden für den TV (`projection.ts`) – rechnet `clipper2-ts` über
  `core/poly/fast-clip.ts` (ganze Zahlen, 1/100 Pixel; Lizenz BSL-1.0, keine eigenen Abhängigkeiten, Version fest;
  fehlerhafte Löcher – überlappend, doppelt, über den Rand – geben nie mehr Fläche).
  Gemessen gegen `polyclip-ts`, `polygon-clipping`, `polybool` und `martinez` an Sicht- und Lichtpolygonen der
  Beispiel-Gruft: ~17-mal schneller als bisher, gleiche Flächen. Die Kartenschmiede und das Merken des Erkundeten
  bleiben bei `polyclip-ts`. Sichtberechnung je Schritt jetzt ~1,8 ms (anfangs ~27 ms), das TV-Bild ~0,5 ms
  (~4,4 ms). Dazu: „Erkundet %“ der Statusleiste prüft je Punkt erst den Rahmen der Flächen.
- ◐ **DC-183 Flüssiger beim Ziehen und Zeichnen: schnelle Gewinne („Block A“)** (DM 2026-12-02, nach einer
  Durchsicht des ganzen Codes auf Geschwindigkeit): Die App fühlte sich zäh an – im Editor beim Zeichnen, im Spiel
  beim Ziehen von Figuren, der TV kam mit Sicht und Nebel hinterher. Gefunden: alles läuft in einem Thread; Nebel und
  Sicht sind Polygone, die auf der CPU geschnitten werden; der TV bekam mit jeder Änderung das ganze Bild; jede
  Änderung zeichnete alle Panels neu. Erledigt, ohne Dateiformat und ohne neue Abhängigkeit:
  (1) **Erkundetes merken** (`rememberSeen`) rechnet `clipper2-ts` statt `polyclip-ts` (`core/poly/fast-clip.ts`,
  neu `subtractAreas`) – gemessen an der Beispiel-Gruft ~43 ms → ~0,5 ms je Aufruf; DC-182 hatte das noch bei
  `polyclip-ts` gelassen. (2) **Store:** eine gezogene Figur und der verschobene TV-Ausschnitt melden nur einen
  „Zug“ (`emit('move')`): Bausteine, die nur einfache Werte lesen, werden dabei nicht neu gezeichnet; die Liste der
  Szenen-Änderungen, der Baum der Kartenschmiede und „Erkundet %“ werden erst beim Loslassen neu berechnet. Jede
  andere Änderung zeichnet alles wie bisher. (3) **TV:** ein Bild, das dasselbe zeigt wie das davor, geht nicht noch
  einmal hinaus – dazwischen nur ein Lebenszeichen (`{ beat }`), das ganze Bild trotzdem alle 1,5 s (ein TV, der
  eines verpasst hat, holt auf, bevor er schwarz wird). TV und Vorschau geben dem Renderer nur die Teile, die sich
  geändert haben (`core/sameData.ts`). (4) Bilder werden nur gebaut, solange das TV-Fenster offen ist oder eine
  Vorschau sichtbar danach fragt (`wantFrame`). (5) **Speichern** wartet, solange eine Maustaste gehalten wird, und
  bis 1,5 s nach dem Loslassen (kein Ruckeln mitten im nächsten Strich); der Rückgängig-Schritt einer Figur beginnt
  mit der ersten Bewegung, nicht mit dem Klick. (6) **Zeichnen:** DM-Fenster und TV zeichnen im selben
  Animationsbild statt eines später (`Renderer.flush`); die Spieleransicht zeichnet bei gleicher Kamera nicht mehr
  jedes Bild neu; die DM-Überlagerung wird nur neu gezeichnet, wenn sich etwas geändert hat (Zustand, Ansicht,
  Eingabe, laufender Ping), sonst viermal je Sekunde. Dazu misst `npm run bench` jetzt auch den **gezogenen
  Spielercharakter** auf einer weit erkundeten 4K-Karte mit ~800 Wänden (`bench/bench-drag.ts`): Bildrate beim
  Ziehen, Zeit je Schritt für Sicht und Merken und für das Setzen und Zeichnen von Nebel, Licht und Figur.
  Geprüft: Tests (Store, TV-Ansicht, Bildschleife, Schnitte, Zugszene), Typprüfung, Build, Tisch-Bundle; im Browser
  (Beispiel-Gruft, Software-Grafik) gehen im Leerlauf 2 statt 15 ganze Bilder in 3 s zum TV, beim Ziehen über 40
  Schritte 41 statt 91, ohne Fehler in beiden Fenstern; die Bench-Seite läuft durch. Offen: Abnahme in der echten App
  und am TV durch den DM, `npm run bench` auf dem Gerät. In Node kostet die Sicht in der Zugszene ~50 ms je Schritt
  (jeder Strahl gegen jede Wand) – das und der Rest folgen als eigene Aufgaben: **Block B** Nebel, Erinnerung und
  Licht als Masken auf der Grafikkarte statt als Polygone (Dateiformat des Nebels ändert sich: vorher fragen),
  Sicht mit Winkel-Sweep; **Block C** getrennte Kanäle zum TV und ein direkter Kanal zwischen den Fenstern;
  **Block D** Worker für Sicht, PNG, Höhlenrand und das Stockwerksbild, Pinsel auf der Grafikkarte; **Block E**
  Elemente nach Kennung mit Versionszähler, Rückgängig als Änderungsliste.
- ◐ **DC-184 Sicht, Nebel und Licht kosten je Schritt gleich viel, egal wie viel erkundet ist („Block B“, erster
  Teil)** (DM 2026-12-02, nach DC-183): Ohne Änderung an Dateien und ohne neue Abhängigkeit. (1) **Sicht:** ein
  Strahl wird nur noch gegen die Wände in seiner Richtung geprüft (`core/geometry.ts`: 2048 Sektoren um den
  Betrachter) statt gegen alle – das Ergebnis ist Punkt für Punkt dasselbe (geprüft gegen die alte Schleife an der
  Beispiel-Gruft, der Bench-Karte und Zufallswänden, `core/visibility.test.ts`). (2) **Erkundetes unterwegs:**
  solange eine Figur gezogen wird, wächst nur „der Weg bisher“ als eigene Flächen neben dem Erkundeten
  (`rememberOnTheWay`); die große erkundete Fläche bleibt dasselbe Objekt und wird erst beim Absetzen mit dem Weg
  vereinigt (`rememberSeen`, jetzt ganz über `clipper2-ts`). (3) **Flächen als behaltene Formen**
  (`render/pixi/areas.ts`): jedes Polygon wird einmal in Dreiecke zerlegt und über einen Schlüssel aus seinen Ecken
  wiedergefunden (zwei 32-Bit-Hashes und die Eckenzahl; gleich im DM-Fenster und am TV) – der harte Nebel, die
  Erinnerung, die Dunkelheit, die Lichtmasken und beide Ansichten im DM-Fenster teilen sie; nicht mehr gebrauchte
  werden freigegeben. Die Vergleiche „hat sich die Fläche geändert?“ laufen über diese Schlüssel statt über JSON.
  (4) **Masken ganz auf der Grafikkarte:** die aufgedeckte Fläche wird von der Grafikkarte aus den behaltenen Formen
  in die Maske gezeichnet statt auf einer 2D-Leinwand gemalt und hochgeladen. Weil die Grafikkarte einen Texel
  füllt, sobald seine Mitte in der Fläche liegt, schrumpft die Maske einen Texel mehr (~4 Kartenpixel auf 4K) – kein
  nur teilweise verdeckter Texel bleibt offen; der exakte harte Nebel liegt in der Spieleransicht weiter darunter.
  `bench/mask-check.ts` prüft auf dem Gerät: Masken wie die Referenz (`softFogAlpha` auf der gezeichneten, um einen
  Texel geschrumpften Fläche) **und** nie weniger Nebel als die exakte 2D-Zeichnung. Gemessen (Zugszene aus DC-183,
  780 Wände, ~15 000–18 000 Nebel-Ecken): Sicht und Merken je Schritt in Node ~56 → ~8 ms; im Browser
  (Software-Grafik) Sicht und Merken 18 → 8 ms, Setzen und Zeichnen von Nebel, Licht und Figur 51 → 9 ms (jeweils
  Median). Geprüft: Tests, Typprüfung, Build, Tisch-Bundle; im Browser sehen DM-Fenster, Vorschau und TV beim Ziehen
  aus wie vorher (hell und dunkel mit Lichtern), die Masken-Prüfung der Bench-Seite besteht. Offen: Abnahme und
  `npm run bench` auf dem Gerät durch den DM (echte Grafikkarte, 4K). Noch nicht gemacht aus Block B: Erinnerung als
  dauerhafte Textur statt Polygon (ändert das Dateiformat des Nebels – vorher fragen; nach diesem Schritt weniger
  dringend), Überblendung als zeitliche Glättung statt mehrerer Masken je Änderung, Lichter als Schattenfächer im
  Shader. Der große Nebel geht weiter mit jedem Bild ganz zum TV (Block C).
- ◐ **DC-185 Bilder zum TV: nur was neu ist, auf direktem Weg („Block C“)** (DM 2026-12-02, nach DC-184): Jedes
  Bild trug bisher alle Flächen – Erkundetes, Sicht, Licht –, bei weit erkundeter Karte Hunderte Kilobyte, die bei
  jedem Sprung kopiert und geprüft wurden. (1) **Flächen per Schlüssel** (`core/frameWire.ts`): eine Fläche ab 24
  Ecken, die der TV mit dem Bild davor bekommen hat (oder die im selben Bild schon einmal vorkam), geht als ihr
  Schlüssel (`core/poly/key.ts`); der TV setzt seine eigene, geprüfte Kopie ein – jedes Mal dasselbe Objekt, also
  wird dahinter nichts neu verglichen oder gebaut. Beide Seiten halten dieselbe Regel: bekannt sind die großen
  Flächen des letzten angekommenen Bilds. Ein Bild, das eine dem TV unbekannte Fläche nennt, wird verworfen (das
  Bild bleibt stehen); das ganze Bild, das ohnehin alle 1,5 s hinausgeht, richtet es. Geprüft wird weiter alles: die
  Felder des Bilds mit jedem Bild, jede Fläche bei ihrer Ankunft; ein Schlüssel steht nie für etwas anderes als das,
  was unter ihm ankam (er wird am TV selbst berechnet). `buildPlayerFrame` kopiert die Nebelflächen nicht mehr;
  `FRAME_VERSION` 21. (2) **Direkter Kanal:** der Hauptprozess gibt den beiden Preload-Skripten je ein Ende eines
  `MessageChannel`, sobald die Seite des TVs geladen ist; das DM-Fenster sendet Bilder darauf, der TV hört nur zu –
  Bilder warten nicht mehr hinter Dateiarbeit des Hauptprozesses. Der Weg über den Hauptprozess bleibt als
  Rückfall, bis der Kanal steht. (3) **Licht-Zuschnitt:** das Licht für den TV wird je gesehener Fläche geschnitten
  und je Licht und Fläche behalten – was der DM aufgedeckt hat, wird je Licht nur einmal geschnitten, ein Schritt
  schneidet nur gegen die kleine Sicht. Geprüft: Tests (`frameWire.test.ts`: ganzes Bild, Schlüssel, unbekannte
  Fläche, kaputte Daten), Typprüfung, Build, Tisch-Bundle; **in der echten App** (Electron unter Xvfb,
  Beispiel-Kampagne): mit offenem TV gehen nach dem Laden keine Bilder mehr über den Hauptprozess, die gezogene
  Figur und ihr Nebel erscheinen am TV, ohne Fehler in beiden Fenstern. Offen: Abnahme am echten TV durch den DM.
  Nicht gemacht: Masken-Texturen wiederverwenden – sicher geht das nur mit klarer Zuständigkeit je Textur (wer gibt
  sie zurück), ein Umbau der Nebel-Entsorgung; erst wenn die Messung auf dem Gerät zeigt, dass es nötig ist.
- ◐ **DC-186 Nebel einer gezogenen Figur ohne Überblendung, wenn die Änderungen Bild für Bild kommen** (DM
  2026-12-02, Messung auf dem Gerät: Apple M5, 3440×1440): `npm run bench` zeigte Kamerafahrt 60 FPS und Masken
  korrekt, die gezogene Figur aber nur ~27 FPS bei ~11–13 ms Skriptzeit je Schritt. Dazu misst der Benchmark den
  Zug jetzt auch Teil für Teil (`"parts"`, Zeilen „Only …“; bei verfehltem Budget oder mit
  `VITE_BENCH_DRAG_PARTS=always`), je Teil mit Bildrate und Schrittzeit einschließlich Grafikkarte, und setzt die
  Figur alle 1,5 s ab. Ergebnis auf dem Gerät: nur Figur, nur Erinnerung, nur Licht halten 60 FPS (Schritt 11–13 ms
  mit Grafikkarte); **nur der Nebel** kostet (19 ms, 48 FPS; alles zusammen 20 ms). Ursache: jede Nebeländerung
  startete eine Überblendung mit vier Masken und zwei Nebelschichten – die beim Ziehen nie länger dauert als die
  Zeit seit der Änderung davor, also ein Bild. Jetzt: folgt eine solche Änderung in weniger als 34 ms auf die
  vorige, wird der Nebel direkt gesetzt (`FOLLOW_DIRECT_MS`, `render/pixi/renderer.ts`); einzelne Änderungen blenden
  weiter über. Dazu behoben: der Benchmark zeichnete im Zug jedes Bild doppelt. Geprüft: Tests, Typprüfung; im
  Browser sieht der TV beim und nach dem Ziehen aus wie vorher. **Neuer Lauf auf dem Gerät (2026-12-02):** gezogene
  Figur 59,8 FPS, 1 von 897 Bildwechseln verpasst (0,11 %), Sicht und Merken 4,8 ms, Setzen und Zeichnen 2,9 ms je
  Schritt (Median) – Budget erfüllt bei 3440×1440 ohne Videokarte. Offen: Lauf in 4K mit Videokarte, Abnahme in der
  App am TV. Hinweis: der
  Benchmark rechnet Sicht (DM-Fenster) und Zeichnen (TV) im selben Fenster – in der App teilen sich das zwei.
- ◐ **DC-187 Editor: Wasser- und Materialpinsel flüssig („Block D“, erster Teil)** (DM 2026-12-02, eigener Zweig
  `claude/editor-performance-block-d`, auf DC-183 – DC-186): Gemessen in der echten App (Electron, Beispiel-Gruft,
  je ein Strich mit 80 Mausbewegungen unter dem Profiler, Skriptzeit je Bewegung): Boden 3,3 ms, Höhle 5,3 ms,
  Muster 2,9 ms, Wandpunkt ziehen 1,9 ms – aber **Wasser 34 ms und Material 34 ms**: die Vorschau des Pinsels
  vereinigt den ganzen Strich mit jedem Bild neu (`strokeArea`) und franst ihn aus (`frayed`), beides mit
  `polyclip-ts` (BigNumber). Jetzt rechnen beide zuerst mit `clipper2-ts` (`core/poly/fast-clip.ts`); der langsame
  Weg bleibt als Rückfall, wenn der schnelle scheitert oder nicht jeden Punkt des Strichs enthält. Danach: Wasser
  6,9 ms, Material 5,5 ms je Bewegung. `strokeArea` nutzen auch der Nebelpinsel und der Musterpinsel (beim
  Loslassen). Geprüft: Tests (Formen, Wasser, Materialien unverändert grün), Typprüfung, Build; in der App sieht der
  Wasserstrich mit ausgefranstem Rand aus wie vorher. Offen: die Messung lief auf der kleinen Beispielkarte – was
  mit der Kartengröße wächst (Höhlenband und -rand über die ganze Maske, Boden-Texturen ganz hochladen, das
  Stockwerksbild beim Speichern, der Rückgängig-Schritt als ganzes JSON), zeigt sie nicht; dafür braucht es eine
  große Testkarte oder die Rückmeldung des DM, welches Werkzeug auf seinen Karten hakt. Beim ersten Benutzen eines
  Werkzeugs werden dessen Shader übersetzt (einmalig, im Profil sichtbar).
- ◐ **DC-188 Rückmeldungen des DM zum Editor und zum TV-Ausschnitt** (DM 2026-12-02, Zweig
  `claude/editor-performance-block-d`): (1) **Höhle erscheint verzögert:** Band und Rand folgten beim Graben nur alle
  250/300 ms, egal was sie kosten. Jetzt so oft, wie es die Karte erlaubt (wieder nach dem Dreifachen der letzten
  Rechenzeit – auf üblichen Karten mit jedem Bild). (2) **Rand bei hoher Rauheit:** der Shader liest die Maske je
  Punkt etwas versetzt (Rauschen) – das verbiegt den Rand und öffnet Taschen und Inseln –, der Randstreifen folgte
  aber der glatten Maske (dem Pinsel). Jetzt wird der Rand so nachgerechnet, wie er gezeichnet wird
  (`roughCaveEdges`, doppelt so fein wie die Maske, nur nahe am Rand); damit beide dasselbe Rauschen haben, kommt es
  aus einer festen Tabelle (`core/caveNoise.ts`), die der Shader als Textur liest – der raue Rand bestehender Höhlen
  sieht dadurch im Detail anders aus (gleiche Art, andere Zacken). Die Sichtlinien der Höhle folgen weiter der
  glatten Maske. (3) **Keil quer durch geschlossene Wände:** Wände, die einen Raum schließen, sind ein Polygon mit
  Loch, das die Außenlinie berührt; die Dreiecke dafür gingen schief. Jetzt werden die Wandkörper mit der schnellen
  Bibliothek vereinigt und in Stücke ohne Löcher geschnitten (`withoutHoles`), im Editor und im Stockwerksbild.
  (4) **TV-Ausschnitt hatte die falsche Größe:** der Rahmen zeigte den eingerichteten Bildschirm (z. B. 3840×2160);
  das TV-Fenster passt diesen aber in den gewählten Monitor ein, ein breiterer Monitor zeigt an der langen Seite
  mehr. Der Rahmen rechnet jetzt mit dem Monitor des TV-Fensters (`shownDisplay`, `core/tvView.ts`). Geprüft:
  Tests (Rand am gezeichneten Verlauf, Stücke ohne Löcher, Rahmen), Typprüfung, Build; in der App erscheint die
  Höhle schon beim Halten mit rauem Rand. Offen: Abnahme durch den DM (Wand-Keil am eigenen Fall, Rahmen am TV,
  Randstreifen mit Textur bei hoher Rauheit). **Noch nicht gemacht (Wunsch):** geschlossene Bereiche aus Wand- und
  Gebäudewerkzeug wahlweise gleich als Raum anlegen – dazu sind Fragen offen (was zählt als geschlossen, Name,
  Voreinstellung).
- ◐ **DC-189 Geschlossene Bereiche werden Räume** (DM 2026-12-02): Was Wände oder ein Gebäude ringsum schließen,
  wird gleich als Bereich (Area) angelegt – umbenennen und löschen wie jeden Bereich (Browser, Eigenschaften).
  Entscheidungen des DM: (1) es zählt jeder geschlossene Bereich, auch wenn ihn erst mehrere Wände zusammen
  schließen; (2) der Name wird nummeriert („Raum 1“ …), eine Einstellung fragt stattdessen danach; (3) der Schalter
  ist im Standard an. Umsetzung: `core/rooms.ts` findet die Räume als Löcher der vereinigten Wandkörper aller Wände
  des Stockwerks (Linien und Gebäudewände; Türen und Fenster zählen als Wand, öffnen also keinen Raum), was darin
  steht (Säule, innere Wand) ist ausgenommen, kleiner als ein Feld zählt nicht; der Raum reicht eine halbe (dünnste)
  Wandstärke in die Wände. Nach jedem Schritt des Wand- und des Gebäudewerkzeugs werden die Räume vorher und nachher
  verglichen (`roomChanges`): ein neuer, den noch kein Bereich überwiegend deckt, wird Bereich – im selben
  Rückgängig-Schritt. Teilt eine neue Wand einen Raum, der ein Bereich ist, bleibt dieser (mit seinem Namen) das
  größere Stück, das andere wird ein neuer Bereich; ein von Hand gezeichneter Bereich über mehreren Räumen bleibt,
  wie er ist. Schalter „Geschlossene Bereiche werden Räume“ im Wand- und im Gebäudewerkzeug (einer für beide, je
  Gerät gemerkt, Standard an); Einstellungen → Karteneditor: „Nach dem Namen fragen …“ (Standard aus): dann öffnet
  sich der erste neue Raum zum Benennen im Bereichswerkzeug. Dabei behoben: die Geräte-Schalter des Editors wurden
  beim Start nie gelesen (die Hilfslinie war nach jedem Start wieder an). Geprüft: Tests (`rooms.test.ts`,
  `rooms.campaign.test.ts`), Typprüfung, Build; in der App legt ein geschlossener Wandzug „Room 7“ an. Offen:
  Abnahme durch den DM; Wände, die mit dem Auswahlwerkzeug verschoben werden, legen keine Räume an (nur die beiden
  Werkzeuge), und gelöschte Wände nehmen ihren Raum nicht mit.
- ◐ **DC-190 Räume folgen ihren Wänden (Anker), einzeln aus- und einschaltbar** (DM 2026-12-02, ersetzt die
  kopierte Form aus DC-189): Ein Raum ist ein Bereich mit einem **Anker** – einem Punkt in seinem Inneren
  (`Zone.room = { x, y, off? }`, in der Kartendatei beim Bereich). Seine Form wird nicht mehr einmal kopiert, sondern
  ist immer das, was die Wände um den Anker gerade schließen (`roomShapes`, `core/rooms.ts`). Sie wird neu
  bestimmt, sobald sich die Wände des gezeigten Stockwerks ändern – egal wodurch (Werkzeug, gezogener Punkt,
  Löschen, Rückgängig), solange die Karte bearbeitet wird (`syncRooms`, vor jeder Zustandsmeldung, nur wenn die
  Wandliste eine andere ist). Schließen die Wände dort nichts mehr, ist der Raum **offen**: kein Bereich (leere
  Form), aber mit Name und Einstellungen noch da – wieder geschlossen ist er zurück. Wird ein Raum geteilt, bleibt
  das Stück mit dem Anker der Raum, das andere wird (bei eingeschaltetem Schalter) ein neuer; fällt die Wand zwischen
  zwei Räumen, hat der erste den Platz, der zweite ist leer, bis wieder eine Wand sie trennt. **Aus- und
  einschalten:** in den Eigenschaften des Raums „Raum aktiv“ – ausgeschaltet ist er kein Bereich, was auch immer
  seine Wände schließen, und es entsteht dort auch kein neuer; ein Schritt zum Rückgängigmachen. Offene und
  ausgeschaltete Räume zeigt der Editor blass mit „○ Name“ am Anker; im Browser bleiben sie in der Liste. Neue
  Räume legen weiter nur das Wand- und das Gebäudewerkzeug an (Schalter wie in DC-189). Mit „Nach dem Namen
  fragen“ wird der neue Raum jetzt ausgewählt (Name in den Eigenschaften), statt das Bereichswerkzeug zu öffnen.
  Wird die Form eines Raums von Hand neu gezeichnet (Bereich bearbeiten), ist er ab da ein gewöhnlicher Bereich
  ohne Anker. **Dateiformat:** das Feld `room` ist neu und optional, die Form eines Bereichs darf leer sein; die
  Version der Kartendatei bleibt, damit bestehende Karten lesbar bleiben (vor der ersten Veröffentlichung würde eine
  neue Version alte Dateien ausschließen) – Abweichung von „Formatänderung hebt die Version“, bewusst. Geprüft:
  Tests (`rooms.test.ts`: Anker, folgen, teilen, öffnen, schließen, ausschalten; `rooms.campaign.test.ts`),
  Typprüfung, Build; in der App: Raum anlegen, auswählen, ausschalten. Offen: Abnahme durch den DM; Räume in
  Szenen (Start- und Spielzustand) haben die Form, die die Karte beim Speichern hatte – sie folgen nur beim
  Bearbeiten der Karte.
- ◐ **DC-191 Räume im Browser; Wandhöhe für den Schattenwurf** (DM 2026-12-02): (1) Im Browser der Kartenschmiede
  stehen Bereiche, die Räume sind (DC-190), in einer eigenen Gruppe „Räume“, getrennt von den von Hand gezeichneten
  Bereichen; ein offener Raum ist mit „◌“, ein ausgeschalteter mit „○“ markiert (das Zeichen gehört nicht zum
  Namen). (2) Wände haben eine **Höhe** in Fuß (`WallLine.height`, optional): eine Wand mit Höhe wirft ihren
  Schatten von der Sonne der Karte weg, 0,3 ihrer Höhe weit (`shadowCast`, `core/wallLines.ts`); ohne Höhe liegt
  der Schatten wie bisher gleichmäßig um die Wand. Einstellbar im Wandwerkzeug (neue Wände: 10 ft; 0 = gleichmäßig)
  und in den Eigenschaften einer Wand; Wände gleicher Höhe werfen ihren Schatten gemeinsam. Das Feld ist neu und
  optional, die Dateiversion bleibt (wie DC-190). Geprüft: Tests (`shadowCast`), Typprüfung, Build; gezeichnet
  im Vergleich (gleichmäßig / geworfen). Offen: Abnahme durch den DM; Gebäudewände haben noch keine Höhe.
- ◐ **DC-192 Höhlenwand auswählbar und verschiebbar** (DM 2026-12-02): Mit „Auswählen“ (Auswahlart Pfade) wählt ein
  Klick auf den Rand der Höhle das Höhlenstück, zu dem er gehört – auch über den Rand von Fels, der darin
  stehen geblieben ist (der gehört als Loch dazu). Das Stück zeigt seinen Rand als Punkte wie ein Bereich: Punkt
  ziehen, auf einer Kante einen neuen setzen, einen löschen, mit Strg das Ganze verschieben, Entf entfernt das
  Stück. Umsetzung (`app/cave.ts`): beim Auswählen wird das Stück von der Maske „abgehoben“ – die Maske ohne es
  wird gemerkt, sein Rand (nachgezeichnet, vereinfacht) ist die Form; jede Änderung der Form gräbt sie neu in die
  Maske ohne das Stück. In `shapeSelection.ts` läuft es über dieselbe Stelle wie Muster und Bereiche
  (`chosenArea`), Rückgängig je Schritt wie beim Pinsel; nach einem Rückgängig ist das Stück losgelassen und wird
  neu gewählt. Geprüft: Tests (`cave.campaign.test.ts`: abheben, verschieben, Punkt ziehen, löschen, rückgängig,
  Fels im Inneren), Typprüfung, Build; in der App gewählt und mit Strg verschoben. Offen: Abnahme durch den DM;
  Höhlenstücke, die bis an den Kartenrand reichen, sind noch nicht wählbar (ihr Rand ist kein geschlossener Ring);
  der weiche Pinselrand wird beim ersten Bearbeiten zur gezeichneten Kante (im Rahmen der Vereinfachung, ~1 Texel).
- ◐ **DC-193 Editor auf großen Karten: Höhlenrand, Wandkörper, Raumerkennung** (DM 2026-12-02, nach DC-187):
  Gemessen in Node an einer Karte von 100 × 100 Feldern (Masken 800 × 800 Texel, 300 geschlossene Wände). Billig
  und unverändert: Pinseltupfer (Boden, Höhle < 0,1 ms; größter Bodenpinsel 5 ms), Maske kopieren (1–3 ms),
  Felsband (13 ms), PNG schreiben (24 ms). Teuer waren: (1) **Höhlenrand nachzeichnen** 51 ms, rau 104 ms – die
  Schleife legte je Zelle vier kleine Listen an, auch wo kein Rand ist; jetzt werden Zellen ohne Rand sofort
  übersprungen und die Werte direkt gelesen: 10 ms, rau 42 ms. (2) **Wandkörper** aller Wände wurden bei jeder
  Änderung einer einzigen neu berechnet (88 ms für 300 geschlossene Wände, geschlossene brauchen das langsame
  Schneiden); jetzt je Wand behalten (`wallBody`, und mit den Lücken ihrer Öffnungen in `app/walls.ts`), eine
  geänderte Wand ist ein neues Objekt. (3) **Raumerkennung** (DC-190) 334 ms je Wandänderung bei 300 Räumen – jedes
  Loch wurde gegen alle Wände geschnitten; jetzt nur gegen Wände, deren Rahmen im Loch liegt (meist keine): 11 ms
  nach einer geänderten Wand. Dazu: beim Ziehen eines Höhlenstücks (DC-192) folgen Band und Rand wie beim Graben so
  oft, wie es die Karte erlaubt, statt mit jeder Bewegung. Geprüft: Tests unverändert grün, Typprüfung, Build.
  Stockwerksbild beim Speichern und Rückgängig-Schritt auf großen Karten: DC-203. Offen: Abnahme durch den DM.
- ◐ **DC-194 Lücken von Höhlenwand, Wandhöhe und Räumen geschlossen** (DM 2026-12-02): (1) **Höhlenstücke am
  Kartenrand** sind wählbar (DC-192): ihr Rand läuft dort am Kartenrand entlang, als läge Fels um die Karte
  (`closedCaveEdges`); weggeschoben ist die Seite, die am Rand lag, eine Kante des Stücks. (2) **Gebäude** haben
  eine Wandhöhe wie Wände (DC-191; `Building.height`, optional): im Gebäudewerkzeug (neue: 10 ft) und in den
  Eigenschaften; ihre Wände werfen den Schatten danach. (3) **Räume bei verschobenen Wänden** (DC-190): schließt
  ein gezogener Wandpunkt einen Bereich, wird er beim Loslassen ein Raum (wie beim Wandwerkzeug, Schalter wie
  dort); eine geschlossene Wand oder ein Gebäude, im Ganzen verschoben, nimmt seinen Raum mit – der Anker wandert
  mit, wenn dort ein geschlossener Bereich ohne Raum liegt (`carryRoomAnchors`). Geprüft: Tests
  (`cave.campaign.test.ts`, `rooms.campaign.test.ts`), Typprüfung, Build. Offen: Abnahme durch den DM; nicht in der
  App angeklickt.
- ◐ **DC-195 Höhle: Terrain malen, Gebäude und Räume im Fels, Kartenrand, Eigenschaften** (DM 2026-12-03):
  (1) **Terrain in der Höhle:** der Boden der Höhle (Bodentextur) lag über dem gemalten Untergrund – gemalt wurde,
  aber nichts war zu sehen. Jetzt bekommt der Höhlen-Shader die Gewichte des Untergrunds: wo der DM gemalt hat,
  weicht die Bodentextur (der Schatten des Felsens fällt weiter darauf). Auf einer mit den Werkzeugen gebauten Karte
  ist Feld 1 der Untergrund überall und zählt nicht als gemalt. (2) **Gebäude und Räume im Fels:** was in den Fels
  gebaut ist – Gebäude und Räume (DC-190) –, gilt beim Zeichnen und für die Sicht als gegraben (`withBuilt`,
  `app/cave.ts`: eine für das Zeichnen abgeleitete Maske; die gespeicherte Maske und ihre Datei bleiben, wie sie
  sind), und um sie herum ist der Rand ruhig statt rau (Kanal B der Maske): der Fels schließt gerade an die Mauer
  an, und eine bis an die Mauer gegrabene Höhle geht ohne raue Naht in sie über. Bei „Fels nur als Band“ zählt nur,
  was an der Höhle steht. (3) **Kartenrand:** die Rauheit klingt zum Kartenrand hin aus – jenseits des Rands gibt es
  keine Maske, das Nachschlagen dort zog den Rand in Streifen. Der nachgerechnete Rand (DC-188) macht beides mit.
  (4) **Eigenschaften:** ist die Höhlenwand gewählt (DC-192), zeigen die Eigenschaften das Aussehen der Höhle wie
  das Höhlenwerkzeug (jetzt ein gemeinsamer Baustein `CaveLook`) und „Dieses Stück wieder auffüllen“.
  (5) **Browser der Kartenschmiede** zeigt keine Szenen der Kampagne mehr, nur was auf der Karte liegt. Geprüft:
  Tests (abgeleitete Maske mit Raum, Sichtlinien, Datei unverändert; ruhiger Rand am Kartenrand und an
  Markierungen), Typprüfung, Build; in der App kompiliert der Shader und zeichnet Höhle und Raum ohne Fehler.
  Offen: Abnahme durch den DM – das Aussehen (Übergang Fels–Mauer, Terrain in der Höhle) habe ich nur in
  Software-Grafik und ohne Wandtexturen gesehen.
- ◐ **DC-196 Testfigur im Karteneditor** (DM 2026-12-03): Reiter „Karte“ → „Testfigur“ setzt eine Figur auf die
  Karte, die gerade bearbeitet wird (Dunkelsicht 60 ft, Licht 20 ft), um Sicht, Licht und Nebel zu testen. Sie
  lässt sich ziehen; der Editor zeigt dabei den Nebel, wie die Figur ihn hinterlässt (durchscheinend, die Karte
  bleibt bearbeitbar), mit Erinnerungsnebel für das Gesehene. Gewählt zeigt sie ihre Eigenschaften: Dunkelsicht,
  getragenes Licht, Größe, Entfernen. Sie gehört nicht zur Karte: nichts von ihr wird gespeichert, ihr Verschieben
  ist kein Rückgängig-Schritt, was sie sieht, wird getrennt vom Startnebel der Karte gemerkt (`testFog`), und sie
  bleibt über Schritte und Rückgängig hinweg stehen. In Szenen (Orchestrator) gibt es sie nicht. Geprüft: Tests
  (`testToken.test.ts`), Typprüfung, Build; in der App eingeschaltet, gezogen, Eigenschaften gesehen. Offen:
  Abnahme durch den DM.
- ◐ **DC-197 Wandschatten nicht auf den Fels; Höhlenrand läuft an Mauern aus** (DM 2026-12-03): (1) Wo kein Fels
  ist, steht jetzt im Alpha-Kanal der Höhlenmaske (`markOpen`); die Wandebene schneidet jeden Wandschatten damit:
  ein Gebäude oder Raum im Fels beschattet sein Inneres, nicht den Fels ringsum – auch im Stockwerksbild für den
  TV. (2) Der Randstreifen der Höhle wurde an einer Mauer am Fels hart abgeschnitten. Der Rand wird dort
  getrennt, wo die Maske ruhig ist (um Gebautes, DC-195), und die übrigen Stücke blenden an den Schnittstellen aus
  (`withoutCalm`). Geprüft: Tests, Typprüfung; Vergleichsbild (Wand auf freiem Boden / im Fels). Offen: Abnahme
  durch den DM. **Konzept** für Ebenen, Durchblicke, Decken und Gebäudegeschosse: `docs/EBENEN-KONZEPT.md`
  (Entwurf, sechs Entscheidungen offen; darin auch „Stockwerke mit eigenen Eigenschaften“).
- ✓ **DC-198 Ebenen mit eigenen Eigenschaften** (E-112, DM 2026-12-03): Eine Ebene hat eine **Höhe in Fuß**
  (`height` je Stockwerk; ohne Angabe 10 ft je Ebene, die erste Ebene der Karte bei 0) und den Schalter **„Sonne wirft
  Schatten“** (`sunShadows`; aus: der Wandschatten liegt gleichmäßig um die Wand, wie im Untergrund). Beides und der
  Name stehen in den Eigenschaften unter der Karte (Abschnitt „Ebene“, für die gezeigte Ebene). Bild-auf / Bild-ab
  wechselt die Ebene. Die Oberfläche sagt überall „Ebene“ statt „Stockwerk“. Geprüft: Tests, Typprüfung, Build, in
  der App (Ebene angelegt, Höhe gesetzt). Offen aus dem Konzept: Leiste am Kartenrand mit Vorschaubild, Art der
  Ebene mit Vorgaben, eigenes Umgebungslicht und Nebel je Ebene, Füllung (Fels überall), „Nachbarn zeigen“ auch nach
  oben.
- ◐ **DC-199 Durchblick** (E-112): Werkzeug „Durchblick“ (Ribbon GELÄNDE; Rechteck, Kreis, Freiform, Pinsel; Alt
  schließt wieder; Berührendes verschmilzt; ein Rückgängig-Schritt je Form). Im Durchblick wird nichts von der Ebene
  gezeichnet (Bild, Untergrund, Höhle, Materialien, Muster, Wasser, Pfade, Wände); die Ebene darunter scheint durch,
  nach Tiefe abgedunkelt (aus den Höhen) und mit dem Schatten der Kante. Mit „Auswählen“: Punkte ziehen, mit Strg
  verschieben, Entf löscht; im Browser unter „Durchblicke“ mit Auge und Schloss. **TV:** der Rahmen trägt
  `map.cutouts` (Rahmenversion 22); Figuren, Assets, Türen und Licht der Ebene darunter zeigen sich im Durchblick wie
  bisher in Löchern; eine Ebene mit eigenem Bild oder Video ist nur in ihren Durchblicken offen. Kartendatei:
  `cutouts` je Stockwerk (optional). Geprüft: Tests (Kern, Projektion, Kampagne mit TV-Rahmen), Typprüfung, Build mit
  TV-Bündel-Prüfung, Einzelbild des Renderers, in der App (gezeichnet über dem Erdgeschoss, ausgewählt). Nicht in der
  App geprüft: das TV-Fenster selbst und eine Ebene mit eigenem Bild. **Offen:** mehrere Ebenen tief (heute zeigt
  ein Durchblick genau die Ebene darunter); Randstreifen mit Textur (Klippenkante, Mauerkrone); Kopieren und
  Einfügen; wo auf einer gebauten Ebene nichts gebaut ist, zeigt der TV weiterhin die Ebene darunter (die Füllung der
  Ebene, die das abstellt, kommt mit der Decke).
- ◐ **DC-200 Decken und Höhenstufen aus Klippen** (E-112, Konzept §5): Klippe „als Höhenstufe“ legt die Fläche auf der
  Ebene darüber an; darunter Fels, in den gegraben wird; die Decke blendet sich wie ein Dach aus, wenn eine
  Spielerfigur darunter steht. Baut auf DC-199 und der Dachlogik auf.
  - ✓ **Decke**: Werkzeug „Decke“ (Gelände; Rechteck, Kreis, Freiform, Pinsel; verschmilzt, Alt nimmt weg). Eine
    Decke ist ein Dach mit `ceiling: true` und zeigt statt Ziegeln das Bild der Ebene darüber (deren eigenes Bild,
    sonst das Gebaute, wie zuletzt gespeichert; ohne Bild grauer Fels). Auf dem TV zu, bis eine Spielerfigur
    darunter steht, oder von Hand (`roofsOpen`); in der DM-Sicht wie Dächer aus / durchscheinend / voll; wählbar,
    Punkte bearbeitbar, im Browser unter „Dächer“. Frame-Version 22 unverändert (neues Feld `level` mit Vorgabe).
  - ✓ **Klippe als Höhenstufe**: „Als Höhenstufe anlegen“ in den Eigenschaften einer gewählten Klippe. Die höhere
    Seite (links der Zeichenrichtung; geschlossene Klippe: innen oder alles außen herum; offene Klippe: bis zum
    Kartenrand, beide Enden höchstens eine Zelle davor) wird hier zur Decke und auf der Ebene darüber zu Boden
    (Material mit der ersten Bodentextur dieser Ebene, sonst der des Material-Werkzeugs). Fehlt die Ebene darüber,
    wird sie als „Plateau“ angelegt; sie wird danach gezeigt. Ein Rückgängig-Schritt.
  - offen: Felsfüllung unter der Decke; Figuren und Assets der Ebene darüber auf einer geschlossenen Decke; Ebene
    mit eigenem Bild **und** Gebautem zeigt als Decke nur das Bild; die Höhenstufe ist eine einmalige Aktion (die
    Klippe später verschoben: Decke und Plateau von Hand nachziehen); eine schlichte Klippe aus zwei Punkten ohne
    Textur ist in der Ansicht ein Segment und bietet den Knopf nicht; ist die Karte gerade auf dem TV und wartet
    auf „Auf den TV“ (E-30), wird das Bild der Ebene darüber erst danach neu gemalt – die Decke zeigt so lange den
    alten Stand.
- ◐ **DC-201 Gebäudegeschosse** (E-112, Konzept §6): Geschossliste am Gebäude, Geschoss darüber / darunter übernimmt
  den Umriss, Gebäude-Fokus, Treppen als Bauteil mit Übergang. Entscheidungen des DM (2026-12-03): zuerst die
  Geschosse, dann Treppen und Fokus als eigene Schritte; die Geschosse hängen über ein optionales Kennzeichen
  zusammen (Kartenversion bleibt 29); ein Obergeschoss deckt am TV automatisch wie ein Dach zu; eine Treppe wird
  ein Übergangspaar an gleicher Stelle auf beiden Geschossen.
  - ✓ **Geschosse**: „Geschoss darüber“ / „Geschoss darunter“ in den Eigenschaften eines Gebäudes kopiert Umriss,
    Boden und Wände auf die Nachbarebene (fehlt sie, wird sie oben bzw. unten angelegt) und zeigt sie; beide
    Einträge tragen dasselbe `group`. Das Dach wandert mit nach oben. Die Geschossliste (oberstes zuerst) springt
    zwischen den Geschossen. Von einem unteren Geschoss aus deckt das Dach des obersten Geschosses das Gebäude zu
    – ohne Dach das Geschoss darüber als Decke –, in der DM-Sicht nach dem Dächer-Schalter, am TV bis eine
    Spielerfigur im Gebäude steht. Diese Abdeckung steht nicht in der Datei, sie ergibt sich aus den Geschossen.
  - zurückgestellt (DM 2026-12-03): Treppe (Übergangspaar an gleicher Stelle) – bis dahin verbindet man Geschosse
    mit dem Übergangs-Werkzeug von Hand.
  - offen: Gebäude-Fokus; die Abdeckung von Hand öffnen / schließen
    (heute nur nach den Figuren); Räume nach dem Geschoss benennen; Öffnungen (Türen, Fenster) werden nicht
    mitkopiert; ein geänderter Umriss wird nicht auf die anderen Geschosse übertragen; Gebäude gleichen Aussehens,
    die sich berühren, verschmelzen weiterhin – auch über verschiedene Kennzeichen hinweg.
- ✓ **DC-202 TV folgt der Gruppe** – **aufgehoben (DM 2026-12-05): der DM wählt die TV-Ebene, siehe DC-208 Nachtrag 8.** Ursprünglich (E-112, Konzept §7): die Ebene der Mehrheit der Spielerfiguren, von Hand je Szene
  überschreibbar. Ohne `tvStorey` in der Szene folgt der TV der Gruppe (Gleichstand: die untere Ebene; keine
  Spielerfigur: die erste) – das ersetzt die Vorgabe „erste Ebene“ vom 2026-12-02; der Bildschirm-Knopf an einer
  Ebene legt sie von Hand fest, „TV folgt der Gruppe“ (Ebenen-Optionen in der Szene) gibt sie wieder frei. Kein
  neues Feld in der Szenendatei.
- ◐ **DC-203 Stockwerksbild und Rückgängig auf großen Karten gemessen** (DM 2026-12-03; offener Punkt aus DC-193):
  in der echten App gemessen, große Karte (140 × 100 Felder, 127 Gebäude, 760 Wände, 63 Muster, 60 Materialien;
  Bild 68 Megapixel in 60 Kacheln), hier ohne Grafikkarte – die Verhältnisse zählen, nicht die Sekunden. Befund:
  nach **jeder** Änderung speichert die App von selbst und malte dabei das **ganze** Stockwerksbild neu; das
  kostete je Änderung rund 3,4 s Rechenzeit im Hauptfenster, und jede weitere Änderung stellte ein weiteres ganzes
  Bild an. Jetzt: (1) der Maler behält das zuletzt gemalte Bild des gezeigten Stockwerks, und eine Änderung malt
  nur die **Kacheln, die sie berührt** – verglichen wird, was das Bild zeigt (`core/pictureDirty.ts`): Elemente
  nach Kennung, ihr Rahmen plus was über ihn hinausreichen kann (zwei Felder, Schatten, Breite von Wegen und
  Rändern), Boden- und Höhlenraster Texel für Texel; ändert sich etwas, das überall wirkt (Größe, Bodentexturen,
  Aussehen der Höhle, Reihenfolge), wird ganz gemalt. (2) Von mehreren wartenden Zuständen eines Stockwerks wird
  nur der **neueste** gemalt. (3) Nach einem Fehler wird das nächste Bild ganz gemalt. Gemessen: zehn Muster
  nacheinander 45 ms je Schritt statt 3 350 ms; das Bild nach einer einzelnen Änderung 6 s Rechenzeit statt rund
  85 s für das ganze (auf einer Grafikkarte jeweils ein Bruchteil). **Rückgängig / Wiederholen:** rund 90 ms je
  Schritt, ohne einzelne Engstelle (Merken des Zustands 5–8 ms, Zurücklesen 6 ms, der Rest ist das Neuzeichnen
  der Karte) – nicht geändert. Offen: das erste Bild nach dem Öffnen einer Karte wird weiter ganz gemalt (das
  gespeicherte WebP wird nicht zurückgelesen, damit es nicht mit jedem Speichern unschärfer wird); das Packen als
  WebP betrifft weiter das ganze Bild (läuft neben dem Hauptfenster); Rückgängig merkt sich weiter je Schritt die
  ganze Karte (bis 100 Schritte, hier je rund 1 MB); Messung auf dem Gerät des DM.
- ◐ **DC-204 Gelände in Stufen: Erhebung und Vertiefung** (E-113, Konzept §10): Werkzeuge **Erhebung** und
  **Vertiefung** (GELÄNDE; Rechteck, Kreis, Freiform, Pinsel; Alt kehrt um; ein Rückgängig-Schritt je Form). Es
  zählt der Startpunkt: die Form liegt eine Stufe über bzw. unter der obersten Ebene mit Boden dort (höchstens der
  gezeigten); fehlt die Ebene, wird sie angelegt („Plateau“ darüber, „Senke“ darunter) und übernimmt die
  Bodentexturen der gezeigten. Die gezeigte Ebene bleibt gezeigt. Kartendatei **Version 30**: `land` je Ebene (fehlt:
  überall Boden; Gebäude zählen als Boden), `cutouts` entfällt, Decken stehen nicht mehr in der Datei. Daraus
  berechnet: wo die Ebene offen ist (die Ebene darunter scheint abgedunkelt durch, wie bisher im Durchblick) und was
  von der Ebene darüber aufliegt (als Decke mit dem Bild der Ebene darüber, jetzt mit Schlagschatten und Kante; am
  TV zu, bis eine Spielerfigur darunter steht). Der TV-Rahmen ist unverändert (Version 22). Eine Erhebung ist
  wählbar (zuletzt, unter allem Gebauten), Punkte ziehbar, im Browser unter „Erhebungen“; Eigenschaft
  „Oberfläche“ (Textur oder ohne). In der Ebenen-Leiste: **„Ebene darunter anlegen“** – sie liegt ganz unter der
  Karte. Jede gebaute Ebene zeigt ihre erste Bodentextur überall, wo sie Boden hat (bisher nur die unterste).
  Entfernt: Werkzeuge Durchblick und Decke, „Als Höhenstufe anlegen“ an der Klippe. Leistung: die offenen Flächen
  und die Abdeckung werden nur neu berechnet, wenn sich Boden, Gebäude oder Ebenen ändern; Schatten und Kante sind
  Grafikobjekte auf der Grafikkarte (kein Worker nötig – die Flächenberechnung läuft je Form einmal wie bei Wasser
  und Material). Geprüft: Tests (Kern, Kampagne mit TV-Rahmen, Auswahl), Typprüfung, Build mit TV-Bündel-Prüfung,
  in der App (Plateau erhoben, Loch darin, Senke auf dem Erdgeschoss, Rückgängig, Ebenenwechsel). Nicht in der App
  geprüft: das TV-Fenster, Pinsel und Freiform, „Ebene darunter anlegen“ über das Menü. **Offen:** unter einer
  Erhebung ist noch keine Masse – sie deckt nur zu (Aushöhlen: DC-205; bis dahin sieht man in ein Untergeschoss
  mit dem Dächer-Schalter „Aus“ / „Durchscheinend“); Rand-Aussehen (DC-206); die Erhebung von unten wählen und
  bearbeiten (heute: auf ihrer Ebene); mehrere Ebenen tief sehen; von der Decke aus zeigt eine Ebene das zuletzt
  gespeicherte Bild der Ebene darüber.
- ◐ **DC-205 Aushöhlen** (E-113, DM 2026-12-04): Ausgehöhlt wird mit dem **Höhlenwerkzeug** – kein eigenes
  Werkzeug. (1) **Graben / Auffüllen** als sichtbarer Schalter im Werkzeug („Modus“); Alt kehrt ihn für den Moment
  um (Auffüllen ging bisher nur mit Alt). (2) **Fels unter der Ebene darüber** (`rock: "under"`, dritte Wahl neben
  „Überall“ und „Als Band“): Fels steht, wo die Ebene darüber Boden hat – unter einer Erhebung, unter dem
  Erdgeschoss für ein Untergeschoss. Wer auf einer solchen Ebene zum ersten Mal gräbt, bekommt das als Vorgabe
  (sonst wie bisher „Überall“). Außerhalb des Felsens gilt nichts als gegraben; ein Gang, der den Fels verlässt,
  endet dort **offen**: kein Randstreifen und keine Sichtwand quer über die Mündung, keine Sichtwand um die
  Erhebung herum. Abgeleitet beim Zeichnen und für die Sicht (`withBuilt`, `markCover`). Kein neues Dateiformat: der Wert kommt in Version 30 dazu (noch nicht
  ausgeliefert). (3) **Mauern in der Höhle** zeichnet man mit dem Wand- oder Gebäudewerkzeug: entlang jeder
  gezeichneten Wand ist der Felsrand jetzt ruhig statt rau, und der Randstreifen der Höhle blendet an ihr aus
  (bisher nur um Gebäude und Räume, DC-195/DC-197); Wandschatten fallen weiter nicht auf den Fels. Gebogene Wände
  zählen als gerade Stücke zwischen ihren Punkten. **Leistung:** die abgeleitete Maske wird nur neu geschrieben,
  wenn sich Maske, Boden der Ebene darüber, Gebautes oder Wände ändern, beim Graben höchstens so oft, wie es sich
  leisten lässt (wie Band und Rand). Gemessen auf 1600 × 1200 Texeln (Karte 200 × 150 Felder): Fels eintragen
  25 ms, „wo kein Fels ist“ 14 ms, Kopie 0,6 ms, Mündungen prüfen < 0,1 ms. Worker erwogen und nicht nötig (zwei
  Durchläufe über die Maske, gedrosselt); das Zeichnen bleibt im vorhandenen Höhlen-Shader, der dafür nicht
  geändert werden musste (Fels im Kanal G wie beim Band). Geprüft: Tests (Kern: `markCover`, `rockUnder`;
  Kampagne: Gang aus der Erhebung, Untergeschoss, Schalter, Wand), Typprüfung, Build mit TV-Bündel-Prüfung, in der
  App (Erhebung, Gang bis zum Rand gegraben, mit dem Schalter aufgefüllt, Dächer „Aus“). **Nachtrag (DM 2026-12-04, offene Punkte):** (a) Mit dem Höhlenwerkzeug ist, was über der Ebene liegt
  (Decke der Erhebung, Dächer), durchscheinend – man gräbt unter einer Erhebung mit Sicht; „Aus“ bleibt aus.
  (b) Unter dem Boden der Ebene darüber steht der Fels schon, bevor gegraben wurde (das Aussehen wird erst mit dem
  ersten Graben oder einer Änderung im Panel in der Ebene gespeichert): ein von Hand angelegtes Untergeschoss ist
  von Anfang an Fels. (c) Graben neben dem Fels ist kein Rückgängig-Schritt, und auch in der gespeicherten Maske
  gilt dort nichts als gegraben. (d) Von der Ebene darüber aus zeigt eine gestrichelte Linie, wo darunter gegraben
  ist (nur Kartenschmiede, nicht am TV; die Maske der Ebene darunter wird dafür einmal gelesen). (e) Gebogene
  Wände zählen für den ruhigen Rand mit ihrem Bogen (`flattenWall`). Geprüft: Tests (1152), Typprüfung, Build, in
  der App (Decke durchscheinend, Graben daneben ohne Schritt, Gang, Linie von oben endet am Rand der Erhebung).
  **Offen:** Abnahme durch den DM (Aussehen nur in Software-Grafik gesehen); TV-Fenster nicht in der App geprüft.
- ◐ **DC-206 Rand und Aufgänge** (E-113). Entscheidungen des DM (2026-12-04): Randstreifen **je Erhebung**; die
  Kante regelt die Sicht **wie eine Klippe** (je Erhebung abschaltbar); **Aufgänge** (Rampe, Treppe, Leiter – nimmt
  die zurückgestellten Treppen aus DC-201 auf) und **„Darunter frei“** kommen später als eigene Schritte.
  - ◐ **Aufgänge** (DM 2026-12-05: ein Aufgang ist ein Stück Kante, das zur Erhebung gehört): Werkzeug „Aufgang“
    (GELÄNDE, Panel „Erhebung / Vertiefung“): Klick an die Kante einer Erhebung – oder des eigenen Bodens an einer
    Vertiefung – setzt Rampe, Treppe oder Leiter (Art, Breite in Zellen); Alt+Klick nimmt ihn weg; je ein
    Rückgängig-Schritt. Neues Feld `land.ways` (`id`, `kind`, `x`, `y`, `width`) in Kartenversion 30 (noch nicht
    ausgeliefert, keine Migration). **Sicht:** Rampe und Treppe öffnen die Klippe auf ihrer Breite (`riseCliffs`);
    was man von unten hinauf sieht, gilt als oben erkundet und zeigt dort stehende Figuren; eine Leiter öffnet
    nicht. **Bewegung:** Eine Figur, die auf einem Aufgang abgesetzt wird, bekommt die Nachfrage und landet eine
    Dreiviertelzelle hinter der Kante auf der anderen Ebene (hinauf wie hinunter). In der DM-Ansicht als Marke
    („↑ Plateau“) wie Übergänge. Geprüft: 3 Tests (`lookDown.campaign.test.ts`), in der App gesetzt. **Offen:**
    Aufgänge werden nicht ins Kartenbild gezeichnet (am TV unsichtbar – vorerst ein Asset an die Stelle legen);
    nicht mit „Auswählen“ wählbar, keine Eigenschaften, im Browser nicht gelistet; wird die Erhebung umgeformt oder
    mit einer anderen verschmolzen, kann der Aufgang verloren gehen (er gilt nur, solange eine Kante seiner
    Erhebung höchstens eine Zelle entfernt ist); der Blick von oben die Rampe hinab folgt weiter der Kantenregel.
  - ✓ **Rand** (Abnahme durch den DM offen): Eine Erhebung hat in den Eigenschaften den Abschnitt „Rand“: Art
    (Klippe / Mauer / Böschung / Ohne), Textur des Streifens, Breite, „Sperrt die Sicht von unten“. Felder an
    `land` in Kartenversion 30 (noch nicht ausgeliefert): `rim`, `rimTexture`, `rimWidth`, `rimSight`. Der Streifen
    läuft innen am Umriss entlang (so liegt er auf der Erhebung, auch von der Ebene darunter aus gesehen) und folgt
    ihm, wenn sie sich ändert; gezeichnet mit der vorhandenen Materialrand-Technik (Streifen-Mesh auf der
    Grafikkarte, je Erhebung zwischengespeichert). Eine neue Erhebung beginnt als Klippe mit dem ersten
    Klippen-Streifen der Bibliothek (`paths/cliffs`), sonst mit einer Naturwand (`walls/natural` – das Grundset hat
    keine Klippen-Streifen). **Sicht:** auf der Ebene darunter sind die Kanten von Klippe und Mauer Klippen-Segmente
    (`riseCliffs`): von der Erhebung sieht man hinunter, von unten nicht hinauf; wo eine Höhle aus dem Fels unter
    der Erhebung kommt, bleibt die Kante offen. Böschung und Ohne sperren nicht. Leistung: die Segmente werden nur
    neu berechnet, wenn sich die Ebenen oder die Höhlenmaske ändern (mit Höhle in Stücken von einem halben Feld);
    kein Worker, kein neuer Shader nötig. Geprüft: Tests (Kern: `riseCliffs`, `landSurfaces`, `rimBlocks`;
    Kampagne: Kante offen an der Tunnelmündung), Typprüfung, Build mit TV-Bündel-Prüfung, in der App (neue
    Erhebung mit Streifen, gewählt, auf Mauer gestellt). Offen: von unten zeigt die Decke das zuletzt gespeicherte
    Bild der Ebene darüber (der Rand erscheint dort erst nach dem Speichern); die Böschung hat kein eigenes
    Aussehen außer der gewählten Textur; Rand-Vorgabe im Werkzeug „Erhebung“ (heute: in den Eigenschaften); Sicht
    am TV nicht in der App geprüft.
  - **Aufgänge** an einer Kante (Rampe, Treppe, Leiter): Bild plus Übergangspaar, Kante dort offen.
  - **„Darunter frei“** (Brücke, Steg, Balkon).
- ◐ **DC-208 Arbeitsebene im Editor** (E-114): Solange die Karte bearbeitet wird, liegt der Boden der Ebene darüber
  nicht mehr als Decke über der gezeigten Ebene – nur sein gestrichelter Umriss (`landAboveOutlines`); was ein
  Gebäude mit seinen Geschossen zudeckt, folgt weiter dem Dächer-Schalter. In einer Spielszene bleibt die Decke
  (DM-Sicht und TV). Damit entfällt „durchscheinend beim Höhlenwerkzeug“ (DC-205). Nach dem Zeichnen einer
  Erhebung wechselt die Ansicht zu ihrer Ebene; Einstellungen → Kartenschmiede → „Nach dem Zeichnen einer Erhebung
  zu ihrer Ebene wechseln“ (je Gerät, Vorgabe an). Leistung: keine neue Berechnung je Bild (Umrisse und gefilterte
  Abdeckung werden nur neu gebildet, wenn sich die Ebenen ändern). Geprüft: Tests, Typprüfung, Build, in der App
  (Erdgeschoss ohne Decke mit Umriss und Fels, Erhebung gezeichnet → Wechsel aufs Plateau). Offen: Abnahme durch
  den DM; mehrere Ebenen darüber zeigen nur den Umriss der nächsten.
  **Nachtrag (DM 2026-12-04, zweite Rückmeldung):** Der gestrichelte Umriss des Bodens darüber ist entfernt
  (`landAboveOutlines`); die Erhebung zeigt sich von ihrer Ebene aus als Gestein – ohne Wahl schwarz
  (vorher dunkelbraun), mit Textur ungetönt. Die Textur wählt man im Panel „Erhebung“ („Gestein“,
  `setRiseRock`); sie gilt für **alle Erhebungen der Ebene** (das Gestein ist das Höhlen-Aussehen der Ebene,
  kein neues Dateifeld), nicht je Erhebung. Karten, deren Ebene schon ein gespeichertes Höhlen-Aussehen hat,
  behalten dessen Farbe. Leistung: keine neue Arbeit (vorhandener Höhlen-Shader). Geprüft: Tests, in der App
  (Erdgeschoss mit Erhebungen: schwarz, kein Rahmen, Auswahl im Panel). Offen: Gestein je Erhebung, falls
  gewünscht.
  **Nachtrag 3 (DM 2026-12-04):** Eine Erhebung wird **auf der Ebene bearbeitet, auf der sie steht** (im
  Erdgeschoss gezeichnet → im Erdgeschoss auswählen, Punkte ziehen, verschieben, löschen, Eigenschaften), nicht
  mehr auf der Ebene, deren Boden sie ist (`risesOf` / `withRises`: Auswahl, Browser „Erhebungen“,
  Mehrfachauswahl und Name/versteckt/gesperrt greifen auf den Boden der Ebene darüber). Der Browser listet sie
  unter der Ebene, auf der sie steht. Die Einstellung „nach dem Zeichnen zur Ebene der Erhebung wechseln“ ist
  jetzt in der Vorgabe **aus** (man bleibt, wo man zeichnet). Kein neues Dateiformat. Folge: von einer Senke
  aus gesehen ist der Boden der Ebene darüber die „Erhebung“ ringsum und dort wählbar. Geprüft: Tests, in der
  App (Erhebung im Erdgeschoss angeklickt: Griffe und Eigenschaften).
  **Nachtrag 4 (DM 2026-12-04):** (1) **Vertiefung einzeln wählbar:** Auf der Ebene, auf der sie gezeichnet
  wurde, ist jede Vertiefung ein eigenes Objekt (verschieben, Punkte ziehen, „Vertiefung füllen“; Browser
  „Vertiefung n“). Sie wird nicht gespeichert, sondern aus dem Boden der Ebene abgeleitet (`risesOf`: im Boden
  „über die ganze Karte“ alles, was fehlt – auch eine Kerbe am Kartenrand –, in einer Erhebung ihre Löcher; Id
  `pit~…`). Der Boden einer Ebene über die ganze Karte gilt nicht mehr als Erhebung und ist von unten nicht
  mehr wählbar. Name / versteckt / gesperrt gibt es für Vertiefungen nicht. (2) **Klippenband vertauscht:** Der
  Randstreifen lief mit der Zeichenrichtung des Umrisses; jetzt läuft er immer gleich herum (das Material links,
  die Oberkante des Streifenbilds zeigt in die Erhebung) – gilt für alle Material-Randstreifen
  (`materialEdgeRings`). Geprüft: Tests, Vertiefung in der App gewählt. Das Klippenband selbst nicht in der App
  angesehen (das Grundset hat keinen Klippenstreifen).
  **Nachtrag 5 (DM 2026-12-04, freigegeben: neue Dateifelder, Umbau der Höhlen-Ebene):**
  (1) **Eigenes Aussehen je Erhebung**, unabhängig von der Höhle darin: Felstextur, Felsfarbe, Rand (Streifen,
  Breite), Rauheit des Umrisses, Schatten nach außen, Saum (dunkler zum Umriss) – im Panel „Erhebung“ schon
  beim Zeichnen (gilt für die nächste Erhebung) und in den Eigenschaften einer gewählten. Neue optionale Felder
  je Erhebung in Kartendatei Version 30 (`rockTexture`, `rockColor`, `roughness`, `shadow`, `darken`). Eine
  Erhebung ohne diese Felder nimmt das Höhlen-Aussehen der Ebene (wie bisher). Die Höhle behält Boden, Rand,
  Rauheit und Schatten ihrer gegrabenen Kante. Eine **Vertiefung** übernimmt das Aussehen des Bodens, in den sie
  geschnitten ist (DM). Das frühere Feld „Gestein“ für die ganze Ebene im Erhebungs-Panel entfällt.
  **Renderer:** die Höhlen-Ebene zeichnet den Fels je Aussehen als eigenen Teil (`CaveLook.more`, je Teil eine
  Maske mit dem Fels nur dieser Erhebungen); der Shader trennt die Rauheit des Fels-Umrisses von der der
  gegrabenen Kante und kennt Schatten nach außen und Saum (8 zusätzliche Abtastungen je Pixel nur, wenn einer
  davon gesetzt ist). Erhebungen gleichen Aussehens teilen sich einen Teil; bei nur einem Aussehen bleibt alles
  wie vorher (keine zweite Maske). Im Kartenbild ist der Fels weiter schwarz, Umriss und Schatten je Erhebung
  gehen ein. **Leistung:** eine Teil-Maske kostet auf einer Karte mit 200 × 200 Feldern 32 ms (gemessen, CPU),
  auf üblichen Karten unter 1 ms; sie wird nur neu geschrieben, wenn Maske oder Erhebungen sich ändern, beim
  Graben so oft es sich leisten lässt (wie die gezeichnete Maske). Worker erwogen: nicht nötig, solange nur bei
  mehreren Aussehen und großen Karten spürbar; `npm run bench` nicht neu gemessen (der TV zeichnet das
  Kartenbild, nicht die Höhlen-Ebene). Geprüft: Tests, in der App (neue Erhebung neben alten: zwei Teile, ohne
  Naht; Eigenschaften). Nicht geprüft: Texturen und Regler von Hand, echte Grafikkarte.
  (2) **Ebenen darunter werden nicht mehr abgedunkelt** (DM): `shade` ist 0; der Schatten der Kante bleibt.
  Offen: eigenes Aussehen je Vertiefung (bräuchte gespeicherte Vertiefungen).
  **Nachtrag 6 (DM 2026-12-04, „noch nicht so, wie ich es mir vorstelle“):**
  (1) **Ein Umriss für alles:** Der raue Umriss einer Erhebung oder Vertiefung wird einmal als Geometrie
  ausgerechnet (`core/roughLand.ts`, `roughOutline` in `core/caveEdge.ts`: dasselbe Rauschen wie der
  Höhlen-Shader, auf der CPU nachgezogen) und gilt überall: Fels auf der Ebene, auf der sie steht (Shader),
  Ausschnitte und Kantenschatten (`openLook`), Oberfläche und Randstreifen auf der eigenen Ebene, Decken (DM-Ansicht
  und TV; der TV bekommt die fertigen Flächen, der Kern der Projektion bleibt ohne DM-Code). Die Datei behält den
  glatten Umriss (der wird bearbeitet, die Sicht folgt ihm weiter). Eine Erhebung ohne eigene Rauheit ist 0,3 rau
  (nicht mehr die Rauheit der Höhle). Am Kartenrand ist der Umriss glatt und liegt genau auf dem Rand.
  (2) **Randstreifen auch auf der Ebene, auf der die Erhebung steht** (`riseEdges`): derselbe Streifen am selben
  rauen Umriss, auf dem Fels; die Füllung gehört weiter der Ebene darüber.
  (3) **Live-Zeichnen ohne gelbe Maske:** Erhebung und Vertiefung zeigen sich beim Zeichnen so, wie sie werden
  (`previewStep` → `showStepDraft`): nur die Ansicht, nichts davon wird gespeichert, rückgängig gemacht oder an den
  TV geschickt; neu gerechnet nur, wenn sich die Form ändert, und höchstens so oft, wie es sich leisten lässt
  (dreifache Kosten als Pause).
  (4) **Vertiefung auf einer Erhebung angesetzt** (auf der Ebene, auf der sie steht): nimmt aus der Erhebung
  heraus, statt eine Senke unter ihr zu graben – die Höhle darunter zeigt sich. Neben der Erhebung angesetzt wie
  bisher. Das Erhebungs-Werkzeug bleibt („von der Ebene, die man sieht, eine Stufe höher“).
  (5) Nach dem Zeichnen bleibt die Ansicht standardmäßig auf der Ebene (Einstellung „folgen“ ist aus).
  **Leistung (gemessen, CPU, Karte 200 × 200 Felder):** rauer Umriss einer Erhebung 10 × 10 Felder 10 ms, 40 × 40
  Felder 18 ms; Boden über die ganze Karte mit Senke 384 ms → 9 ms, weil nur die Senken gerechnet werden (Karte
  minus raue Senken ergibt denselben Umriss). Je Stück einmal, bis es sich ändert (WeakMap je Stück, Ebenen
  behalten ihre Identität). Worker erwogen: bei 10–20 ms je geändertem Stück nicht nötig; Shader erwogen: der Fels
  bleibt im Shader, die Geometrie braucht es für Streifen, Ausschnitte und Decken. `npm run bench` nicht neu
  gemessen (TV-Renderer unverändert). Geprüft: Tests, Build, in der App (Erhebung live gezeichnet, Streifen auf EG
  und OG am selben rauen Umriss, Senke im Plateau, Vertiefung auf Erhebung mit Höhle). Nicht geprüft: TV-Fenster,
  große Karte in der App.
  **Nachtrag 7 (DM 2026-12-05):**
  (1) **Kein Randstreifen über dem Höhleneingang:** Auf der Ebene, auf der die Erhebung steht, setzt ihr Streifen
  aus, wo unter ihm gegraben ist (`edgeSkipsDug`, geprüft alle Viertelfelder an der Maske der Höhle); er folgt
  dem Graben. Auf der Erhebung selbst läuft er durch (die Kante liegt über dem Eingang).
  (2) **Keine Grasreste am Rand:** Die Mittellinie des Streifens wird geglättet, am rauen Umriss blieb dazwischen
  Boden frei. Der Streifen der Erhebung reicht jetzt ein Drittel seiner Breite über den Umriss hinaus
  (`edgeReach`); auf der eigenen Ebene schneidet der Ausschnitt das ab, darunter liegt es am Fuß des Felsens.
  Beides sind Angaben nur für das Zeichnen (`DrawnMaterial`), nichts davon steht in einer Datei.
  (3) **Einstellung „Höhlen der Ebene darunter als gestrichelten Umriss zeigen“** (Gerät, an).
  (4) **Kartenbilder der Nachbarebenen** (Entscheidung DM: im Hintergrund neu malen): Ändert sich der Boden
  irgendeiner Ebene, werden nach dem Speichern auch die Bilder der Ebene darunter und darüber gemalt
  (`saveNeighbourPictures`) – jede nur, wenn sich ihr Inhalt geändert hat. Dazu wird die Nachbarebene kurz als
  gezeigte Ebene gelesen (`asStorey`: die Ansicht bleibt, es wird nichts geändert), ihr Boden und ihre Höhle bei
  Bedarf geladen. Der Maler hält jetzt bis zu drei Bilder vor (gezeigte Ebene und Nachbarn, `KEPT_PICTURES`),
  damit auch dort nur die geänderten Kacheln gemalt werden; das erste Bild einer Nachbarebene je Sitzung wird ganz
  gemalt. Wartet die Karte des TV auf „Auf den TV“ (E-30), warten auch die Nachbarbilder. **Leistung:** kein
  zusätzliches Malen, solange sich kein Boden ändert (Vergleich der Böden als Text je Speichern); Speicher: bis zu
  drei Bilder in Kartenbild-Größe. Nicht auf einer großen Karte gemessen. Geprüft in der App: Vertiefung auf dem
  Plateau gezeichnet, gespeichert – darunter zeigt sich der Boden statt des alten Felsens; Streifen offen am
  Höhleneingang.
  **Nachtrag 8 (DM 2026-12-05):**
  (1) **Schatten der Kante am rauen Umriss:** Die Schattenbänder (`rimBands`) werden mit runden statt spitzen
  Ecken nach innen versetzt (`growAreas(…, round)`): am gezackten Umriss warfen spitze Ecken Zacken und Lücken.
  Im Bild des DM nicht exakt nachgestellt (Testkarte ohne starke Zacken) – Abnahme durch den DM.
  (2) **Höhlenrand an Mauern** (ändert DC-197): Der Randstreifen blendet an einer Mauer nicht mehr aus, sondern
  läuft bis an die Mauer (so weit, wie die ruhige Zone um Gebautes reicht) und endet dort hart
  (`withoutCalm(…, reach)`). Am offenen Ausgang eines Gangs aus dem Fels blendet er weiter aus (DC-205).
  (3) **Der TV folgt niemandem mehr** (ändert E-112 / DC-202; DM: „der DM entscheidet, was gezeigt wird“): Die
  TV-Ebene je Szene setzt der DM mit dem Bildschirm-Knopf einer Ebene. Ohne Wahl zeigt der TV das Erdgeschoss
  (gibt es keine Ebene `eg`, die unterste; `tvStartStorey`). Der Schalter „TV folgt der Gruppe“ entfällt. Kein
  neues Dateifeld: `tvStorey` fehlt wie bisher, wenn nichts gewählt ist – bedeutet jetzt Erdgeschoss.
  **Nachtrag 9 (DM 2026-12-05):** Der Schatten der Kante wird nicht mehr aus versetzten Flächen gebaut, sondern
  als Linien mit runden Ecken in eine Textur gezeichnet und multipliziert aufgelegt (`shadeOf` in `renderer.ts`,
  auf der Grafikkarte); `rimBands` und die runde Variante von `growAreas` sind entfallen. In der App geprüft
  (Testkarte); die Karte des DM mit starken Zacken: Abnahme durch den DM.
- ◐ **DC-211 Nebel und Sicht über Ebenen** (DM 2026-12-05, Konzept §12):
  (1) **Unten Erkundetes gilt oben:** Wo eine Ebene offen ist, zählt der Nebel der Ebenen darunter mit
  (aufgedeckt bleibt aufgedeckt, Erinnerung bleibt Erinnerung), durch mehrere Ebenen. Beim Anzeigen gerechnet
  (`fogWithBelow`, `fogShown`), für DM-Ansicht und TV gleich; kein neues Dateifeld, jede Ebene behält ihren Nebel.
  (2) **Blick von oben nach unten:** Eine Figur auf höherem Boden sieht hinunter, aber die Kante verdeckt den Fuß
  der Klippe – je näher an der Kante, desto näher am Fuß sieht sie; innerhalb einer halben Zelle senkrecht hinab
  (`sightOverEdges`: verdeckt ist hinter jedem Kantenstück ein Streifen von (Tiefe ÷ Augenhöhe 5 ft) × Abstand zur
  Kante; bei 10 ft also das Doppelte des Abstands). Gilt auch für Vertiefungen vom Erdgeschoss aus. Was sie unten
  sieht, wird beim Absetzen im Nebel der unteren Ebenen gemerkt (`rememberBelow`).
  (3) **Figuren auf dem Plateau von unten:** Der TV zeigt Figuren der Ebenen darüber, die dort auf freiem Boden
  stehen (nicht im Gebäude, nicht unter noch höherem Boden): eigene Spielerfiguren immer, andere nur, wenn eine
  Spielerfigur der TV-Ebene sie über die Kante sieht (dieselbe Sichtlinie umgekehrt: bei 10 ft so weit hinter der
  Kante, wie der Betrachter vor ihr steht, plus halbe Zelle), bis zur Kante sieht und oben keine Mauer dazwischen
  steht. Versteckte Figuren gehen nie zum TV. Dafür hat das TV-Bild ein neues Feld `above` je Figur (gezeichnet
  über den Decken) – `FRAME_VERSION` 24; kein Dateiformat.
  (4) **Erinnerungsnebel für Decken:** Von unten gezeigter höherer Boden zeigt Aufgedecktes hell, nur Erinnertes
  abgedunkelt; Unerkundetes weiterhin nicht (Plateaus erst, wenn oben jemand war).
  (5) **In der Aushöhlung** (DM 2026-12-05): Steht eine Figur dort, wo die gezeigte Ebene offen ist (unten in einer
  Aushöhlung oder Vertiefung), sind die Kanten ringsum Klippen über ihr – sie sieht die Aushöhlung, nichts darüber
  hinaus (`sightInTheOpen`: Sichtpolygon gegen die Kanten des Bodens). In der App mit der Testfigur geprüft.
  (6) **Über der Karte:** Das Schild des Arbeitsbereichs unten links entfällt (nur noch Zustände: Startzustand,
  Nebel ausgeblendet); der Hinweis oben links lässt sich auf einen Knopf einklappen (je Gerät gemerkt,
  `dc.hintFolded`). In der App geprüft; `ui-design`-Skill angepasst.
  (7) **Von Hand Aufgedecktes gilt nur auf seiner Ebene** (DM 2026-12-05, ändert (1)): Nach oben zählt nur, was
  Figuren unten erkundet haben (Erinnerung); was der DM mit den Nebel-Werkzeugen aufdeckt, gilt weder nach oben
  noch nach unten.
  (8) **Häuser unten, von oben gesehen:** Ein Haus auf einer Ebene darunter zeigt sein Dach (auf die offene Fläche
  beschnitten, `roofsBelow`), geschlossen wie auf seiner eigenen Ebene; Figuren, Assets und Türen unter einem
  geschlossenen Dach gehen nicht zum TV, und das Innere wird von oben nicht erkundet. Vorher sah man von oben in
  die Räume.
  (9) **Erkunden auf nicht gezeigten Ebenen:** Eine Spielerfigur, die auf eine andere Ebene gesetzt wird (Übergang,
  Sturz), sieht sich dort sofort um (`lookAroundOn`); für den TV sehen Spielerfiguren auf Ebenen darüber live: wen
  sie oben sehen, zeigt der TV, und ihre Sicht liegt hell auf den Decken (`seenOnStorey`, je Ebene einmal
  gerechnet, solange sich nichts ändert).
  (10) **Figur über der Kante:** Wird eine Figur dort abgesetzt, wo die gezeigte Ebene keinen Boden hat, fragt die
  App einmal: „… steht über der Kante – hinunter nach … (n ft tiefer)?“ Ja setzt sie an derselben Stelle auf die
  Ebene, deren Boden dort liegt; Nein lässt sie stehen und fragt nicht erneut, bis sie wieder auf Boden stand.
  (11) **Sturzschaden:** Geht eine Figur über die Kante hinunter, würfelt die App 1W6 je 10 ft (höchstens 20W6,
  Regeln 2024) und schreibt das Ergebnis ins Log; abgezogen wird nichts – das macht der DM.
  (12) **Figuren unter der TV-Ebene sehen live:** Was Spielerfiguren auf den Ebenen darunter sehen, gilt auf dem
  TV dort, wo man zu ihnen hinuntersieht (`withSightBelow`).
  (13) **Licht über Ebenen** (dunkle Karte): Ein Licht auf höherem Boden beleuchtet unten nur, was die Kante nicht
  verdeckt (dieselbe Regel wie für die Sicht, `VisionExtras.shade`); von der Ebene darunter aus fällt das Licht
  der Ebene direkt darüber dort ein, wo diese offen ist (`VisionExtras.more`) – für Sicht, DM-Ansicht und TV. Die
  Lichter der oberen Ebene werden nur neu gerechnet, wenn sich Karte oder Szene ändern, nicht je Schritt.
  **Leistung:** Der Blick über die Kante ist Geometrie je Betrachter und Schritt (zwei Schnitte mit Clipper), kein
  Pixel-Problem → kein Shader; ein Worker lohnt bei der gemessenen Dauer nicht (Sicht läuft ohnehin gedrosselt).
  Gemessen: Plateau mit 355 Punkten auf 120 × 120 Zellen, Sicht über die ganze Karte: 6,4–6,9 ms je Schritt
  (Median); unbewegte Betrachter und der Nebel von unten werden nicht neu gerechnet (Zwischenspeicher nach
  Objekt-Identität).
  **Geprüft:** 28 neue Tests (`lookDown.test.ts`, `lookDown.campaign.test.ts`), alle 1196 grün, Build und
  TV-Bundle-Prüfung grün; in der App mit der Testfigur auf dem Plateau (dunkler Streifen hinter der Kante).
  (14) **Feuer unten, von oben gesehen** (DM 2026-12-05, dunkle Karte): Die Lichter der Ebenen darunter zählen für
  die Sicht dort, wo man hinuntersieht (`VisionExtras.below`, je Ebene auf die offene Fläche geschnitten und nur
  neu gerechnet, wenn sich Karte oder Szene ändern). Sie sind keine Lichter der gezeigten Ebene: der DM sieht sie
  über `state.lightsBelow`, der TV wie bisher mit der Ebene darunter.
  (15) **DM-Ansicht im Spiel:** Der Boden der Ebenen darüber zeigt sich wie am TV nur, wo dort erkundet ist (nur
  gemerkt: dunkler) – ganz, wenn der DM seinen Nebel ausblendet. Die Figuren der anderen Ebenen sind blass zu
  sehen (`figuresElsewhere`), die höheren über den Decken; bewegt werden sie auf ihrer Ebene.
  (16) **Ruckeln beim Ziehen im Spiel behoben:** Die Statusleiste zählte „Erkundet %" bei jedem Schritt neu
  (1600 Punkte gegen alle Nebelflächen, die unterwegs mit jedem Schritt mehr werden); bei der Testfigur nicht,
  weil sich der Nebel der Karte dort nicht ändert. Jetzt nur noch bei einer echten Änderung (Absetzen).
  Gemessen in der App (Testkarte 2100 × 1400, 40 Schritte): 43 ms → 2,5 ms Rechenzeit je Schritt für die Anzeige;
  die Grafikarbeit je Schritt (zwei Nebelmasken) ist bei Testfigur und Spielfigur gleich. Worker/Shader: nicht
  nötig – die Arbeit entfällt ganz.
  **Geprüft (14)–(16):** 3 neue Tests, alle 1199 grün, Build und TV-Bundle-Prüfung grün; in der App im Spiel
  angesehen (Figur in der Mulde, Plateau verdeckt, Figur oben blass).
  **Offen:** TV-Fenster in der echten App nicht angesehen (Figuren über Decken, Dächer unten, Nachfrage an der
  Kante nur per Test); am TV leuchtet nur das Licht der Ebene direkt darunter, tiefere nicht; in Höhlenlöchern
  (ohne Gelände-Kante) zählt ein Feuer unten noch nicht für die Sicht; blasse Figuren anderer Ebenen lassen sich
  nicht anklicken; Kanten von
  Zwischenebenen verdecken beim Blick über mehrere Ebenen nicht zusätzlich; bei dunkler Karte wird das Licht oben
  für Regel 3 nicht geprüft.
- ◐ **DC-209 Draufsicht am TV** (E-114): Der TV zeigt die vom DM gewählte Ebene (er folgt der Gruppe nicht mehr,
  DC-208 Nachtrag 8) und die Ebene darunter in
  offenen Flächen. Neu: über der TV-Ebene liegen die Böden **aller** Ebenen darüber als Decken (`massAbove`), jede
  mit dem Bild ihrer eigenen Ebene, die höhere über der tieferen (bisher nur die nächste Ebene). **Erkunden:**
  muss die Karte erkundet werden, zeigt eine Decke nur, was auf ihrer eigenen Ebene erkundet ist (aufgedeckt oder
  gemerkt) – höheres Gelände bleibt verdeckt, bis jemand dort war; ist die TV-Ebene ganz aufgedeckt, zeigt es sich
  ganz. (Bisher erschien ein Plateau ganz, sobald man seinen Rand gesehen hatte.) Die Decken brauchen kein
  neues Feld im TV-Rahmen (sie sind weiter Dächer mit Bild). Leistung: die Flächenberechnung je Decke wird nur wiederholt,
  wenn sich Boden, Nebel der Ebene, Hohlräume oder die Stellung der Spielerfiguren darunter ändern; das Stapeln
  der Bilder macht die Grafikkarte (vorhandene Dachebene); kein Worker nötig. Geprüft: Tests (Kern), Typprüfung,
  Build mit TV-Bündel-Prüfung. **Nicht in der App geprüft** (TV-Fenster). **Nach unten über mehrere
  Ebenen** (DM 2026-12-04, offene Mine): Der TV bekommt außer der Ebene darunter jede weitere Ebene, zu der man
  durch **alle** Ebenen darüber hinuntersieht (`storeysUnder`: Schnitt der offenen Flächen – Ausschnitte im Boden
  und, ohne eigenes Kartenbild, die Löcher im Gebauten –, je Ebene nur neu berechnet, wenn sich etwas ändert; die
  Kette endet an der ersten Ebene, die dort geschlossen ist). Jede Ebene wird in ihren Ausschnitten nicht
  gezeichnet, darunter liegt die nächste, je Stufe um ihre Tiefe abgedunkelt mit Randschatten (die Abdunklung
  summiert sich nach unten). Von den tieferen Ebenen gehen Bilder, Assets, Türbilder und Figuren mit – Assets und
  Figuren nur dort, wo man bis zu ihnen hinuntersieht, Figuren nur aktuell gesehen; über allem liegt wie bisher der
  Nebel der TV-Ebene (nur Erkundetes zeigt sich). Das Licht tieferer Ebenen als der nächsten geht noch nicht mit.
  **TV-Rahmen Version 23** (`map.below.cutouts`, `map.below.under`). Die DM-Ansicht (Editor und Spielszene)
  zeichnet dieselbe Kette über die Ausschnitte im Boden. Leistung: gestapelt und maskiert wird auf der
  Grafikkarte (vorhandene Ebene „darunter“, Masken je Ebene), nichts davon je Bild; die Flächenschnitte laufen nur
  bei Änderungen, kein Worker nötig; `npm run bench` nicht neu gemessen (der Pfad je Bild ist unverändert).
  Geprüft: Tests (Kern `holes.test.ts`, Kampagne `shaft.campaign.test.ts`), Typprüfung, Build mit
  TV-Bündel-Prüfung, DM-Ansicht in der App (Karte mit drei Ebenen und Schacht, verschachtelte Masken zeichnen
  richtig). **Entfällt** (DM 2026-12-04): eigene Darstellung für eine geteilte Gruppe über Ebenen – der DM wählt
  die TV-Ebene. **Offen:** die DM-Sicht der Spielszene zeigt weiter nur die nächste Ebene darüber; Licht aus mehr
  als einer Ebene Tiefe; Abnahme am TV.
- ◐ **DC-210 Örtliches Öffnen über Höhlen** (E-114): Steht eine Spielerfigur unter dem Boden einer Ebene darüber
  in einem Hohlraum der TV-Ebene (ein zusammenhängendes Stück ihrer Höhle, `caveHollowsOf`), öffnen sich die
  Decken nur über diesem Stück (plus ein halbes Feld), über alle Ebenen, die über ihr liegen; der Rest der
  Oberwelt bleibt abgedunkelt stehen – soweit erkundet, siehe DC-209. Tritt sie heraus, schließt es sich. Steht
  sie unter einer Decke in keinem bekannten Hohlraum, öffnet sich die Decke ganz (wie ein Dach); „von Hand
  offen / zu“ in der Szene gilt weiter. Schlägt die Flächenberechnung fehl, wird weniger gezeigt, nie mehr.
  Geprüft: Tests (Kern). **Nicht in der App geprüft** (TV-Fenster). Offen: Abnahme durch den DM am TV; in der
  DM-Sicht der Spielszene öffnet sich die Decke weiter ganz.
- **DC-207 Gebäudegeschosse auf dem Stufenmodell** (E-113): Geschosse als Boden der Ebene darüber mit freiem Raum
  darunter.
- **DC-062 Zaubereffekte animiert, dauerhafte Effekte mit Konzentration** (SPEC §7).

### 3.7 Oberfläche

- **DC-070 Befehls-Panels** für Werkzeuge mit Optionen (OK/Abbrechen), Objekt-Einstellungen aus dem Browser
  (T-252, T-254, T-257); Zeichnen und Spielen bleiben direkt auf der Karte (E-6).
- **DC-071 Einstellungsdialog** mit Kategorien (Darstellung, Sprache, Nebel & Animation, Wurzelordner,
  Tisch mit Standard-Einheit, Panels) (T-155).
- **DC-072 Benannte Layouts** je Arbeitsbereich (T-172c).
- **DC-073 Oberflächengröße 90–125 %** (T-162).
- **DC-074 Browser als Objektbaum des offenen Dokuments** (T-173).
- **DC-075 Einheitliche Fachbegriffe** in beiden Sprachen („Bereich“ statt „Zone“ usw.).
- **DC-076 Befehle anheften, eigene Tastenkürzel** (T-256).

### 3.8 Spätere Stufen

- **DC-080 Begleit-Webseite** für Spieler und DM per QR-Code, ausgeliefert vom Rechner im WLAN, nur projizierte
  Daten, Pairing mit Einmal-Schlüssel und Sicherheitsprüfung (ADR-0007, T-151, E-13).
- **DC-081 Szenenentwürfe aus Markdown-Notizen** (Front Matter, jeder Editor) (T-150, E-14).
- **DC-082 Licht-Hardware**: Home Assistant, WLED, Hue, Govee/Nanoleaf; Zonen mit Rollen, Szenenlicht, Effekte,
  Ambilight, Fotosensibilitäts-Modus (SPEC §10, E-15).
- **DC-083 Kamera-Erkennung** der Miniaturen mit ArUco (SPEC §5.1, E-15).
- **DC-084 Zufallsgeneratoren, Kalender, Wetter, Session-Log mit Rückblick** (T-186, T-188, T-218–221);
  Gegenstände nur als Handouts (E-20).
- **DC-085 Musik-Playlists und Mixer** im Soundboard ergänzen (T-187); Tabletop-Audio-Import.

### 3.9 Prozedurale Kartenschmiede (E-46 – E-77)

**Ruht (E-99):** Der Code dieses Abschnitts ist von `main` entfernt und liegt in `archive/kartenschmiede-v1`.

Plan: `docs/KARTENSCHMIEDE-PROZEDURAL.md` (Teil A gilt vorrangig, Roadmap A.11). Je Phase ein Branch. Mit DC-121 und
DC-122 fallen gezeichnete Mauern, Klippen, Wasser, Böden, Räume und der Generator weg (E-57); bis Phase 2 hat die
Kartenschmiede keine Bauwerkzeuge.

**Vorab (DM):** Archiv-Export aller Kampagnen (E-57 löscht die alten Bau-Felder ohne Sicherung), bevor die App auf dem
Branch mit dem echten Wurzelordner startet. Die Bench-Basis mit alter gezeichneter Karte entfällt (E-81).

Branch: `feature/procedural-forge-phase-0`.

**Phase 0 – Fundament**

- ✓ **DC-121 Karte v14 und Migration** (E-55, E-57): neue optionale Felder (Plan A.6); Migration v13→v14 entfernt
  `masonry`, `masonryDoors`, `cliffs`, `waters`, `floors`, `rooms`, auch in Szenen-Zeichnungen; Rundreise-Test in
  `format.test.ts`; Standard-Geländebiom aus `fogBiome` (O-A7).
  Erledigt: `core/build/intent.ts` mit den Schemas aller v14-Felder (E-79) – `terrain` (Stufenhöhe, Biom-Palette mit
  höchstens 4 Biomen, Stapel `map` bzw. Stockwerk-id mit Blöcken `{ v, data }` und Patches je Ebene `{ v, data,
  mask }`, Block-Schlüssel `<bx>_<by>` vorzeichenbehaftet, Base64 geprüft), `wallLines` (Stile stone, brick, wood,
  palisade, fence, drystone, hedge), `openings` (door, double-door, portcullis, window, arrow-slit, archway, breach;
  `secret` nur bei Türen; `hinge`, `opensTo`, `material`; ohne `wall` in der Fels-Kante), `paths` (Bézier, Anfasser
  relativ zum Knoten, Breite je Knoten), `crossings` (`auto` oder fester Typ; `path` statt `origin`/`lock` der
  Skizze), `waterSources`, `prefabs` (Vierteldrehungen), `derived` (Schlüssel klein, `:` `.` `~` erlaubt), `mood`,
  `undergrounds` (Eingänge mit id und `secret`, `confirm`, `leaveOff`). Karte v14 / Szene v13; Migration nach E-57
  und E-80; Szenen-Zeichnungen haben `paths` und blenden auch abgeleitete Schlüssel aus. Die Laufzeit trägt die
  Felder unverändert (`MapInfo.intent`, `Scene.ownPaths`, alle Stockwerke), damit Speichern nichts verliert; nichts
  davon geht an den TV. `defaultTerrainBiome` nach E-78. Karte duplizieren: „nur die Karte“ behält die Absicht nur
  bei gezeichneten Karten (ohne Ebenen und Stockwerke, Stimmung immer), „mit allem“ vergibt neue IDs und zieht
  Verweise nach (Öffnung → Wandlinie, Übergang → Weg, Untergrund → Stockwerk, Rasterstapel → Stockwerk, Patches →
  Ebene). Tests: `intent.test.ts`, `format.test.ts`, `mapCopy.test.ts`. Keine sichtbare Änderung; die App wurde
  wegen E-81 nicht mit dem echten Wurzelordner gestartet. Bis DC-122 bleiben die alten Felder im Schema (leer).
  Nach dem Review: die ausgemusterten Felder fallen bei **jedem** Lesen weg, nicht nur bei der Migration – eine
  v14-Datei, die vor DC-122 noch `masonry: []` usw. bekam, behält sie nie als unbekannte Felder; Block-Schlüssel
  nur in einer Schreibweise, Biom-Palette ohne Doppelte, Prefab-Pfad nur `library/<name>.prefab.json`; Kopieren
  kennt alle IDs der Karte (auch der Absicht), neue IDs wiederholen keine; Test, dass der TV-Frame mit und ohne
  Absicht gleich ist. Offen für spätere Tasks: `keepUnknown` geht nicht in Records (unbekannte Felder in Blöcken
  und `derived` gehen beim Schreiben verloren) und `intentOf` kopiert die ganze Absicht je Ansicht – beides mit
  DC-123 (geteilte Blöcke); abgeleitete Schlüssel mit Element-IDs müssten beim Kopieren mitgehen (Schlüssel-Schema
  in DC-131).
- ✓ **DC-122 Alten Bau- und Mal-Code entfernen** (E-57, Plan A.3): Module, Ribbon-Knöpfe, Generator-Dialoge,
  i18n-Schlüssel; Tests, Typecheck und Build grün.
  Erledigt nach E-82: entfernt sind `core/build/{masonry,cliffs,water,floors,rooms,rock,generate,sight,sceneDrawing,
  playerDrawing,dirty}.ts` samt Tests, `render/{cliffsPaint,waterPaint,detailsPaint,drawnMap}.ts`,
  `render/pixi/water-layer.ts`, `app/build.ts`, `app/GenerateMapDialog.tsx`, `panels/BuildCommandPanel.tsx`, der
  Tab „Bauen“, Bau-Eigenschaften, Bau-Overlay und Geröll-Markierung im DM-Fenster, 158 Texte (en/de), die
  Generator-Styles. Schema: Karte und Szene kennen die alten Felder nicht mehr; `readDocument` wirft sie bei jedem
  Lesen weg (E-80), sie kommen also auch über `keepUnknown` nie zurück – in der echten App geprüft: eine v13-Karte
  mit Mauern, Raum und Tür wird nach einer Änderung als v14 ohne ein altes Feld geschrieben, Ursprung, Lichtrichtung
  und normale Wände bleiben. Renderer: Overlay über Bildkarten, Decals, bewegtes Wasser und kachelweise gemalte
  Karten entfallen; neu ist eine **leere Fläche** (`BlankArea`) für gezeichnete Karten – Nebel, Raster und Licht
  haben ihren Platz, ohne eine Textur anzulegen. TV-Frame Version 6: statt `drawn` nur `drawnOrigin` (wo die Fläche
  einer gezeichneten Karte beginnt). Sichtwände sind bis DC-129 nur die Wände der Karte (und Asset-Türen); die
  Stockwerk-Grundfläche ist bis dahin nur die von Hand gezeichnete. Katalog: gezeichnete Karten zeigen das
  Mauer-Symbol, bis DC-128 die Vorschau malt. Bundles kleiner (DM 575 → 500 kB, TV 831 → 739 kB). Geprüft: 699
  Tests, Typecheck, Build, Tisch-Bundle-Prüfung; in der App (eigenes Profil, Test-Wurzelordner): Menüband ohne
  „Bauen“, Katalog ohne „Karte generieren“, alte gezeichnete Karte öffnet. Nicht geprüft: das Bild einer
  gezeichneten Karte im DM-Fenster und auf dem TV – das App-Fenster lag verdeckt im Hintergrund, WebGL zeichnete
  dort nicht; offen für den DM nach dem Archiv-Export (leere dunkle Fläche mit Raster erwartet).
  Im Eigenschaften-Panel fehlen bis zur neuen Oberfläche Lichtrichtung und „Wasser bewegt sich“ (`lightAngle` und
  `waterAnimated` bleiben in der Datei, E-80; wieder bedienbar mit DC-128/DC-130/DC-134). Neue Element-IDs
  (`freshId`) meiden jetzt auch die IDs der Absicht und eigene Wege der Szene. Nach dem Review: Tests für den Wechsel
  Bildkarte ↔ gezeichnete Fläche (fail-closed), veraltete Kommentare, ungenutztes Symbol und Text entfernt.
- ✓ **DC-123 Raster-Blöcke** (E-55, E-56): Blockspeicher, Codec (Lauflänge + Deflate + Base64), Patches je Ebene,
  Historie mit geteilten Blöcken, Rettungskopie in IndexedDB; Größenmessung (O-A1).
  Erledigt nach E-83/E-84: `core/build/terrain/` – `block.ts` (32 × 32 Felder, 128 × 128 Stützpunkte, je Kanal eine
  Ebene: Stufe int8, Feinhöhe int16 in 1/16 ft, Böschung, Fels, Felsstil, Wasser, zwei Bodenklassen mit Gewicht,
  Dichte Pflanzen/Geröll mit 128 = normal; je Feld vier Biomgewichte; Blöcke ändern sich nie, eine Änderung kopiert
  nur ihre Ebene; Patches je Ebene mit Maske je Kanalgruppe, in Ebenen-Reihenfolge übereinandergelegt),
  `rle.ts` (PackBits), `codec.ts` (Ebenen → PackBits → Deflate per `CompressionStream` mit Prüfsumme → Base64;
  strenge Längenprüfung, eine kaputte Datei wird ganz abgelehnt), `state.ts` (Rasterzustand je Stapel, Ändern über
  Blockgrenzen auch ins Negative, unveränderte Stapel/Blöcke/Ebenen werden geteilt; kodiert beim Speichern nur
  Blöcke, die es noch nicht kennt). Rettungskopien liegen in IndexedDB (eine einmalige Übernahme aus dem
  localStorage; in der echten App geprüft), die Absturzmarke bleibt im localStorage. Hinweis im Protokoll ab 8 MB
  Kartendatei. Tests: 22 Kern-Tests, Rettungskopie und Übernahme, Dateigröße. Der Einbau in Speichern/Öffnen/
  Rückgängig folgt mit DC-128 (E-84). Beobachtet beim Prüfen: ein lange verdecktes App-Fenster hängt mit voller
  CPU im nativen Teil (auch auf `main`) – zum Beobachten am Tisch notiert.
- ✓ **DC-124 Worker-Pool und Scheduler** (E-53): Transferables, Dirty je Block mit Halo, veraltete Jobs verwerfen,
  Worker-taugliche Malbasis (OffscreenCanvas).
  Erledigt: `core/build/derive/scheduler.ts` (Halo in Feldern → Blöcke, geänderte Blöcke mit Nachbarn auch ins
  Negative, Reihenfolge nach Nähe zum Ausschnitt, Generationen je Block: ein veralteter Auftrag liefert nie).
  `src/derive/` (außerhalb `app/`, weil der TV dieselbe Optik rechnet, E-61): `pool.ts` (Kerne − 1, höchstens 4;
  Auftrag an den am wenigsten belegten Worker; Ergebnisse als Transferables, Eingaben als Kopie – die Blöcke des
  Hauptthreads bleiben unversehrt; ein abstürzender Worker lehnt seine Aufträge ab und wird ersetzt), `jobs.ts`
  (reine Aufträge: Patches über einen Block legen, schematische Blockvorschau; Eingaben werden an der Grenze
  geprüft, jeder Fehler kommt als Antwort), `worker.ts`. `render/paint/surface.ts`: Zeichenfläche als
  OffscreenCanvas ohne DOM, Bild als übertragbares ImageBitmap. Die Tisch-Bundle-Prüfung folgt jetzt auch
  Worker-Dateien (`new URL(…, import.meta.url)`; mit einem Probe-Build in beide Richtungen geprüft). CSP und Header
  unverändert (Modul-Worker aus `'self'`). Geprüft: Tests (Scheduler, Aufträge, Pool mit Ersatz-Worker), in der
  echten App ein Worker mit beiden Aufträgen über die DevTools (19 ms, Bitmap 32 × 32, Fehlerfall). Genutzt ab DC-128
  (wie E-84).
- ✓ **DC-125 TV-Frame v6** (E-61; Version 6 hat DC-122 schon vergeben – ohne `drawn`, mit `drawnOrigin` –, die
  Raster-Blöcke kommen auf diesem Branch dazu): Raster-Blöcke nur bei Änderung mit Prüfsumme, gefiltert nach Ebene, Stockwerk und
  geheimen Bereichen; Projektionstests je neuer Absicht-Art; fail-closed.
  Erledigt nach E-85: `core/build/terrain/tvRaster.ts` – Feldmaske je Block (Feldmitte im Erkundeten, um 2 Felder
  geweitet; ein Feld, dessen Mitte oder Ecke in einem unentdeckten geheimen Bereich liegt, und seine Nachbarn fallen
  weg; auch bei gedrehtem Raster), Block = Grundblock mit Patches aktiver Ebenen, außerhalb der Maske die Vorgaben;
  nur Blöcke mit etwas Erkundetem; Prüfsumme (zweimal FNV-1a, 16 Hex-Zeichen); Versandplanung (fehlende Blöcke, je
  Nachricht höchstens 16); TV-Seite: `parseRasterBatch` (nur ganze Blöcke mit passender Prüfsumme, alles andere
  verworfen), `RasterCache` (höchstens 256 Blöcke, die des neuesten Frames bleiben am längsten; ein fehlender
  Block bleibt schwarz). Frame: `map.raster` (Stufenhöhe, Palette, Prüfsumme je Block; Schema-geprüft). Kanal
  `table:raster` → `player-raster` nur vom DM-Fenster angenommen (ohne Electron: eigener BroadcastChannel);
  `pushRaster` in `tableOutput.ts` vergisst das Gesendete, wenn der TV lädt oder schließt. Projektionstests:
  Unerkundetes, geheimer Bereich samt Rand und Eckpunkt, inaktive Ebene, Block nur aus einer Ebene, anderes
  Stockwerk, gedrehtes Raster; die übrigen Absicht-Arten gehen gar nicht an den TV (Test aus DC-121). Geprüft:
  Tests, Build mit Tisch-Bundle-Prüfung. Nicht im echten Fenster geprüft: der TV müsste als Vollbild auf dem
  einzigen Bildschirm öffnen, und noch erzeugt nichts Raster – kommt mit DC-128.
  Nach dem Sicherheits-Review: ein schmaler oder schräger geheimer Bereich lief durch die alte Prüfung (nur Mitte
  und Ecken) – jetzt zählt jedes Feld, durch das ein Rand läuft (Tests: schräges Band, dünner Streifen, dünner
  Ausläufer, jeweils mit Wasser nur im Geheimen). Der Ring um einen geheimen Bereich wird aus dem nächsten bekannten
  Feld aufgefüllt (E-85; Test: die Wand vor dem Geheimraum bleibt Wand). Jeder erkundete Block wird genannt, auch
  ungemalt (leere Blöcke teilen eine Prüfsumme). Der DM führt das Gesendete als begrenzte Liste (224) und vergisst
  vor dem TV (256), sodass nie ein Block schwarz bleibt. Konstanten und kleine Schemas in `core/build/terrainKeys.ts`
  (das TV-Bundle zieht das Kartenschema nicht mehr). Offen für DC-128: Leistung (Masken je Zeile statt
  Punkt-in-Polygon je Feld, Zwischenspeicher je Block und Nebelstand, ggf. im Worker), ob durchscheinende
  Stockwerke darunter eigenes Raster bekommen (bis dahin `raster: null`), dass Int8/Int16-Arrays den IPC-Weg als
  solche überstehen (sonst bleibt alles schwarz), und `table:ready` fehlt ohne Electron (BroadcastChannel).
- ✓ **DC-126 Prüfwerkzeuge** (E-73, E-91; nach E-86 erst nach DC-128): Bench-Szene mit großer gezeichneter Karte, Wasser, Stockwerk und Streuung;
  Bildvergleiche – nach E-91 selbst geschrieben statt mit Playwright.
  Stand: **Gelände-Szene der Bench** (`src/bench/bench-terrain.ts`, `VITE_BENCH_SCENE=terrain npm run bench`):
  gezeichnete Karte 96 × 96 Felder mit vier Biomen, Klippen 10/20/40 ft und Terrassen in mindestens acht Materialien
  (gepflastert, Fels, Erde, Schnee oben), Rampe, Hügel, Rinne mit Erosionskanten, Kies; lebender Nebel mit
  aufgedeckten Gebieten und einem verborgenen Raum, 20 Tokens; die Kamera zoomt in 24 s von der ganzen Karte
  (gebackene Blöcke) auf das 6-Fache und zurück. Die Video-Szene bleibt Standard. **Bildvergleiche** selbst
  geschrieben (E-91, `npm run visual`, `src/visual/scenes.ts`, `scripts/visual*.mjs/cjs`): sechs feste Szenen
  (Sandstein 10/20/40 ft, Granit und Eis, Lehm, gebaute Wände, Rampe/Schatten/Erosion, Bench-Karte aus der Ferne),
  je Szene ein eigenes unsichtbares Electron-Fenster, Vergleich mit Referenzbildern in `app/visual/` (512 px, 2,9 MB);
  ein Pixel weicht ab ab 32 Stufen in einem Farbkanal, eine Szene scheitert über 0,2 %; zweimal gezeichnet: 0 %
  Abweichung; ein vertauschtes Referenzbild wird erkannt. Wasser und Streuung folgen mit DC-130/131, ein Stockwerk mit
  Raster mit DC-133. Geprüft: Tests (Szene: vier Biome, Fallhöhen 1/2/4, ≥ 8 Materialien, Kamera bis unter die
  Bake-Schwelle), Build; die Szene offscreen gezeichnet (Fern- und Nahsicht). **Hänger der Entwickler-App behoben**
  (DM 2026-11-28: nach Anlegen oder Öffnen einer Kampagne reagierte nichts mehr; früher hier als „verdecktes Fenster“
  notiert): React StrictMode baut die Kartenansicht zweimal auf derselben Leinwand auf; eine Leinwand hat nur einen
  WebGL-Kontext, der abgebaute Renderer verliert ihn absichtlich, und der neue startet auf dem verlorenen Kontext, wo
  Pixis Shader-Prüfung (`checkMaxIfStatementsInShader`) nie endet. Kartenansicht und TV-Ansicht legen jetzt je Renderer
  eine eigene Leinwand an (`render/pixi/gl-canvas.ts`) – wichtig auch in der fertigen App, denn die TV-Ansicht baut
  sich bei neuer Quelle (Stockwerk darunter) neu auf. Vorher hingen 7 von 9 Läufen (Kampagne mit Beispiel-Krypta
  anlegen), danach 0 von 6, je Lauf genau eine Leinwand mit intaktem Kontext. **Erste Messung am TV** (DM 2026-11-28,
  `docs/benchmarks/2026-11-28-terrain.md`): 36 FPS, 61 % verpasste Refreshes – nicht erfüllt. Ursache: der Boden
  rechnete das Rauschen seines Randes in jeder Ebene (bis zu etwa 16 je Block) in jedem Pixel, auch wo es nichts
  bewegt; jetzt nur an den Rändern, Pixel ohne Deckung verworfen – gleiches Bild (Bildvergleiche ≤ 2 Stufen), in 4K
  offscreen bei Spielnähe 2,7 statt 17,5 ms je Bild. **Zweite Messung am TV** (DM 2026-11-28): 60,0 FPS, 0 von 1800
  Refreshes verpasst, längstes Bild 17,8 ms – erfüllt.
- ✓ **DC-127 Look-Spike Klippenband** (E-46, E-52): Stufen-Raster → Kontur → Band mit Test-Textur, Fuß-AO und Lippe;
  Abnahme neben einer Referenzkarte.
  Stand: `core/build/geom/contours.ts` (Marching Squares je Stufenwechsel, Kreuzung immer mittig – zwei Stufen auf
  einer Linie, höhere Seite links, Sattel nach der Feldmitte, Chaikin) und `band.ts` (Bandbreite 0,45 Feld je 10 ft,
  höchstens 2,5 Felder; Band rechts der Kontur mit Gehrung, höchstens doppelte Breite; u entlang der Bogenlänge, v
  von Kante zu Fuß; Helligkeit nach Lichtrichtung), getestet. Spike-Seite `spike-cliff.html` (Entwicklerseite,
  `?p=` Perspektivfaktor) mit erzeugten, nahtlosen Platzhaltertexturen, Fuß-AO und Lippe; Referenz mit Higgsfield
  (außerhalb des Repos). DM 2026-11-27: Bandbreite bleibt 0,45 Feld; nachbessern – detaillierter (Felsblöcke und
  Klüfte, unruhige Oberkante, Geröll am Fuß, wechselnde Bandbreite) und der Boden soll über die Kante laufen
  (Gras/Erde hängen oben über, Erde und Schutt laufen unten in die untere Ebene).
  Schritt 2: Band mit wechselnder Breite (±35 %, an der Weltposition abgetastet, `widthFactor`), Textur aus
  Felsblöcken mit versetzten Fugen, Lichtkante links und Schattenkante rechts; Grasüberhang mit ausgefranstem
  Rand über der Kante, Randsteine, Erd- und Schuttsaum unter dem Fuß, Geröll (nach außen kleiner) mit
  Kontaktschatten. Vergleichsbild außerhalb des Repos.
  Schritt 3 (DM: „zu viele Steine, nicht überall Steine – wie in der Referenz“): Geröll nur noch in wenigen Nestern
  (großräumiges Rauschen entscheidet, wo), Randsteine ganz vereinzelt, Erdsaum in Flecken statt als Ring; Fuß-AO
  über eine stärker geglättete Linie (die Keile an Innenbiegungen fast weg – richtig mit AO aus dem Distanzfeld in
  DC-128).
  Schritt 4 (DM: Textur abwechslungsreicher wie die Referenz – oben auch glatter Stein statt Gras, unten auch weiche
  Übergänge, mehr Varianz in den Schichten): sechs Schichten in mehreren Tönen (Ocker, Sand, Rost, Graubraun) mit
  stark welligen Grenzen, die anschwellen und auslaufen, feine Zwischenfugen, verwitterte helle Oberkante; ein
  Fleckenmuster entlang der Kante (nach Bogenlänge) schaltet Gras ↔ helle Steinkappe und harten ↔ weich
  auslaufenden Fuß (nur an wenigen Stellen, unteres Drittel).
  Schritt 5 (DM: erst echte Textur im Spike): mit Higgsfield ein Klippenstreifen (Sandstein in Schichten und Blöcken)
  und eine Graskachel erzeugt, abgelegt außerhalb des Repos (`~/Documents/Dungeon Crucible Testbilder`, O-A8 offen);
  der Spike lädt sie über `?band=`/`?grass=` und macht sie beim Laden nahtlos (Ränder überblendet – die Nachbearbeitung,
  die E-75 ins Entwickler-Werkzeug legt); vom Streifen nur ein Drittel der Höhe (wenige dicke Schichten, Seitenverhältnis
  gehalten), sanfteres Licht.
  Schritt 6 (DM: das weiche Auslaufen am Fuß sieht nicht gut aus): wieder entfernt – der Fuß ist überall eine klare
  Kante mit Fuß-AO; Steinkappen und Schichtvarianz bleiben.
  Schritt 7 (DM: blanker Fels oben nicht so durchgängig, kleinere Flächen hier und da): feineres Fleckenmuster, höhere
  Schwelle, Kappen reichen weniger tief.
  **Abgenommen vom DM (2026-11-27)** mit den gemalten Texturen. Für DC-128 mitnehmen: Band 0,45 Feld je 10 ft;
  Felsblöcke mit Fugen und Schichtvarianz; Breite wandert ±35 %; oben Grasüberhang im Wechsel mit kleinen, verstreuten
  Steinkappen; Fuß überall klare Kante mit Fuß-AO (kein weiches Auslaufen); Erde in Flecken; Geröll nur in wenigen
  Nestern, Randsteine selten; gemalte Texturen (E-70) statt erzeugter. Offen dort: AO aus dem Distanzfeld (Keile an
  Innenbiegungen), Klemmung enger Innenkurven (kleine Gruben), O-A8 vor der Auslieferung der Higgsfield-Bilder.

**Phase 1 bis 10**

- ✓ **DC-128 Gelände und Render-Pipeline** (E-46, E-49, E-52, E-60, E-70; dazu aus DC-123 der Einbau des
  Rasterzustands in Speichern, Öffnen und Rückgängig nach E-84, mit Standard-Biom nach E-78): Stufe, Feinhöhe, Böschung, Klippen (Kontur,
  Band, Lippe, Material, Module), Boden- und Biom-Raster mit Splat-Shader, Schatten und AO, Chunk-Bake und
  Detailstufen, Einweg-Sicht an steilen Stufen, Viertelfeld-Fang, Raster über Bildkarten, Katalog-Vorschau;
  Ribbon-Tab GELÄNDE (E-67).
  Aufgeteilt in fünf Pakete, jedes vom DM einzeln abgenommen (DM 2026-11-27): a) Raster in Speichern/Öffnen/
  Rückgängig (E-84) und TV-Anschluss (E-85); b) Tab GELÄNDE mit Stufe, Klippen bei DM und TV, Einweg-Sicht;
  c) Boden- und Biom-Raster mit Splat-Shader, Higgsfield-Bodentexturen, Pinsel; d) Feinhöhe, Böschung, Schummerung,
  Schatten/AO; e) Klippen-Material und Module, Chunk-Bake/Detailstufen, Raster über Bildkarten, Katalog-Vorschau –
  geteilt in e1 (Bildkarten, Vorschau, Chunk-Bake/Detailstufen, Ecken und Auslauf) und e2 (Materialien, E-90).
  ✓ **a)** `app/terrain.ts` hält je Kartendatei den dekodierten Rasterzustand: beim Öffnen aus dem Dokument
  genommen (Ansichten, Dokumente und Rückgängig tragen nie Base64), bei jedem Schreiben der Kartendatei wieder
  eingesetzt, kodiert werden nur geänderte Blöcke; Kopieren einer Karte nimmt es mit. Rückgängig/Wiederholen
  führen den Zustand mit (unveränderliche Blöcke, geteilt). Ein nicht lesbares Gelände (DM 2026-11-27): Karte öffnet
  ohne Gelände, schreibgeschützt, Hinweis im Protokoll (`log.terrainBroken`), die Datei wird nie überschrieben.
  TV: der Frame der TV-Szene nennt Schrittweite, Biom-Palette und je erkundetem Block eine Prüfsumme, die Blöcke
  gehen vor jedem Frame über `pushRaster` hinaus (nur fehlende). Gerechnet wird nur bei neuem Raster, neuem Nebel
  oder geänderten geheimen Bereichen, Ebenen, Stockwerk, Raster-Einmessung (Bereiche werden an Ort und Stelle
  geändert, daher nach Inhalt verglichen). Als geheim zählen auch ausgeblendete Bereiche und solche auf
  inaktiven Ebenen. Wartet eine Kartenänderung auf „Auf den TV“ (E-30), bleibt auch das Gelände des TV beim alten
  Stand. Stockwerke darunter bekommen noch kein Raster (`raster: null`). Tests (Öffnen, Speichern mit
  unveränderten Blöcken, Rückgängig/Wiederholen mit geteilten Blöcken, kaputtes Gelände, Kopie, TV-Frame nur
  Erkundetes samt Rand, Warten auf „Auf den TV“, ohne Gelände kein Raster). In der echten App (eigenes Profil,
  Test-Wurzelordner) geprüft: Öffnen, Ändern, Speichern mit dem Chromium-Kompressor, Rücklesen, Rückgängig und
  Wiederholen; TV-Raster im Renderer 9 ms beim ersten Mal, danach 0 ms aus dem Zwischenspeicher. Das TV-Fenster
  selbst nicht (Vollbild auf einem Bildschirm des DM; sichtbar wird Gelände erst mit b). Beobachtet: der
  Renderer der Entwickler-App hängt nach dem Wechsel in den Spielbereich mit TV-Szene bei voller CPU – ebenso
  auf dem Stand vor a), also älter; zum Untersuchen notiert.
  Nach dem Review: die Sperre für ein kaputtes Gelände hält jetzt, bis die Karte neu geöffnet wird (vorher hob
  jedes erneute Lesen der Datei – Katalog, Szene laden, Export – sie auf, und das nächste Speichern hätte das
  Gelände gelöscht); Rückgängig im Szenen-Layer lässt das Gelände in Ruhe (es hätte eine Änderung aus einem anderen
  Tab zurückgedreht); eine neue Szene auf einer offenen Karte nimmt deren Stand samt Gelände; die Kopie einer
  Karte mit kaputtem Gelände nimmt es so mit, wie es in der Datei steht. Tests: 10.
  **Abgenommen vom DM (2026-11-27).**
  ✓ **b)** (E-87) Texturen je Biom (Band und Boden, Higgsfield, abgenommen per Vergleichsbild) als WebP-Slots;
  Karte v15 mit `cliffPerspective` (0,2–1,0, Standard 0,45; v14 wird ohne Änderung hochgestuft), Regler in den
  Karteneinstellungen gezeichneter Karten. `core/build/terrain/cliffs.ts`: alle Stufenwechsel in einem Durchlauf je
  Block, mehrere Stufen auf einmal als eine hohe Klippe, sonst Terrassen; Linien mit Rauschen nach Weltposition
  (DM und TV zeichnen aus denselben Blöcken dieselben Klippen), Blöcke zwischengespeichert, bis sie oder ein
  gelesener Nachbar sich ändern; am TV gibt ein fehlender Block keine Kante. Ihre Oberkanten sind Einweg-Wände der
  Sicht (DM-Szene, TV-Szene auch bei wartenden Kartenänderungen, Hintergrund-Szene, Stockwerke darunter); die
  DM-Überlagerung zeichnet sie nicht. `render/pixi/terrain.ts` im gemeinsamen Renderer: Boden des Bioms, Band mit
  ±35 % Breite, Fuß-AO, Erdsaum in Flecken, Überhang aus dem Boden (nicht im Dungeon) mit kleinen Steinkappen,
  Geröll in wenigen Nestern, seltene Randsteine; Farben von Kappen, Geröll und Erde je Biom; neu gebaut nur, wenn
  sich Blöcke oder Aussehen ändern. TV-Frame v7: das Raster nennt dazu Bandbreite und Lichtrichtung; eine
  gezeichnete Karte ohne Gelände schickt ihr Standard-Biom ohne Blöcke (der Boden). Werkzeug **Stufe** im neuen Tab
  GELÄNDE (auf Bild-/Videokarten ausgegraut mit Hinweis): Heben, Senken, Auf Stufe setzen mit Pipette; Pinsel
  rund, eckig, Lasso; Schalter Viertelfeld-Fang; Alt kehrt um, Shift gerade Linie; Heben senkt nie, Senken hebt
  nie; jeder Strich ein Schritt für Rückgängig, Abbrechen nimmt alle Striche seit dem Öffnen zurück; nicht
  lesbares Gelände sperrt das Werkzeug. Die Vorschau (Live-Klippen oder Umriss) steht im Befehls-Panel und gilt für
  dieses Gerät – einen eigenen Einstellungsdialog gibt es noch nicht. Geprüft: 805 Tests, Build mit
  Tisch-Bundle-Prüfung; in der echten App (eigenes Profil) Malen mit allen Pinseln, Rückgängig, 102 Einweg-Wände,
  Panel und Ribbon im Bild; die Klippen selbst im echten Renderer offscreen je Biom (das verdeckte App-Fenster
  zeichnet kein WebGL). Das TV-Fenster nicht (Vollbild auf einem Bildschirm des DM). Beobachtet: einmal hing der
  Renderer der Entwickler-App kurz nach dem Start, danach nicht mehr reproduzierbar – wie vor a).
  Nach dem Review: ein Strich gehört fest zu seiner Karte und seinem Befehl (vorher konnte ein liegengebliebener
  Strich nach einem Tab-Wechsel auf eine andere Karte schreiben); Esc nimmt den laufenden Strich zurück, Enter
  beendet das Werkzeug; ein Strich ohne Änderung hinterlässt keinen Rückgängig-Schritt; beim Malen wird nur das
  neue Wegstück gepinselt; GPU-Puffer werden beim Neubau freigegeben; Zwischenspeicher hängen am Geländestand
  (DM und TV verdrängen sich nicht). Am TV heißt ein nicht gesendeter Punkt ausdrücklich „unbekannt“ (Stufe −128,
  E-85 unverändert: nichts Verborgenes): sonst entstanden am Rand des Bekannten Klippen, die es nicht gibt;
  teilweise erkundete leere Blöcke teilen deshalb keine Prüfsumme mehr, ganz erkundete weiter. Tests: 808.
  **Abgenommen vom DM (2026-11-27)**, auch die Vorschau-Wahl im Panel „Stufe“ (je Gerät) statt eines
  Einstellungsdialogs.
  ✓ **c)** (E-88) 75 Bodentexturen (35 Klassen je Biom, Varianten außer Pflaster, Varianten der Grundböden) als
  WebP-Slots. `core/build/terrain/groundTool.ts`: neun Bodenklassen und welche jedes Biom hat; je Stützpunkt bis zu
  zwei Klassen mit Gewicht, der Rest Auto; Malen hebt eine Klasse auf eine Stärke und drückt die anderen gleichmäßig,
  „Auto“ nimmt zurück; Biome je Feld gegen die Palette (zwei mischen sich), ein neues Biom kommt in die Palette, ein
  fünftes wird abgelehnt; weiche runde Pinsel; Füllen nimmt zusammenhängend gleichen Boden auf derselben Stufe
  (Klippen begrenzen). Zeichnen (`render/pixi/groundSplat.ts`) für DM und TV: der Grundboden des ersten Bioms über die
  Karte, je Block die anderen Biome und die gemalten Klassen im Biom, in dem sie liegen; Kanten durch Rauschen
  ausgefranst (Zungen, Inseln), Varianten in großen Flecken; Gewichte als kleine Daten-Texturen je Block samt
  Nachbarrand, neu gebaut nur bei geändertem Block. Klippen nehmen Band, Überhang und Kies am Fuß vom Biom der
  Oberseite, längs der Kante überblendet; malt man nur Boden, bleiben die Klippen stehen. Werkzeuge im Tab GELÄNDE:
  Bodenklasse (Bildpalette des Bioms unter dem Zeiger, fehlende Klassen blass mit Hinweis), Biom (fünf Bilder,
  Palette der Karte), Füllen (Toleranz); Stärke, weiche Kante, Größe; Alt = zurück auf Auto bzw. das erste Biom.
  Geprüft: 821 Tests, Build mit Tisch-Bundle-Prüfung; der echte Renderer offscreen (Klassen, Biomgrenze, Klippe über
  die Grenze); in der echten App alle drei Werkzeuge über den Store, Panel im Bild. Das Kartenbild der App selbst
  nicht: im verdeckten oder Offscreen-Fenster gehen die WebGL-Kontexte der App-Seite verloren und der Renderer hängt
  gelegentlich nach dem Start – ebenso auf `main` (2026-11-28 verglichen), also älter.
  Nach dem Review: Biomgewichte lesen einen Ring der Nachbarzellen (vorher eine Naht an jeder Blockgrenze); jede
  Schicht deckt ihren Anteil an dem, was unter ihr liegt (Auto, dann Klassen nach Nummer; erstes Biom, dann die
  anderen), mit demselben Rauschen – zwei Biome oder Klassen zu je einer Hälfte lassen keine Löcher mehr; ein
  Palettenplatz, den kein Feld mehr nutzt, wird für ein neues Biom wieder vergeben (so stimmt der Hinweis „zuerst
  übermalen“); Malen ohne Änderung hinterlässt keinen Rückgängig-Schritt. TV-Frame v8: der TV erfährt nur die Namen
  der Biome, die seine Blöcke nutzen – ein Biom nur in einem unentdeckten Geheimraum bleibt ungenannt. Tests: 823.
  DM 2026-11-28 („manche Texturen viel zu groß, z. B. Pflaster“): jede Bodenklasse hat einen eigenen Maßstab nach
  echter Größe (Kachel in Feldern: Pflaster 2–3,5 je nach Steingröße des Bildes, Kies 2, Laub 2,5, Moos 3, Gras und
  Erde 4, Fels 5, Schnee 7, Grundboden 7,3); Kies am Klippenfuß ebenso. Musterkarte je Biom mit Raster zur Abnahme.
  **Abgenommen vom DM (2026-11-28)** – vorerst; die Texturen werden ggf. später noch einmal angepasst.
  ✓ **d)** (E-89) `core/build/terrain/heightTool.ts`: Feinhöhe in 1/16 ft (±20 ft) mit Heben/Senken (Alt), Glätten,
  Ebnen (Höhe am Startpunkt), Aufrauen, Gefälle (von A nach B ziehen); ein Strich wirkt einmal, egal wie oft er
  über eine Stelle fährt. Böschung als Maske, Alt nimmt sie zurück; ab halber Stärke entfallen Klippe und
  Einweg-Wand, die Stufe läuft als Rampe aus. `heightField.ts`: Höhe je Block samt 8 Feldern Rand für Schummerung
  und Schatten. `render/pixi/shading.ts` (DM und TV): Hänge hell/dunkel nach dem Licht (Sonne 50° auf der Seite der
  Lichtrichtung), weicher Schattenwurf per Raymarching über die Höhe (Halbschatten wächst mit der Entfernung), Mulden
  dunkler (AO); der senkrechte Sprung einer Klippe zählt für die Schummerung nicht (den zeigt ihr Band), eine Rampe
  schon. Je Block einmal in eine Textur gerechnet, ein Bild zeichnet nur die Texturen; neu nur, wenn sich Höhe,
  Stufe oder Böschung des Blocks oder eines Nachbarn ändern. Erosionskanten: kleine Abbruchbänder ohne Wand am
  oberen Rand von Feinhöhe steiler als 45° (nach der Feldgröße der Karte), über Blockgrenzen durchgehend; ab Werk an,
  Schalter in den Karteneinstellungen (`erosionEdges`, optionales Feld der noch nicht ausgelieferten v15).
  Höhenlinien alle 2 ft als Schalter im Tab GELÄNDE, nur beim DM. TV-Frame v9 (das Raster nennt Erosion an/aus).
  Geprüft: 838 Tests, Build mit Tisch-Bundle-Prüfung; der echte Renderer offscreen (Plateau mit Rampe, höherer
  Block, Hügel, Rinne, aufgeraute Fläche; dazu ein Hügel, eine Rinne und ein Plateau über der Ecke von vier Blöcken:
  keine Naht). Das TV-Fenster nicht (Vollbild auf einem Bildschirm des DM).
  Nach dem Review: Schatten je Block gebacken statt in jedem Bild neu (vorher 48 Schritte Raymarching je Pixel und
  Bild); Schummerung und AO rechnen das Gefälle aus der vollen Höhe ohne Klippensprünge zwischen Nachbarpunkten
  (vorher entstanden an Rampen falsche Kanten); Erosionskanten lesen die Nachbarblöcke (vorher brachen sie an jeder
  Blockgrenze ab), ihre Schwelle folgt der Feldgröße; Feinhöhe malen baut die Klippen nicht mehr neu, solange
  Erosionskanten aus sind; Höhenlinien zeigen keine Punkte knapp unter 0 ft.
  DM 2026-11-28: Gefälle zwischen gleich hohen Punkten steigt um die eingestellte Höhe (Alt: fällt), das Feld
  Höhe steht dafür auch beim Gefälle. Tests: 839.
  **Abgenommen vom DM (2026-11-28).**
  ✓ **e1)** (E-90) **Auslauf:** wo eine Böschung eine Klippe beendet, laufen Band, Überhang, Kies und Fußschatten
  über etwa ein Feld spitz aus (Erosionskanten über ein halbes). **Ecken** (`core/build/geom/band.ts`): an
  Außenecken läuft der Fuß in Breite des Bandes um die Ecke (Bogen statt bis zu doppelt gestreckter Gehrung); an
  Innenecken keine Gehrung, Fußpunkte, die gegen die Linie zurücklaufen würden, fallen zusammen – keine Spitzen und
  keine dunklen Keile mehr aus dem Fußrand, dem Fußschatten und dem Kies (`bandFoot` glättet scharfe Innenknicke).
  **Bild- und Videokarten** (E-60): alle Gelände-Werkzeuge frei; Stufen zeichnen Klippen und sperren die Sicht
  einseitig, gemalte Bodenklassen liegen über dem Bild; Auto-Boden, Schummerung und Schattenwurf bleiben aus; Gelände
  erscheint erst, wenn es gemalt ist; der TV ebenso. Bandbreite und Erosionskanten stehen in den
  Karteneinstellungen jeder Karte. **Katalog-Vorschau:** eine gezeichnete Karte zeigt im Kartenkatalog (Karte und
  Eigenschaften) sich selbst – vom echten Renderer unsichtbar gezeichnet (256 px, WebP), im Geräte-Cache abgelegt
  wie die Bild-Vorschauen, neu nach dem Speichern; nicht lesbar: weiter das Symbol. **Chunk-Bake/Detailstufen**
  (`render/pixi/terrainBake.ts`): ab Maßstab 0,25 (Bildschirm-px je Karten-px) und darunter zeichnet das Gelände
  je Block eine gebackene Textur statt seiner Meshes, gebacken auf die nächste Zweierpotenz des Maßstabs
  (1/4 … 1/16), neu nur für Blöcke, die sich oder deren Nachbarn sich ändern, einige je Bild; bis alle da sind,
  zeichnet das lebende Gelände. Gemessen (128 × 128 Felder, viele Klippen, drei Biome, 1920 × 1080): ganz
  herausgezoomt 11,4 → 4,2 ms je Bild (so viel wie ohne Gelände); gebacken und lebend sehen gleich aus, auch auf
  gedrehtem Raster, ohne Naht an Blockgrenzen. Geprüft: 849 Tests, Build mit Tisch-Bundle-Prüfung; der echte
  Renderer offscreen (Auslauf, Ecken, Bildkarte, Vorschau, Bake); in der echten App (eigenes Profil,
  Test-Wurzelordner) der Kartenkatalog mit den Vorschauen dreier gezeichneter Karten. Nicht geprüft: `npm run
  bench` (öffnet das TV-Fenster im Vollbild; seine Szene hat noch kein Gelände – das bringt DC-126) und das
  TV-Fenster selbst.
  Nach dem Review: der Auslauf gilt nur, wo wirklich eine Böschung die Linie beendet (vorher auch dort, wo sich nur
  die Fallhöhe längs einer Kante ändert – Terrassen bekamen eine Einschnürung – und am TV am Rand des Bekannten);
  gebackene Blöcke werden nach jedem Neubau der Klippen alle neu gebacken (Textur, Biom und Fuß einer Linie laufen
  über ihre ganze Länge – vorher blieb weiter weg ein alter Stand mit Naht stehen; bis dahin zeigt der alte); gebacken
  wird in Gerätepixeln (vorher auf 2×-Bildschirmen halb so scharf); nah herangezoomt werden die gebackenen
  Texturen freigegeben; ein Ring bleibt an seiner Naht geschlossen, sein Fuß behält mindestens drei Punkte; die
  Vorschau liest die Kartendatei an der Buchführung einer offenen Karte vorbei und gibt nach 10 s auf. Tests: 853.
  Offen: Vorschaubilder alter Stände bleiben im Geräte-Cache liegen (wie bei Bildern); `npm run bench` mit Gelände
  kommt mit DC-126. DM 2026-11-28: die Mulden-AO bleibt über Bildkarten mit der Schummerung aus (das Bild hat eigene
  Schatten). **Abgenommen vom DM (2026-11-28).**
  ✓ **e2)** (E-90) **Material-Regeln** (`core/build/terrain/cliffMaterial.ts`): Biom und Bodenklasse auf der Oberseite
  und die Fallhöhe wählen eines von 13 Materialien; längs einer Linie wechselt es weich, wo der Boden oben wechselt
  (Boden malen baut die Klippen deshalb neu). **Bandhöhen** niedrig bis 15 ft, hoch bis 35 ft, sehr hoch darüber;
  fehlt einem Material eine Höhe, nimmt es die nächste. **Module** (`render/build/cliffTextures.ts`): je Material und
  Höhe Glatt A/B/C, Riss und Vorsprung (nur natürliche Wände ab „hoch“) als ein Bildstapel; der Shader wählt je
  Bildlänge (2,5 Felder) ein Modul nach Zufall aus dem Ort, Riss in hartem Fels häufiger. Jedes Modul beginnt und
  endet mit denselben Spalten von A, also passt jede Reihenfolge. Lippe (Überhang) je Biom oben, nicht über
  Mauerwerk und Holz; Steinkappen nur auf natürlichem Stein; Geröllfarbe nach Material. Bänder mit Mipmaps (vorher
  flimmerten die Schichten zu Streifen); an Außenecken läuft die Textur um die Bogenlänge in halber Bandbreite
  weiter (vorher ein Fächer aus einer Spalte). Die fünf Biom-Bänder aus b sind ersetzt.
  Bilder: Pilot **Sandstein** (14 Module) erzeugt mit Higgsfield nach dem abgenommenen Band, B/C/Riss/Vorsprung als
  Bearbeitung von A im selben Bildformat (anders verschiebt das Modell die Schichten).
  Pilot abgenommen (DM 2026-11-28). **Rauschen je Material** (`cliffNoiseAt`): wie weit die Kante wandert, richtet
  sich nach dem Material oben – natürlicher Stein 0,15 Feld wie abgenommen, Eis 0,12, Erde/Lehm/Torf 0,08, Mauerwerk
  und Holz 0 (gerade); längs der Linie über etwa ein Feld ausgeglichen. DM-Sichtwände und Bild rechnen gleich.
  **Ruhiger Fuß:** ein breites Band (ab 20 ft) hängt seinen Fuß an der über die halbe Überbreite geglätteten Linie
  (die Oberkante bleibt auf der Linie) – vorher fächerten die kleinen Wellen der Kante hohe Bänder auf.
  **Alle 13 Materialien:** Grundbild A je Material vom DM abgenommen (2026-11-28), dann je Material die übrigen
  Höhen und Module – zusammen 156 Bilder (11 MB WebP), alle nach demselben Verfahren; gebaute Wände an der Naht
  nur über wenige Pixel überblendet (DM: kein Doppelbild von Pfosten und Fugen) und mit fester Bandbreite (Fels
  wandert ±35 %). DM 2026-11-28: die kahlen Stellen oben (Lücken im Überhang, dort Steinkappen) fielen bei Lehm und
  Granit zu sehr auf – jetzt je Material seltener (Sandstein wie abgenommen; Lehm, Granit, Erde, Torf, Eis nur noch
  vereinzelt), und der Überhang läuft dort schmal aus statt eckig abzureißen. DM 2026-11-28: weicher, ohne harte
  Schnitte, in allen Biomen – das Kappenmuster wird über ±0,3 Feld gemittelt gelesen, Überhang und Steinkappen
  blenden an ihren Enden über etwa ein Feld aus, die Unterkante des Überhangs läuft weich in die Wand. Danach (DM):
  nur der Rand blendet aus, die Mitte bleibt deckend – zur Lücke hin wird der Überhang schmaler statt durchsichtig.
  **Abgenommen vom DM (2026-11-28).**
  Nach dem Review: der ruhige Fuß spiegelt offene Linien an ihren Enden (vorher rutschten die Enden nach innen und
  ließen dort, wo Linien anderer Fallhöhe aneinanderstoßen, eine Lücke von fast einem Feld; Ausläufe endeten nicht
  mehr spitz) und liest Ringe höchstens halb herum; Ecken und Textur-u misst das Band an der Linie selbst, nur der
  Fuß an der geglätteten (vorher liefen Wand und Überhang nach jeder Außenecke auseinander, Kappen und Lücken passten
  nicht mehr übereinander); DM-Sichtwände und Bild nehmen ihre Linienoptionen aus einer Funktion
  (`materialCliffOptions`); Boden malen baut die Klippen nur neu, wenn sich Linien, Biome oder Materialien darauf
  wirklich ändern (sonst bleiben auch die gebackenen Blöcke); im Bildstapel hat jedes Modul einen Rand aus seinen
  eigenen Kantenzeilen (aus der Ferne schien sonst der Fuß des Nachbarmoduls durch). Tests: 873.
  Offen (bewusst gelassen): welches Modul wo steht, zählt vom Anfang einer Linie – ändert sich ihr Anfang, wandern
  Riss und Vorsprung längs der Linie, am TV kann ein nur teils erkundeter Strang andere Module zeigen als beim DM
  (nichts Verborgenes); eine gemischte Linie wählt Bandbreiten-Wandern, Randsteine und Lückenhäufigkeit nach ihrem
  Hauptmaterial; geladene Bänder bleiben für die Sitzung im Speicher.
- ✓ **DC-129 Fels, Dungeon, Wandlinien** (E-48, E-62, E-64): Aushöhlen, Füllen, Raum, Wandlinien mit Linienbau-Stilen
  und Wehrmauer, Öffnungen (O-A2), Sicht- und Bewegungs-Wände, Leck-Prüfung, Stockwerk-Grundfläche, Raumerkennung,
  Bodenplatten per WFC, Untergrund mit Eingängen (O-A3).
  Aufgeteilt in fünf Pakete nach E-92, jedes vom DM einzeln abgenommen: a) Fels-Raster: Aushöhlen, Füllen, Raum
  (Rechteck, Polygon, Kreis, Freihand), Stil Höhle/gemauert, Wände und Sichtwände daraus, Fels-Look pro Karte (v16: Fels oder Schwarz),
  neue Dungeon- und Höhlenkarten voller Fels; b) Wandlinien mit Stilen und Wehrmauer, ihre Sichtwände; c) Öffnungen
  mit Zuständen, Geheimtür, Schießscharte (neue Wandart) und Fallgitter nach E-92; d) Räume, Leck-Prüfung, Bodenplatten
  per WFC, Stockwerk-Grundfläche; e) Untergrund mit Eingängen, Durchblick und eigenem Nebel (A.8).
  ✓ **a)** Kern (`core/build/terrain/rock.ts`): Stützpunkt ausgehöhlt (1), gefüllt (255) oder unberührt (0 = Untergrund
  der Karte, `rockGround`); Raumformen Rechteck, Kreis, Polygon, Freihand; Wände dort, wo Raum-Viertelfelder auf Fels
  treffen, exakt auf den Viertelfeld-Linien (Fels links); gemauert gerade, Treppen schräger und runder Kanten begradigt
  (eine Kerbe bleibt); Höhle über eine halbe Zelle geglättet und wandernd, an den Enden fest, so dass sie an Mauern
  anschließt; keine Wand jenseits der Kartenfläche oder an Unbekanntem (TV). Sichtwände in beide Richtungen
  (`sightWalls`), je Block zwischengespeichert. Karte v16: `rockLook` (Fels, Schwarz), `rockGround`; TV-Frame 10
  trägt beides. Darstellung (`render/pixi/rockLayer.ts`): Felsfläche je Block aus dem Fels-Feld (Draufsicht
  `terrain-dungeon-rock` oder schwarz, auf die Kartenfläche begrenzt); gemauert: Krone aus `wall-dungeon-stone`,
  dunkle Kante, AO; Höhle: schmales Höhlenfels-Band im Ton der Draufsicht (DM), AO, Rand auf der Felsseite. Tab
  BAUEN: Auswählen, Aushöhlen, Füllen, Raum (Befehls-Panel: Stil, Pinsel/Form, Größe; Alt umgekehrt; Polygon per
  Klick, Doppelklick/Enter, Esc); „Neue gezeichnete Karte“ fragt nach dem Untergrund; Karteneinstellungen: Untergrund
  und Fels-Look. Geprüft: 902 Tests, Bildvergleiche (drei Fels-Szenen), echte App mit eigenem Profil (neue Fels-Karte,
  Raum, Höhlengang per Maus); 96 × 96 Felder: alle Wände 40 ms, beim Malen nur die geänderten Blöcke. Bench-Szene
  mit Felsriegel und Dungeon (gemauerte Säle und Gang, Höhlengang, runde Höhle): in 4K offscreen kostet der Fels
  nichts Messbares (2,5 ms je Bild mit und ohne). DM 2026-11-28: weiter.
  ✓ **b)** Wandlinien (`core/build/wallLines.ts`): sieben Stile mit Dicke und Sicht (Stein, Ziegel, Holz, Palisade,
  Hecke sperren; Zaun, Trockenmauer nicht; Bewegung nur gespeichert), Burgmauer mit Türmen an Ecken, Enden und alle
  höchstens 6 Felder; Zeichnen auf dem Viertelfeld-Raster mit 0/45/90° vom letzten Punkt (Alt beliebig), Klick auf den
  ersten Punkt schließt; Sichtwände je Segment. TV (E-85): nur die Stücke im Erkundeten, außerhalb unentdeckter
  Geheimbereiche, ohne IDs, Türme nur dort (`tvWallLines`, Frame 10). Darstellung (`render/pixi/wallLineLayer.ts`):
  das Bild des Stils mittig entlang der Linie, zwei Hälften ohne Naht, weicher Schatten, Türme obenauf; Bilder: Stein,
  Ziegel, Holz eine Lage der DC-107-Draufsichten; Palisade, Zaun, Trockenmauer, Hecke, Burgmauer und Turm neu mit
  Higgsfield (auf Weiß nachbearbeitet, freigestellt, nahtlos). Tab BAUEN: Wandlinie (Befehls-Panel Stil, Burgmauer;
  Doppelklick/Enter zeichnet, Esc nimmt den letzten Punkt); Auswählen: Punkt ziehen, Doppelklick setzt einen Punkt,
  Entf löscht Punkt oder Linie; Eigenschaften: Stil, Dicke, Burgmauer, Löschen. Geprüft: 921 Tests, Build mit
  Tisch-Bundle-Prüfung, Bildvergleiche (drei neue Szenen), echte App (Linien per Maus). DM 2026-11-28: passt, aber
  der Schattenwurf fehlte – jetzt wirft jede Linie ihren Schatten von der Sonne des Geländes (50°, Lichtrichtung der
  Karte) weg, so lang wie ihr Stil hoch ist (Mauern 10 ft, Holz 8, Hecke 6, Zaun 4, Trockenmauer 3, Burgmauer 25,
  Türme 35); weich und einmal gedeckt (in eine eigene grobe Textur gezeichnet); im Fels-Untergrund keine Sonne. Zaun (DM):
  kein durchgehender Schatten – jeder Pfosten wirft einen kurzen, die Latten liegen als dünne Linien versetzt am
  Boden (Lage der Pfosten und Latten im Bild `line-fence` gemessen).
  ✓ **c)** Öffnungen (`core/build/openings.ts`): in einer Wandlinie auf der Linie am nächsten Punkt, so breit wie
  gesetzt; ohne Linie quer im Felsgang, von Fels zu Fels die kürzeste Spanne (gerade oder diagonal). Sicht nach Art
  und Zustand (O-A2): Tür zu sperrt, offen frei; Geheimtür ist Wand, bis sie gefunden ist; Fenster durchsichtig;
  Schießscharte nur aus einem Feld davor (neue Wandart `slit`); Fallgitter, Torbogen, Durchbruch frei. Öffnungen
  schneiden ihre Lücke in die Linie (eine ungefundene Geheimtür nur für die Sicht). Zustand ist Szenenzustand
  (`doors`: `<id>` offen, `<id>:found`). TV (E-85): nur im Erkundeten, nie eine ungefundene Geheimtür, ohne IDs.
  Darstellung (`render/pixi/openingLayer.ts`): Türblatt (offen um 90° am Anschlag zur gewählten Seite), Doppeltür
  zwei Blätter, Fallgitter (hochgezogen blass), Fenster, Schießscharte, Pfeiler an Zargen und Torbögen, Geröll im
  Durchbruch; neue Bilder mit Higgsfield (Holz-, Eisentür, Fallgitter, Fenster, Pfeiler, Geröll). Tab BAUEN:
  Öffnung (Befehls-Panel Art, Material, Geheim, Anschlag, Richtung; Vorschau an der Stelle, wo sie säße);
  Auswählen: Öffnung wählen und verschieben, Entf löscht, Eigenschaften mit Breite; im Spiel öffnet und schließt
  ein Klick Türen und Fallgitter, eine Geheimtür wird zuerst gefunden; für den DM sind Geheimtüren markiert.
  Geprüft: 938 Tests, Build mit Tisch-Bundle-Prüfung, Bildvergleiche (drei neue Szenen), echte App (Türen in
  Wandlinie und Felsgang). DM 2026-11-28: passt. Offen für d: Durchbruch als „schwieriges Gelände“ markieren.
  ✓ **d)** Räume (`core/build/rooms.ts`): Hohlräume des Felses in der Kartenfläche, je Viertelfeld; Wandlinien,
  geschlossene Türen, ungefundene Geheimtüren, Fenster, Schießscharten und herabgelassene Fallgitter trennen; je Raum
  Umriss (mit Löchern), Fläche, Stil, Beschriftungspunkt. Raumeinträge (`rooms`, Karte v16) über den Ankerpunkt:
  Name und Boden im Eigenschaften-Panel (Auswählen klickt einen Raum an, die Auswahl zeigt den Umriss, der Name
  steht im Raum), verwaiste Einträge mit Hinweis; „Raum aufdecken“ deckt einen erkannten Raum auf, wo kein Bereich
  ist. Leck-Prüfung: die bestehende Sichtprüfung sieht die neuen Wände schon. Böden (`core/build/floors.ts`,
  `render/pixi/floorLayer.ts`): gemauert Steinplatten, Höhle natürlicher Boden, Wahl pro Raum (Steinplatten,
  Holzdielen längs der längeren Seite, Höhle); gemalte Bodenklassen gehen vor. Platten nach einem Hash der Lage statt
  WFC (DM und TV legen dasselbe), in **halben Feldern** (½ × ½ bis 1 × 1 Feld) statt Viertelfeldern – zur Abnahme.
  TV: Böden nur im Erkundeten, außerhalb unentdeckter geheimer Bereiche. Stockwerk-Grundfläche: auf einem Stockwerk
  schließt Unberührtes Räume wie Fels, zeigt sich aber nur als schmaler Fels hinter ihren Wänden (`VOID_RIM`); die
  ausgehöhlten Räume samt diesem Rand zählen zur gezeichneten Grundfläche dazu – am TV nur die, die er kennen darf
  (Frame v10: `rockVoid`, `floors`). Eine leere Grundfläche schneidet nicht mehr mit einem alten Ausschnitt.
  Durchbruch: schraffierter Bereich (ein Feld zu jeder Seite) nur im DM-Overlay. Geprüft: 954 Tests, Build mit
  Tisch-Bundle-Prüfung, Bildvergleiche (zwei neue Szenen: Holzdielen, Stockwerk), echte App (Raum benennen, Holzboden,
  Keller aus einem Raum, Durchbruch). DM 2026-11-28: passt (Plattengröße und Verlegung als Nachtrag in E-92).
  Offen: Bench am TV nach den Böden; die Holzdielen zeigen Flecken aus ihrem Bild (neues Bild bei Bedarf).
  ✓ **e)** Untergrund (`core/storeyShape.ts`: `undergroundOf`, `storeysShown`): ein Keller −1 wird per Schalter in der
  Stockwerkliste zum Untergrund, mit Überblendung (`fade` in Sekunden, Standard 0,8 s). Durchblick am TV und im
  DM-Fenster: die Karte selbst darunter, abgedunkelt und scharf, mit ihrem eigenen Nebel; der Rand der Grundfläche
  weich (SVG-Maske). Stockwerke darunter tragen jetzt ihr Gelände (eigener Raster-Speicher je Stockwerk; der TV bekommt
  ihre Blöcke mit, das DM-Fenster löst sie aus einem eigenen Cache) – vorher blieb eine gezeichnete Karte unter einem
  Stockwerk schwarz. Eingänge: Werkzeug „Eingang“ (BAUEN, Felder aufziehen), auf der Karte zum Untergrund, unter dem
  ausgehöhlte Räume liegen; eine Figur darin wird wie auf einer Treppe gefragt (hinab, von unten hinauf), sind alle
  Spielerfiguren unten, folgt der TV mit der Überblendung; geheim bis im Spiel „gefunden“ (Szenenzustand in `doors`),
  der TV bekommt Eingänge nie. Tiefere Geschosse: Treppe in der Karte mit `toMap` (Karte v16), in der Szene je Treppe
  eine Zielszene (`stairScenes`, Szene v14, Migration von v13); eine Spielerfigur darauf bietet „Weiter zu …“ an
  (Szene, Szenen der Karte oder neue Szene), der DM bestätigt, die Gruppe zieht mit, der TV folgt; lässt sich das Ziel
  nicht öffnen, bleibt das Angebot und der DM bekommt einen Hinweis. Nach dem Review: der TV-Umriss eines Stockwerks
  zeigt ausgehöhlte Räume nur so weit, wie sie erkundet sind (sein Raster reicht 2 Felder weiter); Stockwerke darunter
  bekommen ihre Räume ebenso; Raumnamen höchstens 200 Zeichen, ein Undo-Schritt je Namen. Geprüft: 972 Tests,
  Build mit Tisch-Bundle-Prüfung, Bildvergleiche, echte App (Untergrund-Schalter, Durchblick, Eingang zeichnen,
  Treppen-Panel). Bench am TV (`docs/benchmarks/2026-11-28-underground.md`): mit Untergrund zuerst 49 FPS; die
  Karte darunter jetzt in halber Auflösung mit ruhendem Nebel, die weiche Maske ein einmal gezeichnetes Bild – 60 FPS,
  0 % verpasst. DM 2026-11-28: passt. Offen: das Bild „Höhleneingang“ an der Klippe mit DC-131.
- ✓ **DC-130 Wasser** (E-47): Wasser-Raster, Wasserkörper und Überlauf, Fließfeld und Richtungsangabe, Shader,
  Wasserfälle, Quellen-Werkzeug, Ufer; Ribbon-Tab WASSER.
  Aufgeteilt in vier Pakete nach E-93, jedes vom DM einzeln abgenommen: a) Malen, Wasserkörper, Shader, TV, Bench;
  b) Fließfeld, Fließrichtung, Wasserfälle mit Gischt; c) Quellen-Werkzeug; d) Typ und Spiegel von Hand, Ufer-Saum,
  Eis, Klang. Branch `feature/procedural-forge-phase-3`.
  ✓ **a)** Wasser (`core/build/terrain/water.ts`): malen in die Wasser-Ebene (weicher Pinsel, Alt nimmt weg);
  Wasserkörper je Stufe – stehend bis zum niedrigsten Rand (Überlauf), sonst fließend am Hang; je Block ein Feld mit
  Wasser, Tiefe, Abstand zum Ufer und Art. Darstellung (`render/pixi/waterLayer.ts`): Farbe nach Tiefe (am Ufer hell,
  in der Mitte dunkel), flaches Wasser lässt den Grund durch, feine Wellen mit leichtem Glanz zur Lichtrichtung,
  ausgefranster Uferschaum, alles im Shader; über Boden und Böden, unter Klippen; für die Schattierung ist stehendes
  Wasser flach (Schlagschatten fallen weiter darauf). TV: der DM rechnet die Körper aus dem ganzen Gelände, das Frame
  trägt je erkundetem Körper einen Punkt mit Spiegel und Art (ohne IDs), der TV nimmt die Form aus seinen Blöcken
  (Frame `water`). Tab WASSER mit „Wasser malen“. Bench: See und Bach vom Plateau. Geprüft: 988 Tests, Build mit
  Tisch-Bundle-Prüfung, Bildvergleiche (drei neue Szenen), echte App (Wasser in einer Halle). Bench am TV
  (`docs/benchmarks/2026-11-28-water.md`): 59,9 FPS, 0,06 % verpasst, erfüllt. DM 2026-11-28: weiter mit b; den Look
  nimmt der DM am Ende von DC-130 per Vergleichsbild ab.
  ✓ **b)** Fließfeld (`water.ts`): fließendes Wasser läuft das geglättete Gefälle seines Körpers hinab, schneller je
  steiler; auf flachem Gelände lenken die Pfeile des DM (`flowHints`, Karte v17, ältere Karten ohne Änderung
  hochgestuft); flaches Wasser (höchstens 1 ft tief) mit Pfeil fließt, ein See behält seinen Spiegel; am Hang gewinnt
  das Gefälle. Darstellung: Flow-Map-Technik (zwei
  Phasen des Musters entlang der Strömung), Schaumstreifen in Fließrichtung, mehr bei schnellem Wasser; fließendes
  Wasser deckt mehr. Wasserfälle (`render/pixi/waterfallLayer.ts`): wo Wasser an einer Klippenoberkante liegt, ein
  Band über der Klippenfläche mit fallenden Streifen, unten weißer, ausgefranste Seiten, daneben je 0,3 Feld nasser
  dunkler Fels, Gischt am Fuß (höhere Fälle stärker); alles im Shader. Werkzeug „Fließrichtung“ im Tab WASSER: auf
  Wasser ziehen setzt einen Pfeil (nicht auf trockenem Boden), einen Pfeil ziehen dreht ihn, Alt+Klick entfernt ihn;
  je ein Undo-Schritt. TV: je
  erkundetem Körper die Pfeile, deren Punkt erkundet ist (Projektionstest); Fließfeld und Wasserfälle leitet der TV
  aus seinen Blöcken ab. Bench: der Bach vom Plateau stürzt jetzt als Wasserfall in den See. Geprüft: Tests,
  Build mit Tisch-Bundle-Prüfung, Bildvergleiche (vier neue Szenen), echte App (Karte v16 gelesen, Pfeile setzen,
  drehen, entfernen; Fluss strömt). Nach dem Review: ein Wasserfall über der Naht einer geschlossenen Klippenlinie
  bleibt ganz; das Fließfeld wird erst gerechnet, wenn es gebraucht wird. 1001 Tests. Offen: Abnahme durch den DM.
  ✓ **c)** Quellen-Werkzeug „Quelle“ im Tab WASSER (`core/build/terrain/river.ts`, Teil B §12.2): ein Klick schlägt
  einen Fluss als Ghost vor. Er läuft den steilsten Weg bergab, mit Trägheit und Mäandern (als Abweichung vom Kurs,
  er rollt sich auf flachem Boden nicht ein), weicht bergauf zum tiefsten Nachbarn aus, stürzt über Klippen (der
  Wasserfall entsteht von selbst) und füllt eine Senke per Priority-Flood bis zum Überlauf als See; schon gefüllte
  Seen zählen auf ihrem Spiegel, Senken nebeneinander füllen sich gemeinsam. Er endet am Kartenrand, an vorhandenem
  Wasser oder nach 200 Feldern; das Befehls-Panel sagt, wo. Breite im Panel oder mit dem Mausrad (wächst entlang des
  Flusses), „Neu würfeln“ bzw. R, OK bzw. Enter malt ihn als Wasser und vermerkt die Quelle (`waterSources`) – ein
  Undo-Schritt, das Werkzeug bleibt für den nächsten; Escape verwirft den Ghost, dann das Werkzeug. Nicht außerhalb
  der Karte, nicht auf nicht lesbarem Gelände. Geprüft: 1011 Tests (gerades Gefälle, Tal, Senke, zwei Senken
  hintereinander, Klippe, Wasser, Länge), Build, echte App (Ghost, Enter malt, Wasserfall an der Klippe). Offen:
  Abnahme durch den DM.
  ✓ **d)** Teil 1 – Typ und Spiegel von Hand, Eis: `waterBodies` (Karte v17) setzt je Körper über einen Ankerpunkt
  Typ (klar, trüb, Moor, gefroren, ausgetrocknet) und Spiegel; ein gesetzter Spiegel lässt den Körper dort stehen,
  ein Punkt ohne Wasser bleibt verwaist in der Datei. Ungesetzt ist Wasser klar; im Biom Winter frieren stehende
  Gewässer von selbst, Bäche bleiben offen. Werkzeug „Wasserkörper“ im Tab WASSER: Klick wählt den Körper (hervorgehoben),
  Typ und Spiegel in den Eigenschaften, je ein Undo-Schritt. Darstellung im Shader: trüb grünbraun, Moor dunkelbraun
  (beide decken mehr), Eis hell mit Rissen und Schneeverwehungen am Ufer, ausgetrocknet ein feuchtes dunkles Bett; Eis
  und trockene Betten stürzen nicht als Wasserfall. TV: je erkundetem Körper auch der Typ. Geprüft: 1017 Tests, Build,
  Bildvergleiche (zwei neue Szenen: Arten, Winter), echte App.
  Teil 2 – Texturen und Ufer-Saum (DM 2026-11-28: Look passt, weiter mit Higgsfield): mit Higgsfield (Seedream 5.5)
  Eis (`water-ice`) und der nasse Ufer-Saum je Biom (`shore-hem-<biom>`: Schlamm mit Kieseln, nasser Sand, Moorschlamm
  mit Schilfstoppeln, gefrorener Schnee-Schlamm, nasser Höhlenfels); Schaum und Gischt aus dem vorhandenen
  `water-foam` (DC-107f). Der Saum reicht je nach Biom 0,35–0,7 Feld ausgefranst aufs Trockene und liegt als Bett unter
  flachem Wasser – eine eigene einfache Regel bis DC-131 (je Block das Biom, wo sein Wasser zuerst nahe kommt).
  Geprüft: 1018 Tests, Build, Bildvergleiche (neun Wasser-Szenen neu). DM 2026-11-28: Texturen passen.
  Teil 3 – Klang (`core/build/terrain/waterSound.ts`, E-72): abgeleitete Quellen in der bestehenden Engine mit
  festen Schlüsseln aus ihrer Lage – Wasserfall (`water~fall~<x>_<y>`, Mitte des Falls, lauter und weiter je höher
  und breiter, `builtin:waterfall`), Bach (`water~brook~<x>_<y>`, eine Quelle je 6 × 6 Felder seines Laufs, lauter je
  schneller), See leise in seiner Mitte (`water~lake~<x>_<y>`); Eis und trockene Betten schweigen, Wasser jenseits
  des Kartenrands auch. Gespielt wie platzierte Quellen (für die Szene am TV, Wände dämpfen). Die Regler je Szene
  (`soundLevels`) und das Vorhören mit der Testfigur kommen mit DC-134. Geprüft: 1021 Tests, Build, echte App
  (Testkarte: Wasserfälle, Bäche, Seen mit ihren Schlüsseln).
  Wasserfall-Übergänge (DM 2026-11-28: keine harte Kante oben und unten): der Fall beginnt 0,4 Feld über der Kante,
  das Wasser rollt weich darüber und bricht erst dann in Streifen; unten läuft er aus, die Gischt reicht 0,45 Feld
  über seinen Fuß. Bench am Ende (`docs/benchmarks/2026-11-28-water.md`, Lauf 2): 60 FPS, 0 verpasst, aber nur in
  3440×1440. Der Wasserfall nimmt dann das Band der Klippenfläche selbst und zieht nur seine Oberkante hoch, so
  reicht er bis zum Fuß. **Abgenommen vom DM (2026-11-29)**, PR #29. Offen: ein Bench-Lauf in 4K am TV.
- ✓ **DC-131 Regel-Engine und Biom Gemäßigt** (E-50, E-51, E-69, E-94): Regel-Schema, Umweltfelder, Streuung,
  Overrides, Dichte-Pinsel, Regel-Debugger; Ribbon-Tab DETAILS.
  Aufgeteilt in drei Pakete nach E-94, jedes vom DM einzeln abgenommen: a) Engine, Umweltfelder, Auto-Boden,
  Punkt- und Cluster-Streuung, Darstellung, TV, erste Objekte; b) Klippen- und Linien-Regeln, Decals, Module, Ufer-Saum;
  c) Overrides, Dichte-Pinsel, Neu würfeln, DETAILS, Debugger, Wald, Emitter, Gemäßigt-Paket, Bench.
  Branch `feature/procedural-forge-phase-4`.
  ✓ **a)** Regel-Engine (`core/build/rules/`): Umweltfelder je Block (Hang, Krümmung, Sonne über den Tag, Feuchte,
  Abstand zu Klippenkante und -fuß, Wasser, Fels; Unbekanntes markiert), Regel-Format mit zod (Punkt und Cluster,
  weiche Bedingungen, Gruppen, Ebenen, Tags, Sicht), Streuung über ein Weltraster je Regel mit Hash aus Karte, Regel
  und Ort (stabile Schlüssel `scatter:<regel>:<i>_<j>:<n>`; Malen ändert nur die Umgebung); spätere Ebenen halten
  Abstand; was die Sicht blockiert, liest nur den Ort selbst (DM und TV gleich). Gemäßigt (`temperate.json`): Auto-Boden
  steil → Erde, feucht und schattig → Moos; Bäume, Totbäume, Findlinge, Büsche, Stämme, Stümpfe, Farne, Gras, Kiesel,
  Blumen, Pilze, Zweige – nach dem Vergleichsbild doppelt so dicht (DM 2026-11-29). 22 Objekte mit Higgsfield,
  freigestellt. Darstellung: Sprites mit Kontaktschatten, Kronen über den Figuren und über einer Figur durchsichtig,
  nichts auf Wandlinien und Türmen, Details folgen beim Malen 0,2 s verzögert. Stämme und Findlinge blockieren die
  Sicht. Der TV rechnet aus seinen Blöcken. Nachtrag (DM 2026-11-29): die Objekte sind auch **eingebaute Assets**
  (`builtin:object/<id>`, Assets-Panel „Eingebaute Objekte“), von Hand gesetzt wirken sie wie gestreute (Sicht am
  Stamm, Krone über den Figuren, auch am TV). Geprüft: 1036 Tests, Build, 29 Bildvergleiche, echte App. Offen: Test
  mit echten TV-Blöcken, Bench am TV (Streuung kostet etwa 17 ms je Block beim Neuberechnen).
  ✓ **b)** Regeln an Klippen und Ufern: neue Regeltypen `hanging` (Efeu, Farn, Wurzeln von der Kante über die Klippenfläche,
  so weit wie die Regel vom Anteil der Höhe sagt) und `talus` (Steine jenseits des Fußes, weiter draußen kleiner) entlang
  der gezeichneten Klippenlinien, je Stützpunkt verschlüsselt; Decal-Ebene (Moosflecken, Laub in Mulden, Pfützen) flach
  unter allem; Schilf und Rohrkolben am Ufer. Gestreutes steht nicht auf dem Klippenband und nicht auf der Kante (aus
  den Stufen gelesen; DM 2026-11-29: diese Abweichung von „nur lokale Felder“ passt). Ufer-Saum je Punkt nach den Biomen
  dort gemischt, Breite aus dem Regel-Paket (`shore`). **Höhleneingang** (DM 2026-11-29: beides): an einem
  Untergrund-Eingang nahe einer Klippe zeigt das Band eine Höhlenöffnung (Fels oder Erde nach Material) – ein geheimer
  erst, wenn gefunden; der TV bekommt nur Öffnungen erkundeter, nicht geheimer oder gefundener Eingänge (Frame
  `caveMouths`, Projektionstest) –, und als eingebautes Objekt von Hand. 10 Bilder mit Higgsfield. Geprüft: 1039 Tests,
  Build, 31 Bildvergleiche, echte App. DM 2026-11-29: passt; Efeu unten und an den Seiten ausgefranst. Nachtrag
  (DM 2026-11-29): **zusammengehörige eingebaute Objekte sind Varianten eines Objekts** (Laubbaum, Totbaum, Strauch,
  Findling, Gras, Blumen, Schilf, Hängende Pflanzen, Höhleneingang, Bodenfleck): eine Kachel im Assets-Panel, V wechselt.
  ✓ **c)** Teil 1 – Karte v18 (ältere Karten ohne Änderung hochgestuft): `derived.regions` nennen eine Regel oder eine
  **Gruppe** (Alles, Bäume, Büsche, Totholz, Steine, Blumen, Bodendeko) mit Faktor 0 bis ×4; `derived.reseeds` sind
  neu gewürfelte Bereiche mit eigenem Seed. Tab DETAILS mit „Dichte“ (Pinsel; Alt malt umgekehrt) und „Neu würfeln“
  (Bereich aufziehen), Alt+Klick entfernt einen Bereich, je ein Undo-Schritt; die Bereiche sind beim Werkzeug umrandet und
  beschriftet. Sichtwände folgen. TV: die Bereiche auf Erkundetes zugeschnitten (Frame `scatterAreas`, Projektionstest).
  Geprüft: 1045 Tests, Build, Bildvergleiche, echte App.
  Teil 2 – einzelne Objekte (E-51): Werkzeug „Objekt“ in DETAILS wählt ein gestreutes Objekt (Ring); Löschen (Entf) bleibt
  gelöscht, Ziehen verschiebt (an die Regel gebunden), V wechselt die Variante, „Fixieren“ friert es ein (die Regeln
  ändern es nicht mehr), „Wie die Regeln es setzen“ nimmt alles zurück – je ein Undo-Schritt, über die stabilen
  Schlüssel in `derived` (`suppressed`, `moved`, `variant`, `pinned`). **Regel-Debugger** in den Eigenschaften: die
  Regel und jede ihrer Bedingungen mit dem Wert am Ort (✓, ~, ✗). Sichtwände folgen. TV: die Overrides von Objekten, die
  im Erkundeten stehen oder dorthin gesetzt wurden (Frame `scatterOverrides`, Projektionstest). Geprüft: 1050 Tests,
  Build, Bildvergleiche, echte App.
  Teil 3 – **Wald** (S8): stehen Kronen dicht (mindestens drei im Umkreis von 3,5 Feldern), wachsen sie zu einem
  geschlossenen Kronendach, darunter liegt ein dunkler Schatten; Bäume haben dafür ein feineres Raster (2,5 Felder) bei
  gleicher Grunddichte, „Dichte“ Bäume ×4 ergibt Wald. **Emitter**: jeder Wald klingt aus seiner Mitte (`builtin:forest`,
  Schlüssel `scatter~forest~<x>_<y>`, E-72). **Verwaiste Overrides** (Objekt wächst dort nicht mehr) bleiben in der
  Datei, wirken nicht und werden im Panel „Objekt“ gezählt; „Entfernen“ räumt sie weg. Geprüft: 1052 Tests, Build,
  32 Bildvergleiche (neu: Wald).
  Nach dem Review: nichts wächst im Fels (auch Unberührtes, wo es Fels ist – Stockwerke, Felskarten); Änderungen an
  Objekten gelten je Stockwerk (DM 2026-11-29: das Stockwerk steht im Schlüssel, `scatter~<stockwerk>:…`; der TV bekommt
  sie ohne); eine Änderung an einem Stamm erreicht den TV, sobald es rund um ihn erkundet ist (seine Mitte liegt in seinen
  eigenen Sichtwänden); kein altes Gelände mehr nach dem Wechsel auf eine Bildkarte; gleiche Objekte geben dieselben
  Arrays (kein Neubacken bei jedem Aufbau, wenn ein Wald oder fixierte Objekte da sind); Fixieren eines Waldbaums ohne
  doppeltes Wachsen; Kopieren einer Karte nimmt neu gewürfelte Bereiche mit; Frame-Grenzen werden eingehalten. 1057 Tests.
  Nachtrag (DM 2026-11-29): große Objekte nur von Hand (E-94); der automatische Wald und sein Klang entfallen, die
  Dichte-Gruppe „Bäume“ ebenso; gestreut wird nur noch Kleinkram, nichts Gestreutes blockiert die Sicht. 1054 Tests.
  **Abgenommen vom DM (2026-11-29).** Bench am TV in 4K: vom DM als erfüllt gemeldet (2026-11-29, ohne Messwerte im Repo).
- ✓ **DC-132 Wege und Übergänge** (E-63, E-95): Bézier-Wege, Wegtypen, Ausweich-Routing, Klippentreppe, Rampe, Leiter,
  Brücke, Steg, Furt; Ribbon-Tab WEGE.
  Aufgeteilt in zwei Pakete nach E-95: a) Wege; b) Übergänge an Klippen und Wasser. Ausweich-Routing später.
  Branch `feature/procedural-forge-phase-5`.
  ◐ a) **Wege**: Tab WEGE, Werkzeug „Weg“ mit Art und Breite (Befehlspanel). Freihand wird zu kubischem Bézier
  (Douglas–Peucker, Catmull-Rom-Anfasser); Enden rasten an andere Wege (½ Feld); ein Ring (Enden zusammen) ist ein Weg.
  Bearbeiten: Weg anklicken, Punkte und Anfasser ziehen, Doppelklick fügt einen Punkt ein (die Kurve behält ihre Form),
  Entf löscht ihn (bei zwei Punkten den Weg), Alt+Mausrad setzt die Breite am Punkt (eine Rückgängig-Stufe je Geste);
  Art, Breite, Punktbreite und Löschen auch im Eigenschaften-Panel. Fünf Arten (Trampelpfad, Feldweg, Kopfstein,
  Steinplatten, Bohlenweg) als Band mit Higgsfield-Textur, Rand je Art ausgefranst, zertrampelter Saum; Steinplatten als
  einzelne Bilder entlang der Linie; die Textur läuft nach der Strecke entlang des ganzen Wegs (DM und TV gleich). Wo drei
  oder mehr Arme zusammenkommen (Wegende an einem Weg, mehrere Enden, Kreuzung), liegt ein runder Platz. Gestreuter
  Kleinkram hält Abstand zum Weg samt Saum. TV: Wegstücke zugeschnitten aufs Erkundete und außerhalb unentdeckter geheimer
  Bereiche, ohne IDs; ein Platz nur, wenn er ganz bekannt ist (Frame `paths`, `plazas`; Projektionstest). Gerade Stücke
  werden ausgedünnt; das Zuschneiden ist zwischengespeichert und sucht Kanten über ein Raster. Liegt ein Weg im Fels,
  verdeckt ihn der Fels. Geprüft: 1065 Tests, Build mit Tisch-Bundle-Prüfung, 33 Bildvergleiche (neu: Wege, Wege nah),
  echte App. Bohlenweg als durchgehendes Band (DM 2026-11-29, Nachtrag E-95). **Abgenommen vom DM (2026-11-29).**
  ◐ b) **Übergänge**: Werkzeug „Übergang“ in WEGE (von Ende zu Ende ziehen; Art automatisch oder fest, Breite) und
  Vorschläge aus Wegen: kreuzt ein Weg eine Klippe oder Wasser, zeigt der Editor dort einen gestrichelten Ghost mit der
  Art, ein Klick übernimmt ihn (`crossings` mit `path`, Art auto); er folgt seinem Weg, solange er in 2 Feldern bleibt.
  Typwahl: Klippe → Treppe (Stein; Erde am Trampelpfad), Feldweg über eine Stufe → Rampe, schmaler als ½ Feld → Leiter;
  Wasser bis 1,5 ft tief, ruhig und höchstens 4 Felder breit → Furt (ein Bach ja, ein Fluss nicht), sonst Brücke (Stein an Kopfstein und Steinplatten, sonst Holz); endet oder beginnt
  der Weg im Wasser → Steg. Treppen reichen vom Fuß des Klippenbands bis knapp über die Kante. Treppen und Rampen öffnen die
  Einweg-Sichtwand der Klippe auf ihrer Breite, Leitern nicht. Gestreuter Kleinkram hält Abstand. Bilder: sieben
  Higgsfield-Bänder (Stein- und Erdtreppe, Leiter, Holz- und Steinbrücke, Steg, Furt), die Rampe im Bild ihres Wegs;
  Brücken, Stege und Leitern werfen einen weichen Schatten, die Furt ist halb durchsichtig. TV: Übergänge zugeschnitten
  aufs Erkundete, außerhalb unentdeckter geheimer Bereiche, ohne IDs (Frame `crossings`). Nach dem Review: Steg auch, wenn ein Weg weit
  draußen im Wasser beginnt; ein Übergang ohne Länge (aus einer Datei) öffnet keine Sicht und fängt keine Klicks; der TV
  bekommt nur Stile, die er kennt. Geprüft: 1075 Tests, Build mit
  Tisch-Bundle-Prüfung, 35 Bildvergleiche (neu: Übergänge, Übergänge nah), echte App (Vorschläge per Mausklick
  übernommen). **Abgenommen vom DM (2026-11-29).**
  Bench am TV in 4K: vom DM als erfüllt gemeldet (2026-11-29, ohne Messwerte im Repo).
- **DC-133 Bearbeitung** (E-58, E-65, E-68, E-96): Auswahl, Kopieren und Einfügen der Absicht, Raster-Patches je
  Ebene, Asset-Sidecar v4, Dateiart `prefab`, Stempel, Verlauf-Panel.
  Aufgeteilt in zwei Pakete nach E-96: a) Ebenen-Patches, Auswahl, Kopieren/Einfügen, Verlauf; b) Prefabs, Stempel,
  Asset-Sidecar v4. Branch `feature/procedural-forge-phase-6`.
  ✓ a) **Ebenen-Patches, Auswahl, Kopieren/Einfügen, Verlauf**:
  - **Ebenen-Patches:** Ist eine Zeichenebene gewählt, malen alle Gelände-Werkzeuge in sie. Dazu gehören Stufe, Boden,
    Biom, Feinhöhe, Böschung, Wasser, Fels, Räume, Füllen und die Quelle. Gemalt wird auf dem Gelände, wie es mit der
    Ebene obenauf aussieht; was sich ändert, wird zum Patch der Ebene. Die Kartenschmiede zeigt die Ebene obenauf, das
    Befehlspanel nennt sie. Wege und Übergänge liegen jetzt auch auf der aktuellen Ebene.
  - **Auswahl** in KARTE › Bearbeiten: Rechteck oder Lasso, Umschalt fügt hinzu, Alt zieht ab, ein Klick hebt sie auf.
  - **Kopieren, Ausschneiden, Einfügen:** Knöpfe oder Strg+C/X/V. Kopiert wird das Raster, wie es mit den Ebenen
    aussieht, die Stufe relativ zum Ankerpunkt (die linke obere Feldecke). Wandlinien, Wege, Bereiche und Hand-Wände
    werden am Rand geschnitten. Öffnungen kommen nur mit ihrem Wandstück, Übergänge folgen ihrem Wegstück. Assets,
    Lichter, Klänge, Räume, Wasserkörper, Fließpfeile und Prefabs kommen nach ihrem Anker. Einfügen mit Ghost am
    Zeiger; das Befehlspanel bietet 90° drehen, spiegeln, Stufen ± und einen weichen Rand. Eingefügt wird in die
    aktuelle Ebene und das aktuelle Stockwerk, mit neuen IDs, auch in einen anderen Karten-Tab. Ausschneiden setzt das
    Raster auf schlichten Boden zurück. Die Zwischenablage liegt nur im Speicher.
  - **Verlauf-Panel** (Dock, Kartenschmiede unten): Die Schritte heißen nach ihrem Werkzeug; ein Klick springt
    zurück oder vor.
  - Geprüft: Tests (Kern: Ebenen-Patches, Raster kopieren/einfügen mit Drehen, Biome nach Namen, Feder; Kampagne:
    Ebene „Damm gebrochen“ am TV an/aus, Kopieren/Ausschneiden/Einfügen, Verlauf), Build, 35 Bildvergleiche, echte
    App, 1094 Tests.
  - Nach dem Review:
    - Eingefügtes landet immer auf der aktuellen Ebene und dem aktuellen Stockwerk, auch wenn es von einem anderen kam.
    - Eine Tür neben ihrer Wandlinie kommt mit, Übergänge mit ihrem Wegstück.
    - Ausschneiden lässt unberührte Linien und Wege genau, wie sie waren. Türen und Übergänge jenseits des Schnitts
      bleiben an ihrem Stück.
    - Kopieren mit großem Lasso bleibt schnell.
    - Ohne Auswahl oder Zwischenablage meldet das Protokoll den Grund.
  - **Abgenommen vom DM (2026-11-29).**
  ✓ b) **Prefabs, Stempel, Asset-Sidecar v4**:
  - **Asset-Sidecar v4** (Migration 3 → 4 Identität), im Asset-Editor unter „Smart Asset“:
    - Grundfläche: hält Kleinkram fern, DM und TV.
    - Boden darunter: eine Bodenklasse im Kreis, abgeleitet; wandert mit dem Asset, Kopieren nimmt sie nicht mit.
    - Geräusch: eine Klangquelle je Platzierung, nur im Orchestrator.
    - Schatten nach Höhe, weg vom Licht.
    - Farbe variiert je Platzierung.
    - „Steht auf“ und „Nur im Biom / auf Boden / eben“: Setzen lehnt mit Begründung ab, Stempeln lässt die Stelle frei.
  - **Prefabs** (`library/<name>.prefab.json` v1):
    - „Als Prefab speichern“ in KARTE › Bearbeiten nimmt Gelände (wie gemalt, mit den gezeigten Ebenen) und Assets
      der Auswahl; anderes bleibt draußen, das Protokoll sagt es.
    - Im Assets-Panel unter „Prefabs“ gesetzt als verknüpfte Instanz: auf einer Feldecke, in Vierteln gedreht, mit
      Vorschau.
    - Eine Instanz zeigt ihr Raster und ihre Assets überall (Zeichnung, Sicht, Licht, Klang, TV), schreibt nichts
      in die Karte und ändert sich mit ihrer Datei.
    - In der Kartenschmiede nur als Ganzes änderbar: verschieben, drehen (R) und spiegeln (F) an Ort und Stelle,
      löschen, „Auflösen“ (backt in ihre Ebene ein, Assets mit neuen IDs).
    - Instanzen zeigen einen feinen Umriss, die gewählte einen festen.
  - **Mitgeliefert:** Lagerplatz, Brunnen, Holzstapel, Steinkreis.
    - Gebaut aus fünf neuen eingebauten Objekten: Lagerfeuer mit Licht, Klang und Erde; Brunnen; Holzstapel;
      Menhir, der die Sicht sperrt; Schlafrolle. Bilder mit Higgsfield, Herkunft im Textur-README.
    - Beim ersten Setzen werden sie in die Bibliothek kopiert.
  - **Stempel:**
    - Klick setzt eins, Ziehen setzt eins je Abstand (Felder, oder nach Größe); ein Strich ist ein Schritt Rückgängig.
    - Zufall für Variante (auch eingebaute Gruppen), Drehung, Größe, Spiegelung; R und Umschalt+R drehen, F spiegelt.
    - Asset-Platzierungen haben dafür das optionale Feld `flip`. Gespiegelt wird auch beim Einfügen und in
      Prefabs. Ein gesetztes Asset spiegelt F oder ein Knopf um seinen Anker.
  - **Nebenbei behoben:** Ausschneiden, das eine ganze Liste leerte (etwa den einzigen Weg), ließ sie stehen.
  - **Geprüft:**
    - Tests: Kern; Kampagne für Sidecar v4, Prefabs, Stempel und Spiegeln, inkl. TV mit Ebene an und aus.
    - Build, 35 Bildvergleiche.
    - Echte App: Editor, Instanzen mit Maus und Tastatur, mitgelieferte Prefabs, Stempel-Strich.
    - Vergleichsbild im Ordner Testbilder (`dc133b-prefabs`).
  - Nach dem Review:
    - Der TV bekommt das Raster von Prefab-Instanzen und den Boden unter Assets, wie der DM ihn sieht, auch nur
      in Erkundetem (vorher bekam er nur das gemalte Raster).
    - Farbvarianten in festen Stufen (5 Farbtöne, 3 Helligkeiten): Platzierungen teilen sich die Bilder.
      Vorher hatte jede Platzierung eine eigene Textur.
    - Die Vorschau eines gespiegelten Prefabs liegt, wo der Klick es setzt.
    - Ein Strich mit einem Klang setzt nur eine Quelle.
    - Auflösen behält die Stufen, wie sie mit den Ebenen zu sehen waren; Biome des Prefabs kommen in die
      Palette, solange Platz ist.
    - Prefab-Dateien werden auf Größe und Reichweite geprüft.
    - „Steht auf: Wand“ zählt nur Wandlinien gezeigter Ebenen.
  - **Abgenommen vom DM (2026-11-29).**
  - Bench am TV in 4K mit Ebene: vom DM als erfüllt gemeldet (2026-11-29, ohne Messwerte im Repo).
  - Offen: Holzstapel noch leicht schräg (Higgsfield-Guthaben leer); ein dritter Versuch, sobald wieder Guthaben da ist.
- **DC-134 Stimmung und Klang** (E-71, E-72, E-97): Sonnenhöhe, Tageszeit, Jahreszeit, Wetter, Dunst, Wolken, Nacht;
  abgeleitete Klangquellen, Vorhören mit der Testfigur. Ein Paket nach E-97, Branch `feature/procedural-forge-phase-7`.
  ✓ **Stimmung und Klang** (vom DM abgenommen 2026-11-29):
  - **Stimmung** (Karte `mood`, Szene v15 mit eigener `mood` darüber, Migration 14 → 15 Identität):
    - Panel „Stimmung“ in Kartenschmiede (Karte, dazu die Lichtrichtung) und Orchestrator (Szene, „Wie Karte“).
    - Tageszeit (Morgen, Mittag, Abend, Dämmerung, Nacht) setzt Sonnenhöhe, Lichtfarbe und Helligkeit; die
      Sonnenhöhe lässt sich auch von Hand setzen.
    - Live am TV, nur die Optik. Nacht auf einer hellen Karte zeigt einen Hinweis.
  - **Licht:**
    - Die Sonnenhöhe wirkt auf Schummerung, Schattenwurf, Wandschatten und Asset-Schatten (bei tiefer Sonne
      länger).
    - Die Stimmungsfarbe liegt über Karte und Assets, unter Licht, Figuren und Nebel. Wo Lichter leuchten, weicht
      sie: Nachts tragen die Lichter die Szene. Baumkronen über den Figuren werden mit getönt. Videokarten
      bleiben ohne Stimmungsfarbe.
  - **Atmosphäre:**
    - Wolkenschatten ziehen mit dem Wind.
    - Dunst in Bänken (nachts bläulich), sparsame Regenstreifen und Schneeflocken – über den Figuren, unter dem
      Nebel.
    - Regen: Ringe auf dem Wasser, Boden etwas dunkler.
    - Alles bewegt sich, solange „bewegt sich“ der Karte an ist; der Schalter kommt jetzt auch im TV an.
  - **Jahreszeit:**
    - Gras, Moos, Laub und die gestreuten Pflanzen werden eingefärbt.
    - Im Winter (und bei Schneefall) liegt der Schnee des Winter-Bioms auf offenem Boden, fleckig. Wege, Wasser,
      Böden in Räumen und Klippen bleiben frei.
    - Im Winter friert stehendes Wasser, in jedem Biom.
    - Die Streuung folgt der Jahreszeit: Frühling mehr Blumen, Herbst Laub und Pilze, Winter kaum Grün. Es wird
      nur ausgedünnt, was bleibt, steht, wo es stand. DM und TV rechnen gleich.
  - **Klang** (E-72):
    - Wind über hohem, offenem Gelände (bei Regen und Schnee lauter, nicht unter der Erde).
    - Wald, wo drei oder mehr Bäume beieinanderstehen.
    - Tropfen in Höhlen (Felskarten, Untergrund).
    - Regen überall, in gebauten Räumen gedämpft.
    - Feste Schlüssel aus der Lage. Im Panel „Kartenklänge“ unter „Von der Karte“ mit Lautstärke und Stumm je
      Szene (`soundLevels`).
    - In der Kartenschmiede hört die Testfigur der Leck-Prüfung (E-43).
    - Sumpf, Nachtklänge und Raumton erst mit eigenen Loops (eigene Aufgabe).
  - **Geprüft:**
    - Tests: Kern; Kampagne für Stimmung und Klang.
    - Build; 41 Bildvergleiche (neu: Morgen, Abend, Nacht, Regen, Schnee, Herbst).
    - Echte App: Abend, Nacht, Regen, Winter, Panel.
    - Vergleichsbild im Ordner Testbilder (`dc134-stimmung`).
    - Bench-Szene unter Nacht, Regen, Dunst und Wolken.
  - **Nach dem Review:**
    - Stimmungsfarbe und Atmosphäre liegen auch auf Karten mit verschobenem Ursprung richtig.
    - Sonnenhöhe und Lichtrichtung wirken beim Loslassen des Reglers (jeder Zwischenwert hätte Schummerung und
      Schatten neu gerechnet und den TV ruckeln lassen); Dunst und Wolken folgen dem Regler live. Ein Regler gibt
      einen Rückgängig-Schritt je Griff oder Tastendruck, ein Klick ohne Änderung keinen.
    - Unter der Erde (Untergeschoss, Felskarte) kein Wetter, keine Wolken, keine Jahreszeit – weder im Bild noch im
      Klang; der Dunst bleibt als Höhlennebel. Das Panel behält die Werte der Karte.
    - Wind misst die Höhe vom üblichen Boden der Karte (häufigste Stufe), nicht vom tiefsten Punkt: eine einzelne
      Grube macht das Land ringsum nicht windig.
    - Die Stimmungsebene wird nur bei neuer Größe neu gebaut, sonst tauscht sie die Lichtmaske; Geometrie und
      Shader werden freigegeben.
  - **Abnahme:** Test durch den DM. Bench der Gelände-Szene unter Nacht, Regen, Dunst und ziehenden Wolken: 60 FPS,
    keine verpassten Frames, p99 17,6 ms (gemessen in 3440 × 1440, nicht in 4K).
- **DC-135 Export** (E-74): Bild, Foundry-Szene, UVTT, Druck als PNG-Serie (O-A4, O-A5).
- **DC-136 Haus-Generator im Asset-Editor** (E-64).
- **DC-137 Weitere Biome, Generator neu, Stil-Modell** (E-66, E-69, E-75): Dungeon/Höhle, Sumpf, Wüste, Winter;
  Generator für Dungeon, Höhle und Wildnis; Stil-LoRA (O-A8).

---

## 4. Offene Punkte

Aus dem Plan der prozeduralen Kartenschmiede (`docs/KARTENSCHMIEDE-PROZEDURAL.md` A.12), zu klären im genannten
Task:

- ✓ **O-A1** Grenzwert für die Rastergröße in der `.map.json`; ab wann eine Binärdatei (E-55) – entschieden: E-83
- **O-A2** Sichtmodell für Fallgitter (offen/zu) und Schießscharte („eingeschränkt“) – entschieden: E-92
- **O-A3** Untergrund: eigener Nebel oder Kartennebel, Überblendung, Verweis auf tiefere Karten – entschieden: E-92
- **O-A4** Druckauflösung: 256 dpi (Master) oder Hochskalieren auf 300 dpi – DC-135
- **O-A5** Foundry-Zielversion (v12 oder v13) – DC-135
- **O-A6** Bildverarbeitung der Entwickler-Pipeline: über Chromium (Playwright) oder mit `sharp` – vor der
  Asset-Produktion
- ✓ **O-A7** Standard-Geländebiom neuer Karten aus `fogBiome` – entschieden: E-78
- **O-A8** Lizenz der Higgsfield-Ausgaben für Auslieferung und späteren Verkauf; Rechte an einem Stil-LoRA – vor DC-137

Neue Fragen werden mit `/topic-interviewer` geklärt und als E-… in Abschnitt 1 eingetragen.
