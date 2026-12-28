import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ViewerPageError } from './ViewerPageError';
import { VIEWER_INTERACTIVE_ATTR } from '../../hooks/viewer/gestureCore';

vi.mock('../../services/api', () => ({
  api: {
    describePageLoadFailure: vi.fn(),
    preflightDownload: vi.fn()
  }
}));
vi.mock('../../services/apiFetch', () => ({ apiFetch: vi.fn() }));
vi.mock('../../utils/triggerUrlDownload', () => ({ triggerUrlDownload: vi.fn() }));

import { api } from '../../services/api';
import { apiFetch } from '../../services/apiFetch';
import { triggerUrlDownload } from '../../utils/triggerUrlDownload';

const mockDescribe = vi.mocked(api.describePageLoadFailure);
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
  mockDescribe.mockReset();
  mockPreflight.mockReset();
  mockApiFetch.mockReset();
  mockTrigger.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ViewerPageError', () => {
  it('見出しと TriangleAlert アイコンを出す', () => {
    mockDescribe.mockReturnValue(new Promise(() => {}));
    render(<ViewerPageError src='/api/x' downloadUrl={null} />);
    expect(screen.getByText('この画像は表示できません')).toBeInTheDocument();
  });

  it('理由の取得が確定するまでは「確認中…」を出す', () => {
    mockDescribe.mockReturnValue(new Promise(() => {}));
    render(<ViewerPageError src='/api/x' downloadUrl={null} />);
    expect(screen.getByText('確認中…')).toBeInTheDocument();
  });

  it('理由が確定したらその文言を出す', async () => {
    mockDescribe.mockResolvedValue('ファイルが壊れているか、形式が不正です');
    render(<ViewerPageError src='/api/x' downloadUrl={null} />);
    await waitFor(() =>
      expect(screen.getByText('ファイルが壊れているか、形式が不正です')).toBeInTheDocument()
    );
  });

  it('downloadUrl が無ければダウンロードボタンを出さない', () => {
    mockDescribe.mockReturnValue(new Promise(() => {}));
    render(<ViewerPageError src='/api/x' downloadUrl={null} />);
    expect(screen.queryByRole('button', { name: /元のファイルをダウンロード/ })).toBeNull();
  });

  it('downloadUrl があればボタンを出し、押すとダウンロードを開始する', async () => {
    mockDescribe.mockReturnValue(new Promise(() => {}));
    mockPreflight.mockResolvedValue({ size: 100 });
    render(<ViewerPageError src='/api/x' downloadUrl='/api/contents/1/download' />);

    fireEvent.click(screen.getByRole('button', { name: /元のファイルをダウンロード/ }));

    await waitFor(() => expect(mockTrigger).toHaveBeenCalledWith('/api/contents/1/download'));
    expect(mockPreflight).toHaveBeenCalledWith('/api/contents/1/download');
  });

  it('ダウンロードの事前確認が失敗したら失敗の文言を出す', async () => {
    mockDescribe.mockReturnValue(new Promise(() => {}));
    mockPreflight.mockRejectedValue(new Error('ダウンロードできるファイルが見つかりません'));
    render(<ViewerPageError src='/api/x' downloadUrl='/api/contents/1/download' />);

    fireEvent.click(screen.getByRole('button', { name: /元のファイルをダウンロード/ }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'ダウンロードできるファイルが見つかりません'
      )
    );
    expect(mockTrigger).not.toHaveBeenCalled();
  });

  // SP ではカードが画面を埋めるので、カード全体を操作部品にするとその上でスワイプできなくなる
  // （実機で確認）。操作部品はダウンロードボタンだけにし、カードはジェスチャに素通しする
  it('操作部品はダウンロードボタン（の包み）だけで、カード自体は付かない', () => {
    mockDescribe.mockReturnValue(new Promise(() => {}));
    const { container } = render(
      <ViewerPageError src='/api/x' downloadUrl='/api/contents/1/download' />
    );
    const interactiveEls = container.querySelectorAll(`[${VIEWER_INTERACTIVE_ATTR}]`);
    expect(interactiveEls).toHaveLength(1);
    expect(interactiveEls[0].querySelector('button')).not.toBeNull();
    expect(interactiveEls[0].textContent).toBe('元のファイルをダウンロード');
  });

  it('ダウンロード URL が無ければ操作部品を持たない（カード全体がジェスチャに素通し）', () => {
    mockDescribe.mockReturnValue(new Promise(() => {}));
    const { container } = render(<ViewerPageError src='/api/x' downloadUrl={null} />);
    expect(container.querySelector(`[${VIEWER_INTERACTIVE_ATTR}]`)).toBeNull();
  });

  it('ボタンのクリック / ダブルクリックが親へ伝わらない（stopPropagation）', () => {
    mockDescribe.mockReturnValue(new Promise(() => {}));
    mockPreflight.mockReturnValue(new Promise(() => {}));
    const onParentClick = vi.fn();
    const onParentDoubleClick = vi.fn();
    render(
      <div onClick={onParentClick} onDoubleClick={onParentDoubleClick}>
        <ViewerPageError src='/api/x' downloadUrl='/api/contents/1/download' />
      </div>
    );
    const button = screen.getByRole('button', { name: /元のファイルをダウンロード/ });
    fireEvent.click(button);
    fireEvent.doubleClick(button);
    expect(onParentClick).not.toHaveBeenCalled();
    expect(onParentDoubleClick).not.toHaveBeenCalled();
  });

  // サーバの 422 の文言は API 応答としても単独で読めるよう「この画像は表示できません（理由）」の
  // 形をしている。カードは見出しで同じことを言っているので、理由だけを出す
  it.each([
    [
      'この画像は表示できません（ファイルが壊れているか、形式が不正です）',
      'ファイルが壊れているか、形式が不正です'
    ],
    ['この PSD は表示できません（統合画像が保存されていません）', '統合画像が保存されていません'],
    ['この画像は大きすぎて表示できません', 'この画像は大きすぎて表示できません']
  ])('理由の文から見出しと重なる前置きを除く: %s', async (serverMessage, shown) => {
    mockDescribe.mockResolvedValue(serverMessage);
    render(<ViewerPageError src='/api/x' downloadUrl={null} />);
    await waitFor(() => expect(screen.getByText(shown)).toBeInTheDocument());
  });

  // iOS のホーム画面アプリでは共有シートが transient activation 切れで失敗し得る。
  // その場合は pendingShare が立ち、「保存する」ボタンで共有を呼び直せる
  it('pendingShare になったら「保存する」ボタンを出し、押すと共有をやり直す', async () => {
    mockDescribe.mockReturnValue(new Promise(() => {}));
    mockPreflight.mockResolvedValue({ size: 1 });
    mockApiFetch.mockResolvedValue(makeStreamResponse([new Uint8Array([1])]));
    const mockShare = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('not allowed'), { name: 'NotAllowedError' }))
      .mockResolvedValueOnce(undefined);
    vi.stubGlobal('navigator', {
      ...navigator,
      standalone: true,
      share: mockShare,
      canShare: () => true
    });

    render(<ViewerPageError src='/api/x' downloadUrl='/api/contents/1/download' />);
    fireEvent.click(screen.getByRole('button', { name: /元のファイルをダウンロード/ }));

    const shareButton = await screen.findByRole('button', { name: '保存する' });
    fireEvent.click(shareButton);

    await waitFor(() => expect(mockShare).toHaveBeenCalledTimes(2));
  });
});
