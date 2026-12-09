# 격신프리저2 웹판 1단계 설계 — 아이폰 Safari + FlipPad로 한글 ROM 실행

작성일: 2026-12-09

## 1. 의도

사용자는 Windows 전용 "격신프리저HD 개정판"(DBZ2-HD.exe)을 **아이폰에 8BitDo FlipPad를 꽂고 집 밖에서도** 플레이하고 싶어 한다. HD판은 .NET 8 + MonoGame + SkiaSharp + `nestopia_libretro.dll`로 만들어진 Windows 프로그램이라 아이폰에서 직접 돌릴 수 없다. 원본 소스가 없어서 `DBZ2-HD.dll`을 디컴파일했다(`D:\격신프리저2\decompiled`, 약 21,000줄, 다시 빌드되는 것 확인).

전체 계획은 두 단계다.
- **1단계(이 문서)**: Safari에서 같은 Nestopia 코어로 **한글 ROM 원본 화면**을 돌리고, FlipPad로 조작하며, 세이브 스테이트로 저장한다. 홈 화면에 추가해 오프라인에서도 실행된다.
- **2단계(별도 설계)**: 디컴파일한 HD 로직(장면 인식 + HD 그림·대사 덧그리기)을 이 위에 옮긴다.

1단계는 그 자체로 "밖에서 한글판을 할 수 있는 앱"이어야 하고, 동시에 2단계 이식을 막지 않는 바탕이어야 한다.

## 2. 목표 / 비목표 / 실패 조건

### 목표
1. 아이폰 Safari(홈 화면 앱 모드 포함)에서 `[K-2]DragonBallZ2.nes`(SHA-1 `3DD3567BF4FFA3EC224DF746BBC6F37DBC3C1ECB`)가 실행된다.
2. FlipPad로 십자키, A, B, Start, Select가 동작하고, 저장/불러오기/배속 단축키가 있다.
3. 세이브 스테이트(수동 + 자동)가 Safari 저장소에 남아 앱을 껐다 켜도 이어서 할 수 있다.
4. 한 번 연 뒤에는 **비행기 모드에서도** 실행된다.
5. 웹 코어의 화면 출력이 HD판의 `nestopia_libretro.dll`과 **픽셀 단위로 같다**(아래 4.3 검증).
6. PC 브라우저(키보드)에서도 똑같이 동작해 개발과 검사를 PC에서 할 수 있다.

### 0번 관문: FlipPad가 Safari에 잡히는지 확인 (모든 작업보다 먼저)
- **FlipPad 사용은 필수 조건이다(사용자 결정).** 화면 터치 패드는 대안이 아니다.
- 사용자는 아이폰에서 **HD 그림과 다듬은 한국어 대사 둘 다**를 원한다. 둘 다 온전히 가능한 길은 웹앱뿐이다.
- 그래서 코어 빌드 전에, Gamepad API로 버튼 입력을 화면에 보여 주는 **패드 확인 페이지**만 GitHub Pages에 먼저 올려 아이폰 Safari(일반 탭 + 홈 화면 앱 모드)에서 확인한다. 이때 FlipPad의 실제 버튼 구성과 버튼 번호도 기록한다.
- **잡히면** 이 문서대로 진행한다.
- **안 잡히면** 웹앱 계획을 멈추고, FlipPad가 확실히 되는 iOS 네이티브 에뮬레이터(RetroArch) 기반으로 방향을 바꾼다: ① HD판 대사를 패미컴 글꼴·용량 한도 안에서 넣는 **ROM 패치** + ② HD판 그림을 재사용한 **Mesen HD 팩**(RetroArch Mesen 코어). 이 경우 HD 수준은 낮아지며, 별도 설계를 다시 한다.

### 비목표 (1단계에서 하지 않음)
- HD 그림, 다듬은 대사, 필살기 연출 등 HD 로직 일체 (2단계)
- 화면 터치 버튼(가상 패드) — FlipPad 필수라 대안으로도 쓰지 않음
- 다른 ROM 지원, 치트, 넷플레이, 되감기
- 게임 내 배터리 저장(한글 패치판은 게임 자체 저장이 안 됨 — readme 명시)

