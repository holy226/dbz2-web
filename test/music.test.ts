import { describe, expect, test } from 'vitest';
import { MusicHold, TRACK, trackBase } from '../src/music';

// 소리 드라이버 RAM: 0x54E부터 21바이트씩 8트랙. 0~3 효과음, 4~7 음악(HD판 Tune.cs).
function ramWithMusic(): Uint8Array {
  const r = new Uint8Array(2048).fill(0);
  for (let k = 0; k < 8; k++) r[trackBase(k)] = 0xff; // 꺼짐
  const b = trackBase(4);
  r.set([3, 0, 0x10, 0x88, 0, 7, 0, 2, 9, 9, 9], b); // 재생 중인 음악 트랙(포인터 0x8810)
  return r;
}
const poker = (r: Uint8Array) => (a: number, v: number) => { r[a] = v; };

describe('배속 중 음악 멈춤', () => {
  test('재생 중인 음악 트랙을 쉬게 하고, 효과음 트랙은 건드리지 않는다', () => {
    const r = ramWithMusic();
    const sfx = trackBase(1);
    r.set([2, 1, 0x00, 0x90], sfx);
    const before = r.slice(sfx, sfx + TRACK);
    const m = new MusicHold();
    m.hold(r, poker(r));
    expect(r[trackBase(4) + 2] | (r[trackBase(4) + 3] << 8)).toBe(37989);
    expect(r.slice(sfx, sfx + TRACK)).toEqual(before);
  });
  test('보통 속도로 돌아오면 음악 트랙을 그대로 되돌린다', () => {
    const r = ramWithMusic();
    const orig = r.slice(trackBase(4), trackBase(4) + TRACK);
    const m = new MusicHold();
    m.hold(r, poker(r));
    m.release(r, poker(r));
    expect(r.slice(trackBase(4), trackBase(4) + TRACK)).toEqual(orig);
  });
  test('배속 중에 새 음악이 시작되면 그 음악을 기억했다가 되돌린다', () => {
    const r = ramWithMusic();
    const m = new MusicHold();
    m.hold(r, poker(r));
    const b = trackBase(5);
    r.set([4, 1, 0x20, 0x89, 0, 3], b);
    const fresh = r.slice(b, b + TRACK);
    m.hold(r, poker(r));
    m.release(r, poker(r));
    expect(r.slice(b, b + TRACK)).toEqual(fresh);
  });
  test('쉬는 동안 게임이 트랙을 꺼 버렸으면(장면 바뀜) 되살리지 않는다', () => {
    const r = ramWithMusic();
    const m = new MusicHold();
    m.hold(r, poker(r));
    r[trackBase(4)] = 0xff;
    m.release(r, poker(r));
    expect(r[trackBase(4)]).toBe(0xff);
  });
});
