// 시험용: 그리기 호출을 기록하는 가짜 2D 문맥.
export type Call = [string, ...unknown[]];

export interface FakeCtx extends CanvasRenderingContext2D {
  log: Call[];
}

export function fakeCtx(opts: { measure?: number } = {}): FakeCtx {
  const log: Call[] = [];
  const canvas = { width: 1024, height: 960 } as HTMLCanvasElement;
  const props: Record<string, unknown> = { canvas, imageSmoothingEnabled: true };
  const methods = ['save', 'restore', 'translate', 'scale', 'fillText', 'fillRect', 'clearRect', 'beginPath',
    'rect', 'clip', 'drawImage', 'putImageData'];
  const target: Record<string, unknown> = { log };
  for (const m of methods) target[m] = (...args: unknown[]) => { log.push([m, ...args]); };
  target.measureText = (s: string) => ({ width: opts.measure ?? s.length * 10 });
  return new Proxy(target, {
    get: (t, k: string) => (k in t ? t[k] : props[k]),
    set: (_t, k: string, v) => { props[k] = v; log.push(['set', k, v]); return true; },
  }) as unknown as FakeCtx;
}
