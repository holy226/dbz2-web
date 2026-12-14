import { describe, it, expect } from 'vitest';
import { CloudSync } from '../src/cloud';

function fakeFetch(status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ name: 'history/x.zip' }), { status });
  };
  return { calls, f: f as unknown as typeof fetch };
}

describe('CloudSync', () => {
  it('키가 없으면 올리지 않는다', async () => {
    const { calls, f } = fakeFetch();
    const c = new CloudSync('https://s.example', null, async () => new Uint8Array([1]), f);
    expect(await c.push()).toBe('off');
    expect(calls.length).toBe(0);
  });

  it('백업을 키와 함께 PUT /backup으로 올린다', async () => {
    const { calls, f } = fakeFetch();
    const c = new CloudSync('https://s.example', 'k1', async () => new Uint8Array([1, 2]), f);
    expect(await c.push()).toBe('ok');
    expect(calls[0].url).toBe('https://s.example/backup');
    expect(calls[0].init.method).toBe('PUT');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer k1');
    expect(calls[0].init.body).toEqual(new Uint8Array([1, 2]));
  });

  it('서버가 거절하면 fail', async () => {
    const { f } = fakeFetch(401);
    const c = new CloudSync('https://s.example', 'bad', async () => new Uint8Array([1]), f);
    expect(await c.push()).toBe('fail');
  });

  it('네트워크 오류도 fail', async () => {
    const f = (async () => { throw new TypeError('offline'); }) as unknown as typeof fetch;
    const c = new CloudSync('https://s.example', 'k1', async () => new Uint8Array([1]), f);
    expect(await c.push()).toBe('fail');
  });

  it('올리는 중에 또 부르면 끝난 뒤 한 번만 더 올린다', async () => {
    const { calls, f } = fakeFetch();
    let n = 0;
    const c = new CloudSync('https://s.example', 'k1', async () => new Uint8Array([++n]), f);
    const a = c.push(), b = c.push(), d = c.push();
    await Promise.all([a, b, d]);
    expect(calls.length).toBe(2);
    expect(calls[1].init.body).toEqual(new Uint8Array([2]));
  });
});

describe('CloudSync 서버에서 받기', () => {
  function server(list: { name: string; size: number }[], files: Record<string, number[]> = {}, status = 200) {
    const calls: { url: string; init: RequestInit }[] = [];
    const f = async (url: string, init: RequestInit = {}) => {
      calls.push({ url, init });
      if (status !== 200) return new Response('no', { status });
      if (url.endsWith('/backups')) return new Response(JSON.stringify(list));
      const name = url.split('/backup/')[1];
      return files[name] ? new Response(new Uint8Array(files[name])) : new Response('nf', { status: 404 });
    };
    return { calls, f: f as unknown as typeof fetch };
  }

  it('이력 목록을 최신 것부터 돌려준다', async () => {
    const { calls, f } = server([
      { name: 'history/20261212-150538-079.zip', size: 7 },
      { name: 'history/20261213-010000-000.zip', size: 9 },
      { name: 'history/20261212-235959-999.zip', size: 8 },
    ]);
    const c = new CloudSync('https://s.example', 'k1', async () => new Uint8Array(), f);
    const l = await c.list();
    expect(l.map((e) => e.name)).toEqual([
      'history/20261213-010000-000.zip', 'history/20261212-235959-999.zip', 'history/20261212-150538-079.zip',
    ]);
    expect(l[0].time.toISOString()).toBe('2026-12-13T01:00:00.000Z');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer k1');
  });

  it('고른 이력 파일을 받는다', async () => {
    const { calls, f } = server([], { 'history/20261213-010000-000.zip': [5, 6] });
    const c = new CloudSync('https://s.example', 'k1', async () => new Uint8Array(), f);
    expect(await c.download('history/20261213-010000-000.zip')).toEqual(new Uint8Array([5, 6]));
    expect(calls[0].url).toBe('https://s.example/backup/history/20261213-010000-000.zip');
  });

  it('키가 틀리면 알 수 있는 오류를 던진다', async () => {
    const { f } = server([], {}, 401);
    const c = new CloudSync('https://s.example', 'bad', async () => new Uint8Array(), f);
    await expect(c.list()).rejects.toThrow('키가 맞지 않습니다');
  });
});

describe('CloudSync 대사 파일', () => {
  it('대사 파일을 올리고 받는다', async () => {
    let stored: string | null = null;
    const calls: { url: string; init: RequestInit }[] = [];
    const f = (async (url: string, init: RequestInit = {}) => {
      calls.push({ url, init });
      if (init.method === 'PUT') { stored = await new Response(init.body).text(); return new Response('{}'); }
      return stored === null ? new Response('nf', { status: 404 }) : new Response(stored);
    }) as unknown as typeof fetch;
    const c = new CloudSync('https://s.example', 'k1', async () => new Uint8Array(), f);
    expect(await c.getTsv()).toBeNull();
    await c.putTsv('N0\t01\t가\n');
    expect(await c.getTsv()).toBe('N0\t01\t가\n');
    expect(calls[1].url).toBe('https://s.example/tsv');
    expect((calls[1].init.headers as Record<string, string>).Authorization).toBe('Bearer k1');
  });
});

describe('CloudSync HD 자료', () => {
  it('자료를 올리고 받는다, 없으면 null', async () => {
    let stored: Uint8Array | null = null;
    const calls: { url: string; init: RequestInit }[] = [];
    const f = (async (url: string, init: RequestInit = {}) => {
      calls.push({ url, init });
      if (init.method === 'PUT') { stored = new Uint8Array(await new Response(init.body).arrayBuffer()); return new Response('{}'); }
      return stored === null ? new Response('nf', { status: 404 }) : new Response(stored as BodyInit);
    }) as unknown as typeof fetch;
    const c = new CloudSync('https://s.example', 'k1', async () => new Uint8Array(), f);
    expect(await c.getAsset('awaken.bin')).toBeNull();
    await c.putAsset('awaken.bin', new Uint8Array([7, 8]));
    expect([...(await c.getAsset('awaken.bin'))!]).toEqual([7, 8]);
    expect(calls[1].url).toBe('https://s.example/asset/awaken.bin');
    expect((calls[1].init.headers as Record<string, string>).Authorization).toBe('Bearer k1');
  });
});
