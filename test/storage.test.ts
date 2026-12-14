import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { extractRom, sha1Hex, Store, STATE_VERSION, type StateRecord } from '../src/storage';
import { CORE_BUILD } from '../src/build-info';

let n = 0;
const fresh = () => Store.open(`t${n++}`);
const st = (build: string, data = new Uint8Array([1, 2, 3]), romSha1 = 'r1'): StateRecord =>
  ({ version: STATE_VERSION, coreBuild: build, romSha1, patch: '', created: 1, data });

describe('ROM 넣기', () => {
  it('.nes는 그대로, sha1은 소문자 16진수', async () => {
    const r = await extractRom({ name: 'a.nes', bytes: strToU8('abc') });
    expect(r.name).toBe('a.nes');
    expect(r.sha1).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    expect(await sha1Hex(strToU8('abc'))).toBe(r.sha1);
  });

  it('zip 안 .nes가 둘이면 첫 번째', async () => {
    const z = zipSync({ 'readme.txt': strToU8('x'), 'one.nes': strToU8('1'), 'two.nes': strToU8('2') });
    const r = await extractRom({ name: 'g.zip', bytes: z });
    expect(r.name).toBe('one.nes');
    expect(r.bytes).toEqual(strToU8('1'));
  });

  it('.nes 없는 zip은 오류', async () => {
    const z = zipSync({ 'readme.txt': strToU8('x') });
    await expect(extractRom({ name: 'g.zip', bytes: z })).rejects.toThrow('zip 안에 .nes 파일이 없습니다');
  });
});

describe('Store', () => {
  it('빈 DB', async () => {
    const s = await fresh();
    expect(await s.getRom()).toBe(null);
    expect(await s.getState('auto', CORE_BUILD)).toEqual({ ok: false, reason: 'none' });
  });

  it('HD 자료 왕복, 없으면 null', async () => {
    const s = await fresh();
    expect(await s.getAsset('awaken.bin')).toBe(null);
    await s.putAsset('awaken.bin', new Uint8Array([3, 4]));
    expect(await s.getAsset('awaken.bin')).toEqual(new Uint8Array([3, 4]));
  });

  it('ROM 왕복', async () => {
    const s = await fresh();
    await s.putRom({ name: 'a.nes', sha1: 'x', bytes: new Uint8Array([9]) });
    expect((await s.getRom())?.bytes).toEqual(new Uint8Array([9]));
  });

  it('세이브 왕복', async () => {
    const s = await fresh();
    await s.putState('quick', st(CORE_BUILD, new Uint8Array([5, 6, 7])));
    const r = await s.getState('quick', CORE_BUILD);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.data).toEqual(new Uint8Array([5, 6, 7]));
  });

  it('다른 코어 빌드의 세이브는 old-version', async () => {
    const s = await fresh();
    await s.putState('quick', st('old-build'));
    expect(await s.getState('quick', CORE_BUILD)).toEqual({ ok: false, reason: 'old-version' });
  });

  it('다른 ROM의 세이브는 other-rom', async () => {
    const s = await fresh();
    await s.putState('auto', st(CORE_BUILD, undefined, 'r1'));
    expect(await s.getState('auto', CORE_BUILD, 'r2')).toEqual({ ok: false, reason: 'other-rom' });
    expect((await s.getState('auto', CORE_BUILD, 'r1')).ok).toBe(true);
  });

  it('ROM 정보가 없는 예전 세이브는 그대로 불러온다', async () => {
    const s = await fresh();
    const old = st(CORE_BUILD) as Partial<StateRecord>;
    delete old.romSha1;
    await s.putState('auto', old as StateRecord);
    expect((await s.getState('auto', CORE_BUILD, 'r2')).ok).toBe(true);
  });

  it('설정 기본값과 저장', async () => {
    const s = await fresh();
    expect(await s.getSettings()).toEqual({ speed: 1, sound: true, text: 'hd', vpad: 'auto', super: false });
    await s.putSettings({ speed: 2, sound: false, text: 'hd', vpad: 'auto', super: true });
    expect(await s.getSettings()).toEqual({ speed: 2, sound: false, text: 'hd', vpad: 'auto', super: true });
  });

  it('settings keep text mode', async () => {
    const name = `t${n++}`;
    const s = await Store.open(name);
    await s.putSettings({ speed: 1, sound: true, text: 'original', vpad: 'auto', super: false });
    expect((await Store.open(name).then((x) => x.getSettings())).text).toBe('original');
  });

  it('예전 설정(text 없음)은 고화질로 채운다', async () => {
    const s = await fresh();
    await s.putSettings({ speed: 2, sound: true } as never);
    expect((await s.getSettings()).text).toBe('hd');
    expect((await s.getSettings()).super).toBe(false);
  });

  it('대사 파일 저장과 읽기', async () => {
    const s = await fresh();
    expect(await s.getTsv()).toBeNull();
    await s.putTsv('a	b');
    expect(await s.getTsv()).toBe('a	b');
  });

  it('CORE_BUILD에 코어 커밋이 들어 있다', () => {
    expect(CORE_BUILD).toMatch(/^[0-9a-f]{40}-glue1$/);
  });
});

describe('카트리지 저장 칩', () => {
  it('없으면 null, 넣으면 그대로 돌려준다', async () => {
    const s = await fresh();
    expect(await s.getSram('r1')).toBeNull();
    await s.putSram('r1', new Uint8Array([1, 2, 3]));
    expect(await s.getSram('r1')).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('다른 ROM의 저장 칩은 주지 않는다', async () => {
    const s = await fresh();
    await s.putSram('r1', new Uint8Array([9]));
    expect(await s.getSram('r2')).toBeNull();
  });

  it('백업 칸은 원래 칸과 따로 보관한다', async () => {
    const s = await fresh();
    await s.putSram('r1', new Uint8Array([1]));
    await s.putSram('r1', new Uint8Array([2]), 'backup');
    expect(await s.getSram('r1')).toEqual(new Uint8Array([1]));
    expect(await s.getSram('r1', 'backup')).toEqual(new Uint8Array([2]));
  });
});
