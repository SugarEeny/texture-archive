import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { EntitySuggestionsContext } from '../../contexts/EntitySuggestionsContext';
import { KindOwnerFields } from './KindOwnerFields';

type Props = ComponentProps<typeof KindOwnerFields>;

function makeProps(over: Partial<Props> = {}): Props {
  return {
    to: 'purchase',
    owner: {
      value: {
        kind: 'author',
        publisher: { name: '', id: null },
        author: { name: '月影', id: 10 }
      },
      setKind: vi.fn(),
      setPublisherName: vi.fn(),
      selectPublisher: vi.fn(),
      setPurchaseAuthorName: vi.fn(),
      selectPurchaseAuthor: vi.fn()
    },
    author: { name: '月影', id: 10, setName: vi.fn(), select: vi.fn() },
    contentTypeId: 'manga',
    contentTypes: [],
    error: null,
    carryNote: null,
    publisherNote: null,
    ...over
  };
}

function renderFields(props: Props) {
  render(
    <EntitySuggestionsContext.Provider
      value={{
        creators: [],
        publishers: [],
        series: [],
        isLoaded: true,
        seriesLoaded: true,
        refresh: vi.fn()
      }}
    >
      <KindOwnerFields {...props} />
    </EntitySuggestionsContext.Provider>
  );
}

describe('KindOwnerFields', () => {
  it('購入ならパブリッシャー / 作者の切り替え付きの持ち主欄', () => {
    renderFields(makeProps());
    expect(screen.getByRole('radio', { name: 'パブリッシャー' })).toBeInTheDocument();
    expect(screen.getByDisplayValue('月影')).toBeInTheDocument();
  });

  it('サブスク / SNS なら作者名の欄（サークル切り替えは無い）', () => {
    renderFields(makeProps({ to: 'subscription' }));
    expect(screen.queryByRole('radio', { name: 'パブリッシャー' })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/作者名/)).toHaveValue('月影');
  });

  it('引き継ぎの注記とサークルが外れる注記を出す', () => {
    renderFields(
      makeProps({
        to: 'subscription',
        carryNote: '購入の作者を引き継ぎました。変えることもできます。',
        publisherNote: 'パブリッシャー「X」は持ち主から外れます。'
      })
    );
    expect(
      screen.getByText('購入の作者を引き継ぎました。変えることもできます。')
    ).toBeInTheDocument();
    expect(screen.getByText('パブリッシャー「X」は持ち主から外れます。')).toBeInTheDocument();
  });

  it('作者が必須のエラーは作者欄の下に出る', () => {
    renderFields(makeProps({ to: 'social_media', error: '作者を入れてください' }));
    expect(screen.getByText('作者を入れてください')).toBeInTheDocument();
  });

  it('持ち主のエラーは購入のときに出る', () => {
    renderFields(makeProps({ error: 'パブリッシャーか作者のどちらかを入れてください' }));
    expect(screen.getByText('パブリッシャーか作者のどちらかを入れてください')).toBeInTheDocument();
  });

  it('サイトのエラーはここには出さない', () => {
    renderFields(makeProps({ error: 'サイトを選んでください' }));
    expect(screen.queryByText('サイトを選んでください')).not.toBeInTheDocument();
  });

  it('一覧から選ぶモーダルはダイアログの上（stacked）に重なる', async () => {
    renderFields(makeProps({ to: 'subscription' }));
    await userEvent.click(screen.getByRole('button', { name: '一覧から選ぶ' }));
    expect(await screen.findByTestId('unified-modal-backdrop')).toHaveClass('z-[72]');
  });
});
