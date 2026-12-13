// AudioWorklet: 메인 스레드가 보낸 조각을 링버퍼에 넣고 재생한다.
import { catchUp, Ring } from './ring';

declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor { readonly port: MessagePort; }

class Player extends AudioWorkletProcessor {
  private ring = new Ring(Math.round(sampleRate * 0.25));
  private tmp = new Float32Array(256);
  // 화면보다 소리가 늦지 않게: 평소 약 40ms를 유지하고(넘으면 1% 빠르게 읽어 줄임), 80ms를 넘으면 바로 40ms로 자른다.
  private target = Math.round(sampleRate * 0.04);
  private limit = Math.round(sampleRate * 0.08);
  private sum = 0; // 진단: 0.5초마다 평균 버퍼 크기와 끊김 횟수를 메인 스레드에 알린다
  private calls = 0;
  private gaps = 0;

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<Float32Array>) => {
      this.ring.push(e.data);
      if (this.ring.size > this.limit) this.ring.trim(this.target);
    };
  }

  process(_in: Float32Array[][], outputs: Float32Array[][]): boolean {
    const [l, r] = outputs[0];
    const n = l.length;
    if (this.tmp.length < n * 2) this.tmp = new Float32Array(n * 2);
    const t = this.tmp.subarray(0, n * 2);
    this.sum += this.ring.size;
    const got = this.ring.pull(t, catchUp(this.ring.size, this.target));
    if (got > 0 && got < n) this.gaps++;
    if (++this.calls * n >= sampleRate / 2) {
      this.port.postMessage({ ms: (this.sum / this.calls / sampleRate) * 1000, gaps: this.gaps });
      this.sum = this.calls = this.gaps = 0;
    }
    for (let i = 0; i < n; i++) {
      l[i] = t[i * 2];
      if (r) r[i] = t[i * 2 + 1];
    }
    return true;
  }
}

registerProcessor('dbz-player', Player);
