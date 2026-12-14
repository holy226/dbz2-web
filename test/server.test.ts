import { describe, it, expect } from 'vitest';
import worker, { type Env } from '../server/worker';

/** R2 버킷 흉내 */
function bucket() {
  const m = new Map<string, Uint8Array>();
  return {
    m,
    async put(k: string, v: ArrayBuffer | Uint8Array) { m.set(k, new Uint8Array(v instanceof Uint8Array ? v : new Uint8Array(v))); },
    async get(k: string) {
      const v = m.get(k);
      return v ? { arrayBuffer: async () => v.slice().buffer } : null;
    },
    async list(o: { prefix?: string } = {}) {
      return { objects: [...m.keys()].filter((k) => k.startsWith(o.prefix ?? '')).sort().map((key) => ({ key, size: m.get(key)!.length })), truncated: false };
    },
  };
}
const ORIGIN = 'https://holy226.github.io';
const mkEnv = () => ({ SAVES: bucket(), SAVE_KEY: 'k1' }) as unknown as Env & { SAVES: ReturnType<typeof bucket> };
const req = (path: string, init: RequestInit = {}, key: string | null = 'k1') => new Request('https://s.example' + path, {
  ...init, headers: { Origin: ORIGIN, ...(key ? { Authorization: 'Bearer ' + key } : {}), ...(init.headers as object) },
});

describe('저장 서버', () => {
  it('키가 틀리면 401', async () => {
    const env = mkEnv();
    expect((await worker.fetch(req('/backups', {}, 'nope'), env)).status).toBe(401);
    expect((await worker.fetch(req('/backups', {}, null), env)).status).toBe(401);
  });

  it('올린 백업은 최신본과 이력 양쪽에 남는다', async () => {
    const env = mkEnv();
    const r = await worker.fetch(req('/backup', { method: 'PUT', body: new Uint8Array([1, 2, 3]) }), env);
    expect(r.status).toBe(200);
    const { name } = await r.json() as { name: string };
    expect(name).toMatch(/^history\/\d{8}-\d{6}-\d{3}\.zip$/);
    await worker.fetch(req('/backup', { method: 'PUT', body: new Uint8Array([4]) }), env);
    const list = await (await worker.fetch(req('/backups'), env)).json() as { name: string }[];
    expect(list.length).toBe(2);
    const latest = new Uint8Array(await (await worker.fetch(req('/backup/latest'), env)).arrayBuffer());
    expect(latest).toEqual(new Uint8Array([4]));
    const first = new Uint8Array(await (await worker.fetch(req('/backup/' + name), env)).arrayBuffer());
    expect(first).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('너무 큰 파일은 거절한다', async () => {
    const env = mkEnv();
    const r = await worker.fetch(req('/backup', { method: 'PUT', body: new Uint8Array(2_000_001) }), env);
    expect(r.status).toBe(413);
  });

  it('없는 백업은 404', async () => {
    expect((await worker.fetch(req('/backup/latest'), mkEnv())).status).toBe(404);
  });

  it('허용한 곳의 요청에는 CORS 헤더를 붙이고 사전 요청에 답한다', async () => {
    const env = mkEnv();
    const pre = await worker.fetch(req('/backup', { method: 'OPTIONS' }, null), env);
    expect(pre.status).toBe(204);
    expect(pre.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    const other = await worker.fetch(new Request('https://s.example/backups', { headers: { Origin: 'https://evil.example', Authorization: 'Bearer k1' } }), env);
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});

describe('대사 파일 보관', () => {
  it('올린 대사 파일을 그대로 돌려준다', async () => {
    const env = mkEnv();
    const body = new TextEncoder().encode('N0\t01\t가\n');
    expect((await worker.fetch(req('/tsv', { method: 'PUT', body }), env)).status).toBe(200);
    const r = await worker.fetch(req('/tsv'), env);
    expect(r.status).toBe(200);
    expect(await r.text()).toBe('N0\t01\t가\n');
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
  });

  it('아직 없으면 404, 키가 없으면 401', async () => {
    const env = mkEnv();
    expect((await worker.fetch(req('/tsv'), env)).status).toBe(404);
    expect((await worker.fetch(req('/tsv', {}, null), env)).status).toBe(401);
  });

  it('빈 파일은 거절한다', async () => {
    const env = mkEnv();
    expect((await worker.fetch(req('/tsv', { method: 'PUT', body: new Uint8Array() }), env)).status).toBe(400);
  });
});

describe('HD 자료 보관', () => {
  it('정해진 이름의 자료를 올리고 그대로 받는다', async () => {
    const env = mkEnv();
    const body = new Uint8Array([1, 2, 3, 4]);
    expect((await worker.fetch(req('/asset/awaken.bin', { method: 'PUT', body }), env)).status).toBe(200);
    const r = await worker.fetch(req('/asset/awaken.bin'), env);
    expect(r.status).toBe(200);
    expect([...new Uint8Array(await r.arrayBuffer())]).toEqual([1, 2, 3, 4]);
    expect(env.SAVES.m.has('assets/awaken.bin')).toBe(true);
  });

  it('정해지지 않은 이름·빈 파일·키 없음은 거절, 없으면 404', async () => {
    const env = mkEnv();
    expect((await worker.fetch(req('/asset/evil.bin', { method: 'PUT', body: new Uint8Array([1]) }), env)).status).toBe(400);
    expect((await worker.fetch(req('/asset/awaken.bin', { method: 'PUT', body: new Uint8Array() }), env)).status).toBe(400);
    expect((await worker.fetch(req('/asset/awaken.bin', {}, null), env)).status).toBe(401);
    expect((await worker.fetch(req('/asset/awaken.bin'), env)).status).toBe(404);
  });

  it('초사이어인 그림(gold5.png)도 받는다', async () => {
    const env = mkEnv();
    expect((await worker.fetch(req('/asset/gold5.png', { method: 'PUT', body: new Uint8Array([9]) }), env)).status).toBe(200);
    expect((await worker.fetch(req('/asset/gold5.png'), env)).status).toBe(200);
  });

  it('12MB 영상도 받는다', async () => {
    const env = mkEnv();
    const body = new Uint8Array(12_500_000);
    expect((await worker.fetch(req('/asset/awaken.bin', { method: 'PUT', body }), env)).status).toBe(200);
  });
});
