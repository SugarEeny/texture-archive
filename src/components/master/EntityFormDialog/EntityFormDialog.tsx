import { useState } from 'react';
import type { ReactNode } from 'react';
import { UnifiedModal } from '@/components/UnifiedModal';
import { MasterDialogFooter } from '@/components/master/MasterDialogFooter/MasterDialogFooter';
import type { MasterDialogActions } from '@/components/master/MasterDialogFooter/types';
import { logger } from '@/utils/logger';
import { useFieldsState } from './useFieldsState';
import type { FormState } from './useFieldsState';
import { EntityFormFields } from './EntityFormFields';
import type { FieldDef, FieldRow } from './fields';

interface Props<TSubmit> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  fields: ReadonlyArray<FieldDef>;
  initialValues?: Record<string, unknown>;
  mapToSubmit: (state: FormState) => TSubmit;
  onSubmit: (data: TSubmit) => Promise<void>;
  /**
   * 保存・キャンセル以外の操作（削除 / 「⋯」メニュー）と、その失敗理由。ラベル・可否・実行は
   * ページが決め、表示はフッター部品が担う。`error`（保存の失敗）とは別のスロットで統合しない
   */
  actions?: MasterDialogActions;
  /**
   * フィールド群の直後・フッターの手前に**行いっぱい**で差し込む本文スロット。
   *
   * FieldDef DSL の値は `FieldValue = string | number | null` なので、リンク行の
   * 一覧やドメインのチップのような「配列を持つ入力」は宣言できない。そういう UI は
   * ここへ自前のパネルとして差し込む。
   */
  bodyExtra?: () => ReactNode;
  /**
   * `field.key` のフィールドの**直後**に行いっぱいで差し込むスロット。
   *
   * `bodyExtra` は全フィールドの後ろにしか置けないので、「名前 / 識別 / 別名 / アイコン」の
   * ように DSL で書けない入力をフィールドの間へ挟みたいときに使う。dirty / 妥当性の合流は
   * `bodyExtra` と同じく `extraDirty` / `extraValid` で行う。
   */
  slotsAfter?: Partial<Record<string, () => ReactNode>>;
  /**
   * `field.key` のフィールドの**右隣**（欄の列が狭いときは直下）に差し込むスロット。`slotsAfter` と対。
   * 該当フィールドとスロットを 1 つの grid で包む（`@lg` 以上で `200px | 残り` の 2 列）。
   * 欄の列に `@container` を持つので、幅はダイアログ全体でなく欄の列で決まる。
   * フィールドが隠れている（`visibleWhen` が false）間はスロットも描かない。
   */
  slotsBeside?: Partial<Record<string, () => ReactNode>>;
  /**
   * カードの幅。`default`（max-w-sm）か `wide`（max-w-2xl・中身が視口より高ければカード自身が縦スクロール）。
   * 他のマスタを広げるときは `size='wide'` を足すだけでよい。任意の className は受けない。
   */
  size?: 'default' | 'wide';
  /**
   * 欄を横に並べる行。`keys` の欄のうち表示中のものを、最初のメンバーの位置に 1 つの grid
   * （`data-field-row`）で描く。渡さなければ全欄が 1 欄ずつ縦に並ぶ（従来どおり）。
   * 行のメンバーの `slotsAfter` は行の直後に出す。**行のメンバーに `slotsBeside` は付けない**（無視される）。
   */
  rows?: ReadonlyArray<FieldRow>;
  /**
   * `bodyExtra` に差し込んだパネル側が「未保存の変更を持っている」か。
   * フィールドの dirty 判定に OR で合流するので、フィールドが未変更でも保存できる。
   */
  extraDirty?: boolean;
  /**
   * `bodyExtra` に差し込んだパネル側の入力が妥当か（既定 true）。
   * false のあいだは保存を止める（URL が不正、など）。
   */
  extraValid?: boolean;
  /**
   * 送信が失敗した理由。フィールドの下・ボタンの上に**行いっぱい**で出す。
   *
   * フッターのボタンと同じ行に置いてはいけない — 「同じ対象で期間が重複する契約があります
   * （2026-01-15 〜 継続中）」のような長い文が細い列へ潰れて4行に折れる（実機で確認）。
   */
  error?: string | null;
}

// 選択肢を閉じるため className は受けない。wide は UnifiedModal の視口（高さ固定の flex）に
// 対して max-h-full が効くので、はみ出す中身はカード自身がスクロールする
const CARD_CLASS = {
  default: 'max-w-sm w-full p-6',
  wide: 'w-full max-w-2xl max-h-full overflow-y-auto p-6'
} as const;

export function EntityFormDialog<TSubmit>({
  open,
  onOpenChange,
  title,
  fields,
  initialValues,
  mapToSubmit,
  onSubmit,
  actions,
  bodyExtra,
  slotsAfter,
  slotsBeside,
  rows,
  size = 'default',
  extraDirty = false,
  extraValid = true,
  error
}: Props<TSubmit>) {
  const state = useFieldsState(fields, initialValues);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const close = () => onOpenChange(false);

  async function handleSubmit() {
    if (!state.isValid || !extraValid) return;
    setIsSubmitting(true);
    try {
      await onSubmit(mapToSubmit({ values: state.values, icons: state.iconValues }));
      state.reset();
    } catch (e) {
      // 失敗の表示は onSubmit 側の責務。ここで投げ直すと onClick の unhandled rejection になる。
      // reset を飛ばすことで入力は残り、利用者は直して押し直せる
      logger.error('EntityFormDialog', '保存に失敗しました', e, { title });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <UnifiedModal
      closeOnBrowserBack
      open={open}
      onOpenChange={onOpenChange}
      className={CARD_CLASS[size]}
    >
      <h2 className='text-lg font-semibold mb-4'>{title}</h2>
      <div className='@container flex flex-col gap-4'>
        <EntityFormFields
          fields={fields}
          state={state}
          initialValues={initialValues}
          slotsAfter={slotsAfter}
          slotsBeside={slotsBeside}
          rows={rows}
        />
        {bodyExtra?.()}
        {error && (
          <p role='alert' className='mt-1 text-xs text-destructive'>
            {error}
          </p>
        )}
        <MasterDialogFooter
          onCancel={close}
          onSave={handleSubmit}
          saveDisabled={
            !state.isValid || !extraValid || !(state.hasChanges || extraDirty) || isSubmitting
          }
          actions={actions}
        />
      </div>
    </UnifiedModal>
  );
}
