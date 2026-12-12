import { describe, it, expect } from 'vitest';
import { SramKeeper } from '../src/sram';

function fakeCore(init: number[]) {
  let mem: Uint8Array = new Uint8Array(init);
  return {
    readSram: () => mem.slice(),
    writeSram: (b: Uint8Array) => { if (b.length !== mem.length) return false; mem = b.slice(); return true; },
    get mem() { return mem; },
    set mem(v: Uint8Array) { mem = v; },
  };
}

describe('SramKeeper', () => {
  it('바뀐 게 없으면 저장하지 않는다', async () => {
    const saved: Uint8Array[] = [];
    const k = new SramKeeper(fakeCore([1, 2]), null, async (b) => { saved.push(b); });
    expect(await k.check()).toBe(false);
    expect(saved).toEqual([]);
  });

  it('게임이 저장 칩을 바꾸면 기기에 저장한다', async () => {
    const saved: Uint8Array[] = [];
    const core = fakeCore([1, 2]);
    const k = new SramKeeper(core, null, async (b) => { saved.push(b); });
    core.mem = new Uint8Array([3, 4]);
    expect(await k.check()).toBe(true);
    expect(saved).toEqual([new Uint8Array([3, 4])]);
    expect(await k.check()).toBe(false);
  });

  it('처음 만들 때 기기에 있던 기록을 코어에 넣는다', () => {
    const core = fakeCore([0, 0]);
    new SramKeeper(core, new Uint8Array([7, 8]), async () => {});
    expect(core.mem).toEqual(new Uint8Array([7, 8]));
  });

  it('restore는 예전 상태를 불러온 뒤에도 최신 기록으로 되돌린다', async () => {
    const core = fakeCore([1, 1]);
    const k = new SramKeeper(core, null, async () => {});
    core.mem = new Uint8Array([5, 5]);
    await k.check();
    core.mem = new Uint8Array([1, 1]); // 오래된 저장 상태를 불러온 셈
    k.restore();
    expect(core.mem).toEqual(new Uint8Array([5, 5]));
  });

  it('저장 실패는 다음 check에서 다시 시도한다', async () => {
    let fail = true;
    const saved: Uint8Array[] = [];
    const core = fakeCore([1]);
    const k = new SramKeeper(core, null, async (b) => { if (fail) throw new Error('x'); saved.push(b); });
    core.mem = new Uint8Array([2]);
    await expect(k.check()).rejects.toThrow('x');
    fail = false;
    expect(await k.check()).toBe(true);
    expect(saved).toEqual([new Uint8Array([2])]);
  });
});
