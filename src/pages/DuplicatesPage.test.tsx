import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// 指紋の未計算件数はこの画面の関心事ではない（FingerprintBackfillCard.test.tsx が持つ）。
// 0 件を返させて箱ごと消し、候補一覧の検証に集中する
vi.mock('@/contexts/BackgroundTaskContext', () => ({
  useBackgroundTasks: () => ({ tasks: [], refresh: vi.fn() })
}));

vi.mock('@/services/api', () => ({
  api: {
    getFingerprintStatus: vi.fn(),
    startFingerprintBackfill: vi.fn(),
    scanDuplicates: vi.fn(),
    getDuplicateDismissals: vi.fn(),
    dismissDuplicatePair: vi.fn(),
    undismissDuplicatePair: vi.fn(),
    previewDuplicateFileSource: vi.fn(),
    applyDuplicateFileSource: vi.fn(),
    previewDuplicateMerge: vi.fn(),
    applyDuplicateMerge: vi.fn()
  }
}));

import { api } from '@/services/api';
import DuplicatesPage from './DuplicatesPage';
import {
  createMockDuplicateBrief,
  createMockDuplicateDismissal,
  createMockDuplicatePair,
  createMockDuplicateStats,
  createMockFileSourcePreview
} from '@/test-utils/mockDuplicates';
import type { DuplicateScanResponse } from '@/types/duplicates';

const scan = vi.mocked(api.scanDuplicates);
const listDismissals = vi.mocked(api.getDuplicateDismissals);
const dismiss = vi.mocked(api.dismissDuplicatePair);
const undismiss = vi.mocked(api.undismissDuplicatePair);

const samePlatformPair = createMockDuplicatePair({
  a: createMockDuplicateBrief({ id: 3, title: '二重登録A' }),
  b: createMockDuplicateBrief({ id: 4, title: '二重登録B', totalBytes: 2000 }),
  samePlatform: true,
  reason: '代表点 16 点中 16 点が一致',
  ratio: 1
});

function scanResponse(over: Partial<DuplicateScanResponse> = {}): DuplicateScanResponse {
  return {
    pairs: [createMockDuplicatePair(), samePlatformPair],
    stats: createMockDuplicateStats(),
    ...over
  };
}

beforeEach(() => {
  vi.mocked(api.getFingerprintStatus).mockResolvedValue({
    pending: { image: 0, video: 0, audio: 0 },
    pendingTotal: 0,
    fpcalcAvailable: true
  });
  vi.clearAllMocks();
  scan.mockResolvedValue(scanResponse());
  listDismissals.mockResolvedValue([createMockDuplicateDismissal()]);
  dismiss.mockResolvedValue({
    contentIdA: 1,
    contentIdB: 2,
    dismissedAt: '2026-02-02T00:00:00.000Z'
  });
  undismiss.mockResolvedValue(undefined);
  vi.mocked(api.previewDuplicateFileSource).mockResolvedValue(createMockFileSourcePreview());
});

async function renderPage() {
  await act(async () => {
    render(<DuplicatesPage />);
  });
  await screen.findByText('作品A');
}

describe('候補の一覧', () => {
  it('候補ペアが左右のタイトルと一致の根拠つきで並ぶ', async () => {
    await renderPage();
    expect(screen.getByText('作品A')).toBeInTheDocument();
    expect(screen.getByText('作品B')).toBeInTheDocument();
    // samePlatformPair も matched/compared を上書きしていないため、同じ一致文が2件並ぶ
    expect(screen.getAllByText('代表点 14/16 点が一致')).toHaveLength(2);
    expect(screen.getByText('二重登録A')).toBeInTheDocument();
  });

  // この機能の主目的なので、別プラットフォーム版どうしだと分かる表示を必ず出す
  it('別プラットフォーム版どうしが分かる', async () => {
    await renderPage();
    const badges = screen.getAllByText(/別プラットフォーム/);
    expect(badges[0]).toHaveTextContent('DLsite ↔ FANZA');
    // 同一プラットフォームのペアには付かない
    expect(badges).toHaveLength(1);
    expect(screen.getByText('同一プラットフォーム')).toBeInTheDocument();
  });

  it('サムネイルは API の URL を使う（生パスは出さない）', async () => {
    await renderPage();
    const thumbs = screen.getAllByTestId('square-thumb');
    expect(thumbs[0].querySelector('img')).toHaveAttribute('src', '/api/media/1/thumbnail');
  });

  it('候補が無ければその旨を出す', async () => {
    scan.mockResolvedValue(scanResponse({ pairs: [] }));
    await act(async () => {
      render(<DuplicatesPage />);
    });
    expect(await screen.findByText('重複の候補なし')).toBeInTheDocument();
  });

  it('空状態の「再スキャン」が scanDuplicates をもう一度呼ぶ', async () => {
    scan.mockResolvedValue(scanResponse({ pairs: [] }));
    await act(async () => {
      render(<DuplicatesPage />);
    });
    await screen.findByText('重複の候補なし');

    const panel = screen.getByRole('tabpanel');
    await userEvent.click(within(panel).getByRole('button', { name: '再スキャン' }));
    await waitFor(() => expect(scan).toHaveBeenCalledTimes(2));
  });
});

