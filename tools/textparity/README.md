# 글자 일치 시험

HD판 C# 글자 코드(`Hangul.cs`, `Caption.cs`, `Pret.cs`, `Dialogue.cs`)와 웹 이식본(`src/text/`)이 같은 게임 화면에서 같은 결과를 내는지 프레임마다 비교합니다.

**`local/` 아래 결과물(ROM, `text.tsv`, 기준 결과)은 비공개입니다. 저장소에 넣지 마세요.**

## 기준 결과 만들기 (Windows, .NET 8)

준비물:
- `local/rom.nes`: 한글판 ROM
- HD판 폴더 (`nestopia_libretro.dll`, `Assets/`)
- `../decompiled/`: HD판 디컴파일 코드. 위치가 다르면 `-p:DecompiledDir=...`로 지정합니다.

```bash
HD="D:/격신프리저2/격신프리저HD 개정판"
for i in 1 2 3; do node tools/textparity/mash.mjs 20000 $i local/textparity/m$i.script.json; done
dotnet build -c Release tools/textparity/desktop -p:HdAssets="$HD/Assets"
for i in 1 2 3; do
  tools/textparity/desktop/bin/Release/net8.0/TextParity.exe "$HD/nestopia_libretro.dll" local/rom.nes \
    local/textparity/m$i.script.json local/textparity/m$i.expected.jsonl
done
cp "$HD/Assets/text.tsv" local/text.tsv
```

## 비교

```bash
npx vitest run test/text/parity.test.ts
```

`local/`에 파일이 없으면 이 시험은 건너뜁니다.

JSONL 한 줄이 한 프레임입니다.

| 키 | 내용 |
|---|---|
| `t` | 대사 출력 중 여부 |
| `r` | `Hangul.Read` 결과 |
| `m` | 대화창 문장 |
| `a` | 대화창 영역 |
| `p` | `progress`의 float 비트 |
| `s` | 보이는 글자 수 |
| `c`, `cx`, `cy` | 선택지 수와 좌표 |
