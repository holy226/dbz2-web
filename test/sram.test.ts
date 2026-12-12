import { describe, it, expect } from 'vitest';
import { SramKeeper, sramIn } from '../src/sram';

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

describe('sramIn', () => {
  function stateCore(init: number[]) {
    const c = fakeCore(init) as ReturnType<typeof fakeCore> & { pos: number; save(): Uint8Array; load(s: Uint8Array): void };
    c.pos = 0;
    // 상태 = [위치, ...저장 칩]
    c.save = () => new Uint8Array([c.pos, ...c.mem]);
    c.load = (s: Uint8Array) => { c.pos = s[0]; c.mem = s.slice(1); };
    return c;
  }

  it('저장 상태 안의 게임 저장 기록을 꺼내고 지금 상태는 그대로 둔다', () => {
    const core = stateCore([0, 0]);
    core.pos = 3;
    expect(sramIn(core, new Uint8Array([9, 5, 6]))).toEqual(new Uint8Array([5, 6]));
    expect(core.pos).toBe(3);
    expect(core.mem).toEqual(new Uint8Array([0, 0]));
  });

  it('기록이 모두 0이면 null', () => {
    const core = stateCore([0, 0]);
    expect(sramIn(core, new Uint8Array([9, 0, 0]))).toBeNull();
  });

  it('못 읽는 상태면 null이고 지금 상태는 그대로 둔다', () => {
    const core = stateCore([1, 2]);
    core.pos = 4;
    const load = core.load;
    core.load = (s) => { if (s.length !== 3) throw new Error('bad'); load(s); };
    expect(sramIn(core, new Uint8Array([1]))).toBeNull();
    expect(core.pos).toBe(4);
    expect(core.mem).toEqual(new Uint8Array([1, 2]));
  });
});

describe('SramKeeper.replace', () => {
  it('코어에 쓰고 기기에 저장하고 이후 restore도 그 기록을 쓴다', async () => {
    const saved: Uint8Array[] = [];
    const core = fakeCore([0, 0]);
    const k = new SramKeeper(core, null, async (b) => { saved.push(b); });
    await k.replace(new Uint8Array([4, 4]));
    expect(core.mem).toEqual(new Uint8Array([4, 4]));
    expect(saved).toEqual([new Uint8Array([4, 4])]);
    core.mem = new Uint8Array([0, 0]);
    k.restore();
    expect(core.mem).toEqual(new Uint8Array([4, 4]));
  });
});
