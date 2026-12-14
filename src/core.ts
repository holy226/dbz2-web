// HD판 Core.cs와 같은 모양의 에뮬레이터 코어 래퍼.
/* eslint-disable @typescript-eslint/no-explicit-any */

type Mod = any;

function defaultUrl(): string {
  return new URL('core/nestopia.js', new URL(import.meta.env?.BASE_URL ?? './', location.href)).href;
}

export async function createCore(rom: Uint8Array, moduleUrl?: string): Promise<Core> {
  const url = moduleUrl ?? defaultUrl();
  const { default: create } = await import(/* @vite-ignore */ url);
  const m: Mod = await create();
  const p = m._malloc(rom.length);
  m.HEAPU8.set(rom, p);
  const ok = m._dbz_init(p, rom.length);
  m._free(p);
  if (!ok) throw new Error('게임을 읽지 못했습니다.');
  return new Core(m);
}

export class Core {
  readonly rgb = new Int32Array(61440);
  readonly ram = new Uint8Array(2048);
  readonly frameRam = new Uint8Array(2048);
  readonly fps: number;
  readonly sampleRate: number;
  onSound?: (interleaved: Int16Array) => void;
  /** shadow()로 돌린 프레임의 소리(배속 중 음악). */
  onShadowSound?: (interleaved: Int16Array) => void;

  private m: Mod;
  private quiet = false;
  private ramPtr: number;

  constructor(m: Mod) {
    this.m = m;
    this.fps = m._dbz_fps();
    this.sampleRate = m._dbz_sample_rate();
    this.ramPtr = m._dbz_ram();
    if (!this.ramPtr) throw new Error('메모리 연결 실패');
    this.readRam();
    this.boot = this.save();
  }

  /** 켠 직후 상태. reset이 쓴다. */
  private readonly boot: Uint8Array;

  /** 전원을 다시 켠 것처럼 처음으로 되돌린다. 카트리지 저장 칩 내용은 그대로 둔다. */
  reset(): void {
    const sram = this.readSram();
    this.load(this.boot);
    this.writeSram(sram);
  }

  private sramView(): Uint8Array {
    const n = this.m._dbz_sram_size();
    const p = this.m._dbz_sram();
    return n > 0 && p ? new Uint8Array(this.heap, p, n) : new Uint8Array(0);
  }

  /** 카트리지 저장 칩(게임 안 저장 기록) 사본. 칩이 없으면 길이 0. */
  readSram(): Uint8Array {
    return this.sramView().slice();
  }

  /** 카트리지 저장 칩에 쓴다. 크기가 다르면 쓰지 않고 false. */
  writeSram(b: Uint8Array): boolean {
    const v = this.sramView();
    if (v.length === 0 || v.length !== b.length) return false;
    v.set(b);
    return true;
  }

  private get heap(): ArrayBuffer {
    return this.m.HEAPU8.buffer; // 메모리가 늘면 바뀌므로 매번 읽는다
  }

  private readRam(): void {
    this.ram.set(new Uint8Array(this.heap, this.ramPtr, 2048));
  }

  run(buttons: number): void {
    this.frameRam.set(this.ram);
    this.m._dbz_run(buttons);
    if (this.m._dbz_bad()) throw new Error('화면 크기 오류');
    if (!this.quiet) {
      this.rgb.set(new Int32Array(this.heap, this.m._dbz_frame(), 61440));
      const n = this.m._dbz_audio_frames();
      if (n > 0 && this.onSound) this.onSound(new Int16Array(this.heap, this.m._dbz_audio(), n * 2).slice());
    } else if (this.onShadowSound) {
      const n = this.m._dbz_audio_frames();
      if (n > 0) this.onShadowSound(new Int16Array(this.heap, this.m._dbz_audio(), n * 2).slice());
    }
    this.readRam();
  }

  save(): Uint8Array {
    const size = this.m._dbz_state_size();
    if (size <= 0) throw new Error('저장 실패');
    const p = this.m._malloc(size);
    try {
      if (!this.m._dbz_save(p)) throw new Error('저장 실패');
      return new Uint8Array(this.heap, p, size).slice();
    } finally {
      this.m._free(p);
    }
  }

  load(state: Uint8Array): void {
    const p = this.m._malloc(state.length);
    try {
      this.m.HEAPU8.set(state, p);
      if (!this.m._dbz_load(p, state.length)) throw new Error('저장 상태 복원 실패');
    } finally {
      this.m._free(p);
    }
    this.readRam();
    this.frameRam.set(this.ram);
  }

  poke(addr: number, v: number): void {
    new Uint8Array(this.heap, this.ramPtr, 2048)[addr] = v;
    this.ram[addr] = v;
  }

  shadow(state: Uint8Array, prepare?: () => void, after?: () => void, run = true): Uint8Array {
    const back = this.save();
    const ram = this.ram.slice();
    const frameRam = this.frameRam.slice();
    this.quiet = true;
    this.m._dbz_quiet(1);
    try {
      this.load(state);
      prepare?.();
      if (run) this.run(0);
      after?.();
      return this.save();
    } finally {
      this.quiet = false;
      this.m._dbz_quiet(0);
      this.load(back);
      this.ram.set(ram);
      this.frameRam.set(frameRam);
    }
  }

  dispose(): void {
    this.m = null;
  }
}