### 실패 조건 (동작해도 실패로 보는 것)
- **ROM이나 HD 자료가 공개 저장소나 공개 주소에 올라가는 것.** HD판 사용법에 외부 배포 금지가 명시되어 있다.
- 웹 코어의 RGB가 데스크톱 코어와 달라서 2단계 장면 인식(픽셀 해시 기반)이 깨지는 것.
- 소리가 끊기거나 입력이 눈에 띄게 늦어서 실기보다 불편한 것.
- 밖에서 앱을 열었는데 인터넷이 없다고 안 켜지는 것.

## 3. 제약

- **코어는 반드시 Nestopia libretro.** HD 로직이 Nestopia가 내는 정확한 RGB, `retro_serialize`/`retro_unserialize`(HD판 `Core.Shadow`가 미리 돌려 보기에 사용, 6곳), `retro_get_memory_data(2)`(RAM 2KB)에 의존한다. jsnes 등 다른 에뮬레이터는 쓰지 않는다.
- HD판 `Core.cs`의 코어 설정을 그대로 따른다.
  - 픽셀 형식: XRGB8888 (`RETRO_ENVIRONMENT_SET_PIXEL_FORMAT` = 1만 수락)
  - 코어 옵션: `nestopia_overscan*`로 시작하는 옵션만 값 `"0"`, 나머지 옵션은 NULL(코어 기본값)
  - 시스템/저장 디렉터리: `"."`, `RETRO_ENVIRONMENT_GET_VARIABLE_UPDATE`(17)는 false
  - 화면은 256×240만 허용, 다르면 오류
  - 입력: 포트 0, 장치 1(JOYPAD), `id == 256`(비트마스크 요청)이면 전체 비트, 아니면 `(buttons >> id) & 1`
- **호스팅은 GitHub Pages**(사용자 선택). 저장소에는 직접 만든 코드와 빌드된 코어(GPL v2, 소스 링크 명시)만 들어간다. ROM과 HD 자료는 `.gitignore`로 막고, 기기에서 사용자가 직접 넣는다.
- 아이폰 Safari 특성
  - 소리는 사용자 터치/버튼 입력 이후에만 켤 수 있다(AudioContext 잠금 해제).
  - 백그라운드로 가면 실행과 소리가 멈춘다. 이때 자동 저장한다.
  - 오프라인·홈 화면 앱은 HTTPS + 서비스 워커가 필요하다(GitHub Pages가 HTTPS 제공).
  - 저장소(IndexedDB)는 홈 화면 앱과 Safari 탭이 따로 쓴다. 사용자는 홈 화면 앱에서 ROM을 넣는다고 안내한다.
- FlipPad는 폰을 **세로로** 끼우는 구조다. 화면 배치는 세로 기준으로 짜고, 가로도 깨지지 않게만 한다.
- 개발 PC: Windows 10, .NET 8 SDK 있음. Emscripten SDK(emsdk)는 새로 설치해야 한다.

## 4. 접근 방식

### 4.1 검토한 방법
| 방법 | 내용 | 판단 |
|---|---|---|
| **libretro Nestopia를 Emscripten으로 직접 빌드 + 얇은 C 연결층** | 코어 소스를 고정 커밋으로 받아 wasm으로 빌드. C 연결층이 libretro 콜백을 받아 화면/소리/입력을 메모리 버퍼로 주고받음 | **채택.** HD판과 같은 코어·같은 API라서 2단계에서 `Core.cs`를 거의 1:1로 옮길 수 있음 |
| RetroArch 웹판/EmulatorJS의 미리 빌드된 Nestopia 코어 사용 | 빌드 없이 바로 사용 | 제외. RetroArch 프론트엔드에 감싸여 있어 `retro_run` 단위 제어, 세이브 스테이트 직접 호출, RAM 직접 읽기를 우리 방식대로 하기 어렵고 코어 버전도 통제가 안 됨 |
| jsnes 등 순수 JS 에뮬레이터 | 가장 간단 | 제외. RGB 팔레트와 타이밍이 Nestopia와 달라 2단계 장면 인식이 깨짐 |

