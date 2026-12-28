import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DetailVariantTab } from './DetailVariantTab';
import {
  createMockContentDetail,
  createMockContentDetailVariant,
  createMockContentDetailFile
} from '../../test-utils/mockContentDetail';
import type { ContentDetail } from '../../types/ui';

function renderTab(over: Partial<ContentDetail> = {}, selectedId = 1) {
  const content = createMockContentDetail({
    id: 1,
    title: '作品タイトル',
    contentTypeId: 'manga',
    files: [createMockContentDetailFile({ fileIndex: 0, fileSize: 327155712 })],
    childVariants: [
      createMockContentDetailVariant({
        id: 2,
        label: 'PDF版',
        files: [createMockContentDetailFile({ fileIndex: 0, fileSize: 104857600 })]
      })
    ],
    ...over
  });
  const onSelectVariant = vi.fn();
  render(
    <DetailVariantTab content={content} selectedId={selectedId} onSelectVariant={onSelectVariant} />
  );
  return { onSelectVariant };
}

describe('DetailVariantTab', () => {
  // 別扱いにすると「今どれを見ているか」が並びの外に置かれて分かりにくい
  it('本体もカードの1枚として並べる', () => {
    renderTab();
    expect(screen.getByRole('button', { name: /main/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /PDF版/ })).toBeInTheDocument();
  });

  it('ファイル数と合計サイズをキャプションに出す', () => {
    renderTab();
    expect(screen.getByText('1ファイル · 312.0 MB')).toBeInTheDocument();
    expect(screen.getByText('1ファイル · 100.0 MB')).toBeInTheDocument();
  });

  // B は「128ページ」と書いているが、ページ数は cbz を開かないと分からない
  it('サイズが分からなければファイル数だけ出す', () => {
    renderTab({
      files: [createMockContentDetailFile({ fileIndex: 0, fileSize: null })],
      childVariants: []
    });
    expect(screen.getByText('1ファイル')).toBeInTheDocument();
  });

  it('選択中は枠とチェックで示す', () => {
    renderTab({}, 2);
    expect(screen.getByTestId('variant-selected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'PDF版（表示中）' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'main に切り替える' })).toBeInTheDocument();
  });

  it('押すとその id で切り替える', async () => {
    const { onSelectVariant } = renderTab();
    await userEvent.click(screen.getByRole('button', { name: 'PDF版 に切り替える' }));
    expect(onSelectVariant).toHaveBeenCalledWith(2);
  });

  // 言葉は utils/variantDisplay だけが決める（規約 §8.1）
  it('名前が無いバリアントは variantN へ落ちる', () => {
    renderTab({
      childVariants: [
        createMockContentDetailVariant({ id: 2, label: null, title: '' }),
        createMockContentDetailVariant({ id: 3, label: null, title: '' })
      ]
    });
    expect(screen.getByRole('button', { name: /variant1/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /variant2/ })).toBeInTheDocument();
  });

  // 固有タイトルが付く作品では連番より情報量が多い
  it('label が無くても title があればそれを使う', () => {
    renderTab({
      childVariants: [
        createMockContentDetailVariant({ id: 2, label: null, title: '拡張パック：氷の神殿' })
      ]
    });
    expect(screen.getByRole('button', { name: /拡張パック：氷の神殿/ })).toBeInTheDocument();
  });
});

describe('DetailVariantTab の「本体」と「本体にする」', () => {
  function renderWithPromote(onPromote?: (id: number) => void) {
    const content = createMockContentDetail({
      id: 1,
      title: '作品タイトル',
      childVariants: [
        createMockContentDetailVariant({ id: 2, label: 'PDF版' }),
        createMockContentDetailVariant({ id: 3, label: '記事', contentTypeId: 'article' })
      ]
    });
    const onSelectVariant = vi.fn();
    render(
      <DetailVariantTab
        content={content}
        selectedId={1}
        onSelectVariant={onSelectVariant}
        onPromote={onPromote}
      />
    );
    return { onSelectVariant };
  }

  it('本体のカードに「本体」タグが付く。「本体にする」は本体には無い', () => {
    renderWithPromote(vi.fn());
    expect(screen.getByText('本体')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /を本体にする$/ })).toHaveLength(2);
  });

  it('バリアントの「本体にする」はそのカードの id で onPromote を呼び、カードの選択は動かさない', async () => {
    const onPromote = vi.fn();
    const { onSelectVariant } = renderWithPromote(onPromote);
    await userEvent.click(screen.getByRole('button', { name: '記事 を本体にする' }));
    expect(onPromote).toHaveBeenCalledWith(3);
    expect(onSelectVariant).not.toHaveBeenCalled();
  });

  it('onPromote を渡さなければ「本体にする」は出ない（本体タグは出る）', () => {
    renderWithPromote();
    expect(screen.queryByRole('button', { name: /を本体にする$/ })).toBeNull();
    expect(screen.getByText('本体')).toBeInTheDocument();
  });
});
