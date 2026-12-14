// HD 개정판 Tune.cs 이식: 배속 중에도 음악은 보통 빠르기로.
// 본 코어는 배속으로 돌고 음악 트랙(4~7)은 「쉬는 자리」에 세워 효과음만 낸다.
// 음악은 그림자 상태(따로 저장해 둔 코어 상태)를 보통 빠르기로 한 프레임씩 돌려 만든다.
// 소리 드라이버 RAM: 0x54E(1358)부터 21바이트씩 8트랙. 0~3 효과음, 4~7 음악.

export interface TuneCore {
  readonly ram: Uint8Array;
  poke(addr: number, v: number): void;
  save(): Uint8Array;
  shadow(state: Uint8Array, prepare?: () => void, after?: () => void, run?: boolean): Uint8Array;
}

const BASE = 1358;
const SIZE = 21;
const KILL = 33857;
const PARK = 37989;
const tb = (k: number) => BASE + SIZE * k;

const ptr = (r: Uint8Array, b: number) => r[b + 2] | (r[b + 3] << 8);
const stopping = (r: Uint8Array, b: number) => {
  const n = r[b];
  return n !== 0 && n !== 255 && ((ptr(r, b) + 2 * n) & 0xffff) === KILL;
};
const active = (r: Uint8Array, b: number) => r[b] !== 255 && !stopping(r, b);
const parked = (r: Uint8Array, b: number) => r[b] !== 255 && ptr(r, b) === PARK;
const real = (r: Uint8Array, b: number) => active(r, b) && !parked(r, b);
const boundary = (r: Uint8Array, b: number) => r[b] === 0 || (r[b + 7] === 1 && ((r[b + 5] - 16) & 0x80) !== 0);
const halted = (pre: Uint8Array, r: Uint8Array, b: number) => active(pre, b) && r[b] === 255 && r[b + 7] !== 0;

function stop(c: TuneCore, k: number): void {
  const b = tb(k);
  const n = c.ram[b];
  if (!active(c.ram, b)) return;
  if (n === 0) { c.poke(b, 255); return; }
  const p = KILL - 2 * n;
  c.poke(b + 2, p & 255);
  c.poke(b + 3, (p >> 8) & 255);
  c.poke(b + 5, 0);
  c.poke(b + 7, 1);
}

function hold(c: TuneCore, k: number): void {
  const b = tb(k);
  const ch = c.ram[b + 1] & 3;
  c.poke(b, 2);
  c.poke(b + 1, ch);
  c.poke(b + 2, 101);
  c.poke(b + 3, 148);
  c.poke(b + 5, 0);
  c.poke(b + 6, ch !== 2 ? 48 : 0);
  c.poke(b + 7, 1);
  c.poke(b + 11, 0);
  c.poke(b + 14, 0);
}

/** 저장 상태에서 CPU PC를 읽는다(Nestopia 상태 묶음 「CPU\0」→「REG」). 못 읽으면 -1. */
export function statePc(s: Uint8Array): number {
  const dv = new DataView(s.buffer, s.byteOffset, s.byteLength);
  for (let i = 8; i + 8 <= s.length;) {
    const n = dv.getInt32(i + 4, true);
    if (s[i] === 67 && s[i + 1] === 80 && s[i + 2] === 85 && s[i + 3] === 0) {
      if (s[i + 8] !== 82 || s[i + 9] !== 69 || s[i + 10] !== 71 || i + 18 > s.length) return -1;
      return s[i + 16] | (s[i + 17] << 8);
    }
    if (n < 0) return -1;
    i += 8 + n;
  }
  return -1;
}

export class Tune {
  private shadowState: Uint8Array | null = null;
  private owed = 0;
  private live = [false, false, false, false];
  private claim = [false, false, false, false];
  private queued: Uint8Array | null = null;
  private queuedK = [false, false, false, false];
  /** 아직 내보내지 않은 음악 소리(프레임 수). 그림자 음악이 밀려 있으면 돌려주기를 미룬다. */
  lag: () => number = () => 0;
  private still: Uint8Array | null = null;
  private mainPc = -1;
  private pre0 = new Uint8Array(2048);
  private beforeOk = false;

