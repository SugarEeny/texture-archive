import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthContext, type AuthContextValue } from '../../contexts/AuthContext';

vi.mock('../../hooks/useProcessingStatus', () => ({ useProcessingStatus: () => null }));

// list 版 Virtuoso は jsdom で高さを測れず 0 件しか描かない
vi.mock('react-virtuoso', () => ({
  Virtuoso: ({
    data,
    itemContent
  }: {
    data: unknown[];
    itemContent: (i: number, item: unknown) => React.ReactNode;
  }) => (
    <div>
      {data.map((item, i) => (
        <div key={i}>{itemContent(i, item)}</div>
      ))}
    </div>
  )
}));

vi.mock('../../hooks/useArchiveEntry', () => ({
  useArchiveEntry: vi.fn(() => ({ entries: [], isLoading: false, error: false }))
}));

import { useArchiveEntry } from '../../hooks/useArchiveEntry';

const mockUseArchiveEntry = vi.mocked(useArchiveEntry);

import {
  createMockContentDetail,
  createMockContentDetailFile,
  createMockContentDetailVariant
} from '../../test-utils/mockContentDetail';
import { ContentDetailBody } from './ContentDetailBody';
import { api } from '../../services/api';

const content = createMockContentDetail({
  id: 1,
  title: '作品タイトル',
  contentTypeId: 'manga',
  files: [createMockContentDetailFile({ fileIndex: 0, fileName: 'honbun.cbz' })],
  progress: [{ fileIndex: 0, position: 3, isFinished: false }],
  childVariants: [
    createMockContentDetailVariant({
      id: 2,
      label: 'PDF版',
      contentTypeId: 'novel',
      files: [createMockContentDetailFile({ fileIndex: 0, fileName: 'variant.pdf' })]
    })
  ]
});

function renderBody(search = '') {
  return render(
    <MemoryRouter initialEntries={[`/contents/1${search}`]}>
      <ContentDetailBody content={content} />
    </MemoryRouter>
  );
}

/** 既定タブは「情報」なので、ファイル一覧を見るには1回開く */
async function openFilesTab() {
  await userEvent.click(screen.getByRole('tab', { name: /ファイル/ }));
}

describe('ComicInfo.xml のプレビュー', () => {
  it('cbz を 1 つ持つ漫画では ⋮ から開ける', async () => {
    // 外部依存（API）だけをモックする。フックやモーダルは本物を通す
    vi.spyOn(api, 'getComicInfoPreview').mockResolvedValue({
      xml: '<?xml version="1.0" encoding="utf-8"?>\n<ComicInfo />\n',
      reason: null,
      dropped: { creators: [], tags: [], pageTypes: [] },
      existing: 'none',
      currentHash: 'a'.repeat(64),
      writtenHash: null,
      writtenAt: null
    });
    render(
      <MemoryRouter initialEntries={['/contents/1']}>
        <ContentDetailBody content={{ ...content, path: 'purchase/1_pub/1_test' }} />
      </MemoryRouter>
    );
    await userEvent.click(screen.getByRole('button', { name: 'この作品の操作' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'ComicInfo.xml を表示' }));
    expect(await screen.findByRole('heading', { name: 'ComicInfo.xml' })).toBeInTheDocument();
    expect(api.getComicInfoPreview).toHaveBeenCalledWith(1);
  });

  it('動画では項目を出さない', async () => {
    render(
      <MemoryRouter initialEntries={['/contents/1']}>
        <ContentDetailBody
          content={createMockContentDetail({
            id: 1,
            contentTypeId: 'video',
            // 編集できる作品にして、メニュー自体は出るが ComicInfo の項目だけ無いことを見る
            platformType: 'purchase',
            path: 'purchase/1_pub/1_test',
            files: [createMockContentDetailFile({ fileIndex: 0, fileName: 'movie.mp4' })]
          })}
        />
      </MemoryRouter>
    );
    await userEvent.click(screen.getByRole('button', { name: 'この作品の操作' }));
    expect(await screen.findByRole('menuitem', { name: '編集' })).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'ComicInfo.xml を表示' })
    ).not.toBeInTheDocument();
  });
});

