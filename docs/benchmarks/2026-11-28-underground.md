# Renderer-Benchmark – 2026-11-28, Gelände-Szene mit Untergrund (DC-129e)

**Aufbau:** Mac des DM (Apple M5), TV 3840×2160 bei 59,9 Hz, devicePixelRatio 1.
`VITE_BENCH_SCENE=terrain npm run bench`, gleiche Karte und Kamera wie im Bericht
[2026-11-28-terrain](2026-11-28-terrain.md), dazu neu:

- Die gemauerten Räume der Karte haben jetzt Steinplatten (DC-129d).
- Ein Untergrund (E-62, A.8) wird gezeigt, so wie der TV ihn zeigt:
  - Ein Höhlengang windet sich quer über die ganze Karte, mit vier Höhlen und drei gemauerten Hallen.
  - Er liegt in einem eigenen Renderer oben, mit lebendem Nebel (Mittel) und den 20 Tokens.
  - Er ist mit weichem Rand auf seinen Umriss maskiert.
- Darunter liegt die ganze Karte in einem zweiten Renderer, abgedunkelt.

`VITE_BENCH_UNDERGROUND=off` lässt den Untergrund weg. Dann gibt es einen Renderer, die Tokens
stehen auf der Karte.

Gemessen wurde nach 5 s Aufwärmen 30 s lang. Ein Bild verpasst einen Refresh, wenn sein Abstand
über dem 1,5-Fachen des gemessenen Refresh-Abstands liegt.

Die Läufe sind nicht mit Lauf 2 des Gelände-Berichts vergleichbar: Die Szene ist schwerer.

## Läufe

| Lauf | Variante | FPS | p50 | p95 | p99 | max | Verpasste Refreshes | Budget (≤ 1 %) |
|---|---|---|---|---|---|---|---|---|
| 1 | Untergrund, Maske als SVG je Bild | 49,57 | 17 ms | 33 ms | 34 ms | 67 ms | 311 / 1487 (20,9 %) | nicht erfüllt |
| 2 | Untergrund, Maske als Bild, nur verschoben | 48,83 | 17 ms | 33 ms | 34 ms | 50 ms | 334 / 1465 (22,8 %) | nicht erfüllt |
| 3 | ohne Untergrund | 60,00 | 17 ms | 18 ms | 18 ms | 18 ms | 0 / 1801 (0 %) | erfüllt |
| 4 | Untergrund, Karte darunter in halber Auflösung, Nebel dort ruhend | 60,00 | 17 ms | 17 ms | 18 ms | 18 ms | 0 / 1800 (0 %) | **erfüllt** |

## Ursache

In Lauf 1 und 2 fiel etwa jedes vierte Bild aus, gleichmäßig über die ganze Messung. Das deutet
auf eine dauerhafte Last von rund 20 % über dem Budget, nicht auf einzelne Aussetzer.

- **Die Maske war es nicht.** In Lauf 1 entstand der weiche Rand bei jeder Kamerabewegung als
  unscharfes SVG in voller Größe neu. In Lauf 2 ist er ein kleines, einmal weichgezeichnetes Bild
  je Umriss, das nur verschoben und skaliert wird (`table/softMask.ts`). Das Ergebnis blieb
  gleich. Der Umbau bleibt trotzdem, er spart Rechenzeit auf dem Prozessor.
- **Die Böden waren es nicht.** Lauf 3 hält das Budget mit den Steinplatten.
- **Der zweite Renderer war es.** Die Karte unter dem Untergrund wurde noch einmal in voller
  4K-Auflösung gezeichnet, mit Boden, Klippen und einem zweiten lebenden Nebel. Dasselbe gilt
  für jedes Stockwerk über einem anderen (E-40). Das war bisher nie gemessen worden.

## Behebung

Entscheidung des DM, 2026-11-28: Ein Stockwerk, das unter einem anderen gezeigt wird, zeichnet
der TV (und das DM-Fenster) jetzt so:

- **in halber Auflösung**, als Faktor `BENEATH_RESOLUTION` in `table/TableView.tsx`
- **mit ruhendem Nebel**: weicher Rand, kein lebender Nebel, kein Treiben (`stillFog` in
  `render/fogOptions.ts`)

Das gilt für die abgedunkelte Karte um einen Untergrund und für die weichgezeichneten Stockwerke
unter einem Stockwerk.

Lauf 4 zeigt, dass das Budget damit gehalten wird, über den ganzen Zyklus von der gebackenen
Fernsicht bis zur Spielnähe.
