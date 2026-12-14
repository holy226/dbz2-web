// 앱 조립: 저장소 → ROM → 코어 → 이어하기 → 실행 루프.
import { createCore, type Core } from './core';
import { patchTiles } from './rompatch';
import { Input, type Hotkey } from './input';
import { Audio } from './audio';
import { Loop } from './loop';
import { CORE_BUILD } from './build-info';
import { extractRom, KOREAN_ROM_SHA1, requestPersist, Store, STATE_VERSION, type Settings, type Slot } from './storage';
import { choose, pickFile, pickRom, tapToStart, toast } from './ui';
import { applyTextMode, loadFont, TextOverlay } from './text/overlay';
import { importTsv } from './text/tsv';
import { Awaken, AWAKEN_NAME, extractAwaken } from './hd/awaken';
import { extractGold, GOLD_NAME, loadSuperFace } from './hd/super';
import { shouldShow, VirtualPad } from './vpad';
import { SLOTS, slotLabel } from './slots';
import { SramKeeper, sramIn } from './sram';
import { CLOUD_URL, CloudSync } from './cloud';
import { checkUpdate, watchUpdate } from './update';
import { backupName, collectBackup, packBackup, restoreBackup, unpackBackup, type BackupData } from './backup';

const VPAD_LABEL = { auto: '자동', on: '항상', off: '끄기' } as const;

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

declare const __BUILD_TIME__: string;
let started = false; // 게임이 돌기 시작했는가
let updateReady = false; // 새 판을 받아 두었는가

