// NES 화면(4배 확대) 위에 고해상도 한글과 다듬은 대사를 덧그린다.
import { Caption } from './caption';
import { Rewriter } from './rewrite';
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

  private failed = false;

  /**
   * layer: 대화창 글자를 먼저 그릴 1024×960 보조 캔버스 문맥.
   * onError: 덧그리기가 처음 실패했을 때 한 번 알린다. 그 뒤로는 원본 글자만 보인다.
   */
  constructor(private layer: CanvasRenderingContext2D, private onError: (e: unknown) => void = () => {}) {}

  /** 상태를 불러온 직후 부른다. */
  reset(): void {
    this.dialogue.reset();
    this.caption?.reset();
    this.typing = false;
  }

  private fail(e: unknown): void {
    if (this.failed) return;
    this.failed = true;
    this.onError(e);
  }

  /** 다듬은 대사 파일. null이면 글꼴만 바꾸고 대사는 원래 문장 그대로. */
  setTsv(tsv: string | null): void {
    this.caption = tsv ? new Caption(tsv) : null;
    this.hangul.rewriter = tsv ? new Rewriter(tsv) : null;
  }

  get hasTsv(): boolean {
    return this.caption !== null;
  }

  /** core.run 직후마다 부른다. */
  step(ram: Uint8Array): void {
    if (this.failed) return;
    try {
      this.typing = this.dialogue.observe(ram);
      this.caption?.observe(ram);
    } catch (e) {
      this.fail(e);
    }
  }

  /** 화면을 그린 뒤 한 번 부른다. now는 초 단위. */
  render(ctx: CanvasRenderingContext2D, rgb: Int32Array, ram: Uint8Array, now: number): void {
    if (this.mode === 'original' || this.failed) return;
    ctx.save();
    try {
      this.hangul.draw(ctx, rgb);
      const c = this.caption;
      if (!c) return;
      c.find(rgb, ram);
      c.paint(ctx, this.layer, rgb, now, this.typing);
      c.fade(ctx, now);
    } catch (e) {
      this.fail(e);
    } finally {
      ctx.restore();
    }
  }
}

/**
 * 캔버스 확대 방식: 고화질 글자일 때는 부드럽게(최근접 축소로 가는 획이 끊기지 않게),
 * 원본일 때는 1단계처럼 도트 그대로(CSS 클래스 smooth).
 */
export function applyTextMode(canvas: HTMLCanvasElement, mode: TextMode): void {
  canvas.classList.toggle('smooth', mode === 'hd');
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
