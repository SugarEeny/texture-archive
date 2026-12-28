import { useState, useEffect } from 'react';
import { api, SubscriptionPlan } from '../services/api';
import { logger } from '../utils/logger';

export interface SubscriptionPlansForAuthor {
  plans: SubscriptionPlan[];
  /**
   * 取得に**成功した**か。失敗時も空配列へ縮退するため、`plans.length === 0` では
   * 「プランが1件も無い」と「取れなかった」を区別できない。
   * 「この名前は新規か」のような**全件を知っている前提の判定**はこのフラグで守ること。
   * 作者を切り替えた瞬間もいったん false に戻す（前の作者の一覧で判定させない）。
   */
  loaded: boolean;
}

const EMPTY_PLANS: SubscriptionPlan[] = [];

/**
 * 作者に紐づくサブスクプラン一覧を取得する。
 *
 * 同名別人が実データに存在するため、id が確定しているときは **必ず id で引く**
 * （名前で引くと別人のプランが出る）。名前は id を持たないとき（手入力途中 /
 * 候補から選んでいない）のフォールバック。
 *
 * `authorId` を依存に含めるのが要点。抜けると「作者を選び直してもプランが古いまま」になる。
 */
export function useSubscriptionPlansForAuthor(
  authorId: number | null | undefined,
  authorName: string
): SubscriptionPlansForAuthor {
  const [state, setState] = useState<SubscriptionPlansForAuthor>({
    plans: EMPTY_PLANS,
    loaded: false
  });

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 作者切替時に前の一覧で判定させない
    setState({ plans: EMPTY_PLANS, loaded: false });
    // 廃止済みも含めて引く。候補一覧と「既存か」の判定を同じ母集団にしないと、
    // 廃止済みの名前が候補から消えているせいで「(新規作成)」と出るのに、
    // サーバの find-or-create は廃止済みの行を返す、という食い違いが起きる
    const query = {
      ...(authorId != null ? { authorId } : authorName ? { authorName } : {}),
      includeArchived: true
    };
    api
      .getSubscriptionPlans(query)
      .then((data) => {
        // 作者を素早く切り替えたとき、古いレスポンスで上書きしない
        if (!cancelled) setState({ plans: data, loaded: true });
      })
      .catch((err) => {
        // 候補は補助情報なのでフォームは開けるままにする。ただし loaded は立てない
        logger.warn('useSubscriptionPlansForAuthor', 'プラン一覧の取得に失敗しました', { err });
      });
    return () => {
      cancelled = true;
    };
  }, [authorId, authorName]);

  return state;
}
