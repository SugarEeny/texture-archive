import { useRef } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { useOutsideClickCapture } from './useOutsideClickCapture';

interface HarnessProps {
  enabled: boolean;
  onOutside: () => void;
  onBackground: () => void;
  onInside: () => void;
}

function Harness({ enabled, onOutside, onBackground, onInside }: HarnessProps) {
  const ref = useRef<HTMLDivElement>(null);
  useOutsideClickCapture(ref, enabled, onOutside);
  return (
    <div>
      <div ref={ref}>
        <button onClick={onInside}>内側のボタン</button>
      </div>
      <button onClick={onBackground}>外側のボタン</button>
    </div>
  );
}

const setup = (enabled: boolean) => {
  const spies = { onOutside: vi.fn(), onBackground: vi.fn(), onInside: vi.fn() };
  render(<Harness enabled={enabled} {...spies} />);
  return spies;
};

describe('useOutsideClickCapture', () => {
  it('外側クリックはコールバックへ振り替えられ、背後のハンドラは発火しない', async () => {
    const { onOutside, onBackground } = setup(true);

    await userEvent.click(screen.getByRole('button', { name: '外側のボタン' }));

    expect(onOutside).toHaveBeenCalledTimes(1);
    expect(onBackground).not.toHaveBeenCalled();
  });

  it('内側クリックは素通しする（フォームの操作を妨げない）', async () => {
    const { onOutside, onInside } = setup(true);

    await userEvent.click(screen.getByRole('button', { name: '内側のボタン' }));

    expect(onOutside).not.toHaveBeenCalled();
    expect(onInside).toHaveBeenCalledTimes(1);
  });

  it('enabled=false のあいだは何も横取りしない', async () => {
    const { onOutside, onBackground } = setup(false);

    await userEvent.click(screen.getByRole('button', { name: '外側のボタン' }));

    expect(onOutside).not.toHaveBeenCalled();
    expect(onBackground).toHaveBeenCalledTimes(1);
  });

  // 内側でレイアウトが変化し（例: タブ切替でフォームが縮む）mouseup が背後で起きた場合、
  // ブラウザは click を mousedown/mouseup の最近共通祖先（= document.body）へ発火する。
  // target だけを見ると「外側」に誤判定するため、押し始めの位置で判定する必要がある
  it('内側で押し始めた click は、mouseup 側が外側にずれても外側扱いしない（レイアウトシフト再現）', async () => {
    const { onOutside } = setup(true);
    const insideButton = screen.getByRole('button', { name: '内側のボタン' });

    fireEvent.pointerDown(insideButton);
    fireEvent.click(document.body);

    expect(onOutside).not.toHaveBeenCalled();
  });

  it('外側で押し始めた click は、target が外側なら従来どおり onOutside を呼ぶ（回帰ガード）', async () => {
    const { onOutside } = setup(true);
    const backgroundButton = screen.getByRole('button', { name: '外側のボタン' });

    fireEvent.pointerDown(backgroundButton);
    fireEvent.click(backgroundButton);

    expect(onOutside).toHaveBeenCalledTimes(1);
  });
});
