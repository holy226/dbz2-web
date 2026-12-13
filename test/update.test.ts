import { describe, expect, test } from 'vitest';
import { watchUpdate } from '../src/update';

function fakeSw(controller: object | null) {
  const t = new EventTarget() as EventTarget & { controller: object | null };
  t.controller = controller;
  return t;
}

describe('새 판 알림', () => {
  test('이미 서비스 워커가 있던 페이지에서 바뀌면 알린다', () => {
    const sw = fakeSw({});
    let n = 0;
    watchUpdate(sw, () => n++);
    sw.dispatchEvent(new Event('controllerchange'));
    expect(n).toBe(1);
  });
  test('처음 설치(원래 없던 것)는 새 판이 아니다', () => {
    const sw = fakeSw(null);
    let n = 0;
    watchUpdate(sw, () => n++);
    sw.dispatchEvent(new Event('controllerchange'));
    expect(n).toBe(0);
  });
  test('여러 번 바뀌어도 한 번만 알린다', () => {
    const sw = fakeSw({});
    let n = 0;
    watchUpdate(sw, () => n++);
    sw.dispatchEvent(new Event('controllerchange'));
    sw.dispatchEvent(new Event('controllerchange'));
    expect(n).toBe(1);
  });
});

import { checkUpdate } from '../src/update';

describe('새 판 확인', () => {
  test('받을 판이 없으면 none', async () => {
    const reg = { update: async () => {}, installing: null, waiting: null };
    expect(await checkUpdate(reg, fakeSw({}), 50)).toBe('none');
  });
  test('받는 중이면 교체를 기다렸다가 ready', async () => {
    const sw = fakeSw({});
    const reg = { update: async () => { setTimeout(() => sw.dispatchEvent(new Event('controllerchange')), 10); }, installing: {}, waiting: null };
    expect(await checkUpdate(reg, sw, 500)).toBe('ready');
  });
  test('교체가 너무 오래 걸리면 ready로 보고 다시 연다', async () => {
    const reg = { update: async () => {}, installing: {}, waiting: null };
    expect(await checkUpdate(reg, fakeSw({}), 30)).toBe('ready');
  });
});
