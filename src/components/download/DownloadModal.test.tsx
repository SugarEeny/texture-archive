import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../services/api', async () => {
  const actual = await vi.importActual<typeof import('../../services/api')>('../../services/api');
  return { ...actual, api: { ...actual.api, preflightDownload: vi.fn() } };
});
vi.mock('../../services/apiFetch', () => ({ apiFetch: vi.fn() }));
vi.mock('../../utils/triggerUrlDownload', () => ({ triggerUrlDownload: vi.fn() }));

import { api } from '../../services/api';
import { apiFetch } from '../../services/apiFetch';
import { triggerUrlDownload } from '../../utils/triggerUrlDownload';
import {
  createMockContentDetail,
  createMockContentDetailFile,
  createMockContentDetailVariant
} from '../../test-utils/mockContentDetail';
import { DownloadModal } from './DownloadModal';

const mockPreflight = vi.mocked(api.preflightDownload);
const mockApiFetch = vi.mocked(apiFetch);
const mockTrigger = vi.mocked(triggerUrlDownload);

/** ストリーミング応答の double（iOS 共有経路の本体取得用） */
function makeStreamResponse(chunks: Uint8Array[], headers: Record<string, string> = {}): Response {
  let i = 0;
  const reader = {
    read: vi.fn(async () => {
      if (i < chunks.length) {
        const value = chunks[i];
        i += 1;
        return { done: false, value };
      }
      return { done: true, value: undefined };
    }),
    cancel: vi.fn(async () => {})
  };
  return {
    ok: true,
    status: 200,
    headers: new Headers(headers),
    body: { getReader: () => reader }
  } as unknown as Response;
}

const content = createMockContentDetail({
  id: 1,
  title: '作品タイトル',
  contentTypeId: 'manga',
  files: [
    createMockContentDetailFile({ fileIndex: 0, fileName: '01.cbz', fileSize: 1024 }),
    createMockContentDetailFile({ fileIndex: 1, fileName: '02.cbz', fileSize: 2048 })
  ],
  childVariants: [
    createMockContentDetailVariant({
      id: 2,
      label: 'PDF版',
      files: [createMockContentDetailFile({ fileIndex: 0, fileName: '本編.pdf', fileSize: 512 })]
    })
  ]
});

function renderModal(overrides: Partial<React.ComponentProps<typeof DownloadModal>> = {}) {
  const onOpenChange = vi.fn();
  render(<DownloadModal open onOpenChange={onOpenChange} content={content} {...overrides} />);
  return { onOpenChange };
}

