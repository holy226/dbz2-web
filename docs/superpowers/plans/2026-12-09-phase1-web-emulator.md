# 격신프리저2 웹판 1단계 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 아이폰 Safari(홈 화면 앱)에서 Nestopia(wasm)로 한글 ROM을 돌리고 8BitDo FlipPad로 조작·저장하며 오프라인에서도 실행되는 웹앱을 만든다.

**Architecture:** libretro Nestopia를 Emscripten으로 빌드하고, libretro 콜백을 C 연결층(`glue.c`)이 정적 버퍼로 받아 JS에 넘긴다. JS 쪽 `Core` 클래스는 HD판 `Core.cs`와 같은 모양(`rgb`, `ram`, `frameRam`, `run`, `save`, `load`, `shadow`)이라 2단계에서 디컴파일 코드가 그대로 맞물린다. 정적 파일로 빌드해 GitHub Pages에 올리고, ROM은 기기에서 넣어 IndexedDB에 둔다.

**Tech Stack:** Emscripten(emsdk), C, TypeScript, Vite, Vitest, fake-indexeddb, fflate(zip), vite-plugin-pwa, .NET 8(픽셀 비교 도구), GitHub Pages + GitHub Actions.

**Spec:** `web/docs/superpowers/specs/2026-12-09-phase1-web-emulator-design.md`

## Global Constraints

- 모든 경로는 `D:\격신프리저2\web` 기준. 이 폴더가 git 저장소 루트다.
- ROM(`*.nes`, `*.zip`), `Assets/`, `local/` 폴더는 **절대 커밋하지 않는다** (`.gitignore`). 저장소에는 코드와 빌드된 코어만.
- 저장소 라이선스 GPL v2 (`LICENSE`), README에 Nestopia 소스 링크와 고정 커밋 명시.
- GitHub 저장소 생성·푸시·Pages 켜기는 **사용자에게 확인받은 뒤** 한다.
- 한글 ROM SHA-1: `3DD3567BF4FFA3EC224DF746BBC6F37DBC3C1ECB` (524,304바이트).
- 코어 설정은 HD판 `Core.cs`와 같게: 픽셀 형식 XRGB8888(값 1)만 수락 / `nestopia_overscan`으로 시작하는 옵션만 `"0"`, 나머지 NULL / 시스템·저장 디렉터리 `"."` / env 17은 false / 화면 256×240 외에는 오류.
- 입력 비트(libretro JOYPAD): B=0, Y=1, SELECT=2, START=3, UP=4, DOWN=5, LEFT=6, RIGHT=7, A=8. 입력 콜백은 포트 0·장치 1에서 `id==256`이면 전체 비트, 아니면 `(buttons>>id)&1`.
- `rgb` 픽셀 값은 `0xFF000000 | XRGB` (HD판과 같음).
- 자동 저장 주기 45초 + 화면이 숨겨질 때. 빠른 저장 슬롯 1개.
- 배속 1×/2×. 2×는 프레임 2번 실행, 소리 그대로.
- Vite `base: './'` (GitHub Pages 하위 경로에서 동작).
- 커밋 메시지 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **ROM zip 안에 `.nes`가 없거나 여러 개** → 첫 번째 `.nes`를 쓰고, 없으면 "zip 안에 .nes 파일이 없습니다" 오류(Task 5 테스트).
2. **오래 백그라운드에 있다가 돌아옴** → 밀린 프레임을 다 돌리지 않고 최대 4프레임만 따라잡는다(Task 7 테스트).
3. **플레이 중 패드가 빠짐** → 모든 버튼이 떼어진 상태(0)가 되고, 알림이 뜬다. 눌린 채로 굳지 않는다(Task 4 테스트).
4. **코어를 업데이트한 뒤 예전 세이브 스테이트** → `coreBuild`가 다르면 불러오지 않고 "이전 버전 저장이라 불러올 수 없습니다"를 띄운다. 앱이 멈추지 않는다(Task 5 테스트).
5. **iOS가 저장소를 비움(ROM 없음)** → 앱이 첫 실행 화면(ROM 넣기)으로 돌아간다. 오류로 멈추지 않는다(Task 5 테스트 + Task 7 수동 확인).

---

## 파일 구조

