/**
 * 受け皿の読みを Publisher.nameReading へ埋めるかの判定（純関数。`docs/inbox-extension.md` §21）。
 * 空のときだけ埋め、前に埋めた値と同じなら人が消していても埋め直さない。
 *
 * - none: 受け皿に読みが無い
 * - kept: 触らない（既に値がある / 前に埋めた値と同じ）
 * - write: 空のときだけ書く（実際の書き込みは条件付き更新で原子的に行う）
 */
export type ReadingFillPlan = 'none' | 'kept' | 'write';

export function planReadingFill(input: {
  /** 受け皿の読み。無ければ null */
  incoming: string | null;
  /** Publisher.nameReading の今の値 */
  current: string | null;
  /** 反映先が今回の Publisher のときだけ、前に埋めた読み。違えば null */
  remembered: string | null;
}): ReadingFillPlan {
  const { incoming, current, remembered } = input;
  if (incoming === null) return 'none';
  if (incoming === remembered) return 'kept';
  if (current !== null && current !== '') return 'kept';
  return 'write';
}