  get on(): boolean { return this.shadowState !== null; }

  reset(): void {
    this.shadowState = null;
    this.queued = null;
  }

  private shadow(c: TuneCore, prepare?: () => void, after?: () => void, run = true): void {
    this.shadowState = c.shadow(this.shadowState!, prepare, after, run);
  }

  private look(c: TuneCore): void {
    for (let i = 0; i < 4; i++) this.live[i] = active(c.ram, tb(i + 4));
  }

  private mine(c: TuneCore): boolean[] {
    return [0, 1, 2, 3].map((i) => this.queuedK[i] && parked(c.ram, tb(i + 4)));
  }

  private unqueue(c: TuneCore): void {
    if (!this.queued) return;
    const back = this.queued;
    const mine = this.mine(c);
    this.queued = null;
    this.shadow(c, () => {
      for (let i = 0; i < 4; i++) if (mine[i]) for (let j = 0; j < SIZE; j++) c.poke(tb(i + 4) + j, back[SIZE * i + j]);
      this.look(c);
    }, undefined, false);
  }

  private drained(): boolean { return this.lag() < 0.5; }

  start(c: TuneCore): void {
    this.shadowState = c.save();
    this.shadow(c, () => {
      for (let i = 0; i < 4; i++) stop(c, i);
      this.look(c);
    }, undefined, false);
    this.owed = 2;
    this.still = null;
    this.beforeOk = false;
    this.queued = null;
    this.claims(c);
    for (let k = 4; k < 8; k++) if (real(c.ram, tb(k))) hold(c, k);
  }

  private claims(c: TuneCore): void {
    this.claim.fill(false);
    for (let j = 0; j < 4; j++) {
      const b = tb(j);
      if (c.ram[b] !== 255) this.claim[c.ram[b + 1] & 3] = true;
    }
  }

  before(c: TuneCore, speed: number): void {
    if (speed !== 1) this.unqueue(c);
    if (this.queued && this.drained()) {
      this.give(c);
      if (this.done(c, speed)) { this.shadowState = null; return; }
    }
    this.pre0.set(c.ram);
    this.beforeOk = true;
    if (!this.still) this.mainPc = statePc(c.save());
    if (!this.queued) this.owed += 1 / speed;
    while (this.owed >= 1 && this.shadowState && !this.queued) {
      this.owed -= 1;
      this.frame(c, speed);
    }
  }

  private give(c: TuneCore): void {
    const mine = this.mine(c);
    const q = this.queued!;
    for (let i = 0; i < 4; i++) if (mine[i]) for (let j = 0; j < SIZE; j++) c.poke(tb(i + 4) + j, q[SIZE * i + j]);
    this.queued = null;
  }

  private done(c: TuneCore, speed: number): boolean {
    return speed === 1 && !this.queued && !this.live.includes(true) && !this.holding(c);
  }

  private frame(c: TuneCore, speed: number): void {
    const pre = new Uint8Array(2048);
    const give = new Uint8Array(84);
    const gave = [false, false, false, false];
    const was = this.live.slice();
    let noisy = false;
    const frozen = this.still;
    this.shadow(c, () => {
      if (frozen) for (let i = 0; i < 2048; i++) if (i < 1358 || i >= 1536) c.poke(i, frozen[i]);
      for (let j = 0; j < 4; j++) {
        const b = tb(j);
        if (this.claim[j]) {
          if (!parked(c.ram, b) || (c.ram[b + 1] & 3) !== j) { c.poke(b + 1, j); hold(c, j); }
        } else if (c.ram[b] !== 255) c.poke(b, 255);
      }
      pre.set(c.ram);
    }, () => {
      for (let i = 0; i < 4; i++) {
        const b = tb(i);
        if (active(c.ram, b) && !parked(c.ram, b)) { c.poke(b, 255); noisy = true; }
      }
      for (let k = 4; k < 8; k++) {
        const b = tb(k);
        if (c.ram[b] === 0) {
          for (let i = 0; i < 4; i++) c.poke(b + i, pre[b + i]);
          noisy = true;
        } else if (halted(pre, c.ram, b)) {
          for (let i = 0; i < SIZE; i++) c.poke(b + i, pre[b + i]);
          c.poke(1530, pre[1530]);
          noisy = true;
        }
      }
      if (speed === 1 && !this.queued) {
        let all = true;
        let any = false;
        for (let m = 0; m < 4; m++) {
          const b = tb(m + 4);
          if (active(c.ram, b)) { any = true; if (!boundary(c.ram, b)) all = false; }
        }
        if (all && any) {
          for (let n = 0; n < 4; n++) {
            const b = tb(n + 4);
            if (active(c.ram, b)) {
              give.set(c.ram.subarray(b, b + SIZE), SIZE * n);
              gave[n] = true;
              stop(c, n + 4);
            }
          }
        }
      }
      this.look(c);
    });
    if (noisy) this.still = null;
    if (gave.includes(true)) {
      this.queued = give;
      this.queuedK = gave;
      if (this.drained()) this.give(c);
    }
    for (let n = 0; n < 4; n++) {
      const b = tb(n + 4);
      if (!gave[n] && was[n] && !this.live[n] && parked(c.ram, b)) stop(c, n + 4);
    }
    if (this.done(c, speed)) this.shadowState = null;
  }

