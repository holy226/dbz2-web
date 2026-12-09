import 'fake-indexeddb/auto';
import { describe, expect, test } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { extractTsv, importTsv, validateTsv } from '../../src/text/tsv';
import { Store } from '../../src/storage';

// 실제 대사가 아닌 가짜 tsv(형식만 같음)
const SAMPLE_TSV = '\uFEFFN0\t01\t\t01\r\n'
  + Array.from({ length: 700 }, (_, i) => `${(0x18000 + i).toString(16).toUpperCase()}\t01\t가짜 문장 ${i}\t01`).join('\r\n') + '\r\n';

const STRIPPED = SAMPLE_TSV.slice(1); // 읽을 때 BOM은 떨어진다

describe('대사 파일', () => {
  test('validate accepts HD-shaped tsv and rejects others', () => {
    expect(validateTsv(SAMPLE_TSV)).toBe(true);
    expect(validateTsv('hello')).toBe(false);
    expect(validateTsv(SAMPLE_TSV.replace('N0\t', 'X0\t'))).toBe(false);
    expect(validateTsv('N0\t01\t\t01\n')).toBe(false);
  });

  test('reads plain tsv as utf-8', () => {
    expect(extractTsv({ name: 'text.tsv', bytes: strToU8(SAMPLE_TSV) })).toBe(STRIPPED);
  });

  test('extracts text.tsv from HD-style zip', () => {
    const zip = zipSync({ '격신프리저HD 개정판/Assets/text.tsv': strToU8(SAMPLE_TSV), '격신프리저HD 개정판/game.nes': new Uint8Array(5) });
    expect(extractTsv({ name: 'hd.ZIP', bytes: zip })).toBe(STRIPPED);
  });

  test('rejects zip without text.tsv', () => {
    expect(extractTsv({ name: 'x.zip', bytes: zipSync({ 'a.png': new Uint8Array(3) }) })).toBeNull();
  });

  test('rejects non-tsv text and broken zip', () => {
    expect(extractTsv({ name: 'a.txt', bytes: strToU8('hello') })).toBeNull();
    expect(extractTsv({ name: 'b.zip', bytes: strToU8('not a zip') })).toBeNull();
  });

  test('keeps previous tsv on bad file', async () => {
    const store = await Store.open('tsv1');
    expect(await importTsv(store, { name: 'text.tsv', bytes: strToU8(SAMPLE_TSV) })).toBe(STRIPPED);
    expect(await importTsv(store, { name: 'x.png', bytes: new Uint8Array([1, 2]) })).toBeNull();
    expect(await store.getTsv()).toBe(STRIPPED);
  });
});
