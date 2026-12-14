import { describe, expect, it } from 'vitest';
import { covers, planTitle } from '../../src/text/title';

/** 줄 번호 → 6번 칸부터 놓인 글자(빈칸 ' ', 탁점 '゛'). */
function screen(rows: Record<number, string>) {
  return (x: number, y: number): string => {
    const r = rows[y];
    if (!r) return ' ';
    return r[x - 6] ?? ' ';
  };
}

describe('planTitle (타이틀 일본어 메뉴 → 한국어)', () => {
  it('데이터 관리 메뉴의 세 줄을 바꾼다', () => {
    const jobs = planTitle(screen({
      19: '      ゛',
      20: '------データ かんり-------',
      21: '      ゛',
      22: '   ●● データを うつす ●●',
      23: '      ゛',
      24: '      データを けす',
    }), 18);
    expect(jobs.map((j) => [j.text, j.x, j.right, j.y])).toEqual([
      ['기록 관리', 12, 19, 20],
      ['기록 복사', 12, 20, 22],
      ['기록 지우기', 12, 19, 24],
    ]);
    // 탁점은 지운다.
    expect(jobs[0].erase).toEqual([{ x: 12, y: 19 }]);
  });

  it('복사 화면: 질문과 숫자가 든 선택지', () => {
    const jobs = planTitle(screen({
      19: '   ゛ ゛',
      20: '---どのデータを うつしますか?---',
      22: ' ●● データ1をデータ2へ ●●',
    }), 18);
    expect(jobs.map((j) => j.text)).toEqual(['어느 기록을 복사할까요?', '기록 1을 기록 2로']);
    expect(jobs[0].erase).toEqual([{ x: 9, y: 19 }, { x: 11, y: 19 }]);
  });

  it('2번 기록은 조사가 「를」이다', () => {
    const jobs = planTitle(screen({ 22: ' データ2を データ1へ' }), 18);
    expect(jobs[0].text).toBe('기록 2를 기록 1로');
  });

  it('지우기 질문과 확인', () => {
    const jobs = planTitle(screen({
      20: '---どのデータを けしますか?',
      21: '',
      22: '    データ1を けしますか?',
    }), 18);
    expect(jobs.map((j) => j.text)).toEqual(['어느 기록을 지울까요?', '기록 1을 지울까요?']);
  });

  it('예/아니요는 따로 떨어진 낱말일 때만', () => {
    const jobs = planTitle(screen({ 22: '         はい', 24: '         いいえ' }), 18);
    expect(jobs.map((j) => [j.text, j.x, j.right])).toEqual([['예', 15, 17], ['아니요', 15, 18]]);
  });

  it('기록 고르기 줄은 「データ1」 부분만 바꾸고 장 제목은 둔다', () => {
    const jobs = planTitle(screen({ 20: '●●データ1 ¤¤ ¤¤¤¤¤¤¤¤●●' }), 17);
    expect(jobs.map((j) => [j.text, j.x, j.right, j.center])).toEqual([['기록 1', 8, 12, false]]);
  });

  it('「기록 1」은 왼쪽 커서 구슬에 붙지 않게 반 칸 띄운다', () => {
    const jobs = planTitle(screen({ 20: '●●データ1 ¤¤ ¤¤¤¤¤¤¤¤●●' }), 17);
    expect(jobs[0].indent).toBe(16);
  });

  it('기록 고르기 아래 「さいしょから」는 「처음부터」', () => {
    const jobs = planTitle(screen({ 22: '       さいしょから' }), 17);
    expect(jobs.map((j) => [j.text, j.x, j.right, j.center])).toEqual([['처음부터', 13, 19, false]]);
  });

  it('모르는 글자가 섞인 줄과 다른 장면은 건드리지 않는다', () => {
    expect(planTitle(screen({ 20: 'データ¤かんり' }), 18)).toEqual([]);
    expect(planTitle(screen({ 20: 'データ かんり' }), 3)).toEqual([]);
  });
});

describe('covers (덧그리기 줄 숨기기)', () => {
  const jobs = [{ text: '기록 관리', x: 12, right: 19, y: 20, center: true, erase: [{ x: 12, y: 19 }] }];
  it('바꾼 줄과 겹치는 줄, 지운 탁점 줄은 숨긴다', () => {
    expect(covers(jobs, { text: '중 가콜동', x: 12, y: 20, right: 19 })).toBe(true);
    expect(covers(jobs, { text: '꿈', x: 12, y: 19, right: 13 })).toBe(true);
  });
  it('겹치지 않는 줄은 그대로', () => {
    expect(covers(jobs, { text: '복부주공가도', x: 13, y: 22, right: 19 })).toBe(false);
    expect(covers(jobs, { text: '고! 나메크성!', x: 19, y: 20, right: 26 })).toBe(false);
  });
});
