// 다듬은 대사 파일(text.tsv) 넣기: 파일 하나 또는 HD판 zip에서 꺼낸다.
import { strFromU8, unzipSync } from 'fflate';
import type { Store } from '../storage';

/** HD판 text.tsv 모양인지: 600줄 이상, 모든 줄이 4칸, N0 행이 있음. */
export function validateTsv(text: string): boolean {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l !== '');
  if (lines.length < 600) return false;
  if (!lines.every((l) => l.split('\t').length === 4)) return false;
  return lines.some((l) => l.startsWith('N0\t'));
}

/** 고른 파일에서 text.tsv 내용을 꺼낸다. 알맞지 않으면 null. */
export function extractTsv(file: { name: string; bytes: Uint8Array }): string | null {
  let bytes = file.bytes;
  if (file.name.toLowerCase().endsWith('.zip')) {
    try {
      const entries = unzipSync(bytes, { filter: (f) => /(^|\/)Assets\/text\.tsv$/i.test(f.name) });
      const first = Object.keys(entries)[0];
      if (!first) return null;
      bytes = entries[first];
    } catch {
      return null;
    }
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  return validateTsv(text) ? text : null;
}

/** 알맞은 파일이면 저장하고 내용을 돌려준다. 아니면 기존 저장은 그대로 두고 null. */
export async function importTsv(store: Store, file: { name: string; bytes: Uint8Array }): Promise<string | null> {
  const text = extractTsv(file);
  if (text === null) return null;
  await store.putTsv(text);
  return text;
}
