// 웹 추가: 원작 도트 그림을 그대로 키운다(Scale2x = EPX, 두 번 하면 Scale4x).
// 색은 하나도 새로 만들지 않고, 계단진 대각선만 메워 매끄럽게 한다.

export function scale2x(src: Int32Array, w: number, h: number): Int32Array {
  const out = new Int32Array(w * h * 4);
  const W = w * 2;
  const at = (x: number, y: number) => src[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = src[y * w + x];
      const a = at(x, y - 1), b = at(x + 1, y), c = at(x - 1, y), d = at(x, y + 1);
      const o = y * 2 * W + x * 2;
      out[o] = c === a && c !== d && a !== b ? a : p;
      out[o + 1] = a === b && a !== c && b !== d ? b : p;
      out[o + W] = d === c && d !== b && c !== a ? c : p;
      out[o + W + 1] = b === d && b !== a && d !== c ? d : p;
    }
  }
  return out;
}

export function scale4x(src: Int32Array, w: number, h: number): Int32Array {
  return scale2x(scale2x(src, w, h), w * 2, h * 2);
}
