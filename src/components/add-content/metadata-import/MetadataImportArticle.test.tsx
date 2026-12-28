import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { MetadataImportDialog } from './MetadataImportDialog';
import { EntitySuggestionsTestProvider } from '../../../test-utils/entitySuggestions';
import type { ExtractedMetadata } from '../../../utils/fileMetadata/types';
import type { CollectedDialogContext } from '../../../utils/collected/collectedTypes';

const EMPTY_CURRENT = {
  title: '',
  primaryCreatorName: '',
  publisherName: '',
  seriesName: '',
  volNumber: '',
  releaseDate: '',
  creators: [],
  tags: []
};

const CONTEXT: CollectedDialogContext = {
  collectedId: 12,
  platformId: 3,
  platformName: 'サイトA',
  externalId: 'RJ01',
  linkedContent: null,
  purchase: null,
  hasDescription: false,
  hasListPrice: false,
  hasPaidPrice: false,
  existingKey: null
};

const set = (setId: number, kind: 'images' | 'audio') => ({
  collectedId: 12,
  setId,
  kind,
  fileCount: 5,
  totalBytes: 100,
  status: 'ready' as const
});

function metadata(articleBody: string): ExtractedMetadata {
  return { source: 'collected', title: '魔女の旅', creators: [], tagNames: [], articleBody };
}

/** sets=null は編集ページ（fileSets を持たない） */
async function renderDialog(
  body: string,
  sets: ReturnType<typeof set>[] | null = [set(7, 'images')]
) {
  await act(async () => {
    render(
      <MemoryRouter>
        <EntitySuggestionsTestProvider publishers={[]}>
          <MetadataImportDialog
            open
            metadata={metadata(body)}
            collected={sets ? { ...CONTEXT, fileSets: sets } : CONTEXT}
            target='main'
            current={EMPTY_CURRENT}
            autoTitle=''
            primaryCreatorLabel='サークル'
            releaseDateLabel='発売日'
            showPublisher
            contentTypeId='manga'
            creatorTypes={[]}
            knownTags={[]}
            onOpenNewTag={vi.fn()}
            onCancel={vi.fn()}
            onConfirm={vi.fn()}
          />
        </EntitySuggestionsTestProvider>
      </MemoryRouter>
    );
  });
  return userEvent.setup();
}

const rowOf = (setId: number) => document.getElementById(`collected-file-set-${setId}`);
const IMAGES_BODY = '![](ta:images/1)\n![](ta:images/2)';

