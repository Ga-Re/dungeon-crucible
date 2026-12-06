/**
 * A handout as the players see it (DC-212): the picture with its frame on its paper, a title above
 * and a caption below, filling the screen or in its middle, turned for players sitting opposite.
 * Fills the box it is put in (the screen, or the editor's preview of it).
 */
import type { HandoutLook } from '../core/handout';
import './handout.css';

export function HandoutView({ image, look }: { image: string | null; look: HandoutLook }) {
  return (
    <div className={`handout-view paper-${look.paper} size-${look.size} ${look.rotated ? 'rotated' : ''}`}>
      <figure className={`handout-sheet frame-${look.frame}`}>
        {look.title && <figcaption className="handout-title">{look.title}</figcaption>}
        {image && <img src={image} alt="" draggable={false} />}
        {look.caption && <figcaption className="handout-caption">{look.caption}</figcaption>}
      </figure>
    </div>
  );
}
