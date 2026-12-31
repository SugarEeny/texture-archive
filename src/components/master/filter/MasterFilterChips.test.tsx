import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MasterFilterChips } from './MasterFilterChips';

describe('MasterFilterChips', () => {
  it('chips が0件なら何も描画しない', () => {
    const { container } = render(
      <MasterFilterChips chips={[]} onClear={vi.fn()} onClearAll={vi.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('各チップの文言と × ボタンを描画する', () => {
    render(
      <MasterFilterChips
        chips={[{ key: 'roles', label: '役割: イラスト・声優' }]}
        onClear={vi.fn()}
        onClearAll={vi.fn()}
      />
    );
    expect(screen.getByText('役割: イラスト・声優')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '「役割: イラスト・声優」を外す' })
    ).toBeInTheDocument();
  });

  it('× ボタンをクリックすると onClear(key) が呼ばれる', async () => {
    const onClear = vi.fn();
    const user = userEvent.setup();
    render(
      <MasterFilterChips
        chips={[{ key: 'roles', label: '役割: イラスト' }]}
        onClear={onClear}
        onClearAll={vi.fn()}
      />
    );
    await user.click(screen.getByRole('button', { name: '「役割: イラスト」を外す' }));
    expect(onClear).toHaveBeenCalledWith('roles', undefined);
  });

  it('同じ条件の含む・除外のチップを並べ、除外の × は除外だけを外す', async () => {
    const onClear = vi.fn();
    const user = userEvent.setup();
    render(
      <MasterFilterChips
        chips={[
          { key: 'roles', label: '役割: イラスト' },
          { key: 'roles', label: '役割 除外: 声優', exclude: true }
        ]}
        onClear={onClear}
        onClearAll={vi.fn()}
      />
    );
    expect(screen.getByText('役割: イラスト')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '「役割 除外: 声優」を外す' }));
    expect(onClear).toHaveBeenCalledWith('roles', true);
  });

  it('「すべてクリア」をクリックすると onClearAll が呼ばれる', async () => {
    const onClearAll = vi.fn();
    const user = userEvent.setup();
    render(
      <MasterFilterChips
        chips={[{ key: 'roles', label: '役割: イラスト' }]}
        onClear={vi.fn()}
        onClearAll={onClearAll}
      />
    );
    await user.click(screen.getByRole('button', { name: 'すべてクリア' }));
    expect(onClearAll).toHaveBeenCalledTimes(1);
  });
});
