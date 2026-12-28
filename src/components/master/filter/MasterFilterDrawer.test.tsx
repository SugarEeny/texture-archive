import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MasterFilterDrawer } from './MasterFilterDrawer';
import type { MasterFilterDef, MasterFilterValues } from '@/utils/masterFilter/types';

/** テスト用の最小フィクスチャ型 */
interface Item {
  id: string;
}

const rolesDef: MasterFilterDef<Item> = {
  kind: 'multi',
  key: 'roles',
  label: '役割',
  options: [{ id: 'illustrator', label: 'イラスト' }],
  resolveLabel: (id) => (id === 'illustrator' ? 'イラスト' : null),
  valuesOf: () => []
};

const defs: readonly MasterFilterDef<Item>[] = [rolesDef];

function renderDrawer(
  overrides: {
    values?: MasterFilterValues;
    activeCount?: number;
    onClose?: () => void;
    clearAll?: () => void;
  } = {}
) {
  const onClose = overrides.onClose ?? vi.fn();
  const clearAll = overrides.clearAll ?? vi.fn();
  const setValue = vi.fn();
  const toggleMulti = vi.fn();
  render(
    <MasterFilterDrawer
      panelRef={createRef<HTMLDivElement>()}
      onClose={onClose}
      defs={defs}
      count={{ shown: 12, total: 348 }}
      values={overrides.values ?? {}}
      setValue={setValue}
      toggleMulti={toggleMulti}
      clearAll={clearAll}
      activeCount={overrides.activeCount ?? 0}
    />
  );
  return { onClose, clearAll, setValue, toggleMulti };
}

describe('MasterFilterDrawer', () => {
  it('ヘッダーに絞り込みの見出しと現在の件数を出す', () => {
    renderDrawer();
    expect(screen.getByRole('dialog', { name: '絞り込み' })).toBeInTheDocument();
    expect(screen.getByText('12件')).toBeInTheDocument();
  });

  it('フッターに shown / total 件を表示中を出す', () => {
    renderDrawer();
    expect(screen.getByText('12 / 348件を表示中')).toBeInTheDocument();
  });

  it('activeCount が0のときは「すべてクリア」を出さない', () => {
    renderDrawer({ activeCount: 0 });
    expect(screen.queryByRole('button', { name: 'すべてクリア' })).not.toBeInTheDocument();
  });

  it('activeCount が1以上のときは「すべてクリア」を出し、押すと clearAll が呼ばれる', async () => {
    const user = userEvent.setup();
    const { clearAll } = renderDrawer({ activeCount: 1 });
    const button = screen.getByRole('button', { name: 'すべてクリア' });
    await user.click(button);
    expect(clearAll).toHaveBeenCalledTimes(1);
  });

  it('× ボタンを押すと onClose が呼ばれる', async () => {
    const user = userEvent.setup();
    const { onClose } = renderDrawer();
    await user.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('本体に defs から生成したセクションを描画する', () => {
    renderDrawer();
    expect(screen.getByText('役割')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'イラスト' })).toBeInTheDocument();
  });
});
