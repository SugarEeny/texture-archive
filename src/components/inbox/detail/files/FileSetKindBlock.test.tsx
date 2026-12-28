import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileSetKindBlock } from './FileSetKindBlock';
import type { FileSetPanelView } from '@/utils/collected/collectedFileSetView';

type View<K extends FileSetPanelView['kind']> = Extract<FileSetPanelView, { kind: K }>;

const readyView = (o: Partial<View<'ready'>> = {}): View<'ready'> => ({
  kind: 'ready',
  summaryLabel: '音声 2 件・1.0 KB',
  completedAtLabel: '2026/09/24 10:45 に完了',
  hasPreview: false,
  concurrentReceiving: false,
  names: [],
  ...o
});

const receivingView = (o: Partial<View<'receiving'>> = {}): View<'receiving'> => ({
  kind: 'receiving',
  received: 1,
  total: 3,
  receivedBytes: 610,
  totalBytes: 1000,
  elapsedLabel: '5分前から',
  stale: false,
  active: true,
  ...o
});

function renderBlock(
  kind: 'images' | 'audio' | 'video',
  view: FileSetPanelView,
  handlers: { onDelete?: () => void; onDiscard?: () => void } = {}
) {
  return render(
    <MemoryRouter>
      <FileSetKindBlock
        collectedId={7}
        kind={kind}
        view={view}
        onDelete={handlers.onDelete ?? vi.fn()}
        onDiscard={handlers.onDiscard ?? vi.fn()}
      />
    </MemoryRouter>
  );
}

describe('FileSetKindBlock', () => {
  it('完了: 見出しに種類のラベルと「完了」、右上の削除は destructive outline で押すと onDelete', async () => {
    const onDelete = vi.fn();
    renderBlock('audio', readyView(), { onDelete });
    expect(screen.getByRole('heading', { name: '音声' })).toBeInTheDocument();
    expect(screen.getByText('完了')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: '削除' });
    expect(button.className).toContain('destructive');
    await userEvent.click(button);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('受信中: 「受信中 61%」と右上の破棄（destructive）で onDiscard', async () => {
    const onDiscard = vi.fn();
    renderBlock('video', receivingView(), { onDiscard });
    expect(screen.getByText('受信中 61%')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: '破棄' });
    expect(button.className).toContain('destructive');
    await userEvent.click(button);
    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('通信していなければ「受信待ち」', () => {
    renderBlock('video', receivingView({ active: false }));
    expect(screen.getByText('受信待ち 61%')).toBeInTheDocument();
  });

  it('取り込み済みはボタン無しで「取り込み済み」', () => {
    renderBlock('audio', {
      kind: 'imported',
      contentId: 5,
      atLabel: '2026/09/24 12:00',
      contentDeleted: false
    });
    expect(screen.getByText('取り込み済み')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('欠けは「一部欠け」+ 右上の削除', async () => {
    const onDelete = vi.fn();
    renderBlock(
      'audio',
      { kind: 'missing', summaryLabel: '音声 2 件', missingCount: 1 },
      { onDelete }
    );
    expect(screen.getByText('一部欠け')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('images は先頭サムネ（配信 URL の img）を出す', () => {
    renderBlock('images', readyView({ summaryLabel: '画像 40 枚・10.0 MB', hasPreview: true }));
    expect(screen.getByRole('img', { name: '画像 40 枚・10.0 MB' })).toHaveAttribute(
      'src',
      '/api/inbox/collected/7/files/0'
    );
  });

  it('音声は名前の一覧を出す（サムネは出さない）', () => {
    renderBlock('audio', readyView({ names: ['intro.mp3', '0002.mp3'] }));
    expect(screen.getByText('intro.mp3')).toBeInTheDocument();
    expect(screen.getByText('0002.mp3')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('通信中の受信にだけ見出しのスピナーを出す（受信待ち・完了では出さない）', () => {
    const { unmount } = renderBlock('audio', receivingView({ active: true }));
    expect(screen.getByTestId('file-set-spinner')).toBeInTheDocument();
    unmount();
    const second = renderBlock('audio', receivingView({ active: false }));
    expect(screen.queryByTestId('file-set-spinner')).not.toBeInTheDocument();
    second.unmount();
    renderBlock('audio', readyView());
    expect(screen.queryByTestId('file-set-spinner')).not.toBeInTheDocument();
  });
});
