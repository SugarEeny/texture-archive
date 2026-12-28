import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContentDetail } from '../../../types/ui';
import { DEFAULT_DOCUMENT_VIEWER_SETTINGS } from '../../../utils/document/viewerSettings';
import { resetViewerSettingsCacheForTest } from '../../../utils/viewerSettingsCache';
import { DocumentViewerBody } from './DocumentViewerBody';

function renderBody(content: ContentDetail) {
  return render(
    <MemoryRouter>
      <DocumentViewerBody content={content} />
    </MemoryRouter>
  );
}

const apiFetchMock = vi.hoisted(() => vi.fn());
vi.mock('../../../services/apiFetch', () => ({ apiFetch: apiFetchMock }));

const getViewerSettingsMock = vi.hoisted(() => vi.fn());
const putViewerSettingsMock = vi.hoisted(() => vi.fn());
const getMomentAnnotationsMock = vi.hoisted(() => vi.fn());
vi.mock('../../../services/api', () => ({
  api: {
    // マイリスト（useContentLists がマウント時に取得する）
    getContentLists: vi.fn().mockResolvedValue({ lists: [], items: [] }),
    getCompletionLists: vi.fn().mockResolvedValue({ lists: [] }),
    getViewerSettings: getViewerSettingsMock,
    putViewerSettings: putViewerSettingsMock,
    getMomentAnnotations: getMomentAnnotationsMock,
    saveMomentAnnotation: vi
      .fn()
      .mockResolvedValue({ fileIndex: 0, positionMs: 0, score: null, tags: [] }),
    addBookmark: vi.fn(),
    updateBookmark: vi.fn(),
    deleteBookmark: vi.fn(),
    putProgress: vi.fn().mockResolvedValue(undefined),
    // 閲覧統計（useDocumentViewSession がマウント時に開始する）
    startViewSession: vi.fn().mockResolvedValue(1),
    beatViewSession: vi.fn().mockResolvedValue(undefined)
  }
}));

// jsdom はレイアウトしないため viewport を固定注入する
vi.mock('../../../hooks/viewer/useContainerSize', () => ({
  useContainerSize: () => ({ w: 800, h: 600 })
}));

const textSurface = { ...DEFAULT_DOCUMENT_VIEWER_SETTINGS };

function makeContent(): ContentDetail {
  return {
    id: 3,
    title: '小説',
    contentTypeId: 'novel',
    contentTypeName: '小説',
    score: null,
    releaseDate: null,
    releasedAt: null,
    path: null,
    label: null,
    externalId: null,
    url: null,
    thumbnailUrl: null,
    accessedAt: null,
    createdAt: '',
    updatedAt: '',
    maturityRatingId: 'all-ages',
    maturityRatingLabel: '全年齢',
    platformName: '',
    platformType: 'purchase',
    publisherName: '',
    publisherId: null,
    seriesTitle: '',
    seriesId: null,
    volNumber: null,
    authorName: '',
    authorId: null,
    subscriptionPlanName: '',
    socialMediaAuthorName: null,
    socialMediaAuthorId: null,
    creatorList: [],
    tags: [],
    files: [{ fileIndex: 0, fileName: 'novel.txt', length: null, fileSize: 100 }],
    progress: [],
    bookmarks: [],
    priceRecords: [],
    childVariants: [],
    uploadState: null,
    parentContent: null,
    progressPercent: null,
    isCompleted: false,
    totalPages: 0,
    relatedSeries: [],
    relations: [],
    nextWork: null,
    variantGroup: []
  };
}

/** 本体（id=3）+ バリアント（id=4）の 2 件。makeContent() とマージして使う */
function makeVariantGroup(): ContentDetail['variantGroup'] {
  return [
    { id: 3, title: '小説', label: null, contentTypeId: 'novel', thumbnailUrl: null, isMain: true },
    {
      id: 4,
      title: 'バリアント版',
      label: null,
      contentTypeId: 'novel',
      thumbnailUrl: null,
      isMain: false
    }
  ];
}

