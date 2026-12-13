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
