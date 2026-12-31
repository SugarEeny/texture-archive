import { useCallback, useRef, useState } from 'react';
import { api } from '../../services/api';
import type {
  FolderImportArrangementInput,
  FolderImportItemDto,
  FolderImportTargetDto
} from '../../types/folderImport';
import { toggleActionOf } from '../../utils/folderImport/importItemView';

interface Options {
  /** replacedId は、本体を入れ替えて行の id が変わったときの、前の id */
  replaceItem: (item: FolderImportItemDto, replacedId?: number) => void;
  refreshCounts: () => Promise<void>;
  reload: () => Promise<void>;
  /** 相手の無い件のチェック。新規登録へ回すために選ぶだけ */
  onPick: (item: FolderImportItemDto) => void;
}

interface Scope {
  q: string;
  scanId: number | null;
}
const scopeInput = ({ q, scanId }: Scope) => ({
  q: q || undefined,
  scanId: scanId ?? undefined
});

/**
 * 責務: 照合の一覧での人の決定（対象に入れる / 外す・飛ばす・相手を決める・構成を決める・まとめて選ぶ）を保存する
 * 利用元: MatchStep
 * 依存: folderImportApi
 * 注意: 1 件の決定は行の差し替えと件数の取り直しだけで済ませる（3,000 件を続けて確かめるときに速い）。
 *       処理中の 2 回目は無視する。Enter の連打で、次の件まで決めてしまうのを防ぐ。
 */
export function useMatchActions({ replaceItem, refreshCounts, reload, onPick }: Options) {
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  /** 成功したら true */
  const run = useCallback(async (action: () => Promise<void>): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setIsBusy(true);
    try {
      await action();
      setError(null);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : '変更できませんでした');
      return false;
    } finally {
      running.current = false;
      setIsBusy(false);
    }
  }, []);

  const decide = useCallback(
    (item: FolderImportItemDto, decision: 'target' | 'none' | 'skip') =>
      run(async () => {
        const changed = await api.decideFolderImportItems([item.id], decision);
        if (changed === 0) {
          // 別の画面や取り込みで、もう変えられない状態になっていた
          await reload();
          throw new Error('この件は、もう変えられません。一覧を読み直しました');
        }
        replaceItem({ ...item, decision, decidedByUser: true });
        await refreshCounts();
      }),
    [run, replaceItem, refreshCounts, reload]
  );

  const toggle = useCallback(
    (item: FolderImportItemDto) => {
      const action = toggleActionOf(item);
      if (action === 'pick') onPick(item);
      else if (action !== null) void decide(item, action);
    },
    [decide, onPick]
  );

  const choose = useCallback(
    (item: FolderImportItemDto, { contentId, collectedId }: FolderImportTargetDto) =>
      run(async () => {
        replaceItem(await api.chooseFolderImportTarget(item.id, { contentId, collectedId }));
        await refreshCounts();
      }),
    [run, replaceItem, refreshCounts]
  );

  /** 構成を保存して確定する。保存できたら、変わった後の行を返す */
  const arrange = useCallback(
    async (item: FolderImportItemDto, input: FolderImportArrangementInput) => {
      let saved: FolderImportItemDto | null = null;
      const isDone = await run(async () => {
        try {
          saved = await api.saveFolderImportArrangement(item.id, input);
        } catch (err) {
          // 見ていた構成が古いことがあるので、次は新しい構成で決められるようにする
          await reload().catch(() => undefined);
          throw err;
        }
        replaceItem(saved, item.id);
        await refreshCounts();
      });
      return isDone ? saved : null;
    },
    [run, replaceItem, refreshCounts, reload]
  );

  /** バリアントの案をまとめて確定する。expected は画面で見ていた件数 */
  const confirmVariants = useCallback(
    (kind: 'id' | 'title', expected: number, scope: Scope) =>
      run(async () => {
        try {
          await api.confirmFolderImportVariants({ kind, expected, ...scopeInput(scope) });
        } finally {
          await reload();
        }
      }),
    [run, reload]
  );

  const selectAll = useCallback(
    (kind: 'id' | 'title', selected: boolean, scope: Scope) =>
      run(async () => {
        await api.selectAllFolderImportItems({ kind, selected, ...scopeInput(scope) });
        await reload();
      }),
    [run, reload]
  );

  const skipAll = useCallback(
    (ids: number[]) =>
      run(async () => {
        await api.decideFolderImportItems(ids, 'skip');
        await reload();
      }),
    [run, reload]
  );

  const clearError = useCallback(() => setError(null), []);
  return {
    isBusy,
    error,
    clearError,
    decide,
    toggle,
    choose,
    arrange,
    confirmVariants,
    selectAll,
    skipAll
  };
}
