// 웹 추가: 대사 창으로 잡히지 않은 화면 글자(카드 이벤트, 전투 메시지, 기술 이름)를
// 넣어 둔 대사 파일의 "ROM 원문 → 다듬은 문장" 대응으로 고쳐 쓴다.
// 대사 파일은 비공개라 대응표는 실행 중에만 만든다.
import { attach, fixRom, fixText, josa } from './pret';
import { formatTemplate, NAME_SLOTS } from './caption';
import { decodeRaw, hexBytes } from './romtext';

export interface Run { text: string; x: number; y: number; /** 끝 칸 다음(덧그리기 줄에만 있음). */ right?: number }

interface Entry { rule: number; idx: number; out: string }
interface Pattern { re: RegExp; slots: string[]; rule: number; idx: number; out: string }

/** 맞춰 볼 때는 한글·숫자·영문만 본다(띄어쓰기·문장부호는 화면에서 다르게 읽힐 수 있음). */
const norm = (s: string) => s.replace(/[^가-힣0-9A-Za-z]/g, '');

const PLACE = /\{([ABC]|N[123])\}/g;

/** 다듬은 문장을 원문 줄 수에 맞게 나눈다. 줄 수가 같으면 그대로, 다르면 원문 줄 길이 비율로. */
function balance(raw: string[], text: string): string[] {
  const lines = text.split('|');
  if (lines.length === raw.length) return lines.map((l) => l.replace(/\s+/g, ' ').trim());
  const words = text.split('|').join(' ').split(/\s+/).filter((w) => w !== '');
  const weights = raw.map((l) => norm(l.replace(PLACE, 'xx')).length);
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const total = words.reduce((a, w) => a + w.length, 0);
  const out: string[] = [];
  let wi = 0;
  let acc = 0;
  for (let i = 0; i < raw.length; i++) {
    if (weights[i] === 0) { out.push(''); continue; }
    acc += weights[i];
    const goal = (total * acc) / sum;
    const cur: string[] = [];
    let used = out.join('').replace(/ /g, '').length;
    while (wi < words.length && (cur.length === 0 || used + words[wi].length / 2 <= goal || i === raw.length - 1)) {
      used += words[wi].length;
      cur.push(words[wi++]);
    }
    out.push(cur.join(' '));
  }
  return out;
}

export class Rewriter {
  private words: RegExp | null = null;
  private wordMap = new Map<string, string>();
  private exact = new Map<string, Entry[]>();
  private keys: string[] = [];
  private patterns: Pattern[] = [];
  private menu = new Set<string>();

  constructor(tsv: string) {
    const rows = tsv.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.split('\t')).filter((r) => r.length >= 3)
      .map(([k, b, t, ...rest]) => [k, b, fixText(t), ...rest]);
    const names = new Map<number, string>();
    for (const [key, bytes, text] of rows) {
      if (!key.startsWith('N')) continue;
      const raw = decodeRaw(hexBytes(bytes)).trim();
      names.set(Number(key.slice(1)), raw);
      if (!text || norm(raw).length < 2 || raw === text) continue;
      if (text.endsWith(raw)) continue; // 오공 → 손오공 같은 성 붙이기는 좁은 칸에서 하지 않는다
      this.wordMap.set(norm(raw), text);
    }
    const sorted = [...this.wordMap.keys()].sort((a, b) => b.length - a.length);
    if (sorted.length > 0) {
      // 한 번에 바꾼다(에네르기파→에너지파, 가메하메파→에네르기파가 서로 다시 바뀌지 않게).
      // 화면에서는 글자 사이에 띄어쓰기가 끼거나 빠질 수 있다.
      // 열쇠는 norm()을 거쳐 한글·숫자·영문뿐이라 정규식 특수문자가 없다.
      // 장 이름(고! 나메크성!)처럼 글자 사이에 문장부호가 낀 이름표도 있다.
      const alt = sorted.map((k) => [...k].join('[!?,.]? ?')).join('|');
      this.words = new RegExp(`(^|[^가-힣])(${alt})(으로|로|[이가을를은는과와])?([!?]*)(?![가-힣])`, 'g');
    }
    const fixed = NAME_SLOTS.map((n) => names.get(n) ?? '');
    const menu = (this.menu = new Set([...names.values()].map(norm)));

