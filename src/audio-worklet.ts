// AudioWorklet: 메인 스레드가 보낸 조각을 링버퍼에 넣고 재생한다.
import { Ring } from './ring';

declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor { readonly port: MessagePort; }

class Player extends AudioWorkletProcessor {
  private ring = new Ring(Math.round(sampleRate * 0.25));
  private tmp = new Float32Array(256);
  private target = Math.round(sampleRate * 0.1); // 지연이 쌓이지 않게 약 100ms로 묶는다

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<Float32Array>) => {
      this.ring.push(e.data);
      this.ring.trim(this.target);
    };
  }

  process(_in: Float32Array[][], outputs: Float32Array[][]): boolean {
    const [l, r] = outputs[0];
    const n = l.length;
    if (this.tmp.length < n * 2) this.tmp = new Float32Array(n * 2);
    const t = this.tmp.subarray(0, n * 2);
    this.ring.pull(t);
    for (let i = 0; i < n; i++) {
      l[i] = t[i * 2];
      if (r) r[i] = t[i * 2 + 1];
    }
    return true;
  }
}

registerProcessor('dbz-player', Player);
