import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LightAnimationFields } from './LightAnimationFields';
import { sceneIssues, type ElementChange } from '../core/persistence';
import { FOG_BIOMES, type FogBiome, type TableRotation, type Wall, type WallKind } from '../core/scene';
import { updateZone } from '../app/shapeSelection';
import { MapForgeTree } from './MapForgeTree';
import { StoreyRow, StoreyViewOptions } from './StoreyRows';
import { tvStorey } from '../app/storeys';
import { abilityModifier, ABILITIES, CONDITIONS, evaluateEncounter, proficiencyBonusForCr, proficiencyBonusForLevel, xpForCr, type ChallengeRating } from '../core/rules/rules2024';
import { d20Test } from '../core/rules/dice';
import { playerOfToken } from '../core/party';
import type { AssetSidecar, Creature, InteriorTrigger, PlacementOverrides } from '../core/sidecar';
import { folderPath } from '../core/assets';
import { creatureCategory, creatureFolderOf, pickCreatureImage, setCreatureCategory } from '../app/creatureFiles';
import { MixedProperties } from './MixedProperties';
import { useI18n } from '../i18n/i18n';
import { ShapeProperties } from './ShapeProperties';
import type { MessageKey } from '../i18n/en';
import { TableView } from '../table/TableView';
import { PREVIEW_SOURCE } from './previewSource';
import { BIOMES } from '../render/pixi/fog-living';
import { tileCount } from '../render/mapImages';
import { Icon } from '../ui/Icon';
import { SceneSound, SoundProperties, useSoundName } from './SoundPanels';
import { TRANSITION_KINDS, type TransitionKind } from '../core/transition';
import {
  addCreatureToken, changeHp, discoverZone, emit, initiativeOrder, markDirty, openMapSettings, removeLight, startAreaCommand, removeToken, toggleLight, updateLight, nextTurn, revealZone, roll, rotateTable, selectToken, selectZone,
  openCreatureTab, setPlacementInteriorTrigger, setPlacementOverride, assetVariants, setAssetVariant, deleteArea, setRoomActive, setTestToken, updateTestToken, changeChosenAssets, deleteChosenAssets, deletePlacedAsset, flipPlacedAsset, rotatePlacedAsset, scalePlacedAsset, cleanUpOrphans, currentChanges, resetToMap, toggleHidden, deleteSelectedWalls, flipSelectedCliffs, setWallKind, resetSceneFogEffect, setBiome, setBiomeStrength, setFogMode, setFogOption, toggleDmFog, setTableRotation, state, toggle, toggleBlackout, setNextTransition, toggleCondition, openSettings, useStore,
} from '../app/store';
import { openTable, moveTableTo } from '../app/tableOutput';
import { switchScene } from '../app/campaign';
import { CREATURE_DRAG } from './MapView';
import { VaultBrowser } from './VaultPanels';
import { MapCatalogBrowser, MapDetails } from './MapCatalog';
import { BUILTIN_PREFIX, BUILTIN_SFX, masterLevel } from '../app/audio';
import { importAudio, setMaster, setTrackVolume, stopAll, toggleAmbience, trackFileName, triggerSfx } from '../app/soundboard';
import { moveTokenToStorey, renameStorey, setStoreyValues, shownStorey, shownStoreys } from '../app/storeys';
import { storeysOf, sunShadowsOf } from '../core/storeys';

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
  const hasMap = useStore((s) => !!s.mapDoc);
  const inScene = useStore((s) => s.layer !== 'map' && !!s.sceneDoc);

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
      <ul className="tree">
        {/* The Map Forge's browser holds what lies on the map being edited, nothing else (DM 2026-12-03): no scenes there. */}
        {campaign && ws !== 'forge' && (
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
        {ws === 'forge' ? <MapForgeTree /> : <li>
          <div className="tn"><Icon name="map" /><span className="nm">{scene.map.name}</span></div>
          <PlayStoreys />
          <ul>
            {scene.zones.map((z) => (
              <li key={z.id}>
                <button
                  className={`tn ${z.id === selZone ? 'sel' : ''}`}
                  onClick={() => selectZone(z.id)}
                >
                  <span className="swatch" style={{ background: z.color }} />
                  <span className="nm">{z.name}</span>
                  {z.secret && !z.discovered && <span className="meta" style={{ color: 'var(--arcane)' }}>{t('area.secret')}</span>}
                </button>
              </li>
            ))}
          </ul>
        </li>}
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
      {hasMap && <StoreyViewOptions inScene={inScene} />}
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

/** The map's storeys at the table (DC-160, E-110): shown, renamed, ordered; the TV's chosen. */
function PlayStoreys() {
  useStore((s) => s.scene.mapAside);
  useStore((s) => s.scene.sceneAside);
  const inScene = useStore((s) => s.layer !== 'map' && !!s.sceneDoc);
  const hasMap = useStore((s) => !!s.mapDoc);
  if (!hasMap) return null;
  const list = shownStoreys();
  const shown = shownStorey();
  // It may follow the party (DC-202): a figure changing level changes it.
  const tv = useStore(() => tvStorey());
  return (
    <ul>
      {[...list].reverse().map((x) => <StoreyRow key={x.id} id={x.id} name={x.name} index={list.indexOf(x)} shown={x.id === shown} inScene={inScene} tv={tv} />)}
    </ul>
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
  // A map built without a picture (DC-163): its map file.
  const file = useStore((s) => s.mapFileName || s.mapFile);
  const ambient = useStore((s) => s.scene.ambient);
  const selLight = useStore((s) => s.selectedLightId);
  const light = useStore((s) => s.scene.lights.find((l) => l.id === selLight));
  const selSound = useStore((s) => s.selectedSoundId);
  const zone = state.scene.zones.find((z) => z.id === selZone);
  const selWalls = useStore((s) => s.selectedWallIds);
  const placedAsset = useStore((s) => s.selectedAssetId);
  // A pattern, wall drawn as a line or opening chosen with "Auswählen" (DC-150); an area chosen shows as the area below.
  const shapeChosen = useStore((s) => s.layer === 'map' && !!s.shapeSelection && s.shapeSelection.kind !== 'zone');
  const editable = useStore((s) => s.layer === 'map');
  const allWalls = useStore((s) => s.scene.walls);
  const walls = allWalls.filter((w) => selWalls.includes(w.id));
  // Something chosen: only it (E-110); nothing: the map. Several kinds (DC-150): what they are.
  const mixed = useStore((s) => s.chosenMixed.length > 0);
  // The test figure chosen (DC-196): its sight and light, before anything else.
  const test = useStore((s) => (s.layer === 'map' && s.testToken && s.selectedTokenId === s.testToken.id ? s.testToken : null));
  const chosen = !!light || !!selSound || shapeChosen || !!placedAsset || walls.length > 0 || !!zone;
  if (mixed) return <div className="panel-body"><MixedProperties /></div>;
  if (test) return <div className="panel-body"><TestFigureProperties /></div>;
  return (
    <div className="panel-body">
      {!chosen && (
        <>
          <div className="sec">{t('panel.map')}</div>
          <div className="row"><label>{t('props.name')}</label><span>{map.name}</span></div>
          <div className="row"><label>{t('mapSettings.type')}</label><span>{t(`mapType.${map.mapType}` as MessageKey)}{map.region ? ` · ${map.region}` : ''}</span></div>
          {map.tags.length > 0 && <div className="row"><label>{t('props.tags')}</label><span className="prop-tags">{map.tags.map((tag) => <span key={tag} className="chip">{tag}</span>)}</span></div>}
          <div className="row"><label>{t('props.file')}</label><span className="mono hint">{file}</span></div>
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
          {editable && <LevelProperties />}
          {editable && <p className="hint">{t('props.noSelection')}</p>}
        </>
      )}
      {light && (
        <>
          <div className="sec">{t('light.title')}</div>
          <div className="row"><label htmlFor="l-b">{t('light.bright')}</label><input id="l-b" type="number" min={0} step={5} value={light.brightFt} onChange={(e) => updateLight(light.id, { brightFt: Math.max(0, Number(e.target.value)) })} /></div>
          <div className="row"><label htmlFor="l-d">{t('light.dim')}</label><input id="l-d" type="number" min={0} step={5} value={light.dimFt} onChange={(e) => updateLight(light.id, { dimFt: Math.max(0, Number(e.target.value)) })} /></div>
          <div className="row"><label htmlFor="l-c">{t('light.color')}</label><input id="l-c" type="color" value={light.color} onChange={(e) => updateLight(light.id, { color: e.target.value })} /></div>
          <LightAnimationFields idPrefix="l-anim" value={light.animation} color={light.color} onChange={(animation) => updateLight(light.id, { animation })} />
          <div className="row"><label>{t('light.on')}</label><input type="checkbox" checked={light.on} onChange={() => toggleLight(light.id)} /></div>
          <button className="btn sm danger" onClick={() => removeLight(light.id)}><Icon name="trash" />{t('light.remove')}</button>
        </>
      )}
      {selSound && <SoundProperties id={selSound} />}
      {(shapeChosen || placedAsset || walls.length > 0 || zone) && <div className="sec">{t('props.selection')}</div>}
      {shapeChosen ? (
        <ShapeProperties />
      ) : placedAsset ? (
        <PlacedAssetProperties id={placedAsset} />
      ) : walls.length > 0 ? (
        <WallProperties walls={walls} />
      ) : zone ? (
        <ZoneProperties id={zone.id} editable={editable} />
      ) : null}
    </div>
  );
}

/** The level shown (DC-198): its name, its height in feet and whether the sun casts shadows on it. */
function LevelProperties() {
  const { t } = useI18n();
  const level = useStore((s) => {
    const list = storeysOf(s.mapDoc ? { ...s.mapDoc, aside: s.scene.mapAside ?? s.mapDoc.aside } : null);
    const at = list.find((x) => x.id === (s.scene.mapAside?.storey ?? list[0]!.id)) ?? list[0]!;
    return `${at.id}\n${at.name}\n${at.height}`;
  });
  const sun = useStore((s) => sunShadowsOf(s.scene.mapAside));
  const hasMap = useStore((s) => !!s.mapDoc);
  const [id, shownName, height] = level.split('\n') as [string, string, string];
  const [name, setName] = useState<string | null>(null);
  if (!hasMap) return null;
  return (
    <>
      <div className="sec">{t('level.title')}</div>
      <div className="row"><label htmlFor="lv-name">{t('props.name')}</label>
        <input id="lv-name" type="text" value={name ?? shownName} onChange={(e) => setName(e.target.value)} onBlur={() => { if (name !== null) renameStorey(id, name); setName(null); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      </div>
      <div className="row"><label htmlFor="lv-height">{t('level.height')}</label>
        <span className="range-value">
          <input id="lv-height" type="number" step={5} value={Number(height)} onChange={(e) => { const v = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(v)) setStoreyValues(id, { height: v }); }} />
          <output htmlFor="lv-height">{t('level.feet', { n: Number(height) })}</output>
        </span>
      </div>
      <label className="cmd-check"><input type="checkbox" checked={sun} onChange={(e) => setStoreyValues(id, { sunShadows: e.target.checked })} />{t('level.sunShadows')}</label>
      <p className="hint">{t('level.hint')}</p>
    </>
  );
}

/** An area chosen (E-110): its name, colour, fog look and "secret" changed here; its shape with "Bearbeiten …". */
function ZoneProperties({ id, editable }: { id: string; editable: boolean }) {
  const { t } = useI18n();
  const zone = useStore((s) => s.scene.zones.find((z) => z.id === id));
  const [name, setName] = useState<string | null>(null);
  if (!zone) return null;
  if (!editable) {
    return (
      <>
        <div className="row"><label>{t('props.name')}</label><span><span className="swatch" style={{ background: zone.color }} /> {zone.name}</span></div>
        <div className="row"><label>{t('area.cmd.biome')}</label><span>{zone.biome ? t(`biome.${zone.biome}` as MessageKey) : t('area.cmd.biomeMap')}{zone.secret ? ` · ${t('area.secret')}` : ''}</span></div>
      </>
    );
  }
  // The name is taken when the field is left (one undo step, never empty).
  const commitName = () => {
    if (name !== null) updateZone(id, { name });
    setName(null);
  };
  return (
    <>
      <div className="row"><label htmlFor="z-name">{t('props.name')}</label>
        <input id="z-name" value={name ?? zone.name} onChange={(e) => setName(e.target.value)} onBlur={commitName} onKeyDown={(e) => { if (e.key === 'Enter') commitName(); if (e.key === 'Escape') setName(null); }} />
      </div>
      <div className="row"><label htmlFor="z-color">{t('area.color')}</label><input id="z-color" type="color" value={zone.color} onChange={(e) => updateZone(id, { color: e.target.value })} /></div>
      <div className="row"><label htmlFor="z-biome">{t('area.cmd.biome')}</label>
        <select id="z-biome" value={zone.biome ?? ''} onChange={(e) => updateZone(id, { biome: (e.target.value || null) as FogBiome | null })}>
          <option value="">{t('area.cmd.biomeMap')}</option>
          {FOG_BIOMES.map((b) => <option key={b} value={b}>{t(`biome.${b}` as MessageKey)}</option>)}
        </select>
      </div>
      <label className="cmd-check"><input type="checkbox" checked={zone.secret} onChange={(e) => updateZone(id, { secret: e.target.checked })} />{t('area.cmd.secret')}</label>
      {zone.room && (
        <>
          <label className="cmd-check" title={t('rooms.activeHint')}><input type="checkbox" checked={!zone.room.off} onChange={(e) => setRoomActive(id, e.target.checked)} />{t('rooms.active')}</label>
          <p className="hint">{zone.room.off ? t('rooms.isOff') : zone.shape.length ? t('rooms.follows') : t('rooms.isOpen')}</p>
        </>
      )}
      <button className="btn sm" onClick={() => startAreaCommand(id)}><Icon name="zone" />{t('area.edit')} …</button>
      <button className="btn sm danger" onClick={() => deleteArea(id)}><Icon name="trash" />{t('area.delete')}</button>
    </>
  );
}

/** The selected walls (Map Forge, DC-014): their kind, the length of a single one, delete. */
function WallProperties({ walls }: { walls: readonly Wall[] }) {
  const { t } = useI18n();
  const grid = useStore((s) => s.scene.map.grid);
  const kinds = new Set(walls.map((w) => w.kind));
  const kind = (kinds.size === 1 && walls[0]?.kind) || '';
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
  // Several chosen (E-110): turned, scaled, mirrored and deleted together; the rest is for one.
  const more = useStore((s) => s.assetMore.length);
  if (!a) return null;
  if (more > 0) {
    return (
      <>
        <p className="hint">{t('props.several', { n: more + 1 })}</p>
        <NumberRow id="pa-rot" label={t('placed.rotation')} value={a.rotation} step={15} onCommit={(v) => changeChosenAssets({ delta: v - a.rotation })} />
        <NumberRow id="pa-scale" label={t('placed.scale')} value={a.scale} step={0.25} min={0.25} max={8} onCommit={(v) => v > 0 && changeChosenAssets({ factor: v / a.scale })} />
        <button className="btn sm" onClick={() => changeChosenAssets({ flip: true })}><Icon name="flip" />{t('paste.flip')}</button>
        <button className="btn sm danger" onClick={deleteChosenAssets}><Icon name="trash" />{t('placed.remove')}</button>
      </>
    );
  }
  return (
    <>
      <div className="row"><label>{t('placed.title')}</label><span>{info?.name ?? a.assetPath}</span></div>
      {!info && <p className="hint">{t('placed.missing')}</p>}
      <NumberRow id="pa-rot" label={t('placed.rotation')} value={a.rotation} step={15} onCommit={(v) => rotatePlacedAsset(id, v - a.rotation)} />
      <NumberRow id="pa-scale" label={t('placed.scale')} value={a.scale} step={0.25} min={0.25} max={8} onCommit={(v) => v > 0 && scalePlacedAsset(id, v / a.scale)} />
      {info?.interior && <PlacedInteriorTrigger id={id} own={a.interiorTrigger} fromAsset={info.interior.trigger} />}
      {info?.light && <PlacedLight id={id} own={a.overrides?.light} asset={info.light} />}
      {info?.sound && <PlacedSound id={id} own={a.overrides?.sound} asset={info.sound} />}
      <button className="btn sm" aria-pressed={!!a.flip} onClick={() => flipPlacedAsset(id)}><Icon name="flip" />{t('paste.flip')}</button>
      {hasVariants && (
        <div className="row"><label htmlFor="pa-var">{t('placed.variant')}</label>
          <select id="pa-var" value={a.assetPath} onChange={(e) => setAssetVariant(id, e.target.value)}>
            {assetVariants(a.assetPath).map((path) => <option key={path} value={path}>{state.assetInfo[path]?.name ?? path.slice(path.lastIndexOf('/') + 1)}</option>)}
          </select>
        </div>
      )}
      <button className="btn sm danger" onClick={() => deletePlacedAsset(id)}><Icon name="trash" />{t('placed.remove')}</button>
      <p className="hint">{t('picker.hint')}</p>
    </>
  );
}

/** Whether a placement keeps its asset's light or sound, has its own, or none here (DC-172). */
type OwnChoice = 'asset' | 'own' | 'none';
const choiceOf = (own: object | null | undefined): OwnChoice => (own === undefined ? 'asset' : own === null ? 'none' : 'own');

/** A placed asset's light here (DC-172, L-11): the asset's, its own values, or none. */
function PlacedLight({ id, own, asset }: { id: string; own: PlacementOverrides['light']; asset: NonNullable<AssetSidecar['light']> }) {
  const { t } = useI18n();
  const choice = choiceOf(own);
  const l = { ...asset, ...(own ?? {}), animation: own?.animation === null ? undefined : (own?.animation ?? asset.animation) };
  const set = (patch: NonNullable<PlacementOverrides['light']>) => setPlacementOverride(id, 'light', patch);
  return (
    <>
      <div className="row">
        <label htmlFor="pa-light">{t('placed.light')}</label>
        <select id="pa-light" value={choice} onChange={(e) => {
          const v = e.target.value as OwnChoice;
          setPlacementOverride(id, 'light', v === 'asset' ? undefined : v === 'none' ? null : {});
        }}>
          <option value="asset">{t('placed.asAsset')}</option>
          <option value="own">{t('placed.ownHere')}</option>
          <option value="none">{t('placed.noneHere')}</option>
        </select>
      </div>
      {choice === 'own' && (
        <>
          <NumberRow id="pa-lb" label={t('light.bright')} value={l.brightFt} step={5} min={0} onCommit={(v) => set({ brightFt: Math.max(0, v) })} />
          <NumberRow id="pa-ld" label={t('light.dim')} value={l.dimFt} step={5} min={0} onCommit={(v) => set({ dimFt: Math.max(0, v) })} />
          <div className="row"><label htmlFor="pa-lc">{t('light.color')}</label><input id="pa-lc" type="color" value={l.color} onChange={(e) => set({ color: e.target.value })} /></div>
          <LightAnimationFields idPrefix="pa-la" value={l.animation} color={l.color} onChange={(animation) => set({ animation: animation ?? null })} />
        </>
      )}
    </>
  );
}

/** A placed asset's sound here (DC-172, L-11): the asset's, its own volume and reach, or none. */
function PlacedSound({ id, own, asset }: { id: string; own: PlacementOverrides['sound']; asset: NonNullable<AssetSidecar['sound']> }) {
  const { t } = useI18n();
  const choice = choiceOf(own);
  const s = { ...asset, ...(own ?? {}) };
  return (
    <>
      <div className="row">
        <label htmlFor="pa-sound">{t('placed.sound')}</label>
        <select id="pa-sound" value={choice} onChange={(e) => {
          const v = e.target.value as OwnChoice;
          setPlacementOverride(id, 'sound', v === 'asset' ? undefined : v === 'none' ? null : {});
        }}>
          <option value="asset">{t('placed.asAsset')}</option>
          <option value="own">{t('placed.ownHere')}</option>
          <option value="none">{t('placed.noneHere')}</option>
        </select>
      </div>
      {choice === 'own' && (
        <>
          <div className="row"><label htmlFor="pa-sv">{t('sound.volume')}</label><input id="pa-sv" type="range" min={0} max={1} step={0.05} value={s.volume} onChange={(e) => setPlacementOverride(id, 'sound', { volume: Number(e.target.value) })} /></div>
          <NumberRow id="pa-sr" label={t('sound.radius')} value={s.radiusFt} step={5} min={5} onCommit={(v) => v > 0 && setPlacementOverride(id, 'sound', { radiusFt: v })} />
          <label className="cmd-check"><input type="checkbox" checked={!!s.fade} onChange={(e) => setPlacementOverride(id, 'sound', { fade: e.target.checked })} />{t('sound.fade')}</label>
        </>
      )}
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

const WALL_KINDS: readonly WallKind[] = ['wall', 'door', 'secret-door', 'window', 'cliff'];

/* ---------- Fog ---------- */

/** Swatches in each biome's colours (Dungeon-Manager's `BIOMES`). */
function biomeSwatch(b: string): string {
  const c = BIOMES[b]?.colours ?? ['#2a3238', '#66737c', '#b9c5cc'];
  return `linear-gradient(180deg, ${c[0]}, ${c[1]} 60%, ${c[2]})`;
}

export function FogPanel() {
  const { t } = useI18n();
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

      <div className="sec">{t('fog.dmView')}</div>
      <div className="row"><label htmlFor="f-mem">{t('fog.memoryOpacity')}</label><input id="f-mem" type="range" min={0.2} max={0.95} step={0.05} value={mem} onChange={(e) => setFogOption('memoryOpacity', Number(e.target.value))} /></div>
      <div className="row"><label htmlFor="f-brush">{t('fog.brushSize')}</label><input id="f-brush" type="range" min={0.5} max={6} step={0.5} value={brush} onChange={(e) => setFogOption('brushCells', Number(e.target.value))} /></div>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={dmSee} onChange={() => toggle('dmSeeThrough')} />{t('fog.dmSeeThrough')}</label>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={roofsSee} onChange={() => toggle('roofsSeeThrough')} />{t('fog.roofsSeeThrough')}</label>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={dmHidden} onChange={toggleDmFog} />{t('fog.hideInDm')}</label>
      {/* How the fog looks and spreads is a device setting (E-101). */}
      <button className="btn sm settings-link" onClick={() => { window.focus(); openSettings('fog'); }}><Icon name="gear" />{t('settings.fogLink')}</button>
    </div>
  );
}

/** The test figure of the Map Forge (DC-196): how far it sees in the dark, the light it carries, its size. */
function TestFigureProperties() {
  const { t } = useI18n();
  // Read again with every change: the figure is changed in place.
  const vision = useStore((s) => s.testToken?.visionFt ?? 0);
  const lightFt = useStore((s) => s.testToken?.lightFt ?? 0);
  const size = useStore((s) => s.testToken?.size ?? 1);
  return (
    <>
      <div className="sec">{t('test.title')}</div>
      <p className="hint">{t('test.hint')}</p>
      <div className="row">
        <label htmlFor="tf-vision">{t('test.darkvision')}</label>
        <span className="range-value">
          <input id="tf-vision" type="range" min={0} max={120} step={5} value={vision} onChange={(e) => updateTestToken({ visionFt: Number(e.target.value) })} />
          <output htmlFor="tf-vision">{t('walls.feet', { n: vision })}</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor="tf-light">{t('test.light')}</label>
        <span className="range-value">
          <input id="tf-light" type="range" min={0} max={60} step={5} value={lightFt} onChange={(e) => updateTestToken({ lightFt: Number(e.target.value) })} />
          <output htmlFor="tf-light">{t('walls.feet', { n: lightFt })}</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor="tf-size">{t('test.size')}</label>
        <span className="range-value">
          <input id="tf-size" type="range" min={1} max={4} step={1} value={size} onChange={(e) => updateTestToken({ size: Number(e.target.value) })} />
          <output htmlFor="tf-size">{t('ground.cells', { n: size })}</output>
        </span>
      </div>
      <button className="btn sm danger" onClick={() => setTestToken(false)}><Icon name="trash" />{t('test.remove')}</button>
    </>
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
  useStore((s) => s.scene.mapAside);
  const storeys = shownStoreys();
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
                  {/* Another storey (DC-160): the figure stands there, where it is. */}
                  {storeys.length > 1 && (
                    <select aria-label={t('storeys.moveToken')} value="" onChange={(e) => e.target.value && moveTokenToStorey(k.id, e.target.value)}>
                      <option value="">{t('storeys.moveToken')}</option>
                      {storeys.filter((x) => x.id !== shownStorey()).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                  )}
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
      {/* The calibration is a device setting (E-101). */}
      <button className="btn sm settings-link" onClick={() => { window.focus(); openSettings('table'); }}><Icon name="gear" />{t('settings.tableSettings')}</button>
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

/**
 * Where a creature lies and its pictures (DC-171): its token and portrait picked into its folder, a
 * monster's or NPC's category (its folder moves there when saved).
 */
function CreatureFiling({ c }: { c: Creature }) {
  const { t } = useI18n();
  useStore((s) => s.creatures);
  const folder = creatureFolderOf(c.id);
  const [category, setCategory] = useState(creatureCategory(c.id));
  useEffect(() => setCategory(creatureCategory(c.id)), [c.id, folder]);
  const commit = () => {
    const next = folderPath(category);
    setCategory(next);
    if (next !== creatureCategory(c.id)) setCreatureCategory(c.id, next);
  };
  return (
    <>
      <div className="sec">{t('creature.filing')}</div>
      <div className="row">
        <label>{t('creature.token')}</label>
        <button className="btn sm" onClick={() => void pickCreatureImage(c.id, 'token')}><Icon name="import" />{c.token.image ? t('creature.replaceImage') : t('creature.pickImage')}</button>
      </div>
      <div className="row">
        <label>{t('creature.portrait')}</label>
        <button className="btn sm" onClick={() => void pickCreatureImage(c.id, 'portrait')}><Icon name="import" />{c.token.portrait ? t('creature.replaceImage') : t('creature.pickImage')}</button>
      </div>
      {c.role !== 'pc' && (
        <div className="row">
          <label htmlFor="cr-category">{t('mapCatalog.category')}</label>
          <input id="cr-category" value={category} placeholder={t('mapCatalog.noCategoryShort')} onChange={(e) => setCategory(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
        </div>
      )}
      {folder && <div className="row"><label>{t('vault.folder')}</label><span className="mono hint" title={folder}>{folder.replace(/^library\//, '')}</span></div>}
    </>
  );
}

/* ---------- Creature stat block (2024) ---------- */

export function CreaturePanel() {
  const { t } = useI18n();
  const idx = useStore((s) => s.selectedCreatureIdx);
  const c = useStore((s) => s.creatures[idx]);
  const tokenUrl = useStore((s) => (c ? s.tokenImages[c.id] : undefined));
  if (!c) return null;
  const level = c.classes?.reduce((s, x) => s + x.level, 0) ?? 1;
  const pb = c.role === 'pc' ? proficiencyBonusForLevel(Math.max(1, Math.min(20, level))) : proficiencyBonusForCr(c.cr ?? '0');
  const set = (fn: () => void) => { fn(); markDirty(); emit(); };
  return (
    <div className="panel-body">
      <div className="sheet">
        <div className="top">
          <div style={{ width: 64, height: 64, borderRadius: '50%', border: `4px solid ${c.token.ringColor}`, display: 'grid', placeItems: 'center', fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: 22, color: c.token.ringColor, overflow: 'hidden' }}>
            {tokenUrl ? <img src={tokenUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : c.name.split(' ').map((w) => w[0]).join('').slice(0, 2)}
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
        <CreatureFiling c={c} />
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
