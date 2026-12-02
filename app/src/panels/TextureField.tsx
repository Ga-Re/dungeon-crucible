/**
 * A texture field (DC-176, E-110): the texture chosen – its picture and name – or "none". A click opens
 * the texture window on the field's kind (floating, unless the DM docked it somewhere); what is clicked
 * there comes into this field until another field asks.
 */
import { useEffect, useRef } from 'react';
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon } from '../ui/Icon';
import { useStore } from '../app/store';
import type { TextureKind } from '../core/packs';
import { askTexture, forgetTextureTarget } from '../app/textureChoice';
import { textureUrl } from '../app/textureLibrary';
import { dock } from '../app/docking';

/** The texture window shown: where it was, or floating beside the panels. */
export function showTextureWindow(): void {
  if (dock.isVisible('textures')) dock.focus('textures');
  else dock.float('textures', { x: 340, y: 120, width: 560, height: 640 });
}

export function TextureField({ id, fieldKey, label, art, subkind, value, none, onChange, disabled }: {
  /** For a label pointing at it. */
  id?: string;
  /** Which field: the element or option it sets (another one, another field). */
  fieldKey: string;
  label: MessageKey;
  art: TextureKind;
  /** The subkind the window starts with, if the library has it (roofs: "roofs"). */
  subkind?: string;
  value: string | null;
  /** It may be empty: what "none" is called. */
  none?: MessageKey;
  onChange: (ref: string | null) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const entry = useStore((s) => (value ? s.textures.entries.find((e) => e.ref === value) : undefined));
  const asking = useStore((s) => s.textureTarget?.key === fieldKey);
  // The window stays open: a texture picked later goes through what this field does now (not at the click).
  const latest = useRef(onChange);
  latest.current = onChange;
  // Gone (the panel closed, another element chosen): the window no longer puts textures here.
  useEffect(() => () => forgetTextureTarget(fieldKey), [fieldKey]);
  const url = entry ? textureUrl(entry) : null;
  const name = value ? (entry?.name ?? value.slice(value.lastIndexOf('/') + 1)) : none ? t(none) : t('textures.noneChosen');
  return (
    <button
      type="button"
      id={id}
      className={`texture-field ${asking ? 'on' : ''}`}
      disabled={disabled}
      aria-pressed={asking}
      title={t('textures.chooseFor', { what: t(label) })}
      aria-label={`${t(label)}: ${name}`}
      onClick={() => {
        askTexture({ key: fieldKey, label, art, ...(subkind ? { subkind } : {}), value, ...(none ? { none } : {}), set: (ref) => latest.current(ref) });
        showTextureWindow();
      }}
    >
      <span className="texture-field-thumb">{url ? <img src={url} alt="" draggable={false} /> : <Icon name="grid" />}</span>
      <span className="texture-field-name">{name}</span>
      <Icon name="chev" />
    </button>
  );
}
