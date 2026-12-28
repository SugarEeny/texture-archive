import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { CollectedFilesSection } from './CollectedFilesSection';
import type { FileSetPanelView } from '@/utils/collected/collectedFileSetView';
import type { FileSetGroupBlock } from '@/hooks/inbox/useCollectedFileSets';

const NONE_VIEW: FileSetPanelView = { kind: 'none' };

const READY_VIEW: FileSetPanelView = {
  kind: 'ready',
  summaryLabel: '画像 40 枚・10.0 MB',
  completedAtLabel: '2026/09/24 10:45 に完了',
  hasPreview: false,
  concurrentReceiving: false,
  names: []
};

const RECEIVING_VIEW: FileSetPanelView = {
  kind: 'receiving',
  received: 12,
  total: 40,
  receivedBytes: 1200,
  totalBytes: 4000,
  elapsedLabel: '3時間前から',
  stale: false,
  active: true
};

const IMPORTED_VIEW: FileSetPanelView = {
  kind: 'imported',
  contentId: 5,
  atLabel: '2026/09/24 21:00',
  contentDeleted: false
};

const MISSING_VIEW: FileSetPanelView = {
  kind: 'missing',
  summaryLabel: '画像 40 枚・10.0 MB',
  missingCount: 2
};

const BASE_PROPS = {
  collectedId: 1,
  contentTitle: '灯火の街、夜だけの地図',
  error: null,
  busy: false,
  opError: null,
  deleteComplete: vi.fn(),
  discardPending: vi.fn()
};

/** 1 種類ぶん（images）のブロックだけの群 */
function imagesOnly(view: FileSetPanelView, completeSetId: number | null = 9): FileSetGroupBlock[] {
  return [{ kind: 'images', view, completeSetId }];
}

function renderSection(
  overrides: Partial<React.ComponentProps<typeof CollectedFilesSection>> & {
    groups: FileSetGroupBlock[];
  }
) {
  const deleteComplete = overrides.deleteComplete ?? vi.fn();
  const discardPending = overrides.discardPending ?? vi.fn();
  const utils = render(
    <MemoryRouter>
      <CollectedFilesSection
        {...BASE_PROPS}
        {...overrides}
        deleteComplete={deleteComplete}
        discardPending={discardPending}
      />
    </MemoryRouter>
  );
  return { ...utils, deleteComplete, discardPending, user: userEvent.setup() };
}

