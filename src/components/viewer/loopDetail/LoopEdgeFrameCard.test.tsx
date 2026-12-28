import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LoopEdgeFrameCard } from './LoopEdgeFrameCard';

function setup(over: Partial<React.ComponentProps<typeof LoopEdgeFrameCard>> = {}) {
  const onNudge = vi.fn();
  render(
    <LoopEdgeFrameCard
      edge='a'
      seconds={83.456}
      frameNumber={2501}
      fps={29.97}
      url='/img.jpg'
      loading={false}
      layout='row'
      mirror
      onNudge={onNudge}
      {...over}
    />
  );
  return { onNudge, card: screen.getByTestId(`loop-frame-card-${over.edge ?? 'a'}`) };
}

describe('LoopEdgeFrameCard', () => {
  it('A: ラベル・時刻・コマ番号と fps（小数 2 桁）', () => {
    setup();
    expect(screen.getByText('A 端')).toBeTruthy();
    expect(screen.getByText('00:01:23.456')).toBeTruthy();
    expect(screen.getByText('#2501 @29.97fps')).toBeTruthy();
    expect(screen.getByText('A')).toBeTruthy();
  });

  it('B: 直前コマの番号とバッジ、整数 fps はそのまま', () => {
    setup({ edge: 'b', frameNumber: 3040, fps: 30, mirror: false });
    expect(screen.getByText('直前コマ #3040 @30fps')).toBeTruthy();
    expect(screen.getByText('B の直前')).toBeTruthy();
  });

  it('±1 コマで onNudge に向きを渡す', () => {
    const { onNudge } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'A を 1 コマ戻す' }));
    expect(onNudge).toHaveBeenLastCalledWith(-1);
    fireEvent.click(screen.getByRole('button', { name: 'A を 1 コマ進める' }));
    expect(onNudge).toHaveBeenLastCalledWith(1);
  });

  it('鏡像: A（mirror）は情報がサムネの前、B はサムネが情報の前', () => {
    setup({ mirror: true });
    const a = screen.getByTestId('loop-frame-card-a');
    expect(a.firstElementChild?.textContent).toContain('A 端');
    expect(a.lastElementChild?.querySelector('img')).toBeTruthy();
  });

  it('B（mirror なし）はサムネが先', () => {
    setup({ edge: 'b', mirror: false, frameNumber: 1 });
    const b = screen.getByTestId('loop-frame-card-b');
    expect(b.firstElementChild?.querySelector('img')).toBeTruthy();
    expect(b.lastElementChild?.textContent).toContain('B 端');
  });

  it('読み込み中は画像を薄くし、画像が無ければ img を出さない', () => {
    setup({ loading: true });
    expect(screen.getByRole('img', { name: 'A のコマ' }).className).toContain('opacity-50');
  });

  it('画像が無いときは img を出さない', () => {
    setup({ url: null, loading: true });
    expect(screen.queryByRole('img')).toBeNull();
  });
});
