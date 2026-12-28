import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PublishersHeaderBar } from './PublishersHeaderBar';

function setup(over: Partial<React.ComponentProps<typeof PublishersHeaderBar>> = {}) {
  const onShowConfirmedChange = vi.fn();
  render(
    <PublishersHeaderBar
      search={{ q: '', onCommit: vi.fn(), placeholder: '名前で検索' }}
      showConfirmed={false}
      onShowConfirmedChange={onShowConfirmedChange}
      unmatchedCount={4}
      {...over}
    />
  );
  return { onShowConfirmedChange, user: userEvent.setup() };
}

describe('PublishersHeaderBar', () => {
  it('見出しと検索欄を出す', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'パブリッシャー' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('名前で検索')).toBeInTheDocument();
  });

  it('SP では見出しを sr-only にする（検索はページ内の行）', () => {
    setup();
    expect(screen.getByRole('heading').className).toContain('max-lg:sr-only');
  });

  it('「確定済みも表示」のスイッチを切り替える', async () => {
    const { onShowConfirmedChange, user } = setup();
    await user.click(screen.getByRole('switch', { name: '確定済みも表示' }));
    expect(onShowConfirmedChange).toHaveBeenCalledWith(true);
  });

  it('対応の無いパブリッシャーの件数と説明を出す', () => {
    setup();
    expect(screen.getByText('対応の無いパブリッシャー 4 件')).toBeInTheDocument();
    expect(
      screen.getByText(
        '届いたプロフィールのうち、サイト上のID とパブリッシャーの対応がまだ無いもの'
      )
    ).toBeInTheDocument();
  });
});

describe('PublishersHeaderBar（選択モード）', () => {
  it('選択の入口を出し、押すと開始を求める', async () => {
    const onEnter = vi.fn();
    const user = userEvent.setup();
    render(
      <PublishersHeaderBar
        search={{ q: '', onCommit: vi.fn(), placeholder: '名前で検索' }}
        showConfirmed={false}
        onShowConfirmedChange={vi.fn()}
        unmatchedCount={1}
        selectEntry={{ onEnter, inline: true }}
      />
    );
    await user.click(screen.getByRole('button', { name: '選択' }));
    expect(onEnter).toHaveBeenCalledTimes(1);
  });

  it('SP の「選択」は検索欄と 1 行を占め、「確定済みも表示」を次の行へ送る（検索の文言を切らない）', () => {
    setup({ selectEntry: { onEnter: vi.fn(), inline: true } });
    const row = screen.getByRole('button', { name: '選択' }).closest('div.flex-1');
    expect(row?.className).toContain('max-lg:basis-full');
  });

  it('選択バーがあれば見出し行と差し替える（件数の説明は残す）', () => {
    render(
      <PublishersHeaderBar
        search={{ q: '', onCommit: vi.fn(), placeholder: '名前で検索' }}
        showConfirmed={false}
        onShowConfirmedChange={vi.fn()}
        unmatchedCount={4}
        selectEntry={{ onEnter: vi.fn(), inline: false }}
        selectBar={<div>BAR</div>}
      />
    );
    expect(screen.getByText('BAR')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('名前で検索')).toBeNull();
    expect(screen.queryByRole('button', { name: '選択' })).toBeNull();
    expect(screen.getByText(/対応の無いパブリッシャー 4 件/)).toBeInTheDocument();
  });
});