/** 새 판이 들어오면: 게임 전이면 바로 다시 열고, 게임 중이면 다음 메뉴·복귀 때 자동 저장 뒤 다시 연다. */
if ('serviceWorker' in navigator) {
  watchUpdate(navigator.serviceWorker, () => {
    if (!started) return location.reload();
    updateReady = true;
    toast('새 판을 받았습니다. 메뉴를 열면 저장하고 바꿉니다', 4000);
  });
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
    core = await createCore(patchTiles(rom.bytes));
  } catch (e) {
    await ensureRom(store, input, (e as Error).message);
    return location.reload();
  }

  const settings: Settings = await store.getSettings();
  audio.setMuted(!settings.sound);

  /** 저장용 상태. 실행 루프가 생기면 배속 음악을 고려한 저장으로 바뀐다. */
  let snapshot = () => core.save();
  const record = () => ({
    version: STATE_VERSION, coreBuild: CORE_BUILD, romSha1: rom.sha1, patch: '', created: Date.now(), data: snapshot(),
  });
  /** 저장. 실패하면 알리고 false. */
  let cloud: CloudSync | null = null; // 아래에서 만든다
  let cloudFailed = false;
  let cloudLast = 0;
  const pushCloud = () => {
    if (!cloud) return;
    void cloud.push().then((r) => {
      if (r === 'ok') { cloudFailed = false; cloudLast = Date.now(); }
      if (r === 'fail' && !cloudFailed) toast('서버에 올리지 못했습니다. 다음 저장 때 다시 올립니다.', 4000);
      if (r === 'fail') cloudFailed = true;
    });
  };
  const saveTo = async (slot: Slot): Promise<boolean> => {
    try {
      await store.putState(slot, record());
      pushCloud();
      return true;
    } catch (e) {
      toast('저장 실패: ' + (e as Error).message, 4000);
      return false;
    }
  };
  const reasonText = (r: 'none' | 'old-version' | 'other-rom') =>
    r === 'none' ? '저장이 없습니다' : r === 'other-rom' ? '다른 ROM의 저장이라 불러올 수 없습니다' : '이전 버전 저장이라 불러올 수 없습니다';

  const auto = await store.getState('auto', CORE_BUILD, rom.sha1);
  // 게임 안 저장 기록(카트리지 저장 칩). 아직 따로 보관한 적이 없으면 자동 저장 상태 안의 기록을 꺼내 쓴다.
  let storedSram = await store.getSram(rom.sha1).catch(() => null);
  if (!storedSram && auto.ok) {
    try {
      core.load(auto.state.data);
      storedSram = core.readSram();
      core.reset();
      if (storedSram.length > 0) await store.putSram(rom.sha1, storedSram);
    } catch { /* 못 꺼내면 빈 칩 */ }
  }
  const sram = new SramKeeper(core, storedSram, (b) => store.putSram(rom.sha1, b));
  let sramFailed = false;
  cloud = new CloudSync(CLOUD_URL, await store.getCloudKey().catch(() => null),
    async () => packBackup(await collectBackup(store, rom.sha1)));
  const keepSram = () => sram.check().then((changed) => { sramFailed = false; if (changed) pushCloud(); }, (e) => {
    if (!sramFailed) toast('게임 저장 기록 보관 실패: ' + (e as Error).message, 4000);
    sramFailed = true;
  });
  setInterval(() => void keepSram(), 2000);
  if (auto.ok) {
    const c = await choose(input, '격신 프리저 2', ['이어하기', '처음부터'],
      { note: `마지막 자동 저장: ${new Date(auto.state.created).toLocaleString('ko-KR')}`, close: false });
    if (c === 0) {
      try { core.load(auto.state.data); sram.restore(); } catch (e) { toast((e as Error).message + ' — 처음부터 시작합니다', 4000); }
    }
  } else if (auto.reason !== 'none') {
    await choose(input, reasonText(auto.reason), ['처음부터 시작']);
  }

  if (audio.state !== 'running') await tapToStart();
  await audio.resume();

  let inMenu = false;
  const quickSave = async () => { if (await saveTo('quick')) toast('1번에 저장했습니다'); };
  /** 불러오기. 성공하면 true. */
  const loadFrom = async (slot: Slot, done = '불러왔습니다'): Promise<boolean> => {
    try {
      const r = await store.getState(slot, CORE_BUILD, rom.sha1);
      if (r.ok) { core.load(r.state.data); loop.resetTune(); sram.restore(); textOverlay.reset(); loop.draw(); toast(done); return true; }
      toast(reasonText(r.reason));
    } catch (e) {
      toast('불러오기 실패: ' + (e as Error).message, 4000);
    }
    return false;
  };
  const quickLoad = () => loadFrom('quick', '1번을 불러왔습니다');
  /** 칸마다 저장 시각. 없거나 못 쓰는 칸은 null. */
  const slotTimes = () => Promise.all(SLOTS.map(async (s) => {
    const r = await store.getState(s, CORE_BUILD, rom.sha1).catch(() => null);
    return r?.ok ? r.state.created : null;
  }));
  const saveMenu = async () => {
    const times = await slotTimes();
    const c = await choose(input, '저장하기', times.map((t, i) => slotLabel(i, t)),
      { cancel: true, note: 'L 버튼 빠른 저장은 1번 칸에 저장합니다.' });
    if (c < 0) return false;
    if (times[c] !== null) {
      const ok = await choose(input, `${c + 1}번 칸에 덮어쓸까요?`, ['덮어쓰기', '취소'], { cancel: true });
      if (ok !== 0) return false;
    }
    if (await saveTo(SLOTS[c])) toast(`${c + 1}번에 저장했습니다`);
    return true;
  };
  const loadMenu = async () => {
    const times = await slotTimes();
    const before = await store.getState('reset', CORE_BUILD, rom.sha1).catch(() => null);
    const items = times.map((t, i) => slotLabel(i, t));
    if (before?.ok) items.push('처음으로 가기 직전 상태');
    items.push('게임 안 저장 기록 찾기');
    const c = await choose(input, '불러오기', items, { cancel: true, note: 'R 버튼 빠른 불러오기는 1번 칸을 불러옵니다.' });
    if (c < 0) return false;
    if (c === items.length - 1) return findGameSaves();
    if (c >= SLOTS.length) return loadFrom('reset');
    if (times[c] === null) { toast(`${c + 1}번 칸은 비어 있습니다`); return false; }
    return loadFrom(SLOTS[c], `${c + 1}번을 불러왔습니다`);
  };
  /** 앱의 모든 저장 칸 안에 든 게임 안 저장 기록을 찾아 되살린다. */
  const findGameSaves = async (): Promise<boolean> => {
    const when = (t: number) => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const names: [Slot, string][] = [['auto', '자동 저장'], ['quick', '1번 칸'], ['slot2', '2번 칸'], ['slot3', '3번 칸'], ['reset', '처음으로 가기 직전']];
    const found: { label: string; data: Uint8Array }[] = [];
    for (const [slot, name] of names) {
      const r = await store.getState(slot, CORE_BUILD, rom.sha1).catch(() => null);
      if (!r?.ok) continue;
      const data = sramIn(core, r.state.data);
      if (data) found.push({ label: `${name} · ${when(r.state.created)}`, data });
    }
    const backup = await store.getSram(rom.sha1, 'backup').catch(() => null);
    if (backup?.some((v) => v !== 0)) found.push({ label: '되살리기 전에 쓰던 기록', data: backup });
    const current = core.readSram();
    if (found.length === 0) {
      await choose(input, '찾지 못했습니다', ['확인'], { note: '앱의 어느 저장 칸에도 게임 안 저장 기록이 들어 있지 않습니다.' });
      return false;
    }
    const c = await choose(input, '어느 칸의 기록을 되살릴까요?', found.map((f) => f.label), {
      cancel: true,
      note: '그 칸을 저장할 때 들어 있던 게임 안 저장 기록(1번·2번)을 되살립니다. 지금 기록은 백업해 둡니다. 되살린 뒤 「처음으로 (리셋)」을 하고 타이틀에서 「게임 시작」을 누르면 불러올 수 있습니다.',
    });
    if (c < 0) return false;
    try {
      if (current.some((v) => v !== 0)) await store.putSram(rom.sha1, current, 'backup');
      await sram.replace(found[c].data);
      toast('되살렸습니다. 처음으로 돌아가 「게임 시작」을 누르세요', 5000);
      return true;
    } catch (e) {
      toast('되살리기 실패: ' + (e as Error).message, 4000);
      return false;
    }
  };
  const when = (t: number) => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const SLOT_NAMES: Record<Slot, string> = { auto: '자동 저장', quick: '1번 칸', slot2: '2번 칸', slot3: '3번 칸', reset: '처음으로 가기 직전' };
  const describeBackup = (d: BackupData) => [
    ...(Object.entries(d.states) as [Slot, { created: number }][]).map(([slot, s]) => `${SLOT_NAMES[slot]} ${when(s.created)}`),
    `게임 안 저장 기록: ${d.sram?.some((v) => v !== 0) ? '있음' : '없음'}`,
  ].join(' · ');
  const exportBackup = async (): Promise<boolean> => {
    await saveTo('auto');
    await keepSram();
    const data = await collectBackup(store, rom.sha1);
    const name = backupName(new Date());
    const bytes = packBackup(data);
    const file = new File([bytes as BlobPart], name, { type: 'application/zip' });
    const c = await choose(input, '백업 파일이 준비됐습니다', ['공유 / 저장하기', '취소'],
      { cancel: true, note: `${name} (${Math.ceil(bytes.length / 1024)}KB) — ${describeBackup(data)}` });
    if (c !== 0) return false;
    // 아이폰은 버튼을 누른 직후에만 공유 창을 열 수 있어서 기다리는 일 없이 바로 부른다.
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return true; } catch (e) {
        if ((e as Error).name === 'AbortError') return false;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return true;
  };
  const importBackup = async (): Promise<boolean> => {
    const f = await pickFile({ title: '백업 파일 불러오기', text: '「기록 백업 파일 만들기」로 만든 .zip 파일을 고르세요.', accept: '.zip,application/zip', button: '파일 고르기' });
    if (!f) return false;
    let d: BackupData;
    try { d = unpackBackup(f.bytes); } catch (e) { toast((e as Error).message, 4000); return false; }
    return applyBackup(d);
  };
  /** 백업 내용으로 저장 칸과 게임 안 저장을 바꾸고 앱을 다시 연다. */
  const applyBackup = async (d: BackupData): Promise<boolean> => {
    if (d.romSha1 !== rom.sha1) { toast('다른 ROM의 백업이라 불러올 수 없습니다', 4000); return false; }
    const c = await choose(input, '이 백업으로 바꿀까요?', ['바꾸기', '취소'],
      { cancel: true, note: `${describeBackup(d)}. 파일에 든 칸과 게임 안 저장 기록이 지금 것을 대신합니다. 바꾼 뒤 앱을 다시 엽니다.` });
    if (c !== 0) return false;
    try {
      await restoreBackup(store, d);
    } catch (e) {
      toast('불러오기 실패: ' + (e as Error).message, 4000);
      return false;
    }
    savedOnHide = true; // 다시 열 때 지금 상태로 자동 저장을 덮어쓰지 않게
    location.reload();
    return true;
  };
  const cloudLabel = () => `저장 서버: ${!cloud?.key ? '연결 안 됨' : cloudFailed ? '올리기 실패' : '연결됨'}`;
  const cloudMenu = async () => {
    const note = !cloud?.key ? '키를 넣으면 저장할 때마다 서버에 올라가고, 올린 기록은 모두 이력으로 남습니다.'
      : cloudLast ? `마지막으로 올린 시각: ${when(cloudLast)}` : '이번에 앱을 연 뒤로 아직 올리지 않았습니다.';
    const c = await choose(input, '저장 서버', [cloud?.key ? '키 바꾸기' : '키 넣기', '지금 올리기', '서버에서 불러오기'], { cancel: true, note });
    if (c === 0) {
      const k = prompt('저장 서버 키를 붙여 넣으세요')?.trim();
      if (!k || !cloud) return;
      await store.putCloudKey(k);
      cloud.key = k;
      cloudFailed = false;
      void syncTsv();
      void syncAssets();
      // 게임 안 저장이 없는 새 기기(예: 홈 화면 앱)면 빈 기록을 올리지 않고 서버 기록부터 고르게 한다.
      const has = (await store.getSram(rom.sha1).catch(() => null))?.some((v) => v !== 0);
      if (!has) {
        toast('연결됐습니다. 서버 기록을 찾는 중…', 3000);
        await pullCloud();
        return;
      }
      await saveTo('auto');
      const r = await cloud.push();
      toast(r === 'ok' ? '연결됐습니다. 지금 기록을 올렸습니다.' : '올리지 못했습니다. 키를 확인해 주세요.', 4000);
    } else if (c === 1 && cloud) {
      await saveTo('auto');
      const r = await cloud.push();
      toast(r === 'ok' ? '올렸습니다' : r === 'off' ? '먼저 키를 넣어 주세요' : '올리지 못했습니다', 3000);
    } else if (c === 2) {
      await pullCloud();
    }
  };
  /** 서버 이력에서 골라 불러온다. 최신 것부터 몇 개만 받아 본다. */
  const pullCloud = async (): Promise<boolean> => {
    if (!cloud?.key) { toast('먼저 키를 넣어 주세요', 3000); return false; }
    const found: { label: string; d: BackupData }[] = [];
    try {
      const list = await cloud.list();
      for (const e of list.slice(0, 12)) {
        let d: BackupData;
        try { d = unpackBackup(await cloud.download(e.name)); } catch { continue; }
        if (d.romSha1 !== rom.sha1) continue;
        const has = d.sram?.some((v) => v !== 0);
        found.push({ label: `${when(e.time.getTime())} 올림 · 게임 안 저장 ${has ? '있음' : '없음'}`, d });
        if (found.length >= 6) break;
      }
    } catch (e) {
      toast((e as Error).message, 4000);
      return false;
    }
    if (found.length === 0) { toast('불러올 서버 기록이 없습니다', 3000); return false; }
    const c = await choose(input, '어느 기록을 불러올까요?', found.map((f) => f.label),
      { cancel: true, note: '서버에 올라간 시각입니다. 맨 위가 가장 최근입니다. 고른 뒤 내용을 한 번 더 보여 드립니다.' });
    if (c < 0) return false;
    return applyBackup(found[c].d);
  };
  const backupMenu = async (): Promise<boolean> => {
    const c = await choose(input, '기록 백업', ['백업 파일 만들기', '백업 파일 불러오기'],
      { cancel: true, note: '저장 칸 전부와 게임 안 저장 기록을 파일 하나로 꺼내거나 다시 넣습니다. ROM은 들어가지 않습니다.' });
    if (c === 0) return exportBackup();
    if (c === 1) return importBackup();
    return false;
  };
  const resetGame = async () => {
    const c = await choose(input, '처음으로 돌아갈까요?', ['처음으로', '취소'],
      { cancel: true, note: '게임을 다시 켠 것처럼 타이틀부터 시작합니다. 게임 안에서 저장한 기록은 그대로 남습니다. 지금 상태는 「불러오기」에 「처음으로 가기 직전 상태」로 남겨 둡니다.' });
    if (c !== 0) return false;
    if (!(await saveTo('reset'))) return false;
    core.reset();
    loop.resetTune();
    textOverlay.reset();
    loop.draw();
    toast('처음으로 돌아갔습니다');
    return true;
  };
  const toggleSpeed = async () => {
    loop.speed = settings.speed = settings.speed === 1 ? 2 : 1;
    await store.putSettings(settings).catch(() => {});
    toast(`배속 ${settings.speed}×`);
  };
  let fontOk = false;
  const toggleText = async () => {
    if (!fontOk) { toast('글꼴을 불러오지 못했습니다', 3000); return; }
    settings.text = settings.text === 'hd' ? 'original' : 'hd';
    textOverlay.mode = settings.text;
    applyTextMode(screen, settings.text);
    await store.putSettings(settings).catch(() => {});
    loop.draw();
    toast(settings.text === 'hd' ? '글자: 고화질' : '글자: 원본');
  };
  /** 대사 파일을 서버와 맞춘다. 이 기기에 없으면 서버에서 받고, 있으면 서버에 없을 때 올린다. */
  const syncTsv = async (upload = false) => {
    if (!cloud?.key) return;
    try {
      const local = await store.getTsv().catch(() => null);
      if (local && upload) { await cloud.putTsv(local); return; }
      const remote = await cloud.getTsv();
      if (!local && remote) {
        await store.putTsv(remote);
        textOverlay.setTsv(remote);
        loop.draw();
        toast('대사 파일을 서버에서 받았습니다');
      } else if (local && !remote) {
        await cloud.putTsv(local);
      }
    } catch { /* 오프라인이면 다음에 연다 */ }
  };
  /** 웹 추가: 손오공 초사이어인 외형(HD판 Variant). 그림이 있고 켜져 있을 때만 초상화를 바꾼다. */
  let goldFace: ImageBitmap | null = null;
  const applySuper = () => { textOverlay.superFace = settings.super ? goldFace : null; loop.draw(); };
  const useGold = async (png: Uint8Array | null) => { goldFace = png ? await loadSuperFace(png) : null; applySuper(); };
  /** 그림을 처음 받으면 외형을 켠다(각성 장면을 이미 지나간 판도 따로 켤 필요 없게). 메뉴에서 끌 수 있다. */
  const freshGold = async (png: Uint8Array) => {
    settings.super = true;
    await store.putSettings(settings).catch(() => {});
    await useGold(png);
  };
  /** 웹 추가: HD판 각성 영상. 있으면 프리저전에서 크리링이 쓰러질 때 틀고, 초사이어인 외형을 켠다. */
  const useAwaken = (bin: Uint8Array | null) => {
    loop.awaken = bin ? new Awaken(bin, () => {
      settings.super = true;
      void store.putSettings(settings).catch(() => {});
      textOverlay.superFace = goldFace;
    }) : null;
  };
  const ASSET_KINDS = [
    { name: AWAKEN_NAME, ok: (b: Uint8Array) => !!extractAwaken({ name: AWAKEN_NAME, bytes: b }), use: (b: Uint8Array) => useAwaken(b), label: '각성 영상' },
    { name: GOLD_NAME, ok: (b: Uint8Array) => !!extractGold({ name: GOLD_NAME, bytes: b }), use: (b: Uint8Array) => void freshGold(b), label: '초사이어인 그림' },
  ];
  /** HD판 자료를 서버와 맞춘다(대사 파일과 같은 방식). */
  const syncAssets = async (upload: string[] = []) => {
    if (!cloud?.key) return;
    for (const a of ASSET_KINDS) {
      try {
        const local = await store.getAsset(a.name).catch(() => null);
        if (local && upload.includes(a.name)) { await cloud.putAsset(a.name, local); continue; }
        const remote = await cloud.getAsset(a.name);
        if (!local && remote && a.ok(remote)) {
          await store.putAsset(a.name, remote);
          a.use(remote);
          toast(a.label + '을 서버에서 받았습니다');
        } else if (local && !remote) {
          await cloud.putAsset(a.name, local);
        }
      } catch { /* 오프라인이면 다음에 연다 */ }
    }
  };
  const toggleSuper = async () => {
    if (!goldFace) { toast('HD판 zip을 먼저 넣어 주세요 (대사 파일 넣기)', 3000); return; }
    settings.super = !settings.super;
    applySuper();
    await store.putSettings(settings).catch(() => {});
    toast(settings.super ? '손오공 초사이어인 외형' : '손오공 원래 모습');
  };
  const addTsv = async () => {
    const f = await pickFile({
      title: '대사 파일 넣기',
      text: '격신프리저HD 개정판 zip을 골라 주세요(대사 파일·각성 영상·초사이어인 그림을 함께 꺼냅니다). text.tsv·awaken.bin·gold5.png 하나만 골라도 됩니다. 저장 서버에 연결돼 있으면 서버에도 보관해 다른 기기에서 자동으로 받습니다.',
      accept: '.tsv,.zip,.txt,.bin,.png',
      button: '파일 고르기',
    });
    if (!f) return;
    try {
      const t = await importTsv(store, f);
      const movie = extractAwaken(f);
      const gold = extractGold(f);
      if (t === null && movie === null && gold === null) { toast('text.tsv·awaken.bin·gold5.png를 찾지 못했습니다', 3000); return; }
      if (t !== null) {
        textOverlay.setTsv(t);
        loop.draw();
        void syncTsv(true);
      }
      if (movie !== null) {
        await store.putAsset(AWAKEN_NAME, movie);
        useAwaken(movie);
      }
      if (gold !== null) {
        await store.putAsset(GOLD_NAME, gold);
        await freshGold(gold);
      }
      void syncAssets([...(movie ? [AWAKEN_NAME] : []), ...(gold ? [GOLD_NAME] : [])]);
      toast([t && '대사 파일', movie && '각성 영상', gold && '초사이어인 그림'].filter(Boolean).join('·') + '을 넣었습니다');
    } catch (e) {
      toast('저장 실패: ' + (e as Error).message, 4000);
    }
  };
  const cycleVpad = async () => {
    settings.vpad = settings.vpad === 'auto' ? 'on' : settings.vpad === 'on' ? 'off' : 'auto';
    refreshVpad();
    await store.putSettings(settings).catch(() => {});
    toast(`가상 패드: ${VPAD_LABEL[settings.vpad]}`);
  };
  const toggleSound = async () => {
    settings.sound = !settings.sound;
    audio.setMuted(!settings.sound);
    await store.putSettings(settings).catch(() => {});
    toast(settings.sound ? '소리 켬' : '소리 끔');
  };

  const menu = async () => {
    if (inMenu) return;
    if (updateReady) return applyUpdate();
    inMenu = true;
    loop.stop();
    try {
      await menuItems();
    } finally {
      inMenu = false;
      if (!document.hidden) loop.start();
    }
  };
  const menuItems = async () => {
    for (;;) {
      const c = await choose(input, '일시정지', [
        '이어하기', '저장하기', '불러오기', '처음으로 (리셋)',
        `배속: ${settings.speed}×`, `소리: ${settings.sound ? '켬' : '끔'}`,
        `글자: ${settings.text === 'hd' ? '고화질' : '원본'}`,
        `초사이어인 외형: ${settings.super ? '켬' : '끔'}`,
        textOverlay.hasTsv ? '대사 파일 다시 넣기' : '대사 파일 넣기',
        `가상 패드: ${VPAD_LABEL[settings.vpad]}`,
        '기록 백업', ...(CLOUD_URL ? [cloudLabel()] : []), 'ROM 다시 넣기', '패드 확인 페이지', '새 판 확인 (새로고침)',
      ], { cancel: true, note: `판 ${__BUILD_TIME__} · ${audio.latencyText()}` });
      const k = CLOUD_URL ? 1 : 0; // 저장 서버 칸이 있으면 뒤 칸이 하나씩 밀린다
      if (c === 1) { if (!(await saveMenu())) continue; }
      else if (c === 2) { if (!(await loadMenu())) continue; }
      else if (c === 3) { if (!(await resetGame())) continue; }
      else if (c === 4) { await toggleSpeed(); continue; }
      else if (c === 5) { await toggleSound(); continue; }
      else if (c === 6) { await toggleText(); continue; }
      else if (c === 7) { await toggleSuper(); continue; }
      else if (c === 8) { await addTsv(); continue; }
      else if (c === 9) { await cycleVpad(); continue; }
      else if (c === 10) { if (!(await backupMenu())) continue; }
      else if (CLOUD_URL && c === 11) { await cloudMenu(); continue; }
      else if (c === 11 + k) {
        await saveTo('auto');
        await ensureRom(store, input);
        return location.reload();
      } else if (c === 12 + k) {
        await saveTo('auto');
        location.href = './pad.html';
        return;
      } else if (c === 13 + k) {
        if (await refreshApp()) return;
        continue;
      }
      break;
    }
  };

  const screen = document.getElementById('screen') as HTMLCanvasElement;
  const vpad = new VirtualPad(document.getElementById('vpad')!, input);
  const touch = navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches;
  let padConnected = (navigator.getGamepads?.() ?? []).some((p) => p?.connected);
  const refreshVpad = () => {
    vpad.visible = shouldShow(settings.vpad, touch, padConnected);
    document.body.classList.toggle('pad-on', padConnected);
  };
  refreshVpad();
  const loop = new Loop(core, input, audio, screen, {
    onHotkey(h: Hotkey) {
      if (h === 'save') void quickSave();
      else if (h === 'load') void quickLoad();
      else if (h === 'speed') void toggleSpeed();
      else if (h === 'menu') void menu();
    },
    onPadChange(c) {
      toast(c === 'connected' ? '패드가 연결됐습니다' : '패드 연결이 끊겼습니다', 3000);
      padConnected = c === 'connected';
      refreshVpad();
    },
    onAutosave() { void saveTo('auto'); },
    ...(new URLSearchParams(location.search).has('debug') ? {
      onTiming(emu: number, text: number) {
        const d = document.getElementById('debug') ?? Object.assign(document.body.appendChild(document.createElement('div')),
          { id: 'debug', style: 'position:fixed;left:4px;bottom:4px;z-index:9;color:#0f0;background:#000a;font:12px monospace;padding:2px 4px' });
        d.textContent = `에뮬 ${emu.toFixed(1)}ms 글자 ${text.toFixed(1)}ms`;
      },
    } : {}),
  });
  loop.speed = settings.speed;
  snapshot = () => loop.saveState();

  const layerCanvas = document.createElement('canvas');
  layerCanvas.width = 1024;
  layerCanvas.height = 960;
  const textOverlay = new TextOverlay(layerCanvas.getContext('2d')!, () => {
    toast('글자 덧그리기 오류 — 원본 글자로 표시합니다', 4000);
    applyTextMode(screen, 'original');
  });
  fontOk = await loadFont('./fonts/Pretendard-Bold.ttf');
  if (!fontOk) toast('글꼴을 불러오지 못했습니다', 3000);
  textOverlay.setTsv(await store.getTsv().catch(() => null));
  void syncTsv();
  useAwaken(await store.getAsset(AWAKEN_NAME).catch(() => null));
  await useGold(await store.getAsset(GOLD_NAME).catch(() => null));
  void syncAssets();
  textOverlay.mode = fontOk ? settings.text : 'original';
  applyTextMode(screen, textOverlay.mode);
  loop.overlay = textOverlay;

  let savedOnHide = false;
  /** 메뉴의 「새 판 확인」: 새 판이 있으면 저장하고 바꾸고, 없으면 알린다. */
  const refreshApp = async () => {
    const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
    if (!reg) { await applyUpdate(); return true; }
    toast('새 판을 찾는 중…', 3000);
    let r: 'ready' | 'none';
    try { r = await checkUpdate(reg, navigator.serviceWorker); } catch { toast('서버에 닿지 않습니다', 3000); return false; }
    if (r === 'none') { toast(`이미 최신 판입니다 (${__BUILD_TIME__})`, 3000); return false; }
    await applyUpdate();
    return true;
  };
  let applying = false;
  const applyUpdate = async () => {
    if (applying) return;
    applying = true;
    loop.stop();
    toast('새 판으로 바꿉니다…', 3000);
    await keepSram();
    await saveTo('auto');
    savedOnHide = true; // 다시 열 때 자동 저장을 덮어쓰지 않게
    location.reload();
  };
  const hide = () => {
    loop.stop();
    if (savedOnHide) return; // 메뉴가 열려 있어도 저장, 두 번은 안 함
    savedOnHide = true;
    void keepSram();
    void saveTo('auto');
  };
  const show = () => {
    if (updateReady) return void applyUpdate();
    void navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
    savedOnHide = false;
    if (!inMenu && !document.hidden) loop.start();
  };
  document.addEventListener('visibilitychange', () => (document.hidden ? hide() : show()));
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', (e) => { if (e.persisted) show(); });

  started = true;
  loop.draw();
  loop.start();
}

main().catch((e) => {
  console.error(e);
  toast('오류: ' + (e as Error).message, 10000);
});
