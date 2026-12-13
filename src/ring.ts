/** 스테레오 인터리브 Float32 링버퍼. 넘치면 오래된 것을 버린다. */
export class Ring {
  private buf: Float32Array;
  private head = 0; // 읽을 위치(프레임)
  private count = 0;

  constructor(private cap: number) {
    this.buf = new Float32Array(cap * 2);
  }

  get size(): number { return this.count; }

  push(f: Float32Array): void {
    const n = f.length >> 1;
    for (let i = 0; i < n; i++) {
      const w = (this.head + this.count) % this.cap;
      this.buf[w * 2] = f[i * 2];
      this.buf[w * 2 + 1] = f[i * 2 + 1];
      if (this.count < this.cap) this.count++;
      else this.head = (this.head + 1) % this.cap;
    }
  }

  /** 오래된 것을 버려 maxFrames 이하로 줄인다. */
  trim(maxFrames: number): void {
    if (this.count <= maxFrames) return;
    const drop = this.count - maxFrames;
    this.head = (this.head + drop) % this.cap;
    this.count = maxFrames;
  }

  /** out을 채우고 실제로 읽은 프레임 수를 돌려준다. 모자란 부분은 0.
   *  skip > 0이면 skip 프레임마다 원본 한 프레임을 건너뛴다(쌓인 지연을 조금씩 줄인다). */
  pull(out: Float32Array, skip = 0): number {
    const want = out.length >> 1;
    let n = 0;
    for (; n < want && this.count > 0; n++) {
      out[n * 2] = this.buf[this.head * 2];
      out[n * 2 + 1] = this.buf[this.head * 2 + 1];
      this.head = (this.head + 1) % this.cap;
      this.count--;
      if (skip > 0 && (n + 1) % skip === 0 && this.count > 0) {
        this.head = (this.head + 1) % this.cap;
        this.count--;
      }
    }
    out.fill(0, n * 2);
    return n;
  }
}

/** 쌓인 프레임이 목표보다 많으면 몇 프레임마다 하나씩 건너뛸지(0 = 건너뛰지 않음). 약 1% 빠르게 읽어 지연을 줄인다. */
export function catchUp(size: number, target: number): number {
  return size > target ? 100 : 0;
}

/** 기기에 맞춰 버퍼 목표를 정한다: 작게 시작해 끊기면 늘리고, 오래 안 끊기면 다시 줄인다. */
export class Pacer {
  private ms = 25;
  private calm = -1; // 마지막 조정 시각(초)

  constructor(private rate: number) {}

  get targetMs(): number { return this.ms; }
  get target(): number { return Math.round((this.ms / 1000) * this.rate); }
  get limit(): number { return this.target * 2; }

  /** now: 초, short: 이번에 소리가 모자랐나, flowing: 최근에 소리가 들어오고 있었나. */
  tick(now: number, short: boolean, flowing: boolean): void {
    if (short && flowing) {
      if (now - this.calm >= 0.05) this.ms = Math.min(80, this.ms + 5);
      this.calm = now;
    } else if (now - this.calm >= 5) {
      this.ms = Math.max(20, this.ms - 2);
      this.calm = now;
    }
  }
}
