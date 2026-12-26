import { useEffect, useRef } from 'react';
import { createScene, type SkyState } from './scene';

export function Sky({ state, onInk }: { state: SkyState; onInk: (color: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof createScene> | null>(null);
  useEffect(() => {
    const s = createScene(canvas.current!, onInk);
    scene.current = s;
    return () => s.destroy();
  }, [onInk]);
  useEffect(() => scene.current?.set(state), [state]);
  return <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />;
}