beforeEach(() => {
  mockPreflight.mockReset();
  mockPreflight.mockResolvedValue({ size: 100 });
  mockApiFetch.mockReset();
  mockTrigger.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('DownloadModal', () => {
  it('本体とバリアントを行として並べる', () => {
    renderModal();

    expect(screen.getByLabelText('main')).toBeInTheDocument();
    expect(screen.getByLabelText('PDF版')).toBeInTheDocument();
  });

  it('既定で全て選択され、合計件数とサイズを出す', () => {
    renderModal();

    expect(screen.getByTestId('download-summary')).toHaveTextContent('3件');
    expect(screen.getByTestId('download-summary')).toHaveTextContent('3.5 KB');
  });

  it('全選択のまま開始すると items を * で送る', async () => {
    const user = userEvent.setup();
    renderModal();

    await user.click(screen.getByRole('button', { name: /ダウンロード/ }));

    await waitFor(() =>
      expect(mockTrigger).toHaveBeenCalledWith('/api/contents/1/download?items=1%3A*%7C2%3A*')
    );
  });

  it('対象を外すと合計が減り items から消える', async () => {
    const user = userEvent.setup();
    renderModal();

    await user.click(screen.getByLabelText('PDF版'));

    expect(screen.getByTestId('download-summary')).toHaveTextContent('2件');
    await user.click(screen.getByRole('button', { name: /ダウンロード/ }));
    await waitFor(() =>
      expect(mockTrigger).toHaveBeenCalledWith('/api/contents/1/download?items=1%3A*')
    );
  });

  it('行を展開してファイル単位で外せる', async () => {
    const user = userEvent.setup();
    renderModal();

    await user.click(screen.getAllByLabelText('ファイル一覧を開く')[0]);
    await user.click(screen.getByLabelText('01.cbz'));

    expect(screen.getByTestId('download-summary')).toHaveTextContent('2件');
    await user.click(screen.getByRole('button', { name: /ダウンロード/ }));
    await waitFor(() =>
      expect(mockTrigger).toHaveBeenCalledWith('/api/contents/1/download?items=1%3A1%7C2%3A*')
    );
  });

  it('一部だけ選んだ対象は 選択数/全体 を表示する', async () => {
    // チェックボックスの見た目だけでは partial と未選択の区別が付きにくいため
    const user = userEvent.setup();
    renderModal();

    await user.click(screen.getAllByLabelText('ファイル一覧を開く')[0]);
    await user.click(screen.getByLabelText('01.cbz'));

    expect(screen.getByText(/1\/2件/)).toBeInTheDocument();
  });

  it('何も選ばれていなければ開始できない', async () => {
    const user = userEvent.setup();
    renderModal();

    await user.click(screen.getByLabelText('main'));
    await user.click(screen.getByLabelText('PDF版'));

    expect(screen.getByRole('button', { name: /ダウンロード/ })).toBeDisabled();
  });

  it('開始できたらモーダルを閉じる', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderModal();

    await user.click(screen.getByRole('button', { name: /ダウンロード/ }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it('事前チェックが失敗したら閉じずにエラーを出す', async () => {
    const user = userEvent.setup();
    mockPreflight.mockRejectedValue(new Error('ダウンロードできるファイルが見つかりません'));
    const { onOpenChange } = renderModal();

    await user.click(screen.getByRole('button', { name: /ダウンロード/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'ダウンロードできるファイルが見つかりません'
    );
    expect(mockTrigger).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('ファイルを持たない作品では開始できない旨を出す', () => {
    render(
      <DownloadModal
        open
        onOpenChange={vi.fn()}
        content={createMockContentDetail({ id: 1, files: [] })}
      />
    );

    expect(screen.getByText('ダウンロードできるファイルがありません。')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ダウンロード/ })).toBeDisabled();
  });

  it('音声作品のファイル行は曲名で表示する', async () => {
    const user = userEvent.setup();
    render(
      <DownloadModal
        open
        onOpenChange={vi.fn()}
        content={createMockContentDetail({
          id: 1,
          contentTypeId: 'audio',
          files: [
            createMockContentDetailFile({
              fileIndex: 0,
              fileName: '01.mp3',
              trackTitle: 'オープニング'
            })
          ]
        })}
      />
    );

    await user.click(screen.getByLabelText('ファイル一覧を開く'));

    expect(screen.getByLabelText('オープニング')).toBeInTheDocument();
  });

  // iOS のホーム画面アプリでは共有シートが transient activation 切れで失敗し得る。
  // その場合はモーダルを閉じずに「保存する」ボタンを出し、共有を呼び直せる
  it('pendingShare になったらモーダルを閉じず「保存する」ボタンを出す', async () => {
    const user = userEvent.setup();
    mockApiFetch.mockResolvedValue(makeStreamResponse([new Uint8Array([1])]));
    const mockShare = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('not allowed'), { name: 'NotAllowedError' }));
    vi.stubGlobal('navigator', {
      ...navigator,
      standalone: true,
      share: mockShare,
      canShare: () => true
    });
    const { onOpenChange } = renderModal();

    await user.click(screen.getByRole('button', { name: /ダウンロード/ }));

    expect(await screen.findByRole('button', { name: '保存する' })).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  // HTTP（安全な接続でない）では navigator.share 自体が無い。取得せず、Safari に貼るリンクを出す
  it('共有シートが使えなければ取得せず「リンクをコピー」を出し、モーダルを閉じない', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('navigator', { ...navigator, standalone: true, share: undefined });
    const { onOpenChange } = renderModal();

    await user.click(screen.getByRole('button', { name: /ダウンロード/ }));

    expect(await screen.findByRole('button', { name: 'リンクをコピー' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('HTTP');
    expect(mockApiFetch).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});
