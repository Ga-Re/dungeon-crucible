import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { sceneIssues, type ElementChange } from '../core/persistence';
import { cellsVisibleOnTable, pixelsPerInch, ppiCorrectionFromMeasurement } from '../core/grid';
import { FOG_BIOMES, type TableRotation, type Wall, type WallKind } from '../core/scene';
import { abilityModifier, ABILITIES, CONDITIONS, evaluateEncounter, proficiencyBonusForCr, proficiencyBonusForLevel, xpForCr, type ChallengeRating } from '../core/rules/rules2024';
import { d20Test } from '../core/rules/dice';
import { playerOfToken } from '../core/party';
import type { InteriorTrigger } from '../core/sidecar';
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { TableView, type FrameSource } from '../table/TableView';
import { BIOMES } from '../render/pixi/fog-living';
import { FADE_MAX_SECONDS, FADE_STEP_SECONDS, FOG_EDGE, FOG_MOTION, FOG_QUALITIES, FOG_SPEED, speedOfStep, stepOfSpeed } from '../app/fog-settings';
import { tileCount } from '../render/mapImages';
import { Icon } from '../ui/Icon';
import { SceneSound, SoundProperties, useSoundName } from './SoundPanels';
import { StoreyList } from './StoreyList';
import { TRANSITION_KINDS, type TransitionKind } from '../core/transition';
import { otherEnd } from '../core/stairs';
import {
  addCreatureToken, changeHp, discoverZone, emit, initiativeOrder, markDirty, openMapSettings, removeLight, startAreaCommand, removeToken, toggleLight, updateLight, nextTurn, revealZone, roll, rotateTable, selectToken, selectZone,
  openCreatureTab, selectedPrefabNow, turnPrefab, flipPrefab, dissolvePrefab, deletePrefab, setElementsLayer, setPlacementInteriorTrigger, cycleAssetVariant, deletePlacedAsset, flipPlacedAsset, rotatePlacedAsset, scalePlacedAsset, cleanUpOrphans, currentChanges, resetToMap, toggleHidden, deleteSelectedWalls, flipSelectedCliffs, setWallKind, resetSceneFogEffect, setBiome, setBiomeStrength, setFogLook, setFogMode, setFogOption, toggleDmFog, setTableRotation, state, toggle, toggleBlackout, updateStair, removeStair, setStairScene, entranceOf, updateEntrance, removeEntrance, setEntranceFound, updateWallLine, deleteSelectedWallLine, updateOpening, deleteSelectedOpening, selectedRoomNow, roomEntryOf, roomsOf, ownTerrainShown, updateSelectedRoom, updateSelectedWater, selectedWaterNow, selectedScatterNow, selectedPathNow, updateSelectedPath, setPathNodeWidth, selectPath, deleteSelectedPathPart, selectedCrossingNow, updateSelectedCrossing, deleteSelectedCrossing, cycleScatterVariant, pinSelectedScatter, resetSelectedScatter, deleteSelectedScatter, setSceneVariant, setNextTransition, toggleCondition, updateTable, useStore,
} from '../app/store';
import { WALL_LINE_STYLES } from '../core/build/terrainKeys';
import { OPENING_LOOKS } from '../core/build/openings';
import { OpeningFields } from './OpeningCommandPanel';
import { CROSSING_KINDS, type CrossingKind, PATH_KINDS, type PathKind, ROOM_FLOORS, ROOM_NAME_MAX, WATER_KINDS, type RoomFloor, type WallLine, type WaterKind } from '../core/build/intent';
import { openTable, moveTableTo } from '../app/tableOutput';
import { switchScene } from '../app/campaign';
import { refreshLibraryMaps } from '../app/library';
import { CREATURE_DRAG } from './MapView';
import { VaultBrowser } from './VaultPanels';
import { LayerList } from './LayerList';
import { MapCatalogBrowser, MapDetails } from './MapCatalog';
import { BASE_LAYER } from '../core/layers';
import { BUILTIN_PREFIX, BUILTIN_SFX, masterLevel } from '../app/audio';
import { importAudio, setMaster, setTrackVolume, stopAll, toggleAmbience, trackFileName, triggerSfx } from '../app/soundboard';

/* ---------- Browser ---------- */

