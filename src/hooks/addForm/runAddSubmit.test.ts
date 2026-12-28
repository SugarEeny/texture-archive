import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./submitContent', () => ({
  submitContent: vi.fn().mockResolvedValue({ success: true, id: 1 })
}));

import { runAddSubmit } from './runAddSubmit';
import { submitContent } from './submitContent';

const mockFile = new File(['x'], 'a.zip');

const makeParams = () => ({
  validate: vi.fn().mockReturnValue(true),
  isSubmitting: false,
  setIsSubmitting: vi.fn(),
  setError: vi.fn(),
  title: 'テスト',
  score: null as number | null,
  contentTypeId: 'manga',
  maturityRatingId: '',
  platformId: '' as number | '',
  releaseDate: '',
  creators: [] as { id: number | null; name: string; roleId: string }[],
  tags: [] as { id: number | null; name: string }[],
  fileSlots: [
    { id: 'main', type: 'main' as const, files: [mockFile], label: '', contentTypeId: '' }
  ],
  buildPlatformSection: vi.fn().mockReturnValue({ purchase: {} }),
  enqueueUpload: vi.fn(),
  onValidationError: vi.fn(),
  onSuccess: vi.fn()
});

describe('runAddSubmit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(submitContent).mockResolvedValue({ success: true, id: 1 });
  });

  it('validate が false なら setIsSubmitting を呼ばずに終了', async () => {
    const p = makeParams();
    p.validate = vi.fn().mockReturnValue(false);
    await runAddSubmit(p);
    expect(p.setIsSubmitting).not.toHaveBeenCalled();
  });

  it('isSubmitting が true なら setIsSubmitting を呼ばずに終了', async () => {
    const p = makeParams();
    p.isSubmitting = true;
    await runAddSubmit(p);
    expect(p.setIsSubmitting).not.toHaveBeenCalled();
  });

  it('成功時に onSuccess を呼ぶ', async () => {
    const p = makeParams();
    await runAddSubmit(p);
    expect(p.onSuccess).toHaveBeenCalled();
  });

  it('beforeEnqueue を submitContent へ渡す', async () => {
    const p = { ...makeParams(), beforeEnqueue: vi.fn() };
    await runAddSubmit(p);
    expect(vi.mocked(submitContent).mock.calls[0][0].beforeEnqueue).toBe(p.beforeEnqueue);
  });

  it('beforeEnqueue の例外は setError に落ち、onSuccess を呼ばず送信中を解く', async () => {
    vi.mocked(submitContent).mockRejectedValue(new Error('記事を保存できません'));
    const p = { ...makeParams(), beforeEnqueue: vi.fn() };
    await runAddSubmit(p);
    expect(p.setError).toHaveBeenCalledWith('記事を保存できません');
    expect(p.onSuccess).not.toHaveBeenCalled();
    expect(p.setIsSubmitting).toHaveBeenLastCalledWith(false);
  });

  it('setIsSubmitting(true) → 処理 → finally setIsSubmitting(false)', async () => {
    const p = makeParams();
    await runAddSubmit(p);
    const calls = p.setIsSubmitting.mock.calls.map((c) => c[0]);
    expect(calls[0]).toBe(true);
    expect(calls[calls.length - 1]).toBe(false);
  });

  it('submitContent 失敗時は setError を呼び onSuccess を呼ばない', async () => {
    const p = makeParams();
    vi.mocked(submitContent).mockResolvedValue({ success: false, error: '登録失敗' });
    await runAddSubmit(p);
    expect(p.setError).toHaveBeenCalledWith('登録失敗');
    expect(p.onSuccess).not.toHaveBeenCalled();
  });

  it('例外発生時は setError を呼び finally で setIsSubmitting(false)', async () => {
    const p = makeParams();
    vi.mocked(submitContent).mockRejectedValue(new Error('network error'));
    await runAddSubmit(p);
    expect(p.setError).toHaveBeenCalledWith('network error');
    expect(p.setIsSubmitting).toHaveBeenLastCalledWith(false);
  });

  it('beforeSubmit を呼び、その戻り値を buildPlatformSection に渡す', async () => {
    const p = makeParams();
    const beforeSubmit = vi.fn().mockResolvedValue(42);
    await runAddSubmit({ ...p, beforeSubmit });
    expect(beforeSubmit).toHaveBeenCalled();
    expect(p.buildPlatformSection).toHaveBeenCalledWith(42);
  });

  it('beforeSubmit なしの場合 buildPlatformSection(undefined) を呼ぶ', async () => {
    const p = makeParams();
    await runAddSubmit(p);
    expect(p.buildPlatformSection).toHaveBeenCalledWith(undefined);
  });

  it('validate に onValidationError を渡す', async () => {
    const p = makeParams();
    await runAddSubmit(p);
    expect(p.validate).toHaveBeenCalledWith(p.fileSlots, p.onValidationError);
  });

  it('title を trim して submitContent に渡す', async () => {
    const p = makeParams();
    p.title = '  スペース  ';
    await runAddSubmit(p);
    expect(submitContent).toHaveBeenCalledWith(
      expect.objectContaining({ contentTitle: 'スペース' })
    );
  });

  it('成功時に refreshMasterData を呼ぶ', async () => {
    const p = makeParams();
    const refreshMasterData = vi.fn().mockResolvedValue(undefined);
    await runAddSubmit({ ...p, refreshMasterData });
    expect(refreshMasterData).toHaveBeenCalledTimes(1);
  });

  it('submitContent 失敗時は refreshMasterData を呼ばない', async () => {
    const p = makeParams();
    vi.mocked(submitContent).mockResolvedValue({ success: false, error: '登録失敗' });
    const refreshMasterData = vi.fn().mockResolvedValue(undefined);
    await runAddSubmit({ ...p, refreshMasterData });
    expect(refreshMasterData).not.toHaveBeenCalled();
  });

  it('例外発生時は refreshMasterData を呼ばない', async () => {
    const p = makeParams();
    vi.mocked(submitContent).mockRejectedValue(new Error('network error'));
    const refreshMasterData = vi.fn().mockResolvedValue(undefined);
    await runAddSubmit({ ...p, refreshMasterData });
    expect(refreshMasterData).not.toHaveBeenCalled();
  });

  // 保存後の副作用（採録の attach → 記事）は onSuccess の中で await される。作品 id が要る
  it('onSuccess に作成された作品の id を渡し、完了まで待つ', async () => {
    const p = makeParams();
    vi.mocked(submitContent).mockResolvedValue({ success: true, id: 42 });
    const order: string[] = [];
    const onSuccess = vi.fn(async (id: number) => {
      await Promise.resolve();
      order.push(`success:${id}`);
    });
    p.setIsSubmitting = vi.fn((v: boolean) => order.push(`submitting:${v}`));
    await runAddSubmit({ ...p, onSuccess });
    expect(onSuccess).toHaveBeenCalledWith(42);
    // 副作用が終わってから送信中を解く
    expect(order).toEqual(['submitting:true', 'success:42', 'submitting:false']);
  });

  it('onSuccess が reject したら setError され、finally で setIsSubmitting(false)', async () => {
    const p = makeParams();
    const onSuccess = vi.fn().mockRejectedValue(new Error('紐付けに失敗'));
    await runAddSubmit({ ...p, onSuccess });
    expect(p.setError).toHaveBeenCalledWith('紐付けに失敗');
    expect(p.setIsSubmitting).toHaveBeenLastCalledWith(false);
  });
});
