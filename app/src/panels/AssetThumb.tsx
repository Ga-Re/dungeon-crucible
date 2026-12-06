/**
 * An asset's picture on its card or tile (DM 2026-12-06): its thumbnail, and for an animated one
 * (an effect's video) the animation itself while the pointer is over it – so one sees how it looks
 * without placing it. Only the one under the pointer loads its video.
 */
import { useEffect, useState } from 'react';
import { Icon, type IconName } from '../ui/Icon';
import { mediaUrl } from '../app/textureLibrary';

const VIDEO = /\.(webm|mp4)$/i;

export function AssetThumb({ relPath, thumb, icon }: { relPath: string; thumb: string | null; icon: IconName }) {
  const animated = VIDEO.test(relPath);
  const [over, setOver] = useState(false);
  const [video, setVideo] = useState<string | null>(null);
  useEffect(() => {
    if (!over || !animated) return;
    let live = true;
    void mediaUrl(relPath).then((u) => live && setVideo(u), () => undefined);
    return () => {
      live = false;
      setVideo(null);
    };
  }, [over, animated, relPath]);
  return (
    <div className="vault-thumb" onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)}>
      {video ? (
        <video src={video} poster={thumb ?? undefined} autoPlay loop muted playsInline draggable={false} />
      ) : thumb ? (
        <img src={thumb} alt="" draggable={false} />
      ) : (
        <Icon name={icon} />
      )}
    </div>
  );
}
