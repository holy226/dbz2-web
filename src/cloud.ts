// 저장 기록을 서버(server/worker.ts)에 올린다. 서버는 올릴 때마다 이력을 남긴다.

/** 배포한 서버 주소. 비어 있으면 서버 기능을 숨긴다. */
export const CLOUD_URL = 'https://dbz2-saves.own-site.workers.dev';

export type PushResult = 'ok' | 'off' | 'fail';

export interface CloudEntry { name: string; size: number; time: Date }

/** history/YYYYMMDD-HHMMSS-mmm.zip(세계 표준시) → 시각. */
function stampTime(name: string): Date {
  const m = /(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)-(\d{3})/.exec(name);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7])) : new Date(0);
}

export class CloudSync {
  private running: Promise<PushResult> | null = null;
  private again: Promise<PushResult> | null = null;

  constructor(
    private url: string,
    public key: string | null,
    private make: () => Promise<Uint8Array>,
    private fetchFn: typeof fetch = (...a) => fetch(...a),
  ) {}

  /** 지금 기록을 올린다. 올리는 중이면 끝난 뒤 한 번 더 올린다(여러 번 불러도 한 번). */
  push(): Promise<PushResult> {
    if (!this.url || !this.key) return Promise.resolve('off');
    if (!this.running) {
      this.running = this.send().finally(() => { this.running = null; });
      return this.running;
    }
    if (!this.again) {
      this.again = this.running.then(() => { this.again = null; return this.push(); });
    }
    return this.again;
  }

  private async get(path: string): Promise<Response> {
    if (!this.url || !this.key) throw new Error('먼저 키를 넣어 주세요');
    let r: Response;
    try {
      r = await this.fetchFn(this.url + path, { headers: { Authorization: 'Bearer ' + this.key } });
    } catch {
      throw new Error('서버에 닿지 않습니다. 인터넷 연결을 확인해 주세요');
    }
    if (r.status === 401) throw new Error('키가 맞지 않습니다');
    if (!r.ok) throw Object.assign(new Error(`서버 오류 (${r.status})`), { status: r.status });
    return r;
  }

  /** 서버에 쌓인 이력. 최신 것부터. */
  async list(): Promise<CloudEntry[]> {
    const l = (await (await this.get('/backups')).json()) as { name: string; size: number }[];
    return l.map((e) => ({ ...e, time: stampTime(e.name) })).sort((p, q) => q.time.getTime() - p.time.getTime());
  }

  /** 이력 파일 하나를 받는다. */
  async download(name: string): Promise<Uint8Array> {
    return new Uint8Array(await (await this.get('/backup/' + name)).arrayBuffer());
  }

  /** 서버에 둔 대사 파일. 아직 없으면 null. */
  async getTsv(): Promise<string | null> {
    try {
      return await (await this.get('/tsv')).text();
    } catch (e) {
      if ((e as { status?: number }).status === 404) return null;
      throw e;
    }
  }

  /** 대사 파일을 서버에 둔다(한 벌만, 덮어씀). */
  async putTsv(t: string): Promise<void> {
    if (!this.url || !this.key) throw new Error('먼저 키를 넣어 주세요');
    const r = await this.fetchFn(this.url + '/tsv', {
      method: 'PUT', body: t, headers: { Authorization: 'Bearer ' + this.key, 'Content-Type': 'text/plain; charset=utf-8' },
    });
    if (!r.ok) throw new Error(`서버 오류 (${r.status})`);
  }

  /** 서버에 둔 HD판 자료. 아직 없으면 null. */
  async getAsset(name: string): Promise<Uint8Array | null> {
    try {
      return new Uint8Array(await (await this.get('/asset/' + name)).arrayBuffer());
    } catch (e) {
      if ((e as { status?: number }).status === 404) return null;
      throw e;
    }
  }

  /** HD판 자료를 서버에 둔다(한 벌만, 덮어씀). */
  async putAsset(name: string, b: Uint8Array): Promise<void> {
    if (!this.url || !this.key) throw new Error('먼저 키를 넣어 주세요');
    const r = await this.fetchFn(this.url + '/asset/' + name, {
      method: 'PUT', body: b as BodyInit, headers: { Authorization: 'Bearer ' + this.key, 'Content-Type': 'application/octet-stream' },
    });
    if (!r.ok) throw new Error(`서버 오류 (${r.status})`);
  }

  private async send(): Promise<PushResult> {
    try {
      const body = await this.make();
      const r = await this.fetchFn(this.url + '/backup', {
        method: 'PUT', body: body as BodyInit, headers: { Authorization: 'Bearer ' + this.key, 'Content-Type': 'application/zip' },
      });
      return r.ok ? 'ok' : 'fail';
    } catch {
      return 'fail';
    }
  }
}