호스팅 방법(사용자 결정): **A안 — 코드만 GitHub Pages, ROM/HD 자료는 기기에서 직접 넣기.** B안(Cloudflare Pages에 전부 올리고 Cloudflare Access로 잠금)은 저작물을 외부 서버에 올리게 되어 배포 금지와 부딪치고 설정이 무거워 제외했다.

### 4.2 구성

```
web/
  core/            Emscripten 빌드 스크립트, C 연결층(glue.c), 고정한 nestopia 커밋 정보
  public/          index.html, manifest, 아이콘, 서비스 워커, 빌드된 nestopia.wasm/js
  src/
    core.ts        HD판 Core.cs와 같은 모양의 JS 클래스
    loop.ts        60.0988Hz 고정 스텝 실행 루프
    audio.ts       AudioWorklet + 링버퍼
    input.ts       Gamepad API + 키보드 → NES 버튼 비트, 단축키
    storage.ts     IndexedDB: ROM, 세이브 스테이트, 설정
    ui.ts          첫 실행(ROM 넣기), 일시정지 메뉴, 화면 배치
  tools/parity/    데스크톱 DLL과 웹 코어 픽셀 비교 도구
```

#### core.ts — `Core.cs`와 같은 모양
2단계에서 디컴파일 코드를 옮길 때 그대로 맞물리도록 이름과 의미를 맞춘다.
- `rgb: Int32Array(61440)` — 256×240, 각 픽셀에 `0xFF000000` OR (HD판과 동일)
- `ram: Uint8Array(2048)`, `frameRam: Uint8Array(2048)` — `run` 직전 `ram`을 `frameRam`에 복사, `run` 후 코어 RAM을 `ram`에 복사
- `run(buttons)`, `save(): Uint8Array`, `load(state)`, `poke(addr, v)`, `shadow(state, prepare, after, run=true)` — `Core.Shadow`와 같은 동작(현재 상태 백업 → 소리 끄고 실행 → 복원)
- `onSound(samples)` — 오디오 콜백

#### glue.c
- libretro 콜백 6개를 C에서 구현하고 결과를 정적 버퍼에 둔다(화면 프레임, 소리 샘플 누적, 현재 버튼 값).
- JS에 내보내는 함수: `init(romPtr, len)`, `run(buttons)`, `frame_ptr()`, `audio_ptr()`/`audio_len()`, `ram_ptr()`, `state_size()`, `save_state(ptr)`, `load_state(ptr, len)`, `av_info` 조회.
- 환경 콜백은 3절의 HD판 설정을 그대로 구현한다.
- JS→C 함수 포인터 넘기기(addFunction)는 쓰지 않는다. 콜백이 모두 C 안에서 끝나야 빠르고 단순하다.

#### loop.ts
- `requestAnimationFrame`마다 경과 시간을 누적해 `av_info`의 fps(약 60.0988) 기준으로 필요한 만큼 `run`을 돌린다. 프레임이 많이 밀리면(예: 백그라운드 복귀) 최대 몇 프레임만 따라잡고 버린다.
- 배속: 1× / 2× 토글(HD판 `Tab`과 같은 개념). 2×에서는 프레임을 두 번 돌리고 소리는 HD판처럼 그대로 내보낸다(음높이 변화 허용 — HD판 사용법에도 명시).
- 화면: `rgb`를 256×240 캔버스에 `putImageData`, CSS로 정수배·`image-rendering: pixelated` 확대.

#### audio.ts
- 코어 출력 샘플레이트(`av_info`)를 AudioContext 샘플레이트로 선형 보간 변환, AudioWorklet의 링버퍼로 전달.
- 링버퍼가 비면 무음, 넘치면 오래된 샘플 버림. 목표 지연 약 50~80ms.
- 첫 버튼 입력이나 터치에서 `AudioContext.resume()`.

