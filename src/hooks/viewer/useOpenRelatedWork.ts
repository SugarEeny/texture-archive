/**
 * 責務: ビューアーの「関連作品」メニューから所持の相手を開く。**履歴に積む**ので、
 *       「戻る」で元の作品の元の位置へ戻れる（読了画面からの遷移は置き換え = relatedWorkTarget）。
 * 利用元: ViewerRelationMenu
 * 依存: react-router の useNavigate / window.history / relatedWorks.canOpenInViewer
 * 注意:
 *   - 戻り先の位置は、積む直前に今の履歴エントリの URL へ書く。navigate(replace) を使わず
 *     history.replaceState に今の state を渡すのは、react-router の idx / key と
 *     useViewerExitGuard の番兵印（__viewerExitGuard）を落とさないため。react-router は
 *     POP のとき window.location を読み直すので、戻ったときは書いた URL で開く。
 *   - 画像は ?page を useSyncPageQuery が常に写しているので、何も渡さなくてよい。
 */
import { useNavigate } from 'react-router-dom';
import type { RelationWork } from '../../types/contentRelation';
import { canOpenInViewer } from '../../utils/relatedWorks';
import { buildViewerUrl } from '../../utils/viewerUrl';

/** 戻り先の URL に書くクエリ。null の項目は消す */
export type ReturnQuery = Record<string, string | null>;

/** 今の位置を控える。URL で表せるものはクエリを返し、そうでなければ自分で覚えて何も返さない */
export type SaveReturnPosition = () => ReturnQuery | void;

function writeReturnQuery(query: ReturnQuery) {
  const url = new URL(window.location.href);
  for (const [name, value] of Object.entries(query)) {
    if (value === null) url.searchParams.delete(name);
    else url.searchParams.set(name, value);
  }
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
}

export function useOpenRelatedWork(saveReturnPosition?: SaveReturnPosition) {
  const navigate = useNavigate();
  return (work: RelationWork) => {
    const query = saveReturnPosition?.();
    if (query) writeReturnQuery(query);
    navigate(canOpenInViewer(work) ? buildViewerUrl(work.id) : `/contents/${work.id}`);
  };
}
