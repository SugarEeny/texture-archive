import { useCallback, useMemo } from 'react';
import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { useDashboards, useDashboardsLoadFailed } from '../../utils/dashboardsStore';
import {
  useHomeSetting,
  useHomeSettingLoadFailed,
  saveHomeSetting
} from '../../utils/homeSettingStore';
import { resolveHomePath } from '../../utils/homeTarget';
import type { HomeSetting } from '../../types/homeSetting';

const CONTENTS_VALUE = '/contents';

/**
 * `/`（アプリの入口）の行き先を選ぶ。**選択肢の値には行き先のパスをそのまま使う**ので、
 * 現在の選択は `resolveHomePath` の結果と突き合わせるだけで求まる
 * （= 実際に着地する場所と選択表示が構造的にずれない）。
 *
 * 他人の公開ダッシュボードは選ばせない。消されたり非公開に戻されたりすると行き止まりになるため。
 */
export function HomeTargetField() {
  const dashboards = useDashboards();
  const setting = useHomeSetting();
  // `||` で束ねるとフックの呼び出しが短絡して順序が崩れるので、必ず別々に呼ぶ
  const dashboardsFailed = useDashboardsLoadFailed();
  const settingFailed = useHomeSettingLoadFailed();

  const { options, settingByValue } = useMemo(() => {
    const own = dashboards?.filter((d) => d.isOwner) ?? [];
    const byValue = new Map<string, HomeSetting>([[CONTENTS_VALUE, { kind: 'contents' }]]);
    for (const d of own) {
      byValue.set(`/dashboard/${d.id}`, { kind: 'dashboard', dashboardId: d.id });
    }
    return {
      options: [
        { value: CONTENTS_VALUE, label: 'すべての作品' },
        ...own.map((d) => ({ value: `/dashboard/${d.id}`, label: d.name }))
      ],
      settingByValue: byValue
    };
  }, [dashboards]);

  const handleChange = useCallback(
    (value: string) => {
      const next = settingByValue.get(value);
      if (next) void saveHomeSetting(next);
    },
    [settingByValue]
  );

  // 取得できなかったことは言い切る。「読み込み中...」のまま置くと、いつまでも
  // 待たされているのか設定を触れないのかが利用者に区別できない
  if (dashboardsFailed || settingFailed) {
    return <p className='text-sm text-destructive'>ホームの表示先を読み込めませんでした</p>;
  }

  // 未取得のまま既定値で描くと、保存済みの選択と違う行が一瞬チェックされて見える
  if (dashboards === null || setting === null) {
    return <p className='text-sm text-muted-foreground'>読み込み中...</p>;
  }

  return (
    <ChoiceCardGroup
      label='ホームの表示先'
      value={resolveHomePath(setting, dashboards)}
      onChange={handleChange}
      options={options}
      description={
        options.length === 1
          ? 'ダッシュボードがありません（サイドバーから作成できます）'
          : '端末を変えても同じです'
      }
    />
  );
}
