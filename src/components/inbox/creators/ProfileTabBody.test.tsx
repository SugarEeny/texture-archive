import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CreatorProfileDetailResponse } from '../../../services/api/inboxCreatorsApi';
import { createMockCreatorInboxItem as mk } from '../../../test-utils/mockCreatorInboxItem';
import { ProfileTabBody } from './ProfileTabBody';

const detail: CreatorProfileDetailResponse = {
  profile: {
    id: 10,
    platformId: 1,
    platform: 'pixivFANBOX',
    externalId: 'c-1',
    name: 'おにはり',
    userId: null,
    description: null,
    links: ['https://a.example/1'],
    category: null,
    adult: null,
    iconUrl: null,
    coverUrl: null,
    lastSeenAt: '2026-10-11T00:00:00.000Z'
  },
  master: null,
  rows: [
    { field: 'icon', state: 'willReflect', addCount: 0 },
    { field: 'links', state: 'willAdd', addCount: 1 }
  ]
};

const idle = {
  detail: null,
  isLoading: false,
  detailError: null,
  confirm: vi.fn(),
  isConfirming: false,
  message: null,
  error: null
};

function setup(props: Partial<React.ComponentProps<typeof ProfileTabBody>> = {}) {
  render(<ProfileTabBody item={mk()} tab={idle} creatorName='鬼針草' {...props} />);
}

describe('ProfileTabBody', () => {
  it('比較表と確定の帯（反映するものの一文 + 未登録のプランの追記）。押すと tab.confirm', async () => {
    const confirm = vi.fn();
    setup({ tab: { ...idle, detail, confirm } });
    expect(screen.getByText('確定で反映')).toBeInTheDocument();
    expect(screen.getByText('確定で 1 件追加')).toBeInTheDocument();
    expect(
      screen.getByText(
        '確定すると、アイコンとリンク 1 件を「鬼針草」へ反映します。届いたプラン 2 件もマスタに登録します。'
      )
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'この対応で確定' }));
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('読み込み中・取得の失敗を出す。比較表が届くまでは帯を出さない', () => {
    const { unmount } = render(
      <ProfileTabBody item={mk()} tab={{ ...idle, isLoading: true }} creatorName='鬼針草' />
    );
    expect(screen.getByText('読み込み中…')).toBeInTheDocument();
    expect(screen.queryByTestId('profile-confirm-bar')).not.toBeInTheDocument();
    unmount();
    setup({ tab: { ...idle, detailError: '取得できません' } });
    expect(screen.getByText('取得できません')).toBeInTheDocument();
  });

  it('マスタのクリエイター未選択は案内の一文で、確定できない', () => {
    setup({ tab: { ...idle, detail }, creatorName: null });
    expect(
      screen.getByText('先にマスタのクリエイターを選ぶか作ってください。')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'この対応で確定' })).toBeDisabled();
  });

  it('プロフィールが無い人は空の注記と、プランの登録だけの帯', () => {
    setup({ item: mk({ profile: null }) });
    expect(screen.getByText('プロフィールはまだ届いていません')).toBeInTheDocument();
    expect(
      screen.getByText('確定すると、届いたプラン 2 件をマスタに登録します。')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'この対応で確定' })).toBeEnabled();
  });

  it('プロフィールもプランも無ければ帯は出ない', () => {
    setup({ item: mk({ profile: null, plans: null }) });
    expect(screen.queryByTestId('profile-confirm-bar')).not.toBeInTheDocument();
  });

  it('確定の結果は status、失敗は alert', () => {
    setup({ tab: { ...idle, detail, message: 'アイコンを反映しました' } });
    expect(screen.getByRole('status')).toHaveTextContent('アイコンを反映しました');
    setup({ tab: { ...idle, detail, error: '権限がありません' } });
    expect(screen.getByRole('alert')).toHaveTextContent('権限がありません');
  });

  it('SP は比較表が縦積み、帯が下端に固定', () => {
    setup({ tab: { ...idle, detail }, variant: 'sp' });
    expect(screen.queryByText('届いた値')).not.toBeInTheDocument();
    expect(screen.getByTestId('profile-confirm-bar').className).toContain('sticky');
  });
});