```
web/
  .gitignore  LICENSE  README.md  package.json  tsconfig.json  vite.config.ts
  .github/workflows/pages.yml     main 푸시 → npm ci → build → Pages 배포
  core/
    glue.c                         libretro 콜백 + dbz_* 내보내기
    build.ps1                      nestopia 받기(고정 커밋) → emcc 빌드 → public/core/
    NESTOPIA_COMMIT                고정 커밋 해시 한 줄
  public/
    pad.html                       0번 관문 패드 확인 페이지(빌드 없이 그대로 복사)
    core/nestopia.js, nestopia.wasm   (빌드 산출물, 커밋함)
    icons/
  index.html
  src/
    core.ts        Core 클래스 (Core.cs 모양)
    input.ts       패드/키보드 → 버튼 비트, 단축키
    storage.ts     IndexedDB, ROM 넣기, 세이브 스테이트
    audio.ts       리샘플 + 링버퍼 + AudioWorklet 연결
    audio-worklet.ts
    loop.ts        고정 스텝 실행, 화면 그리기
    ui.ts          첫 실행 화면, 이어하기 선택, 일시정지 메뉴, 알림
    main.ts        조립
  test/            Vitest 테스트 (*.test.ts)
  tools/parity/
    script.json    프레임별 입력 스크립트
    desktop/       .NET 8 콘솔: HD판 DLL로 해시 기록
    web/run.mjs    Node: wasm으로 해시 기록
    compare.mjs    두 기록 비교
  docs/flippad.md  0번 관문 결과(버튼 번호표)
  local/           (커밋 안 함) 테스트용 rom.nes
```

---

### Task 0: 저장소 기본 + 패드 확인 페이지 + 0번 관문

**Files:**
- Create: `.gitignore`, `LICENSE`(GPL v2 전문), `README.md`, `package.json`, `tsconfig.json`, `vite.config.ts`, `.github/workflows/pages.yml`, `public/pad.html`, `docs/flippad.md`

**Interfaces:**
- Produces: `npm run build` → `dist/`(정적 파일), `npm test` → Vitest. `docs/flippad.md`의 버튼 번호표(Task 4가 사용).

- [ ] **Step 1:** `git init`(web 폴더), `.gitignore`에 `node_modules/ dist/ local/ *.nes *.zip Assets/` 추가.
- [ ] **Step 2:** `npm init` 후 devDependencies: `vite`, `typescript`, `vitest`, `fake-indexeddb`, `vite-plugin-pwa`; dependencies: `fflate`. 스크립트 `dev`, `build`(`tsc --noEmit && vite build`), `test`(`vitest run`).
- [ ] **Step 3:** `public/pad.html` 작성 — 프레임마다 `navigator.getGamepads()`를 읽어 연결된 패드의 `id`, `mapping`, 버튼별 번호·`pressed`·`value`, 축 값을 표로 표시. 버튼을 누르면 해당 칸이 강조되고 "마지막으로 누른 버튼: N"을 크게 표시. `gamepadconnected`/`gamepaddisconnected`를 화면에 기록. 페이지 상단에 `isSecureContext`와 `navigator.standalone` 값을 표시.
- [ ] **Step 4:** 로컬 확인 — `npm run dev` 후 PC 브라우저에서 `/pad.html`이 열리고(패드 없으면 "패드 없음") 오류가 없는지 확인. `npm run build` 성공 확인.
- [ ] **Step 5:** `pages.yml` 작성 — `actions/checkout`, `actions/setup-node`(20), `npm ci`, `npm run build`, `actions/upload-pages-artifact`(dist), `actions/deploy-pages`.
- [ ] **Step 6:** 커밋 `chore: 저장소 기본 구성과 패드 확인 페이지`.
- [ ] **Step 7: 사용자 확인** — "GitHub에 공개 저장소 `dbz2-web`을 만들고 푸시한 뒤 Pages를 켜도 될까요?" 승인 후 `gh repo create dbz2-web --public --source . --push`, Pages 소스를 GitHub Actions로 설정, 배포 완료까지 확인하고 `https://<계정>.github.io/dbz2-web/pad.html` 링크를 사용자에게 준다.
- [ ] **Step 8: 아이폰 실기 확인(사용자)** — Safari 탭과 홈 화면 앱 모드 양쪽에서: 패드 인식 여부, 십자키·A·B·Start·Select·L·R·L2·R2·Home 등 실제 있는 버튼의 번호, `mapping`이 `standard`인지.
- [ ] **Step 9:** 결과를 `docs/flippad.md`에 표로 기록 후 커밋.
- [ ] **관문 판정:** 십자키, A, B, Start, Select가 모두 잡히면 Task 1로. **하나라도 안 잡히면 여기서 멈추고** 설계 문서 0번 관문의 대체 방향(ROM 패치 + Mesen HD 팩)으로 사용자와 다시 설계한다.

