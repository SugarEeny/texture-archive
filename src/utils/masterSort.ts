export type SortDir = 'asc' | 'desc';

/** 並べ替えのメニューの 1 行。項目と向きを 1 回で選べるように、向きごとに 1 行にする */
export interface SortChoice {
  key: string;
  dir: SortDir;
  label: string;
}

/** 文字の項目（名前など）。昇順を先に並べる */
export function textSortChoices(key: string, noun: string): SortChoice[] {
  return [
    { key, dir: 'asc', label: `${noun}の昇順` },
    { key, dir: 'desc', label: `${noun}の降順` }
  ];
}

/** 件数の項目。見たいのは多いほうなので、多い順を先に並べる */
export function countSortChoices(key: string, noun: string): SortChoice[] {
  return [
    { key, dir: 'desc', label: `${noun}が多い順` },
    { key, dir: 'asc', label: `${noun}が少ない順` }
  ];
}

/** `favoriteOrder` は登録時刻の符号を反転した値（→ usePeopleListControls）なので、昇順が新しい順 */
export const favoriteSortChoices: SortChoice[] = [
  { key: 'favoriteOrder', dir: 'asc', label: 'お気に入りが新しい順' },
  { key: 'favoriteOrder', dir: 'desc', label: 'お気に入りが古い順' }
];
