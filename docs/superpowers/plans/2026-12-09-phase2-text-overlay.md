# 2단계 글자 덧그리기 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 1단계 웹앱 화면 위에 HD판 방식의 고해상도 한글(Pretendard)과 다듬은 대사(`text.tsv`)를 덧그린다.

**Architecture:**
- HD판 `Hangul.cs`, `Caption.cs`, `Pret.cs`, `Dialogue.cs`를 `src/text/`에 TypeScript로 옮긴다.
- 인식·문장 고르기 같은 계산 부분은 HD판 C# 원본과 결과가 같은지 일치 시험으로 증명한다.
- 그리기는 Canvas 2D로 다시 쓴다. 캔버스는 1024×960(4배)으로 키우고, NES 화면을 보간 없이 확대한 뒤 그 위에 글자를 얹는다.

**Tech Stack:** TypeScript, Vite 8, Vitest, fflate, Canvas 2D, FontFace API, .NET 8(일치 시험용 C# 기준 프로그램만), SkiaSharp 3.119.1

**Spec:** `docs/superpowers/specs/2026-12-09-phase2-text-overlay-design.md`

## Global Constraints

- `text.tsv`, ROM, 게임 화면 덤프, 일치 시험 결과물은 `web/local/`(git 제외)에만 둔다. 저장소와 `dist/`에 들어가면 안 된다.
- 폰트는 `public/fonts/Pretendard-Bold.ttf`와 `public/fonts/OFL.txt`로 배포한다. Bold 하나만 쓴다.
- 옮긴 파일 머리에 다음을 적는다: `// 격신프리저HD 개정판 <원본파일>.cs에서 옮김 (GPL v2)`
- 색 비교는 HD판과 같은 원시 정수값을 쓴다. `core.rgb`는 `Int32Array`이고 알파 `0xFF000000`이 포함돼 있다.
  - `& 0xFFFFFF`로 비교하는 곳은 원본 그대로 비교한다.
  - 원시값을 그대로 비교하는 곳(`Match`, `Border`)도 원본 그대로 둔다.
- 대화창 바탕색 상수 `0xF7D7A5`(16242853), 테두리색 `0xFF8070`(16744816)은 원본 값을 쓴다.
- 「글자」 설정값: `'hd' | 'original'`, 기본 `'hd'`.
- 프레임 예산: 아이폰에서 에뮬과 글자를 합쳐 8ms 이하가 목표다.
- 모든 화면 문구는 한국어로 쓴다.

## Review Focus

1. **`text.tsv` 없이 시작**: 글자 폰트만 바뀌고 대사는 원래 문장이어야 한다. 오류나 빈 대화창이 나오면 안 된다. → Task 6 `overlay draws hangul only without tsv`
2. **잘못된 파일을 고름**(이미지, 다른 zip, 빈 파일): 알림만 뜨고, 기존에 저장된 tsv는 그대로 남아야 한다. → Task 7 `rejects zip without text.tsv`, `keeps previous tsv on bad file`
3. **2배속**: `Dialogue.observe`와 `Caption.observe`는 매 run마다 불려야 한다. 그래야 한 자씩 나오는 판정이 1배속과 같다. → Task 6 `step is called once per core run`
4. **「원본」 모드로 전환**: 덧그리기 없이 1단계와 같은 화면이 나와야 한다. 전환 즉시 반영되고, 다시 켜도 기억한다. → Task 7 `settings keep text mode`
5. **대화창 안에 캐릭터나 커서가 겹침**: 겹친 칸은 덮지 않아야 한다. → Task 5 `caption layer leaves excluded cells clear`

---

### Task 1: 글자 무늬 표와 `Hangul` 인식

**Files:**
- Create: `tools/text/gen-tables.mjs`, `src/text/hangul-tables.ts`(생성물, 커밋함), `src/text/hangul.ts`
- Test: `test/text/hangul.test.ts`

**Interfaces:**
- Produces:
  - `hangul-tables.ts`
    - `CODES: Map<bigint, number>`: 무늬 64비트 → 글자 id, 123개
    - `SINGLE: string`: 원본 `Single`
    - `PAIR: (string | null)[]`: 길이 142
  - `hangul.ts`
    - `interface Tile { id: number; ink: number; paper: number }`
    - `export function match(rgb: Int32Array, p: number): Tile`
    - `export class Hangul`
      - `static codeAt(rgb: Int32Array, x: number, y: number): number`
      - `static known(id: number): boolean`
      - `read(rgb: Int32Array): string`
      - `draw(ctx: CanvasRenderingContext2D, rgb: Int32Array): void` (구현은 Task 5)

- [ ] **Step 1: 생성기 작성**

`node tools/text/gen-tables.mjs <decompiled/Hangul.cs> src/text/hangul-tables.ts`

- 정규식으로 `{ 1234uL, 5 }` 쌍, `Single` 문자열, `Pair[n] = "..."` 줄을 뽑는다.
- 키는 `0x…n` bigint 리터럴로 쓴다.
- 생성물 머리에 출처 주석과 「생성물, 직접 고치지 말 것」을 적는다.

- [ ] **Step 2: 생성 실행**

Run: `node tools/text/gen-tables.mjs ../decompiled/Hangul.cs src/text/hangul-tables.ts`

Expected: `CODES 123개, PAIR 142칸` 출력

- [ ] **Step 3: 실패하는 시험 작성** (`test/text/hangul.test.ts`)

`tile(rgb, x, y, key: bigint, ink, paper)`는 8×8 무늬를 그리는 시험 도우미다. 최상위 비트가 왼쪽 위 칸이다.

```ts
test('match finds id from pattern', () => {
  const [key, id] = [...CODES][0];
  const rgb = new Int32Array(61440).fill(0xff000000 | 0);
  tile(rgb, 16, 8, key, 0xffffffff | 0, 0xff000000 | 0);
  expect(Hangul.codeAt(rgb, 16, 8)).toBe(id);
});
test('match accepts inverted pattern with swapped colors', () => { /* ~key로 그리고 id 같음, ink/paper 바뀜 확인 */ });
test('blank tile is id 1, three colors is id 0', () => { /* 단색 → 1, 세 번째 색 섞이면 → 0 */ });
test('read joins pair glyphs and spaces', () => {
  // SINGLE에서 '오'(id=SINGLE.indexOf('오'))와 '공' 두 칸을 (0,15),(1,15)에 그리고 한 칸 띄어 '가'를 그린다
  expect(new Hangul().read(rgb)).toBe('오공 가');
});
test('known matches CODES values in 4..141', () => {
  expect(Hangul.known(3)).toBe(false);
  expect(Hangul.known([...CODES.values()][0])).toBe(true);
});
```

- [ ] **Step 4: 실패 확인**

Run: `npx vitest run test/text/hangul.test.ts`

Expected: FAIL, `hangul.ts` 없음

- [ ] **Step 5: `hangul.ts` 작성**

`Match`, `Scan`, `Correct`, `Read`를 원본 순서대로 옮긴다.
- 64비트 무늬는 `bigint`로 누적한다.
- 반전은 `~key & 0xFFFF_FFFF_FFFF_FFFFn`로 한다.
- `draw`는 `throw new Error('Task 5')` 자리만 둔다.

- [ ] **Step 6: 통과 확인**

Run: `npx vitest run test/text/hangul.test.ts`

Expected: 5 passed

- [ ] **Step 7: 커밋**

`git add tools/text src/text test/text && git commit -m "feat(text): Hangul 글자 인식 이식"`

---

### Task 2: `Pret`(문장 교정·폭)과 `Dialogue`(대사 출력 판정)

**Files:**
- Create: `src/text/pret.ts`, `src/text/dialogue.ts`
- Test: `test/text/pret.test.ts`, `test/text/dialogue.test.ts`

**Interfaces:**
- Produces:
  - `pret.ts`
    - `fix(s: string): string`
    - `unit(c: string): number`
    - `width(s: string, size: number): number`
    - `line(ctx: CanvasRenderingContext2D, s: string, ink: string, x: number, midY: number, size: number, width: number): void` (구현은 Task 5)
    - `FONT_FAMILY = 'DBZPretendard'`
  - `dialogue.ts`
    - `class Dialogue { observe(ram: Uint8Array): boolean; reset(): void }`

- [ ] **Step 1: 실패하는 시험**

```ts
test('fix applies HD name corrections in order', () => {
  expect(fix('엄라왕과 크리린')).toBe('염라대왕과 크리링');
  expect(fix('계왕권3배')).toBe('3배 계왕권');
});
test('width sums units', () => { expect(width('가 1!', 40)).toBeCloseTo(40 * (0.87 + 0.28 + 0.62 + 0.32)); });
test('dialogue is typing only when step advances accumulator', () => {
  // ram[85]=0, ram[90..91]=0x8000, ram[83]=1, ram[96..97]=3, ram[94]=10 → 첫 호출 false
  // 같은 값에 ram[94]=13 → true, ram[94]=14 → false
});
test('dialogue resets on short ram', () => { expect(new Dialogue().observe(new Uint8Array(10))).toBe(false); });
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/text/pret.test.ts test/text/dialogue.test.ts`

Expected: FAIL

- [ ] **Step 3: 구현**

- `fix`의 치환 목록과 순서, `unit`의 값은 원본과 똑같이 한다.
- `char.IsDigit`은 `/[0-9]/`, `char.IsUpper`는 `/[A-Z]/`로 바꾼다. ROM 글자는 ASCII뿐이다.
- `line`은 자리만 둔다.

- [ ] **Step 4: 통과 확인**

Run: 같은 명령

Expected: all passed

- [ ] **Step 5: 커밋**

`feat(text): Pret 교정과 Dialogue 판정 이식`

---

### Task 3: `Caption` 문장 고르기(그리기 제외)

**Files:**
- Create: `src/text/caption.ts`
- Test: `test/text/caption.test.ts`

**Interfaces:**
- Consumes: `Hangul.codeAt`, `Hangul.known` (Task 1), `fix`, `width` (Task 2)
- Produces:
  - `export function attach(word: string, tail: string): string`
  - `export function wrap(text: string, size: number, width: number): string[]`
  - `export class Caption`
    - `constructor(tsv: string)`
    - `message: string`
    - `info: string`
    - `key: number`
    - `area: { x: number; y: number; w: number; h: number }`
    - `progress: number`
    - `shown: number`
    - `choices: number`
    - `choicesX: number[]`
    - `choiceY: number[]`
    - `observe(ram: Uint8Array): void`
    - `find(rgb: Int32Array, ram: Uint8Array): void`
    - `format(template: string, who: string[], n: string[]): string`
    - `reset(): void`
    - `paint(...)`, `fade(...)` (Task 5)

- [ ] **Step 1: 실패하는 시험**

```ts
test('attach picks particle by final consonant', () => {
  expect(attach('오공', '이')).toBe('오공이');
  expect(attach('피콜로', '이')).toBe('피콜로가');
  expect(attach('오반', '로')).toBe('오반으로');
  expect(attach('베지터', '으로')).toBe('베지터로');
  expect(attach('3', '을')).toBe('3을');
});
test('format fills names, numbers and particles', () => {
  const c = new Caption(MINI_TSV);
  expect(c.format('{A}이 {B}를 구하려고', ['오반', '피콜로', ''], ['', '', '']))
    .toBe('오반이 피콜로를 구하려고');
  expect(c.format('{C}{N1}을', ['', '', '크리링'], ['2', '', ''])).toBe('크리링 2번을');
});
test('constructor strips BOM and splits N rows from address rows', () => {
  const c = new Caption('\uFEFFN0\t01\t\t01\n181CE\t4459\tZ전사|놓아주었다.\t4459\n');
  c.observe(ramWith({ 83: 1, 90: 0xCE, 91: 0x81, 85: 0 }));
  expect(c.key).toBe(0x181CE);
});
test('wrap breaks on width and keeps | as hard break', () => {
  expect(wrap('가나 다라|마', 40, 40 * 0.87 * 2 + 1)).toEqual(['가나', '다라', '마']);
});
test('find leaves message empty when no dialogue box', () => {
  const c = new Caption(MINI_TSV); c.find(new Int32Array(61440), ramWith({ 83: 1, 90: 0xCE, 91: 0x81 }));
  expect(c.message).toBe('');
});
```

- `MINI_TSV`와 `ramWith`는 시험 파일 안에 둔다.
- 실제 대화창 인식은 Task 4 일치 시험이 맡는다.

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/text/caption.test.ts`

Expected: FAIL

- [ ] **Step 3: 구현**

`Caption` 생성자, `Id`, `Observe`, `End`, `Attach`, `Format`, `Find`, `Decode`, `Wrap`을 원본 그대로 옮긴다.
- `Rectangle`은 `{x,y,w,h}`로 바꾼다. `Bottom`은 `y+h`, `Right`는 `x+w`다.
- 정규식은 원본을 그대로 쓰고 JS 문법만 맞춘다. 원본: `(\{[ABC]\}(?:\{N[123]\})?|\{N[123]\})(으로|로|[이가을를은는과와](?=$|[\s|.,!?…」]))?`
- `Math.Ceiling`은 `Math.ceil`로, `(float)` 연산은 `Math.fround`로 감싸 C#과 결과를 맞춘다. 대상은 `progress`, `shown` 계산이다.
- 메시지 끝 치환 `「→“`, `」→”`, `……→…`을 원본처럼 한다.

- [ ] **Step 4: 통과 확인**

Run: 같은 명령

Expected: 5 passed

- [ ] **Step 5: 커밋**

`feat(text): Caption 대사 고르기 이식`

---

### Task 4: HD판 C#과의 일치 시험

**Files:**
- Create:
  - `tools/textparity/mash.mjs`
  - `tools/textparity/desktop/TextParity.csproj`
  - `tools/textparity/desktop/Program.cs`
  - `test/text/parity.test.ts`
  - `tools/textparity/README.md`
- 생성물(git 제외): `local/textparity/<이름>.script.json`, `local/textparity/<이름>.expected.jsonl`, `local/text.tsv`

**Interfaces:**
- Consumes: `Hangul.read` (Task 1), `Dialogue.observe` (Task 2), `Caption.observe`, `Caption.find`와 공개 필드 (Task 3), 기존 wasm 코어 `public/core/nestopia.js` (`_dbz_init`, `_dbz_run`, `_dbz_frame`, `_dbz_ram`)
- Produces: JSONL 한 줄 = 한 프레임
  ```
  {"f":n,"t":typing,"r":read,"m":message,"a":[x,y,w,h],"p":progress,"s":shown,"c":choices,"cx":[..],"cy":[..]}
  ```
  - `m`이 빈 문자열이면 `a`, `p`, `s`, `c`, `cx`, `cy`는 `null`이다.
  - `p`는 소수 6자리로 반올림한다.

- [ ] **Step 1: 입력 대본 생성기**

`node tools/textparity/mash.mjs <프레임수> <seed> <out.json>`
- 형식은 `tools/parity/script.json`과 같은 `[{from,to,buttons}]`다.
- 처음 300프레임은 0이다.
- 그 뒤로는 seed가 같으면 항상 같은 의사난수(mulberry32)로 구간을 만든다.
  - 구간 길이 20~90프레임
  - 버튼: A(1) 45%, B(2) 10%, Start(8) 10%, 방향키 하나(16/32/64/128) 35%
  - 각 버튼은 앞 4프레임만 누르고 나머지는 0

- [ ] **Step 2: C# 기준 프로그램**

`TextParity.csproj`:
- net8.0, x64, `AllowUnsafeBlocks`, `Nullable` disable, `EnableDefaultCompileItems` false
- 속성 `DecompiledDir` 기본값: `$(MSBuildThisFileDirectory)../../../../decompiled/`
- 컴파일 대상(원본 수정 없음):
  - `Program.cs`
  - `$(DecompiledDir)Hangul.cs`, `Caption.cs`, `Pret.cs`, `Dialogue.cs`, `Asset.cs`
  - `$(DecompiledDir)System.Drawing/**/*.cs`
- 패키지: `SkiaSharp` 3.119.1, `SkiaSharp.NativeAssets.Win32` 3.119.1
- 속성 `HdAssets`(필수)의 `text.tsv`, `Pretendard-Regular.ttf`, `Pretendard-Bold.ttf`를 출력 폴더 `Assets/`로 복사한다.

`Program.cs`:
- 코어 불러오기와 실행은 `tools/parity/desktop/Program.cs`의 코드를 복사해 쓴다.
- 매 프레임 `run` 뒤에 다음 순서로 호출한다:
  1. `t = dialogue.Observe(ram)`
  2. `caption.Observe(ram)`
  3. `caption.Find(rgb, ram)`
  4. `r = hangul.Read(rgb)`
- private 필드 `area`, `progress`, `shown`, `choices`, `choicesX`, `choiceY`는 리플렉션으로 읽는다.
- 위 JSONL 형식으로 쓴다. 문자열은 `System.Text.Json`으로 이스케이프한다.
- 사용법: `dotnet run -c Release -p:HdAssets=<HD Assets 폴더> -- <dll> <rom> <script.json> <out.jsonl>`

- [ ] **Step 3: 기준 결과 만들기** (대본 3개 × 20000프레임)

```
node tools/textparity/mash.mjs 20000 1 local/textparity/m1.script.json   # 2, 3도 같은 방식
dotnet run -c Release --project tools/textparity/desktop -p:HdAssets="D:/격신프리저2/격신프리저HD 개정판/Assets" -- "D:/격신프리저2/격신프리저HD 개정판/nestopia_libretro.dll" local/rom.nes local/textparity/m1.script.json local/textparity/m1.expected.jsonl
cp "D:/격신프리저2/격신프리저HD 개정판/Assets/text.tsv" local/text.tsv
```

Expected:
- 각 파일 20001줄
- `"m":"` 뒤가 비어 있지 않은 줄(대사)이 1000줄 이상, `"r":"` 뒤가 비어 있지 않은 줄이 수천 줄
- 대사 줄이 1000줄보다 적으면 대본 프레임 수를 40000으로 늘린다.

- [ ] **Step 4: 웹 쪽 일치 시험** (`test/text/parity.test.ts`)

- `local/text.tsv`와 `local/textparity/*.expected.jsonl`이 없으면 `describe.skip`한다.
- 대본마다 다음을 한다:
  1. 1단계 `core-smoke.test.ts`처럼 wasm 코어를 node에서 띄운다.
  2. C#과 같은 순서로 TS 모듈을 부른다.
  3. 같은 JSONL 문자열을 만들어 기준 파일과 줄 단위로 비교한다.
- 첫 불일치에서 프레임 번호와 두 줄을 보여 주고 실패한다.
- 시간 제한은 600초다.

```ts
test.each(scripts)('%s matches HD C# frame by frame', async (name) => {
  const mismatch = await runAndCompare(name);
  expect(mismatch).toBeNull();
}, 600_000);
```

- [ ] **Step 5: 실행**

Run: `npx vitest run test/text/parity.test.ts`

Expected:
- 3 passed (불일치 0)
- 실패하면 원인을 찾아 `src/text/`를 고친다. 시험이나 기준 결과는 고치지 않는다.

- [ ] **Step 6: README 작성 후 커밋**

README에는 기준 결과를 다시 만드는 명령과 「local/ 결과물은 비공개」를 적는다.

`git add tools/textparity test/text/parity.test.ts && git commit -m "test(text): HD판 C#과 글자 인식 일치 시험"`

---

### Task 5: Canvas 2D 그리기 (`Pret.line`, `Hangul.draw`, `Caption.paint`/`fade`)

**Files:**
- Modify: `src/text/pret.ts`, `src/text/hangul.ts`, `src/text/caption.ts`
- Create: `test/text/fake-ctx.ts` (그리기 호출을 기록하는 가짜 2D 문맥)
- Test: `test/text/draw.test.ts`

**Interfaces:**
- Consumes: Task 1~3 전부
- Produces:
  - `line(...)` (Task 2에서 정한 서명)
  - `Hangul.draw(ctx, rgb)`
  - `Caption.paint(ctx: CanvasRenderingContext2D, layer: CanvasRenderingContext2D, rgb: Int32Array, now: number, typing: boolean): void`
    - `layer`는 1024×960 보조 캔버스다. 대화창 글자를 먼저 여기에 그리고, 뺄 칸을 지운 뒤 `ctx`에 합친다.
  - `Caption.fade(ctx, time: number): void`

규칙(원본에서 바꾸는 부분만):
- **`line`**
  - `ctx.font = \`bold ${size}px ${FONT_FAMILY}\``, `textBaseline = 'alphabetic'`
  - 기준선 y = `midY + 0.35 * size`. 원본 `midY - (ascent - 0.35)·size`에 글꼴 상단→기준선 `ascent·size`를 더한 값이다.
  - 가로 압축: `sx = min(1, width / max(1, measureText(s).width))`, `ctx.translate(x, baseline); ctx.scale(sx, 1); fillText(s, 0, 0)`
- **색**: 정수 `v` → `#` + `(v & 0xFFFFFF)`를 6자리 16진수로.
  - 원본 고정색 `ink (12,27,45)`, `paper (255,239,207)`, 이름색 `(12,97,121)`, 피해량색 `(166,48,31)`, 커서 `(255,132,99)`은 같은 값을 쓴다.
- **`Hangul.draw`**: `FillRectangle`은 `fillRect`로, 나머지 좌표 계산은 원본 그대로 한다. 입력 화면은 HD의 `flat` 대신 `rgb` 그대로다.
- **`Caption.paint`**
  - 원본의 `SetClip(rectangle)`과 `ExcludeClip` 묶음은 다음으로 바꾼다:
    1. `layer`를 비운다.
    2. `layer`에서 `rectangle`로 `clip`한 뒤 바탕을 칠하고 글자를 쓴다.
    3. 원본이 `ExcludeClip`하던 사각형마다 `layer.clearRect`한다.
    4. `ctx.drawImage(layer.canvas, 0, 0)`로 합친다.
  - 오른쪽 스크롤 표시 부분의 `CompositingMode.SourceCopy` + `Transparent`는 `ctx.clearRect` 다음 다시 그릴 NES 화면 조각 대신 그냥 둔다. 바탕 확대 화면이 이미 깔려 있으므로 ink/커서 칠하기만 옮긴다.
- **`Caption.fade`**: `rgba(255,239,207,α)`, α = `150/255 * (1 - (time - fadeStart)/0.055)`

- [ ] **Step 1: 실패하는 시험**

```ts
test('line draws at baseline midY+0.35*size and squeezes to width', () => {
  const ctx = fakeCtx({ measure: 200 });
  line(ctx, '가나', '#0c1b2d', 10, 100, 40, 100);
  expect(ctx.log).toContainEqual(['translate', 10, 114]);
  expect(ctx.log).toContainEqual(['scale', 0.5, 1]);
  expect(ctx.log).toContainEqual(['fillText', '가나', 0, 0]);
});
test('hangul.draw fills paper and writes fixed text per run of letters', () => {
  // Task 1 도우미로 '크리린'(SINGLE·PAIR 조합)을 (2,15)부터 그림 → fillText 인자에 '크리링' 포함
});
test('caption layer leaves excluded cells clear', () => {
  // 대화창 화면(바탕 0xF7D7A5 사각형 + 테두리) 안 한 칸에 다른 색 픽셀을 둔 rgb와 message가 있는 caption
  // → layer.log에 그 칸 위치의 clearRect 호출 존재, ctx.log 마지막이 drawImage
});
test('fade is no-op after 55ms', () => { /* fadeStart 기준 time+0.06 → fillRect 호출 없음 */ });
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/text/draw.test.ts`

Expected: FAIL

- [ ] **Step 3: 구현**

규칙대로 그리기 코드를 옮긴다.

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run test/text` (일치 시험 포함)

