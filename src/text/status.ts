// 웹 추가: 상태창 위쪽 「레벨/BP……11/1800」「레벨 오르기까지BP……(あと)500」 두 줄을
// 같은 폭의 「이름 …… 값」(값은 오른쪽 끝 맞춤)으로 다시 쓴다.
export interface Job { text: string; x: number; y: number; right: number; mid: number; ink: number; lead?: { label: string; value: string } }

const TOP = /^레벨\/BP…+(\d+)\/(\d+)$/;
const NEXT = /^오르기까지BP…*(크보)?$/;

export function statusLeaders<T extends Job>(jobs: T[]): T[] {
  const top = jobs.findIndex((j) => TOP.test(j.text));
  if (top < 0) return jobs;
  const t = jobs[top];
  const [, lv, bp] = TOP.exec(t.text)!;
  const out = jobs.slice();
  out[top] = { ...t, lead: { label: '레벨 / BP', value: `${lv} / ${bp}` } };
  const row = jobs.filter((j) => j.y === t.y + 2);
  const name = row.find((j) => j.text === '레벨');
  const mid = row.find((j) => NEXT.test(j.text));
  const num = row.find((j) => /^\d+$/.test(j.text));
  if (!name || !mid || !num) return out;
  const merged = { ...name, x: t.x, right: t.right, lead: { label: '다음 레벨까지 BP', value: num.text } };
  return out.filter((j) => j !== mid && j !== num).map((j) => (j === name ? merged : j));
}
