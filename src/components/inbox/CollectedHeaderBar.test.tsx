import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CollectedHeaderBar } from './CollectedHeaderBar';
import { EMPTY_COLLECTED_FILTERS } from '../../hooks/inbox/useCollectedList';

const setupUser = () => userEvent.setup({ pointerEventsCheck: 0 });
const PLACEHOLDER = '題名・ID で絞り込み';

function Harness({
  isNarrow,
  initialSelection = false,
  onApply = vi.fn(),
  onEnter = vi.fn()
}: {
  isNarrow: boolean;
  initialSelection?: boolean;
  onApply?: () => void;
  onEnter?: () => void;
}) {
  const [selectionMode, setSelectionMode] = useState(initialSelection);
  return (
    <MemoryRouter>
      <button type='button' onClick={() => setSelectionMode((v) => !v)}>
        toggle
      </button>
      <CollectedHeaderBar
        isNarrow={isNarrow}
        selection={{
          selectionMode,
          bar: { selectedCount: 2, onClear: vi.fn(), onSelectAll: vi.fn(), onDelete: vi.fn() },
          onEnter
        }}
        filter={{
          filters: EMPTY_COLLECTED_FILTERS,
          onChange: vi.fn(),
          counts: { all: 3, unlinked: 2, linked: 1, broken: 0 },
          platforms: [],
          total: 2,
          loading: false
        }}
        onApply={onApply}
      />
    </MemoryRouter>
  );
}

describe('CollectedHeaderBar', () => {
  it('PC: 見える h1・検索・絞り込み・選択・一括反映が出て「⋯」は出ない', () => {
    render(<Harness isNarrow={false} />);
    expect(screen.getByRole('heading', { level: 1, name: '作品の取り込み' })).toHaveClass(
      'text-xl',
      'max-lg:sr-only'
    );
    expect(screen.queryByRole('navigation', { name: '取り込みの種類' })).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText(PLACEHOLDER)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '絞り込み' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '選択' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '一括反映' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument();
  });

  it('PC: 一括反映で onApply、選択で onEnter', async () => {
    const onApply = vi.fn();
    const onEnter = vi.fn();
    render(<Harness isNarrow={false} onApply={onApply} onEnter={onEnter} />);
    const user = setupUser();
    await user.click(screen.getByRole('button', { name: '一括反映' }));
    await user.click(screen.getByRole('button', { name: '選択' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onEnter).toHaveBeenCalledTimes(1);
  });

  it('SP: 「⋯」が出て、選択・一括反映ボタンは直接は出ない。メニューから一括反映できる', async () => {
    const onApply = vi.fn();
    render(<Harness isNarrow onApply={onApply} />);
    expect(screen.queryByRole('button', { name: '選択' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '一括反映' })).not.toBeInTheDocument();
    const user = setupUser();
    await user.click(screen.getByRole('button', { name: 'その他の操作' }));
    await user.click(await screen.findByRole('menuitem', { name: '一括反映' }));
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])(
    '選択モード(isNarrow=%s): 選択帯が出て、検索と絞り込みは残る',
    (isNarrow) => {
      render(<Harness isNarrow={isNarrow} initialSelection />);
      expect(screen.getByText('2件選択中')).toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: '取り込みの種類' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '一括反映' })).not.toBeInTheDocument();
      expect(screen.getByPlaceholderText(PLACEHOLDER)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '絞り込み' })).toBeInTheDocument();
    }
  );

  it('選択モードの切り替えで検索欄は作り直されない（入力途中の文字が残る）', async () => {
    render(<Harness isNarrow={false} />);
    const user = setupUser();
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    await user.type(input, '魔女');
    await user.click(screen.getByRole('button', { name: 'toggle' }));
    expect(screen.getByPlaceholderText(PLACEHOLDER)).toBe(input);
    expect(input).toHaveValue('魔女');
  });

  describe('SP の構造', () => {
    const searchFrame = () => screen.getByPlaceholderText(PLACEHOLDER).closest('div.gap-2')!;

    it('h1 は SP で sr-only になり、行の先頭にある', () => {
      render(<Harness isNarrow />);
      const h1 = screen.getByRole('heading', { level: 1, name: '作品の取り込み' });
      expect(h1).toHaveClass('max-lg:sr-only');
      expect(h1.parentElement?.firstElementChild).toBe(h1);
    });

    it('「⋯」は検索枠より後ろにある', () => {
      render(<Harness isNarrow />);
      const more = screen.getByRole('button', { name: 'その他の操作' });
      expect(
        searchFrame().compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    });

    it('検索枠は max-lg:basis-full を持たず、lg でだけ幅の下限・上限を持つ', () => {
      render(<Harness isNarrow />);
      const cls = searchFrame().className;
      expect(cls).not.toContain('max-lg:basis-full');
      expect(cls).toContain('lg:min-w-48');
      expect(cls).toContain('lg:max-w-80');
      expect(cls).not.toMatch(/(^|\s)min-w-48/);
    });

    it('行の横の間隔は SP が gap-x-2、PC が lg:gap-x-4', () => {
      render(<Harness isNarrow />);
      expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveClass(
        'gap-x-2',
        'lg:gap-x-4',
        '@container'
      );
    });

    it('選択モードでは選択バーの枠が max-lg:basis-full', () => {
      render(<Harness isNarrow initialSelection />);
      const frame = screen.getByText('2件選択中').closest('div.max-lg\\:basis-full');
      expect(frame).not.toBeNull();
    });
  });
});
