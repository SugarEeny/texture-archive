import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockRefresh = vi.fn();
const mockCancel = vi.fn();
let mockTasks: TaskSnapshot[] = [];
vi.mock('@/contexts/BackgroundTaskContext', () => ({
  useBackgroundTasks: () => ({ tasks: mockTasks, refresh: mockRefresh, cancel: mockCancel })
}));
vi.mock('@/services/api', () => ({
  api: { getFingerprintStatus: vi.fn(), startFingerprintBackfill: vi.fn() }
}));

import { api } from '@/services/api';
import { FingerprintBackfillCard } from './FingerprintBackfillCard';
import type { FingerprintStatus, TaskSnapshot } from '@/types/backgroundTasks';

const status = (over: Partial<FingerprintStatus> = {}): FingerprintStatus => ({
  pending: { image: 620, video: 180, audio: 12 },
  pendingTotal: 812,
  fpcalcAvailable: true,
  ...over
});

const runningTask: TaskSnapshot = {
  id: 'fingerprint-backfill',
  label: '指紋の計算',
  status: 'running',
  done: 1,
  total: 812,
  steps: [],
  detail: null,
  startedAt: '2026-01-01T00:00:00.000Z',
  finishedAt: null,
  etaMs: null,
  failures: [],
  failureCount: 0,
  summary: null,
  counters: [],
  recent: []
};

beforeEach(() => {
  mockTasks = [];
  mockRefresh.mockReset();
  mockCancel.mockReset().mockResolvedValue(undefined);
  vi.mocked(api.getFingerprintStatus).mockReset().mockResolvedValue(status());
  vi.mocked(api.startFingerprintBackfill).mockReset().mockResolvedValue(runningTask);
});

