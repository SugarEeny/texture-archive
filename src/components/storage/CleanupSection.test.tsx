import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CleanupSection } from './CleanupSection';
import type { UseStorageCleanupResult } from '../../hooks/useStorageCleanup';

function cleanupFixture(over: Partial<UseStorageCleanupResult> = {}): UseStorageCleanupResult {
  return {
    targets: {
      staging: { items: [{ contentId: 7, bytes: 100, reason: 'no-content' }], activeCount: 0 },
      transcode: { items: [{ name: 'stale_0_1', bytes: 70 }] },
      pageCache: { bytes: 40 },
      inboxThumbnails: { count: 2, bytes: 3000 },
      inboxFiles: { count: 1, bytes: 500 },
      inboxProfileImages: { count: 3, bytes: 900 }
    },
    isLoading: false,
    busy: false,
    error: null,
    skippedCount: 0,
    selectedStagingIds: [],
    toggleStaging: vi.fn(),
    reload: vi.fn(),
    deletePageCache: vi.fn(),
    deleteStaging: vi.fn(),
    deleteTranscode: vi.fn(),
    deleteInboxThumbnails: vi.fn(),
    deleteInboxFiles: vi.fn(),
    deleteInboxProfileImages: vi.fn(),
    ...over
  };
}

describe('CleanupSection', () => {
  it('確認ダイアログで確定するまで削除を実行しない', async () => {
    const user = userEvent.setup();
    const deletePageCache = vi.fn();
    render(<CleanupSection cleanup={cleanupFixture({ deletePageCache })} />);

    await user.click(screen.getByRole('button', { name: 'ページキャッシュを削除' }));
    expect(deletePageCache).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: '削除する' }));
    expect(deletePageCache).toHaveBeenCalled();
  });

  it('キャンセルすると削除しない', async () => {
    const user = userEvent.setup();
    const deleteTranscode = vi.fn();
    render(<CleanupSection cleanup={cleanupFixture({ deleteTranscode })} />);

    await user.click(screen.getByRole('button', { name: 'トランスコード残骸を削除' }));
    await user.click(screen.getByRole('button', { name: 'キャンセル' }));

    expect(deleteTranscode).not.toHaveBeenCalled();
  });

  it('候補が無いブロックは削除ボタンを出さない', () => {
    render(
      <CleanupSection
        cleanup={cleanupFixture({
          targets: {
            staging: { items: [], activeCount: 0 },
            transcode: { items: [] },
            pageCache: { bytes: 0 },
            inboxThumbnails: { count: 0, bytes: 0 },
            inboxFiles: { count: 0, bytes: 0 },
            inboxProfileImages: { count: 0, bytes: 0 }
          }
        })}
      />
    );

    expect(
      screen.queryByRole('button', { name: 'ページキャッシュを削除' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'トランスコード残骸を削除' })
    ).not.toBeInTheDocument();
  });

  it('staging は選択されていなければ削除できない', () => {
    render(<CleanupSection cleanup={cleanupFixture({ selectedStagingIds: [] })} />);

    expect(screen.getByRole('button', { name: /選択した残骸を削除/ })).toBeDisabled();
  });

  it('サーバーがスキップした件数を伝える', () => {
    render(<CleanupSection cleanup={cleanupFixture({ skippedCount: 2 })} />);

    expect(screen.getByText(/2件.*スキップ/)).toBeInTheDocument();
  });

  it('エラーを表示する', () => {
    render(<CleanupSection cleanup={cleanupFixture({ error: '権限がありません' })} />);

    expect(screen.getByText('権限がありません')).toBeInTheDocument();
  });

  it('採録サムネイルの孤児は件数と容量を出し、確定してはじめて消える', async () => {
    const user = userEvent.setup();
    const deleteInboxThumbnails = vi.fn();
    render(<CleanupSection cleanup={cleanupFixture({ deleteInboxThumbnails })} />);

    expect(screen.getByText(/2件・.*どの採録からも参照されていない画像です/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '採録サムネイルを削除' }));
    expect(deleteInboxThumbnails).not.toHaveBeenCalled();

    expect(screen.getByText('採録サムネイルの孤児を削除しますか？')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '削除する' }));
    expect(deleteInboxThumbnails).toHaveBeenCalled();
  });

  it('孤児が0件なら種目ごと出ない', () => {
    const targets = cleanupFixture().targets!;
    render(
      <CleanupSection
        cleanup={cleanupFixture({
          targets: { ...targets, inboxThumbnails: { count: 0, bytes: 0 } }
        })}
      />
    );
    expect(screen.queryByRole('button', { name: '採録サムネイルを削除' })).not.toBeInTheDocument();
  });

  it('採録の作品ファイルの残骸は件数と容量を出し、確定してはじめて消える', async () => {
    const user = userEvent.setup();
    const deleteInboxFiles = vi.fn();
    render(<CleanupSection cleanup={cleanupFixture({ deleteInboxFiles })} />);

    expect(screen.getByText(/1件・.*受信途中のまま放置された作品ファイルです/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '作品ファイルの残骸を削除' }));
    expect(deleteInboxFiles).not.toHaveBeenCalled();

    expect(screen.getByText('採録の作品ファイルの残骸を削除しますか？')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '削除する' }));
    expect(deleteInboxFiles).toHaveBeenCalled();
  });

  it('作品ファイルの残骸が0件なら種目ごと出ない', () => {
    const targets = cleanupFixture().targets!;
    render(
      <CleanupSection
        cleanup={cleanupFixture({ targets: { ...targets, inboxFiles: { count: 0, bytes: 0 } } })}
      />
    );
    expect(
      screen.queryByRole('button', { name: '作品ファイルの残骸を削除' })
    ).not.toBeInTheDocument();
  });

  it('プロフィール・プランの画像の孤児は件数と容量を出し、確定してはじめて消える', async () => {
    const user = userEvent.setup();
    const deleteInboxProfileImages = vi.fn();
    render(<CleanupSection cleanup={cleanupFixture({ deleteInboxProfileImages })} />);

    expect(
      screen.getByText(/3件・.*どのプロフィール・プランからも参照されていない画像です/)
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'プロフィール・プランの画像を削除' }));
    expect(deleteInboxProfileImages).not.toHaveBeenCalled();

    expect(
      screen.getByText('プロフィール・プランの画像の孤児を削除しますか？')
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '削除する' }));
    expect(deleteInboxProfileImages).toHaveBeenCalled();
  });

  it('プロフィール・プランの画像の孤児が0件なら種目ごと出ない', () => {
    const targets = cleanupFixture().targets!;
    render(
      <CleanupSection
        cleanup={cleanupFixture({
          targets: { ...targets, inboxProfileImages: { count: 0, bytes: 0 } }
        })}
      />
    );
    expect(
      screen.queryByRole('button', { name: 'プロフィール・プランの画像を削除' })
    ).not.toBeInTheDocument();
  });
});
