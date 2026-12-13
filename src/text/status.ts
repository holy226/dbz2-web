// 웹 추가: 상태창 위쪽 「레벨/BP……11/1800」「레벨 오르기까지BP……(あと)500」 두 줄을
// 같은 폭의 「이름 …… 값」(값은 오른쪽 끝 맞춤)으로 다시 쓴다.
export interface Job { text: string; x: number; y: number; right: number; mid: number; ink: number; lead?: { label: string; value: string }; center?: boolean; size?: number }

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

/** 웹 추가: 동료 목록(HP·BP·BE 표). 「60」+아랫줄「/60」을 「60/60」 한 줄로 합치고, 값은 제목 가운데에, 글자 크기는 하나로. */
export function partyTable<T extends Job>(jobs: T[]): T[] {
  const head = ['HP', 'BP', 'BE'].map((t) => jobs.find((j) => j.text === t));
  if (head.some((h) => !h) || new Set(head.map((h) => h!.y)).size !== 1) return jobs;
  const hy = head[0]!.y;
  const cols = head.map((h) => (h!.x + h!.right) / 2);
  const size = 34;
  const used = new Set<T>();
  const out: T[] = [];
  for (const j of jobs) {
    if (used.has(j)) continue;
    if (j.y <= hy) { out.push(head.includes(j) ? { ...j, size } : j); continue; }
    if (!/^\d+$/.test(j.text)) {
      out.push({ ...j, size }); // 이름, 위 줄에 붙지 못한 「/최대」
      continue;
    }
    const tail = jobs.find((k) => k.y === j.y + 1 && /^\/\d+$/.test(k.text) && Math.abs(k.x - j.x) <= 2);
    if (tail) used.add(tail);
    const c = cols.reduce((b, v) => (Math.abs(v - (j.x + j.right) / 2) < Math.abs(b - (j.x + j.right) / 2) ? v : b));
    out.push({ ...j, text: j.text + (tail?.text ?? ''), x: c - 3, right: c + 3, center: true, size });
  }
  return out;
}

/** 웹 추가: 필살기 창(「필살기」「소모BE」 제목). 기술 이름은 가장 왼쪽 이름 칸에 맞추고, 표 글자 크기는 하나로. */
export function skillTable<T extends Job>(jobs: T[]): T[] {
  const cost = jobs.find((j) => j.text === '소모BE');
  const title = jobs.find((j) => j.y === cost?.y && j.text.includes('필살기'));
  if (!cost || !title) return jobs;
  const inTable = (j: T) => j.y >= cost.y && j.x >= title.x - 3;
  const names = jobs.filter((j) => inTable(j) && j.y > cost.y && !/^\d+$/.test(j.text));
  const left = Math.min(...names.map((j) => j.x));
  const size = 33;
  return jobs.map((j) => {
    if (!inTable(j)) return j;
    if (names.includes(j)) return { ...j, x: left, right: Math.max(j.right, left + 1), size };
    return { ...j, size };
  });
}