---

### Task 1: Nestopia wasm 빌드 + C 연결층

**Files:**
- Create: `core/glue.c`, `core/build.ps1`, `core/NESTOPIA_COMMIT`, `public/core/nestopia.js`, `public/core/nestopia.wasm`, `test/core-smoke.test.ts`

**Interfaces:**
- Produces (C, `EMSCRIPTEN_KEEPALIVE`, `_malloc`/`_free`도 내보냄):
  - `int dbz_init(const uint8_t* rom, int len)` — 1 성공 / 0 실패
  - `void dbz_run(int buttons)` — 소리 버퍼 길이를 0으로 초기화한 뒤 `retro_run`
  - `uint32_t* dbz_frame(void)` — 256×240 XRGB8888, 코어가 화면을 안 보낸 프레임은 이전 값 유지
  - `int16_t* dbz_audio(void)`, `int dbz_audio_frames(void)` — 이번 `run`의 스테레오 인터리브 샘플, 프레임 수
  - `uint8_t* dbz_ram(void)` — `retro_get_memory_data(2)`, 2048바이트
  - `int dbz_state_size(void)`, `int dbz_save(uint8_t* dst)`, `int dbz_load(const uint8_t* src, int len)`
  - `double dbz_fps(void)`, `double dbz_sample_rate(void)` — `retro_get_system_av_info`
  - `int dbz_bad(void)` — 256×240이 아닌 화면을 받았으면 1
- Emscripten 모듈: `MODULARIZE=1`, `EXPORT_NAME=createNestopia`, `EXPORT_ES6=1`, `ENVIRONMENT=web,worker,node`, `ALLOW_MEMORY_GROWTH=1`, `-O3`.

- [ ] **Step 1: 실패하는 테스트** `test/core-smoke.test.ts` — `local/rom.nes`가 없으면 `describe.skip`. 있으면:
  - `dbz_init` == 1
  - 600프레임 `dbz_run(0)` 후 `dbz_frame()`의 픽셀 값 종류가 2개 이상, `dbz_bad()` == 0
  - `dbz_fps()`가 60.0과 60.2 사이, `dbz_sample_rate()` > 0
  - `dbz_state_size()` > 0; 상태 저장 → 60프레임 실행 후 프레임 해시 A → 상태 불러오기 → 같은 60프레임 → 해시 B, `A === B`
- [ ] **Step 2:** 테스트 실행 → 모듈 파일이 없어 FAIL 확인. (`local/rom.nes`는 `[K-2]DragonBallZ2.zip`에서 꺼내 둔다.)
- [ ] **Step 3:** emsdk 설치(`D:\격신프리저2\tools\emsdk`, 저장소 밖), `install latest` + `activate latest`.
- [ ] **Step 4:** `build.ps1` — `https://github.com/libretro/nestopia`를 `core/.src/`(gitignore)에 받아 `NESTOPIA_COMMIT`의 커밋으로 체크아웃(처음엔 현재 master 해시를 기록), `libretro/`에서 `emmake make platform=emscripten`으로 코어 정적 산출물을 만든 뒤 `emcc`로 `glue.c`와 링크해 `public/core/`에 출력.
- [ ] **Step 5:** `glue.c` 구현 — Global Constraints의 코어 설정과 입력 규칙을 그대로. 환경 콜백은 HD판 `decompiled/Core.cs`의 `Environment`를 C로 옮긴다.
- [ ] **Step 6:** 빌드 → 테스트 PASS 확인.
- [ ] **Step 7:** 커밋 `feat: Nestopia wasm 코어와 연결층` (wasm/js 산출물 포함, README에 커밋 해시와 소스 링크).

---

### Task 2: Core 클래스 (Core.cs 모양)

**Files:**
- Create: `src/core.ts`, `test/core.test.ts`

