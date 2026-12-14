// 저장 기록 서버 (Cloudflare Worker + R2).
// 앱이 올린 백업 zip을 최신본(latest.zip)과 이력(history/시각.zip)에 남긴다. 이력은 지우지 않는다.
// 키는 Worker 비밀값 SAVE_KEY로 둔다: wrangler secret put SAVE_KEY

interface R2Like {
  put(key: string, value: ArrayBuffer | Uint8Array): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  list(o?: { prefix?: string; cursor?: string }): Promise<{ objects: { key: string; size: number }[]; truncated: boolean; cursor?: string }>;
}
export interface Env { SAVES: R2Like; SAVE_KEY: string }

const ORIGINS = ['https://holy226.github.io', 'http://localhost:5173', 'http://localhost:4173'];
const MAX = 2_000_000;
const MAX_ASSET = 20_000_000;
const ASSETS = ['awaken.bin', 'gold5.png'];

function cors(req: Request): Record<string, string> {
  const o = req.headers.get('Origin');
  return o && ORIGINS.includes(o) ? {
    'Access-Control-Allow-Origin': o,
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  } : {};
}

function sameKey(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function stamp(t: Date): string {
  const p = (v: number, n = 2) => String(v).padStart(n, '0');
  return `${t.getUTCFullYear()}${p(t.getUTCMonth() + 1)}${p(t.getUTCDate())}-${p(t.getUTCHours())}${p(t.getUTCMinutes())}${p(t.getUTCSeconds())}-${p(t.getUTCMilliseconds(), 3)}`;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const h = cors(req);
    const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { ...h, 'Content-Type': 'application/json' } });
    const text = (t: string, status: number) => new Response(t, { status, headers: h });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });

    const auth = req.headers.get('Authorization') ?? '';
    if (!sameKey(auth.replace(/^Bearer /, ''), env.SAVE_KEY ?? '')) return text('unauthorized', 401);

    const path = new URL(req.url).pathname;
    if (req.method === 'PUT' && path === '/backup') {
      const body = new Uint8Array(await req.arrayBuffer());
      if (body.length === 0) return text('empty', 400);
      if (body.length > MAX) return text('too large', 413);
      const name = `history/${stamp(new Date())}.zip`;
      await env.SAVES.put(name, body);
      await env.SAVES.put('latest.zip', body);
      return json({ name });
    }
    if (req.method === 'GET' && path === '/backups') {
      const out: { name: string; size: number }[] = [];
      let cursor: string | undefined;
      do {
        const r = await env.SAVES.list({ prefix: 'history/', cursor });
        out.push(...r.objects.map((o) => ({ name: o.key, size: o.size })));
        cursor = r.truncated ? r.cursor : undefined;
      } while (cursor);
      return json(out);
    }
    if (req.method === 'GET' && path.startsWith('/backup/')) {
      const k = path.slice('/backup/'.length);
      const key = k === 'latest' ? 'latest.zip' : k;
      if (key !== 'latest.zip' && !/^history\/[\d-]+\.zip$/.test(key)) return text('bad name', 400);
      const o = await env.SAVES.get(key);
      if (!o) return text('not found', 404);
      return new Response(await o.arrayBuffer(), { headers: { ...h, 'Content-Type': 'application/zip' } });
    }
    // 대사 파일(text.tsv). 기기마다 따로 넣지 않게 한 벌만 보관한다(비공개 자료라 키가 있어야 받는다).
    if (path === '/tsv' && req.method === 'PUT') {
      const body = new Uint8Array(await req.arrayBuffer());
      if (body.length === 0) return text('empty', 400);
      if (body.length > MAX) return text('too large', 413);
      await env.SAVES.put('tsv.txt', body);
      return json({ size: body.length });
    }
    if (path === '/tsv' && req.method === 'GET') {
      const o = await env.SAVES.get('tsv.txt');
      if (!o) return text('not found', 404);
      return new Response(await o.arrayBuffer(), { headers: { ...h, 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    // HD판 자료(각성 영상 등). 대사 파일과 같이 비공개로 한 벌만 보관한다. 정해진 이름만 받는다.
    if (path.startsWith('/asset/')) {
      const name = path.slice('/asset/'.length);
      if (!ASSETS.includes(name)) return text('bad name', 400);
      if (req.method === 'PUT') {
        const body = new Uint8Array(await req.arrayBuffer());
        if (body.length === 0) return text('empty', 400);
        if (body.length > MAX_ASSET) return text('too large', 413);
        await env.SAVES.put('assets/' + name, body);
        return json({ size: body.length });
      }
      if (req.method === 'GET') {
        const o = await env.SAVES.get('assets/' + name);
        if (!o) return text('not found', 404);
        return new Response(await o.arrayBuffer(), { headers: { ...h, 'Content-Type': 'application/octet-stream' } });
      }
    }
    return text('not found', 404);
  },
};
