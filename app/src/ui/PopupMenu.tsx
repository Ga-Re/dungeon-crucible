/** A small menu at the pointer (or under an element for the keyboard); a click elsewhere or Esc closes it. */
import { useEffect, useRef, type ReactNode } from 'react';

export function PopupMenu({ x, y, onClose, children }: { x: number; y: number; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const doc = ref.current?.ownerDocument ?? document;
    const click = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const id = setTimeout(() => doc.addEventListener('click', click), 0);
    doc.addEventListener('keydown', key);
    return () => { clearTimeout(id); doc.removeEventListener('click', click); doc.removeEventListener('keydown', key); };
  }, [onClose]);
  // Its first entry takes the focus, so the keyboard can go on from there.
  useEffect(() => ref.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus(), []);
  return <div ref={ref} className="menu tab-menu" role="menu" style={{ left: x, top: y }}>{children}</div>;
}
