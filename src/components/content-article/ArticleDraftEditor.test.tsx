import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';

const mocks = vi.hoisted(() => ({ getArticleBody: vi.fn(), getContent: vi.fn() }));
vi.mock('../../services/api', () => ({ api: mocks }));

import { ArticleDraftsProvider } from '../../contexts/ArticleDraftsProvider';
import type { ExistingArticleSummary } from '../../contexts/ArticleDraftsProvider';
import type { ArticleDraft } from '../../utils/articleDrafts/articleDraftSummary';
import type { ArticleDraftsState } from '../../utils/articleDrafts/articleDraftsReducer';
import { EMPTY_ARTICLE_FORM, type ArticleFormState } from '../../utils/articleForm';
import { resetMarkdownModuleForTest } from '../../utils/markdown/loadMarkdown';
import type { TaResolveContext } from '../../utils/markdown/resolveTaRef';
import { ArticleDraftEditor } from './ArticleDraftEditor';

const ctx: TaResolveContext = {
  mainContentId: 1,
  members: [{ id: 1, contentTypeId: 'manga', totalPages: 0, files: [] }],
  pageUrl: () => ''
};

const form = (over: Partial<ArticleFormState> = {}): ArticleFormState => ({
  ...EMPTY_ARTICLE_FORM,
  ...over
});
const draft = (key: string, over: Partial<ArticleDraft> = {}): ArticleDraft => {
  const f = form({ title: key, body: `本文${key}` });
  return {
    key,
    articleId: null,
    origin: 'manual',
    collectedId: null,
    form: f,
    initial: EMPTY_ARTICLE_FORM,
    target: 'child',
    summary: { label: key },
    removed: false,
    ...over
  };
};
const restored = (drafts: ArticleDraft[], activeKey: string | null): ArticleDraftsState => ({
  drafts,
  activeKey
});

/** 選択はタブ行の仕事なので、テストでは Context から直接選ぶ */
function Select({ draftKey }: { draftKey: string }) {
  const { actions } = useArticleDraftsList();
  useEffect(() => actions.select(draftKey), [actions, draftKey]);
  return null;
}

function renderEditor(props: {
  restored?: ArticleDraftsState;
  initialSummaries?: ExistingArticleSummary[];
  contentId?: number;
  select?: string;
}) {
  return render(
    <ArticleDraftsProvider restored={props.restored} initialSummaries={props.initialSummaries}>
      {props.select && <Select draftKey={props.select} />}
      <ArticleDraftEditor contentId={props.contentId} ctx={ctx} />
    </ArticleDraftsProvider>
  );
}

beforeEach(() => {
  resetMarkdownModuleForTest();
  mocks.getArticleBody.mockReset();
  mocks.getContent
    .mockReset()
    .mockResolvedValue({ id: 1, label: '既存', url: null, releaseDate: null, releasedAt: null });
});

