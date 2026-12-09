# 격신 프리저 2 웹판

패미컴 「드래곤볼 Z II 격신 프리저!!」 한글판을 아이폰 Safari(8BitDo FlipPad)에서 플레이하기 위한 개인용 웹앱입니다.

- **ROM과 그림 자료는 이 저장소에 없습니다.** 기기에서 직접 넣어야 합니다.
- 에뮬레이터 코어: [libretro/nestopia](https://github.com/libretro/nestopia) (GPL v2). 사용한 커밋은 `core/NESTOPIA_COMMIT`(현재 `d613c2c38f6d30aea69394f62d26a45a8a0932dc`)에 있습니다. 소스: https://github.com/libretro/nestopia/tree/d613c2c38f6d30aea69394f62d26a45a8a0932dc
- 라이선스: GPL v2 (`LICENSE`)

## 개발

```
npm install
npm run dev
npm test
```

## 코어 다시 빌드

emsdk를 `../tools/emsdk`에 설치(`emsdk install latest`, `emsdk activate latest`)한 뒤:

```
node core/build.mjs
```

`core/glue.c`(연결층)와 Nestopia를 컴파일해 `public/core/nestopia.js`, `nestopia.wasm`을 만듭니다.
