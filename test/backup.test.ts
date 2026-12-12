import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { Store, STATE_VERSION, type StateRecord } from '../src/storage';
import { collectBackup, packBackup, restoreBackup, unpackBackup, backupName } from '../src/backup';

let n = 0;
const fresh = () => Store.open(`b${n++}`);
const st = (data: number[], created = 5): StateRecord =>
  ({ version: STATE_VERSION, coreBuild: 'c1', romSha1: 'r1', patch: '', created, data: new Uint8Array(data) });

describe('기록 백업', () => {
  it('저장 칸과 게임 안 저장 기록을 파일로 만들었다가 그대로 읽는다', async () => {
    const s = await fresh();
    await s.putState('auto', st([1, 2], 10));
    await s.putState('slot3', st([3], 20));
    await s.putSram('r1', new Uint8Array([7, 7]));
    await s.putSram('r1', new Uint8Array([8]), 'backup');
    const d = unpackBackup(packBackup(await collectBackup(s, 'r1')));
    expect(d.romSha1).toBe('r1');
    expect(Object.keys(d.states).sort()).toEqual(['auto', 'slot3']);
    expect(d.states.auto).toEqual(st([1, 2], 10));
    expect(d.states.slot3?.data).toEqual(new Uint8Array([3]));
    expect(d.sram).toEqual(new Uint8Array([7, 7]));
    expect(d.sramBackup).toEqual(new Uint8Array([8]));
  });

  it('게임 안 저장 기록이 없으면 null로 남는다', async () => {
    const s = await fresh();
    const d = unpackBackup(packBackup(await collectBackup(s, 'r1')));
    expect(d.states).toEqual({});
    expect(d.sram).toBeNull();
    expect(d.sramBackup).toBeNull();
  });

  it('백업 파일이 아니면 오류', () => {
    expect(() => unpackBackup(strToU8('hello'))).toThrow('격신 프리저 2 백업 파일이 아닙니다');
    expect(() => unpackBackup(zipSync({ 'a.txt': strToU8('x') }))).toThrow('격신 프리저 2 백업 파일이 아닙니다');
  });

  it('불러오면 파일에 든 칸과 기록을 기기에 쓰고 파일에 없는 칸은 건드리지 않는다', async () => {
    const a = await fresh();
    await a.putState('quick', st([9], 30));
    await a.putSram('r1', new Uint8Array([4]));
    const file = packBackup(await collectBackup(a, 'r1'));

    const b = await fresh();
    await b.putState('slot2', st([6], 40));
    await restoreBackup(b, unpackBackup(file));
    const q = await b.getState('quick', 'c1', 'r1');
    expect(q.ok && q.state.data).toEqual(new Uint8Array([9]));
    const s2 = await b.getState('slot2', 'c1', 'r1');
    expect(s2.ok && s2.state.data).toEqual(new Uint8Array([6]));
    expect(await b.getSram('r1')).toEqual(new Uint8Array([4]));
  });

  it('파일 이름에 만든 날짜와 시각이 들어간다', () => {
    expect(backupName(new Date(2026, 11, 12, 3, 7))).toBe('dbz2-backup-20261212-0307.zip');
  });
});
