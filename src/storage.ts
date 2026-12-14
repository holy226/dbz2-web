// IndexedDB: ROM, 세이브 스테이트, 설정.
import { unzipSync } from 'fflate';

export const KOREAN_ROM_SHA1 = '3dd3567bf4ffa3ec224df746bbc6f37dbc3c1ecb';
export const STATE_VERSION = 1;

export interface RomRecord { name: string; sha1: string; bytes: Uint8Array }
export interface StateRecord { version: number; coreBuild: string; romSha1?: string; patch: string; created: number; data: Uint8Array }
export type Slot = 'quick' | 'slot2' | 'slot3' | 'auto' | 'reset';
/** text: 글자 표시('hd' 고해상도 덧그리기, 'original' 패미컴 원본) */
/** super: 손오공 초사이어인 외형(HD판 F6). 각성 영상이 나오면 켜진다. */
export interface Settings { speed: 1 | 2; sound: boolean; text: 'hd' | 'original'; vpad: 'auto' | 'on' | 'off'; super: boolean }

const DEFAULT_SETTINGS: Settings = { speed: 1, sound: true, text: 'hd', vpad: 'auto', super: false };

export async function sha1Hex(b: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-1', b as BufferSource);
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export async function extractRom(file: { name: string; bytes: Uint8Array }): Promise<RomRecord> {
  let { name, bytes } = file;
  if (name.toLowerCase().endsWith('.zip')) {
    const entries = unzipSync(bytes, { filter: (f) => f.name.toLowerCase().endsWith('.nes') });
    const first = Object.keys(entries)[0];
    if (!first) throw new Error('zip 안에 .nes 파일이 없습니다');
    name = first.split('/').pop()!;
    bytes = entries[first];
  }
  return { name, sha1: await sha1Hex(bytes), bytes };
}

const req = <T>(r: IDBRequest<T>) =>
  new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export class Store {
  private constructor(private db: IDBDatabase) {}

  static async open(name = 'dbz2'): Promise<Store> {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    return new Store(await req(r));
  }

  private async get<T>(key: string): Promise<T | undefined> {
    return req(this.db.transaction('kv').objectStore('kv').get(key)) as Promise<T | undefined>;
  }

  private async put(key: string, v: unknown): Promise<void> {
    const t = this.db.transaction('kv', 'readwrite');
    t.objectStore('kv').put(v, key);
    await new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = () => no(t.error); });
  }

  async getRom(): Promise<RomRecord | null> { return (await this.get<RomRecord>('rom')) ?? null; }
  putRom(r: RomRecord): Promise<void> { return this.put('rom', r); }

  async getState(slot: Slot, coreBuild: string, romSha1?: string):
    Promise<{ ok: true; state: StateRecord } | { ok: false; reason: 'none' | 'old-version' | 'other-rom' }> {
    const s = await this.get<StateRecord>('state:' + slot);
    if (!s) return { ok: false, reason: 'none' };
    if (s.version !== STATE_VERSION || s.coreBuild !== coreBuild) return { ok: false, reason: 'old-version' };
    if (romSha1 !== undefined && s.romSha1 !== undefined && s.romSha1 !== romSha1) return { ok: false, reason: 'other-rom' };
    return { ok: true, state: s };
  }
  putState(slot: Slot, s: StateRecord): Promise<void> { return this.put('state:' + slot, s); }
  /** 버전·ROM 검사 없이 그대로 읽는다. 백업이 쓴다. */
  async getRawState(slot: Slot): Promise<StateRecord | null> { return (await this.get<StateRecord>('state:' + slot)) ?? null; }

  async getSettings(): Promise<Settings> {
    return { ...DEFAULT_SETTINGS, ...(await this.get<Settings>('settings')) };
  }
  putSettings(s: Settings): Promise<void> { return this.put('settings', s); }

  /** 카트리지 저장 칩(게임 안 저장 기록). ROM이 다르면 null. 'backup'은 되살리기 전에 쓰던 기록. */
  async getSram(romSha1: string, which: 'main' | 'backup' = 'main'): Promise<Uint8Array | null> {
    const r = await this.get<{ romSha1: string; data: Uint8Array }>(which === 'main' ? 'sram' : 'sram:backup');
    return r && r.romSha1 === romSha1 ? r.data : null;
  }
  putSram(romSha1: string, data: Uint8Array, which: 'main' | 'backup' = 'main'): Promise<void> {
    return this.put(which === 'main' ? 'sram' : 'sram:backup', { romSha1, data });
  }

  /** 저장 서버 키. 사용자 기기에만 둔다. */
  async getCloudKey(): Promise<string | null> { return (await this.get<string>('cloud-key')) ?? null; }
  putCloudKey(k: string): Promise<void> { return this.put('cloud-key', k); }

  /** 다듬은 대사 파일(text.tsv). 이 기기와 사용자 본인의 저장 서버에만 둔다. */
  async getTsv(): Promise<string | null> { return (await this.get<string>('tsv')) ?? null; }
  putTsv(t: string): Promise<void> { return this.put('tsv', t); }

  /** HD판 자료(각성 영상 등). 대사 파일처럼 이 기기와 사용자 본인의 저장 서버에만 둔다. */
  async getAsset(name: string): Promise<Uint8Array | null> { return (await this.get<Uint8Array>('asset:' + name)) ?? null; }
  putAsset(name: string, b: Uint8Array): Promise<void> { return this.put('asset:' + name, b); }
}

export async function requestPersist(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}
