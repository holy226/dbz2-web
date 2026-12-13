// 새 판(서비스 워커 교체) 알림. 원래 서비스 워커가 있던 페이지에서 교체될 때만 새 판이다.
type SwLike = EventTarget & { controller: object | null };

export function watchUpdate(sw: SwLike, onReady: () => void): void {
  if (!sw.controller) return;
  let done = false;
  sw.addEventListener('controllerchange', () => {
    if (done) return;
    done = true;
    onReady();
  });
}

type RegLike = { update(): Promise<unknown>; installing: object | null; waiting: object | null };

/** 서버에 새 판이 있는지 묻는다. 있으면 교체(최대 wait ms)를 기다린 뒤 'ready'. */
export async function checkUpdate(reg: RegLike, sw: SwLike, wait = 10000): Promise<'ready' | 'none'> {
  const changed = new Promise<void>((res) => {
    sw.addEventListener('controllerchange', () => res(), { once: true });
    setTimeout(res, wait);
  });
  await reg.update();
  if (!reg.installing && !reg.waiting) return 'none';
  await changed;
  return 'ready';
}
