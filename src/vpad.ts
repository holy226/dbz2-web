// 화면 가상 패드: 터치를 키보드 키 코드로 바꿔 Input에 넣는다(단축키·메뉴·억제가 그대로 동작).

export type VpadMode = 'auto' | 'on' | 'off';

const AXIS = Math.sin(Math.PI / 8); // 22.5°: 8방향 경계
const DEAD = 0.3;

/** 십자키 중심 기준 정규화 좌표(-1..1)를 방향 키로. 세로 방향을 먼저 넣는다. */
export function dpadKeys(dx: number, dy: number): string[] {
  const len = Math.hypot(dx, dy);
  if (len < DEAD) return [];
  const keys: string[] = [];
  if (Math.abs(dy) / len > AXIS) keys.push(dy < 0 ? 'ArrowUp' : 'ArrowDown');
  if (Math.abs(dx) / len > AXIS) keys.push(dx < 0 ? 'ArrowLeft' : 'ArrowRight');
  return keys;
}

export function shouldShow(mode: VpadMode, touch: boolean, padConnected: boolean): boolean {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return touch && !padConnected;
}

interface KeySink { keyDown(code: string): void; keyUp(code: string): void }

/** 손가락(포인터)별로 누른 키를 기억하고, 달라진 키만 keyDown/keyUp한다. */
export class KeyPresser {
  private byPointer = new Map<number, string[]>();
  private count = new Map<string, number>();

  constructor(private sink: KeySink) {}

  set(pointer: number, keys: string[]): void {
    const old = this.byPointer.get(pointer) ?? [];
    for (const k of keys) {
      if (old.includes(k)) continue;
      const n = this.count.get(k) ?? 0;
      this.count.set(k, n + 1);
      if (n === 0) this.sink.keyDown(k);
    }
    for (const k of old) {
      if (keys.includes(k)) continue;
      const n = (this.count.get(k) ?? 1) - 1;
      if (n <= 0) {
        this.count.delete(k);
        this.sink.keyUp(k);
      } else {
        this.count.set(k, n);
      }
    }
    if (keys.length) this.byPointer.set(pointer, keys);
    else this.byPointer.delete(pointer);
  }

  releaseAll(): void {
    for (const k of this.count.keys()) this.sink.keyUp(k);
    this.count.clear();
    this.byPointer.clear();
  }
}

// [표시 글자, 키 코드(공백으로 여러 개), 클래스]
const BUTTONS: [string, string, string][] = [
  ['L 저장', 'F5', 'sh l'], ['배속', 'Tab', 'sh sp'], ['R 불러오기', 'F9', 'sh r'],
  ['B', 'KeyX', 'face b'], ['A', 'KeyZ', 'face a'], ['', 'KeyZ KeyX', 'ab'],
  ['SELECT', 'ShiftLeft', 'pill sel'], ['START', 'Enter', 'pill st'], ['메뉴', 'Escape', 'pill menu'],
];

/** #vpad 안에 버튼을 만들고 터치를 처리한다. */
export class VirtualPad {
  private presser: KeyPresser;
  private dpad: HTMLElement;

  constructor(private root: HTMLElement, sink: KeySink) {
    this.presser = new KeyPresser(sink);
    this.dpad = document.createElement('div');
    this.dpad.className = 'dpad';
    this.dpad.dataset.dpad = '1';
    this.dpad.innerHTML = '<i class="u">▲</i><i class="d">▼</i><i class="l">◀</i><i class="r">▶</i>';
    root.append(this.dpad);
    for (const [label, keys, cls] of BUTTONS) {
      const b = document.createElement('div');
      b.className = 'vb ' + cls;
      b.textContent = label;
      b.dataset.keys = keys;
      root.append(b);
    }
    const update = (e: PointerEvent) => {
      e.preventDefault();
      this.presser.set(e.pointerId, this.keysAt(e.clientX, e.clientY));
    };
    const end = (e: PointerEvent) => this.presser.set(e.pointerId, []);
    root.addEventListener('pointerdown', (e) => {
      update(e);
      try { root.setPointerCapture(e.pointerId); } catch { /* 이미 끝난 포인터 등: 캡처 없이도 동작 */ }
    });
    root.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') update(e); });
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('lostpointercapture', end);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    const releaseAll = () => this.presser.releaseAll();
    window.addEventListener('blur', releaseAll);
    document.addEventListener('visibilitychange', releaseAll);
  }

  private keysAt(x: number, y: number): string[] {
    const r = this.dpad.getBoundingClientRect();
    // 십자키 영역(조금 넓게)이면 각도로 방향을 정한다.
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const half = r.width / 2;
    if (Math.abs(x - cx) <= half * 1.25 && Math.abs(y - cy) <= half * 1.25) {
      return dpadKeys((x - cx) / half, (y - cy) / half);
    }
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const keys = el?.closest<HTMLElement>('[data-keys]')?.dataset.keys;
    return keys ? keys.split(' ') : [];
  }

  set visible(v: boolean) {
    this.root.hidden = !v;
    document.body.classList.toggle('vpad-on', v);
    if (!v) this.presser.releaseAll();
  }
}