describe('指紋の走査', () => {
  // 候補 0 件の理由が「重複が無い」か「まだ計算していない」かを分けるための入口
  it('未計算の作品があれば走査の入口を出す', async () => {
    vi.mocked(api.getFingerprintStatus).mockResolvedValue({
      pending: { image: 5, video: 0, audio: 0 },
      pendingTotal: 5,
      fpcalcAvailable: true
    });
    render(<DuplicatesPage />);

    expect(await screen.findByRole('button', { name: '計算を開始' })).toBeInTheDocument();
  });

  it('未計算が無ければ入口を出さない', async () => {
    render(<DuplicatesPage />);

    await waitFor(() => expect(api.getFingerprintStatus).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: '計算を開始' })).not.toBeInTheDocument();
  });
});

describe('スキャンの内訳', () => {
  it('候補数・走査数・却下数を出す', async () => {
    await renderPage();
    const stats = screen.getByTestId('duplicate-scan-stats');
    expect(stats).toHaveTextContent('候補');
    expect(stats).toHaveTextContent('2');
    expect(stats).toHaveTextContent('スキャン 42 ・ 却下 2');
  });

  // 上限で切り捨てた分を黙って隠すと「重複が無い」と誤解される
  it('打ち切りと捨てたバケットを警告として出す', async () => {
    scan.mockResolvedValue(
      scanResponse({
        stats: createMockDuplicateStats({ truncated: true, droppedBuckets: 3, droppedRows: 900 })
      })
    );
    await renderPage();

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('上限に達したため候補の追加を打ち切り');
    expect(alert).toHaveTextContent('3 件（作品参照 900 件）');
  });

  it('再スキャンで取り直す', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '再スキャン' }));
    await waitFor(() => expect(scan).toHaveBeenCalledTimes(2));
  });
});

describe('却下', () => {
  it('却下すると登録 → 再取得 → バナーの順に進む', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '作品A と 作品B を却下' }));

    await waitFor(() => expect(dismiss).toHaveBeenCalledWith(1, 2));
    // 楽観更新はせず、取り直してから結果を見せる
    await waitFor(() => expect(scan).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('「作品A」と「作品B」を候補から除外')).toBeInTheDocument();
  });

  it('却下が失敗したらエラーを出し、再取得もしない', async () => {
    dismiss.mockRejectedValue(new Error('却下の登録に失敗しました'));
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '作品A と 作品B を却下' }));

    expect(await screen.findByText('却下の登録に失敗しました')).toBeInTheDocument();
    expect(scan).toHaveBeenCalledTimes(1);
  });

  it('却下済みタブから解除できる', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('tab', { name: /却下済み/ }));

    expect(screen.getByText('却下A')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '却下A と 却下B の却下を解除' }));

    await waitFor(() => expect(undismiss).toHaveBeenCalledWith(7, 8));
    expect(await screen.findByText('「却下A」と「却下B」を候補に復帰')).toBeInTheDocument();
  });

  it('却下済みタブでもサムネイルを出す', async () => {
    // どの作品を却下したのかは絵が無いと分かりにくい。候補一覧と同じ見え方にする
    await renderPage();
    await userEvent.click(screen.getByRole('tab', { name: /却下済み/ }));

    const thumbs = screen.getAllByTestId('square-thumb');
    expect(thumbs[0].querySelector('img')).toHaveAttribute('src', '/api/media/7/thumbnail');
    expect(thumbs[1].querySelector('img')).toHaveAttribute('src', '/api/media/8/thumbnail');
  });
});

describe('比較モーダル', () => {
  it('「統合」で比較モーダルが開く', async () => {
    await renderPage();
    await userEvent.click(screen.getByRole('button', { name: '作品A と 作品B を統合' }));

    expect(await screen.findByText('重複の統合')).toBeInTheDocument();
    // 下見を通るまで実行できない
    expect(screen.getByRole('button', { name: '実行' })).toBeDisabled();
  });
});