**Interfaces:**
- Consumes: Task 1의 `createNestopia`와 `dbz_*`.
- Produces:
  ```ts
  export async function createCore(rom: Uint8Array, moduleUrl?: string): Promise<Core>
  export class Core {
    readonly rgb: Int32Array        // 61440, 값 = 0xFF000000 | XRGB
    readonly ram: Uint8Array        // 2048
    readonly frameRam: Uint8Array   // 2048, run 직전 ram 복사본
    readonly fps: number
    readonly sampleRate: number
    onSound?: (interleaved: Int16Array) => void   // shadow 중에는 호출 안 함
    run(buttons: number): void      // 오류: dbz_bad면 Error("화면 크기 오류")
    save(): Uint8Array
    load(state: Uint8Array): void   // 실패 시 Error("저장 상태 복원 실패"), 성공 시 ram·frameRam 갱신
    poke(addr: number, v: number): void
    shadow(state: Uint8Array, prepare?: () => void, after?: () => void, run?: boolean): Uint8Array
    dispose(): void
  }
  ```
  `shadow`는 `Core.Shadow`와 같은 순서: 현재 상태·ram·frameRam 백업 → 소리 끔 → `load(state)` → prepare → (run이면 `run(0)`) → after → 결과 `save()` → finally 원래 상태·ram·frameRam 복원, 소리 켬.

- [ ] **Step 1: 실패하는 테스트** (ROM 없으면 skip):
  - `run` 후 `rgb`의 모든 값이 `0xFF000000` 비트를 가짐 (`(v & 0xFF000000) === 0xFF000000 | 0` 비교는 부호 주의, `>>> 24 === 0xFF`)
  - `run` 전 `ram`을 기억 → `run` 후 `frameRam`이 그 값과 같음
  - `shadow(s, undefined, undefined, true)` 호출 전후로 `ram`, `frameRam`, 다음 프레임 `rgb`가 shadow를 안 했을 때와 같음
  - `shadow` 중 `onSound` 호출 횟수 0
  - `poke(0x10, 0x7F)` 후 `ram[0x10] === 0x7F`, 다음 `save()`/`load()` 왕복 후에도 유지
  - 잘못된 상태 `load(new Uint8Array(10))` → `"저장 상태 복원 실패"` 예외
- [ ] **Step 2:** 실행 → FAIL 확인.
- [ ] **Step 3:** `src/core.ts` 구현. wasm 힙 뷰는 메모리 증가 후 바뀔 수 있으니 매번 `HEAPU8.buffer`로 새로 만든다.
- [ ] **Step 4:** 실행 → PASS.
- [ ] **Step 5:** 커밋 `feat: Core 클래스`.

---

### Task 3: 픽셀 일치 검사 도구

**Files:**
- Create: `tools/parity/script.json`, `tools/parity/desktop/Parity.csproj`, `tools/parity/desktop/Program.cs`, `tools/parity/web/run.mjs`, `tools/parity/compare.mjs`, `docs/parity.md`

**Interfaces:**
- Consumes: Task 1 모듈(`run.mjs`는 `createNestopia`를 직접 사용), HD판 `격신프리저HD 개정판/nestopia_libretro.dll`.
- Produces: 기록 형식 CSV `frame,rgbHash,ramHash` (해시 = FNV-1a 32비트, `rgb`는 `int` 배열을 리틀엔디언 바이트로, `ram`은 2048바이트). `compare.mjs a.csv b.csv` → 처음 다른 프레임 번호와 어느 해시인지 출력, 모두 같으면 `일치: N프레임` 출력하고 종료 코드 0.

- [ ] **Step 1:** `script.json` — `[{ "from": 0, "to": 299, "buttons": 0 }, ...]` 형식. 타이틀 대기 → Start → 메뉴 이동 → 첫 맵 이동까지 약 3,000프레임. Start/A는 4프레임 누르고 떼는 식으로.
- [ ] **Step 2:** `desktop/Program.cs` — HD판 `Core.cs` 방식 그대로 DLL을 P/Invoke로 불러 스크립트대로 실행, CSV 출력. (HD판 exe는 실행하지 않는다. 이 콘솔은 DLL만 불러온다.)
- [ ] **Step 3:** `web/run.mjs` — 같은 스크립트로 wasm 실행, CSV 출력.
- [ ] **Step 4:** `compare.mjs` 작성 후, 같은 CSV 두 개 → "일치", 한 줄 바꾼 CSV → 그 프레임 번호를 출력하는지 직접 확인.
- [ ] **Step 5:** 실제 비교 실행, 결과를 `docs/parity.md`에 기록(사용한 커밋, 일치 여부, 첫 차이 프레임).
- [ ] **Step 6:** 불일치면 설계 4.3의 순서(커밋 바꾸기 → DLL 팔레트 추출 → 코어 소스 수정)로 시도하고 과정도 기록. **불일치가 남아도 Task 4 이후는 계속 진행한다**(2단계 시작 조건이므로).
- [ ] **Step 7:** 커밋 `test: 데스크톱 코어와 픽셀 일치 검사`.

