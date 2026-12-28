import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ImportReadySection } from './ImportReadySection';
import type { ReadyCard } from '../../../utils/fileMetadata/buildReadyCards';

const CARDS: ReadyCard[] = [
  {
    key: 'title',
    label: 'タイトル',
    value: '魔女の旅',
    checked: true,
    selectionKey: 'title'
  },
  {
    key: 'releaseDate',
    label: '公開日',
    value: '2020-05-03',
    checked: true,
    selectionKey: 'releaseDate'
  },
  {
    key: 'tags',
    label: 'タグ',
    value: 'ASMR（1件）',
    checked: true,
    selectionKey: null
  }
];

function renderSection(overrides: Partial<Parameters<typeof ImportReadySection>[0]> = {}) {
  const onToggle = vi.fn();
  const onToggleAll = vi.fn();
  render(
    <ImportReadySection
      cards={CARDS}
      onToggle={onToggle}
      onToggleAll={onToggleAll}
      {...overrides}
    />
  );
  return { onToggle, onToggleAll, user: userEvent.setup() };
}

describe('ImportReadySection', () => {
  it('カードを並べる', () => {
    renderSection();

    expect(screen.getByLabelText('タイトル')).toBeInTheDocument();
    expect(screen.getByLabelText('公開日')).toBeInTheDocument();
    expect(screen.getByLabelText('タグ')).toBeInTheDocument();
  });

  it('受け取った順に縦1列で並べる', () => {
    renderSection();

    const labels = screen.getAllByRole('checkbox').map((el) => el.getAttribute('aria-label'));
    expect(labels).toEqual(CARDS.map((c) => c.label));
  });

  it('チェックを反転させると onToggle にカードと次の値を渡す', async () => {
    const { onToggle, user } = renderSection();

    await user.click(screen.getByLabelText('公開日'));

    expect(onToggle).toHaveBeenCalledWith(CARDS[1], false);
  });

  it('「すべて外す」を押すと onToggleAll(false) を呼び、全部外れていれば「すべて入れる」になる', async () => {
    const { onToggleAll, user } = renderSection();
    await user.click(screen.getByRole('button', { name: 'すべて外す' }));
    expect(onToggleAll).toHaveBeenCalledWith(false);

    const allOff = CARDS.map((c) => ({ ...c, checked: false }));
    const { user: user2, onToggleAll: onToggleAll2 } = renderSection({ cards: allOff });
    expect(screen.getAllByRole('button', { name: 'すべて入れる' })[0]).toBeInTheDocument();
    await user2.click(screen.getAllByRole('button', { name: 'すべて入れる' })[0]);
    expect(onToggleAll2).toHaveBeenCalledWith(true);
  });

  it('selectionKey が null のカードは disabled', () => {
    renderSection();

    expect(screen.getByLabelText('タグ')).toBeDisabled();
    expect(screen.getByLabelText('タイトル')).not.toBeDisabled();
  });

  it('カードが0枚でも見出しと件数 0 を出し、一覧の代わりに空状態の1行を出す（すべて入れる / 外すは出さない）', () => {
    renderSection({ cards: [] });

    expect(screen.getByText('そのまま入る')).toBeInTheDocument();
    expect(screen.getByTestId('ready-count-badge')).toHaveTextContent('0');
    expect(screen.getByText('そのまま入る項目はありません')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /すべて/ })).not.toBeInTheDocument();
  });
});

