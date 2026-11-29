# Textures of drawn walls (E-33)

Pictures here are shipped with the app and used by `../textures.ts`. A slot without a picture gets a
generated pattern, so every slot is optional. File name = slot, `.webp` (preferred) or `.png`.

| Slot | What | Form |
|---|---|---|
| `wall-dungeon-stone` | top of a wall of cut stone blocks | square, seamless, ~512 px |
| `wall-cave-rock` | natural rock | square, seamless, ~512 px |
| `wall-brick` | brickwork | square, seamless, ~512 px |
| `wall-wood` | planks / palisade from above | square, seamless, ~512 px |
| `floor-dungeon-stone` | flagstone floor | square, seamless, ~512 px |
| `floor-cave-rock` | rough rock floor | square, seamless, ~512 px |
| `floor-brick` | cobbles / paving | square, seamless, ~512 px |
| `floor-wood` | floorboards | square, seamless, ~512 px |
| `part-cornerstone` | a corner stone from above | square, transparent background, ~256 px |
| `part-pillar` | a round pillar from above | square, transparent background, ~256 px |
| `part-door` | a closed door leaf from above, filling the picture, grain along its width | square, ~256 px |
| `cliff-rock`, `cliff-earth`, `cliff-scree` | faces of cliffs and slopes from above (E-34) | square, seamless, ~512 px |
| `growth-grass`, `growth-bush`, `growth-moss` | plants along the upper edge of cliffs | square, transparent background, ~256 px |
| `ground-grass`, `ground-snow`, `ground-sand`, `ground-ash`, `ground-swamp` | natural ground far from walls, after the biome (E-34) | square, seamless, ~512 px |
| `floor-carpet`, `floor-marble`, `floor-gravel`, `floor-dirt`, `floor-moss` | floors of their own for the floor brush (DC-107b) | square, seamless, ~512 px |
| `shore-reeds`, `shore-stones` | details along shores (E-35) | square, transparent background, ~256 px |
| `water-river`, `water-deep`, `water-foam` | water surfaces and foam (E-35; foam with transparency) | square, seamless, ~512 px |
| `band-<material>-<height>-<module>` | the face of a cliff seen from the front, strata running along it (E-90, `../cliffTextures.ts`): per material (`earth`, `granite`, `limestone`, `sandstone`, `desert-sandstone`, `clay`, `peat`, `cave-rock`, `ice`, `ashlar`, `rubble`, `brick`, `wood`), band height (`low`, `high`, `very-high`) and module (`a`, `b`, `c`, `crack`, `ledge`); every module starts and ends with the same columns of `a`, so any order joins | strip 1024 × 256 / 512 / 768 px, seamless along its width |
| `terrain-ground-<biome>` | the ground of a terrain biome under and over its cliffs (E-87) | square, seamless, 512 px |
| `line-<style>` | a line structure seen from above, cut out (transparent), seamless along its length (E-92, `../wallLineTextures.ts`): `palisade`, `fence`, `drystone`, `hedge`, `castle` (the top of a castle wall with battlements) | strip 1024 px wide, 80–208 px tall |
| `door-wood`, `door-iron`, `door-portcullis`, `door-window` | a closed door leaf (wood, iron), a portcullis in its stone grooves, a window in its stone frame – seen from above, cut out, lying along their width (E-92, `../../pixi/openingLayer.ts`) | 512 px wide |
| `part-pillar-top`, `part-rubble` | the top of a square stone pillar (jambs, archways) and a heap of rubble (breaches), seen from above, cut out | square, 512 px |
| `part-tower` | the open top of a round castle tower seen from above, cut out | square, 512 px, transparent background |
| `water-ice` | the ice of a frozen body of water from above (E-93, `../waterTextures.ts`) | square, seamless, 512 px |
| `shore-hem-<biome>` | the wet hem of a shore and the bed under shallow water, per terrain biome (E-93): `temperate`, `desert`, `swamp`, `winter`, `dungeon` | square, seamless, 512 px |
| `scatter-<id>` | an object the rules scatter (E-94, `core/build/rules/assets.ts`): trees, dead trees, bushes, boulders, logs, stumps, ferns, grass, pebbles, flowers, mushrooms, twigs – seen from above, cut out | square, transparent background, 512 px (trees, logs) or 256 px |
| `terrain-<biome>-<class>` | a ground class as the biome shows it (E-88): `grass`, `tallgrass`, `earth`, `rock`, `gravel`, `moss`, `leaves`, `paving`, `snow` – only where the biome has the class (Teil B §13.1) | square, seamless, 512 px |

A surface slot may bring **variants** as `<slot>.1.webp`, `<slot>.2.webp` … (DC-119a): the variant
sheets (`../variantSheet.ts`) lay them in patches over floors and ground, so large areas stop
repeating one picture. Variants should match their base picture in palette and scale.

Seamless surfaces are blended with themselves when loaded (`seamless`), so small seams are hidden.
Only pictures whose rights allow shipping them in this public repository belong here; record each
picture's origin in `docs/TASKS.md` (DC-107a).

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