    rows.forEach(([key, bytes, text], rule) => {
      if (key.startsWith('N') || !text || !bytes) return;
      const raw = decodeRaw(hexBytes(bytes)).replace(/\{F([1-9])\}/g, (_m, d: string) => fixed[Number(d) - 1])
        .split('「').join(' ').split('」').join(' ')
        // 화면 읽기(Hangul.scan)가 고쳐 읽는 글자와 맞춘다.
        .split('가까은').join('가까운').split('보내주였').join('보내주었').split('없어지지안').join('없어지지않');
      const rawLines = raw.split('|');
      const polished = text.split('「').join('“').split('」').join('”');
      // 줄 수가 같거나 한 줄짜리만 줄 단위로 맞춘다(억지로 나누면 문장이 엉뚱하게 끊긴다).
      if (rawLines.length > 1 && polished.split('|').length !== rawLines.length) return;
      const outLines = balance(rawLines, polished);
      rawLines.forEach((line, idx) => {
        const out = outLines[idx] ?? '';
        if (PLACE.test(line)) {
          PLACE.lastIndex = 0;
          const slots: string[] = [];
          let src = '';
          let last = 0;
          for (const m of line.matchAll(PLACE)) {
            src += norm(line.slice(last, m.index)).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            src += m[1][0] === 'N' ? '(\\d*)' : '([가-힣A-Za-z]+?)';
            slots.push(m[1]);
            last = m.index + m[0].length;
          }
          src += norm(line.slice(last));
          if (norm(line.replace(PLACE, '')).length >= 2) {
            this.patterns.push({ re: new RegExp(`^${src}$`), slots, rule, idx, out });
          }
          return;
        }
        const k = norm(line);
        // 메뉴 낱말(이름표에 있는 말)이나 너무 짧은 줄은 다른 화면에도 나오므로 문장으로 보지 않는다.
        if (menu.has(k) || [...k].filter((c) => c >= '가' && c <= '힣').length < 3) return;
        let list = this.exact.get(k);
        if (!list) this.exact.set(k, (list = []));
        list.push({ rule, idx, out });
      });
    });
    this.keys = [...this.exact.keys()].sort();
  }

  /** 화면 한 줄씩(위에서 아래 순서) 고친 글을 돌려준다. */
  lines(runs: Run[]): string[] {
    const cands = runs.map((r) => this.candidates(norm(r.text)));
    return runs.map((run, i) => {
      const list = cands[i];
      if (list.length === 0) return this.fallback(run.text).trim();
      let pick = list[0];
      if (list.length > 1 && new Set(list.map((e) => e.out)).size > 1) {
        // 여러 대사에 나오는 줄: 위아래 줄로 어느 대사인지 확인될 때만 바꾼다(아니면 잔상이 된다).
        let best = 0;
        let found = false;
        for (const e of list) {
          let score = 0;
          for (let j = 0; j < runs.length; j++) {
            if (j === i || Math.abs(runs[j].x - run.x) > 2) continue;
            const dy = runs[j].y - run.y;
            if (dy === 0 || Math.abs(dy) > 6) continue;
            if (cands[j].some((o) => o.rule === e.rule && o.idx - e.idx === Math.sign(dy) * Math.abs(o.idx - e.idx) && o.idx !== e.idx)) score++;
          }
          if (score > best) { best = score; pick = e; found = true; }
        }
        if (!found) return this.fallback(run.text).trim();
      }
      return pick.out;
    });
  }

  private memo = new Map<string, Entry[]>();

  /** 같은 화면 줄은 프레임마다 반복되므로 결과를 기억한다(아이폰 한 프레임 16.7ms 안에 들게). */
  private candidates(n: string): Entry[] {
    let hit = this.memo.get(n);
    if (hit) return hit;
    hit = this.search(n);
    if (this.memo.size > 2000) this.memo.clear();
    this.memo.set(n, hit);
    return hit;
  }

  private search(n: string): Entry[] {
    if (n.length < 2) return [];
    const hit = this.exact.get(n);
    if (hit) return hit;
    for (const p of this.patterns) {
      const m = p.re.exec(n);
      if (!m) continue;
      const who = ['', '', ''];
      const num = ['', '', ''];
      p.slots.forEach((s, i) => {
        const v = m[i + 1];
        if (s[0] === 'N') num[Number(s[1]) - 1] = v;
        else who['ABC'.indexOf(s)] = this.name(v);
      });
      return [{ rule: p.rule, idx: p.idx, out: formatTemplate(p.out, who, num).replace(/\s+/g, ' ').trim() }];
    }
    // 한 자씩 찍히는 중: 원문 앞부분과 같으면 다듬은 문장도 같은 비율만큼.
    if (this.menu.has(n) || [...n].filter((c) => c >= '가' && c <= '힣').length < 3) return [];
    let lo = 0;
    let hi = this.keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.keys[mid] < n) lo = mid + 1;
      else hi = mid;
    }
    const out: Entry[] = [];
    for (let i = lo; i < this.keys.length && this.keys[i].startsWith(n); i++) {
      for (const e of this.exact.get(this.keys[i])!) {
        const len = Math.max(1, Math.round((e.out.length * n.length) / this.keys[i].length));
        out.push({ rule: e.rule, idx: e.idx, out: e.out.slice(0, len) });
      }
      if (out.length > 8) break;
    }
    // 앞부분이 여러 대사와 같으면 어느 대사인지 모르므로 고치지 않는다.
    return new Set(out.map((e) => e.rule)).size === 1 ? out : [];
  }

  private name(raw: string): string {
    return this.wordMap.get(raw) ?? fixRom(raw);
  }

  /** 대응하는 문장이 없으면 이름만 고치고 조사를 맞춘다. */
  private fallback(text: string): string {
    // 대사 파일 이름표로 바꾼 부분은 표시해 두고, 나머지에만 기본 교정을 한다(두 번 바뀌지 않게).
    const done: string[] = [];
    const s = this.words
      ? text.replace(this.words, (_m, pre: string, word: string, tail: string | undefined, punct: string) => {
        const to = this.wordMap.get(norm(word)) ?? word;
        done.push(attach(to, tail ?? '') + (/[!?]$/.test(to) && !tail ? '' : punct));
        return pre + '' + (done.length - 1) + '';
      })
      : text;
    return josa(fixRom(s)).replace(/(\d+)/g, (_m, i: string) => done[Number(i)]);
  }
}
