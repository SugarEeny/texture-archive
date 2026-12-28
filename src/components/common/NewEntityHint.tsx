import { cn } from '../../lib/utils';

interface Props {
  /** 入力された名前がまだ DB に無く、保存時に作られるとき true */
  show: boolean;
}

/**
 * 「この名前は新規作成になる」ことを伝えるラベル（docs/design_system.md §1.4）。
 *
 * **色は `--success`。** 「保存すると新しいものが増える」は完了・受入の系統で、
 * 警告（`--warning`）でもアクセント（`--primary`）でもない。
 *
 * **false でも要素は残す。** `invisible` で場所だけ確保しないと、入力するたびに
 * ラベル行の高さが変わって下のフォームが跳ねる。この仕掛けごと共有したいので、
 * クラス定数ではなく部品にしてある（判定は呼び出し側が持つ）。
 *
 * これを作るまで、同一の span が5箇所に直書きされていた
 * （買い切りのレーベル・シリーズ / サブスクの作者・プラン / SNS の作者）。
 * 判定ロジックは共有しない — 何をもって「新規」とするかは欄ごとに違う
 * （SeriesSelectField は候補一覧との大小区別つき完全一致、など）。
 */
export function NewEntityHint({ show }: Props) {
  return (
    <span
      data-testid='new-entity-hint'
      className={cn('ml-1.5 text-xs font-medium text-success', !show && 'invisible')}
    >
      (新規作成)
    </span>
  );
}
