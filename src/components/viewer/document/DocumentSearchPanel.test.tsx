import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { SearchHit } from '../../../utils/document/searchText';
import { resetImeGuardForTest } from '../../../utils/imeGuard';
import { DocumentSearchPanel } from './DocumentSearchPanel';

const hits: SearchHit[] = [
  { offset: 3, end: 4, context: '吾輩は猫である' },
  { offset: 18, end: 19, context: '猫は可愛い' }
];

function setup(overrides?: Partial<Parameters<typeof DocumentSearchPanel>[0]>) {
  const props = {
    open: true,
    onClose: vi.fn(),
    query: '猫',
    onQueryChange: vi.fn(),
    hits,
    activeIndex: 0,
    onRun: vi.fn(),
    onSelect: vi.fn(),
    ...overrides
  };
  render(<DocumentSearchPanel {...props} />);
  return props;
}

describe('DocumentSearchPanel', () => {
  // IME ガードは document を監視するモジュールレベル状態を持つのでテスト間で持ち越さない
  beforeEach(() => {
    resetImeGuardForTest();
  });

  it('ヒット件数と一覧を表示する', () => {
    setup();
    expect(screen.getByText(/2\s*件/)).toBeInTheDocument();
    expect(screen.getByText('猫は可愛い')).toBeInTheDocument();
  });

  it('Enter で検索実行、ヒット行タップで選択', () => {
    const props = setup();
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' });
    expect(props.onRun).toHaveBeenCalled();
    fireEvent.click(screen.getByText('猫は可愛い'));
    expect(props.onSelect).toHaveBeenCalledWith(1);
  });

  // 変換確定の Enter で検索が走ると、まだ入力途中の語で検索してしまう
  it('変換確定の Enter では検索実行しない', () => {
    const props = setup();
    const input = screen.getByRole('searchbox');
    fireEvent.compositionStart(input);
    fireEvent.compositionEnd(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onRun).not.toHaveBeenCalled();
  });

  it('入力変更で onQueryChange', () => {
    const props = setup();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '犬' } });
    expect(props.onQueryChange).toHaveBeenCalledWith('犬');
  });

  it('open=false では描画しない', () => {
    setup({ open: false });
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('ヒット行に content-visibility 最適化クラスを付与する', () => {
    setup();
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    for (const li of items) {
      // jsdom は content-visibility を計算しないため、クラスの存在のみ検証する
      expect(li.className).toContain('[content-visibility:auto]');
      expect(li.className).toContain('[contain-intrinsic-size:auto_36px]');
    }
  });
});
