import type { MasterCsvKindId } from '@/types/masterCsv';

/**
 * 種目ごとの表示。**サーバーの `MASTER_CSV_KIND_IDS` と id で 1:1 に対応させる**
 * （`exportItems.ts` × `exportKinds.ts` と同じ流儀）。
 * `Record<MasterCsvKindId, ...>` なので、サーバーに id を足すとここが埋まるまで型が通らない。
 */
export interface MasterCsvView {
  label: string;
  description: string;
  /** ダイアログに出す注意書き。undo が無い操作なので、失われるものを先に伝える */
  notes: string[];
}

const SHARED_NOTES = [
  'CSV に載せた行は、載っている列の値で上書きされます（空欄 = 消す）。列ごと消せばその項目は変わりません。',
  'id が空の行は新しく作ります。同じものが登録済みなら、その行だけスキップします（内容は反映しません）。',
  '保存は必ず「CSV UTF-8（コンマ区切り）」で。ANSI / Shift_JIS は読み込めません。',
  'Excel は 007 や 2024-1、先頭が = の値を勝手に変換します。全列を文字列として開いてください。'
];

export const MASTER_CSV_VIEWS: Record<MasterCsvKindId, MasterCsvView> = {
  tags: {
    label: 'タグ',
    description: 'タグ名・カテゴリー・別名・親タグをまとめて編集します。',
    notes: [
      ...SHARED_NOTES,
      'CSV から行を消してもタグは削除されません。削除はこの画面の削除ボタンで行ってください。',
      'parent_titles / primary_parent_title / usage_count は表示専用です。親を変えるには parent_ids を編集してください。',
      '新しい行（id が空）の親には既存タグしか指定できません。階層ごと新設する場合は 2 回に分けて取り込んでください。'
    ]
  },
  'tag-categories': {
    label: 'タグカテゴリー',
    description: 'カテゴリー名と、括弧の中に来たら分ける設定をまとめて編集します。',
    notes: [
      ...SHARED_NOTES,
      'CSV から行を消してもカテゴリーは削除されません。',
      'auto_split は、括弧の中に来たらキャラと分けて付けるカテゴリーに true と書きます。',
      'tag_count は表示専用です。',
      'カテゴリー名を変えたら、タグの CSV は書き出し直してください（タグ側は名前で参照しています）。'
    ]
  }
};
