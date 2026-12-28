import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { EntitySuggestionsContext } from '../../contexts/EntitySuggestionsContext';
import type { EntitySuggestionItem } from '../../services/api';
import type { PurchaseOwnerValue } from '../../utils/purchaseOwner';
import { PurchaseOwnerField } from './PurchaseOwnerField';

type FieldProps = ComponentProps<typeof PurchaseOwnerField>;

const contentTypes = [{ id: 'manga', name: '漫画' }] as unknown as FieldProps['contentTypes'];

const item = (id: number, name: string): EntitySuggestionItem => ({
  id,
  name,
  distinguishingText: null,
  iconPath: null,
  imageUrl: null,
  totalCount: 1,
  countsByContentType: { manga: 1 },
  aliases: []
});

function makeOwner(
  value: Partial<PurchaseOwnerValue> = {},
  fns: Partial<FieldProps['owner']> = {}
): FieldProps['owner'] {
  return {
    value: {
      kind: 'publisher',
      publisher: { name: '', id: null },
      author: { name: '', id: null },
      ...value
    },
    setKind: vi.fn(),
    setPublisherName: vi.fn(),
    selectPublisher: vi.fn(),
    setPurchaseAuthorName: vi.fn(),
    selectPurchaseAuthor: vi.fn(),
    ...fns
  };
}

function renderField(props: Partial<FieldProps> & { owner: FieldProps['owner'] }) {
  render(
    <EntitySuggestionsContext.Provider
      value={{
        creators: [item(1, 'Mika Aoyama')],
        publishers: [item(10, 'あかつき社')],
        series: [],
        isLoaded: true,
        seriesLoaded: true,
        refresh: vi.fn()
      }}
    >
      <PurchaseOwnerField contentTypeId='manga' contentTypes={contentTypes} {...props} />
    </EntitySuggestionsContext.Provider>
  );
}

describe('PurchaseOwnerField', () => {
  it('セグメントで作者を選ぶと setKind が呼ばれ、プレースホルダーが作者用になる', async () => {
    const owner = makeOwner({ kind: 'author' });
    renderField({ owner });
    expect(screen.getByPlaceholderText(/作者名を入力/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'パブリッシャー' }));
    expect(owner.setKind).toHaveBeenCalledWith('publisher');
  });

  it('セグメントで種類を替えたときも onEdit（エラー消去）が呼ばれる', async () => {
    const onEdit = vi.fn();
    renderField({ owner: makeOwner(), onEdit });
    await userEvent.click(screen.getByRole('radio', { name: '作者' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('作者の種類で入力すると setPurchaseAuthorName へ流れ、onEdit も呼ばれる', async () => {
    const owner = makeOwner({ kind: 'author' });
    const onEdit = vi.fn();
    renderField({ owner, onEdit });
    await userEvent.type(screen.getByPlaceholderText(/作者名を入力/), 'M');
    expect(owner.setPurchaseAuthorName).toHaveBeenCalledWith('M');
    expect(owner.setPublisherName).not.toHaveBeenCalled();
    expect(onEdit).toHaveBeenCalled();
  });

  it('未登録の名前には種類つきの「新しい…として作ります」が出る', () => {
    renderField({
      owner: makeOwner({ kind: 'author', author: { name: '新人', id: null } })
    });
    expect(screen.getByTestId('owner-new-hint')).toHaveTextContent('新しい作者として作ります');
  });

  it('既存の名前なら新規の注記は出ない', () => {
    renderField({
      owner: makeOwner({ kind: 'publisher', publisher: { name: 'あかつき社', id: 10 } })
    });
    expect(screen.queryByTestId('owner-new-hint')).not.toBeInTheDocument();
  });

  it('今の種類が空でもう片方が埋まっていると「戻す」リンクが出て、押すと元の種類へ戻る', async () => {
    const owner = makeOwner({ kind: 'author', publisher: { name: 'ねこみみ工房', id: 3 } });
    renderField({ owner });
    await userEvent.click(
      screen.getByRole('button', { name: 'パブリッシャー「ねこみみ工房」に戻す' })
    );
    expect(owner.setKind).toHaveBeenCalledWith('publisher');
  });

  it('今の種類に値があれば「戻す」リンクは出ない', () => {
    renderField({
      owner: makeOwner({
        kind: 'author',
        author: { name: 'Mika Aoyama', id: 1 },
        publisher: { name: 'ねこみみ工房', id: 3 }
      })
    });
    expect(screen.queryByRole('button', { name: /に戻す$/ })).not.toBeInTheDocument();
  });

  it("pickerLayer='stacked' を渡すと一覧から選ぶモーダルが重ね層で開く", async () => {
    renderField({ owner: makeOwner(), pickerLayer: 'stacked' });
    await userEvent.click(screen.getByRole('button', { name: '一覧から選ぶ' }));
    expect(await screen.findByTestId('unified-modal-backdrop')).toHaveClass('z-[72]');
  });

  it('pickerLayer 省略時は今まで通りの層', async () => {
    renderField({ owner: makeOwner() });
    await userEvent.click(screen.getByRole('button', { name: '一覧から選ぶ' }));
    expect(await screen.findByTestId('unified-modal-backdrop')).toHaveClass('z-[60]');
  });

  it('エラー文言を欄の下に出す', () => {
    renderField({ owner: makeOwner(), error: 'パブリッシャーか作者のどちらかを入れてください' });
    expect(screen.getByText('パブリッシャーか作者のどちらかを入れてください')).toBeInTheDocument();
  });

  it('変更ありなら「元:」と、種類と値をまとめて戻すリセットが出る', async () => {
    const onReset = vi.fn();
    renderField({
      owner: makeOwner({ kind: 'author', author: { name: 'Mika Aoyama', id: 1 } }),
      modified: true,
      onReset,
      initial: { kind: 'publisher', name: 'ねこみみ工房', id: 3 }
    });
    expect(screen.getByText('元: パブリッシャー「ねこみみ工房」')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'パブリッシャー / 作者を元に戻す' }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('変更なしなら「元:」もリセットも出ない', () => {
    renderField({
      owner: makeOwner({ publisher: { name: 'あかつき社', id: 10 } }),
      initial: { kind: 'publisher', name: 'あかつき社', id: 10 }
    });
    expect(screen.queryByText(/^元:/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /元に戻す/ })).not.toBeInTheDocument();
  });
});
