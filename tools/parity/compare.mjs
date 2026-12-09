// 두 해시 CSV를 비교한다. 사용: node tools/parity/compare.mjs a.csv b.csv
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(f, 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(','));
const [a, b] = process.argv.slice(2).map(read);
const n = Math.min(a.length, b.length);
for (let i = 0; i < n; i++) {
  const what = [a[i][1] !== b[i][1] && 'rgb', a[i][2] !== b[i][2] && 'ram'].filter(Boolean);
  if (what.length) {
    console.log(`불일치: ${a[i][0]}프레임 (${what.join(', ')})`);
    process.exit(1);
  }
}
if (a.length !== b.length) {
  console.log(`불일치: 길이 다름 (${a.length} / ${b.length})`);
  process.exit(1);
}
console.log(`일치: ${n}프레임`);
