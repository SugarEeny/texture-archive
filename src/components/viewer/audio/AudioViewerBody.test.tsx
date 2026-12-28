import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AudioViewerBody } from './AudioViewerBody';
import {
  MockAudioProviders,
  createMockAudioQueueValue,
  createMockAudioQueueItem
} from '../../../test-utils/mockAudioQueue';
import { createMockContentDetail } from '../../../test-utils/mockContentDetail';
import { api } from '../../../services/api';
import {
  endPlayback,
  resetBookmarkListPlaybackForTest,
  startPlayback
} from '../../../utils/bookmarkListPlaybackStore';
import type { AudioQueueContextValue } from '../../../contexts/PersistentAudioContext';

// useLoopRange（第12段配線）が audioRef.current へ addEventListener するため、
// 素のオブジェクトではなくイベント購読を受け付ける最小限のフェイクにする
function makeFakeAudioRef(currentTime: number): AudioQueueContextValue['audioRef'] {
  return {
    current: {
      currentTime,
      addEventListener: () => {},
      removeEventListener: () => {}
    } as unknown as HTMLAudioElement
  };
}

// 実体を保った上でモーメント編集まわりだけ差し替える
// （AudioQueuePanel 等が使う api.getPlaylists 等まで丸ごと差し替えると同期 throw になるため）
vi.mock('../../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      getMomentAnnotations: vi.fn().mockResolvedValue([]),
      saveMomentAnnotation: vi
        .fn()
        .mockResolvedValue({ fileIndex: 0, positionMs: 0, score: null, tags: [] }),
      addBookmark: vi.fn().mockResolvedValue({
        id: 1,
        fileIndex: 0,
        positionStart: 0,
        positionEnd: null,
        comment: null,
        createdAt: ''
      }),
      addTrackBookmark: vi.fn().mockResolvedValue({
        id: 99,
        fileIndex: 0,
        positionStart: 0,
        positionEnd: null,
        comment: null,
        createdAt: '',
        kind: 'file'
      }),
      updateBookmark: vi.fn(),
      deleteBookmark: vi.fn().mockResolvedValue(undefined)
    }
  };
});

// jsdom には canvas も画像の decode も無いので、ジャケットの色を取るフックだけ差し替える
// （フック自体は useArtworkPalette.test.ts で Image / canvas をモックして確かめている）
const paletteMock = vi.hoisted(() => ({ value: null as Array<{ h: number; c: number }> | null }));
vi.mock('../../../hooks/viewer/useArtworkPalette', () => ({
  useArtworkPalette: () => paletteMock.value
}));

const content = createMockContentDetail({
  id: 7,
  title: 'アルバムA',
  contentTypeId: 'audio',
  files: [
    { fileIndex: 0, fileName: '01.mp3', length: 180000, fileSize: null },
    { fileIndex: 1, fileName: '02.mp3', length: 200000, fileSize: null }
  ]
});

const withVariants = createMockContentDetail({
  ...content,
  variantGroup: [
    {
      id: 7,
      title: 'アルバムA',
      label: null,
      contentTypeId: 'audio',
      thumbnailUrl: null,
      isMain: true
    },
    {
      id: 8,
      title: 'アルバムA インスト版',
      label: null,
      contentTypeId: 'audio',
      thumbnailUrl: null,
      isMain: false
    }
  ]
});

function renderBody(queue = createMockAudioQueueValue(), detail = content) {
  render(
    <MemoryRouter initialEntries={['/contents/7/view']}>
      <MockAudioProviders queue={queue}>
        <AudioViewerBody content={detail} />
      </MockAudioProviders>
    </MemoryRouter>
  );
  return queue;
}

beforeEach(() => {
  vi.clearAllMocks();
  paletteMock.value = null;
  resetBookmarkListPlaybackForTest();
});

