import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { CollectedDetailHead } from './CollectedDetailHead';
import { makeCollectedResolved } from '../../../test-utils/makeCollectedResolved';
import type { CollectedItem } from '../../../services/api/inboxApi';

function item(over: Partial<CollectedItem> = {}): CollectedItem {
  return makeCollectedResolved({
    collected: {
      platform: 'DLsite',
      externalId: 'RJ403038',
      url: 'https://example.test/item/RJ403038',
      payload: { title: '魔女の旅', creators: [], tagNames: [] },
      ...over
    }
  }).collected;
}

function renderHead(
  over: Partial<CollectedItem> = {},
  onDeleteOverride: ((item: CollectedItem) => void) | null | undefined = undefined
) {
  const onCreate = vi.fn();
  const onLink = vi.fn();
  const onDelete = onDeleteOverride === undefined ? vi.fn() : onDeleteOverride;
  const { unmount } = render(
    <MemoryRouter>
      <CollectedDetailHead item={item(over)} actions={{ onCreate, onLink, onDelete }} />
    </MemoryRouter>
  );
  return { onCreate, onLink, onDelete, unmount, user: userEvent.setup() };
}

describe('CollectedDetailHead', () => {
  it('仮登録のプラットフォームには「仮登録」の印を出す', () => {
    renderHead({ platformProvisional: true });
    expect(screen.getByText('仮登録')).toBeInTheDocument();
  });

  it('確認済みなら印を出さない', () => {
    renderHead({ platformProvisional: false });
    expect(screen.queryByText('仮登録')).not.toBeInTheDocument();
  });

  it('鍵・題名・商品ページのリンクを出し、操作でそれぞれのコールバックを呼ぶ', async () => {
    const { onCreate, onLink, user } = renderHead();
    expect(screen.getByText('DLsite · RJ403038')).toBeInTheDocument();
    expect(screen.getByText('魔女の旅')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /商品ページを開く/ });
    expect(link).toHaveAttribute('href', 'https://example.test/item/RJ403038');
    expect(link).toHaveAttribute('target', '_blank');

    await user.click(screen.getByRole('button', { name: '作品を作る' }));
    expect(onCreate).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '既存作品へ' }));
    expect(onLink).toHaveBeenCalled();
  });

  it('削除を押すと onDelete が呼ばれる', async () => {
    const { onDelete, user } = renderHead();
    await user.click(screen.getByRole('button', { name: 'この採録を削除' }));
    expect(onDelete).toHaveBeenCalled();
  });

  it('紐付け済みでは「作品を作る」を出さない（「既存作品へ」は残る）', () => {
    renderHead({ linkedContent: { id: 9, title: '既存の作品', deletedAt: null } });
    expect(screen.queryByRole('button', { name: '作品を作る' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '既存作品へ' })).toBeInTheDocument();
  });

  it('未紐付けなら「未紐付け」pill を出す（紐付け済み・壊れているときは出さない）', () => {
    const { unmount } = renderHead();
    expect(screen.getByText('未紐付け')).toBeInTheDocument();
    unmount();

    renderHead({ linkedContent: { id: 9, title: '既存の作品', deletedAt: null } });
    expect(screen.queryByText('未紐付け')).not.toBeInTheDocument();
  });

  it('onDelete=null では削除ボタンを出さない', () => {
    renderHead({}, null);
    expect(screen.queryByRole('button', { name: 'この採録を削除' })).not.toBeInTheDocument();
  });

  describe('受信中・受信待ちの注記', () => {
    const groupWith = (active: boolean, stale = false) => [
      {
        kind: 'images' as const,
        complete: null,
        pending: {
          setId: 1,
          kind: 'images' as const,
          fileCount: 1,
          totalBytes: 10,
          createdAt: '2026-09-24T10:45:00.000Z',
          active,
          stale
        }
      }
    ];

    it('受信中は「作品を作る」を disabled にして注記を出す', () => {
      renderHead({ fileSetGroups: groupWith(true) });
      expect(screen.getByRole('button', { name: '作品を作る' })).toBeDisabled();
      expect(screen.getByText('作品ファイルを受信中です。届くと作れます')).toBeInTheDocument();
    });

    it('受信待ちはボタンを押せるまま警告を出す', () => {
      renderHead({ fileSetGroups: groupWith(false) });
      expect(screen.getByRole('button', { name: '作品を作る' })).toBeEnabled();
      expect(
        screen.getByText('作品ファイルがまだ届いていません。今作ると作品に入りません')
      ).toBeInTheDocument();
    });

    it('放置・束なしは注記を出さない', () => {
      renderHead({ fileSetGroups: groupWith(false, true) });
      expect(screen.getByRole('button', { name: '作品を作る' })).toBeEnabled();
      expect(screen.queryByText(/作品ファイル/)).not.toBeInTheDocument();
    });

    it('紐付け済みは受信中でも注記を出さない', () => {
      renderHead({
        fileSetGroups: groupWith(true),
        linkedContent: { id: 9, title: '既存の作品', deletedAt: null }
      });
      expect(
        screen.queryByText('作品ファイルを受信中です。届くと作れます')
      ).not.toBeInTheDocument();
    });
  });
});