describe('DocumentViewerBody', () => {
  beforeEach(() => {
    // jsdom の Range は矩形計測を実装しないため測定を無害化する（レイアウトは実機で検証）
    Range.prototype.getClientRects = () => [{ left: 0, top: 0 }] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => ({ left: 0, top: 0 }) as DOMRect;
    // jsdom は scrollTo を実装しないため無害化する（スクロールモードの計測が呼ぶ。レイアウトは実機検証）
    Element.prototype.scrollTo = () => {};
    apiFetchMock.mockReset();
    resetViewerSettingsCacheForTest();
    getViewerSettingsMock.mockResolvedValue({
      manga: {},
      cg: {},
      image: {},
      text: { pc: textSurface, sp: textSurface }
    });
    getMomentAnnotationsMock.mockResolvedValue([]);
    apiFetchMock.mockResolvedValue({
      ok: true,
      blob: async () =>
        new Blob([new TextEncoder().encode('吾輩《わがはい》は猫である。名前はまだ無い。')])
    });
  });

  it('本文をロードして描画し、ルビが表示される', async () => {
    renderBody(makeContent());
    await waitFor(() => expect(screen.getByText(/名前はまだ無い/)).toBeInTheDocument());
    expect(document.querySelector('rt')?.textContent).toBe('わがはい');
  });

  it('本文取得中は読み込みスピナー（ラベル付き）を表示する', async () => {
    // 解決しない fetch でロード中状態に固定する
    apiFetchMock.mockReturnValue(new Promise(() => {}));
    const { container } = renderBody(makeContent());
    await waitFor(() => expect(screen.getByText('本文を読み込み中...')).toBeInTheDocument());
    expect(container.querySelector('[data-slot="brand-spinner"]')).toBeTruthy();
  });

  it('本文の取得に失敗したときエラーと閉じるボタンを表示し、閉じると詳細ページへ戻る', async () => {
    apiFetchMock.mockResolvedValue({ ok: false, status: 404 });
    render(
      <MemoryRouter initialEntries={['/contents/3/view']}>
        <Routes>
          <Route
            path='/contents/:id/view'
            element={<DocumentViewerBody content={makeContent()} />}
          />
          <Route path='/contents/:id' element={<div data-testid='detail' />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(screen.getByText('本文の読み込みに失敗しました')).toBeInTheDocument()
    );
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    await waitFor(() => expect(screen.getByTestId('detail')).toBeInTheDocument());
  });

  it('読み込み後に読み方向インジケーター（既定=横書き）を描画する', async () => {
    renderBody(makeContent());
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());
    expect(screen.getByText('横書き')).toBeInTheDocument();
  });

  it('縦書き設定では読み方向インジケーターが「縦書き」を表示する', async () => {
    mockSurface({ writingMode: 'vertical' });
    renderBody(makeContent());
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());
    expect(screen.getByText('縦書き')).toBeInTheDocument();
  });

  it('閉じるボタンは window.history.back を呼ばない（二重遷移でダッシュボードに飛ぶ回帰防止）', async () => {
    // onLeave に history.back() を渡すと close() の navigate と合わせて2つ戻り、詳細ではなく
    // ダッシュボードへ着地してしまう。閉じるは router 遷移のみで完結すること
    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    renderBody(makeContent());
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());
    await showBars();

    const bar = within(await screen.findByTestId('viewer-top-bar'));
    fireEvent.click(bar.getByRole('button', { name: '閉じる' }));
    expect(backSpy).not.toHaveBeenCalled();
    backSpy.mockRestore();
  });

  /** バーは初期非表示。中央タップで上下バーを表示させる */
  async function showBars() {
    const surface = screen.getByTestId('document-surface');
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 800,
      height: 600,
      right: 800,
      bottom: 600,
      x: 0,
      y: 0,
      toJSON: () => ({})
    } as DOMRect);
    fireEvent.click(surface, { clientX: 400 });
  }

  it('中央タップでバーが表示され、設定ボタンで設定モーダルが開く', async () => {
    renderBody(makeContent());
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());
    await showBars();

    fireEvent.click(await screen.findByRole('button', { name: /設定/ }));
    expect(await screen.findByText('表示設定')).toBeInTheDocument();
  });

  it('上部バーにタイトルと閉じるボタンを表示する', async () => {
    renderBody(makeContent());
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());
    await showBars();

    // 情報帯にも作品タイトルが出るためバー内にスコープする
    const bar = within(await screen.findByTestId('viewer-top-bar'));
    expect(bar.getByText('小説')).toBeInTheDocument();
    expect(bar.getByRole('button', { name: '閉じる' })).toBeInTheDocument();
  });

  it('関連作品を開くとき、今の読書位置を戻り先の URL に残す', async () => {
    const work = {
      id: 9,
      title: '挿絵集',
      thumbnailUrl: null,
      contentTypeId: 'image',
      platformName: null,
      volNumber: null,
      progressPercent: 0,
      isCompleted: false,
      uploadState: null
    };
    renderBody({
      ...makeContent(),
      relations: [{ id: 1, role: 'illustration', note: null, work, external: null }]
    });
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());
    await showBars();

    fireEvent.click(await screen.findByRole('button', { name: '関連作品' }));
    fireEvent.click(screen.getByRole('button', { name: /挿絵集/ }));

    expect(window.location.search).toBe('?pos=0');
    window.history.replaceState(null, '', '/');
  });

  it('最後のページからさらに送ると読了画面を開き、戻るキーで本文の末尾へ戻る', async () => {
    renderBody(makeContent());
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());
    await waitFor(() => {
      fireEvent.keyDown(window, { key: 'ArrowRight' });
      expect(screen.getByText('読了')).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.queryByText('読了')).not.toBeInTheDocument();
    expect(screen.getByText(/吾輩/)).toBeInTheDocument();
  });

  it('variantGroup が空ならタイトルはボタン化されない', async () => {
    renderBody(makeContent());
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());
    await showBars();

    const bar = within(await screen.findByTestId('viewer-top-bar'));
    expect(bar.queryByTitle('バリアント切り替え')).toBeNull();
    expect(bar.getByText('小説')).toBeInTheDocument();
  });

  it('variantGroup があるとタイトルがバリアントモーダルを開くボタンになる', async () => {
    renderBody({ ...makeContent(), variantGroup: makeVariantGroup() });
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());
    await showBars();

    const bar = within(await screen.findByTestId('viewer-top-bar'));
    expect(bar.getByText('小説 - main')).toBeInTheDocument();

    fireEvent.click(bar.getByTitle('バリアント切り替え'));
    const grid = within(await screen.findByTestId('variant-grid'));
    expect(grid.getByText('main')).toBeInTheDocument();
    expect(grid.getByText('variant1')).toBeInTheDocument();
  });

  it('バリアント閲覧中は上部バーに本体タイトルとバリアントラベルを表示する', async () => {
    renderBody({
      ...makeContent(),
      id: 4,
      title: 'バリアント版',
      parentContent: { id: 3, title: '小説' },
      variantGroup: makeVariantGroup()
    });
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());
    await showBars();

    const bar = within(await screen.findByTestId('viewer-top-bar'));
    expect(bar.getByText('小説 - variant1')).toBeInTheDocument();
  });

  // jsdom は env() もレイアウトも評価しないため、クラス名で回帰を防ぐ（inset-0 に戻したら落ちる）
  it('ルートは --app-height 基準、本文コンテナは safe-area と情報帯の内側に収める', async () => {
    renderBody(makeContent());
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());

    expect(document.querySelector('.select-text')).toHaveClass('h-[var(--app-height)]');
    expect(screen.getByTestId('document-surface')).toHaveClass(
      'top-[calc(var(--viewer-safe-top)+var(--doc-info-top))]',
      'right-[var(--viewer-safe-right)]',
      'bottom-[calc(var(--viewer-safe-bottom)+var(--doc-info-bottom))]',
      'left-[var(--viewer-safe-left)]'
    );
  });

  it('既定設定ではバー非表示のまま情報帯が出る（下段左=ページ / 下段右=時計）', async () => {
    renderBody(makeContent());
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());

    const bottom = within(screen.getByTestId('document-info-bottom'));
    expect(bottom.getByText(/^1 \/ /)).toBeInTheDocument();
    expect(bottom.getByText(/^\d{2}:\d{2}$/)).toBeInTheDocument();

    // 上段中央=章タイトル。このフィクスチャは見出しを持たないため中身は空だが、
    // 本文領域を安定させるため帯自体は維持される
    const top = screen.getByTestId('document-info-top');
    expect(top).toBeInTheDocument();
    expect(top).toBeEmptyDOMElement();

    // 作品タイトルは既定では出さない（上部バーにはあるので情報帯側にだけ無いことを見る）
    expect(within(top).queryByText('小説')).not.toBeInTheDocument();

    // 帯（24px）を上下 12px の余白で挟む（画面端まで 12px / 本文・border まで 12px）ぶん inset する
    const root = document.querySelector('.select-text') as HTMLElement;
    expect(root.style.getPropertyValue('--doc-info-top')).toBe('48px');
    expect(root.style.getPropertyValue('--doc-info-bottom')).toBe('48px');
  });

  it('上下とも「なし」なら情報帯を描かず、inset も 0 になる', async () => {
    getViewerSettingsMock.mockResolvedValue({
      manga: {},
      cg: {},
      image: {},
      text: {
        pc: {
          ...textSurface,
          infoTopLeft: 'none',
          infoTopCenter: 'none',
          infoTopRight: 'none',
          infoBottomLeft: 'none',
          infoBottomCenter: 'none',
          infoBottomRight: 'none'
        },
        sp: textSurface
      }
    });
    renderBody(makeContent());
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());

    expect(screen.queryByTestId('document-info-top')).not.toBeInTheDocument();
    expect(screen.queryByTestId('document-info-bottom')).not.toBeInTheDocument();
    const root = document.querySelector('.select-text') as HTMLElement;
    expect(root.style.getPropertyValue('--doc-info-top')).toBe('0px');
    expect(root.style.getPropertyValue('--doc-info-bottom')).toBe('0px');
  });

  /** pc/sp 両サーフェスに設定 patch を当てて返す（surface 解決に依存しないため） */
  function mockSurface(patch: Partial<typeof textSurface>) {
    getViewerSettingsMock.mockResolvedValue({
      manga: {},
      cg: {},
      image: {},
      text: { pc: { ...textSurface, ...patch }, sp: { ...textSurface, ...patch } }
    });
  }

  it('横書きスクロールでは情報帯と本文の境目に上下の区切り線を出す', async () => {
    mockSurface({ pageMode: 'scroll', writingMode: 'horizontal' });
    renderBody(makeContent());
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());
    expect(screen.getByTestId('document-scroll-divider-top')).toBeInTheDocument();
    expect(screen.getByTestId('document-scroll-divider-bottom')).toBeInTheDocument();
  });

  it('情報帯が無い段には区切り線を出さない（分ける対象が無いため）', async () => {
    mockSurface({
      pageMode: 'scroll',
      writingMode: 'horizontal',
      infoTopLeft: 'none',
      infoTopCenter: 'none',
      infoTopRight: 'none'
    });
    renderBody(makeContent());
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());
    // 上段は帯なし → 上線なし。下段は既定で帯あり → 下線あり
    expect(screen.queryByTestId('document-scroll-divider-top')).not.toBeInTheDocument();
    expect(screen.getByTestId('document-scroll-divider-bottom')).toBeInTheDocument();
  });

  it('縦書きスクロール・ページ送りでは区切り線を出さない（横書きスクロール限定）', async () => {
    mockSurface({ pageMode: 'scroll', writingMode: 'vertical' });
    renderBody(makeContent());
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());
    expect(screen.queryByTestId('document-scroll-divider-top')).not.toBeInTheDocument();
    expect(screen.queryByTestId('document-scroll-divider-bottom')).not.toBeInTheDocument();
  });

  it('下部バーのギャラリーチップで目次・しおりモーダルが開く', async () => {
    renderBody(makeContent());
    await waitFor(() => expect(screen.getByText(/吾輩/)).toBeInTheDocument());
    await showBars();

    fireEvent.click(await screen.findByTitle('目次・ブックマークを開く'));
    expect(await screen.findByRole('tab', { name: /ブックマーク/ })).toBeInTheDocument();
  });
});
