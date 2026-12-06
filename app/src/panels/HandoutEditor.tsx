/**
 * The handout editor (DC-212): how a handout is shown to the players – its type, frame, what it lies
 * on, title and caption, its size on the screen, turned or not – with a preview of the screen. Shares
 * the asset editor's draft: OK writes the sidecar, Cancel drops the draft, the tab keeps it meanwhile.
 */
import { useEffect, useState } from 'react';
import { SUBKINDS } from '../core/assets';
import { HANDOUT_DEFAULT, HANDOUT_FRAMES, HANDOUT_PAPERS, type HandoutLook } from '../core/handout';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { HandoutView } from '../ui/HandoutView';
import { useStore } from '../app/store';
import { mediaUrl } from '../app/textureLibrary';
import { backToCatalog, closeAssetEditor, saveAssetEditor, updateEditorDraft } from '../app/vault';

export function HandoutEditorView() {
  const { t } = useI18n();
  const editor = useStore((s) => s.vault.editor)!;
  const { draft } = editor;
  const look = draft.handout ?? HANDOUT_DEFAULT;
  const [image, setImage] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void mediaUrl(editor.relPath).then((u) => live && setImage(u));
    return () => {
      live = false;
    };
  }, [editor.relPath]);
  const set = (patch: Partial<HandoutLook>) => updateEditorDraft((a) => ({ ...a, handout: { ...(a.handout ?? HANDOUT_DEFAULT), ...patch } }));
  // An emptied text is no text: the field leaves the file.
  const setText = (key: 'title' | 'caption', text: string) =>
    updateEditorDraft((a) => {
      const { [key]: _old, ...rest } = a.handout ?? HANDOUT_DEFAULT;
      return { ...a, handout: text ? { ...rest, [key]: text } : rest };
    });
  const setType = (subkind: string) =>
    updateEditorDraft((a) => {
      const { subkind: _old, ...rest } = a;
      return subkind ? { ...rest, subkind } : rest;
    });
  // The DM's own type (set in the Properties) stays on offer next to the built-in ones.
  const types = draft.subkind && !SUBKINDS.handout.includes(draft.subkind) ? [...SUBKINDS.handout, draft.subkind] : SUBKINDS.handout;
  const typeLabel = (k: string) => (SUBKINDS.handout.includes(k) ? t(`subkind.${k}` as MessageKey) : k);
  return (
    <div className="asset-editor">
      <div className="vault-bar">
        <button className="btn sm" onClick={backToCatalog}><Icon name="chev" />{t('editor.back')}</button>
        <b className="asset-editor-name">{draft.name}</b>
        <span className="hint">{t('handout.hint')}</span>
      </div>
      <div className="asset-stage handout-stage">
        <div className="handout-screen" role="img" aria-label={t('handout.preview')}>
          <HandoutView image={image} look={look} />
        </div>
      </div>
      <form
        className="command-panel asset-panel"
        aria-labelledby="he-title"
        onKeyDown={(e) => e.key === 'Escape' && closeAssetEditor()}
        onSubmit={(e) => {
          e.preventDefault();
          void saveAssetEditor();
        }}
      >
        <div className="cmd-head">
          <b id="he-title">{t('handout.title')}</b>
          <button type="button" className="ab-btn" title={t('start.cancel')} aria-label={t('start.cancel')} onClick={closeAssetEditor}><Icon name="close" /></button>
        </div>
        <div className="cmd-body">
          <label className="cmd-field">
            <span>{t('handout.type')}</span>
            <select value={draft.subkind ?? ''} onChange={(e) => setType(e.target.value)}>
              <option value="">{t('handout.noType')}</option>
              {types.map((k) => <option key={k} value={k}>{typeLabel(k)}</option>)}
            </select>
          </label>
          <label className="cmd-field">
            <span>{t('handout.frame')}</span>
            <select value={look.frame} onChange={(e) => set({ frame: e.target.value as HandoutLook['frame'] })}>
              {HANDOUT_FRAMES.map((f) => <option key={f} value={f}>{t(`handout.frame.${f}` as MessageKey)}</option>)}
            </select>
          </label>
          <label className="cmd-field">
            <span>{t('handout.paper')}</span>
            <select value={look.paper} onChange={(e) => set({ paper: e.target.value as HandoutLook['paper'] })}>
              {HANDOUT_PAPERS.map((p) => <option key={p} value={p}>{t(`handout.paper.${p}` as MessageKey)}</option>)}
            </select>
          </label>
          <label className="cmd-field">
            <span>{t('handout.titleText')}</span>
            <input value={look.title ?? ''} onChange={(e) => setText('title', e.target.value)} />
          </label>
          <label className="cmd-field">
            <span>{t('handout.caption')}</span>
            <input value={look.caption ?? ''} onChange={(e) => setText('caption', e.target.value)} />
          </label>
          <div className="cmd-sec">{t('handout.onScreen')}</div>
          <label className="cmd-field">
            <span>{t('handout.size')}</span>
            <select value={look.size} onChange={(e) => set({ size: e.target.value as HandoutLook['size'] })}>
              <option value="centred">{t('handout.size.centred')}</option>
              <option value="full">{t('handout.size.full')}</option>
            </select>
          </label>
          <label className="cmd-check">
            <input type="checkbox" checked={look.rotated} onChange={(e) => set({ rotated: e.target.checked })} />
            {t('handout.rotated')}
          </label>
          <p className="hint">{t('handout.later')}</p>
        </div>
        <div className="cmd-buttons">
          <button type="button" className="btn" onClick={closeAssetEditor}>{t('start.cancel')}</button>
          <button type="submit" className="btn pri">{t('area.cmd.ok')}</button>
        </div>
      </form>
    </div>
  );
}
