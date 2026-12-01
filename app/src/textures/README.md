# Starter set of textures (E-102, DC-153)

The built-in pack "Grundset" of the texture library: the project's own textures from the earlier Map Forge
(branch `archive/kartenschmiede-v1`, `app/src/render/build/textures/`), sorted by kind and subkind
(`<kind>/<subkind>/<name>.webp`, E-106 §4.4, DC-173). A file is addressed as
`library/packs/Grundset/textures/<kind>/<subkind>/<name>` once the app has copied the pack (E-102); `<name>.1.webp`,
`.2.webp` … are variants of `<name>` (same palette and scale). Maps made with the first set (`Grundset/<kind>/<name>`)
find the files in their new places (`STARTER_MOVED` in `builtin.ts`).

| Folder | What | From the archive |
|---|---|---|
| `terrain/` (by biome) | ground textures, square and seamless; `<biome>-<class>` form the biome sets (`temperate`, `desert`, `swamp`, `winter`, `dungeon` × grass, tallgrass, earth, rock, gravel, moss, leaves, paving, snow), `<biome>-ground` the biome's base ground | `terrain-<biome>-<class>`, `terrain-ground-<biome>`, `ground-*` |
| `patterns/` | floors and surfaces for pattern areas, square and seamless; also water, ice and cliff faces (water itself is drawn with colours, as in Dungeondraft) | `floor-*`, `water-river`, `water-deep`, `water-ice`, `cliff-*` |
| `walls/` | walls from above: blocks of stone, rock, brick, wood (square) and line structures cut out, seamless along their length (palisade, fence, drystone, hedge, castle) | `wall-*`, `line-*` |
| `openings/` | doors (wood, iron, a door leaf), portcullis, window, rubble of a breach – from above, cut out | `door-*`, `part-door`, `part-rubble` |
| `paths/` | strips seamless along their length: trail, track, cobblestone, boardwalk, flagstone and crossings (bridges, ford, jetty, ladder, stairs); the archive's cliff bands (`band-*`) are not part of the set (DM 2026-11-30) | `path-*`, `crossing-*` |
| `materials/` | shore hems per biome and shore details (reeds, stones) | `shore-hem-*`, `shore-*` |

The archive's objects (scatter objects, growth, pillars, tower, cornerstone, foam) are assets, not textures; they
come with the built-in assets of the vault.

Only pictures whose rights allow shipping them in this public repository belong here.

## Origin

The eleven wall, floor and part pictures were generated for this project with Higgsfield (model Seedream 5.5) on
2026-11-26, on the DM's Higgsfield plan, which the DM confirmed allows shipping them in this public
repository. Pillar and corner stone were generated a second time to get a strict top-down view.
They were scaled to their slot size and converted to WebP; no third-party picture was used.
The six cliff and growth pictures and the five grounds were generated the same way on 2026-11-26 (DC-107d).
The three water pictures were generated the same way on 2026-11-26 (DC-107f).
The two shore pictures were generated the same way on 2026-11-26 (DC-107g).
The five floor-brush pictures were generated the same way on 2026-11-26 (DC-107b).
The 69 variant pictures (`*.1/2/3.webp` of all floors, grounds, walls, cliffs and water surfaces)
were generated the same way on 2026-11-26 (DC-119a).
The five cliff bands (since replaced by the material bands, DC-128e2) and five terrain grounds (E-87) were generated the same way on 2026-11-27 (DC-127, DC-128b) and
accepted by the DM next to a reference picture; the DM's plan allows shipping them here.
The 35 ground classes of the five terrain biomes, a variant of each but paving (laid stones in two sizes look wrong
side by side, DM 2026-11-27) and a variant of each terrain ground were generated the same way on 2026-11-27
(DC-128c) and accepted by the DM per biome.
The 156 cliff band modules (`band-*`, E-90) of all 13 materials were generated the same way on 2026-11-28
(DC-128e2) and accepted by the DM per material: the smooth face A per material after the accepted sandstone band,
its higher bands after its low one, the other modules as edits of A at the same aspect; cut and joined to A's
columns offline (built walls over a few pixels only, so posts and joints do not double).
The five line strips and the tower (E-92, DC-129b) were generated the same way on 2026-11-28: first on ground, then
edited by Higgsfield onto a plain white background, cut out (white made transparent) and made seamless offline.
The four opening pictures, the pillar and the rubble (E-92, DC-129c) were generated the same way on 2026-11-28, directly
on a plain white background, and cut out offline.
The ice and the five shore hems (E-93, DC-130d) were generated the same way on 2026-11-28 (model Seedream 5.5, 2k,
scaled to 512 px WebP offline); the water's foam and the spray at waterfalls use the foam picture of DC-107f.
The 22 scatter objects of Gemäßigt (E-94, DC-131a) were generated the same way on 2026-11-29 (Seedream 5.5, on a
plain white background; log and stump a second time for a strict top-down view) and cut out offline: the white
connected to the border and large enclosed areas of nearly pure white became transparent, small light spots stayed.
The eight pictures of package b (E-94, DC-131b) were generated the same way on 2026-11-29: ivy, fern and roots hanging
(front view, cut to their box so their top lies on a cliff's edge), reeds and cattails, and three ground decals (moss,
leaves, puddle).
The five path pictures (E-95, DC-132a) were generated the same way on 2026-11-29: four strips (trail, track,
cobblestone, boardwalk) seen from above, made seamless along their length offline by a cross-fade of their ends and
scaled to 1024 × 256 WebP, and one flagstone on a plain white background, cut out offline.
The seven crossing pictures (E-95, DC-132b) were generated the same way on 2026-11-29: six strips (stone and earth
stairs, wood and stone bridge decks, a jetty, a ford) seen from above, made seamless along their length offline and
scaled to 1024 × 256 WebP; the ladder on a plain white background (a second time, the first had numbers on it), cut
out offline and made seamless the same way.
The five objects of the shipped prefabs (E-96, DC-133b: campfire, well, woodpile, standing stone, bedroll) were
generated the same way on 2026-11-29 (Seedream 5.5, 2k, on a plain white background; campfire and woodpile a second
time for a view from above) and cut out offline like the scatter objects.