---

### Task 4: 입력

**Files:**
- Create: `src/input.ts`, `test/input.test.ts`

**Interfaces:**
- Consumes: `docs/flippad.md`의 버튼 번호.
- Produces:
  ```ts
  export const Bit = { B: 0, Y: 1, SELECT: 2, START: 3, UP: 4, DOWN: 5, LEFT: 6, RIGHT: 7, A: 8 } as const
  export type Hotkey = 'save' | 'load' | 'speed' | 'menu'
  export interface PadMap { a: number; b: number; start: number; select: number; up: number; down: number; left: number; right: number; save: number; load: number; speed: number }
  export const FLIPPAD: PadMap        // docs/flippad.md 값
  export function padButtons(pressed: boolean[], map: PadMap): number
  export class Input {
    constructor(map?: PadMap)
    keyDown(code: string): void; keyUp(code: string): void
    poll(pads: (Gamepad | null)[]): { buttons: number; hotkeys: Hotkey[]; connected: boolean; changed: 'connected' | 'disconnected' | null }
  }
  ```
  NES A = 동쪽(오른쪽) 버튼, NES B = 남쪽(아래) 버튼(닌텐도 배치). 단축키는 **누르는 순간에 한 번만**(엣지) 발생. Select+Start 동시 → `menu`이며, 이때 그 프레임의 Select/Start 비트는 게임에 보내지 않는다. 키보드: 방향키, `KeyZ`=A, `KeyX`=B, `Enter`=Start, `ShiftLeft`/`ShiftRight`=Select, `F5`=save, `F9`=load, `Tab`=speed, `Escape`=menu.

- [ ] **Step 1: 실패하는 테스트**
  - `padButtons`: 십자키 위 + A → `(1<<4)|(1<<8)`
  - 키보드 `KeyZ` 누름 → `buttons & (1<<8)`; 뗌 → 0
  - 패드와 키보드 동시 입력은 OR
  - L을 3번의 `poll` 동안 누르고 있음 → `hotkeys`에 `'save'`가 첫 poll에만
  - Select+Start 동시 → `hotkeys` = `['menu']`, `buttons`에 SELECT·START 비트 없음
  - **(Review Focus 3)** 십자키를 누른 채 다음 poll에서 패드가 `null` → `buttons === 0`, `changed === 'disconnected'`
- [ ] **Step 2:** 실행 → FAIL.
- [ ] **Step 3:** 구현. 연결된 첫 번째 패드만 사용.
- [ ] **Step 4:** 실행 → PASS.
- [ ] **Step 5:** 커밋 `feat: 패드·키보드 입력`.

---

### Task 5: 저장소 (ROM, 세이브 스테이트, 설정)

**Files:**
- Create: `src/storage.ts`, `test/storage.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const KOREAN_ROM_SHA1 = '3dd3567bf4ffa3ec224df746bbc6f37dbc3c1ecb'
  export const STATE_VERSION = 1
  export interface RomRecord { name: string; sha1: string; bytes: Uint8Array }
  export interface StateRecord { version: number; coreBuild: string; patch: string; created: number; data: Uint8Array }
  export type Slot = 'quick' | 'auto'
  export async function extractRom(file: { name: string; bytes: Uint8Array }): Promise<RomRecord>  // zip이면 첫 .nes
  export async function sha1Hex(b: Uint8Array): Promise<string>
  export class Store {
    static open(name?: string): Promise<Store>
    getRom(): Promise<RomRecord | null>; putRom(r: RomRecord): Promise<void>
    getState(slot: Slot, coreBuild: string): Promise<{ ok: true; state: StateRecord } | { ok: false; reason: 'none' | 'old-version' }>
    putState(slot: Slot, s: StateRecord): Promise<void>
    getSettings(): Promise<Settings>; putSettings(s: Settings): Promise<void>
  }
  export interface Settings { speed: 1 | 2; sound: boolean }
  export async function requestPersist(): Promise<boolean>
  ```
  `patch`는 1단계에서 항상 `''`(2단계 능력치/베지터 설정용 자리). `coreBuild`는 `NESTOPIA_COMMIT` + glue 버전을 빌드 시 상수로 넣은 문자열.

