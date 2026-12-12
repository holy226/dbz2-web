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