describe('CollectedFilesSection', () => {
  it('群が無く取得失敗でもなければ節ごと出さない', () => {
    const { container } = renderSection({ groups: [] });
    expect(container).toBeEmptyDOMElement();
  });

  it('群が none だけでも節ごと出さない', () => {
    const { container } = renderSection({ groups: imagesOnly(NONE_VIEW) });
    expect(container).toBeEmptyDOMElement();
  });

  it('ready: 見出しと要約を出す', () => {
    renderSection({ groups: imagesOnly(READY_VIEW) });
    expect(screen.getByText('作品ファイル')).toBeInTheDocument();
    expect(screen.getByText('画像 40 枚・10.0 MB')).toBeInTheDocument();
  });

  it('ready + 並走: 同じブロックの中に並走の注記が入る', () => {
    const { container } = renderSection({
      groups: imagesOnly({ ...READY_VIEW, concurrentReceiving: true })
    });
    expect(screen.getByText('新しい作品ファイルを受信中（揃うと入れ替わる）')).toBeInTheDocument();
    expect(container.querySelectorAll('section section')).toHaveLength(1);
  });

  it('receiving: 受信中の行を出す', () => {
    renderSection({ groups: imagesOnly(RECEIVING_VIEW) });
    expect(screen.getByText('受信中 12 / 40 · 3時間前から')).toBeInTheDocument();
  });

  it('imported: 取り込み済みの行を出す', () => {
    renderSection({ groups: imagesOnly(IMPORTED_VIEW) });
    expect(screen.getByText('作品へ取り込み済み')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '灯火の街、夜だけの地図を開く' })).toHaveAttribute(
      'href',
      '/contents/5'
    );
  });

  it('missing: 欠けの行を出す', () => {
    renderSection({ groups: imagesOnly(MISSING_VIEW) });
    expect(screen.getByText('ファイルが一部欠けています')).toBeInTheDocument();
  });

  it('取得失敗: 取得失敗の1行だけ出す（群が無くても節を出す）', () => {
    renderSection({ groups: [], error: '作品ファイルの情報を取得できませんでした' });
    expect(screen.getByText('作品ファイルの情報を取得できませんでした')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '画像' })).not.toBeInTheDocument();
  });

  it('opError があれば節の中に1行で出す', () => {
    renderSection({ groups: imagesOnly(READY_VIEW), opError: '作品ファイルの削除に失敗しました' });
    expect(screen.getByText('作品ファイルの削除に失敗しました')).toBeInTheDocument();
  });

  it('削除 → モーダル → 実行で deleteComplete(completeSetId) を呼ぶ', async () => {
    const { deleteComplete, user } = renderSection({ groups: imagesOnly(READY_VIEW, 9) });

    await user.click(screen.getByRole('button', { name: /削除/ }));
    expect(
      await screen.findByRole('heading', { name: '作品ファイルを削除しますか？' })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '削除する' }));
    expect(deleteComplete).toHaveBeenCalledWith(9);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('missing の削除 → モーダル → 実行でも同じ completeSetId で deleteComplete を呼ぶ', async () => {
    const { deleteComplete, user } = renderSection({ groups: imagesOnly(MISSING_VIEW, 42) });

    await user.click(screen.getByRole('button', { name: /削除/ }));
    await user.click(await screen.findByRole('button', { name: '削除する' }));
    expect(deleteComplete).toHaveBeenCalledWith(42);
  });

  it('破棄 → モーダル → 実行で discardPending(kind) を呼ぶ', async () => {
    const { discardPending, user } = renderSection({ groups: imagesOnly(RECEIVING_VIEW) });

    await user.click(screen.getByRole('button', { name: '破棄' }));
    expect(
      await screen.findByRole('heading', { name: '受信中の作品ファイルを破棄しますか？' })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '破棄する' }));
    expect(discardPending).toHaveBeenCalledWith('images');
  });

  it('キャンセルでは deleteComplete / discardPending を呼ばない', async () => {
    const { deleteComplete, user } = renderSection({ groups: imagesOnly(READY_VIEW) });

    await user.click(screen.getByRole('button', { name: /削除/ }));
    await user.click(await screen.findByRole('button', { name: 'キャンセル' }));
    expect(deleteComplete).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('busy 中はモーダルの実行ボタンを無効化する', async () => {
    const { user } = renderSection({ groups: imagesOnly(READY_VIEW), busy: true });

    await user.click(screen.getByRole('button', { name: /削除/ }));
    expect(await screen.findByRole('button', { name: '削除する' })).toBeDisabled();
  });

  describe('複数の種類', () => {
    const audioReady: FileSetPanelView = {
      ...READY_VIEW,
      summaryLabel: '音声 2 件・1.0 KB',
      names: ['intro.mp3']
    };
    const groups: FileSetGroupBlock[] = [
      { kind: 'images', view: READY_VIEW, completeSetId: 1 },
      { kind: 'video', view: RECEIVING_VIEW, completeSetId: null },
      { kind: 'audio', view: audioReady, completeSetId: 5 }
    ];

    it('種類ごとのブロックを一覧の順に縦に積む', () => {
      renderSection({ groups });
      expect(screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual([
        '画像',
        '動画',
        '音声'
      ]);
      expect(screen.getByText('intro.mp3')).toBeInTheDocument();
    });

    it('削除はその種類の setId に、破棄はその種類の kind に効く', async () => {
      const { deleteComplete, discardPending, user } = renderSection({ groups });
      const audio = screen.getByRole('heading', { name: '音声' }).closest('section')!;

      await user.click(within(audio).getByRole('button', { name: /削除/ }));
      await user.click(await screen.findByRole('button', { name: '削除する' }));
      expect(deleteComplete).toHaveBeenCalledWith(5);

      const video = screen.getByRole('heading', { name: '動画' }).closest('section')!;
      await user.click(within(video).getByRole('button', { name: '破棄' }));
      await user.click(await screen.findByRole('button', { name: '破棄する' }));
      expect(discardPending).toHaveBeenCalledWith('video');
    });
  });
});
