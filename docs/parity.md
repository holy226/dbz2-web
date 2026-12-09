# 픽셀 일치 검사 결과

확인일: 2026-12-09

| 항목 | 값 |
|---|---|
| 웹 코어 | libretro/nestopia `d613c2c38f6d30aea69394f62d26a45a8a0932dc`, Emscripten 빌드 (`core/build.mjs`) |
| 데스크톱 코어 | HD판 `nestopia_libretro.dll` (P/Invoke, `Core.cs`와 같은 설정) |
| ROM | 한글판 SHA-1 `3DD3567BF4FFA3EC224DF746BBC6F37DBC3C1ECB` |
| 입력 | `tools/parity/script.json` (3,688프레임, 대기·Start·A·B·방향 섞음) |
| 결과 | **일치: 3,688프레임** (rgb·ram 해시 모두) |
| 화면 변화 | 서로 다른 rgb 해시 681종, ram 해시 3,688종 |

→ 2단계(HD 덧그리기 이식) 시작 조건을 만족한다.

## 다시 돌리는 법

```
dotnet build tools/parity/desktop -c Release -o local/parity-bin
local/parity-bin/Parity.exe "../격신프리저HD 개정판/nestopia_libretro.dll" local/rom.nes tools/parity/script.json local/desktop.csv
node tools/parity/web/run.mjs local/rom.nes tools/parity/script.json local/web.csv
node tools/parity/compare.mjs local/desktop.csv local/web.csv
```
