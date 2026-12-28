import { useCallback, useMemo, useState } from 'react';
import { api } from '@/services/api';
import { invalidateCache } from '@/hooks/useContentsCache';
import { notifyContentsDeleted } from '@/utils/contentDeletionBus';
import {
  buildFileSourceMessage,
  buildMergeMessage,
  defaultTransferChoice,
  pickKeepBrief
} from '@/utils/duplicatePlan';
import type {
  DuplicateAdoptChoice,
  DuplicateAdoption,
  DuplicateFileSourcePreview,
  DuplicateMergePreview,
  DuplicatePair,
  DuplicateTransferChoice
} from '@/types/duplicates';

/** 整理の仕方。実体だけ寄せる（両方の作品レコードは残る）か、片方を完全に消すか */
export type DuplicateMode = 'link' | 'merge';

/**
 * 下見の結果。**どちらの操作を下見したか**を一緒に持つ。
 * 実行はこの `mode` に従うので「link を下見して merge が走る」が構造的に起きない。
 */
type PreviewState =
  | { mode: 'link'; data: DuplicateFileSourcePreview }
  | { mode: 'merge'; data: DuplicateMergePreview };

interface Params {
  pair: DuplicatePair;
  /** 実行が成功したときだけ呼ぶ（失敗時はエラーを見せたいので閉じない） */
  onDone: (message: string) => void;
}

/**
 * 重複ペアの比較モーダルの状態。
 *
 * 要点は `useTagRemapDialog` と同じ **「下見を通らないと実行できない」** こと。
 * undo が無いので、画面に出ている件数と実際に実行される内容がずれる状態を
 * 作ってはいけない。**下見の要求に効く入力（残す側 / 操作の種類）を触ったら
 * 下見を捨てる**。逆に、下見の結果から選ぶもの（項目の採用・進捗としおりの扱い）は
 * 下見の要求に影響しないので捨てない（捨てると選択肢そのものが消えて操作不能になる）。
 */
