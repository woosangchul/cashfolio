import type { MouseEvent, PointerEvent } from 'react';

const backdropDownTargets = new WeakSet<EventTarget>();

/**
 * 모달 내부(입력창 등)에서 드래그해 바깥 배경에서 마우스를 뗐을 때
 * click 이벤트가 배경에서 발생한 것으로 처리되어 모달이 닫히는 문제를 방지합니다.
 */
export function getBackdropCloseProps(onClose: () => void) {
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.target === e.currentTarget) {
        backdropDownTargets.add(e.currentTarget);
      } else {
        backdropDownTargets.delete(e.currentTarget);
      }
    },
    onClick: (e: MouseEvent<HTMLElement>) => {
      const startedOnBackdrop = backdropDownTargets.has(e.currentTarget);
      backdropDownTargets.delete(e.currentTarget);
      if (startedOnBackdrop && e.target === e.currentTarget) {
        onClose();
      }
    },
  };
}
