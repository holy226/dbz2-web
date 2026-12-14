// 화면 요소: 알림, 선택 상자(패드·키보드·터치), 첫 실행 화면.
import { Bit, type Input } from './input';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let toastTimer = 0;
export function toast(msg: string, ms = 1800): void {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('on'), ms);
}

function overlay(): HTMLElement {
  const o = $('overlay');
  o.replaceChildren();
  o.hidden = false;
  return o;
}
function closeOverlay(): void {
  const o = $('overlay');
  o.hidden = true;
  o.replaceChildren();
}

/** 제목 줄(오른쪽 위 ✕ 닫기 버튼, 스크롤해도 보인다). */
function head(box: HTMLElement, title: string, onClose: (() => void) | null): void {
  const row = document.createElement('div');
  row.className = 'head';
  const h = document.createElement('h2');
  h.textContent = title;
  row.append(h);
  if (onClose) {
    const x = document.createElement('button');
    x.className = 'close';
    x.textContent = '✕';
    x.setAttribute('aria-label', '닫기');
    x.addEventListener('click', onClose);
    row.append(x);
  }
  box.append(row);
}

/**
 * 선택 상자. 십자키 위/아래로 이동, A(또는 Enter·Z)로 선택, B(또는 X·Esc)로 닫기, 터치로도 선택.
 * 고른 번호를 돌려주고, 닫으면(✕ 포함) -1. close: false면 ✕를 두지 않는다(시작 화면처럼 닫으면 안 되는 곳).
 */
export function choose(input: Input, title: string, items: string[], opts: { cancel?: boolean; note?: string; close?: boolean } = {}): Promise<number> {
  const o = overlay();
  const box = document.createElement('div');
  box.className = 'box';
  let close: (() => void) | null = null;
  head(box, title, opts.close === false ? null : () => close?.());
  if (opts.note) {
    const p = document.createElement('p');
    p.textContent = opts.note;
    box.append(p);
  }
  const buttons = items.map((label) => {
    const b = document.createElement('button');
    b.textContent = label;
    box.append(b);
    return b;
  });
  o.append(box);

  let sel = 0;
  const mark = () => {
    buttons.forEach((b, i) => b.classList.toggle('sel', i === sel));
    buttons[sel]?.scrollIntoView?.({ block: 'nearest' });
  };
  mark();

  return new Promise((resolve) => {
    let prev = -1; // 처음 열 때 눌려 있던 버튼은 무시
    let raf = 0;
    const done = (v: number) => {
      cancelAnimationFrame(raf);
      input.suppressHeld();
      closeOverlay();
      resolve(v);
    };
    buttons.forEach((b, i) => b.addEventListener('click', () => done(i)));
    close = () => done(-1);
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const r = input.poll(navigator.getGamepads?.() ?? []);
      const now = r.buttons;
      const down = prev < 0 ? 0 : now & ~prev;
      prev = now;
      if (down & (1 << Bit.UP)) { sel = (sel + buttons.length - 1) % buttons.length; mark(); }
      if (down & (1 << Bit.DOWN)) { sel = (sel + 1) % buttons.length; mark(); }
      if (down & (1 << Bit.A)) done(sel);
      else if (opts.cancel && ((down & (1 << Bit.B)) || r.hotkeys.includes('menu'))) done(-1);
    };
    raf = requestAnimationFrame(tick);
  });
}

/** 첫 실행 화면: ROM 파일을 고를 때까지 기다린다. (파일 선택은 화면 탭이 필요하다) */
export function pickRom(standalone: boolean, message?: string): Promise<{ name: string; bytes: Uint8Array }> {
  const o = overlay();
  const box = document.createElement('div');
  box.className = 'box';
  box.innerHTML = `<h2>격신 프리저 2</h2>
    <p>한글판 ROM 파일(.nes 또는 .zip)을 넣어 주세요.<br>ROM은 이 기기 안에만 저장됩니다.</p>`;
  if (message) {
    const p = document.createElement('p');
    p.className = 'warn';
    p.textContent = message;
    box.append(p);
  }
  if (!standalone) {
    const p = document.createElement('p');
    p.className = 'warn';
    p.textContent = '홈 화면에 추가한 앱에서 ROM을 넣어 주세요. (공유 → 홈 화면에 추가) Safari 탭과 홈 화면 앱은 저장 공간이 따로입니다.';
    box.append(p);
  }
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = '.nes,.zip';
  file.hidden = true;
  const btn = document.createElement('button');
  btn.className = 'sel';
  btn.textContent = 'ROM 파일 넣기';
  btn.onclick = () => file.click();
  box.append(btn, file);
  o.append(box);

  return new Promise((resolve) => {
    file.onchange = async () => {
      const f = file.files?.[0];
      if (!f) return;
      const bytes = new Uint8Array(await f.arrayBuffer());
      closeOverlay();
      resolve({ name: f.name, bytes });
    };
  });
}

/** 한 번 탭을 받는다(iOS는 패드 입력으로는 소리를 켤 수 없다). */
export function tapToStart(): Promise<void> {
  const o = overlay();
  const box = document.createElement('div');
  box.className = 'box';
  box.innerHTML = '<h2>화면을 한 번 눌러 주세요</h2><p>소리를 켜려면 화면 탭이 한 번 필요합니다.</p>';
  o.append(box);
  return new Promise((resolve) => {
    o.addEventListener('pointerup', () => { closeOverlay(); resolve(); }, { once: true });
  });
}

/** 파일 하나를 고르게 한다(파일 선택은 화면 탭이 필요하다). 취소하면 null. */
export function pickFile(opts: { title: string; text: string; accept: string; button: string }):
  Promise<{ name: string; bytes: Uint8Array } | null> {
  const o = overlay();
  const box = document.createElement('div');
  box.className = 'box';
  let close: (() => void) | null = null;
  head(box, opts.title, () => close?.());
  const p = document.createElement('p');
  p.textContent = opts.text;
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = opts.accept;
  file.hidden = true;
  const pick = document.createElement('button');
  pick.className = 'sel';
  pick.textContent = opts.button;
  pick.onclick = () => file.click();
  const cancel = document.createElement('button');
  cancel.textContent = '취소';
  box.append(p, pick, cancel, file);
  o.append(box);
  return new Promise((resolve) => {
    const done = (v: { name: string; bytes: Uint8Array } | null) => {
      window.removeEventListener('keydown', onKey);
      closeOverlay();
      resolve(v);
    };
    const onKey = (e: KeyboardEvent) => { if (e.code === 'Escape') done(null); };
    window.addEventListener('keydown', onKey);
    cancel.onclick = () => done(null);
    close = () => done(null);
    file.onchange = async () => {
      const f = file.files?.[0];
      if (!f) return;
      pick.textContent = '읽는 중…';
      done({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
    };
  });
}
