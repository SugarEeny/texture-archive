import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { RotationAwareSlider } from './RotationAwareSlider';
import { ViewerRotationContext } from '../../contexts/ViewerRotationContext';
import type { ViewerRotation } from '../../hooks/viewer/viewerRotation';

function setup(rotation: ViewerRotation) {
  const onValueChange = vi.fn();
  const onValueCommit = vi.fn();
  const onPointerDown = vi.fn();
  render(
    <ViewerRotationContext.Provider value={rotation}>
      <RotationAwareSlider
        aria-label='シーク'
        value={[0]}
        max={100}
        step={1}
        onValueChange={onValueChange}
        onValueCommit={onValueCommit}
        onPointerDown={onPointerDown}
      />
    </ViewerRotationContext.Provider>
  );
  const root = screen.getByLabelText('シーク');
  root.getBoundingClientRect = () =>
    ({ left: 100, top: 20, width: 40, height: 200, right: 140, bottom: 220 }) as DOMRect;
  root.setPointerCapture = vi.fn();
  root.hasPointerCapture = vi.fn(() => true);
  root.releasePointerCapture = vi.fn();
  return { root, onValueChange, onValueCommit, onPointerDown };
}

describe('RotationAwareSlider', () => {
  it('rotation 90: pointerdown の clientY から値を求める', () => {
    const { root, onValueChange, onPointerDown } = setup(90);
    fireEvent.pointerDown(root, { pointerId: 1, clientX: 5, clientY: 120 });
    expect(onValueChange).toHaveBeenCalledWith([50]);
    expect(onPointerDown).toHaveBeenCalled();
  });
  it('rotation 90: move で追従し、up で最後の値を commit する', () => {
    const { root, onValueChange, onValueCommit } = setup(90);
    fireEvent.pointerDown(root, { pointerId: 1, clientX: 5, clientY: 20 });
    fireEvent.pointerMove(root, { pointerId: 1, clientX: 5, clientY: 170 });
    expect(onValueChange).toHaveBeenLastCalledWith([75]);
    fireEvent.pointerUp(root, { pointerId: 1, clientX: 5, clientY: 170 });
    expect(onValueCommit).toHaveBeenCalledWith([75]);
  });
  it('rotation 0: 横取りせず Radix に任せる（clientX で計算される）', () => {
    const { root, onValueChange } = setup(0);
    fireEvent.pointerDown(root, { pointerId: 1, clientX: 120, clientY: 999 });
    expect(onValueChange).toHaveBeenCalledWith([50]);
  });
});
