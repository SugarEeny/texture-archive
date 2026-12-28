import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AudioViewerHeader } from './AudioViewerHeader';

function renderHeader(props: Partial<Parameters<typeof AudioViewerHeader>[0]> = {}) {
  const onClose = vi.fn();
  const onOpenSettings = vi.fn();
  render(
    <AudioViewerHeader
      title='アルバムA'
      onClose={onClose}
      onOpenSettings={onOpenSettings}
      {...props}
    />
  );
  return { onClose, onOpenSettings };
}

describe('AudioViewerHeader', () => {
  it('タイトル・閉じるボタン・設定ボタンを表示する', () => {
    renderHeader();
    expect(screen.getByText('アルバムA')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '閉じる' })).toBeInTheDocument();
    expect(screen.getByTitle('設定')).toBeInTheDocument();
  });

  it('variantLabel があればタイトルに連結して表示する', () => {
    renderHeader({ variantLabel: 'variant1' });
    expect(screen.getByText('アルバムA - variant1')).toBeInTheDocument();
  });

  it('onOpenVariants 指定時はタイトルがボタンになり、クリックで呼ばれる', async () => {
    const onOpenVariants = vi.fn();
    renderHeader({ variantLabel: 'main', onOpenVariants });
    await userEvent.click(screen.getByTitle('バリアント切り替え'));
    expect(onOpenVariants).toHaveBeenCalledTimes(1);
  });

  it('onOpenVariants 未指定時はタイトルがボタンにならない', () => {
    renderHeader();
    expect(screen.queryByTitle('バリアント切り替え')).not.toBeInTheDocument();
  });

  it('閉じる・設定ボタンのクリックがコールバックに伝わる', async () => {
    const { onClose, onOpenSettings } = renderHeader();
    await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
    await userEvent.click(screen.getByTitle('設定'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('onAddBookmark 未指定時は「しおりを追加」ボタンが出ない', () => {
    renderHeader({ contentId: 7 });
    expect(screen.queryByRole('button', { name: 'ブックマークを追加' })).not.toBeInTheDocument();
  });

  it('onAddBookmark 指定時、マイリストボタンの左に「しおりを追加」ボタンが出て、押すと呼ばれる', async () => {
    const onAddBookmark = vi.fn();
    renderHeader({ contentId: 7, onAddBookmark });

    const bookmarkButton = screen.getByRole('button', { name: 'ブックマークを追加' });
    const myListButton = screen.getByRole('button', { name: 'マイリスト' });
    expect(
      bookmarkButton.compareDocumentPosition(myListButton) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    await userEvent.click(bookmarkButton);
    expect(onAddBookmark).toHaveBeenCalledTimes(1);
  });
});
