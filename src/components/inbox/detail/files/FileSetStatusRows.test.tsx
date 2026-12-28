import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { FileSetStatusRows } from './FileSetStatusRows';
import type { FileSetPanelView } from '@/utils/collected/collectedFileSetView';

function renderRows(
  view: FileSetPanelView,
  overrides: {
    fetchError?: string | null;
    contentTitle?: string | null;
    onDiscardPending?: () => void;
    onDeleteMissing?: () => void;
  } = {}
) {
  const onDiscardPending = overrides.onDiscardPending ?? vi.fn();
  const onDeleteMissing = overrides.onDeleteMissing ?? vi.fn();
  render(
    <MemoryRouter>
      <FileSetStatusRows
        view={view}
        fetchError={overrides.fetchError ?? null}
        contentTitle={overrides.contentTitle}
        onDiscardPending={onDiscardPending}
        onDeleteMissing={onDeleteMissing}
      />
    </MemoryRouter>
  );
  return { onDiscardPending, onDeleteMissing, user: userEvent.setup() };
}

describe('FileSetStatusRows', () => {
  it('none / ready(並走なし) では何も出さない', () => {
    const { container: c1 } = render(
      <MemoryRouter>
        <FileSetStatusRows
          view={{ kind: 'none' }}
          onDiscardPending={vi.fn()}
          onDeleteMissing={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(c1).toBeEmptyDOMElement();

    const { container: c2 } = render(
      <MemoryRouter>
        <FileSetStatusRows
          view={{
            kind: 'ready',
            summaryLabel: '画像 40 枚・10.0 MB',
            completedAtLabel: '2026/09/24 10:45 に完了',
            hasPreview: false,
            concurrentReceiving: false
          }}
          onDiscardPending={vi.fn()}
          onDeleteMissing={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(c2).toBeEmptyDOMElement();
  });

  it('ready + 並走なら「新しい作品ファイルを受信中（揃うと入れ替わる）」の1行だけ出す', () => {
    renderRows({
      kind: 'ready',
      summaryLabel: '画像 40 枚・10.0 MB',
      completedAtLabel: '2026/09/24 10:45 に完了',
      hasPreview: false,
      concurrentReceiving: true
    });
    expect(screen.getByText('新しい作品ファイルを受信中（揃うと入れ替わる）')).toBeInTheDocument();
  });

  it('並走の受信が通信中の時だけアイコンを回す', () => {
    const base = {
      kind: 'ready' as const,
      summaryLabel: '画像 40 枚・10.0 MB',
      completedAtLabel: '2026/09/24 10:45 に完了',
      hasPreview: false,
      concurrentReceiving: true
    };
    renderRows({ ...base, concurrentActive: true });
    expect(screen.getByTestId('concurrent-spinner')).not.toHaveAttribute('data-paused');
    cleanup();
    renderRows({ ...base, concurrentActive: false });
    expect(screen.getByTestId('concurrent-spinner')).toHaveAttribute('data-paused', 'true');
  });

  it('receiving: 件数 + 経過時間 + 破棄ボタン（件数表示は received/total のまま）', async () => {
    const { onDiscardPending, user } = renderRows({
      kind: 'receiving',
      received: 12,
      total: 40,
      receivedBytes: 2000,
      totalBytes: 4000,
      elapsedLabel: '3時間前から',
      stale: false,
      active: true
    });
    expect(screen.getByText('受信中 12 / 40 · 3時間前から')).toBeInTheDocument();
    expect(screen.queryByText('放置（掃除の対象）')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '破棄' }));
    expect(onDiscardPending).toHaveBeenCalledTimes(1);
  });

  // 一覧の行（受信待ち）と右パネルの呼び方を揃える。通信していなければ「受信待ち」
  it('receiving: 通信していなければ「受信待ち」と出す', () => {
    renderRows({
      kind: 'receiving',
      received: 1,
      total: 3,
      receivedBytes: 100,
      totalBytes: 300,
      elapsedLabel: '4分前から',
      stale: false,
      active: false
    });
    expect(screen.getByText('受信待ち 1 / 3 · 4分前から')).toBeInTheDocument();
  });

  it('receiving: 進捗バーは receivedBytes/totalBytes（件数の割合とは別。件数30%・バイト50%で確かめる）', () => {
    renderRows({
      kind: 'receiving',
      received: 12,
      total: 40,
      receivedBytes: 2000,
      totalBytes: 4000,
      elapsedLabel: '3時間前から',
      stale: false,
      active: true
    });
    expect(screen.getByTestId('file-set-receiving-bar')).toHaveStyle({ width: '50%' });
  });

  it('receiving: receivedBytes が null なら進捗バーを出さない（件数表示は受けている値のまま）', () => {
    renderRows({
      kind: 'receiving',
      received: 12,
      total: 40,
      receivedBytes: null,
      totalBytes: 4000,
      elapsedLabel: '3時間前から',
      stale: false,
      active: true
    });
    expect(screen.getByText('受信中 12 / 40 · 3時間前から')).toBeInTheDocument();
    expect(screen.queryByTestId('file-set-receiving-bar')).not.toBeInTheDocument();
  });

  it('receiving: received が null なら件数を出さず進捗バーも出さない', () => {
    renderRows({
      kind: 'receiving',
      received: null,
      total: 40,
      receivedBytes: null,
      totalBytes: 4000,
      elapsedLabel: '3時間前から',
      stale: false,
      active: true
    });
    expect(screen.getByText('受信中 · 3時間前から')).toBeInTheDocument();
    expect(screen.queryByTestId('file-set-receiving-bar')).not.toBeInTheDocument();
  });

  it('receiving: stale なら放置の警告行を足す', () => {
    renderRows({
      kind: 'receiving',
      received: 3,
      total: 55,
      receivedBytes: 300,
      totalBytes: 5500,
      elapsedLabel: '1日前から',
      stale: true,
      active: false
    });
    expect(screen.getByText('放置（掃除の対象）')).toBeInTheDocument();
  });

  it('imported: 作品が残っていればリンク + 日時を出す', () => {
    renderRows(
      {
        kind: 'imported',
        contentId: 5,
        atLabel: '2026/09/24 21:00',
        contentDeleted: false
      },
      { contentTitle: '灯火の街、夜だけの地図' }
    );
    expect(screen.getByText('作品へ取り込み済み')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: '灯火の街、夜だけの地図を開く' });
    expect(link).toHaveAttribute('href', '/contents/5');
    expect(screen.getByText('2026/09/24 21:00 に取り込み')).toBeInTheDocument();
  });

  it('imported: contentTitle 未指定は汎用文言でリンクする', () => {
    renderRows({
      kind: 'imported',
      contentId: 5,
      atLabel: '2026/09/24 21:00',
      contentDeleted: false
    });
    expect(screen.getByRole('link', { name: '対象の作品を開く' })).toBeInTheDocument();
  });

  it('imported: contentDeleted なら「作品は削除済み」でリンクを出さない', () => {
    renderRows({
      kind: 'imported',
      contentId: null,
      atLabel: '2026/09/24 21:00',
      contentDeleted: true
    });
    expect(screen.getByText('作品は削除済み')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('missing: 文言 + 削除ボタン（押すと onDeleteMissing）', async () => {
    const { onDeleteMissing, user } = renderRows({
      kind: 'missing',
      summaryLabel: '画像 40 枚・10.0 MB',
      missingCount: 2
    });
    expect(screen.getByText('ファイルが一部欠けています')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /削除/ }));
    expect(onDeleteMissing).toHaveBeenCalledTimes(1);
  });

  it('fetchError があれば view の種類に関わらず取得失敗の1行だけ出す', () => {
    renderRows(
      {
        kind: 'receiving',
        received: 1,
        total: 2,
        receivedBytes: 500,
        totalBytes: 1000,
        elapsedLabel: '1分前から',
        stale: false,
        active: true
      },
      { fetchError: '作品ファイルの情報を取得できませんでした' }
    );
    expect(screen.getByText('作品ファイルの情報を取得できませんでした')).toBeInTheDocument();
    expect(screen.queryByText(/受信中/)).not.toBeInTheDocument();
  });
});