- [ ] **Step 1: 실패하는 테스트** (`fake-indexeddb/auto`)
  - `.nes` 파일 → 그대로 RomRecord, `sha1` 소문자 16진수
  - `.nes` 두 개 든 zip → 첫 번째
  - **(Review Focus 1)** `.nes` 없는 zip → `"zip 안에 .nes 파일이 없습니다"` 예외
  - `putState('quick')` → `getState('quick', 같은 빌드)` 왕복, 바이트 동일
  - **(Review Focus 4)** 다른 `coreBuild`로 `getState` → `{ ok: false, reason: 'old-version' }`
  - **(Review Focus 5)** 빈 DB에서 `getRom()` → `null`, `getState` → `reason: 'none'`
  - `getSettings()` 기본값 `{ speed: 1, sound: true }`
- [ ] **Step 2:** 실행 → FAIL.
- [ ] **Step 3:** 구현. zip은 `fflate.unzipSync`, SHA-1은 `crypto.subtle.digest`. `coreBuild` 상수는 `vite.config.ts`의 `define: { __CORE_BUILD__: JSON.stringify(<core/NESTOPIA_COMMIT 내용> + '-glue1') }`로 넣고 `src/build-info.ts`에서 `export const CORE_BUILD: string = __CORE_BUILD__`로 내보낸다(테스트용 Vitest 설정에도 같은 define).
- [ ] **Step 4:** 실행 → PASS.
- [ ] **Step 5:** 커밋 `feat: ROM·세이브 저장소`.

---

### Task 6: 소리

**Files:**
- Create: `src/audio.ts`, `src/audio-worklet.ts`, `test/audio.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export function resample(input: Int16Array, inRate: number, outRate: number): Float32Array  // 스테레오 인터리브 → 스테레오 인터리브 -1..1, 선형 보간
  export class Ring { constructor(capacityFrames: number); push(f: Float32Array): void; pull(out: Float32Array): number; get size(): number }  // 넘치면 오래된 것 버림, 모자라면 0으로 채우고 실제 읽은 프레임 수 반환
  export class Audio { static create(): Promise<Audio>; resume(): Promise<void>; push(samples: Int16Array, inRate: number): void; setMuted(m: boolean): void }
  ```
  워클릿은 `port.onmessage`로 Float32Array 조각을 받아 자체 `Ring`(용량 약 0.25초)에 넣고 `process`에서 꺼낸다. SharedArrayBuffer는 쓰지 않는다(GitHub Pages에서 COOP/COEP 헤더 불가).

- [ ] **Step 1: 실패하는 테스트**
  - `resample` 44100→48000, 441프레임 입력 → 480프레임 ±1
  - 같은 비율 → 값 그대로(정규화만)
  - `Ring(4)`에 6프레임 push → size 4, pull하면 뒤쪽 4프레임
  - 빈 Ring pull → 0 반환, 출력 전부 0
- [ ] **Step 2:** 실행 → FAIL.
- [ ] **Step 3:** 구현.
- [ ] **Step 4:** 실행 → PASS.
- [ ] **Step 5:** 커밋 `feat: 소리 출력`.

---

### Task 7: 실행 루프 + 화면 + 앱 조립

**Files:**
- Create: `src/loop.ts`, `src/ui.ts`, `src/main.ts`, `index.html`, `test/loop.test.ts`

**Interfaces:**
- Consumes: Task 2 `Core`, Task 4 `Input`, Task 5 `Store`, Task 6 `Audio`.
- Produces:
  ```ts
  export function stepsDue(accMs: number, frameMs: number, maxSteps: number): { steps: number; rest: number }  // maxSteps 초과분은 버림(rest = 0)
  export function toRGBA(rgb: Int32Array, out: Uint8ClampedArray): void
  export class Loop { constructor(core: Core, input: Input, audio: Audio, canvas: HTMLCanvasElement, hooks: LoopHooks); start(): void; stop(): void; speed: 1 | 2 }
  export interface LoopHooks { onHotkey(h: Hotkey): void; onPadChange(c: 'connected' | 'disconnected'): void; onAutosave(): void }
  ```
  `MAX_CATCHUP = 4`. 2× 배속이면 스텝마다 `run`을 2번. 45초마다 `onAutosave`.

