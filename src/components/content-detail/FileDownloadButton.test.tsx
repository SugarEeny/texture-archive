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
import { FileDownloadButton } from './FileDownloadButton';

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

beforeEach(() => {
  mockPreflight.mockReset();
  mockPreflight.mockResolvedValue({ size: 1 });
  mockApiFetch.mockReset();
  mockTrigger.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('FileDownloadButton', () => {
  it('押すとその URL のダウンロードを開始する', async () => {
    const user = userEvent.setup();
    render(<FileDownloadButton url='/api/contents/1/download?items=1%3A0' name='01.cbz' />);

    await user.click(screen.getByRole('button', { name: '01.cbzをダウンロード' }));

    await waitFor(() =>
      expect(mockTrigger).toHaveBeenCalledWith('/api/contents/1/download?items=1%3A0')
    );
  });

  it('失敗したら理由を伝える', async () => {
    const user = userEvent.setup();
    mockPreflight.mockRejectedValue(new Error('ダウンロードできるファイルが見つかりません'));
    render(<FileDownloadButton url='/api/contents/1/download' name='01.cbz' />);

    await user.click(screen.getByRole('button', { name: '01.cbzをダウンロード' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'ダウンロードできるファイルが見つかりません'
    );
    expect(mockTrigger).not.toHaveBeenCalled();
  });

  it('失敗してもボタンは押せる状態に戻る', async () => {
    const user = userEvent.setup();
    mockPreflight.mockRejectedValue(new Error('失敗'));
    render(<FileDownloadButton url='/api/contents/1/download' name='01.cbz' />);

    await user.click(screen.getByRole('button', { name: '01.cbzをダウンロード' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: '01.cbzをダウンロード' })).toBeEnabled()
    );
  });

  // iOS のホーム画面アプリでは共有シートが transient activation 切れで失敗し得る。
  // その場合は「保存する」ボタンを出し、共有を呼び直せる
  it('pendingShare になったら「保存する」ボタンを出す', async () => {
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
    render(<FileDownloadButton url='/api/contents/1/download' name='01.cbz' />);

    await user.click(screen.getByRole('button', { name: '01.cbzをダウンロード' }));

    expect(await screen.findByRole('button', { name: '保存する' })).toBeInTheDocument();
  });
});
