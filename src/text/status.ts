// 웹 추가: 상태창 위쪽 「레벨/BP……11/1800」「레벨 오르기까지BP……(あと)500」 두 줄을
// 같은 폭의 「이름 …… 값」(값은 오른쪽 끝 맞춤)으로 다시 쓴다.
export interface Job { text: string; x: number; y: number; right: number; mid: number; ink: number; paper?: number; lead?: { label: string; value: string }; center?: boolean; size?: number; align?: 'left'; refill?: boolean }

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

/** 웹 추가: 필살기 창(「필살기」「소모BE」 제목). 기술 이름은 왼쪽 정렬(한 줄에 나뉜 이름은 합침), 표 글자 크기는 하나로.
 *  소모량은 이름에 붙어 읽혔어도(「…파100」) 떼어 내고, 모두 「소모BE」 오른쪽 끝에 맞춘다. 이름은 소모량 앞까지 쓴다. */
export function skillTable<T extends Job>(jobs: T[]): T[] {
  const cost = jobs.find((j) => j.text === '소모BE');
  const title = jobs.find((j) => j.y === cost?.y && j.text.includes('필살기'));
  if (!cost || !title) return jobs;
  const inTable = (j: T) => j.y > cost.y && j.x >= title.x - 3;
  const isNum = (j: T) => /^\d+$/.test(j.text);
  const col = cost.right;
  const split: T[] = [];
  const glued = new Set<number>();
  for (const j of jobs) {
    const m = inTable(j) ? /^(.*[가-힣])(\d{2,})$/.exec(j.text) : null;
    if (!m) { split.push(j); continue; }
    const cut = j.right - m[2].length;
    split.push({ ...j, text: m[1], right: cut }, { ...j, text: m[2], x: cut });
    glued.add(j.y);
  }
  const names = split.filter((j) => inTable(j) && !isNum(j));
  const left = Math.min(...names.map((j) => j.x));
  const size = 33;
  const out: T[] = [];
  for (const j of split) {
    if (j === cost || (j.y === cost.y && j.x >= title.x - 3)) { out.push(j.y === cost.y ? { ...j, size } : j); continue; }
    if (!inTable(j)) { out.push(j); continue; }
    if (isNum(j)) { out.push({ ...j, x: col - j.text.length, right: col, size }); continue; }
    const row = names.filter((k) => k.y === j.y).sort((a, b) => a.x - b.x);
    if (row[0] !== j) continue; // 뒤 조각은 첫 조각에 합친다
    const text = row.map((k) => k.text).join('・');
    const num = split.find((k) => k.y === j.y && inTable(k) && isNum(k));
    const right = num ? col - num.text.length : Math.max(...row.map((k) => k.right));
    out.push({ ...j, text, x: left, right, size, align: 'left', ...(row.length > 1 || glued.has(j.y) ? { refill: true } : {}) });
  }
  return out;
}

/** 웹 추가: 전투 준비 화면(위에 이름 세 칸, 왼쪽에 HP·BP·BE). 「57」+아랫줄「/80」을 한 줄로 합쳐 이름 가운데에, 글자 크기는 하나로. */
export function battleTable<T extends Job>(jobs: T[]): T[] {
  const labels = ['HP', 'BP', 'BE'].map((t) => jobs.find((j) => j.text === t));
  if (labels.some((l) => !l) || new Set(labels.map((l) => l!.x)).size !== 1) return jobs;
  const top = labels[0]!.y - 1;
  const bottom = labels[2]!.y + 1;
  const heads = jobs.filter((j) => j.y === top);
  if (heads.length === 0) return jobs;
  const cols = heads.map((h) => (h.x + h.right) / 2);
  const size = 34;
  const used = new Set<T>();
  const out: T[] = [];
  for (const j of jobs) {
    if (used.has(j)) continue;
    if (j.y < top || j.y > bottom) { out.push(j); continue; }
    if (!/^\d+$/.test(j.text)) { out.push({ ...j, size }); continue; }
    const tail = jobs.find((k) => k.y === j.y + 1 && /^\/\d+$/.test(k.text) && Math.abs(k.x - j.x) <= 2);
    if (tail) used.add(tail);
    const mid = (j.x + j.right) / 2;
    const c = cols.reduce((b, v) => (Math.abs(v - mid) < Math.abs(b - mid) ? v : b));
    out.push({ ...j, text: j.text + (tail?.text ?? ''), x: c - 3, right: c + 3, center: true, size });
  }
  return out;
}
