import { useMemo, useState } from 'react';
import type { TagCategory, TagSuggestion } from '../../../services/api';
import { findCostumeCategory } from '../../../utils/tagSplit';
import {
  buildTagNameIndex,
  planSplits,
  toSplitRequest,
  type NewTagOptions
} from '../../../utils/tagInbox/tagSplitPlan';

interface Params {
  names: readonly string[];
  bulk: boolean;
  tags: readonly TagSuggestion[];
  categories: readonly TagCategory[];
}

const NO_OPTIONS: NewTagOptions = { categoryId: null, adult: false };
const NO_NAMES: readonly string[] = [];
const CHOOSE_CATEGORY =
  '括弧の中から新しく作るタグの分類を、「キャラと分けて付ける」が あり のカテゴリーにしてください';

/**
 * 未登録のタグを「分ける」ときの選びかけ。分ける先は括弧の外と中で決まっていて、選ぶのは
 * 新しく作るタグの分類と成人向けだけ（別名を付けないので、ほかの分け方は次に届いたとき再現できない）。
 */
export function useTagSplit({ names, bulk, tags, categories }: Params) {
  const index = useMemo(() => buildTagNameIndex(tags), [tags]);
  const autoSplitIds = useMemo(
    () => new Set(categories.filter((c) => c.autoSplit).map((c) => c.id)),
    [categories]
  );
  const [baseOptions, setBaseOptions] = useState(NO_OPTIONS);
  /** null は、まだ触っていない（分類の初期値は、カテゴリーが届いてから決まる） */
  const [chosenInner, setInnerOptions] = useState<NewTagOptions | null>(null);
  // 括弧の中が衣装なら確かめるだけで済むようにする。まとめたときは作品名なども混ざるので決めない
  const innerOptions = useMemo<NewTagOptions>(() => {
    if (chosenInner) return chosenInner;
    if (bulk) return NO_OPTIONS;
    return { ...NO_OPTIONS, categoryId: findCostumeCategory(categories)?.id ?? null };
  }, [chosenInner, categories, bulk]);

  const plan = useMemo(() => planSplits(names, index, autoSplitIds), [names, index, autoSplitIds]);
  const needsCategory = plan.newInner.length > 0 && !autoSplitIds.has(innerOptions.categoryId ?? 0);
  const request = useMemo(
    () =>
      plan.rows.length > 0 && !needsCategory
        ? toSplitRequest(plan, baseOptions, innerOptions)
        : null,
    [plan, needsCategory, baseOptions, innerOptions]
  );
  /** 分けると作品にタグが付く表記。新しく作るタグの名前そのものも、採録に届いていれば付く */
  const affectedNames = useMemo(
    () =>
      request ? [...request.splits, ...request.newTags].map(({ name }) => name) : [...NO_NAMES],
    [request]
  );
  // まとめたときの分けられないものは、件数で出す
  const skippedReason = bulk ? null : (plan.skipped[0]?.reason ?? null);

  return {
    plan,
    baseOptions,
    setBaseOptions,
    innerOptions,
    setInnerOptions,
    request,
    affectedNames,
    /** 今は送れない理由。送れるときと、まとめて選んで 1 つも分けられないときは null */
    problem: needsCategory ? CHOOSE_CATEGORY : skippedReason,
    /** キャラが登録済みで、確かめるだけでよい */
    isReady: request !== null && plan.newBase.length === 0
  };
}

export type TagSplitApi = ReturnType<typeof useTagSplit>;