#### input.ts
- Gamepad API(`navigator.getGamepads()`)를 매 프레임 폴링. "standard" 매핑 기준으로 십자키/A/B/Start/Select를 libretro JOYPAD 비트(B=0, Y=1, SELECT=2, START=3, UP=4, DOWN=5, LEFT=6, RIGHT=7, A=8)로 변환.
- 키보드: HD판과 같은 배치(방향키, `Z`=A, `X`=B, `Enter`=Start, `Shift`=Select, `F5` 저장, `F9` 불러오기, `Tab` 배속).
- 패드 단축키 기본값(설정에서 바꿀 수 있게): L=빠른 저장, R=빠른 불러오기, L2 또는 R2=배속 토글, Select+Start 동시=일시정지 메뉴. **FlipPad의 실제 버튼 구성과 Safari에서의 버튼 번호는 첫 작업에서 확인한다**(4.4의 패드 확인 화면). 버튼이 모자라면 Select+버튼 조합으로 대체한다.
- 패드 연결/해제 시 화면에 짧게 알림.

#### storage.ts
- IndexedDB 하나에 `rom`, `states`, `settings` 저장소.
- ROM: 첫 실행 시 `<input type="file">`로 `.nes` 또는 `.zip`을 받는다(zip이면 안의 `.nes`를 꺼냄). SHA-1이 위 값과 다르면 "다른 ROM입니다, 계속할까요?"로 경고만 하고 막지는 않는다.
- 세이브 스테이트: 빠른 저장 슬롯 1개 + 자동 저장 1개. 자동 저장은 플레이 중 약 45초마다(HD판과 같음), 그리고 `visibilitychange`로 숨겨질 때.
- 앱 시작 시 자동 저장이 있으면 "이어하기 / 처음부터" 선택.
- `navigator.storage.persist()`를 요청해 iOS가 저장소를 지우지 않도록 한다.

#### ui.ts
- 세로: 위쪽에 게임 화면(가로 폭 맞춤 정수배 또는 폭 맞춤), 아래는 FlipPad가 가리는 영역이므로 비움. 가로: 가운데 정렬.
- 일시정지 메뉴: 이어하기, 빠른 저장/불러오기, 배속, 소리 켜기/끄기, ROM 다시 넣기, 패드 확인 화면.
- 글꼴은 시스템 글꼴. 꾸밈은 최소로 한다(1단계는 기능 우선).

#### PWA
- `manifest.webmanifest`(standalone, 세로 우선), 아이콘, `apple-mobile-web-app-capable`.
- 서비스 워커: 앱 파일(html/js/wasm) 전부를 버전 키로 캐시. 새 버전이 있으면 다음 실행 때 적용.

### 4.3 픽셀 일치 검증 (2단계를 위한 필수 검사)
- `tools/parity/desktop`: .NET 8 콘솔 프로그램. HD판 폴더의 `nestopia_libretro.dll`을 HD판 `Core.cs`와 같은 방식으로 불러, 정해진 입력 스크립트(예: 타이틀 → Start → 몇 초간 메뉴 이동 → 첫 전투)를 N프레임 돌리며 프레임마다 `rgb`와 `ram`의 해시를 기록.
- `tools/parity/web`: Node에서 같은 wasm을 불러 같은 입력 스크립트로 같은 기록을 만든다.
- 두 기록이 모든 프레임에서 같아야 한다. 다르면 nestopia 커밋을 바꿔 가며 맞는 버전을 찾는다(HD판 DLL에는 버전 정보가 없음). 팔레트 차이(코어 기본 팔레트)가 가장 유력한 원인이다.
- 세이브 스테이트 호환은 요구하지 않는다(PC 세이브를 폰으로 옮기는 기능은 비목표).
- "같다"의 기준: 같은 입력 스크립트에서 **모든 프레임의 `rgb`와 `ram` 해시가 둘 다 같음.**
- **이 검사는 1단계 출시 조건이 아니라 2단계 시작 조건이다.** 1단계 앱은 검사와 별개로 먼저 만들어 쓸 수 있다. 검사 도구는 코어 빌드 직후 만들어 일찍 돌린다(맞지 않으면 2단계 준비 시간이 필요하므로).
- 어떤 커밋으로도 맞지 않으면: ① HD판 DLL에서 팔레트 표를 뽑아 코어에 넣는다 ② 그래도 다르면 차이 나는 첫 프레임을 기준으로 원인을 좁혀 코어 소스를 고친다. 그래도 안 되면 2단계 설계에서 장면 인식 해시를 웹 코어 기준으로 다시 뽑는 방안을 검토한다.