describe('ImportReadySection - 作品ファイルの行（filesRow）', () => {
  it('先頭に並ぶ', () => {
    renderSection({
      filesRow: { node: <div data-testid='files-row'>作品ファイル行</div>, checkedCount: 1 }
    });

    const filesRow = screen.getByTestId('files-row');
    const title = screen.getByLabelText('タイトル');
    // Node.DOCUMENT_POSITION_FOLLOWING: filesRow が title より前にある
    expect(filesRow.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('件数バッジに checkedCount を足す（束が複数ならその数）', () => {
    renderSection({
      filesRow: { node: <div data-testid='files-row' />, checkedCount: 2 }
    });
    expect(screen.getByTestId('ready-count-badge')).toHaveTextContent('5');
  });

  it('checkedCount=1 なら件数バッジに +1 する', () => {
    renderSection({
      filesRow: { node: <div data-testid='files-row' />, checkedCount: 1 }
    });
    // CARDS は全部 checked（3件）+ filesRow の1件
    expect(screen.getByTestId('ready-count-badge')).toHaveTextContent('4');
  });

  it('checkedCount=0 なら件数バッジに数えない', () => {
    renderSection({
      filesRow: { node: <div data-testid='files-row' />, checkedCount: 0 }
    });
    expect(screen.getByTestId('ready-count-badge')).toHaveTextContent('3');
  });

  it('cards が0枚でも filesRow があれば空状態にせず、すべて入れる/外すも出す', () => {
    renderSection({
      cards: [],
      filesRow: { node: <div data-testid='files-row' />, checkedCount: 1 }
    });
    expect(screen.queryByText('そのまま入る項目はありません')).not.toBeInTheDocument();
    expect(screen.getByTestId('files-row')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'すべて外す' })).toBeInTheDocument();
  });

  it('filesRow も渡さなければ今までどおり（先頭に何も足されない）', () => {
    renderSection();
    expect(screen.queryByTestId('files-row')).not.toBeInTheDocument();
  });
});

describe('ImportReadySection - サムネイルのピックカード（thumbnailPick）', () => {
  const CARDS_WITH_THUMBNAIL: ReadyCard[] = [
    ...CARDS,
    {
      key: 'thumbnail',
      label: 'サムネイル',
      value: '商品ページの画像',
      checked: true,
      selectionKey: 'thumbnail'
    }
  ];

  it('渡さなければ従来どおり CheckCard の値テキストを出す', () => {
    renderSection({ cards: CARDS_WITH_THUMBNAIL });
    expect(screen.getByText('商品ページの画像')).toBeInTheDocument();
    expect(screen.queryByTestId('pick-node')).not.toBeInTheDocument();
  });

  it('渡すと「サムネイル」カードの値欄がピックカードに変わる', () => {
    renderSection({
      cards: CARDS_WITH_THUMBNAIL,
      thumbnailPick: <div data-testid='pick-node'>PICK</div>
    });
    expect(screen.getByTestId('pick-node')).toBeInTheDocument();
    expect(screen.queryByText('商品ページの画像')).not.toBeInTheDocument();
    expect(screen.getByLabelText('サムネイル')).toBeChecked();
  });

  it('ピックカードに差し替えてもチェックの反転は onToggle にそのまま伝わる', async () => {
    const { onToggle, user } = renderSection({
      cards: CARDS_WITH_THUMBNAIL,
      thumbnailPick: <div data-testid='pick-node'>PICK</div>
    });
    await user.click(screen.getByLabelText('サムネイル'));
    expect(onToggle).toHaveBeenCalledWith(CARDS_WITH_THUMBNAIL[3], false);
  });

  // 行に選択の面を敷くと、中で選ばれた候補（同じ面）が溶け込んで見分けられない（実機で確認）。
  // キャンバス C-1 どおり行は枠だけにし、面は選ばれた候補だけが持つ
  it('ピックカードを持つ行は選択の面を敷かない（面は選ばれた候補だけが持つ）', () => {
    renderSection({
      cards: CARDS_WITH_THUMBNAIL,
      thumbnailPick: <div data-testid='pick-node'>PICK</div>
    });
    const row = screen.getByTestId('pick-node').closest('.rounded-lg');
    expect(row).not.toBeNull();
    expect(row!.className).not.toContain('bg-primary-soft');
  });

  it('サムネイル以外のカードには影響しない', () => {
    renderSection({
      cards: CARDS_WITH_THUMBNAIL,
      thumbnailPick: <div data-testid='pick-node'>PICK</div>
    });
    expect(screen.getByLabelText('タイトル')).toBeInTheDocument();
    expect(screen.getByText('魔女の旅')).toBeInTheDocument();
  });

  it('previous / note があるカードは取り消し線と注記を描く', () => {
    renderSection({
      cards: [
        {
          key: 'publisher',
          label: '作者',
          value: 'Mika Aoyama',
          previous: 'サークル ねこみみ工房',
          note: 'サークルを外して作者にします',
          noteTone: 'warning',
          checked: true,
          selectionKey: 'primaryCreator'
        }
      ]
    });

    expect(screen.getByText('サークル ねこみみ工房').className).toContain('line-through');
    expect(screen.getByText('サークルを外して作者にします')).toBeInTheDocument();
  });
});