Expected: all passed

- [ ] **Step 5: 커밋**

`feat(text): Canvas 2D 글자 그리기`

---

### Task 6: `TextOverlay`와 화면 루프 연결

**Files:**
- Create: `src/text/overlay.ts`, `public/fonts/Pretendard-Bold.ttf`, `public/fonts/OFL.txt` (HD판 `Assets/`의 OFL 파일 복사)
- Modify: `src/loop.ts`, `index.html` (`#screen` 속성 `width="1024" height="960"`)
- Test: `test/text/overlay.test.ts`, `test/loop.test.ts`(기존 시험 수정)

**Interfaces:**
- Consumes: Task 1~5
- Produces:
  - `export class TextOverlay`
    - `constructor(layer: CanvasRenderingContext2D)`
    - `mode: 'hd' | 'original'`
    - `setTsv(tsv: string | null): void` (`null`이면 `Caption` 없음)
    - `step(ram: Uint8Array): void` (core.run마다: `typing = dialogue.observe(ram); caption?.observe(ram)`)
    - `render(ctx: CanvasRenderingContext2D, rgb: Int32Array, ram: Uint8Array, now: number): void`
      - `mode === 'original'`이면 아무것도 하지 않는다.
      - 아니면 `hangul.draw` 후, `caption`이 있으면 `find`, `paint`, `fade` 순서로 부른다.
  - `export async function loadFont(url: string): Promise<boolean>` (FontFace로 `FONT_FAMILY` 등록, 실패하면 false)
  - `Loop`
    - 새 공개 필드 `overlay: TextOverlay | null`
    - 캔버스 1024×960
    - 256×240 보조 캔버스에 `putImageData`한 뒤 `imageSmoothingEnabled = false`로 `drawImage(off, 0, 0, 1024, 960)`
    - 그다음 `overlay?.render(ctx, core.rgb, core.ram, now/1000)`
    - `core.run` 직후마다 `overlay?.step(core.ram)`

