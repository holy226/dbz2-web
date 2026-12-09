// HD판 C# 글자 코드와 웹 이식본이 프레임마다 같은 결과를 내는지 비교한다.
// 기준 결과는 tools/textparity/README.md대로 local/textparity/에 만든다(비공개, git 제외).
import { describe, expect, test } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Caption } from '../../src/text/caption';
import { Dialogue } from '../../src/text/dialogue';
import { Hangul } from '../../src/text/hangul';

const LOCAL = fileURLToPath(new URL('../../local/', import.meta.url));
const DIR = LOCAL + 'textparity/';
const ROM = LOCAL + 'rom.nes';
const TSV = LOCAL + 'text.tsv';
const MOD = fileURLToPath(new URL('../../public/core/nestopia.js', import.meta.url));

const scripts = existsSync(DIR) && existsSync(ROM) && existsSync(TSV)
  ? readdirSync(DIR).filter((n) => n.endsWith('.expected.jsonl')).map((n) => n.replace('.expected.jsonl', ''))
  : [];
const suite = scripts.length > 0 ? describe : describe.skip;

const floatBits = (x: number) => new Int32Array(new Float32Array([x]).buffer)[0];

async function runAndCompare(name: string): Promise<string | null> {
  const { default: create } = await import(pathToFileURL(MOD).href);
  const M = await create();
  const rom = readFileSync(ROM);
  const p = M._malloc(rom.length);
  M.HEAPU8.set(rom, p);
  if (!M._dbz_init(p, rom.length)) return '게임을 읽지 못했습니다';
  M._free(p);
  const expected = readFileSync(DIR + name + '.expected.jsonl', 'utf8').split('\n').filter((l) => l !== '');
  const script: { to: number; buttons: number }[] = JSON.parse(readFileSync(DIR + name + '.script.json', 'utf8'));
  const dialogue = new Dialogue();
  const caption = new Caption(readFileSync(TSV, 'utf8'));
  const hangul = new Hangul();
  let frame = 0;
  for (const { to, buttons } of script) {
    for (; frame <= to; frame++) {
      M._dbz_run(buttons);
      const rgb = new Int32Array(M.HEAPU8.buffer, M._dbz_frame(), 61440);
      const ram = new Uint8Array(M.HEAPU8.buffer, M._dbz_ram(), 2048);
      const t = dialogue.observe(ram);
      caption.observe(ram);
      caption.find(rgb, ram);
      const r = hangul.read(rgb);
      const m = caption.message;
      const got = m === ''
        ? { f: frame, t, r, m, a: null, p: null, s: null, c: null, cx: null, cy: null }
        : {
            f: frame, t, r, m,
            a: [caption.area.x, caption.area.y, caption.area.w, caption.area.h],
            p: floatBits(caption.progress), s: caption.shown, c: caption.choices,
            cx: caption.choicesX, cy: caption.choiceY,
          };
      const want = JSON.parse(expected[frame]);
      if (JSON.stringify(got) !== JSON.stringify(want)) {
        return `프레임 ${frame} 불일치\n웹: ${JSON.stringify(got)}\nC#: ${JSON.stringify(want)}`;
      }
    }
  }
  return frame === expected.length ? null : `프레임 수 다름: ${frame} vs ${expected.length}`;
}

suite('HD판 C#과 글자 인식 일치', () => {
  test.each(scripts)('%s matches HD C# frame by frame', async (name) => {
    expect(await runAndCompare(name)).toBeNull();
  }, 600_000);
});
