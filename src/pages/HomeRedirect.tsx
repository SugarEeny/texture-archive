import { Navigate } from 'react-router-dom';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { useDashboards, useDashboardsLoadFailed } from '../utils/dashboardsStore';
import { useHomeSetting, useHomeSettingLoadFailed } from '../utils/homeSettingStore';
import { resolveHomePath } from '../utils/homeTarget';

/**
 * `/`（アプリの入口）。ユーザーが選んだホームの表示先へ送るだけのページ。
 *
 * **揃うまで飛ばさない**のが要点。設定を待たずに既定で飛ばすと「一瞬 /contents が見えてから
 * ダッシュボードへ戻る」形になり、履歴にも余計な行き先が積まれる。
 * 消えたダッシュボードへのフォールバックは resolveHomePath が担う（サーバーは存在を検証しない）。
 *
 * **ただし待ち続けはしない**。どちらのストアも取得に失敗すると値が null のままで再取得も
 * 走らないため、失敗を見ずに待つとアプリの入口がリロードするまで固まる（`/` が静的な
 * Navigate だった頃には無かった失敗モード）。失敗したら作品一覧へ倒す —
 * `/contents` はこれらのストアに依存しないので、通信が落ちていても必ず開ける。
 *
 * **1回ぶんの取りこぼしは残る**: 失敗の記録が降りるのは取り直しの開始時＝描画より後
 * （effect）なので、失敗の直後にもう一度 `/` を開くと**1回だけ余計に `/contents` へ飛ぶ**。
 * その訪問がマウント時に取り直しを始めるため、その次からは正しい行き先へ戻る。
 * 消すには描画中に取り直しを起こす必要があり、そちらの方が壊れやすいので採らない。
 */
export default function HomeRedirect() {
  const dashboards = useDashboards();
  const setting = useHomeSetting();
  // `||` で束ねるとフックの呼び出しが短絡して順序が崩れるので、必ず別々に呼ぶ
  const dashboardsFailed = useDashboardsLoadFailed();
  const settingFailed = useHomeSettingLoadFailed();

  if (dashboardsFailed || settingFailed) return <Navigate to='/contents' replace />;

  if (dashboards === null || setting === null) {
    return (
      <div
        role='status'
        aria-label='読み込み中'
        className='flex h-full items-center justify-center py-24'
      >
        <BrandSpinner size={32} className='text-muted-foreground' />
      </div>
    );
  }

  return <Navigate to={resolveHomePath(setting, dashboards)} replace />;
}