- [ ] **Step 1: 실패하는 시험**

```ts
test('overlay draws hangul only without tsv', () => {
  const o = new TextOverlay(fakeCtx()); o.setTsv(null);
  const ctx = fakeCtx(); o.render(ctx, rgbWithText('오공'), new Uint8Array(2048), 0);
  expect(ctx.log.some(c => c[0] === 'fillText')).toBe(true);   // 예외 없음, 대사 처리 없음
});
test('original mode draws nothing', () => { /* mode='original' → ctx.log 비어 있음 */ });
test('step is called once per core run', () => {
  // loop.test.ts: speed 2, 한 rAF에 run 4번 → overlay.step 호출 4번, render 1번
});
test('loop scales frame to 1024x960 without smoothing', () => {
  // drawImage(off,0,0,1024,960) 호출과 imageSmoothingEnabled false 확인
});
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/text/overlay.test.ts test/loop.test.ts`

Expected: FAIL

- [ ] **Step 3: 구현**

- `overlay.ts`, `loop.ts`를 수정한다.
- 폰트를 `public/fonts/`에 복사한다. 원본: `D:/격신프리저2/격신프리저HD 개정판/Assets/Pretendard-Bold.ttf`, `OFL.txt`
- `vite.config.ts`의 precache `globPatterns`에 `ttf`가 들어가는지 확인한다.

