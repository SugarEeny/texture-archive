// 追加 / 編集フォーム 5 種（Main*Form / VariantForm / EditFormCard）の Card クラス。
// PC は従来どおり。シェル(@container/shell)が 700px 未満では面を敷かず、左右 16px の 1 本にする。

export const FORM_CARD =
  'p-0 border-0 gap-0 rounded-none @container @max-[700px]/shell:bg-transparent';

export const FORM_CARD_CONTENT = 'space-y-0 divide-y divide-border z-0 @max-[700px]/shell:px-4';