  private holding(c: TuneCore): boolean {
    for (let k = 4; k < 8; k++) if (parked(c.ram, tb(k))) return true;
    return false;
  }

  after(c: TuneCore, speed: number): void {
    if (!this.shadowState) return;
    let halt = false;
    if (this.beforeOk) for (let k = 4; k < 8; k++) if (halted(this.pre0, c.ram, tb(k))) halt = true;
    const take = new Uint8Array(84);
    const hit = [false, false, false, false];
    const drop = [false, false, false, false];
    let flag = halt;
    for (let j = 0; j < 4; j++) {
      const b = tb(j + 4);
      if (speed !== 1) {
        if (c.ram[b] === 0 || (real(c.ram, b) && boundary(c.ram, b))) {
          take.set(c.ram.subarray(b, b + SIZE), SIZE * j);
          hit[j] = flag = true;
        }
      } else if (c.ram[b] === 0 && this.live[j]) drop[j] = flag = true;
    }
    if (flag) {
      this.shadow(c, () => {
        for (let k = 0; k < 4; k++) {
          if (halt || drop[k]) stop(c, k + 4);
          if (hit[k]) for (let l = 0; l < SIZE; l++) c.poke(tb(k + 4) + l, take[SIZE * k + l]);
        }
        this.look(c);
      }, undefined, false);
    }
    for (let k = 0; k < 4; k++) if (hit[k]) hold(c, k + 4);
    if (!this.still && this.beforeOk && !halt && this.mainPc >= 0 && this.mainPc === statePc(this.shadowState!)
        && ((c.ram[1533] - this.pre0[1533]) & 255) === 1) {
      let ok = true;
      for (let k = 0; k < 8; k++) {
        const b = tb(k);
        if ((k < 4 && (this.pre0[b] !== 255 || c.ram[b] !== 255)) || c.ram[b] === 0) ok = false;
      }
      if (ok) this.still = this.pre0.slice();
    }
    this.claims(c);
    if (this.done(c, speed)) this.shadowState = null;
  }

  /**
   * 저장 직전: 그림자 쪽 음악 트랙을 본 코어에 잠깐 되돌려 놓고 fn을 부른 뒤 원래대로.
   * (HD판은 그림자 상태를 저장 파일에 따로 넣는다. 웹판 저장 형식은 그대로 두려고 음악 트랙만 옮긴다.)
   */
  withMusic<T>(c: TuneCore, fn: () => T): T {
    if (!this.shadowState) return fn();
    this.unqueue(c);
    let tracks: Uint8Array | null = null;
    this.shadow(c, () => { tracks = c.ram.slice(tb(4), tb(8)); }, undefined, false);
    const back = c.ram.slice(tb(4), tb(8));
    const got = tracks as Uint8Array | null;
    if (got) for (let i = 0; i < got.length; i++) c.poke(tb(4) + i, got[i]);
    try { return fn(); } finally {
      for (let i = 0; i < back.length; i++) c.poke(tb(4) + i, back[i]);
    }
  }
}
