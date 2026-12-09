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

  /** out을 채우고 실제로 읽은 프레임 수를 돌려준다. 모자란 부분은 0. */
  pull(out: Float32Array): number {
    const want = out.length >> 1;
    const n = Math.min(want, this.count);
    for (let i = 0; i < n; i++) {
      out[i * 2] = this.buf[this.head * 2];
      out[i * 2 + 1] = this.buf[this.head * 2 + 1];
      this.head = (this.head + 1) % this.cap;
    }
    this.count -= n;
    out.fill(0, n * 2);
    return n;
  }
}
