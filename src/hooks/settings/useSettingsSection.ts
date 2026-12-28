/**
 * 責務: 設定画面で開いている項目を URL（`/settings?section=<項目>`）に持つ。
 * 利用元: SettingsPage
 * 依存: react-router-dom
 * 注意: 一覧 → 項目だけを履歴に積み、項目 → 項目は置き換える。スマホの「戻る」が必ず一覧に戻り、
 *       PC で項目を次々に押しても戻るを何度も押さずに済む。
 */
import { useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

const PATH = '/settings';

function cameFromList(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'fromSettingsList' in state;
}

export function useSettingsSection() {
  const [params] = useSearchParams();
  // key は開くたびに変わる（同じ項目をもう一度押したときも）
  const { state, key: visitKey } = useLocation();
  const navigate = useNavigate();
  const sectionId = params.get('section');

  const openSection = useCallback(
    (id: string) => {
      const to = `${PATH}?section=${encodeURIComponent(id)}`;
      if (sectionId === null) navigate(to, { state: { fromSettingsList: true } });
      else navigate(to, { replace: true, state });
    },
    [navigate, sectionId, state]
  );

  const backToList = useCallback(() => {
    if (cameFromList(state)) navigate(-1);
    else navigate(PATH, { replace: true });
  }, [navigate, state]);

  return { sectionId, visitKey, openSection, backToList };
}