describe('FingerprintBackfillCard', () => {
  it('題「ハッシュ計算」とバッジ「未計算 N 件」が出る', async () => {
    render(<FingerprintBackfillCard />);

    expect(await screen.findByText('ハッシュ計算')).toBeInTheDocument();
    expect(screen.getByText('未計算 812 件')).toBeInTheDocument();
  });

  it('種別ごとの内訳を出す', async () => {
    render(<FingerprintBackfillCard />);

    expect(await screen.findByText('620 件')).toBeInTheDocument();
    expect(screen.getByText('180 件')).toBeInTheDocument();
    expect(screen.getByText('12 件')).toBeInTheDocument();
  });

  // 件数などの付帯情報は行の右端に置く
  it('件数が行の右端に出る', async () => {
    render(<FingerprintBackfillCard />);
    const count = await screen.findByText('620 件');
    expect(count.parentElement?.className).toContain('ml-auto');
  });

  // 候補 0 件の理由を分けるための箱なので、その説明を必ず添える
  it('未計算の作品が候補に出ないことを明示する', async () => {
    render(<FingerprintBackfillCard />);
    expect(await screen.findByText('未計算の作品は候補の対象外')).toBeInTheDocument();
  });

  it('未計算が無ければ何も描かない', async () => {
    vi.mocked(api.getFingerprintStatus).mockResolvedValue(
      status({ pending: { image: 0, video: 0, audio: 0 }, pendingTotal: 0 })
    );
    const { container } = render(<FingerprintBackfillCard />);

    await waitFor(() => expect(api.getFingerprintStatus).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('未計算が 0 件の種別は行に出さない', async () => {
    vi.mocked(api.getFingerprintStatus).mockResolvedValue(
      status({ pending: { image: 620, video: 0, audio: 0 }, pendingTotal: 620 })
    );
    render(<FingerprintBackfillCard />);

    expect(await screen.findByText('画像・漫画・CG集・PDF')).toBeInTheDocument();
    expect(screen.queryByText('動画')).not.toBeInTheDocument();
  });

  it('既定では全種別を選んだ状態で開始する', async () => {
    render(<FingerprintBackfillCard />);
    await userEvent.click(await screen.findByRole('button', { name: '計算を開始' }));

    expect(api.startFingerprintBackfill).toHaveBeenCalledWith(['image', 'video', 'audio']);
  });

  // 「動画は夜に回す」ができる必要がある
  it('種別を外して開始できる', async () => {
    render(<FingerprintBackfillCard />);
    await screen.findByText('動画');

    await userEvent.click(screen.getByLabelText('動画'));
    await userEvent.click(screen.getByRole('button', { name: '計算を開始' }));

    expect(api.startFingerprintBackfill).toHaveBeenCalledWith(['image', 'audio']);
  });

  it('全部外すと開始できない', async () => {
    render(<FingerprintBackfillCard />);
    await screen.findByText('動画');

    for (const label of ['画像・漫画・CG集・PDF', '動画', '音声']) {
      await userEvent.click(screen.getByLabelText(label));
    }
    expect(screen.getByRole('button', { name: '計算を開始' })).toBeDisabled();
  });

  // 黙って 0 件のままにすると「押しても減らない」ようにしか見えない
  it('fpcalc が無ければ音声を理由つきで無効にし、対象からも外す', async () => {
    vi.mocked(api.getFingerprintStatus).mockResolvedValue(status({ fpcalcAvailable: false }));
    render(<FingerprintBackfillCard />);

    expect(await screen.findByText(/fpcalc が見つからない/)).toBeInTheDocument();
    expect(screen.getByLabelText('音声')).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: '計算を開始' }));
    expect(api.startFingerprintBackfill).toHaveBeenCalledWith(['image', 'video']);
  });

  // 見落とさないよう理由は destructive 色で目立たせる
  it('blocked の理由が destructive 色で出る', async () => {
    vi.mocked(api.getFingerprintStatus).mockResolvedValue(status({ fpcalcAvailable: false }));
    render(<FingerprintBackfillCard />);

    const reason = await screen.findByText(/fpcalc が見つからない/);
    expect(reason.className).toContain('text-destructive');
  });

  it('開始したらタスクの取得を促す（ヘッダーに出るように）', async () => {
    render(<FingerprintBackfillCard />);
    await userEvent.click(await screen.findByRole('button', { name: '計算を開始' }));

    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });

  it('開始に失敗したら理由を出す', async () => {
    vi.mocked(api.startFingerprintBackfill).mockRejectedValue(new Error('既に実行中です'));
    render(<FingerprintBackfillCard />);
    await userEvent.click(await screen.findByRole('button', { name: '計算を開始' }));

    expect(await screen.findByText('既に実行中です')).toBeInTheDocument();
  });

  // 進捗はヘッダーが持つ。この画面に人を縛り付けない
  it('走行中はバッジ・進捗・バー・中断が出て、開始ボタンは出ない', async () => {
    mockTasks = [runningTask];
    render(<FingerprintBackfillCard />);

    expect(await screen.findByText('実行中')).toBeInTheDocument();
    expect(screen.getByText('1 / 812')).toBeInTheDocument();
    expect(screen.getByTestId('bulk-task-running-footer-bar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /中断/ })).toBeInTheDocument();
    expect(screen.getByText(/ヘッダーのバックグラウンドタスク/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '計算を開始' })).not.toBeInTheDocument();
  });

  it('「中断」で中断 API が呼ばれる', async () => {
    mockTasks = [runningTask];
    render(<FingerprintBackfillCard />);

    await userEvent.click(await screen.findByRole('button', { name: /中断/ }));
    expect(mockCancel).toHaveBeenCalledWith('fingerprint-backfill');
  });

  it('件数が取れなくても落ちない', async () => {
    vi.mocked(api.getFingerprintStatus).mockRejectedValue(new Error('圏外'));
    const { container } = render(<FingerprintBackfillCard />);

    await waitFor(() => expect(api.getFingerprintStatus).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('走査が終わったら件数を取り直し、呼び出し側に知らせる', async () => {
    const onCompleted = vi.fn();
    mockTasks = [{ ...runningTask, status: 'succeeded', finishedAt: '2026-01-01T00:20:00.000Z' }];
    render(<FingerprintBackfillCard onCompleted={onCompleted} />);

    await waitFor(() => expect(onCompleted).toHaveBeenCalled());
    expect(api.getFingerprintStatus).toHaveBeenCalled();
  });
});
