// 카트리지 저장 칩(게임 안 저장 기록)을 기기에 따로 보관한다.
// 앱의 저장 상태를 불러오거나 리셋해도 게임 안 저장 기록은 항상 가장 최근 것을 쓴다.
export interface SramCore {
  readSram(): Uint8Array;
  writeSram(b: Uint8Array): boolean;
}

export class SramKeeper {
  private latest: Uint8Array;

  /** stored: 기기에 보관해 둔 기록(없으면 null). 있으면 바로 코어에 넣는다. */
  constructor(private core: SramCore, stored: Uint8Array | null, private persist: (b: Uint8Array) => Promise<void>) {
    if (stored && core.writeSram(stored)) this.latest = stored.slice();
    else this.latest = core.readSram();
  }

  /** 코어의 기록을 가장 최근 것으로 되돌린다. 앱 저장 상태를 불러온 뒤 부른다. */
  restore(): void {
    this.core.writeSram(this.latest);
  }

  /** 게임 안 저장 기록을 b로 바꾸고 기기에 저장한다. */
  async replace(b: Uint8Array): Promise<void> {
    if (!this.core.writeSram(b)) throw new Error('저장 칩 크기가 다릅니다');
    await this.persist(b.slice());
    this.latest = b.slice();
  }

  /** 게임이 기록을 바꿨으면 기기에 저장한다. 저장했으면 true. */
  async check(): Promise<boolean> {
    const now = this.core.readSram();
    if (now.length === this.latest.length && now.every((v, i) => v === this.latest[i])) return false;
    await this.persist(now);
    this.latest = now;
    return true;
  }
}

export interface StateCore extends SramCore {
  save(): Uint8Array;
  load(state: Uint8Array): void;
}

/** 앱 저장 상태 안에 든 게임 저장 기록. 없거나(모두 0) 못 읽으면 null. 코어는 원래 상태로 돌려놓는다. */
export function sramIn(core: StateCore, state: Uint8Array): Uint8Array | null {
  const now = core.save();
  try {
    core.load(state);
    const b = core.readSram();
    return b.some((v) => v !== 0) ? b : null;
  } catch {
    return null;
  } finally {
    core.load(now);
  }
}
