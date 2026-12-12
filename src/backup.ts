// 기기에 든 저장 칸과 게임 안 저장 기록을 파일 하나로 꺼내고 다시 넣는다. ROM은 넣지 않는다.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { Slot, StateRecord, Store } from './storage';

export const BACKUP_SLOTS: Slot[] = ['auto', 'quick', 'slot2', 'slot3', 'reset'];
const FORMAT = 'dbz2-backup';

export interface BackupData {
  romSha1: string;
  created: number;
  states: Partial<Record<Slot, StateRecord>>;
  sram: Uint8Array | null;
  sramBackup: Uint8Array | null;
}

export async function collectBackup(store: Store, romSha1: string): Promise<BackupData> {
  const states: Partial<Record<Slot, StateRecord>> = {};
  for (const slot of BACKUP_SLOTS) {
    const s = await store.getRawState(slot);
    if (s) states[slot] = s;
  }
  return {
    romSha1, created: Date.now(), states,
    sram: await store.getSram(romSha1), sramBackup: await store.getSram(romSha1, 'backup'),
  };
}

export function packBackup(d: BackupData): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const meta: Record<string, Omit<StateRecord, 'data'>> = {};
  for (const [slot, s] of Object.entries(d.states) as [Slot, StateRecord][]) {
    const { data, ...rest } = s;
    meta[slot] = rest;
    files[`state-${slot}.bin`] = data;
  }
  if (d.sram) files['sram.bin'] = d.sram;
  if (d.sramBackup) files['sram-backup.bin'] = d.sramBackup;
  files['backup.json'] = strToU8(JSON.stringify({ format: FORMAT, version: 1, romSha1: d.romSha1, created: d.created, states: meta }));
  return zipSync(files);
}

export function unpackBackup(bytes: Uint8Array): BackupData {
  const bad = () => new Error('격신 프리저 2 백업 파일이 아닙니다');
  let files: Record<string, Uint8Array>;
  let meta: { format: string; romSha1: string; created: number; states: Record<string, Omit<StateRecord, 'data'>> };
  try {
    files = unzipSync(bytes);
    meta = JSON.parse(strFromU8(files['backup.json']));
  } catch {
    throw bad();
  }
  if (meta?.format !== FORMAT) throw bad();
  const states: Partial<Record<Slot, StateRecord>> = {};
  for (const slot of BACKUP_SLOTS) {
    const m = meta.states?.[slot];
    const data = files[`state-${slot}.bin`];
    if (m && data) states[slot] = { ...m, data };
  }
  return { romSha1: meta.romSha1, created: meta.created, states, sram: files['sram.bin'] ?? null, sramBackup: files['sram-backup.bin'] ?? null };
}

/** 파일에 든 것만 기기에 쓴다. */
export async function restoreBackup(store: Store, d: BackupData): Promise<void> {
  for (const [slot, s] of Object.entries(d.states) as [Slot, StateRecord][]) await store.putState(slot, s);
  if (d.sram) await store.putSram(d.romSha1, d.sram);
  if (d.sramBackup) await store.putSram(d.romSha1, d.sramBackup, 'backup');
}

export function backupName(t: Date): string {
  const p = (v: number) => String(v).padStart(2, '0');
  return `dbz2-backup-${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}-${p(t.getHours())}${p(t.getMinutes())}.zip`;
}
