/**
 * Handouts on the TV (DC-059): the DM shows one of the library's handouts to the players – over the
 * map, until it is hidden or another is shown. Not saved: after a restart none is shown.
 */
import { emit, log, state } from './store';
import { mediaUrl } from './textureLibrary';

/** Asked for last: a handout whose picture is found later than a newer one's is not shown. */
let asked = 0;

/** Shows the handout `relPath` on the TV; the one shown already is hidden instead. */
export async function toggleHandout(relPath: string): Promise<void> {
  if (state.tvHandout?.path === relPath) return hideHandout();
  const mine = ++asked;
  let url: string;
  try {
    url = await mediaUrl(relPath);
  } catch (e) {
    log('log.handoutFailed', { file: relPath, error: String(e) });
    return;
  }
  if (mine !== asked) return;
  state.tvHandout = { path: relPath, url };
  emit();
}

export function hideHandout(): void {
  asked++;
  if (!state.tvHandout) return;
  state.tvHandout = null;
  emit();
}