### 4.4 검사
- 자동: input 매핑(패드 버튼 → 비트), ROM 해시 판별, zip 풀기, 세이브 스테이트 저장/복원 왕복, 픽셀 일치 검사.
- 수동(아이폰 실기): 홈 화면 추가 → ROM 넣기 → 패드 확인 화면에서 FlipPad 모든 버튼 확인 → 30분 플레이(소리 끊김, 입력 지연) → 앱 종료 후 이어하기 → 비행기 모드에서 실행.

## 5. 사용자가 정한 것
- 아이폰 + 8BitDo FlipPad, Safari 기반 웹앱으로 간다(앱스토어/Mac 없이).
- 원본 소스 대신 디컴파일 코드를 기반으로 한다.
- 집 밖에서도, 오프라인에서도 플레이할 수 있어야 한다.
- 호스팅은 A안: 코드만 GitHub Pages, ROM/HD 자료는 기기에서 직접 넣는다.
- 1단계는 HD 없이 원본 화면 실행 + FlipPad 조작까지.
- FlipPad 사용은 필수다. 터치 패드는 대안이 아니다.
- 아이폰에서 HD 그림과 다듬은 대사 둘 다 원한다.

## 6. 내가(설계자) 정한 것 — 사용자가 고칠 수 있음
- 코어를 직접 Emscripten으로 빌드하고 C 연결층을 둔다(4.1 이유).
- 언어는 TypeScript, 번들러는 Vite(빌드 결과가 정적 파일이라 GitHub Pages에 맞음).
- 단축키 기본값(4.2 input.ts), 자동 저장 주기 45초, 빠른 저장 슬롯 1개.
- 2× 배속에서 음높이가 바뀌는 것을 허용(HD판과 같음).
- 다른 ROM은 경고만 하고 막지 않는다.
- **ROM은 원본 바이트 그대로 코어에 넣는다.** HD판은 코어에 넘기기 전에 `Stats.Apply`(F2 시작 능력치 편집)와 `Stats.FreeVegeta`(F7 베지터 직접 조종)를 적용하지만, 둘 다 기본값에서는 ROM을 바꾸지 않는다(능력치 기본값 = 원작 값, 베지터 옵션 기본 꺼짐). 두 기능은 2단계에서 옮긴다. 다만 세이브 스테이트 레코드에 "적용한 ROM 패치 설정" 칸을 미리 두어 2단계에서 설정별 세이브를 나눌 수 있게 한다.
- **공개 저장소에 올라가는 것은 코드뿐이다.** HD판 사용법에 "Nestopia와 실행기 코드에는 GNU GPL v2가 적용"된다고 명시되어 있으므로, 디컴파일한 로직을 옮긴 코드(2단계)도 GPL v2로 공개 저장소에 둘 수 있다. 외부 배포 금지 대상인 ROM, `Assets/`의 그림·`text.tsv`·`.bin` 자료는 저장소에 넣지 않고 기기에서 직접 넣는다. 저장소 라이선스는 GPL v2로 한다.

## 7. 빌더에게 맡기는 것
- nestopia 고정 커밋 선택(픽셀 일치 검사를 통과하는 것)
- Emscripten 빌드 옵션(메모리 크기, 최적화 수준, SIMD 여부)
- 오디오 링버퍼 크기와 보간 방식 세부
- 일시정지 메뉴와 첫 실행 화면의 구체적 모양
- GitHub 저장소 이름. 실제 공개(푸시, Pages 켜기)는 **사용자 확인 후** 한다.