export function BrowserPanel() {
  const { t } = useI18n();
  const ws = useStore((s) => s.ws);
  const scene = useStore((s) => s.scene);
  const selZone = useStore((s) => s.selectedZoneId);
  const selTok = useStore((s) => s.selectedTokenId);
  const creatures = useStore((s) => s.creatures);
  const selCreature = useStore((s) => s.selectedCreatureIdx);
  const campaign = useStore((s) => s.campaign);
  const scenes = useStore((s) => s.scenes);
  const scenePath = useStore((s) => s.scenePath);
  const forgeCatalog = useStore((s) => s.forgeCatalog);

  if (ws === 'creatures') {
    return (
      <div className="panel-body">
        <ul className="tree">
          {creatures.map((c, i) => (
            <li key={i}>
              <button className={`tn ${i === selCreature ? 'sel' : ''}`} onClick={() => openCreatureTab(c.id)}>
                <span className="swatch" style={{ background: c.token.ringColor, borderRadius: '50%' }} />
                <span className="nm">{c.name}</span>
                <span className="meta">{c.role === 'pc' ? `${t('creature.level')} ${c.classes?.[0]?.level ?? 1}` : `${t('creature.cr')} ${c.cr ?? '–'}`}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (ws === 'vault') return <VaultBrowser />;
  // The Map Forge's catalog (E-32): its filters.
  if (ws === 'forge' && forgeCatalog) return <MapCatalogBrowser />;
  if (ws === 'atlas') return <div className="panel-body hint">{t('soon.atlas')}</div>;
  return (
    <div className="panel-body">
      {(ws === 'forge' || ws === 'play') && <StoreyList />}
      {(ws === 'forge' || ws === 'play') && <LayerList />}
      <ul className="tree">
        {campaign && (
          <li>
            <div className="tn"><Icon name="folder" /><span className="nm">{campaign.name}</span><span className="meta">{t('campaign.scenes')}</span></div>
            <ul>
              {scenes.map((p) => (
                <li key={p}>
                  <button className={`tn ${p === scenePath ? 'sel' : ''}`} onClick={() => void switchScene(p)}>
                    <Icon name="map" /><span className="nm">{p.replace(/^scenes\//, '').replace(/\.scene\.json$/, '')}</span>
                  </button>
                </li>
              ))}
            </ul>
          </li>
        )}
        <li>
          {ws === 'forge' ? (
            <button className="tn" title={t('tool.mapSettings')} onDoubleClick={() => openMapSettings()} onKeyDown={(e) => e.key === 'Enter' && openMapSettings()}>
              <Icon name="map" /><span className="nm">{scene.map.name}</span>
            </button>
          ) : (
            <div className="tn"><Icon name="map" /><span className="nm">{scene.map.name}</span></div>
          )}
          {/* The variant this scene shows (E-41): start or play state as being edited. */}
          {ws !== 'forge' && (scene.map.variants?.length ?? 0) > 0 && (
            <div className="row browser-variant">
              <label htmlFor="b-variant">{t('variant.label')}</label>
              <select id="b-variant" value={scene.variant ?? ''} onChange={(e) => setSceneVariant(e.target.value || null)}>
                <option value="">{t('variant.base')}</option>
                {scene.map.variants!.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
          )}
          <ul>
            {scene.zones.map((z) => (
              <li key={z.id}>
                <button
                  className={`tn ${z.id === selZone ? 'sel' : ''}`}
                  onClick={() => selectZone(z.id)}
                  // Map Forge: double-click or Enter edits the area.
                  onDoubleClick={() => ws === 'forge' && startAreaCommand(z.id)}
                  onKeyDown={(e) => e.key === 'Enter' && ws === 'forge' && startAreaCommand(z.id)}
                >
                  <span className="swatch" style={{ background: z.color }} />
                  <span className="nm">{z.name}</span>
                  {z.secret && !z.discovered && <span className="meta" style={{ color: 'var(--arcane)' }}>{t('area.secret')}</span>}
                </button>
              </li>
            ))}
          </ul>
        </li>
        {ws !== 'forge' && <li>
          <div className="tn"><Icon name="users" /><span className="nm">Tokens</span><span className="meta">{scene.tokens.length}</span></div>
          <ul>
            {scene.tokens.map((k) => (
              <li key={k.id}>
                <button className={`tn ${k.id === selTok ? 'sel' : ''}`} onClick={() => selectToken(k.id)}>
                  <span className="swatch" style={{ background: k.ringColor, borderRadius: '50%' }} />
                  <span className="nm">{k.name}</span>
                  <span className="meta">{k.hp}/{k.maxHp}</span>
                </button>
              </li>
            ))}
          </ul>
        </li>}
      </ul>
      {selZone && <ZoneActions id={selZone} />}
      {ws !== 'forge' && <SceneChanges />}
      {ws !== 'forge' && <>
      <div className="sec" style={{ marginTop: 12 }}>{t('browser.creatures')}</div>
      <ul className="tree">
        {creatures.map((c, i) => (
          <li key={i}>
            <div className="tn" draggable onDragStart={(e) => { e.dataTransfer.setData(CREATURE_DRAG, String(i)); e.dataTransfer.effectAllowed = 'copy'; }} style={{ cursor: 'grab' }}>
              <span className="swatch" style={{ background: c.token.ringColor, borderRadius: '50%' }} />
              <span className="nm">{c.name}</span>
              <span className="meta">{c.role === 'pc' ? t('init.pc') : `${t('creature.cr')} ${c.cr ?? '–'}`}</span>
              <button className="ab-btn" title={t('creature.addToMap')} onClick={() => addCreatureToken(i)}><Icon name="plus" /></button>
            </div>
          </li>
        ))}
      </ul>
      </>}
    </div>
  );
}

function ZoneActions({ id }: { id: string }) {
  const { t } = useI18n();
  const z = state.scene.zones.find((q) => q.id === id);
  if (!z) return null;
  return (
    <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
      {z.secret && !z.discovered ? (
        <button className="btn sm" onClick={() => discoverZone(id)}><Icon name="eye" />{t('tool.revealRoom')}</button>
      ) : (
        <button className="btn sm" onClick={() => revealZone(id)}><Icon name="room" />{t('tool.revealRoom')}</button>
      )}
    </div>
  );
}

/**
 * The scene's changes of the map (DC-103): hidden, changed and scene-own elements with "show
 * again" / "reset to map", and the changes that no longer fit the map, with "clean up".
 */
function SceneChanges() {
  const { t } = useI18n();
  const changes = useStore(() => currentChanges());
  const scene = useStore((s) => s.scene);
  const mapDoc = useStore((s) => s.mapDoc);
  const sceneDoc = useStore((s) => s.sceneDoc);
  const assetInfo = useStore((s) => s.assetInfo);
  const [confirm, setConfirm] = useState(false);
  const soundName = useSoundName();
  const issues = useMemo(() => (mapDoc && sceneDoc ? sceneIssues(mapDoc, sceneDoc) : { orphaned: [], invalid: [] }), [mapDoc, sceneDoc]);
  const stale = [...issues.orphaned, ...issues.invalid];
  if (changes.length === 0 && stale.length === 0) return null;
  const nameOf = (c: ElementChange): string => {
    if (c.kind === 'zones') return [...scene.zones, ...scene.hidden.zones].find((z) => z.id === c.id)?.name ?? c.id;
    if (c.kind === 'lights') return t('changes.light');
    if (c.kind === 'sounds') {
      const x = [...scene.sounds, ...scene.hidden.sounds].find((q) => q.id === c.id);
      return x ? soundName(x.sound) : t('sound.title');
    }
    if (c.kind === 'assets') {
      const a = [...scene.map.assets, ...scene.ownAssets, ...scene.hidden.assets].find((x) => x.id === c.id);
      return (a && assetInfo[a.assetPath]?.name) ?? t('panel.asset');
    }
    const w = [...scene.walls, ...scene.hidden.walls].find((x) => x.id === c.id);
    return w ? t(`wall.kind.${w.kind}` as MessageKey) : c.id;
  };
  return (
    <>
      <div className="sec" style={{ marginTop: 12 }}>{t('changes.title')}</div>
      <ul className="tree">
        {changes.map((c) => (
          <li key={c.id}>
            <div className="tn">
              <Icon name={c.kind === 'walls' ? 'wall' : c.kind === 'zones' ? 'zone' : c.kind === 'assets' ? 'box' : c.kind === 'sounds' ? 'music' : 'light'} />
              <span className="nm">{nameOf(c)}</span>
              <span className="meta">{t(`changes.${c.status}` as MessageKey)}</span>
              {c.status === 'hidden' && <button className="ab-btn" title={t('changes.show')} aria-label={`${t('changes.show')}: ${nameOf(c)}`} onClick={() => toggleHidden(c.id)}><Icon name="eye" /></button>}
              {c.status === 'changed' && <button className="ab-btn" title={t('changes.reset')} aria-label={`${t('changes.reset')}: ${nameOf(c)}`} onClick={() => resetToMap(c.id)}><Icon name="reset" /></button>}
            </div>
          </li>
        ))}
      </ul>
      {stale.length > 0 && (
        <div className="library-confirm" role="status">
          <p>{t('changes.orphaned', { n: stale.length })}</p>
          <p className="hint">{t('changes.orphanedHint')}</p>
          <p className="hint mono">{stale.join(', ')}</p>
          {confirm ? (
            <>
              <p>{t('changes.cleanUpConfirm', { n: stale.length })}</p>
              <div className="library-buttons">
                <button className="btn sm danger" onClick={() => { cleanUpOrphans(); setConfirm(false); }}>{t('changes.cleanUp')}</button>
                <button className="btn sm" onClick={() => setConfirm(false)}>{t('start.cancel')}</button>
              </div>
            </>
          ) : (
            <div className="library-buttons"><button className="btn sm" onClick={() => setConfirm(true)}><Icon name="trash" />{t('changes.cleanUp')}</button></div>
          )}
        </div>
      )}
    </>
  );
}

/* ---------- Properties (Map Forge) ---------- */

export function PropertiesPanel() {
  const forgeCatalog = useStore((s) => s.ws === 'forge' && s.forgeCatalog);
  // The Map Forge's catalog (E-32): the picked map's details.
  return forgeCatalog ? <MapDetails /> : <MapProperties />;
}

function MapProperties() {
  const { t } = useI18n();
  const map = useStore((s) => s.scene.map);
  const selZone = useStore((s) => s.selectedZoneId);
  const file = useStore((s) => s.mapFileName);
  const ambient = useStore((s) => s.scene.ambient);
  const selLight = useStore((s) => s.selectedLightId);
  const light = useStore((s) => s.scene.lights.find((l) => l.id === selLight));
  const selSound = useStore((s) => s.selectedSoundId);
  const selStair = useStore((s) => s.selectedStairId);
  const selEntrance = useStore((s) => s.selectedEntrance);
  const selLine = useStore((s) => s.selectedWallLine?.id ?? null);
  const selOpening = useStore((s) => s.selectedOpening);
  const selRoom = useStore((s) => s.selectedRoom);
  const selWater = useStore((s) => s.selectedWater);
  const selScatter = useStore((s) => s.selectedScatter);
  const selPath = useStore((s) => s.selectedPath?.id ?? null);
  const selCrossing = useStore((s) => s.selectedCrossing);
  const selPrefab = useStore((s) => s.selectedPrefab);
  const zone = state.scene.zones.find((z) => z.id === selZone);
  const selWalls = useStore((s) => s.selectedWallIds);
  const placedAsset = useStore((s) => s.selectedAssetId);
  const editable = useStore((s) => s.layer === 'map');
  const allWalls = useStore((s) => s.scene.walls);
  const walls = allWalls.filter((w) => selWalls.includes(w.id));
  return (
    <div className="panel-body">
      <div className="sec">{t('panel.map')}</div>
      <div className="row"><label>{t('props.name')}</label><span>{map.name}</span></div>
      <div className="row"><label>{t('mapSettings.type')}</label><span>{t(`mapType.${map.mapType}` as MessageKey)}{map.region ? ` · ${map.region}` : ''}</span></div>
      {map.tags.length > 0 && <div className="row"><label>{t('props.tags')}</label><span className="prop-tags">{map.tags.map((tag) => <span key={tag} className="chip">{tag}</span>)}</span></div>}
      <div className="row"><label>{t('props.file')}</label>{map.drawn ? <span className="hint">{t('props.drawnMap')}</span> : <span className="mono hint">{file}</span>}</div>
      <div className="row"><label htmlFor="p-cell">{t('props.cellSize')}</label>
        <input id="p-cell" type="number" min={10} step={0.5} value={Number(map.grid.cellWidth.toFixed(2))} onChange={(e) => { const v = Number(e.target.value); if (v >= 10) { map.grid = { ...map.grid, cellWidth: v, cellHeight: v }; emit(); } }} />
      </div>
      <div className="row"><label htmlFor="p-ft">{t('props.feetPerCell')}</label>
        <input id="p-ft" type="number" min={1} value={map.grid.feetPerCell} onChange={(e) => { const v = Number(e.target.value); if (v > 0) { map.grid = { ...map.grid, feetPerCell: v }; emit(); } }} />
      </div>
      {map.widthPx > 0 && <div className="row"><label /><span className="hint mono">{map.widthPx}×{map.heightPx} px · {tileCount(map.widthPx, map.heightPx)} GPU tiles</span></div>}
      <div className="row"><label>{t('map.ambient')}</label><span>{t(ambient === 'lit' ? 'ambient.lit' : 'ambient.dark')}</span></div>
      {!editable && <SceneSound />}
      <button className="btn sm" onClick={() => openMapSettings()}><Icon name="sliders" />{t('tool.mapSettings')} …</button>
      {light && (
        <>
          <div className="sec">{t('light.title')}</div>
          <div className="row"><label htmlFor="l-b">{t('light.bright')}</label><input id="l-b" type="number" min={0} step={5} value={light.brightFt} onChange={(e) => updateLight(light.id, { brightFt: Math.max(0, Number(e.target.value)) })} /></div>
          <div className="row"><label htmlFor="l-d">{t('light.dim')}</label><input id="l-d" type="number" min={0} step={5} value={light.dimFt} onChange={(e) => updateLight(light.id, { dimFt: Math.max(0, Number(e.target.value)) })} /></div>
          <div className="row"><label htmlFor="l-c">{t('light.color')}</label><input id="l-c" type="color" value={light.color} onChange={(e) => updateLight(light.id, { color: e.target.value })} /></div>
          <div className="row"><label>{t('light.on')}</label><input type="checkbox" checked={light.on} onChange={() => toggleLight(light.id)} /></div>
          <LayerRow ids={[light.id]} />
          <button className="btn sm danger" onClick={() => removeLight(light.id)}><Icon name="trash" />{t('light.remove')}</button>
        </>
      )}
      {selSound && <SoundProperties id={selSound} />}
      <div className="sec">{t('props.selection')}</div>
      {selPath ? (
        <PathProperties />
      ) : selCrossing ? (
        <CrossingProperties />
      ) : selScatter ? (
        <ScatterProperties />
      ) : selWater ? (
        <WaterProperties />
      ) : selOpening ? (
        <OpeningProperties id={selOpening} />
      ) : selLine ? (
        <WallLineProperties id={selLine} />
      ) : selStair ? (
        <StairProperties id={selStair} />
      ) : selEntrance ? (
        <EntranceProperties id={selEntrance} />
      ) : placedAsset ? (
        <PlacedAssetProperties id={placedAsset} />
      ) : selPrefab ? (
        <PrefabProperties />
      ) : walls.length > 0 ? (
        <WallProperties walls={walls} />
      ) : selRoom && !zone ? (
        <RoomProperties />
      ) : zone ? (
        <>
          <div className="row"><label>{t('props.name')}</label><span><span className="swatch" style={{ background: zone.color }} /> {zone.name}</span></div>
          <div className="row"><label>{t('area.cmd.biome')}</label><span>{zone.biome ? t(`biome.${zone.biome}` as MessageKey) : t('area.cmd.biomeMap')}{zone.secret ? ` · ${t('area.secret')}` : ''}</span></div>
          <LayerRow ids={[zone.id]} />
          <button className="btn sm" onClick={() => startAreaCommand(zone.id)}><Icon name="zone" />{t('area.edit')} …</button>
        </>
      ) : <p className="hint">{t('props.noSelection')}</p>}
    </div>
  );
}

/** The selected room (Map Forge, E-92): its area and style, a name and a floor of its own. */
function RoomProperties() {
  const { t } = useI18n();
  useStore((s) => [s.selectedRoom, s.scene.map.intent]);
  const room = selectedRoomNow();
  if (!room) return null;
  const entry = roomEntryOf(state.scene, roomsOf(state.scene, ownTerrainShown()), room);
  const auto = room.style === 'built' ? 'flagstone' : 'cave';
  return (
    <>
      <div className="row"><label>{t('room.title')}</label><span className="mono hint">{t('room.area', { n: room.areaCells.toFixed(1) })}</span></div>
      <div className="row"><label htmlFor="room-name">{t('props.name')}</label>
        {/* Taken when the field is left: one step of undo for the whole name. */}
        <input id="room-name" key={`${entry?.id ?? 'none'}:${entry?.name ?? ''}`} defaultValue={entry?.name ?? ''} maxLength={ROOM_NAME_MAX} placeholder={t('room.unnamed')} onBlur={(e) => updateSelectedRoom({ name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      </div>
      <div className="row"><label htmlFor="room-floor">{t('room.floor')}</label>
        <select id="room-floor" value={entry?.floor ?? ''} onChange={(e) => updateSelectedRoom({ floor: (e.target.value || null) as RoomFloor | null })}>
          <option value="">{t('room.floor.auto', { floor: t(`room.floor.${auto}` as MessageKey) })}</option>
          {ROOM_FLOORS.map((f) => <option key={f} value={f}>{t(`room.floor.${f}` as MessageKey)}</option>)}
        </select>
      </div>
    </>
  );
}

/** The path selected (Map Forge, E-95): its kind and width, the width at the selected point, delete. */
function PathProperties() {
  const { t } = useI18n();
  const sel = useStore((s) => s.selectedPath);
  useStore((s) => s.scene.map.intent?.paths);
  const cell = useStore((s) => s.scene.map.grid.cellWidth);
  const p = selectedPathNow();
  if (!p || !sel) return null;
  const node = sel.node !== null ? p.nodes[sel.node] : undefined;
  return (
    <>
      <div className="row"><label htmlFor="path-kind">{t('path.kind')}</label>
        <select id="path-kind" value={p.kind} onChange={(e) => updateSelectedPath({ kind: e.target.value as PathKind })}>
          {PATH_KINDS.map((k) => <option key={k} value={k}>{t(`path.kind.${k}` as MessageKey)}</option>)}
        </select>
      </div>
      <div className="row"><label htmlFor="path-width">{t('path.width')}</label>
        <input id="path-width" type="number" min={0.25} max={6} step={0.25} value={Number((p.width / cell).toFixed(2))} onChange={(e) => { const v = Number(e.target.value); if (v > 0) updateSelectedPath({ widthCells: v }); }} />
      </div>
      {node && sel.node !== null && (
        <div className="row"><label htmlFor="path-node-width">{t('path.nodeWidth')}</label>
          <input id="path-node-width" type="number" min={0.25} max={6} step={0.25} placeholder={t('path.nodeWidthAuto')} value={node.w ? Number((node.w / cell).toFixed(2)) : ''} onChange={(e) => setPathNodeWidth(sel.node!, e.target.value ? Number(e.target.value) : null, true)} />
        </div>
      )}
      <button className="btn sm danger" onClick={() => { selectPath(p.id, null); deleteSelectedPathPart(); }}><Icon name="trash" />{t('path.delete')}</button>
    </>
  );
}

/** The selected crossing (Map Forge, E-95): its kind (auto shows what it became) and width; delete. */
/**
 * The prefab instance selected (Map Forge, E-96): its file, and what may be done with it as a
 * whole – turn, mirror, dissolve into the map, delete. Its parts are changed in its file.
 */
function PrefabProperties() {
  const { t } = useI18n();
  useStore((s) => [s.selectedPrefab, s.scene.map.intent?.prefabs, s.prefabs]);
  const sel = selectedPrefabNow();
  if (!sel) return null;
  const { placement: pl, prefab, name } = sel;
  return (
    <>
      <div className="row"><label>{t('prefab.title')}</label><span>{name}</span></div>
      <div className="row"><label>{t('vault.file')}</label><span className="mono hint">{pl.prefab.slice('library/'.length)}</span></div>
      <div className="row"><label>{t('prefab.turn')}</label><span className="hint">{pl.rotation}°{pl.flip ? ` · ${t('prefab.mirrored')}` : ''}</span></div>
      {!prefab && <p className="hint">{t('prefab.missing')}</p>}
      <div className="cmd-row">
        <button className="btn sm" title={t('prefab.turnHint')} onClick={() => turnPrefab(pl.id)}><Icon name="rotate" />{t('paste.rotate')}</button>
        <button className="btn sm" title={t('prefab.flipHint')} onClick={() => flipPrefab(pl.id)}><Icon name="flip" />{t('paste.flip')}</button>
      </div>
      <button className="btn sm" disabled={!prefab} onClick={() => dissolvePrefab(pl.id)}><Icon name="unlink" />{t('prefab.dissolve')}</button>
      <p className="hint">{t('prefab.dissolveHint')}</p>
      <button className="btn sm danger" onClick={() => deletePrefab(pl.id)}><Icon name="trash" />{t('prefab.delete')}</button>
    </>
  );
}

function CrossingProperties() {
  const { t } = useI18n();
  useStore((s) => [s.selectedCrossing, s.scene.map.intent?.crossings, s.scene.map.intent?.paths]);
  const cell = useStore((s) => s.scene.map.grid.cellWidth);
  const sel = selectedCrossingNow();
  if (!sel) return null;
  const { crossing: c, fit } = sel;
  return (
    <>
      <div className="row"><label>{t('crossing.title')}</label><span className="hint">{t(`crossing.kind.${fit.kind}` as MessageKey)}{c.path ? ` · ${t('crossing.fromPath')}` : ''}</span></div>
      <div className="row"><label htmlFor="crossing-kind">{t('crossing.kind')}</label>
        <select id="crossing-kind" value={c.kind} onChange={(e) => updateSelectedCrossing({ kind: e.target.value as 'auto' | CrossingKind })}>
          <option value="auto">{t('crossing.kind.auto')}</option>
          {CROSSING_KINDS.map((k) => <option key={k} value={k}>{t(`crossing.kind.${k}` as MessageKey)}</option>)}
        </select>
      </div>
      <div className="row"><label htmlFor="crossing-width">{t('path.width')}</label>
        <input id="crossing-width" type="number" min={0.25} max={6} step={0.25} value={Number((c.width / cell).toFixed(2))} onChange={(e) => { const v = Number(e.target.value); if (v > 0) updateSelectedCrossing({ widthCells: v }); }} />
      </div>
      <button className="btn sm danger" onClick={() => deleteSelectedCrossing()}><Icon name="trash" />{t('crossing.delete')}</button>
    </>
  );
}

/**
 * The scattered object selected with "Objekt" (Map Forge, E-94): what it is, why its rule put it
 * there (the rule debugger: each condition with the value found), and delete, pin, variant, reset.
 */
function ScatterProperties() {
  const { t } = useI18n();
  useStore((s) => [s.selectedScatter, s.scene.map.intent]);
  const sel = selectedScatterNow();
  if (!sel) return null;
  const { object, explained } = sel;
  const state2 = sel.pinned ? t('scatter.pinned') : sel.moved || sel.variant ? t('scatter.changed') : t('scatter.byRule');
  return (
    <>
      <div className="row"><label>{t('scatter.title')}</label><span>{t(`object.${object.asset}` as MessageKey)}</span></div>
      <div className="row"><label>{t('scatter.state')}</label><span className="hint">{state2}</span></div>
      {explained && (
        <>
          <div className="row"><label>{t('scatter.rule')}</label><span className="mono hint">{explained.rule}</span></div>
          {explained.checks.map((c) => (
            <div className="row" key={c.name}><label className="mono">{c.name}</label><span className="mono hint">{c.value} {c.range} {c.weight >= 1 ? '✓' : c.weight > 0 ? '~' : '✗'}</span></div>
          ))}
        </>
      )}
      <div className="row">
        {sel.variants > 1 && <button className="btn sm" onClick={() => cycleScatterVariant()}><Icon name="next" />{t('placed.variant')}</button>}
        <button className="btn sm" onClick={() => pinSelectedScatter(!sel.pinned)}><Icon name="lock" />{t(sel.pinned ? 'scatter.unpin' : 'scatter.pin')}</button>
      </div>
      <div className="row">
        {(sel.pinned || sel.moved || sel.variant) && <button className="btn sm" onClick={() => resetSelectedScatter()}><Icon name="reset" />{t('scatter.reset')}</button>}
        <button className="btn sm danger" onClick={() => deleteSelectedScatter()}><Icon name="trash" />{t('scatter.delete')}</button>
      </div>
    </>
  );
}

/** The selected water body (Map Forge, E-93): what it is found to be; its kind and level set by hand (empty: as found). */
function WaterProperties() {
  const { t } = useI18n();
  useStore((s) => [s.selectedWater, s.scene.map.intent]);
  const sel = selectedWaterNow();
  if (!sel) return null;
  const { body, entry } = sel;
  const found = body.flowing ? t('water.flowing') : t('water.standing', { ft: (body.levelFt ?? 0).toFixed(1) });
  return (
    <>
      <div className="row"><label>{t('water.title')}</label><span className="hint">{found}</span></div>
      <div className="row"><label htmlFor="water-kind">{t('water.kind')}</label>
        <select id="water-kind" value={entry?.kind ?? ''} onChange={(e) => updateSelectedWater({ kind: (e.target.value || null) as WaterKind | null })}>
          <option value="">{entry?.kind ? t('water.kind.auto') : t('water.kind.autoIs', { kind: t(`water.kind.${body.kind}` as MessageKey) })}</option>
          {WATER_KINDS.map((k) => <option key={k} value={k}>{t(`water.kind.${k}` as MessageKey)}</option>)}
        </select>
      </div>
      <div className="row"><label htmlFor="water-level">{t('water.level')}</label>
        {/* Taken when the field is left: one step of undo; empty: the level found (the spill point). */}
        <input id="water-level" type="number" step={0.25} key={`${entry?.id ?? 'none'}:${entry?.levelFt ?? ''}`} defaultValue={entry?.levelFt ?? ''} placeholder={t('water.level.auto')} onBlur={(e) => updateSelectedWater({ levelFt: e.target.value.trim() === '' ? null : Number(e.target.value) })} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      </div>
    </>
  );
}

/** The selected opening (Map Forge, E-92): kind and look, width in a wall line, delete. */
function OpeningProperties({ id }: { id: string }) {
  const { t } = useI18n();
  const o = useStore((s) => s.scene.map.intent?.openings?.find((x) => x.id === id));
  const cell = useStore((s) => s.scene.map.grid.cellWidth);
  if (!o) return null;
  const value = { kind: o.kind, material: o.material ?? OPENING_LOOKS[o.kind].material, secret: o.secret, hinge: o.hinge ?? 'start', opensTo: o.opensTo ?? 'left' } as const;
  return (
    <>
      <div className="row"><label>{t('opening.title')}</label><span>{t(`opening.kind.${o.kind}` as MessageKey)}</span></div>
      <OpeningFields value={value} onChange={(patch) => updateOpening(id, patch)} />
      {o.wall && (
        <div className="row"><label htmlFor="op-width">{t('opening.width')}</label>
          <input id="op-width" type="number" min={0.25} max={6} step={0.25} value={Number((o.width / cell).toFixed(2))} onChange={(e) => { const v = Number(e.target.value); if (v >= 0.25 && v <= 6) updateOpening(id, { width: v * cell }); }} />
        </div>
      )}
      <button className="btn sm danger" onClick={() => deleteSelectedOpening()}><Icon name="trash" />{t('opening.delete')}</button>
    </>
  );
}

/** The selected wall line (Map Forge, E-92): its style, thickness, castle wall; delete its point or itself. */
function WallLineProperties({ id }: { id: string }) {
  const { t } = useI18n();
  const line = useStore((s) => s.scene.map.intent?.wallLines?.find((l) => l.id === id));
  const point = useStore((s) => s.selectedWallLine?.point ?? null);
  if (!line) return null;
  return (
    <>
      <div className="row"><label htmlFor="wl-style">{t('wallLine.style')}</label>
        <select id="wl-style" value={line.style} onChange={(e) => updateWallLine(id, { style: e.target.value as WallLine['style'] })}>
          {WALL_LINE_STYLES.map((s) => <option key={s} value={s}>{t(`wallLine.style.${s}` as MessageKey)}</option>)}
        </select>
      </div>
      <div className="row"><label htmlFor="wl-thick">{t('wallLine.thickness')}</label>
        <input id="wl-thick" type="number" min={0.05} max={3} step={0.05} value={line.thickness} onChange={(e) => { const v = Number(e.target.value); if (v > 0 && v <= 3) updateWallLine(id, { thickness: v }); }} />
      </div>
      <div className="row"><label htmlFor="wl-fort">{t('wallLine.fortified')}</label><input id="wl-fort" type="checkbox" checked={!!line.fortified} onChange={(e) => updateWallLine(id, { fortified: e.target.checked })} /></div>
      <p className="hint">{t('wallLine.editHint')}</p>
      <button className="btn sm danger" onClick={() => deleteSelectedWallLine()}><Icon name="trash" />{t(point !== null ? 'wallLine.deletePoint' : 'wallLine.delete')}</button>
    </>
  );
}

/** The selected stairs (Map Forge, E-44): the storey at their other end, the way up, remove. */
function StairProperties({ id }: { id: string }) {
  const { t } = useI18n();
  const stair = useStore((s) => s.scene.map.stairs?.find((x) => x.id === id));
  const here = useStore((s) => s.scene.map.storey ?? '');
  const storeys = useStore((s) => s.scene.map.storeys ?? []);
  const forge = useStore((s) => s.layer === 'map');
  const maps = useStore((s) => s.libraryMaps);
  const thisMap = useStore((s) => s.mapFile);
  const scenes = useStore((s) => s.scenes);
  const thisScene = useStore((s) => s.scenePath);
  const sceneLink = useStore((s) => s.scene.stairScenes[id] ?? '');
  // The library's maps to lead on to: known once the catalog was shown, else read now.
  useEffect(() => {
    if (forge && !state.libraryMaps.length) void refreshLibraryMaps();
  }, [forge]);
  if (!stair) return null;
  // In a scene: only where the stairs lead on to (A.8); their storeys are the map's.
  if (!forge) {
    return (
      <>
        <div className="row"><label>{t('stair.title')}</label><span className="mono hint">{Math.round(stair.w)}×{Math.round(stair.h)} px</span></div>
        <div className="row"><label htmlFor="stair-scene">{t('stair.toScene')}</label>
          <select id="stair-scene" value={sceneLink} onChange={(e) => setStairScene(id, e.target.value || null)}>
            <option value="">{stair.toMap ? `${t('stair.toMap')}: ${maps.find((m) => m.mapFile === stair.toMap)?.name ?? stair.toMap}` : t('stair.nowhere')}</option>
            {scenes.filter((p) => p !== thisScene).map((p) => <option key={p} value={p}>{(p.split('/').pop() ?? p).replace(/\..*$/, '')}</option>)}
          </select>
        </div>
      </>
    );
  }
  const other = otherEnd(stair, here);
  const targets = [{ id: '', name: t('storey.ground') }, ...storeys.map((s) => ({ id: s.id, name: s.name }))].filter((s) => s.id !== here);
  const setTarget = (to: string) => updateStair(id, (stair.from ?? '') === here ? { to } : { from: to });
  return (
    <>
      <div className="row"><label>{t('stair.title')}</label><span className="mono hint">{Math.round(stair.w)}×{Math.round(stair.h)} px</span></div>
      <div className="row"><label htmlFor="stair-to">{t('stair.to')}</label>
        <select id="stair-to" value={other} onChange={(e) => setTarget(e.target.value)}>
          {targets.map((s) => <option key={s.id || 'ground'} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <div className="row"><label>{t('stair.dir')}</label>
        <div className="seg">{(['n', 'e', 's', 'w'] as const).map((d) => <button key={d} className={stair.dir === d ? 'on' : ''} aria-pressed={stair.dir === d} onClick={() => updateStair(id, { dir: d })}>{({ n: '↑', e: '→', s: '↓', w: '←' } as const)[d]}</button>)}</div>
      </div>
      <div className="row"><label htmlFor="stair-map">{t('stair.toMap')}</label>
        <select id="stair-map" value={stair.toMap ?? ''} onChange={(e) => updateStair(id, { toMap: e.target.value || null })}>
          <option value="">{t('stair.nowhere')}</option>
          {maps.filter((m) => m.mapFile !== thisMap).map((m) => <option key={m.mapFile} value={m.mapFile}>{m.name}</option>)}
        </select>
      </div>
      <button className="btn sm danger" onClick={() => removeStair(id)}><Icon name="trash" />{t('stair.remove')}</button>
    </>
  );
}

/**
 * An entrance to an underground (A.8): where it leads, secret or not, and – in play – whether a
 * secret one has been found (it leads nowhere and the TV learns nothing till then).
 */
function EntranceProperties({ id }: { id: string }) {
  const { t } = useI18n();
  const hit = useStore(() => entranceOf(id));
  const forge = useStore((s) => s.layer === 'map');
  const storeys = useStore((s) => s.scene.map.storeys ?? []);
  const undergrounds = useStore((s) => s.scene.map.intent?.undergrounds ?? []);
  if (!hit) return null;
  const name = (storey: string) => storeys.find((s) => s.id === storey)?.name ?? storey;
  return (
    <>
      <div className="row"><label>{t('entrance.title')}</label><span>{name(hit.ug.storey)}</span></div>
      {forge && undergrounds.length > 1 && (
        <div className="row"><label htmlFor="en-to">{t('entrance.to')}</label>
          <select id="en-to" value={hit.ug.id} onChange={(e) => updateEntrance(id, { underground: e.target.value })}>
            {undergrounds.map((u) => <option key={u.id} value={u.id}>{name(u.storey)}</option>)}
          </select>
        </div>
      )}
      {forge ? (
        <div className="row"><label htmlFor="en-secret">{t('entrance.secret')}</label><input id="en-secret" type="checkbox" checked={hit.e.secret} onChange={(e) => updateEntrance(id, { secret: e.target.checked })} /></div>
      ) : hit.e.secret && (
        <div className="row"><label htmlFor="en-found">{t('entrance.found')}</label><input id="en-found" type="checkbox" checked={hit.found} onChange={(e) => setEntranceFound(id, e.target.checked)} /></div>
      )}
      {forge && <button className="btn sm danger" onClick={() => removeEntrance(id)}><Icon name="trash" />{t('entrance.remove')}</button>}
    </>
  );
}

/** The selected walls (Map Forge, DC-014): their kind, the length of a single one, delete. */
function WallProperties({ walls }: { walls: readonly Wall[] }) {
  const { t } = useI18n();
  const grid = useStore((s) => s.scene.map.grid);
  const kinds = new Set(walls.map((w) => w.kind));
  const kind = kinds.size === 1 ? walls[0].kind : '';
  const one = walls.length === 1 ? walls[0] : null;
  return (
    <>
      <div className="row"><label>{t('wall.title')}</label><span>{t('wall.selected', { n: walls.length })}</span></div>
      <div className="row"><label htmlFor="w-kind">{t('wall.cmd.kind')}</label>
        <select id="w-kind" value={kind} onChange={(e) => e.target.value && setWallKind(e.target.value as WallKind)}>
          {kind === '' && <option value="">–</option>}
          {WALL_KINDS.map((k) => <option key={k} value={k}>{t(`wall.kind.${k}` as MessageKey)}</option>)}
        </select>
      </div>
      {one && <div className="row"><label>{t('wall.length')}</label><span className="mono">{Math.round((Math.hypot(one.x2 - one.x1, one.y2 - one.y1) / grid.cellWidth) * grid.feetPerCell * 10) / 10} ft</span></div>}
      {kinds.has('cliff') && <button className="btn sm" onClick={flipSelectedCliffs}><Icon name="redo" />{t('wall.flip')}</button>}
      <LayerRow ids={walls.map((w) => w.id)} />
      <p className="hint">{t('wall.editHint')}</p>
      <button className="btn sm danger" onClick={deleteSelectedWalls}><Icon name="trash" />{t('wall.delete')}</button>
    </>
  );
}

/** The placed asset selected in the Map Forge (DC-041): its turn, scale, variant; remove it. */
function PlacedAssetProperties({ id }: { id: string }) {
  const { t } = useI18n();
  const a = useStore((s) => [...s.scene.map.assets, ...s.scene.ownAssets].find((x) => x.id === id));
  const info = useStore((s) => (a ? s.assetInfo[a.assetPath] : undefined));
  const hasVariants = useStore((s) => !!info?.group && Object.values(s.assetInfo).filter((i) => i.group === info.group).length > 1);
  if (!a) return null;
  return (
    <>
      <div className="row"><label>{t('placed.title')}</label><span>{info?.name ?? a.assetPath}</span></div>
      {!info && <p className="hint">{t('placed.missing')}</p>}
      <NumberRow id="pa-rot" label={t('placed.rotation')} value={a.rotation} step={15} onCommit={(v) => rotatePlacedAsset(id, v - a.rotation)} />
      <NumberRow id="pa-scale" label={t('placed.scale')} value={a.scale} step={0.25} min={0.25} max={8} onCommit={(v) => v > 0 && scalePlacedAsset(id, v / a.scale)} />
      <LayerRow ids={[id]} />
      {info?.interior && <PlacedInteriorTrigger id={id} own={a.interiorTrigger} fromAsset={info.interior.trigger} />}
      <button className="btn sm" aria-pressed={!!a.flip} onClick={() => flipPlacedAsset(id)}><Icon name="flip" />{t('paste.flip')}</button>
      {hasVariants && <button className="btn sm" onClick={() => cycleAssetVariant(id)}><Icon name="next" />{t('placed.variant')}</button>}
      <button className="btn sm danger" onClick={() => deletePlacedAsset(id)}><Icon name="trash" />{t('placed.remove')}</button>
      <p className="hint">{t('picker.hint')}</p>
    </>
  );
}

/** A placed house's interior trigger (E-29): the asset's, or its own. */
function PlacedInteriorTrigger({ id, own, fromAsset }: { id: string; own: InteriorTrigger | undefined; fromAsset: InteriorTrigger }) {
  const { t } = useI18n();
  const tr = own ?? fromAsset;
  const set = (patch: Partial<InteriorTrigger>) => setPlacementInteriorTrigger(id, { ...tr, ...patch });
  return (
    <>
      <div className="row"><label htmlFor="pa-int">{t('editor.trigger.mode')}</label>
        <select id="pa-int" value={own ? own.mode : 'asset'} onChange={(e) => (e.target.value === 'asset' ? setPlacementInteriorTrigger(id, undefined) : set({ mode: e.target.value as InteriorTrigger['mode'] }))}>
          <option value="asset">{t('interior.asAsset', { mode: t(`interior.mode.${fromAsset.mode}`) })}</option>
          <option value="click">{t('interior.mode.click')}</option>
          <option value="enter">{t('interior.mode.enter')}</option>
          <option value="near">{t('interior.mode.near')}</option>
        </select>
      </div>
      {own && own.mode === 'near' && <NumberRow id="pa-near" label={t('interior.nearFt')} value={own.nearFt} step={5} min={0} onCommit={(v) => v >= 0 && set({ nearFt: v })} />}
      {own && own.mode !== 'click' && (
        <>
          <label className="cmd-check"><input type="checkbox" checked={own.confirm} onChange={(e) => set({ confirm: e.target.checked })} />{t('interior.confirm')}</label>
          <label className="cmd-check"><input type="checkbox" checked={own.leaveOff} onChange={(e) => set({ leaveOff: e.target.checked })} />{t('interior.leaveOff')}</label>
        </>
      )}
    </>
  );
}

/** A number taken on Enter or when leaving the field (one undo step; an empty field changes nothing). */
function NumberRow({ id, label, value, step, min, max, onCommit }: { id: string; label: string; value: number; step: number; min?: number; max?: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const v = Number(draft);
    if (draft.trim() === '' || !Number.isFinite(v) || v === value) setDraft(String(value));
    else onCommit(v);
  };
  return (
    <div className="row"><label htmlFor={id}>{label}</label>
      <input id={id} type="number" step={step} min={min} max={max} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
    </div>
  );
}

/** The layer of the selected map elements, to move them to another (Map Forge, E-28). */
export function LayerRow({ ids }: { ids: readonly string[] }) {
  const { t } = useI18n();
  const layers = useStore((s) => s.scene.map.layers);
  const current = useStore((s) => {
    const sc = s.scene;
    const of = new Set([...sc.walls, ...sc.zones, ...sc.lights, ...sc.map.assets].filter((x) => ids.includes(x.id)).map((x) => x.layer ?? BASE_LAYER));
    return of.size === 1 ? [...of][0] : '';
  });
  if (layers.length === 0) return null;
  return (
    <div className="row"><label htmlFor="p-layer">{t('props.layer')}</label>
      <select id="p-layer" value={current} onChange={(e) => e.target.value && setElementsLayer(ids, e.target.value)}>
        {current === '' && <option value="">{t('layers.mixed')}</option>}
        {[...layers].sort((a, b) => b.height - a.height).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        <option value={BASE_LAYER}>{t('layers.base')}</option>
      </select>
    </div>
  );
}

const WALL_KINDS: readonly WallKind[] = ['wall', 'door', 'secret-door', 'window', 'cliff'];

/* ---------- Fog ---------- */

/** Swatches in each biome's colours (Dungeon-Manager's `BIOMES`). */
function biomeSwatch(b: string): string {
  const c = BIOMES[b]?.colours ?? ['#2a3238', '#66737c', '#b9c5cc'];
  return `linear-gradient(180deg, ${c[0]}, ${c[1]} 60%, ${c[2]})`;
}

export function FogPanel() {
  const { t } = useI18n();
  const look = useStore((s) => s.fogLook);
  const mem = useStore((s) => s.memoryOpacity);
  const brush = useStore((s) => s.brushCells);
  const dmSee = useStore((s) => s.dmSeeThrough);
  const roofsSee = useStore((s) => s.roofsSeeThrough);
  const dmHidden = useStore((s) => s.dmFogHidden);
  const mode = useStore((s) => s.fogMode);
  const ws = useStore((s) => s.ws);
  const map = useStore((s) => s.scene.map);
  const effect = useStore((s) => s.scene.fogEffect);
  const biome = effect?.biome ?? map.biome;
  const strength = effect?.strength ?? map.biomeStrength;
  const step = stepOfSpeed(look.speed);
  const living = look.quality !== 'off';
  return (
    <div className="panel-body">
      <div className="sec">{t('fog.mode')}</div>
      <div className="seg">
        <button className={mode === 'reveal' ? 'on' : ''} onClick={() => setFogMode('reveal')}>{t('fog.reveal')}</button>
        <button className={mode === 'hide' ? 'on' : ''} onClick={() => setFogMode('hide')}>{t('fog.hide')}</button>
      </div>
      <p className="hint">{t('fog.altInverts')}</p>

      <div className="sec">{t('fog.biome')}{ws === 'play' && effect ? ` · ${t('fog.sceneOverride')}` : ''}</div>
      <div className="biomes">
        {FOG_BIOMES.map((b) => (
          <button key={b} className={`biome ${b === biome ? 'on' : ''}`} onClick={() => setBiome(b)}>
            <i style={{ background: biomeSwatch(b) }} />{t(`biome.${b}`)}
          </button>
        ))}
      </div>
      <div className="row" style={{ marginTop: 8 }}><label htmlFor="f-str">{t('fog.strength')}</label><input id="f-str" type="range" min={0} max={1} step={0.05} value={strength} onChange={(e) => setBiomeStrength(Number(e.target.value))} /></div>
      {ws === 'play' && effect && <button className="btn sm" onClick={resetSceneFogEffect}>{t('fog.resetScene')}</button>}

      <div className="sec">{t('fog.spread')}</div>
      <div className="row"><label htmlFor="f-speed">{t('fog.speed')}</label>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input id="f-speed" type="range" min={0} max={FOG_SPEED.steps} step={1} value={step} onChange={(e) => setFogLook({ speed: speedOfStep(Number(e.target.value)) })} style={{ flex: 1 }} />
          <span className="mono hint" style={{ minWidth: 54 }}>{Number.isFinite(look.speed) ? `${look.speed} ${t('fog.cellsPerSecond')}` : t('fog.instant')}</span>
        </div>
      </div>
      <div className="row"><label htmlFor="f-fade">{t('fog.transition')}</label>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input id="f-fade" type="range" min={0} max={FADE_MAX_SECONDS} step={FADE_STEP_SECONDS} value={look.fadeSeconds} onChange={(e) => setFogLook({ fadeSeconds: Number(e.target.value) })} style={{ flex: 1 }} />
          <span className="mono hint" style={{ minWidth: 54 }}>{look.fadeSeconds.toFixed(2)} s</span>
        </div>
      </div>
      <div className="row"><label>{t('fog.coverFrom')}</label>
        <div className="seg">
          <button className={look.coverFrom === 'middle' ? 'on' : ''} onClick={() => setFogLook({ coverFrom: 'middle' })}>{t('fog.middle')}</button>
          <button className={look.coverFrom === 'random' ? 'on' : ''} onClick={() => setFogLook({ coverFrom: 'random' })}>{t('fog.random')}</button>
        </div>
      </div>

      <div className="sec">{t('fog.animation')}</div>
      <div className="row"><label>{t('fog.quality')}</label>
        <div className="seg">
          {FOG_QUALITIES.map((q) => <button key={q} className={look.quality === q ? 'on' : ''} onClick={() => setFogLook({ quality: q })}>{t(`fog.quality.${q}`)}</button>)}
        </div>
      </div>
      <div className="row"><label htmlFor="f-edge">{t('fog.edge')}</label><input id="f-edge" type="range" min={0} max={FOG_EDGE.max} step={FOG_EDGE.step} value={look.edge} disabled={!living} onChange={(e) => setFogLook({ edge: Number(e.target.value) })} /></div>
      <div className="row"><label htmlFor="f-motion">{t('fog.motion')}</label><input id="f-motion" type="range" min={0} max={FOG_MOTION.max} step={FOG_MOTION.step} value={look.motion} disabled={!living} onChange={(e) => setFogLook({ motion: Number(e.target.value) })} /></div>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={look.softEdges} disabled={living} onChange={(e) => setFogLook({ softEdges: e.target.checked })} />{t('fog.softEdges')}</label>
      {living && <p className="hint">{t('fog.softEdgesLiving')}</p>}

      <div className="sec">{t('fog.dmView')}</div>
      <div className="row"><label htmlFor="f-mem">{t('fog.memoryOpacity')}</label><input id="f-mem" type="range" min={0.2} max={0.95} step={0.05} value={mem} onChange={(e) => setFogOption('memoryOpacity', Number(e.target.value))} /></div>
      <div className="row"><label htmlFor="f-brush">{t('fog.brushSize')}</label><input id="f-brush" type="range" min={0.5} max={6} step={0.5} value={brush} onChange={(e) => setFogOption('brushCells', Number(e.target.value))} /></div>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={dmSee} onChange={() => toggle('dmSeeThrough')} />{t('fog.dmSeeThrough')}</label>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={roofsSee} onChange={() => toggle('roofsSeeThrough')} />{t('fog.roofsSeeThrough')}</label>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={dmHidden} onChange={toggleDmFog} />{t('fog.hideInDm')}</label>
    </div>
  );
}

/* ---------- Initiative ---------- */

export function InitiativePanel() {
  const { t } = useI18n();
  const round = useStore((s) => s.round);
  const turn = useStore((s) => s.turn);
  const sel = useStore((s) => s.selectedTokenId);
  const lock = useStore((s) => s.moveLock);
  const players = useStore((s) => s.players);
  const [amount, setAmount] = useState(5);
  const [condFor, setCondFor] = useState<string | null>(null);
  const order = initiativeOrder();
  return (
    <div className="panel-body">
      <div className="init-head">
        <b>{t('init.round', { n: round })}</b>
        <span className="hint">{t('init.turn', { i: turn + 1, n: order.length })}</span>
        <span style={{ flex: 1 }} />
        <button className="btn sm pri" onClick={nextTurn}><Icon name="next" />{t('init.next')}</button>
      </div>
      {order.map((k, i) => {
        const p = Math.max(0, Math.min(1, k.hp / k.maxHp));
        const open = k.id === sel;
        return (
          <div key={k.id} className={`ini ${i === turn ? 'cur' : ''} ${open ? 'sel' : ''} ${k.hp <= 0 ? 'down' : ''}`} onClick={() => selectToken(k.id)}>
            <div className="iv">{k.initiative}</div>
            <div className="nm"><span>{k.name}</span>{playerOfToken(players, k) && <span className="player">{playerOfToken(players, k)!.name}</span>}<span className={`tag ${k.kind !== 'pc' ? 'm' : ''}`}>{k.kind === 'pc' ? t('init.pc') : t('init.monster')}</span>{k.kind === 'pc' && lock && <Icon name="lock" />}</div>
            <div className="ac"><Icon name="shield" /><b>{k.ac}</b></div>
            <div className="sub"><span className="hp">{k.hp}/{k.maxHp}</span><div className="hpbar"><i style={{ width: `${p * 100}%`, background: p > 0.5 ? 'var(--ok)' : p > 0.25 ? 'var(--warn)' : 'var(--crit)' }} /></div></div>
            <div className="extra" onClick={(e) => e.stopPropagation()}>
              {k.conditions.map((c) => (
                <span key={c} className="chip cond">{t(`cond.${c}`)}{c === 'exhaustion' ? ` ${k.exhaustion ?? 1}` : ''}<button aria-label="remove" onClick={() => toggleCondition(k.id, c)}>×</button></span>
              ))}
              <button className="chip" onClick={() => setCondFor(condFor === k.id ? null : k.id)}>{t('init.addCondition')}</button>
              {open && (
                <>
                  <button className="btn sm" aria-label="damage" onClick={() => changeHp(k.id, -amount)}><Icon name="minus" /></button>
                  <input type="number" min={0} value={amount} aria-label={t('init.damageHeal')} onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))} />
                  <button className="btn sm" aria-label="heal" onClick={() => changeHp(k.id, amount)}><Icon name="plus" /></button>
                  <button className="btn sm danger" title={t('token.remove')} aria-label={t('token.remove')} onClick={() => removeToken(k.id)}><Icon name="trash" /></button>
                </>
              )}
              {condFor === k.id && (
                <div className="chips" style={{ width: '100%' }}>
                  {CONDITIONS.map((c) => (
                    <button key={c} className={`chip ${k.conditions.includes(c) ? 'cond' : ''}`} onClick={() => toggleCondition(k.id, c)}>{t(`cond.${c}`)}</button>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Player preview (same renderer as the table) ---------- */

const PREVIEW_SOURCE: FrameSource = { current: () => (state.frame ? { frame: state.frame, receivedAt: Date.now() } : null) };

/** The table's own view component fed with the same frames: the preview is exactly the TV. */
export function PreviewPanel() {
  const { t } = useI18n();
  const blackout = useStore((s) => s.scene.table.blackout);
  const tableOpen = useStore((s) => s.tableOpen);
  const [menu, setMenu] = useState<DOMRect | null>(null);
  return (
    <div className="preview">
      <div className="preview-bar">
        <span className={`live ${tableOpen ? '' : 'off'}`}>{t('table.live')}</span>
        <span className="hint" style={{ flex: 1 }}>{t('table.previewOnly')}</span>
        <button className="ab-btn" title={t('tool.rotate')} onClick={rotateTable}><Icon name="rotate" /></button>
        <button className={`ab-btn ${blackout ? 'on' : ''}`} title={t('tool.blackout')} onClick={toggleBlackout}><Icon name="blackout" /></button>
        <button className="ab-btn" title={t('tool.moveMonitor')} onClick={(e) => setMenu(menu ? null : e.currentTarget.getBoundingClientRect())}><Icon name="monmove" /></button>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}><TableView source={PREVIEW_SOURCE} /></div>
      {menu && <MonitorMenu anchor={menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

export function MonitorMenu({ anchor, onClose }: { anchor: DOMRect; onClose: () => void }) {
  const { t } = useI18n();
  const monitors = useStore((s) => s.monitors);
  const current = useStore((s) => s.tableMonitor);
  // The panel may sit in a floating window: listen and measure in the menu's own document.
  const ref = useRef<HTMLDivElement>(null);
  const [viewWidth, setViewWidth] = useState(innerWidth);
  useLayoutEffect(() => {
    const view = ref.current?.ownerDocument.defaultView;
    if (view) setViewWidth(view.innerWidth);
  }, []);
  useEffect(() => {
    const doc = ref.current?.ownerDocument ?? document;
    const close = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.menu')) onClose(); };
    const id = setTimeout(() => doc.addEventListener('click', close), 0);
    return () => { clearTimeout(id); doc.removeEventListener('click', close); };
  }, [onClose]);
  return (
    <div ref={ref} className="menu" style={{ left: Math.max(8, Math.min(anchor.right - 280, viewWidth - 290)), top: anchor.bottom + 4 }}>
      <div className="mh">{t('table.moveTo')}</div>
      {monitors.length === 0 && <p className="hint" style={{ padding: 6 }}>{t('table.noMonitors')}</p>}
      {monitors.map((m) => (
        <button key={m.index} className={m.index === current ? 'on' : ''} onClick={() => { void moveTableTo(m.index); onClose(); }}>
          <Icon name="monitor" />
          <span><b>{m.name}</b><small>{m.width}×{m.height} · {m.x},{m.y}</small></span>
        </button>
      ))}
    </div>
  );
}

/* ---------- Table display & physical calibration ---------- */

export function TablePanel() {
  const { t } = useI18n();
  const table = useStore((s) => s.scene.table);
  const tableOpen = useStore((s) => s.tableOpen);
  const monitors = useStore((s) => s.monitors);
  const tableMonitor = useStore((s) => s.tableMonitor);
  const [measured, setMeasured] = useState(4);
  const ppi = pixelsPerInch(table.display) * table.ppiCorrection;
  const fit = cellsVisibleOnTable(table.display, table.inchesPerCell / table.ppiCorrection);
  const [chosen, setChosen] = useState<number>(tableMonitor ?? monitors.find((m) => m.index !== 0)?.index ?? 0);
  const nextTransition = useStore((s) => s.nextTransition);
  return (
    <div className="panel-body">
      <div className="sec">{t('panel.table')}</div>
      <div className="row"><label htmlFor="t-mon">{t('table.monitor')}</label>
        <select id="t-mon" value={chosen} onChange={(e) => setChosen(Number(e.target.value))}>
          {monitors.map((m) => <option key={m.index} value={m.index}>{m.name} · {m.width}×{m.height}</option>)}
        </select>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        <button className="btn pri" onClick={() => void openTable(chosen)}><Icon name="monitor" />{tableOpen ? t('tool.moveMonitor') : t('table.open')}</button>
        <button className={`btn ${table.blackout ? 'danger' : ''}`} onClick={toggleBlackout}><Icon name="blackout" />{table.blackout ? t('table.blackoutOn') : t('tool.blackout')}</button>
      </div>
      <div className="row"><label>{t('table.rotation')}</label>
        <div className="seg">{([0, 90, 180, 270] as TableRotation[]).map((r) => <button key={r} className={table.rotation === r ? 'on' : ''} onClick={() => setTableRotation(r)}>{r}°</button>)}</div>
      </div>
      {/* The next change of scene only (E-38): otherwise the new map's transition. */}
      <div className="row"><label htmlFor="t-next">{t('transition.next')}</label>
        <select id="t-next" value={nextTransition ?? ''} onChange={(e) => setNextTransition((e.target.value || null) as TransitionKind | null)}>
          <option value="">{t('transition.asMap')}</option>
          {TRANSITION_KINDS.map((k) => <option key={k} value={k}>{t(`transition.${k}` as MessageKey)}</option>)}
        </select>
      </div>
      <div className="sec">{t('table.physical')}</div>
      <div className="row"><label htmlFor="t-diag">{t('table.diagonal')}</label><input id="t-diag" type="number" min={10} step={0.1} value={table.display.diagonalInches} onChange={(e) => { const v = Number(e.target.value); if (v > 0) updateTable({ display: { ...table.display, diagonalInches: v } }); }} /></div>
      <div className="row"><label>{t('table.resolution')}</label>
        <div style={{ display: 'flex', gap: 4 }}>
          <input aria-label="width" type="number" value={table.display.widthPx} onChange={(e) => updateTable({ display: { ...table.display, widthPx: Math.max(1, Number(e.target.value)) } })} />
          <input aria-label="height" type="number" value={table.display.heightPx} onChange={(e) => updateTable({ display: { ...table.display, heightPx: Math.max(1, Number(e.target.value)) } })} />
        </div>
      </div>
      <div className="row"><label htmlFor="t-ipc">{t('table.inchPerCell')}</label><input id="t-ipc" type="number" min={0.25} step={0.25} value={table.inchesPerCell} onChange={(e) => { const v = Number(e.target.value); if (v > 0) updateTable({ inchesPerCell: v }); }} /></div>
      <div className="row"><label>{t('table.ppi')}</label><span className="mono">{ppi.toFixed(1)}</span></div>
      <div className="row"><label /><span className="hint">{t('table.cellsFit', { cols: fit.cols, rows: fit.rows })}</span></div>
      <div className="row"><label htmlFor="t-meas">{t('table.measured')}</label>
        <div style={{ display: 'flex', gap: 4 }}>
          <input id="t-meas" type="number" step={0.01} min={0.5} value={measured} onChange={(e) => setMeasured(Number(e.target.value))} />
          <button className="btn sm" onClick={() => updateTable({ ppiCorrection: table.ppiCorrection * ppiCorrectionFromMeasurement(4, measured) })}>{t('table.applyMeasure')}</button>
        </div>
      </div>
      <div className="row"><label>{t('table.correction')}</label><span className="mono">×{table.ppiCorrection.toFixed(4)}</span></div>
      <div className="notice" style={{ marginTop: 10 }}>
        <b>{t('table.safe')}</b>
        <p className="hint" style={{ margin: '4px 0 0' }}>{t('table.safeText')}</p>
      </div>
    </div>
  );
}

/* ---------- Dice & log ---------- */

export function DicePanel() {
  const { t } = useI18n();
  const rolls = useStore((s) => s.rolls);
  const [expr, setExpr] = useState('1d20+5');
  const [err, setErr] = useState(false);
  const doRoll = (e: string) => setErr(!roll(e));
  return (
    <div className="panel-body">
      <div className="dice-grid">{[4, 6, 8, 10, 12, 20, 100].map((d) => <button key={d} onClick={() => doRoll(`1d${d}`)}>d{d}</button>)}</div>
      <form style={{ display: 'flex', gap: 6 }} onSubmit={(e) => { e.preventDefault(); doRoll(expr); }}>
        <input className="mono" style={{ flex: 1 }} value={expr} onChange={(e) => setExpr(e.target.value)} aria-label="dice" />
        <button className="btn pri" type="submit">{t('dice.roll')}</button>
        <button className="btn" type="button" onClick={() => { const r = d20Test(0, { advantage: true }); state.rolls.unshift({ expression: `d20 ${t('dice.advantage')}`, total: r.total, terms: [], natural20: r.natural }); emit(); }}>{t('dice.advantage')}</button>
        <button className="btn" type="button" onClick={() => { const r = d20Test(0, { disadvantage: true }); state.rolls.unshift({ expression: `d20 ${t('dice.disadvantage')}`, total: r.total, terms: [], natural20: r.natural }); emit(); }}>{t('dice.disadvantage')}</button>
      </form>
      {err && <p className="hint" style={{ color: 'var(--crit)' }}>{t('dice.invalid')}</p>}
      {rolls.length === 0 && <p className="hint">{t('dice.none')}</p>}
      {rolls.slice(0, 12).map((r, i) => (
        <div key={i} className="roll">
          <b className={r.natural20 === 20 ? 'crit' : r.natural20 === 1 ? 'fail' : ''}>{r.total}</b>
          <span className="mono">{r.expression}</span>
          <span>{r.terms.filter((x) => x.term.kind === 'dice').map((x) => `[${x.rolls.join(', ')}]`).join(' ')}</span>
        </div>
      ))}
    </div>
  );
}

export function LogPanel() {
  const { t } = useI18n();
  const entries = useStore((s) => s.log);
  return (
    <div className="panel-body log">
      {entries.map((e, i) => (
        <div key={i}><time>{new Date(e.at).toTimeString().slice(0, 8)}</time><span>{t(e.key, e.params)}</span></div>
      ))}
    </div>
  );
}

/* ---------- Encounter budget (2024) ---------- */

export function EncounterPanel() {
  const { t } = useI18n();
  const [levels, setLevels] = useState('4,4,4');
  const [monsters, setMonsters] = useState<{ cr: ChallengeRating; count: number; name: string }[]>([
    { name: 'Skeleton', cr: '1/4', count: 2 },
    { name: 'Ghoul', cr: '1', count: 1 },
    { name: 'Ash Wight', cr: '3', count: 1 },
  ]);
  const party = levels.split(',').map((x) => Number(x.trim())).filter((n) => Number.isInteger(n) && n >= 1 && n <= 20);
  const ev = party.length ? evaluateEncounter(party, monsters) : null;
  const max = ev ? ev.budget.high * 1.33 : 1;
  return (
    <div className="panel-body">
      <div className="row"><label htmlFor="e-lv">{t('enc.party')}</label><input id="e-lv" className="mono" value={levels} onChange={(e) => setLevels(e.target.value)} /></div>
      <div className="sec">{t('enc.monsters')}</div>
      {monsters.map((m, i) => (
        <div key={i} className="row" style={{ gridTemplateColumns: '1fr 60px 60px' }}>
          <span>{m.name} <span className="hint">({t('creature.cr')} {m.cr})</span></span>
          <input type="number" min={0} value={m.count} aria-label={m.name} onChange={(e) => setMonsters(monsters.map((x, j) => (j === i ? { ...x, count: Math.max(0, Number(e.target.value)) } : x)))} />
          <span className="mono hint">{xpForCr(m.cr)} XP</span>
        </div>
      ))}
      {ev && (
        <>
          <div className="sec">{t('enc.xp')}: {ev.monsterXp}</div>
          <b style={{ fontFamily: 'var(--font-head)', fontSize: 18 }}>{t(ev.rating === 'trivial' ? 'enc.trivial' : ev.rating === 'beyond' ? 'enc.beyond' : `enc.${ev.rating}`)}</b>
          <div style={{ position: 'relative', height: 10, borderRadius: 5, margin: '8px 0 4px', background: `linear-gradient(90deg, var(--ok) 0 ${(ev.budget.low / max) * 100}%, var(--warn) 0 ${(ev.budget.moderate / max) * 100}%, #e98a3d 0 ${(ev.budget.high / max) * 100}%, var(--crit) 0)` }}>
            <i style={{ position: 'absolute', top: -4, left: `${Math.min(1, ev.monsterXp / max) * 100}%`, width: 3, height: 18, background: 'var(--fg)', borderRadius: 2 }} />
          </div>
          <div className="hint mono">{t('enc.low')} {ev.budget.low} · {t('enc.moderate')} {ev.budget.moderate} · {t('enc.high')} {ev.budget.high}</div>
        </>
      )}
      <p className="hint">{t('enc.rule')}</p>
    </div>
  );
}

/* ---------- Creature stat block (2024) ---------- */

export function CreaturePanel() {
  const { t } = useI18n();
  const idx = useStore((s) => s.selectedCreatureIdx);
  const c = useStore((s) => s.creatures[idx]);
  if (!c) return null;
  const level = c.classes?.reduce((s, x) => s + x.level, 0) ?? 1;
  const pb = c.role === 'pc' ? proficiencyBonusForLevel(Math.max(1, Math.min(20, level))) : proficiencyBonusForCr(c.cr ?? '0');
  const set = (fn: () => void) => { fn(); markDirty(); emit(); };
  return (
    <div className="panel-body">
      <div className="sheet">
        <div className="top">
          <div style={{ width: 64, height: 64, borderRadius: '50%', border: `4px solid ${c.token.ringColor}`, display: 'grid', placeItems: 'center', fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: 22, color: c.token.ringColor }}>
            {c.name.split(' ').map((w) => w[0]).join('').slice(0, 2)}
          </div>
          <div style={{ flex: 1 }}>
            <input className="name" aria-label={t('props.name')} value={c.name} onChange={(e) => set(() => (c.name = e.target.value))} />
            <div className="hint">
              {c.role === 'pc'
                ? `${c.species ?? ''} · ${c.classes?.map((x) => `${x.name}${x.subclass ? ` (${x.subclass})` : ''} ${x.level}`).join(' / ')} · ${c.background ?? ''}`
                : `${c.size} ${c.creatureType}, ${c.alignment} · ${t('creature.cr')} ${c.cr} (${xpForCr(c.cr ?? '0')} XP)`}
            </div>
          </div>
        </div>
        <div className="stats3">
          <div className="stat"><label>{t('creature.ac')}</label><input type="number" value={c.ac} onChange={(e) => set(() => (c.ac = Number(e.target.value)))} /><span className="hint">{c.acNote}</span></div>
          <div className="stat"><label>{t('creature.hp')}</label><input type="number" value={c.hp} onChange={(e) => set(() => (c.hp = Math.max(1, Number(e.target.value))))} /><span className="hint mono">{c.hpFormula}</span></div>
          <div className="stat"><label>{t('creature.initiative')}</label><span className="v">{fmt(abilityModifier(c.abilities.dex))}</span></div>
          <div className="stat"><label>{t('creature.pb')}</label><span className="v">{fmt(pb)}</span></div>
        </div>
        <div className="abil">
          {ABILITIES.map((a) => {
            const prof = c.saveProficiencies.includes(a);
            const mod = abilityModifier(c.abilities[a]);
            return (
              <div key={a} className="ab">
                <label>{a.toUpperCase()}</label>
                <input type="number" min={1} max={30} value={c.abilities[a]} aria-label={a} onChange={(e) => set(() => (c.abilities[a] = Math.max(1, Math.min(30, Number(e.target.value)))))} />
                <div className="mods">
                  <span title={t('creature.mod')}>{fmt(mod)}</span>
                  <span className={prof ? 'prof' : ''} title={t('creature.save')} style={{ cursor: 'pointer' }} onClick={() => set(() => (c.saveProficiencies = prof ? c.saveProficiencies.filter((x) => x !== a) : [...c.saveProficiencies, a]))}>
                    {fmt(mod + (prof ? pb : 0))}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
        <div className="row"><label>{t('creature.senses')}</label><span>darkvision {c.senses.darkvision} ft · passive Perception {10 + abilityModifier(c.abilities.wis) + (c.skills.perception !== undefined ? pb : 0)}</span></div>
        <div className="row"><label>{t('creature.languages')}</label><span>{c.languages.join(', ')}</span></div>
        {c.weaponMasteries.length > 0 && <div className="row"><label>Weapon Mastery</label><span>{c.weaponMasteries.join(', ')}</span></div>}
        <div className="sec">{t('creature.actions')}</div>
        {c.actions.map((a, i) => (
          <p key={i} style={{ margin: '0 0 6px' }}>
            <b><i>{a.name}.</i></b> {a.text}
            {a.attackBonus !== undefined && <button className="chip" style={{ marginLeft: 6 }} onClick={() => roll(`1d20${fmt(a.attackBonus!)}`)}>{fmt(a.attackBonus)}</button>}
            {a.damage && <button className="chip" style={{ marginLeft: 4 }} onClick={() => roll(a.damage!)}>{a.damage}</button>}
          </p>
        ))}
        <button className="btn pri" style={{ marginBottom: 8 }} onClick={() => addCreatureToken(idx)}><Icon name="plus" />{t('creature.addToMap')}</button>
        <p className="hint">{t('creature.manual')}</p>
      </div>
    </div>
  );
}

export function SoonPanel({ text }: { text: 'soon.atlas' }) {
  const { t } = useI18n();
  return (
    <div className="panel-body">
      <div className="soon"><h3>{t('soon.title')}</h3>{t(text)}</div>
    </div>
  );
}

function fmt(n: number): string {
  return n >= 0 ? `+${n}` : String(n);
}

/* ---------- Soundboard ---------- */

export function SoundPanel() {
  const { t } = useI18n();
  const sb = useStore((s) => s.soundboard);
  const campaign = useStore((s) => s.campaign);
  const meter = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const el = meter.current;
      if (el) el.style.width = `${Math.round(Math.min(1, masterLevel() * 2.5) * 100)}%`;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  const name = (id: string) => (id.startsWith(BUILTIN_PREFIX) ? t(`amb.${id.slice(BUILTIN_PREFIX.length)}` as 'amb.wind') : trackFileName(id));
  return (
    <div className="panel-body">
      <div className="sound">
        <div>
          <div className="sec">{t('audio.ambience')}</div>
          {sb.ambience.map((a) => (
            <div key={a.id} className="amb">
              <button className={`play ${a.playing ? 'on' : ''}`} aria-label={name(a.id)} onClick={() => void toggleAmbience(a.id)}><Icon name={a.playing ? 'pause' : 'play'} /></button>
              <span className="nm">{name(a.id)}{!a.id.startsWith(BUILTIN_PREFIX) && <span className="hint mono"> · {a.id}</span>}</span>
              <input type="range" min={0} max={1} step={0.05} value={a.volume} aria-label={`${name(a.id)} volume`} onChange={(e) => setTrackVolume(a.id, Number(e.target.value))} />
            </div>
          ))}
          <button className="btn sm" style={{ marginTop: 6 }} disabled={!campaign} onClick={() => void importAudio(false)}><Icon name="plus" />{t('audio.addAmbience')}</button>
        </div>
        <div>
          <div className="sec">{t('audio.sfx')}</div>
          <div className="sfx">
            {BUILTIN_SFX.map((k) => <button key={k} onClick={() => void triggerSfx(BUILTIN_PREFIX + k)}><Icon name="bolt" />{t(`sfx.${k}`)}</button>)}
            {sb.sfxFiles.map((f) => <button key={f} onClick={() => void triggerSfx(f)}><Icon name="music" />{trackFileName(f)}</button>)}
          </div>
          <button className="btn sm" style={{ marginTop: 6 }} disabled={!campaign} onClick={() => void importAudio(true)}><Icon name="plus" />{t('audio.addSfx')}</button>
        </div>
        <div>
          <div className="sec">{t('audio.master')}</div>
          <input type="range" min={0} max={1} step={0.05} value={sb.master} aria-label={t('audio.master')} onChange={(e) => setMaster(Number(e.target.value))} style={{ width: '100%' }} />
          <div className="meter"><div ref={meter} /></div>
          <button className="btn sm" onClick={stopAll}><Icon name="pause" />{t('audio.stopAll')}</button>
          <p className="hint">{t('audio.perScene')}</p>
          <p className="hint">{t('audio.filesHint')}</p>
        </div>
      </div>
    </div>
  );
}