describe('ContentDetailBody', () => {
  it('既定では本体のファイルを出す', async () => {
    renderBody();
    await openFilesTab();

    expect(screen.getByText('honbun.cbz')).toBeInTheDocument();
    expect(screen.queryByText('variant.pdf')).not.toBeInTheDocument();
  });

  it('?variant で選んだバリアントのファイルに切り替わる', async () => {
    renderBody('?variant=2');
    await openFilesTab();

    expect(screen.getByText('variant.pdf')).toBeInTheDocument();
    expect(screen.queryByText('honbun.cbz')).not.toBeInTheDocument();
  });

  it('メタ情報は親のまま出す', () => {
    // バリアント行は販売情報を持たないので、差し替えると空欄だらけになる
    renderBody('?variant=2');

    expect(screen.getByText('作品タイトル')).toBeInTheDocument();
  });

  // 旧実装は詳細を開いた瞬間に全アーカイブを取っていた（248ファイルの作品では
  // ZipReader 248個・約1.3MB）。今は開いた1件だけを、選択中の実体に対して取る
  it('アーカイブの中身は開いた1件だけを、選択中の実体に対して取る', async () => {
    mockUseArchiveEntry.mockClear();
    renderBody();
    await openFilesTab();
    // 開く前は取りに行かない（fileIndex が undefined）
    expect(mockUseArchiveEntry).not.toHaveBeenCalledWith(1, 0);

    await userEvent.click(screen.getByRole('button', { name: 'honbun.cbz の中身を見る' }));
    expect(mockUseArchiveEntry).toHaveBeenCalledWith(1, 0);
  });
});

describe('記事の子', () => {
  const withArticle = createMockContentDetail({
    id: 1,
    title: '作品タイトル',
    contentTypeId: 'manga',
    totalPages: 3,
    childVariants: [
      createMockContentDetailVariant({ id: 9, label: '解説記事', contentTypeId: 'article' })
    ]
  });

  it('専用の「記事」タブは無く、バリアントタブから選んで読むと記事のビューアーへ進む', async () => {
    render(
      <MemoryRouter initialEntries={['/contents/1']}>
        <Routes>
          <Route path='/contents/:id' element={<ContentDetailBody content={withArticle} />} />
          <Route path='/contents/:id/view' element={<div>ビューアー</div>} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.queryByRole('tab', { name: /^記事/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: /バリアント/ }));
    await userEvent.click(screen.getByRole('button', { name: /解説記事 に切り替える/ }));
    await userEvent.click(screen.getByRole('button', { name: /^(読む|再開)$/ }));

    expect(await screen.findByText('ビューアー')).toBeInTheDocument();
  });
});

describe('実体を借りている作品', () => {
  it('ファイル一覧の代わりに参照先のカードを出す', async () => {
    // 借り手はファイルを持たない。一覧を空で出すと「壊れた作品」に見える
    const borrower = createMockContentDetail({
      id: 7,
      title: '作品（FANZA版）',
      contentTypeId: 'manga',
      files: [],
      fileSource: { id: 42, title: '作品（DLsite版）' }
    });
    render(
      <MemoryRouter>
        <ContentDetailBody content={borrower} />
      </MemoryRouter>
    );
    await openFilesTab();
    expect(screen.getByText('作品（DLsite版）')).toBeInTheDocument();
  });

  it('実体を持つ作品では従来どおりファイル一覧を出す', () => {
    render(
      <MemoryRouter>
        <ContentDetailBody content={content} />
      </MemoryRouter>
    );
    expect(screen.queryByText(/実体を参照しています/)).not.toBeInTheDocument();
  });

  // レールは lg で2行を跨ぐので、余りが両方の行へ均等に配られると1行目（見出し）が伸びて
  // タブバーが下がる。中身の短いタブほどよく下がり、実測で最大 65px 動いていた
  describe('タブバーの位置', () => {
    it('1行目を見出しの高さに固定し、余りは2行目が吸う', () => {
      const { container } = renderBody();
      const grid = container.querySelector('.grid');
      expect(grid?.className).toContain('lg:grid-rows-[auto_1fr]');
    });
  });
});

describe('紹介文', () => {
  const renderWith = (over: Parameters<typeof createMockContentDetail>[0]) =>
    render(
      <MemoryRouter>
        <ContentDetailBody content={createMockContentDetail({ id: 1, ...over })} />
      </MemoryRouter>
    );

  it('情報タブの先頭に紹介文の節を出す。空なら出さない', () => {
    renderWith({ description: '紹介です' });
    expect(screen.getByRole('heading', { name: '紹介文' })).toBeInTheDocument();
  });

  it('紹介文が無ければ節を出さない', () => {
    renderWith({ description: null });
    expect(screen.queryByRole('heading', { name: '紹介文' })).toBeNull();
  });
});

/** 今のパスと、そのパスへ移った時点のモーダルの履歴の段（UnifiedModal が積む __modalDepth） */
function PathProbe() {
  const { pathname } = useLocation();
  const depth = (window.history.state as { __modalDepth?: number } | null)?.__modalDepth ?? 0;
  return (
    <output data-testid='path' data-modal-depth={depth}>
      {pathname}
    </output>
  );
}

