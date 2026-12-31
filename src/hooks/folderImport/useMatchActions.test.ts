import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('../../services/api', () => ({
  api: {
    decideFolderImportItems: vi.fn(),
    chooseFolderImportTarget: vi.fn(),
    selectAllFolderImportItems: vi.fn(),
    saveFolderImportArrangement: vi.fn(),
    confirmFolderImportVariants: vi.fn()
  }
}));

import { api } from '../../services/api';
import { makeImportItem, makeImportTarget } from '../../test-utils/folderImportFixtures';
import { useMatchActions } from './useMatchActions';

const target = makeImportTarget();
const titled = makeImportItem({ id: 5, matchKind: 'title', target });

function setup() {
  const options = {
    replaceItem: vi.fn(),
    refreshCounts: vi.fn().mockResolvedValue(undefined),
    reload: vi.fn().mockResolvedValue(undefined),
    onPick: vi.fn()
  };
  return { ...options, ...renderHook(() => useMatchActions(options)) };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('useMatchActions', () => {
  it('チェックで対象に入れ、行と件数だけを直す', async () => {
    vi.mocked(api.decideFolderImportItems).mockResolvedValue(1);
    const { result, replaceItem, refreshCounts, reload } = setup();
    await act(async () => result.current.toggle(titled));
    expect(api.decideFolderImportItems).toHaveBeenCalledWith([5], 'target');
    expect(replaceItem).toHaveBeenCalledWith({
      ...titled,
      decision: 'target',
      decidedByUser: true
    });
    expect(refreshCounts).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
  });

  it('相手の無い件は、保存せずに選ぶだけ', async () => {
    const { result, onPick } = setup();
    const waiting = makeImportItem({ matchKind: 'waiting' });
    await act(async () => result.current.toggle(waiting));
    expect(onPick).toHaveBeenCalledWith(waiting);
    expect(api.decideFolderImportItems).not.toHaveBeenCalled();
  });

  it('もう変えられない件だったら、理由を出して一覧を読み直す', async () => {
    vi.mocked(api.decideFolderImportItems).mockResolvedValue(0);
    const { result, replaceItem, reload } = setup();
    await act(async () => void (await result.current.decide(titled, 'skip')));
    expect(reload).toHaveBeenCalled();
    expect(replaceItem).not.toHaveBeenCalled();
    expect(result.current.error).toMatch(/もう変えられません/);
  });

  it('処理中の 2 回目は無視する（Enter の連打で次の件まで決めない）', async () => {
    let finish!: () => void;
    vi.mocked(api.chooseFolderImportTarget).mockReturnValue(
      new Promise((resolve) => (finish = () => resolve(titled)))
    );
    const { result } = setup();
    let first!: Promise<boolean>;
    let second!: boolean;
    await act(async () => {
      first = result.current.choose(titled, target);
      second = await result.current.choose(titled, target);
    });
    expect(second).toBe(false);
    await act(async () => finish());
    expect(await first).toBe(true);
    expect(api.chooseFolderImportTarget).toHaveBeenCalledTimes(1);
  });

  it('まとめて選ぶと、一覧を読み直す。絞り込みも渡す', async () => {
    vi.mocked(api.selectAllFolderImportItems).mockResolvedValue(6310);
    const { result, reload } = setup();
    await act(
      async () => void (await result.current.selectAll('title', true, { q: '星', scanId: 2 }))
    );
    expect(api.selectAllFolderImportItems).toHaveBeenCalledWith({
      kind: 'title',
      selected: true,
      q: '星',
      scanId: 2
    });
    expect(reload).toHaveBeenCalled();
  });

  const input = {
    members: [
      { id: 5, role: 'variant' as const, label: 'ラフ' },
      { id: 6, role: 'main' as const }
    ]
  };

  it('構成を保存すると、本体が替わっても元の行の位置に差し替える', async () => {
    const saved = makeImportItem({ id: 6, matchKind: 'title', target, decision: 'target' });
    vi.mocked(api.saveFolderImportArrangement).mockResolvedValue(saved);
    const { result, replaceItem, refreshCounts } = setup();
    let returned: unknown;
    await act(async () => {
      returned = await result.current.arrange(titled, input);
    });
    expect(api.saveFolderImportArrangement).toHaveBeenCalledWith(5, input);
    expect(replaceItem).toHaveBeenCalledWith(saved, 5);
    expect(refreshCounts).toHaveBeenCalled();
    expect(returned).toBe(saved);
  });

  it('構成が変わっていて保存できなければ、理由を出して読み直す', async () => {
    vi.mocked(api.saveFolderImportArrangement).mockRejectedValue(new Error('構成が変わりました'));
    const { result, reload } = setup();
    let returned: unknown;
    await act(async () => {
      returned = await result.current.arrange(titled, input);
    });
    expect(returned).toBeNull();
    expect(reload).toHaveBeenCalled();
    expect(result.current.error).toBe('構成が変わりました');
  });

  it('バリアントの案は、見ていた件数を添えてまとめて確定する', async () => {
    vi.mocked(api.confirmFolderImportVariants).mockResolvedValue(312);
    const { result, reload } = setup();
    await act(
      async () => void (await result.current.confirmVariants('id', 312, { q: '', scanId: null }))
    );
    expect(api.confirmFolderImportVariants).toHaveBeenCalledWith({
      kind: 'id',
      expected: 312,
      q: undefined,
      scanId: undefined
    });
    expect(reload).toHaveBeenCalled();
  });
});
