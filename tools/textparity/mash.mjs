// 글자 일치 시험용 무작위 입력 대본을 만든다. seed가 같으면 항상 같은 대본.
// 사용: node tools/textparity/mash.mjs <프레임수> <seed> <out.json>
// 버튼 값은 libretro 비트: B=1, Start=8, 위=16, 아래=32, 왼쪽=64, 오른쪽=128, A=256.
import { writeFileSync } from 'node:fs';

const [framesArg, seedArg, out] = process.argv.slice(2);
const frames = Number(framesArg);
let s = Number(seedArg) >>> 0;
const rand = () => { // mulberry32
  s = (s + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = () => {
  const r = rand();
  if (r < 0.45) return 256;
  if (r < 0.55) return 1;
  if (r < 0.65) return 8;
  return [16, 32, 64, 128][Math.floor(rand() * 4)];
};

const steps = [{ from: 0, to: 299, buttons: 0 }];
let f = 300;
while (f < frames) {
  const len = 20 + Math.floor(rand() * 71);
  const end = Math.min(frames - 1, f + len - 1);
  const press = Math.min(end, f + 3);
  steps.push({ from: f, to: press, buttons: pick() });
  if (press < end) steps.push({ from: press + 1, to: end, buttons: 0 });
  f = end + 1;
}
writeFileSync(out, '[' + steps.map((x) => JSON.stringify(x)).join(',\n') + ']\n');
console.log(`${frames}프레임, 구간 ${steps.length}개`);
