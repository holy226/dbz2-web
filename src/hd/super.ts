// 웹 추가(HD 개정판 Variant.cs·Roster.Face 이식, 1단계: 초상화): 각성 뒤 손오공 얼굴을 초사이어인 그림으로.
// 그림(gold5.png)은 HD판 자료라 저장소·배포에 넣지 않는다. 사용자가 HD판 zip에서 넣고, 본인 저장 서버로만 옮긴다.
import { unzipSync } from 'fflate';
import { FACE_SHAPES, findFaces } from './scan';

export const GOLD_NAME = 'gold5.png';
const W = 864;
const H = 1040;

/** gold5.png의 자세 칸(216×208, 한 줄 4칸). 16 = 초상화. */
export function poseRect(i: number): { x: number; y: number; w: number; h: number } {
  return { x: 216 * (i % 4), y: 208 * Math.floor(i / 4), w: 216, h: 208 };
}

function isGold(b: Uint8Array | undefined): b is Uint8Array {
  if (!b || b.length < 24 || b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) return false;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return v.getUint32(16) === W && v.getUint32(20) === H;
}

/** HD판 zip(Assets/gold5.png) 또는 gold5.png 파일 하나에서 꺼낸다. 맞지 않으면 null. */
export function extractGold(file: { name: string; bytes: Uint8Array }): Uint8Array | null {
  let bytes: Uint8Array | undefined = file.bytes;
  if (file.name.toLowerCase().endsWith('.zip')) {
    try {
      const entries = unzipSync(file.bytes, { filter: (f) => /(^|\/)Assets\/gold5\.png$/i.test(f.name) });
      bytes = entries[Object.keys(entries)[0]];
    } catch {
      return null;
    }
  }
  return isGold(bytes) ? bytes : null;
}

/** 초상화(자세 16)만 잘라 둔다. */
export async function loadSuperFace(png: Uint8Array): Promise<ImageBitmap | null> {
  try {
    const r = poseRect(16);
    return await createImageBitmap(new Blob([png as BlobPart], { type: 'image/png' }), r.x, r.y, r.w, r.h);
  } catch {
    return null;
  }
}

/** 화면의 손오공 얼굴(32×32) 자리에 초사이어인 초상화를 그린다(HD판 Roster.Face와 같은 128×128). */
export function drawSuperFaces(ctx: CanvasRenderingContext2D, rgb: Int32Array, face: ImageBitmap): void {
  for (const f of findFaces(rgb, FACE_SHAPES.goku)) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(face, f.x * 4, f.y * 4, 128, 128);
    ctx.restore();
  }
}
