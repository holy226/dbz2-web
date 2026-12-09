// 앱 조립: 저장소 → ROM → 코어 → 이어하기 → 실행 루프.
import { createCore, type Core } from './core';
import { Input, type Hotkey } from './input';
import { Audio } from './audio';
import { Loop } from './loop';
import { CORE_BUILD } from './build-info';
import { extractRom, KOREAN_ROM_SHA1, requestPersist, Store, STATE_VERSION, type Settings, type Slot } from './storage';
import { choose, pickRom, tapToStart, toast } from './ui';

const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  || matchMedia('(display-mode: standalone)').matches;

const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'F5', 'F9', 'Enter', 'Escape']);

async function ensureRom(store: Store, input: Input, message?: string) {
  for (;;) {
    let rom;
    try {
      rom = await extractRom(await pickRom(standalone, message));
    } catch (e) {
      message = (e as Error).message;
      continue;
    }
    if (rom.sha1 !== KOREAN_ROM_SHA1) {
      const c = await choose(input, '다른 ROM입니다. 계속할까요?', ['계속', '다시 고르기'],
        { note: `${rom.name} 은(는) 이 앱이 기대하는 한글판과 다릅니다.` });
      if (c !== 0) continue;
    }
    await store.putRom(rom);
    return rom;
  }
}

async function main() {
  const store = await Store.open();
  void requestPersist();
  const input = new Input();
  window.addEventListener('keydown', (e) => {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    input.keyDown(e.code);
  });
  window.addEventListener('keyup', (e) => input.keyUp(e.code));
  window.addEventListener('blur', () => ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyZ', 'KeyX', 'Enter', 'ShiftLeft', 'ShiftRight']
    .forEach((k) => input.keyUp(k)));

  const audio = await Audio.create();
  const resume = () => void audio.resume();
  window.addEventListener('pointerdown', resume);
  window.addEventListener('keydown', resume);

  const rom = (await store.getRom()) ?? (await ensureRom(store, input));
  let core: Core;
  try {
    core = await createCore(rom.bytes);
  } catch (e) {
    await ensureRom(store, input, (e as Error).message);
    return location.reload();
  }

  const settings: Settings = await store.getSettings();
  audio.setMuted(!settings.sound);

  const record = () => ({ version: STATE_VERSION, coreBuild: CORE_BUILD, patch: '', created: Date.now(), data: core.save() });
  const saveTo = (slot: Slot) => store.putState(slot, record());

  const auto = await store.getState('auto', CORE_BUILD);
  if (auto.ok) {
    const c = await choose(input, '격신 프리저 2', ['이어하기', '처음부터'],
      { note: `마지막 자동 저장: ${new Date(auto.state.created).toLocaleString('ko-KR')}` });
    if (c === 0) core.load(auto.state.data);
  } else if (auto.reason === 'old-version') {
    await choose(input, '이전 버전 저장이라 불러올 수 없습니다', ['처음부터 시작']);
  }

  if (audio.state !== 'running') await tapToStart();
  await audio.resume();

  let inMenu = false;
  const quickSave = async () => { await saveTo('quick'); toast('저장했습니다'); };
  const quickLoad = async () => {
    const r = await store.getState('quick', CORE_BUILD);
    if (r.ok) { core.load(r.state.data); loop.draw(); toast('불러왔습니다'); }
    else toast(r.reason === 'none' ? '빠른 저장이 없습니다' : '이전 버전 저장이라 불러올 수 없습니다');
  };
  const toggleSpeed = async () => {
    loop.speed = settings.speed = settings.speed === 1 ? 2 : 1;
    await store.putSettings(settings);
    toast(`배속 ${settings.speed}×`);
  };
  const toggleSound = async () => {
    settings.sound = !settings.sound;
    audio.setMuted(!settings.sound);
    await store.putSettings(settings);
    toast(settings.sound ? '소리 켬' : '소리 끔');
  };

  const menu = async () => {
    inMenu = true;
    loop.stop();
    for (;;) {
      const c = await choose(input, '일시정지', [
        '이어하기', '빠른 저장', '빠른 불러오기',
        `배속: ${settings.speed}×`, `소리: ${settings.sound ? '켬' : '끔'}`,
        'ROM 다시 넣기', '패드 확인 페이지',
      ], { cancel: true });
      if (c === 1) await quickSave();
      else if (c === 2) await quickLoad();
      else if (c === 3) { await toggleSpeed(); continue; }
      else if (c === 4) { await toggleSound(); continue; }
      else if (c === 5) {
        await saveTo('auto');
        await ensureRom(store, input);
        return location.reload();
      } else if (c === 6) {
        await saveTo('auto');
        location.href = './pad.html';
        return;
      }
      break;
    }
    inMenu = false;
    if (!document.hidden) loop.start();
  };

  const loop = new Loop(core, input, audio, document.getElementById('screen') as HTMLCanvasElement, {
    onHotkey(h: Hotkey) {
      if (h === 'save') void quickSave();
      else if (h === 'load') void quickLoad();
      else if (h === 'speed') void toggleSpeed();
      else if (h === 'menu') void menu();
    },
    onPadChange(c) { toast(c === 'connected' ? '패드가 연결됐습니다' : '패드 연결이 끊겼습니다', 3000); },
    onAutosave() { void saveTo('auto'); },
  });
  loop.speed = settings.speed;

  const hide = () => {
    if (!loop.running) return;
    loop.stop();
    void saveTo('auto');
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hide();
    else if (!inMenu) loop.start();
  });
  window.addEventListener('pagehide', hide);

  loop.draw();
  loop.start();
}

main().catch((e) => {
  console.error(e);
  toast('오류: ' + (e as Error).message, 10000);
});
