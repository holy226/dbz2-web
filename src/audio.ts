// 코어 소리(Int16 스테레오) → 기기 샘플레이트로 바꿔 AudioWorklet에 보낸다.
import workletUrl from './audio-worklet.ts?worker&url';
export { Ring } from './ring';

export function resample(input: Int16Array, inRate: number, outRate: number): Float32Array {
  const inN = input.length >> 1;
  if (inRate === outRate) {
    const out = new Float32Array(input.length);
    for (let i = 0; i < input.length; i++) out[i] = input[i] / 32768;
    return out;
  }
  const outN = Math.round((inN * outRate) / inRate);
  const out = new Float32Array(outN * 2);
  const step = inRate / outRate;
  for (let i = 0; i < outN; i++) {
    const x = i * step;
    const a = Math.min(Math.floor(x), inN - 1);
    const b = Math.min(a + 1, inN - 1);
    const t = x - a;
    out[i * 2] = (input[a * 2] * (1 - t) + input[b * 2] * t) / 32768;
    out[i * 2 + 1] = (input[a * 2 + 1] * (1 - t) + input[b * 2 + 1] * t) / 32768;
  }
  return out;
}

export class Audio {
  private muted = false;

  /** 진단: 최근 0.5초 평균 버퍼(ms)와 끊김 횟수. */
  stats = { ms: 0, gaps: 0, target: 0 };

  private constructor(private ctx: AudioContext, private node: AudioWorkletNode) {
    node.port.onmessage = (e: MessageEvent<{ ms: number; gaps: number; target: number }>) => { this.stats = e.data; };
  }

  /** 메뉴에 보일 소리 지연(버퍼 + 기기 출력). 블루투스 이어폰 지연은 기기가 알려 주지 않으면 빠진다. */
  latencyText(): string {
    const out = ((this.ctx.baseLatency || 0) + ((this.ctx as AudioContext & { outputLatency?: number }).outputLatency || 0)) * 1000;
    return `소리 지연 ${Math.round(this.stats.ms + out)}ms (버퍼 ${Math.round(this.stats.ms)} · 출력 ${Math.round(out)} · 목표 ${Math.round(this.stats.target)} · 끊김 ${this.stats.gaps})`;
  }

  static async create(): Promise<Audio> {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule(workletUrl);
    const node = new AudioWorkletNode(ctx, 'dbz-player', { outputChannelCount: [2] });
    node.connect(ctx.destination);
    return new Audio(ctx, node);
  }

  get state(): AudioContextState { return this.ctx.state; }

  /** 사용자 입력(탭, 버튼) 안에서 불러야 iOS에서 소리가 난다. */
  async resume(): Promise<void> {
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  push(samples: Int16Array, inRate: number): void {
    if (this.muted || this.ctx.state !== 'running') return;
    const f = resample(samples, inRate, this.ctx.sampleRate);
    this.node.port.postMessage(f, [f.buffer]);
  }

  setMuted(m: boolean): void { this.muted = m; }
}