describe('ArticleDraftEditor', () => {
  it('タブ行と重なる部品は無い（見出し・チップ・記事を追加・ゴミ箱・題名の欄）', () => {
    renderEditor({ restored: restored([draft('A'), draft('B')], 'A') });
    expect(screen.queryByRole('heading', { name: '記事' })).toBeNull();
    expect(screen.queryByRole('tablist', { name: '記事' })).toBeNull();
    expect(screen.queryByRole('button', { name: '記事を追加' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'この記事を削除' })).toBeNull();
    expect(screen.queryByLabelText('タイトル')).toBeNull();
    expect(screen.queryByText('採録から')).toBeNull();
  });

  it('選んだ下書きの本文を出し、選択が変わると入れ替わる', () => {
    const { unmount } = renderEditor({ restored: restored([draft('A'), draft('B')], 'B') });
    expect(screen.getByRole('textbox', { name: '本文' })).toHaveValue('本文B');
    unmount();
    renderEditor({ restored: restored([draft('A'), draft('B')], 'A') });
    expect(screen.getByRole('textbox', { name: '本文' })).toHaveValue('本文A');
  });

  it('1 行目に「元 URL」「公開日時」、本文の見出しと注記、ソース / プレビューの小見出し', () => {
    renderEditor({ restored: restored([draft('A')], 'A') });
    expect(screen.getByLabelText('元 URL')).toBeInTheDocument();
    expect(screen.getByLabelText('公開日時')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '本文（Markdown）' })).toBeInTheDocument();
    expect(
      screen.getByText('左の本体・バリアントのファイルを押すとカーソル位置へ挿入')
    ).toBeInTheDocument();
    expect(screen.getByText('ソース')).toBeInTheDocument();
    expect(screen.getByText('プレビュー', { selector: 'span' })).toBeInTheDocument();
  });

  it('PC は URL と日時を横並び（日時は 180px）、SP は縦積み', () => {
    renderEditor({ restored: restored([draft('A')], 'A') });
    const row = screen.getByLabelText('元 URL').closest('div[class*="flex"]')!.parentElement!;
    expect(row.className).toContain('items-end');
    expect(row.className).toContain('@max-[700px]/shell:flex-col');
    // 欄の箱 = ラベルと入力欄を包む要素（入力欄は NativePickerInput の重ねの箱に入る）
    const dateWrap = screen.getByText('公開日時').parentElement!;
    expect(dateWrap.className).toContain('w-[180px]');
    expect(dateWrap.className).toContain('@max-[700px]/shell:w-full');
  });

  it('hideSourceFields: 元 URL・公開日時の欄を出さず、本文は出す（本体の記事）', () => {
    render(
      <ArticleDraftsProvider restored={restored([draft('A')], 'A')}>
        <ArticleDraftEditor ctx={ctx} hideSourceFields />
      </ArticleDraftsProvider>
    );
    expect(screen.queryByLabelText('元 URL')).toBeNull();
    expect(screen.queryByLabelText('公開日時')).toBeNull();
    expect(screen.getByRole('textbox', { name: '本文' })).toHaveValue('本文A');
  });

  it('入力した元 URL・公開日時が下書きに入る', async () => {
    renderEditor({ restored: restored([draft('A')], 'A') });
    await userEvent.type(screen.getByLabelText('元 URL'), 'https://e.com/a');
    expect(screen.getByLabelText('元 URL')).toHaveValue('https://e.com/a');
  });

  it('削除予定の下書きは編集させず、取り消しで戻せる', async () => {
    const existing = draft('E', {
      articleId: 5,
      removed: true,
      initial: form({ title: 'E', body: '本文E' })
    });
    renderEditor({ restored: restored([existing], 'E') });
    expect(screen.getByText('この記事は保存すると削除されます')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: '本文' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '取り消し' }));
    expect(screen.getByRole('textbox', { name: '本文' })).toHaveValue('本文E');
  });

  it('本文の未確定の参照を数える', async () => {
    const body = '![a](ta:pending/s/f/a.png)\n\n![b](ta:pending/s/f/b.png)';
    renderEditor({ restored: restored([draft('A', { form: form({ title: 'A', body }) })], 'A') });
    expect(await screen.findByText('未確定の参照 2 件')).toBeInTheDocument();
  });

  describe('既存記事の遅延読み込み', () => {
    const summaries: ExistingArticleSummary[] = [{ articleId: 1, label: '既存' }];
    it('選ぶと読み込み中 → 本文が出る', async () => {
      mocks.getArticleBody.mockResolvedValue('取得した本文');
      renderEditor({ initialSummaries: summaries, contentId: 10, select: 'existing-1' });
      await waitFor(() =>
        expect(screen.getByRole('textbox', { name: '本文' })).toHaveValue('取得した本文')
      );
      expect(mocks.getArticleBody).toHaveBeenCalledWith(1);
    });

    it('失敗したら案内と再試行を出し、再試行で取り直せる', async () => {
      mocks.getArticleBody
        .mockRejectedValueOnce(new Error('x'))
        .mockResolvedValueOnce('取得した本文');
      renderEditor({ initialSummaries: summaries, contentId: 10, select: 'existing-1' });
      expect(await screen.findByText('記事を取得できませんでした')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: '再試行' }));
      await waitFor(() =>
        expect(screen.getByRole('textbox', { name: '本文' })).toHaveValue('取得した本文')
      );
    });
  });
});

describe('ArticleDraftEditor: SP（編集 / プレビュー）', () => {
  const renderSp = () =>
    render(
      <ArticleDraftsProvider restored={restored([draft('A')], 'A')}>
        <ArticleDraftEditor ctx={ctx} />
      </ArticleDraftsProvider>
    );
  beforeEach(() => {
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() })
    );
  });

  it('編集 / プレビューのタブがあり、切り替えても textarea は同じ要素のまま（作り直さない）', async () => {
    renderSp();
    const textarea = screen.getByRole('textbox', { name: '本文' });
    expect(screen.getByRole('tab', { name: '編集' })).toHaveAttribute('aria-selected', 'true');
    const editWrap = textarea.closest('[class*="h-full"]')!.parentElement as HTMLElement;
    expect(editWrap.className).not.toContain('@max-[700px]/shell:hidden');
    await userEvent.click(screen.getByRole('tab', { name: 'プレビュー' }));
    expect(screen.getByRole('tab', { name: 'プレビュー' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    // SP ではプレビューだけを見せる（PC の 2 列は崩さない = CSS の container query だけで隠す）
    expect(editWrap.className).toContain('@max-[700px]/shell:hidden');
    expect(screen.getByRole('textbox', { name: '本文' })).toBe(textarea);
  });

  it('切り替えの行は PC では隠す class を持つ', () => {
    renderSp();
    const row = screen.getByRole('tablist', { name: '表示' }).parentElement!;
    expect(row.className).toContain('hidden');
    expect(row.className).toContain('@max-[700px]/shell:flex');
  });

  it('SP にも「挿入」ボタンは無い（挿入元はタブ行の「ファイル」のシート）', () => {
    renderSp();
    expect(screen.queryByRole('button', { name: '挿入' })).toBeNull();
  });
});
