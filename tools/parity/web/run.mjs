// wasm 코어로 같은 스크립트를 실행해 해시 CSV를 낸다.
// 사용: node tools/parity/web/run.mjs <rom> <script.json> <out.csv>
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [rom, scriptPath, out] = process.argv.slice(2);
const mod = pathToFileURL(fileURLToPath(new URL('../../../public/core/nestopia.js', import.meta.url))).href;
const { default: create } = await import(mod);
const M = await create();
const data = readFileSync(rom);
const p = M._malloc(data.length);
M.HEAPU8.set(data, p);
if (!M._dbz_init(p, data.length)) throw new Error('게임을 읽지 못했습니다.');

const fnv = (b) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
};
const lines = ['frame,rgbHash,ramHash'];
let frame = 0;
for (const { to, buttons } of JSON.parse(readFileSync(scriptPath, 'utf8'))) {
  for (; frame <= to; frame++) {
    M._dbz_run(buttons);
    if (M._dbz_bad()) throw new Error('화면 크기 오류');
    const rgb = new Uint8Array(M.HEAPU8.buffer, M._dbz_frame(), 61440 * 4);
    const ram = new Uint8Array(M.HEAPU8.buffer, M._dbz_ram(), 2048);
    lines.push(`${frame},${fnv(rgb)},${fnv(ram)}`);
  }
}
writeFileSync(out, lines.join('\n') + '\n');
console.log(`${frame}프레임 기록`);
