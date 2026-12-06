import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { AssetThumb } from './AssetThumb';

vi.mock('../app/textureLibrary', () => ({ mediaUrl: async (rel: string) => `dc-asset://file/${rel}` }));
afterEach(cleanup);

describe('AssetThumb', () => {
  it('plays an effect\'s video while the pointer is over it, and shows the thumbnail again after', async () => {
    const { container } = render(<AssetThumb relPath="library/assets/effects/flame.webm" thumb="thumb.png" icon="bolt" />);
    const box = container.firstElementChild!;
    expect(box.querySelector('img')?.getAttribute('src')).toBe('thumb.png');
    fireEvent.pointerEnter(box);
    await waitFor(() => expect(box.querySelector('video')?.getAttribute('src')).toBe('dc-asset://file/library/assets/effects/flame.webm'));
    expect(box.querySelector('img')).toBeNull();
    fireEvent.pointerLeave(box);
    await waitFor(() => expect(box.querySelector('video')).toBeNull());
    expect(box.querySelector('img')).not.toBeNull();
  });

  it('a still picture stays a picture', async () => {
    const { container } = render(<AssetThumb relPath="library/assets/objects/barrel.png" thumb="thumb.png" icon="box" />);
    fireEvent.pointerEnter(container.firstElementChild!);
    await new Promise((r) => setTimeout(r, 20));
    expect(container.querySelector('video')).toBeNull();
  });
});
