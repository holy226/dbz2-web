// NES 화면(4배 확대) 위에 고해상도 한글과 다듬은 대사를 덧그린다.
import { Caption } from './caption';
import { Dialogue } from './dialogue';
import { Hangul } from './hangul';
import { FONT_FAMILY } from './pret';

export type TextMode = 'hd' | 'original';

export class TextOverlay {
  mode: TextMode = 'hd';
  private hangul = new Hangul();
  private dialogue = new Dialogue();
  private caption: Caption | null = null;
  private typing = false;

  /** layer: 대화창 글자를 먼저 그릴 1024×960 보조 캔버스 문맥. */
  constructor(private layer: CanvasRenderingContext2D) {}

  /** 다듬은 대사 파일. null이면 글꼴만 바꾸고 대사는 원래 문장 그대로. */
  setTsv(tsv: string | null): void {
    this.caption = tsv ? new Caption(tsv) : null;
  }

  get hasTsv(): boolean {
    return this.caption !== null;
  }

  /** core.run 직후마다 부른다. */
  step(ram: Uint8Array): void {
    this.typing = this.dialogue.observe(ram);
    this.caption?.observe(ram);
  }

  /** 화면을 그린 뒤 한 번 부른다. now는 초 단위. */
  render(ctx: CanvasRenderingContext2D, rgb: Int32Array, ram: Uint8Array, now: number): void {
    if (this.mode === 'original') return;
    this.hangul.draw(ctx, rgb);
    const c = this.caption;
    if (!c) return;
    c.find(rgb, ram);
    c.paint(ctx, this.layer, rgb, now, this.typing);
    c.fade(ctx, now);
  }
}

/** 배포한 Pretendard Bold를 등록한다. 실패하면 false. */
export async function loadFont(url: string): Promise<boolean> {
  try {
    const face = new FontFace(FONT_FAMILY, `url(${url})`, { weight: 'bold' });
    await face.load();
    document.fonts.add(face);
    return true;
  } catch {
    return false;
  }
}
