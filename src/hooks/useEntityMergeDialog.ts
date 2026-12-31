import { useCallback, useMemo, useState } from 'react';
import type { EntityMergeBody, EntityMergeKind, EntityMergePreview } from '@/services/api';
// EntityMergeKeepName は entityMergeApi.ts が re-export していないため、他の型と同じ
// 境界を跨ぐ import 規約（写さず import する）に従いサーバ側から直接引く
import type { EntityMergeKeepName } from '../../server/helpers/entityMerge/types';
import {
  isSameMergeName,
  rankMergeCandidates,
  type MergeCandidateEntity
} from '@/utils/entityMerge';

interface Params {
  kind: EntityMergeKind;
  /** 統合ボタンを押した行（消える側になる想定）。自分自身は相手候補から除く */
  from: MergeCandidateEntity;
  /** 相手候補の全件。呼び出し側が With Usage 型から正規化して渡す（series は title → name） */
  candidates: MergeCandidateEntity[];
  /** はじめに選んでおく相手。最初の描画の値だけを使う */
  initialToId?: number;
  onPreview: (body: EntityMergeBody) => Promise<EntityMergePreview>;
  onApply: (body: EntityMergeBody) => Promise<EntityMergePreview>;
  /** 実行が成功したときだけ呼ぶ（失敗時はエラーを見せたいので閉じない） */
  onDone: () => void;
}

/**
 * クリエイター・出版社（サークル）・シリーズの統合ダイアログの状態。
 *
 * 要点は `useTagRemapDialog` と同じ **「下見を通らないと実行できない」** こと。
 * undo が無いので、画面に出ている件数と実際に実行される内容がずれる状態を
 * 作ってはいけない。**相手（toId）や名前の選択（keepName）を変えたら下見を捨てる**。
 * 逆に検索文字列は下見の要求に影響しないので、変えても下見・選択中の相手は保持する
 * （候補が絞られて選択中の相手が一覧から消えても、選択そのものは消さない）。
 */
export function useEntityMergeDialog({
  kind,
  from,
  candidates,
  initialToId,
  onPreview,
  onApply,
  onDone
}: Params) {
  const [searchText, setSearchText] = useState('');
  const [selectedToId, setSelectedToId] = useState<number | null>(initialToId ?? null);
  const [keepName, setKeepNameState] = useState<EntityMergeKeepName>('to');
  const [preview, setPreview] = useState<EntityMergePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);

  /** 下見の要求に効く入力を触ったら必ず通す。画面の件数と実行内容のずれを構造的に防ぐ */
  const invalidatePreview = useCallback(() => {
    setPreview(null);
    setError(null);
  }, []);

  const selectTarget = useCallback(
    (toId: number) => {
      setSelectedToId(toId);
      // 相手が変われば「どちらの名前を正にするか」の選択も既定へ戻す
      // （前の相手向けに選んだ 'from' を新しい相手に引き継ぐと意図しない改名になる）
      setKeepNameState('to');
      invalidatePreview();
    },
    [invalidatePreview]
  );

  const setKeepName = useCallback(
    (next: EntityMergeKeepName) => {
      setKeepNameState(next);
      invalidatePreview();
    },
    [invalidatePreview]
  );

  const rankedCandidates = useMemo(
    () => rankMergeCandidates(candidates, searchText, from.id),
    [candidates, searchText, from.id]
  );

  // 検索で絞られて一覧から消えても選択自体は保持するため、全候補（絞り込み前）から引く
  const selectedCandidate = useMemo(
    () => candidates.find((c) => c.id === selectedToId) ?? null,
    [candidates, selectedToId]
  );

  const showNameChoice =
    selectedCandidate !== null && !isSameMergeName(from.name, selectedCandidate.name);

  const isBusy = isPreviewing || isApplying;
  const canPreview = selectedToId !== null && !isBusy;
  const canApply = preview !== null && !isBusy;

  const runPreview = useCallback(async () => {
    if (selectedToId === null) return;
    setIsPreviewing(true);
    setError(null);
    try {
      setPreview(await onPreview({ fromId: from.id, toId: selectedToId, keepName }));
    } catch (e) {
      // 400 / 404 / 409 は日本語の文言で返ってくるのでそのまま見せる
      setPreview(null);
      setError(e instanceof Error ? e.message : '統合の下見に失敗しました');
    } finally {
      setIsPreviewing(false);
    }
  }, [selectedToId, keepName, from.id, onPreview]);

  const runApply = useCallback(async () => {
    // 下見を見ていない指定は実行しない（ボタンの disabled だけに頼らない）
    if (selectedToId === null || preview === null) return;
    setIsApplying(true);
    setError(null);
    try {
      await onApply({ fromId: from.id, toId: selectedToId, keepName });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : '統合に失敗しました');
    } finally {
      setIsApplying(false);
    }
  }, [selectedToId, preview, keepName, from.id, onApply, onDone]);

  return {
    kind,
    searchText,
    setSearchText,
    rankedCandidates,
    selectedToId,
    selectedCandidate,
    selectTarget,
    keepName,
    setKeepName,
    showNameChoice,
    preview,
    error,
    isPreviewing,
    isApplying,
    isBusy,
    canPreview,
    canApply,
    runPreview,
    runApply
  };
}
