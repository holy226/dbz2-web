// 저장 기록을 서버(server/worker.ts)에 올린다. 서버는 올릴 때마다 이력을 남긴다.

/** 배포한 서버 주소. 비어 있으면 서버 기능을 숨긴다. */
export const CLOUD_URL = 'https://dbz2-saves.own-site.workers.dev';

export type PushResult = 'ok' | 'off' | 'fail';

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