- [ ] **Step 4: 통과 확인**

Run: `npm test`

Expected: 기존 39개를 포함해 all passed

- [ ] **Step 5: 커밋**

`feat(text): 화면 루프에 글자 덧그리기 연결`

---

### Task 7: 대사 파일 넣기, 글자 설정, 메뉴

**Files:**
- Create: `src/text/tsv.ts`
- Modify: `src/storage.ts`, `src/main.ts`, `src/ui.ts`(파일 고르기 도우미가 ROM 전용이면 일반화)
- Test: `test/text/tsv.test.ts`, `test/storage.test.ts`

**Interfaces:**
- Produces:
  - `tsv.ts`
    - `validateTsv(text: string): boolean`
      - BOM 제거 후 600줄 이상
      - 모든 비어 있지 않은 줄이 탭 3개(4칸)
      - 첫 칸이 `N0`인 줄이 있음
    - `extractTsv(file: { name: string; bytes: Uint8Array }): string | null`
      - `.zip`이면 fflate `unzipSync`에 filter로 경로가 `Assets/text.tsv`로 끝나는 항목만 푼다.
      - 아니면 그대로 UTF-8로 읽는다.
      - 결과가 `validateTsv`를 통과하지 못하면 `null`
  - `storage.ts`
    - `Settings`에 `text: 'hd' | 'original'` (기본 `'hd'`)
    - `Store.getTsv(): Promise<string | null>`
    - `Store.putTsv(t: string): Promise<void>` (키 `'tsv'`)
  - `main.ts` 일시정지 메뉴에 `글자: 고화질` / `글자: 원본` 전환과 `대사 파일 넣기`를 `ROM 다시 넣기` 앞에 추가한다.
    - 알림 문구:
      - 성공: `대사 파일을 넣었습니다`
      - 실패: `text.tsv를 찾지 못했습니다`
      - 시작 시 tsv 없음: 알림 없음
    - 시작 순서: `loadFont('./fonts/Pretendard-Bold.ttf')` → `overlay.setTsv(await store.getTsv())` → `overlay.mode = settings.text`
    - 폰트를 불러오지 못하면 `overlay.mode='original'`로 두고 알림 `글꼴을 불러오지 못했습니다`