describe('本体にする（バリアントのカード）', () => {
  const family = createMockContentDetail({
    id: 1,
    title: '作品タイトル',
    platformType: 'purchase',
    childVariants: [createMockContentDetailVariant({ id: 2, label: 'PDF版' })]
  });
  const auth = (isAdmin: boolean) => ({ isAdmin }) as unknown as AuthContextValue;

  function renderAs(isAdmin: boolean) {
    return render(
      <AuthContext.Provider value={auth(isAdmin)}>
        <MemoryRouter initialEntries={['/contents/1']}>
          <PathProbe />
          <Routes>
            <Route path='/contents/:id' element={<ContentDetailBody content={family} />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    );
  }
  const openVariants = () => userEvent.click(screen.getByRole('tab', { name: /バリアント/ }));

  it('管理者で編集できる作品ならバリアントのカードに出て、押すと確認ダイアログが開く', async () => {
    renderAs(true);
    await openVariants();
    await userEvent.click(screen.getByRole('button', { name: 'PDF版 を本体にする' }));
    expect(screen.getByText('「PDF版」を本体にしますか？')).toBeInTheDocument();
    expect(screen.getByText('現在の本体「作品タイトル」は差分 1 になります')).toBeInTheDocument();
  });

  it('管理者でなければ出ない（本体タグは出る）', async () => {
    renderAs(false);
    await openVariants();
    expect(screen.queryByRole('button', { name: /を本体にする$/ })).toBeNull();
    expect(screen.getByText('本体')).toBeInTheDocument();
  });

  it('Provider が無い描画でも落ちず、出さない', async () => {
    render(
      <MemoryRouter>
        <ContentDetailBody content={family} />
      </MemoryRouter>
    );
    await openVariants();
    expect(screen.queryByRole('button', { name: /を本体にする$/ })).toBeNull();
  });

  it('入れ替えが成功したら新しい本体の詳細へ置き換えで遷移する', async () => {
    vi.spyOn(api, 'promoteContent').mockResolvedValue({
      mainId: 2,
      previousMainId: 1,
      rewrittenArticles: 0,
      failedArticleIds: []
    });
    renderAs(true);
    await openVariants();
    await userEvent.click(screen.getByRole('button', { name: 'PDF版 を本体にする' }));
    await userEvent.click(screen.getByRole('button', { name: '本体にする' }));
    expect(api.promoteContent).toHaveBeenCalledWith(2);
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/contents/2'));
    // 閉じた後に body の pointer-events が none のまま残らない
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.body.style.pointerEvents).not.toBe('none');
  });

  it('本文の張り替えに失敗した記事があれば、ダイアログ内で警告してから閉じる', async () => {
    vi.spyOn(api, 'promoteContent').mockResolvedValue({
      mainId: 2,
      previousMainId: 1,
      rewrittenArticles: 0,
      failedArticleIds: [5]
    });
    renderAs(true);
    await openVariants();
    await userEvent.click(screen.getByRole('button', { name: 'PDF版 を本体にする' }));
    await userEvent.click(screen.getByRole('button', { name: '本体にする' }));
    expect(await screen.findByRole('status')).toHaveTextContent('記事 1 件');
    expect(screen.getByTestId('path')).toHaveTextContent('/contents/1');
    await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/contents/2'));
  });
});

