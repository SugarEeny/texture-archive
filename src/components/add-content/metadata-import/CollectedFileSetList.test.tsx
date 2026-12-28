import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  ResolvedFilesChoice,
  ResolvedFilesChoiceRow
} from '../../../utils/collected/collectedFilesChoice';
import { COLLECTED_FILE_KIND_VARIANT_OPTIONS } from '../../../utils/collected/collectedFileKinds';
import { COLLECTED_FILE_KIND_LABELS } from '../../../utils/collected/collectedFileSetView';
import { CollectedFileSetList } from './CollectedFileSetList';

const MB = 1024 * 1024;

function row(over: Partial<ResolvedFilesChoiceRow>): ResolvedFilesChoiceRow {
  const kind = over.kind ?? 'images';
  return {
    setId: 1,
    kind,
    fileCount: 12,
    totalBytes: 18 * MB,
    status: 'ready',
    defaultChecked: true,
    canBeMain: true,
    note: null,
    variantOptions: COLLECTED_FILE_KIND_VARIANT_OPTIONS[kind],
    variantDefault: COLLECTED_FILE_KIND_VARIANT_OPTIONS[kind][0],
    variantDefaultWhenArticleMain: COLLECTED_FILE_KIND_VARIANT_OPTIONS[kind][0],
    showVariantSelect: COLLECTED_FILE_KIND_VARIANT_OPTIONS[kind].length > 1,
    checked: true,
    isMain: false,
    variantContentType: COLLECTED_FILE_KIND_VARIANT_OPTIONS[kind][0],
    variantNumber: null,
    ...over
  };
}

function choice(rows: ResolvedFilesChoiceRow[], over: Partial<ResolvedFilesChoice> = {}) {
  const main = rows.find((r) => r.isMain)?.setId ?? null;
  return {
    rows,
    checkedCount: rows.filter((r) => r.checked).length,
    mainSetId: main,
    mainKindMismatch: false,
    mainIsArticle: false,
    replacesLocalFiles: false,
    plan: { main, variants: [] },
    ...over
  } satisfies ResolvedFilesChoice;
}

function setup(c: ResolvedFilesChoice) {
  const handlers = {
    onCheckedChange: vi.fn(),
    onMainChange: vi.fn(),
    onVariantContentTypeChange: vi.fn()
  };
  render(<CollectedFileSetList choice={c} {...handlers} />);
  return handlers;
}

const mainImages = row({ setId: 1, isMain: true });
const variantAudio = row({
  setId: 2,
  kind: 'audio',
  fileCount: 3,
  totalBytes: 412 * MB,
  variantContentType: 'voice',
  variantNumber: 1
});

const articleMain = {
  charCount: 8420,
  refCounts: { images: 5, audio: 1 },
  state: {
    available: true,
    checked: true,
    selectable: true,
    disabledReason: null,
    defaultMain: false
  }
};

describe('CollectedFileSetList の記事本文の行', () => {
  it('articleMain があれば先頭の行になり、押すと onMainChange("article")', async () => {
    const rows = [mainImages, variantAudio];
    const handlers = {
      onCheckedChange: vi.fn(),
      onMainChange: vi.fn(),
      onVariantContentTypeChange: vi.fn()
    };
    render(<CollectedFileSetList choice={choice(rows)} articleMain={articleMain} {...handlers} />);
    expect(screen.getAllByRole('listitem')[0]).toHaveAttribute(
      'data-testid',
      'collected-article-main-row'
    );
    await userEvent.click(screen.getByRole('radio', { name: '記事本文を本体にする' }));
    expect(handlers.onMainChange).toHaveBeenCalledWith('article');
  });

  it('記事が本体のとき、記事の行が選ばれ束の行は差分（本体ラジオは未選択）', () => {
    const rows = [row({ setId: 1, variantNumber: 1 })];
    render(
      <CollectedFileSetList
        choice={choice(rows, { mainIsArticle: true })}
        articleMain={articleMain}
        onCheckedChange={vi.fn()}
        onMainChange={vi.fn()}
        onVariantContentTypeChange={vi.fn()}
      />
    );
    expect(screen.getByRole('radio', { name: '記事本文を本体にする' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '画像を本体にする' })).not.toBeChecked();
    expect(screen.queryByText('本体にしない', { exact: false })).toBeInTheDocument();
  });

  it('articleMain が無ければ記事の行を出さない', () => {
    setup(choice([mainImages]));
    expect(screen.queryByTestId('collected-article-main-row')).not.toBeInTheDocument();
  });
});

