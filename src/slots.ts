// 저장 칸 3개. 1번은 예전 빠른 저장 칸('quick')을 그대로 써서 기존 저장이 이어진다.
export const SLOTS = ['quick', 'slot2', 'slot3'] as const;
export type SaveSlot = (typeof SLOTS)[number];

/** 메뉴에 보일 칸 이름. created가 null이면 빈 칸. */
export function slotLabel(i: number, created: number | null): string {
  const when = created === null ? '비어 있음'
    : new Date(created).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return `${i + 1}번 · ${when}`;
}
