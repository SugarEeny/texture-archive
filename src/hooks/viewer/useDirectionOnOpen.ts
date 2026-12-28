/**
 * 責務: 作品を開いた時（作品 id が切り替わった時）に表示方向を有効ポリシーで決め直し、
 *       ユーザー設定と作品の値が食い違うときの「帯の提案」と「閉じるまでの一時ポリシー」を持つ
 * 利用元: useViewerOrchestrator
 * 依存: directionOnOpen（純関数: DB > cbz の解決と、ポリシー別の決定）/ types/viewer
 * 注意: 作品ごとに一度だけ決める（ユーザーがビューア内で方向を変えた後に上書きし返さない）。
 *       作品の値は DB（即時）> cbz（非同期）なので、DB が null の間は cbz の取得完了を待つ。
 *       ビューアはバリアント / 読了後の遷移で閉じずに別作品へ移るため、切替のたびに決め直す
 *       （前の作品で「今回だけ」を選んでいてもユーザー設定へ戻る）。
 *       一時ポリシー（acceptForSession）はこのフックの state で、ビューアを閉じると消える。
 *       ユーザー設定（UserSetting）へ書くのは acceptAlways の persistPolicy だけ。
 */
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ViewerDirection } from '../../types/viewer';
import {
  resolveContentDirection,
  decideDirectionOnOpen,
  type ContentDirection,
  type DirectionSource
} from './directionOnOpen';

export type DirectionSuggestion = { contentId: number; direction: ContentDirection };

interface Params {
  contentId: number;
  /** 作品の綴じ方向（Content.readingDirection） */
  dbDirection: ContentDirection | null | undefined;
  /** cbz 同梱 ComicInfo の綴じ方向（'rtl' しか出ない） */
  cbzDirection: 'rtl' | null;
  /** cbz の取得が終わったか（DB が null の時だけ待つ） */
  cbzLoaded: boolean;
  /** ユーザー設定の表示方向（surface 別） */
  userDirection: ViewerDirection;
  /** 保存済みの優先ポリシー（省略 = 'user' は呼び出し側で解決する） */
  savedPolicy: DirectionSource;
  onApply: (direction: ViewerDirection) => void;
  /** 「常に作品を優先」でユーザー設定へ書く */
  persistPolicy: (policy: DirectionSource) => void;
}

export function useDirectionOnOpen({
  contentId,
  dbDirection,
  cbzDirection,
  cbzLoaded,
  userDirection,
  savedPolicy,
  onApply,
  persistPolicy
}: Params) {
  const [sessionPolicy, setSessionPolicy] = useState<DirectionSource | null>(null);
  /** 帯を受け入れた / 閉じた作品 id。提案は state に持たず、決定結果とこれから導出する */
  const [handledFor, setHandledFor] = useState<number | null>(null);
  const appliedForRef = useRef<number | null>(null);

  // onApply の参照が毎レンダー変わっても適用回数に影響させない
  const apply = useEffectEvent((direction: ViewerDirection) => onApply(direction));

  const contentDirection = resolveContentDirection(dbDirection, cbzDirection);
  const policy = sessionPolicy ?? savedPolicy;
  // DB が未設定なら cbz の取得完了まで決めない（決める前に方向を動かすと二度動いて見える）
  const ready = contentDirection !== null || cbzLoaded;
  const decided = ready ? decideDirectionOnOpen({ policy, userDirection, contentDirection }) : null;
  const direction = decided?.direction ?? null;

  useEffect(() => {
    if (direction === null || appliedForRef.current === contentId) return;
    appliedForRef.current = contentId;
    apply(direction);
  }, [contentId, direction]);

  const suggestion: DirectionSuggestion | null =
    decided?.suggestion && handledFor !== contentId
      ? { contentId, direction: decided.suggestion }
      : null;

  // 帯の操作はイベントハンドラから呼ばれる（effect event ではなく通常のクロージャでよい）
  const acceptOnce = () => {
    if (suggestion) onApply(suggestion.direction);
    setHandledFor(contentId);
  };
  const acceptForSession = () => {
    setSessionPolicy('content');
    acceptOnce();
  };
  const acceptAlways = () => {
    persistPolicy('content');
    acceptOnce();
  };
  const dismiss = () => setHandledFor(contentId);

  return { suggestion, acceptOnce, acceptForSession, acceptAlways, dismiss };
}