describe('CollectedFileSetList', () => {
  it('見出しと補足を出す', () => {
    setup(choice([mainImages]));
    expect(screen.getByText('作品ファイル')).toBeInTheDocument();
    expect(screen.getByText('取り込む束にチェック · 本体は 1 つ')).toBeInTheDocument();
  });

  it('1 行目は種類 + 数 + 単位、2 行目はサイズ + 状態。差分行は「差分 N へ載ります」', () => {
    setup(choice([mainImages, variantAudio]));
    const rows = screen.getAllByRole('listitem');
    expect(within(rows[0]).getByText('画像 12 枚')).toBeInTheDocument();
    expect(within(rows[0]).getByText('18.0 MB · 完了')).toBeInTheDocument();
    expect(
      within(rows[1]).getByText(`音声 3 ${COLLECTED_FILE_KIND_LABELS.audio.unit}`)
    ).toBeInTheDocument();
    expect(within(rows[1]).getByText('412.0 MB · 完了 · 差分 1 へ載ります')).toBeInTheDocument();
  });

  it('選ばれた（チェック済みの）行にだけ data-checked が付く', () => {
    setup(choice([mainImages, row({ setId: 2, kind: 'text', checked: false })]));
    const rows = screen.getAllByRole('listitem');
    expect(rows[0]).toHaveAttribute('data-checked');
    expect(rows[1]).not.toHaveAttribute('data-checked');
  });

  it('チェックで onCheckedChange、本体のラジオで onMainChange', async () => {
    const h = setup(choice([mainImages, variantAudio]));
    await userEvent.click(screen.getByRole('checkbox', { name: '音声を取り込む' }));
    expect(h.onCheckedChange).toHaveBeenCalledWith(2, false);
    await userEvent.click(screen.getByRole('radio', { name: '音声を本体にする' }));
    expect(h.onMainChange).toHaveBeenCalledWith(2);
  });

  it('ラジオを押してもチェックは反転しない', async () => {
    const h = setup(choice([mainImages, variantAudio]));
    await userEvent.click(screen.getByRole('radio', { name: '音声を本体にする' }));
    expect(h.onCheckedChange).not.toHaveBeenCalled();
  });

  it('本体にしない を選べる', async () => {
    const h = setup(choice([mainImages, variantAudio]));
    await userEvent.click(screen.getByRole('radio', { name: '本体にしない' }));
    expect(h.onMainChange).toHaveBeenCalledWith('none');
  });

  it('受信中・取り込み済みはチェックもラジオも無効で、行の下に注記', () => {
    setup(
      choice([
        mainImages,
        row({
          setId: 2,
          kind: 'audio',
          status: 'receiving',
          canBeMain: false,
          checked: false,
          note: '受信中は取り込めません。揃うと選べます'
        }),
        row({
          setId: 3,
          kind: 'text',
          status: 'imported',
          canBeMain: false,
          checked: false,
          note: '取り込み済みです'
        })
      ])
    );
    expect(screen.getByRole('checkbox', { name: '音声を取り込む' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: '音声を本体にする' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: '本文を取り込む' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: '本文を本体にする' })).toBeDisabled();
    expect(screen.getByText('受信中は取り込めません。揃うと選べます')).toBeInTheDocument();
    expect(screen.getByText('取り込み済みです')).toBeInTheDocument();
    expect(screen.getByText(/· 受信中$/)).toBeInTheDocument();
  });

  it('チェックの無い行のラジオは押せない', () => {
    setup(choice([mainImages, row({ setId: 2, kind: 'text', checked: false })]));
    expect(screen.getByRole('radio', { name: '本文を本体にする' })).toBeDisabled();
  });

  it('差分行にだけ作品形式のセレクトが出て、変えるとコールバック', async () => {
    const h = setup(choice([mainImages, variantAudio]));
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    const select = screen.getByRole('combobox', { name: '音声の作品形式' });
    expect(select).toHaveTextContent('音声作品');
    await userEvent.click(select);
    await userEvent.click(screen.getByRole('option', { name: 'オーディオ' }));
    expect(h.onVariantContentTypeChange).toHaveBeenCalledWith(2, 'audio');
  });

  it('候補が 1 つの種類（動画）の差分行はセレクトを出さない', () => {
    setup(choice([mainImages, row({ setId: 4, kind: 'video', variantNumber: 1 })]));
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('手元のファイルが置き換わるとき、本体の行の下に注記を出す', () => {
    setup(choice([mainImages], { replacesLocalFiles: true }));
    expect(
      screen.getByText('メインの手元のファイルは、この束に置き換わります')
    ).toBeInTheDocument();
  });

  it('種類不一致は警告枠で出す', () => {
    setup(choice([mainImages], { mainKindMismatch: true }));
    const note = screen.getByTestId('collected-file-set-mismatch');
    expect(note).toHaveClass('border-warning');
    expect(note).toHaveTextContent('画像');
  });

  // 選ばれた行の面（bg-primary-soft）の上でも、未選択の丸の枠が見えるようにする（ダーク）。
  // 色そのものは jsdom で測れないのでクラスの有無まで。無効（enabled: 以外）は今のまま
  it('本体ラジオは未選択のときだけ枠を muted-foreground にする（無効には当てない）', () => {
    setup(choice([mainImages, variantAudio]));
    const radio = screen.getAllByRole('radio')[1];
    expect(radio).toHaveClass('enabled:data-[state=unchecked]:border-muted-foreground');
  });
});
