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