export function useDuplicateCompare({ pair, onDone }: Params) {
  const [keepId, setKeepId] = useState(() => pickKeepBrief(pair.a, pair.b).id);
  const [mode, setMode] = useState<DuplicateMode>('link');
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [progress, setProgress] = useState<DuplicateTransferChoice>(() =>
    defaultTransferChoice(pair)
  );
  const [bookmarks, setBookmarks] = useState<DuplicateTransferChoice>(() =>
    defaultTransferChoice(pair)
  );
  const [adopt, setAdopt] = useState<DuplicateAdoption>({});
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const keep = pair.a.id === keepId ? pair.a : pair.b;
  const drop = pair.a.id === keepId ? pair.b : pair.a;

  /** 下見の要求に効く入力を触ったら必ず通す */
  const invalidatePreview = useCallback(() => {
    setPreview(null);
    // 採用は下見が返した差分に対する選択なので、下見を捨てるなら一緒に捨てる
    setAdopt({});
    setError(null);
  }, []);

  const selectKeep = useCallback(
    (id: number) => {
      setKeepId(id);
      invalidatePreview();
    },
    [invalidatePreview]
  );

  const selectMode = useCallback(
    (next: DuplicateMode) => {
      setMode(next);
      invalidatePreview();
    },
    [invalidatePreview]
  );

  const chooseAdopt = useCallback((key: string, choice: DuplicateAdoptChoice) => {
    setAdopt((prev) => ({ ...prev, [key]: choice }));
  }, []);

  const runPreview = useCallback(async () => {
    setIsPreviewing(true);
    setError(null);
    try {
      // 通らない組み合わせも 200 + ok:false で返る。理由をそのまま見せる
      const next: PreviewState =
        mode === 'link'
          ? {
              mode: 'link',
              data: await api.previewDuplicateFileSource({
                borrowerId: drop.id,
                lenderId: keep.id
              })
            }
          : {
              mode: 'merge',
              data: await api.previewDuplicateMerge({ keepId: keep.id, dropId: drop.id })
            };
      setPreview(next);
      if (!next.data.ok) setError(next.data.message ?? 'この組み合わせでは整理できません');
    } catch (e) {
      setPreview(null);
      setError(e instanceof Error ? e.message : '下見に失敗しました');
    } finally {
      setIsPreviewing(false);
    }
  }, [mode, keep.id, drop.id]);

  /**
   * 実行が成功したあとの後片付け。
   *
   * 一覧はページごとにキャッシュを持つので、無効化しないと消した作品が
   * 戻ったときに残ったまま見える（リロードすると消えるのはキャッシュが捨てられるから）。
   * 実体を寄せただけの場合も、その作品はファイルを失って表示（サイズ・ファイル数）が
   * 変わるうえ、再生キューに残ると存在しないファイルを参照し続ける。
   *
   * 順序は useDeleteContent と同じで、**自分の再取得を先に、他ページの無効化を後に**。
   * 逆にすると呼び出し元ページで再取得が二重に走る。
   */
  const finish = useCallback(
    (message: string, permanent: boolean): void => {
      // 統合は作品の行を消す（完全削除）。実体の共有は行を残してファイルだけ寄せる
      notifyContentsDeleted([drop.id], { permanent });
      onDone(message);
      invalidateCache();
    },
    [drop.id, onDone]
  );

  const runApply = useCallback(async () => {
    // 下見を見ていない内容は実行しない（ボタンの disabled だけに頼らない）
    if (preview === null || !preview.data.ok) return;
    setIsApplying(true);
    setError(null);
    try {
      if (preview.mode === 'link') {
        const result = await api.applyDuplicateFileSource({
          borrowerId: drop.id,
          lenderId: keep.id,
          progress,
          bookmarks
        });
        finish(buildFileSourceMessage(keep.title, result), false);
      } else {
        const result = await api.applyDuplicateMerge({ keepId: keep.id, dropId: drop.id, adopt });
        finish(buildMergeMessage(keep.title, result), true);
      }
    } catch (e) {
      // 本実行は 409 が日本語で返る。そのまま見せる
      setError(e instanceof Error ? e.message : '整理の実行に失敗しました');
    } finally {
      // 戻し忘れるとボタンが永久に disabled になるので必ず finally で戻す
      setIsApplying(false);
      setIsConfirmOpen(false);
    }
  }, [preview, keep.id, keep.title, drop.id, progress, bookmarks, adopt, finish]);

  const busy = isPreviewing || isApplying;
  const linkPreview = preview?.mode === 'link' ? preview.data : null;
  const mergePreview = preview?.mode === 'merge' ? preview.data : null;

  return {
    keep,
    drop,
    keepId,
    selectKeep,
    mode,
    selectMode,
    progress,
    setProgress,
    bookmarks,
    setBookmarks,
    adopt,
    chooseAdopt,
    linkPreview,
    mergePreview,
    /** 下見を見るまで実行させない。ok:false の下見も実行させない */
    canApply: preview !== null && preview.data.ok && !busy,
    canPreview: !busy,
    isPreviewing,
    isApplying,
    busy,
    runPreview,
    runApply,
    isConfirmOpen,
    openConfirm: useCallback(() => setIsConfirmOpen(true), []),
    closeConfirm: useCallback(() => setIsConfirmOpen(false), []),
    error,
    clearError: useCallback(() => setError(null), []),
    /** 確認ダイアログに出す影響量。下見の件数からしか作らない */
    impact: useMemo(
      () => buildImpact({ linkPreview, mergePreview, progress, bookmarks }),
      [linkPreview, mergePreview, progress, bookmarks]
    )
  };
}

/** 確認ダイアログ用に「何がどれだけ消える / 移る」を 1 本の配列にする */
function buildImpact(args: {
  linkPreview: DuplicateFileSourcePreview | null;
  mergePreview: DuplicateMergePreview | null;
  progress: DuplicateTransferChoice;
  bookmarks: DuplicateTransferChoice;
}): string[] {
  const { linkPreview, mergePreview, progress, bookmarks } = args;
  if (linkPreview !== null) {
    const move = (n: number, name: string, choice: DuplicateTransferChoice) =>
      `${name} ${n} 件を${choice === 'transfer' ? '引き継ぎ' : '削除'}`;
    return [
      `ファイル ${linkPreview.fileCount} 件を削除`,
      move(linkPreview.progressCount, '進捗', progress),
      move(linkPreview.bookmarkCount, 'ブックマーク', bookmarks),
      `注釈 ${linkPreview.annotationCount} 件を削除`
    ];
  }
  if (mergePreview === null) return [];
  const c = mergePreview.counts;
  return [
    `ファイル ${c.files} 件を削除`,
    `購入記録 ${c.priceRecords} 件を引き継ぎ`,
    `ブックマーク ${c.bookmarks} 件 / 進捗 ${c.progress} 件を引き継ぎ`,
    `閲覧履歴 ${c.viewSessions} 件を引き継ぎ`,
    `マイリスト ${c.listItems} 件 / 記事 ${c.articles} 件を引き継ぎ`,
    `注釈 ${c.annotations} 件を削除`
  ];
}