describe('作品の種類を変える（⋮ のメニュー）', () => {
  const purchase = createMockContentDetail({
    id: 1,
    title: '作品タイトル',
    platformType: 'purchase',
    purchaseAuthorName: '月影すみれ',
    purchaseAuthorId: 10
  });
  const auth = (isAdmin: boolean) => ({ isAdmin }) as unknown as AuthContextValue;

  function renderAs(isAdmin: boolean, detail = purchase) {
    return render(
      <AuthContext.Provider value={auth(isAdmin)}>
        <MemoryRouter initialEntries={['/contents/1']}>
          <PathProbe />
          <Routes>
            <Route path='/contents/:id' element={<ContentDetailBody content={detail} />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    );
  }
  const openMenu = () => userEvent.click(screen.getByRole('button', { name: 'この作品の操作' }));
  const mockSuggestions = () => {
    vi.spyOn(api, 'getPeopleSuggestions').mockResolvedValue({ creators: [], publishers: [] });
    vi.spyOn(api, 'getSeriesSuggestions').mockResolvedValue([]);
  };

  it('管理者のメニューに出て、押すとダイアログが開く', async () => {
    mockSuggestions();
    renderAs(true);
    await openMenu();
    await userEvent.click(await screen.findByRole('menuitem', { name: '作品の種類を変える' }));
    expect(await screen.findByRole('radiogroup', { name: '変える先の種類' })).toBeInTheDocument();
  });

  it('管理者でなければメニューに出ない', async () => {
    renderAs(false);
    await openMenu();
    await screen.findByRole('menuitem', { name: '編集' });
    expect(screen.queryByRole('menuitem', { name: '作品の種類を変える' })).toBeNull();
  });

  it('Provider が無い描画でも出さない', async () => {
    render(
      <MemoryRouter>
        <ContentDetailBody content={purchase} />
      </MemoryRouter>
    );
    await openMenu();
    await screen.findByRole('menuitem', { name: '編集' });
    expect(screen.queryByRole('menuitem', { name: '作品の種類を変える' })).toBeNull();
  });

  it('バリアントには出さない（種類は本体に従う）', async () => {
    const variant = createMockContentDetail({
      ...purchase,
      parentContent: { id: 9, title: '本体', platformType: 'purchase' }
    });
    renderAs(true, variant);
    await openMenu();
    await screen.findByRole('menuitem', { name: '編集' });
    expect(screen.queryByRole('menuitem', { name: '作品の種類を変える' })).toBeNull();
  });

  it('キャンセルで閉じたあと body の pointer-events が none のまま残らない', async () => {
    mockSuggestions();
    renderAs(true);
    await openMenu();
    await userEvent.click(await screen.findByRole('menuitem', { name: '作品の種類を変える' }));
    await userEvent.click(await screen.findByRole('button', { name: 'キャンセル' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.body.style.pointerEvents).not.toBe('none');
  });

  it('成功したら閉じて、新しい種類の編集画面へ遷移する', async () => {
    mockSuggestions();
    vi.spyOn(api, 'changeContentKind').mockResolvedValue({ id: 1, platformType: 'subscription' });
    renderAs(true);
    await openMenu();
    await userEvent.click(await screen.findByRole('menuitem', { name: '作品の種類を変える' }));
    await userEvent.click(await screen.findByRole('radio', { name: 'サブスク' }));
    await userEvent.click(screen.getByRole('button', { name: '種類を変える' }));
    await waitFor(() =>
      expect(screen.getByTestId('path')).toHaveTextContent('/contents/1/edit/subscription')
    );
    expect(api.changeContentKind).toHaveBeenCalledWith(1, {
      to: 'subscription',
      author: { id: 10, name: '月影すみれ' },
      planId: null
    });
  });

  it('ダイアログの履歴を巻き戻した後で編集画面へ遷移する（開いたまま先に遷移しない）', async () => {
    // 先に遷移すると、後から来る巻き戻しの go が遷移先を打ち消し、詳細ページに残ってしまう
    window.history.pushState({}, '');
    mockSuggestions();
    vi.spyOn(api, 'changeContentKind').mockResolvedValue({ id: 1, platformType: 'subscription' });
    renderAs(true);
    await openMenu();
    await userEvent.click(await screen.findByRole('menuitem', { name: '作品の種類を変える' }));
    await userEvent.click(await screen.findByRole('radio', { name: 'サブスク' }));
    await userEvent.click(screen.getByRole('button', { name: '種類を変える' }));
    await waitFor(() =>
      expect(screen.getByTestId('path')).toHaveTextContent('/contents/1/edit/subscription')
    );
    expect(screen.getByTestId('path')).toHaveAttribute('data-modal-depth', '0');
  });
});

// サーバーはファイルを読む口を 409 で止める。中身を出そうとして壊れた一覧を見せず、理由を出す（案 C）
describe('処理中の作品', () => {
  const busy = { ...content, uploadState: 'finalizing' as const };

  function renderBusy() {
    return render(
      <MemoryRouter initialEntries={['/contents/1']}>
        <ContentDetailBody content={busy} />
      </MemoryRouter>
    );
  }

  it('ファイルタブは一覧の代わりに案内を出す', async () => {
    renderBusy();
    await openFilesTab();
    expect(screen.getByText('アップロード中のため表示できません')).toBeInTheDocument();
    expect(screen.queryByText('honbun.cbz')).not.toBeInTheDocument();
  });

  it('バリアントタブも案内を出す', async () => {
    renderBusy();
    await userEvent.click(screen.getByRole('tab', { name: /バリアント/ }));
    expect(screen.getByText('アップロード中のため表示できません')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /PDF版 に切り替える/ })).not.toBeInTheDocument();
  });

  it('情報タブはいつもどおり出す', () => {
    renderBusy();
    expect(screen.queryByText('アップロード中のため表示できません')).not.toBeInTheDocument();
  });
});