describe('AudioViewerBody', () => {
  it('ヘッダーに作品タイトルと閉じるボタンを表示する', () => {
    renderBody();
    expect(screen.getByText('アルバムA')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '閉じる' })).toBeInTheDocument();
  });

  it('キューのトラックリストとトランスポートバーを表示する', () => {
    renderBody(
      createMockAudioQueueValue({
        queue: [
          createMockAudioQueueItem(7, 0, { fileName: '01.mp3' }),
          createMockAudioQueueItem(7, 1, { fileName: '02.mp3' })
        ]
      })
    );
    expect(screen.getAllByTestId('audio-queue-row')).toHaveLength(2);
    expect(screen.getByRole('button', { name: '再生' })).toBeInTheDocument();
  });

  it('マウント時に playContent が呼ばれる（orchestrator 経由）', () => {
    const queue = renderBody();
    expect(queue.playContent).toHaveBeenCalledTimes(1);
  });

  it('ヘッダーに設定ボタンを表示する', () => {
    renderBody();
    expect(screen.getByTitle('設定')).toBeInTheDocument();
  });

  it('設定ボタンを押すとオーディオ設定ダイアログが開く', async () => {
    renderBody();
    await userEvent.click(screen.getByTitle('設定'));
    expect(await screen.findByText('オーディオ設定')).toBeInTheDocument();
    expect(screen.getByText('既定のリピートモード')).toBeInTheDocument();
  });

  it('バリアントが無ければタイトルは切り替えボタンにならない', () => {
    renderBody();
    expect(screen.queryByTitle('バリアント切り替え')).not.toBeInTheDocument();
  });

  it('バリアントがあるとタイトルにラベルが付き、押すとバリアントモーダルが開く', async () => {
    renderBody(createMockAudioQueueValue(), withVariants);
    expect(screen.getByText('アルバムA - main')).toBeInTheDocument();

    await userEvent.click(screen.getByTitle('バリアント切り替え'));
    const grid = await screen.findByTestId('variant-grid');
    expect(within(grid).getByText('main')).toBeInTheDocument();
    expect(within(grid).getByText('variant1')).toBeInTheDocument();
    // 音声も isViewerSupported=true なので選択可能（disabled にならない）
    expect(screen.getByTestId('variant-item-8')).not.toBeDisabled();
  });

  it('混在キューで別作品を再生中は再生中作品のタイトルを出し、切り替えボタンを隠す', () => {
    renderBody(
      createMockAudioQueueValue({
        queue: [createMockAudioQueueItem(8, 0, { contentTitle: '別のアルバム' })]
      }),
      withVariants
    );
    // キュー行にも同じ作品タイトルが出るのでヘッダー内に限定して検証する
    expect(within(screen.getByRole('banner')).getByText('別のアルバム')).toBeInTheDocument();
    expect(screen.queryByTitle('バリアント切り替え')).not.toBeInTheDocument();
  });

  it('他作品が鳴っているときは「しおりを追加」ボタンが出ない', () => {
    renderBody(
      createMockAudioQueueValue({
        queue: [createMockAudioQueueItem(8, 0, { contentTitle: '別のアルバム' })]
      })
    );
    expect(screen.queryByRole('button', { name: 'ブックマークを追加' })).not.toBeInTheDocument();
  });

  it('「しおりを追加」ボタンを押すとモーメント情報モーダルが開く', async () => {
    renderBody(
      createMockAudioQueueValue({
        queue: [createMockAudioQueueItem(7, 0)]
      })
    );
    expect(screen.getByRole('button', { name: 'ブックマークを追加' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'ブックマークを追加' }));
    expect(await screen.findByText('ブックマークを追加')).toBeInTheDocument();
  });

  it('保存すると api.addBookmark が現在位置の ms と現在鳴っているトラックの fileIndex で呼ばれる', async () => {
    renderBody(
      createMockAudioQueueValue({
        queue: [createMockAudioQueueItem(7, 1)],
        audioRef: makeFakeAudioRef(5)
      })
    );

    await userEvent.click(screen.getByRole('button', { name: 'ブックマークを追加' }));
    await screen.findByText('ブックマークを追加');
    await userEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() =>
      expect(api.addBookmark).toHaveBeenCalledWith(7, 5000, undefined, undefined, 1)
    );
  });

  it('「しおり」タブを開くとしおり一覧が表示される', async () => {
    const withBookmarks = createMockContentDetail({
      ...content,
      bookmarks: [
        {
          id: 1,
          fileIndex: 0,
          positionStart: 24000,
          positionEnd: null,
          comment: null,
          createdAt: ''
        }
      ]
    });
    renderBody(createMockAudioQueueValue(), withBookmarks);

    await userEvent.click(screen.getByRole('tab', { name: 'ブックマーク 1' }));
    expect(screen.getByText('0:24')).toBeInTheDocument();
  });

  it('しおり行の ▶ で playContent が { fileIndex, startAtMs, seek: true } 付きで呼ばれる', async () => {
    const withBookmarks = createMockContentDetail({
      ...content,
      bookmarks: [
        {
          id: 1,
          fileIndex: 1,
          positionStart: 12000,
          positionEnd: null,
          comment: null,
          createdAt: ''
        }
      ]
    });
    const queue = renderBody(createMockAudioQueueValue(), withBookmarks);

    await userEvent.click(screen.getByRole('tab', { name: 'ブックマーク 1' }));
    vi.mocked(queue.playContent).mockClear();
    await userEvent.click(screen.getByRole('button', { name: '0:12 から再生' }));

    expect(queue.playContent).toHaveBeenCalledTimes(1);
    const [, opts] = vi.mocked(queue.playContent).mock.calls[0];
    expect(opts).toEqual({ fileIndex: 1, startAtMs: 12000, seek: true });
  });

  it('いま鳴っているトラックのしおりがシークバーのマーカーとして表示される', () => {
    const withBookmarks = createMockContentDetail({
      ...content,
      bookmarks: [
        {
          id: 1,
          fileIndex: 0,
          positionStart: 30000,
          positionEnd: null,
          comment: 'サビ',
          createdAt: ''
        }
      ]
    });
    renderBody(
      createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] }),
      withBookmarks
    );
    expect(screen.getByTitle('サビ')).toBeInTheDocument();
  });

  it('範囲のしおりを選んで詳細の「ループ再生」を押すとループが張られ、シークバーに帯が出る', async () => {
    const withRangeBookmark = createMockContentDetail({
      ...content,
      bookmarks: [
        {
          id: 1,
          fileIndex: 0,
          positionStart: 10000,
          positionEnd: 30000,
          comment: null,
          createdAt: ''
        }
      ]
    });
    renderBody(
      createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] }),
      withRangeBookmark
    );

    await userEvent.click(screen.getByRole('tab', { name: 'ブックマーク 1' }));
    await userEvent.click(screen.getByRole('button', { name: '0:10 – 0:30 を選ぶ' }));
    await userEvent.click(screen.getByRole('button', { name: /ループ再生/ }));

    // ループ編集行（解除ボタンを持つ）とシークバー上の帯の両方が出る。
    // シークバー側に時刻ラベルは出さない（ループ行と二重になるため）
    expect(screen.getByRole('button', { name: '解除' })).toBeInTheDocument();
    expect(document.querySelector('.bg-primary.h-3')).toBeInTheDocument();
    expect(screen.queryByText(/^A \d/)).not.toBeInTheDocument();
  });

  it('ループ中だけループ行に「詳細調整」ボタンが出る', async () => {
    const withRangeBookmark = createMockContentDetail({
      ...content,
      bookmarks: [
        {
          id: 1,
          fileIndex: 0,
          positionStart: 10000,
          positionEnd: 30000,
          comment: null,
          createdAt: ''
        }
      ]
    });
    renderBody(
      createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] }),
      withRangeBookmark
    );
    expect(screen.queryByRole('button', { name: '詳細調整' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'ブックマーク 1' }));
    await userEvent.click(screen.getByRole('button', { name: '0:10 – 0:30 を選ぶ' }));
    await userEvent.click(screen.getByRole('button', { name: /ループ再生/ }));
    expect(screen.getByRole('button', { name: '詳細調整' })).toBeInTheDocument();
  });

  it('ループ中に「しおりとして保存」を押すとモーメント情報モーダルが A/B 初期値で開き、ループは維持される（第15段）', async () => {
    const withRangeBookmark = createMockContentDetail({
      ...content,
      bookmarks: [
        {
          id: 1,
          fileIndex: 0,
          positionStart: 10000,
          positionEnd: 30000,
          comment: null,
          createdAt: ''
        }
      ]
    });
    renderBody(
      createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] }),
      withRangeBookmark
    );

    await userEvent.click(screen.getByRole('tab', { name: 'ブックマーク 1' }));
    await userEvent.click(screen.getByRole('button', { name: '0:10 – 0:30 を選ぶ' }));
    await userEvent.click(screen.getByRole('button', { name: /ループ再生/ }));
    await userEvent.click(screen.getByRole('button', { name: 'ブックマークとして保存' }));

    // 種別=範囲・開始=A(10000ms)・終了=B(30000ms) で新規モードのモーダルが開く
    expect(await screen.findByText('ブックマークを追加')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '範囲' })).toBeChecked();
    expect(screen.getByPlaceholderText('mm:ss')).toHaveValue('0:30');

    // 保存を挟まずモーダルを開いただけの時点でもループは解除されていない。
    // モーダル表示中は Radix Dialog が背景へ aria-hidden を付けるため getByRole では拾えず、
    // DOM 上の存在を直接見る
    expect(document.querySelector('[aria-label="解除"]')).toBeInTheDocument();
  });

  it('他作品が鳴っているときはシークバーにこの作品のしおりを出さない', () => {
    const withBookmarks = createMockContentDetail({
      ...content,
      bookmarks: [
        {
          id: 1,
          fileIndex: 0,
          positionStart: 30000,
          positionEnd: null,
          comment: 'サビ',
          createdAt: ''
        }
      ]
    });
    renderBody(
      createMockAudioQueueValue({
        queue: [createMockAudioQueueItem(8, 0, { contentTitle: '別のアルバム' })]
      }),
      withBookmarks
    );
    expect(screen.queryByTitle('サビ')).not.toBeInTheDocument();
  });

  describe('曲単体ブックマーク', () => {
    const trackBm = {
      id: 5,
      fileIndex: 0,
      positionStart: 0,
      positionEnd: null,
      comment: null,
      createdAt: '',
      kind: 'file' as const
    };

    it('左パネルのトグルで api.addTrackBookmark が呼ばれ、キュー行が済みの印になる', async () => {
      renderBody(createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] }));
      await userEvent.click(screen.getByRole('button', { name: 'ブックマーク' }));
      await waitFor(() => expect(api.addTrackBookmark).toHaveBeenCalledWith(7, 0));
      expect(
        await screen.findByRole('button', { name: 'この曲のブックマークを外す' })
      ).toBeInTheDocument();
      expect(screen.getByText(/ブックマーク済み 1/)).toBeInTheDocument();
    });

    it('済みの曲のトグルは ブックマーク済み と表示し、押すと削除する', async () => {
      renderBody(
        createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] }),
        createMockContentDetail({ ...content, bookmarks: [trackBm] })
      );
      await userEvent.click(screen.getByRole('button', { name: 'ブックマーク済み' }));
      await waitFor(() => expect(api.deleteBookmark).toHaveBeenCalledWith(7, 5));
    });

    it('他作品を再生中は左パネルにトグルが出ない', () => {
      renderBody(createMockAudioQueueValue({ queue: [createMockAudioQueueItem(8, 0)] }));
      expect(screen.queryByRole('button', { name: 'ブックマーク' })).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'この曲をブックマーク' })
      ).not.toBeInTheDocument();
    });

    it('曲単体はシークバーのマーカーに出ない', () => {
      renderBody(
        createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] }),
        createMockContentDetail({ ...content, bookmarks: [{ ...trackBm, comment: '曲メモ' }] })
      );
      expect(screen.queryByTitle('曲メモ')).not.toBeInTheDocument();
    });

    it('ブックマークタブの空状態から「この曲をブックマーク」で曲単体が付く', async () => {
      renderBody(createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] }));
      await userEvent.click(screen.getByRole('tab', { name: 'ブックマーク' }));
      const buttons = screen.getAllByRole('button', { name: 'この曲をブックマーク' });
      await userEvent.click(buttons[buttons.length - 1]);
      await waitFor(() => expect(api.addTrackBookmark).toHaveBeenCalledWith(7, 0));
    });
  });

  it('ブックマークリストの連続再生中は、浮いた帯の高さぶん本文を下げる（再生中カードに重ねない）', () => {
    const q = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    act(() => {
      startPlayback({
        listId: 1,
        listName: 'L',
        filter: 'all',
        steps: [
          {
            bookmarkId: 1,
            contentId: 7,
            kind: 'audio',
            marker: 'track',
            fileIndex: 0,
            startMs: 0,
            endMs: null,
            url: '/contents/7/view?file=0',
            title: 'アルバム',
            positionLabel: ''
          }
        ]
      });
    });
    renderBody(q);
    // PC の帯は 48px + 隙間 8px
    expect(screen.getByTestId('audio-viewer-main')).toHaveStyle({ paddingTop: '56px' });
    act(() => endPlayback());
    expect(screen.getByTestId('audio-viewer-main').style.paddingTop).toBe('');
  });

  it('PC 幅（既定）では左パネルが縦積み（stack）で「再生中」の見出しが出る', () => {
    const q = createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] });
    renderBody(q);
    // PC（既定）は「再生中」の見出しが出る stack
    expect(screen.getByText('再生中')).toBeInTheDocument();
  });

  it('SP 幅ではパネル → タブ → 一覧の順に並び、左パネルに「再生中」見出しは出ない', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('48rem'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {}
    })) as unknown as typeof window.matchMedia;
    try {
      renderBody(createMockAudioQueueValue({ queue: [createMockAudioQueueItem(7, 0)] }));
      expect(screen.queryByText('再生中')).not.toBeInTheDocument();
      const art = screen.getByTestId('now-playing-art-box');
      const tab = screen.getByRole('tablist');
      const row = screen.getByTestId('audio-queue-row');
      expect(art.compareDocumentPosition(tab) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(tab.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    } finally {
      window.matchMedia = original;
    }
  });
  it('ジャケットの色が取れたら、ビューアー全体にグラデーションを 1 枚敷く', () => {
    paletteMock.value = [{ h: 27, c: 0.2 }];
    renderBody();
    const backdrop = screen.getByTestId('audio-artwork-backdrop');
    expect(backdrop.style.getPropertyValue('--art-grad-dark')).toContain('oklch(0.3 0.08 27)');
    expect(screen.getAllByTestId('audio-artwork-backdrop')).toHaveLength(1);
  });

  it('ジャケットが無ければ背景を敷かない', () => {
    renderBody();
    expect(screen.queryByTestId('audio-artwork-backdrop')).toBeNull();
  });
  // 地がジャケットの色で変わるので、固定色の --accent だと地と同じ明るさになりホバーが消える。
  // この画面の中だけ「地に文字色を 8% 重ねる」色に置き換え、どの地でも同じだけ浮かせる（§6 の例外）
  it('ビューアーの中だけ、ホバーの色（--accent）を地に文字色を重ねる色に置き換える', () => {
    renderBody();
    const root = screen.getByRole('button', { name: '閉じる' }).closest('.fixed');
    expect(root).toHaveClass('[--accent:color-mix(in_oklch,var(--foreground)_8%,transparent)]');
  });
});
