import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { api } from '../services/api';
import { useBackupRestore } from './useBackupRestore';

const summary = { users: 1, adminUsers: 1, contents: 3, sizeBytes: 10, journalMode: 'delete' };
const server = { kind: 'server' as const, name: 'ta-backup-20260906-120000.db' };
const result = { safetyBackup: 'ta-backup-20260906-130000.db', sessionKept: true, summary };

describe('useBackupRestore', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('検査 → 確認 → 復元 → 完了と進み、完了で onRestored を呼ぶ', async () => {
    vi.spyOn(api, 'inspectBackup').mockResolvedValue({ ok: true, summary });
    vi.spyOn(api, 'restoreBackup').mockResolvedValue(result);
    const onRestored = vi.fn();
    const { result: hook } = renderHook(() => useBackupRestore(onRestored));

    await act(() => hook.current.begin(server));
    expect(hook.current.step).toMatchObject({ status: 'confirm', validation: { ok: true } });

    await act(() => hook.current.confirm());
    expect(hook.current.step).toMatchObject({ status: 'done', result });
    expect(api.restoreBackup).toHaveBeenCalledWith(server.name);
    expect(onRestored).toHaveBeenCalledTimes(1);
  });

  it('手元のファイルは upload 用の API を使う', async () => {
    const file = new File(['x'], 'ta-backup-20260906-120000.db');
    vi.spyOn(api, 'inspectBackupUpload').mockResolvedValue({ ok: true, summary });
    vi.spyOn(api, 'restoreBackupUpload').mockResolvedValue(result);
    const { result: hook } = renderHook(() => useBackupRestore());

    await act(() => hook.current.begin({ kind: 'upload', file }));
    await act(() => hook.current.confirm());

    expect(api.inspectBackupUpload).toHaveBeenCalledWith(file);
    expect(api.restoreBackupUpload).toHaveBeenCalledWith(file);
    expect(hook.current.step.status).toBe('done');
  });

  it('検査で落ちたら confirm しても進まない', async () => {
    vi.spyOn(api, 'inspectBackup').mockResolvedValue({
      ok: false,
      reason: 'SQLite のファイルではありません'
    });
    const restore = vi.spyOn(api, 'restoreBackup');
    const { result: hook } = renderHook(() => useBackupRestore());

    await act(() => hook.current.begin(server));
    await act(() => hook.current.confirm());

    expect(hook.current.step.status).toBe('confirm');
    expect(restore).not.toHaveBeenCalled();
  });

  it('検査の通信が失敗したら error', async () => {
    vi.spyOn(api, 'inspectBackup').mockRejectedValue(new Error('その控えはありません'));
    const { result: hook } = renderHook(() => useBackupRestore());

    await act(() => hook.current.begin(server));

    expect(hook.current.step).toMatchObject({ status: 'error', message: 'その控えはありません' });
  });

  it('復元が失敗したら error になり、onRestored は呼ばない', async () => {
    vi.spyOn(api, 'inspectBackup').mockResolvedValue({ ok: true, summary });
    vi.spyOn(api, 'restoreBackup').mockRejectedValue(new Error('進行中の処理があります'));
    const onRestored = vi.fn();
    const { result: hook } = renderHook(() => useBackupRestore(onRestored));

    await act(() => hook.current.begin(server));
    await act(() => hook.current.confirm());

    expect(hook.current.step).toMatchObject({ status: 'error', message: '進行中の処理があります' });
    expect(onRestored).not.toHaveBeenCalled();
  });

  it('cancel で idle に戻るが、実行中は無視する', async () => {
    vi.spyOn(api, 'inspectBackup').mockResolvedValue({ ok: true, summary });
    let finish: (r: typeof result) => void = () => {};
    vi.spyOn(api, 'restoreBackup').mockReturnValue(new Promise((r) => (finish = r)));
    const { result: hook } = renderHook(() => useBackupRestore());

    await act(() => hook.current.begin(server));
    act(() => hook.current.cancel());
    expect(hook.current.step.status).toBe('idle');

    await act(() => hook.current.begin(server));
    act(() => {
      void hook.current.confirm();
    });
    await waitFor(() => expect(hook.current.step.status).toBe('restoring'));
    act(() => hook.current.cancel());
    expect(hook.current.step.status).toBe('restoring');

    await act(async () => {
      finish(result);
    });
    expect(hook.current.step.status).toBe('done');
  });
});