- [ ] **Step 1: 실패하는 시험**

```ts
test('extracts text.tsv from HD-style zip', () => {
  const zip = zipSync({ '격신프리저HD 개정판/Assets/text.tsv': strToU8(SAMPLE_TSV) });
  expect(extractTsv({ name: 'hd.zip', bytes: zip })).toBe(SAMPLE_TSV);
});
test('rejects zip without text.tsv', () => {
  expect(extractTsv({ name: 'x.zip', bytes: zipSync({ 'a.png': new Uint8Array(3) }) })).toBeNull();
});
test('rejects non-tsv text', () => { expect(extractTsv({ name: 'a.txt', bytes: strToU8('hello') })).toBeNull(); });
test('keeps previous tsv on bad file', async () => {
  // putTsv(SAMPLE) 후 메뉴 흐름 함수 importTsv(store, badFile) → false, getTsv() === SAMPLE
});
test('settings keep text mode', async () => {
  // putSettings({...,text:'original'}) → 새 Store로 열어 getSettings().text === 'original'
});
```

- `SAMPLE_TSV`는 600줄 이상인 가짜 tsv다. 시험 파일 안에서 만든다. 실제 대사는 쓰지 않는다.
- `importTsv(store, file): Promise<boolean>`는 `tsv.ts`에 둔다. 통과할 때만 `putTsv`한다.

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/text/tsv.test.ts test/storage.test.ts`

Expected: FAIL

- [ ] **Step 3: 구현**

- [ ] **Step 4: 통과 확인**

Run: `npm test && npm run build`

Expected:
- all passed, 빌드 오류 없음
- `dist/`에 `fonts/Pretendard-Bold.ttf`가 있고, `text.tsv`·`.nes`·`local` 흔적이 없음:
  `find dist -name "*.tsv" -o -name "*.nes" | wc -l` → `0`

- [ ] **Step 5: 커밋**

`feat(text): 대사 파일 넣기와 글자 설정 메뉴`

---

### Task 8: PC 화면 확인, 속도 표시, 아이폰 확인 목록

**Files:**
- Modify: `src/main.ts` (`?debug`이면 화면 구석에 `에뮬 x.xms 글자 y.yms`를 60프레임마다 표시. `Loop`이 run 시간과 render 시간을 잰다)
- Create: `docs/iphone-check-phase2.md`

- [ ] **Step 1: 속도 표시 구현과 단위 시험**

`loop.test.ts`에 `debug timing reports run and overlay ms`를 넣는다. 가짜 시계를 쓰고, 콜백 인자가 숫자 두 개인지 확인한다.

- [ ] **Step 2: PC 브라우저 확인**

- `npm run dev`로 `http://localhost:5173/?debug`를 연다.
- ROM과 `local/text.tsv`를 넣는다.
- 인트로 → 대사 → 지도 → 메뉴 → 전투 메시지 → 카드 선택까지 진행하며 화면을 캡처한다.
- 확인 항목:
  - (a) 대사가 다듬은 문장인지
  - (b) 한 자씩 나오는지
  - (c) 선택지 위치
  - (d) 커서·캐릭터를 가리지 않는지
  - (e) 「원본」 전환
  - (f) 글자 시간이 PC에서 2ms 이하인지

Expected: 전부 정상. 이상하면 원인을 고치고 해당 단위 시험이나 일치 시험을 추가한다.

- [ ] **Step 3: `docs/iphone-check-phase2.md` 작성**

1단계 `docs/iphone-check.md`와 같은 표 형식으로 쓴다.

항목:
- 대사 파일 넣기(tsv 하나 / zip)
- 다듬은 대사 표시
- 한 자씩 출력
- 선택지
- 메뉴 글자
- 전투 메시지
- 원본 전환과 기억
- 2배속
- `?debug` 수치(에뮬·글자 ms)
- 오프라인 실행

- [ ] **Step 4: 커밋**

`feat(text): 속도 표시와 아이폰 확인 목록`

배포(푸시·gh-pages)는 사용자 허락을 받은 뒤 1단계 `deploy.sh`로 한다. 이 계획에는 넣지 않는다.
