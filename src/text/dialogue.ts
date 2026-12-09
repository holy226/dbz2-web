// 격신프리저HD 개정판 Dialogue.cs에서 옮김 (GPL v2).
// RAM을 보고 대사가 한 글자씩 출력되는 중인지 판정한다.

export class Dialogue {
  private valid = false;
  private pointer = 0;
  private bank = 0;
  private step = 0;
  private acc = 0;
  private cursor = 0;

  observe(ram: Uint8Array): boolean {
    if (ram.length < 2048) {
      this.reset();
      return false;
    }
    const cursor = ram[85];
    const pointer = ram[90] | (ram[91] << 8);
    const bank = ram[83];
    const step = ram[96] | (ram[97] << 8);
    const acc = ram[94];
    const ok = cursor !== 255 && pointer >= 32768 && bank < 16 && step > 0 && step <= 1280;
    const same = this.valid && ok && pointer === this.pointer && bank === this.bank && step === this.step;
    const low = step & 0xff;
    const result = same && ((acc - this.acc) & 0xff) === low && (low !== 0 || cursor !== this.cursor);
    this.valid = ok;
    this.pointer = pointer;
    this.bank = bank;
    this.step = step;
    this.acc = acc;
    this.cursor = cursor;
    return result;
  }

  reset(): void {
    this.valid = false;
    this.pointer = this.bank = this.step = this.acc = this.cursor = 0;
  }
}
