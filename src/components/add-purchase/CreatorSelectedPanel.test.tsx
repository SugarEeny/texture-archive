import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { CreatorSelectedPanel } from './CreatorSelectedPanel';
import type { CreatorEntry } from '../../hooks/useCreatorForm';

const creatorTypes = [
  { id: 'author', name: '原作' },
  { id: 'illust', name: 'イラスト' }
];

function renderPanel(creators: CreatorEntry[], onRemove = vi.fn(), disabled: CreatorEntry[] = []) {
  render(
    <CreatorSelectedPanel
      creators={creators}
      creatorTypes={creatorTypes}
      onRemove={onRemove}
      disabledCreators={disabled}
    />
  );
  return onRemove;
}

describe('CreatorSelectedPanel', () => {
  it('creators が空なら空状態プレースホルダーを出す', () => {
    renderPanel([]);
    expect(screen.getByText('クレジットなし')).toBeInTheDocument();
  });

  it('名前と役割名を表示する', () => {
    renderPanel([{ id: 1, name: '太郎', roleId: 'author' }]);
    expect(screen.getByText('太郎')).toBeInTheDocument();
    expect(screen.getByText('原作')).toBeInTheDocument();
  });

  it('クリックで onRemove が index 付きで呼ばれる', () => {
    const onRemove = renderPanel([
      { id: 1, name: '太郎', roleId: 'author' },
      { id: 2, name: '花子', roleId: 'illust' }
    ]);
    fireEvent.click(screen.getByTestId('remove-creator-1'));
    expect(onRemove).toHaveBeenCalledWith(1);
  });

  it('識別テキストがあれば名前の後ろに表示する', () => {
    renderPanel([{ id: 1, name: '太郎', roleId: 'author', distinguishingText: 'サークルA' }]);
    expect(screen.getByText('太郎')).toBeInTheDocument();
    expect(screen.getByText('サークルA')).toBeInTheDocument();
  });

  it('同名別人は識別テキストで見分けられる', () => {
    renderPanel([
      { id: 1, name: '太郎', roleId: 'author', distinguishingText: 'サークルA' },
      { id: 2, name: '太郎', roleId: 'author', distinguishingText: 'サークルB' }
    ]);
    expect(screen.getAllByText('太郎')).toHaveLength(2);
    expect(screen.getByText('サークルA')).toBeInTheDocument();
    expect(screen.getByText('サークルB')).toBeInTheDocument();
  });

  it('識別テキストが無ければ何も足さない', () => {
    renderPanel([{ id: null, name: '太郎', roleId: 'author' }]);
    // 手入力（id なし）のアバターは svg なのでテキストは役割名と名前だけになる
    expect(screen.getByTestId('remove-creator-0').textContent).toBe('原作太郎');
  });

  it('id があれば PeopleAvatar（頭文字）を表示する', () => {
    renderPanel([{ id: 1, name: '太郎', roleId: 'author' }]);
    expect(screen.getByText('太')).toBeInTheDocument();
    expect(screen.getByTestId('remove-creator-0').querySelector('svg')).toBeNull();
  });

  it('id が null（手入力）なら頭文字ではなく汎用アイコンを表示する', () => {
    renderPanel([{ id: null, name: '太郎', roleId: 'author' }]);
    expect(screen.queryByText('太')).toBeNull();
    expect(screen.getByTestId('remove-creator-0').querySelector('svg')).not.toBeNull();
  });

  it('無効化された作者も名前と識別テキストを表示する', () => {
    renderPanel([], vi.fn(), [
      { id: 3, name: '次郎', roleId: 'illust', distinguishingText: 'サークルC' }
    ]);
    expect(screen.getByText('次郎')).toBeInTheDocument();
    expect(screen.getByText('サークルC')).toBeInTheDocument();
    expect(screen.queryByText('クレジットなし')).not.toBeInTheDocument();
  });
});