describe('取り込みダイアログ: 記事の参照の繋がり方', () => {
  const scrollIntoView = vi.fn();
  beforeEach(() => {
    Element.prototype.scrollIntoView = scrollIntoView;
  });
  afterEach(() => {
    scrollIntoView.mockClear();
  });

  it('束が ON の間は警告が無く、行に「繋がります」と出る', async () => {
    await renderDialog(IMAGES_BODY);
    expect(screen.queryByTestId('article-drop-warning')).toBeNull();
    expect(screen.getByText('記事の画像 2 件が繋がります')).toBeInTheDocument();
    expect(rowOf(7)).toHaveClass('border-border');
  });

  it('束を OFF にすると、カードの警告と行の警告枠と「入れると、」が出て、ON に戻すと消える', async () => {
    const user = await renderDialog(IMAGES_BODY);
    await user.click(screen.getByRole('checkbox', { name: '画像を取り込む' }));
    expect(
      screen.getByText('うち画像 2 件は取り込まれません（画像の束が OFF）')
    ).toBeInTheDocument();
    expect(screen.getByText('入れると、記事の画像 2 件が繋がります')).toBeInTheDocument();
    expect(rowOf(7)).toHaveClass('border-warning');

    await user.click(screen.getByRole('checkbox', { name: '画像を取り込む' }));
    expect(screen.queryByTestId('article-drop-warning')).toBeNull();
    expect(rowOf(7)).not.toHaveClass('border-warning');
  });

  it('差分になる束にも「繋がります」が出る', async () => {
    await renderDialog('![](ta:audio/1)', [set(7, 'images'), set(8, 'audio')]);
    expect(rowOf(8)).toHaveTextContent('記事の音声 1 件が繋がります');
  });

  it('記事本文のチェックを外すと、警告も印も注記も出さず 1 行だけ', async () => {
    const user = await renderDialog(IMAGES_BODY);
    await user.click(screen.getByRole('checkbox', { name: '画像を取り込む' }));
    await user.click(screen.getByRole('checkbox', { name: '記事本文' }));
    expect(screen.getByText('記事本文は取り込みません')).toBeInTheDocument();
    expect(screen.queryByTestId('article-drop-warning')).toBeNull();
    expect(screen.queryByText(/入れると、記事の/)).toBeNull();
    expect(rowOf(7)).not.toHaveClass('border-warning');
  });

  it('「画像の束へ」で該当行へ寄せてチェックボックスへフォーカスする', async () => {
    const user = await renderDialog(IMAGES_BODY);
    await user.click(screen.getByRole('checkbox', { name: '画像を取り込む' }));
    await user.click(screen.getByRole('button', { name: '画像の束へ' }));
    expect(scrollIntoView).toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: '画像を取り込む' })).toHaveFocus();
  });

  it('参照の無い記事・束の無い採録では何も出さない', async () => {
    await renderDialog('参照なしの本文');
    expect(screen.queryByTestId('article-drop-warning')).toBeNull();
    expect(screen.queryByTestId('article-skipped')).toBeNull();
    expect(screen.queryByText(/繋がります/)).toBeNull();
  });

  it('記事本文が無ければ従来の本文（タブ無し）', async () => {
    await renderDialog('');
    expect(screen.queryByRole('tablist')).toBeNull();
  });
});

describe('取り込みダイアログ: 記事タブ', () => {
  const openArticleTab = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(
      within(screen.getByTestId('import-tabs-sp')).getByRole('tab', { name: '記事' })
    );
  };

  it('記事本文があるとタブが出て、記事は開くまで描かない', async () => {
    await renderDialog(IMAGES_BODY);
    expect(screen.getAllByRole('tablist')).toHaveLength(2);
    expect(screen.queryByRole('region', { name: '記事プレビュー' })).toBeNull();
  });

  it('記事タブのチップで束の行の状態も変わり、警告アイコンが付く', async () => {
    const user = await renderDialog(IMAGES_BODY);
    await openArticleTab(user);
    await user.click(await screen.findByRole('button', { name: '画像 5 枚 本体' }));
    expect(screen.getByRole('checkbox', { name: '画像を取り込む' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: '画像 5 枚 OFF' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(
      screen.getAllByRole('img', { name: '取り込まれない参照があります' }).length
    ).toBeGreaterThan(0);
  });

  it('記事パネルの「画像の束へ」で「そのまま入る」へ移り、行へ寄せる', async () => {
    const user = await renderDialog(IMAGES_BODY);
    await openArticleTab(user);
    await user.click(await screen.findByRole('button', { name: '画像 5 枚 本体' }));
    await user.click(
      within(screen.getByTestId('import-panel-article')).getByRole('button', { name: '画像の束へ' })
    );
    expect(screen.getByTestId('import-panel-article')).toHaveClass('hidden');
    expect(screen.getByTestId('import-panel-ready')).toHaveClass('block');
    expect(screen.getByRole('checkbox', { name: '画像を取り込む' })).toHaveFocus();
  });

  it('編集ページ（束なし）は記事タブを出すが、チップ・警告・印なしで中立表示', async () => {
    const user = await renderDialog(IMAGES_BODY, null);
    await openArticleTab(user);
    expect((await screen.findAllByText('採録のファイル')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /画像 \d+ 枚/ })).toBeNull();
    expect(screen.queryByTestId('article-drop-warning')).toBeNull();
  });
});
