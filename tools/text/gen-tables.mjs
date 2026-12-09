// 격신프리저HD 개정판 Hangul.cs의 글자 무늬 표를 TypeScript로 뽑는다 (GPL v2).
// 사용: node tools/text/gen-tables.mjs <Hangul.cs> <out.ts>
import { readFileSync, writeFileSync } from 'node:fs';

const [src, out] = process.argv.slice(2);
const cs = readFileSync(src, 'utf8');
const str = (s) => JSON.parse(`"${s}"`); // C# 일반 문자열 → JS 문자열
const codes = [...cs.matchAll(/\{\s*(\d+)uL,\s*(\d+)\s*\}/g)].map((m) => [BigInt(m[1]), Number(m[2])]);
const single = /const string Single = "((?:[^"\\]|\\.)*)";/.exec(cs)?.[1];
if (single === undefined) throw new Error('Single 없음');
const pairs = [...cs.matchAll(/Pair\[(\d+)\] = "((?:[^"\\]|\\.)*)";/g)].map((m) => [Number(m[1]), str(m[2])]);
const size = Number(/Pair = new string\[(\d+)\]/.exec(cs)?.[1]);
const pair = Array(size).fill(null);
for (const [i, s] of pairs) pair[i] = s;
const lines = [
  '// 격신프리저HD 개정판 Hangul.cs에서 옮김 (GPL v2).',
  '// 생성물: tools/text/gen-tables.mjs로 만든다. 직접 고치지 말 것.',
  '/** 8×8 무늬(왼쪽 위가 최상위 비트) → 글자 id */',
  'export const CODES: ReadonlyMap<bigint, number> = new Map<bigint, number>([',
  ...codes.map(([k, v]) => `  [0x${k.toString(16)}n, ${v}],`),
  ']);',
  `export const SINGLE = ${JSON.stringify(str(single))};`,
  'export const PAIR: readonly (string | null)[] = [',
  ...pair.map((p) => `  ${p === null ? 'null' : JSON.stringify(p)},`),
  '];',
  '',
];
writeFileSync(out, lines.join('\n'));
console.log(`CODES ${codes.length}개, PAIR ${size}칸 (채운 칸 ${pairs.length}), SINGLE ${str(single).length}자`);
