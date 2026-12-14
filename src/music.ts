// 웹 추가(HD 개정판 Tune.cs 참고): 배속 중에는 음악을 멈추고 효과음만 낸다.
// 소리 드라이버 RAM은 0x54E(1358)부터 21바이트씩 8트랙. 0~3 효과음, 4~7 음악.
// 음악 트랙을 HD판의 Hold처럼 「쉬는 자리」(포인터 0x9465)에 세워 두고, 원래 내용은 기억했다가 되돌린다.

export const TRACK = 21;
const BASE = 1358;
const STOPPING = 33857; // 포인터 + 2×길이가 이 값이면 끝나는 중
const PARK = 37989; // 쉬는 자리

export const trackBase = (k: number) => BASE + TRACK * k;
type Poke = (addr: number, v: number) => void;

const ptr = (r: Uint8Array, b: number) => r[b + 2] | (r[b + 3] << 8);
const stopping = (r: Uint8Array, b: number) => r[b] !== 0 && r[b] !== 0xff && ((ptr(r, b) + 2 * r[b]) & 0xffff) === STOPPING;
const active = (r: Uint8Array, b: number) => r[b] !== 0xff && !stopping(r, b);
const parked = (r: Uint8Array, b: number) => r[b] !== 0xff && ptr(r, b) === PARK;

/** HD판 Hold: 트랙을 쉬는 자리에 세운다(채널 번호만 남김). */
function park(r: Uint8Array, poke: Poke, b: number): void {
  const ch = r[b + 1] & 3;
  poke(b, 2);
  poke(b + 1, ch);
  poke(b + 2, PARK & 0xff);
  poke(b + 3, PARK >> 8);
  poke(b + 5, 0);
  poke(b + 6, ch !== 2 ? 48 : 0);
  poke(b + 7, 1);
  poke(b + 11, 0);
  poke(b + 14, 0);
}

export class MusicHold {
  private saved: (Uint8Array | null)[] = [null, null, null, null];

  /** 배속 중 매 프레임 뒤에 부른다. 새로 울리는 음악 트랙을 기억하고 쉬게 한다. */
  hold(r: Uint8Array, poke: Poke): void {
    for (let k = 0; k < 4; k++) {
      const b = trackBase(4 + k);
      if (r[b] === 0 || !active(r, b) || parked(r, b)) continue;
      this.saved[k] = r.slice(b, b + TRACK);
      park(r, poke, b);
    }
  }

  /** 보통 속도로 돌아올 때(또는 저장 직전) 쉬게 한 음악을 되돌린다. */
  release(r: Uint8Array, poke: Poke): void {
    for (let k = 0; k < 4; k++) {
      const s = this.saved[k];
      this.saved[k] = null;
      const b = trackBase(4 + k);
      if (!s || !parked(r, b)) continue;
      s.forEach((v, i) => poke(b + i, v));
    }
  }

  get holding(): boolean { return this.saved.some((s) => s !== null); }
}