- [ ] **Step 1: 실패하는 테스트**
  - `stepsDue(33.4, 16.639, 4)` → `steps 2`, `rest`≈0.12
  - **(Review Focus 2)** `stepsDue(60000, 16.639, 4)` → `steps 4`, `rest 0`
  - `toRGBA([0xFF102030 | 0])` → `[0x10, 0x20, 0x30, 0xFF]`
- [ ] **Step 2:** 실행 → FAIL.
- [ ] **Step 3:** `loop.ts` 구현.
- [ ] **Step 4:** 실행 → PASS.
- [ ] **Step 5:** `ui.ts` + `main.ts` + `index.html`:
  - 시작: `Store.open` → `getRom()`이 null이면 **첫 실행 화면**("ROM 파일 넣기" 버튼 → `<input type=file accept=".nes,.zip">` → `extractRom` → SHA-1이 다르면 "다른 ROM입니다. 계속할까요?" → `putRom`). 홈 화면 앱이 아니면(`navigator.standalone !== true`) "홈 화면에 추가한 앱에서 ROM을 넣어 주세요" 안내를 함께 표시.
  - ROM이 있으면 `getState('auto')` → 있으면 "이어하기 / 처음부터", `old-version`이면 안내 문구 후 처음부터.
  - 첫 버튼 입력이나 터치에서 `audio.resume()`.
  - 단축키: save → `putState('quick')` + 알림 "저장했습니다", load → `getState('quick')` 결과에 따라 불러오기 또는 알림, speed → 1×/2× 토글 + 알림 + 설정 저장, menu → 일시정지 메뉴(이어하기, 빠른 저장, 빠른 불러오기, 배속, 소리, ROM 다시 넣기, 패드 확인 페이지 열기). 메뉴 안에서는 십자키 위/아래로 이동, A로 선택, B로 닫기.
  - `visibilitychange`로 숨겨지면 자동 저장 후 루프 정지, 보이면 재개.
  - 화면 배치: 세로면 캔버스를 화면 맨 위에 가로 폭 가득(비율 256:240, `image-rendering: pixelated`), 가로면 가운데. `requestPersist()` 호출.
- [ ] **Step 6:** PC 브라우저 수동 확인 — `npm run dev`, 키보드로 타이틀 → 게임 시작, F5/F9, Tab, Esc 메뉴, 새로고침 후 이어하기, 소리.
- [ ] **Step 7:** 커밋 `feat: 실행 루프와 앱 화면`.

---

### Task 8: 오프라인(PWA) + 배포 + 아이폰 확인

**Files:**
- Modify: `vite.config.ts`, `index.html`
- Create: `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/apple-touch-icon.png`, `docs/iphone-check.md`

**Interfaces:**
- Consumes: 전체 앱.

- [ ] **Step 1:** `vite-plugin-pwa` 설정 — `registerType: 'autoUpdate'`, workbox `globPatterns`에 `**/*.{js,css,html,wasm,png,webmanifest}`, `maximumFileSizeToCacheInBytes`를 wasm 크기 이상으로. manifest: `name: "격신 프리저 2"`, `display: "standalone"`, `orientation: "portrait"`, `start_url: "./"`. `index.html`에 `apple-mobile-web-app-capable`, `apple-touch-icon`.
- [ ] **Step 2:** 아이콘은 직접 그린 단순 도형+글자(게임 그림이나 캐릭터를 쓰지 않음).
- [ ] **Step 3:** `npm run build && npx vite preview` → PC 브라우저 개발자 도구에서 오프라인으로 바꾸고 새로고침해도 열리는지 확인.
- [ ] **Step 4:** 커밋 후 **사용자 확인을 받고** 푸시 → Actions 배포 완료 확인.
- [ ] **Step 5: 아이폰 실기 확인(사용자)** — `docs/iphone-check.md` 체크리스트: 홈 화면 추가 → ROM 넣기 → FlipPad 전 버튼 → 30분 플레이(소리 끊김·입력 지연) → L 저장/R 불러오기 → 앱을 완전히 닫았다 열어 이어하기 → 비행기 모드로 실행 → 플레이 중 FlipPad 뽑았다 꽂기.
- [ ] **Step 6:** 결과 기록, 문제는 고친 뒤 다시 확인. 커밋 `docs: 아이폰 실기 확인 결과`.
