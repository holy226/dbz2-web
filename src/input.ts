// 패드·키보드 → 패미컴 버튼 비트와 단축키.

export const Bit = { B: 0, Y: 1, SELECT: 2, START: 3, UP: 4, DOWN: 5, LEFT: 6, RIGHT: 7, A: 8 } as const;
export type Hotkey = 'save' | 'load' | 'speed' | 'menu';

export interface PadMap {
  a: number; b: number; start: number; select: number;
  up: number; down: number; left: number; right: number;
  save: number; load: number; speed: number;
}

/** docs/flippad.md: 닌텐도 배열이라 글자 A(오른쪽)=1, B(아래)=0. */
export const FLIPPAD: PadMap = {
  a: 1, b: 0, start: 9, select: 8,
  up: 12, down: 13, left: 14, right: 15,
  save: 4, load: 5, speed: 6,
};

const GAME_KEYS: [keyof PadMap, number][] = [
  ['a', Bit.A], ['b', Bit.B], ['start', Bit.START], ['select', Bit.SELECT],
  ['up', Bit.UP], ['down', Bit.DOWN], ['left', Bit.LEFT], ['right', Bit.RIGHT],
];

export function padButtons(pressed: boolean[], map: PadMap): number {
  let b = 0;
  for (const [k, bit] of GAME_KEYS) if (pressed[map[k]]) b |= 1 << bit;
  return b;
}

const KEYS: Record<string, number> = {
  ArrowUp: Bit.UP, ArrowDown: Bit.DOWN, ArrowLeft: Bit.LEFT, ArrowRight: Bit.RIGHT,
  KeyZ: Bit.A, KeyX: Bit.B, Enter: Bit.START, ShiftLeft: Bit.SELECT, ShiftRight: Bit.SELECT,
};
const KEY_HOT: Record<string, Hotkey> = { F5: 'save', F9: 'load', Tab: 'speed', Escape: 'menu' };

export class Input {
  private keys = new Set<string>();
  private prev = new Set<Hotkey>();
  private wasConnected = false;
  private suppress = 0;

  constructor(private map: PadMap = FLIPPAD) {}

  keyDown(code: string): void { this.keys.add(code); }
  keyUp(code: string): void { this.keys.delete(code); }

  /** 지금 눌린 게임 버튼은 뗄 때까지 무시한다(메뉴를 닫은 A/B가 게임에 들어가지 않게). */
  suppressHeld(): void { this.suppress = 0x1ff; }

  poll(pads: (Gamepad | null)[]): {
    buttons: number; hotkeys: Hotkey[]; connected: boolean;
    changed: 'connected' | 'disconnected' | null;
  } {
    const pad = pads.find((p): p is Gamepad => !!p && p.connected) ?? null;
    const pressed = pad ? pad.buttons.map((b) => b.pressed) : [];
    let buttons = padButtons(pressed, this.map);
    const held = new Set<Hotkey>();

    for (const k of this.keys) {
      if (k in KEYS) buttons |= 1 << KEYS[k];
      if (k in KEY_HOT) held.add(KEY_HOT[k]);
    }
    if (pressed[this.map.save]) held.add('save');
    if (pressed[this.map.load]) held.add('load');
    if (pressed[this.map.speed]) held.add('speed');

    const combo = (1 << Bit.SELECT) | (1 << Bit.START);
    if ((buttons & combo) === combo) {
      held.add('menu');
      buttons &= ~combo;
    }

    this.suppress &= buttons;
    buttons &= ~this.suppress;

    const hotkeys = [...held].filter((h) => !this.prev.has(h));
    this.prev = held;

    const connected = !!pad;
    const changed = connected === this.wasConnected ? null : connected ? 'connected' : 'disconnected';
    this.wasConnected = connected;
    return { buttons, hotkeys, connected, changed };
  }
}
