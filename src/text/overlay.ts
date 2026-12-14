// NES 화면(4배 확대) 위에 고해상도 한글과 다듬은 대사를 덧그린다.
import { Caption } from './caption';
import { Rewriter } from './rewrite';
import { Dialogue } from './dialogue';
import { Hangul } from './hangul';
import { FONT_FAMILY } from './pret';
import type { Run } from './rewrite';
import { covers, drawTitle, titleJobs } from './title';
import { CardScanner, findLabels, findPinch, findSigns } from '../hd/scan';
import { drawCards, drawLabels, drawPinch, drawSchools, drawSigns } from '../hd/draw';
import { drawSuperFaces } from '../hd/super';

export type TextMode = 'hd' | 'original';

export class TextOverlay {
  mode: TextMode = 'hd';
  /** 웹 추가: 각성 뒤 손오공 초사이어인 초상화(HD판 gold5.png 자세 16). null이면 그리지 않는다. */
  superFace: ImageBitmap | null = null;
  private hangul = new Hangul();
  private cards = new CardScanner();
  private dialogue = new Dialogue();
  private caption: Caption | null = null;
  private typing = false;

  private failed = false;
  private oldLines = new Set<string>();
  private oldArea = { x: 0, y: 0, w: 0, h: 0 };
  private lost = 0;

  /**
   * layer: 대화창 글자를 먼저 그릴 1024×960 보조 캔버스 문맥.
   * onError: 덧그리기가 처음 실패했을 때 한 번 알린다. 그 뒤로는 원본 글자만 보인다.
   */
  constructor(private layer: CanvasRenderingContext2D, private onError: (e: unknown) => void = () => {}) {}

  /** 상태를 불러온 직후 부른다. */
  reset(): void {
    this.dialogue.reset();
    this.cards.reset();
    this.caption?.reset();
    this.typing = false;
    this.oldLines = new Set();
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
      const c = this.caption;
      const old = this.oldLines;
      const area = this.oldArea;
      // 웹 추가: 타이틀의 일본어가 남은 메뉴는 한국어로 바꿔 그리고, 그 자리의 엉터리 한글은 쓰지 않는다.
      const title = titleJobs(rgb, ram);
      const oldHide = c && old.size > 0 ? (j: Run) => old.has(j.text) && inside(area, j) : null;
      this.hangul.hide = title.length > 0 ? (j) => covers(title, j) || !!oldHide?.(j) : oldHide;
      this.hangul.draw(ctx, rgb);
      drawTitle(ctx, rgb, title);
      // 웹 추가(HD판 이식): 카드·캐릭터 아래 한자 표식·「위기!」를 고해상도로.
      drawCards(ctx, this.cards.cards(rgb));
      drawSchools(ctx, this.cards.schools(rgb), rgb);
      drawLabels(ctx, findLabels(rgb));
      drawSigns(ctx, findSigns(rgb));
      if (this.superFace) drawSuperFaces(ctx, rgb, this.superFace);
      drawPinch(ctx, rgb, findPinch(rgb));
      if (!c) return;
      c.find(rgb, ram);
      // 다듬은 대사가 덮고 있던 원문 줄을 기억해 둔다. 페이지가 넘어가며 패미컴이 그 줄들을
      // 지우는 몇 프레임 동안 원문이 고해상도로 비치지 않게 한다.
      if (c.message !== '') {
        this.oldArea = { ...c.area };
        this.oldLines = new Set(this.hangul.runs.filter((j) => inside(c.area, j)).map((j) => j.text));
        this.lost = 0;
      } else if (old.size > 0 && ++this.lost > 90) {
        this.oldLines = new Set();
      }
      c.paint(ctx, this.layer, rgb, now, this.typing);
      c.fade(ctx, now);
    } catch (e) {
      this.fail(e);
    } finally {
      ctx.restore();
    }
  }
}

/** 칸 좌표의 줄이 대화창(픽셀 좌표) 안에 있는가. */
function inside(a: { x: number; y: number; w: number; h: number }, j: { x: number; y: number }): boolean {
  const px = j.x * 8;
  const py = j.y * 8;
  return px >= a.x - 4 && px < a.x + a.w && py >= a.y - 4 && py < a.y + a.h;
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
