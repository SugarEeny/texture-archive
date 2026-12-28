import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMemo, useState } from 'react';
import { buildArticleDropView } from './buildArticleDropView';
import { ArticleFileSetChips } from './ArticleFileSetChips';
import { ImportArticlePanel } from './ImportArticlePanel';
import type { ArticleDropParts } from './useCollectedFilesDialogParts';
import type { CollectedDialogFileSet } from '../../../utils/collected/collectedTypes';
import type { ResolvedFilesChoiceRow } from '../../../utils/collected/collectedFilesChoice';
import { tallyArticleRefs } from '../../../utils/collected/articleRefFate';
import { resetMarkdownModuleForTest } from '../../../utils/markdown/loadMarkdown';

type Row = ResolvedFilesChoiceRow;
function row(over: Partial<Row> = {}): Row {
  return {
    setId: 7,
    kind: 'images',
    fileCount: 8,
    totalBytes: 1,
    status: 'ready',
    defaultChecked: true,
    canBeMain: true,
    note: null,
    variantOptions: [],
    variantDefault: '',
    variantDefaultWhenArticleMain: '',
    showVariantSelect: false,
    checked: true,
    isMain: true,
    variantContentType: '',
    variantNumber: null,
    ...over
  };
}
const dialogSet = (r: Row): CollectedDialogFileSet => ({
  collectedId: 12,
  setId: r.setId,
  kind: r.kind,
  fileCount: r.fileCount,
  totalBytes: 1,
  status: r.status
});
const refs = [{ kind: 'images', position: 1 }] as const;

describe('ArticleFileSetChips', () => {
  it('参照している種類の束だけ、状態の文言つきで出す', () => {
    const rows = [
      row(),
      row({ setId: 8, kind: 'audio', fileCount: 2, isMain: false, variantNumber: 1 }),
      row({ setId: 9, kind: 'video', fileCount: 1, checked: false, isMain: false })
    ];
    render(
      <ArticleFileSetChips
        rows={rows}
        tallies={tallyArticleRefs([...refs, { kind: 'audio', position: 1 }], rows)}
        setChecked={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: '画像 8 枚 本体' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: '音声 2 本 差分 1' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /動画/ })).toBeNull();
  });

  it('OFF は aria-pressed=false、押すと setChecked(setId, 反転)', async () => {
    const setChecked = vi.fn();
    const rows = [row({ checked: false, isMain: false })];
    render(
      <ArticleFileSetChips
        rows={rows}
        tallies={tallyArticleRefs(refs, rows)}
        setChecked={setChecked}
      />
    );
    const chip = screen.getByRole('button', { name: '画像 8 枚 OFF' });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(chip);
    expect(setChecked).toHaveBeenCalledWith(7, true);
  });

  it('受信中・取り込み済みは disabled', () => {
    const rows = [
      row({ status: 'receiving', canBeMain: false, checked: false, isMain: false }),
      row({
        setId: 8,
        kind: 'audio',
        status: 'imported',
        canBeMain: false,
        checked: false,
        isMain: false
      })
    ];
    render(
      <ArticleFileSetChips
        rows={rows}
        tallies={tallyArticleRefs([...refs, { kind: 'audio', position: 1 }], rows)}
        setChecked={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: '画像 8 枚 受信中' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '音声 8 本 取り込み済み' })).toBeDisabled();
  });
});

function Harness({
  jump,
  articleBodyChecked = true
}: {
  jump: (id: number) => void;
  articleBodyChecked?: boolean;
}) {
  const [checked, setChecked] = useState(true);
  const rows = useMemo(() => [row({ checked, isMain: checked })], [checked]);
  const article: ArticleDropParts = {
    ...buildArticleDropView(refs, rows, articleBodyChecked),
    rows,
    setChecked: (_id, next) => setChecked(next),
    jumpToSet: jump
  };
  return (
    <ImportArticlePanel body='![図](ta:images/1)' sets={rows.map(dialogSet)} article={article} />
  );
}

describe('ImportArticlePanel', () => {
  it('チップで OFF にすると警告が出て、画像に「取り込まれません」が付く', async () => {
    resetMarkdownModuleForTest();
    const jump = vi.fn();
    const user = userEvent.setup();
    render(<Harness jump={jump} />);
    const img = await screen.findByAltText('図');
    expect(screen.queryByText('取り込まれません')).toBeNull();

    await user.click(screen.getByRole('button', { name: '画像 8 枚 本体' }));
    expect(screen.getByText('取り込まれません')).toBeInTheDocument();
    expect(screen.getByText(/うち画像 1 件は取り込まれません/)).toBeInTheDocument();
    expect(screen.getByAltText('図')).toBe(img);

    await user.click(screen.getByRole('button', { name: '画像の束へ' }));
    expect(jump).toHaveBeenCalledWith(7);
  });

  // 記事本文を取り込まないなら、どの束を選んでも記事は繋がらない。印で煽らず 1 行だけにする（Q6）
  it('記事本文を取り込まないときは、束を OFF にしても画像に印を付けない', async () => {
    resetMarkdownModuleForTest();
    const user = userEvent.setup();
    render(<Harness jump={vi.fn()} articleBodyChecked={false} />);
    await screen.findByAltText('図');
    await user.click(screen.getByRole('button', { name: '画像 8 枚 本体' }));
    expect(screen.getByText('記事本文は取り込みません')).toBeInTheDocument();
    expect(screen.queryByText('取り込まれません')).toBeNull();
  });
});
