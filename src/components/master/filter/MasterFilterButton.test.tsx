import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MasterFilterButton } from './MasterFilterButton';
import type { MasterFilterDef } from '@/utils/masterFilter/types';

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

function renderButton(activeCount = 0) {
  const clearAll = vi.fn();
  const setValue = vi.fn();
  const toggleMulti = vi.fn();
  render(
    <MasterFilterButton
      defs={defs}
      count={{ shown: 12, total: 348 }}
      values={{}}
      setValue={setValue}
      toggleMulti={toggleMulti}
      clearAll={clearAll}
      activeCount={activeCount}
    />
  );
  return { clearAll, setValue, toggleMulti };
}

describe('MasterFilterButton', () => {
  it('押すとドロワーが開き、もう一度押すと閉じる', async () => {
    const user = userEvent.setup();
    renderButton();
    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    expect(await screen.findByRole('dialog', { name: '絞り込み' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    expect(screen.queryByRole('dialog', { name: '絞り込み' })).not.toBeInTheDocument();
  });

  it('Esc キーで閉じる', async () => {
    const user = userEvent.setup();
    renderButton();
    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    expect(await screen.findByRole('dialog', { name: '絞り込み' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: '絞り込み' })).not.toBeInTheDocument();
  });

  it('× ボタンで閉じる', async () => {
    const user = userEvent.setup();
    renderButton();
    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    expect(await screen.findByRole('dialog', { name: '絞り込み' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '閉じる' }));
    expect(screen.queryByRole('dialog', { name: '絞り込み' })).not.toBeInTheDocument();
  });

  it('外側クリックで閉じ、背後の要素の onClick は発火しない', async () => {
    const outsideClick = vi.fn();
    const user = userEvent.setup();
    render(
      <>
        <button onClick={outsideClick}>外側の行</button>
        <MasterFilterButton
          defs={defs}
          count={{ shown: 12, total: 348 }}
          values={{}}
          setValue={vi.fn()}
          toggleMulti={vi.fn()}
          clearAll={vi.fn()}
          activeCount={0}
        />
      </>
    );
    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    expect(await screen.findByRole('dialog', { name: '絞り込み' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '外側の行' }));
    expect(screen.queryByRole('dialog', { name: '絞り込み' })).not.toBeInTheDocument();
    expect(outsideClick).not.toHaveBeenCalled();
  });

  it('条件が効いていなければバッジを出さず aria-label は「絞り込み」', () => {
    renderButton(0);
    const button = screen.getByRole('button', { name: '絞り込み' });
    expect(button).toHaveAccessibleName('絞り込み');
  });

  it('条件が効いているときだけバッジと aria-label「絞り込み（N件適用中）」を出す', () => {
    renderButton(2);
    expect(screen.getByRole('button', { name: '絞り込み（2件適用中）' })).toBeInTheDocument();
  });

  it('controlled: open props に従い、内部 state を使わず onOpenChange を呼ぶ', async () => {
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    render(
      <MasterFilterButton
        defs={defs}
        count={{ shown: 12, total: 348 }}
        values={{}}
        setValue={vi.fn()}
        toggleMulti={vi.fn()}
        clearAll={vi.fn()}
        activeCount={0}
        open={false}
        onOpenChange={onOpenChange}
      />
    );
    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    expect(onOpenChange).toHaveBeenCalledWith(true);
    // open props が false のままなので、内部で勝手には開かない
    expect(screen.queryByRole('dialog', { name: '絞り込み' })).not.toBeInTheDocument();
  });

  function ControlledWrapper() {
    const [open, setOpen] = useState(false);
    return (
      <MasterFilterButton
        defs={defs}
        count={{ shown: 12, total: 348 }}
        values={{}}
        setValue={vi.fn()}
        toggleMulti={vi.fn()}
        clearAll={vi.fn()}
        activeCount={0}
        open={open}
        onOpenChange={setOpen}
      />
    );
  }

  it('controlled: ボタン・Esc・× で開閉が反映される', async () => {
    const user = userEvent.setup();
    render(<ControlledWrapper />);
    expect(screen.queryByRole('dialog', { name: '絞り込み' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    expect(await screen.findByRole('dialog', { name: '絞り込み' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: '絞り込み' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    await user.click(screen.getByRole('button', { name: '閉じる' }));
    expect(screen.queryByRole('dialog', { name: '絞り込み' })).not.toBeInTheDocument();
  });

  describe('ブラウザの戻る', () => {
    const depth = () => (history.state as { __modalDepth?: number } | null)?.__modalDepth ?? 0;

    beforeEach(() => {
      // 前のテストが残した印付きエントリの上で始めない（リセット自体は setup.ts が行う）
      history.pushState({}, '');
    });

    it('開いている間に戻るとドロワーだけ閉じる', async () => {
      const user = userEvent.setup();
      renderButton();
      await user.click(screen.getByRole('button', { name: '絞り込み' }));
      expect(await screen.findByRole('dialog', { name: '絞り込み' })).toBeInTheDocument();

      act(() => history.back());

      await waitFor(() =>
        expect(screen.queryByRole('dialog', { name: '絞り込み' })).not.toBeInTheDocument()
      );
    });

    it('Esc で閉じると積んだ段を巻き戻す', async () => {
      const user = userEvent.setup();
      renderButton();
      await user.click(screen.getByRole('button', { name: '絞り込み' }));
      expect(depth()).toBe(1);

      await user.keyboard('{Escape}');

      await waitFor(() => expect(depth()).toBe(0));
    });
  });
});
