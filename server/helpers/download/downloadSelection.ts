/**
 * ダウンロード対象の選択を URL クエリ `items` で受け渡すための解析。
 *
 * 直リンク（`<a download>`）でブラウザの DL マネージャに投げる方式を採るため、
 * 選択内容は GET のクエリに乗せる必要がある。書式は
 *
 *   items=<contentId>:*|<contentId>:0-3,7
 *
 * `*` はその作品の全ファイル、数値は `ContentFile.fileIndex`、`a-b` は範囲。
 * 連番を範囲へ畳むのはクライアント側（`src/utils/downloadSelection.ts`）の責務で、
 * ここは受け取って検証するだけ。
 */

import { HttpError } from '../HttpError';

export interface SelectionEntry {
  contentId: number;
  /** 'all' はその作品の全ファイル */
  fileIndexes: number[] | 'all';
}

/**
 * 1回のダウンロードで指定できるファイル数の上限。
 * `0-99999` のような範囲を無制限に展開させないための歯止めでもあるので、
 * 展開しながら数える（展開し切ってから数えるのでは遅い）。
 */
export const MAX_DOWNLOAD_FILES = 2000;

export function parseSelection(items: string | undefined, rootId: number): SelectionEntry[] {
  if (!items) return [{ contentId: rootId, fileIndexes: 'all' }];
  const budget = { remaining: MAX_DOWNLOAD_FILES };
  return items.split('|').map((part) => {
    const match = part.match(/^(\d+):(.+)$/);
    if (!match) throw invalid(part);
    const contentId = Number(match[1]);
    if (contentId <= 0) throw invalid(part);
    return {
      contentId,
      fileIndexes: match[2] === '*' ? 'all' : expandIndexes(match[2], part, budget)
    };
  });
}

function invalid(part: string): HttpError {
  return new HttpError(400, `ダウンロード対象の指定が不正です: ${part}`);
}

function tooMany(): HttpError {
  return new HttpError(
    400,
    `一度にダウンロードできるファイル数の上限（${MAX_DOWNLOAD_FILES}）を超えています`
  );
}

/** `0-3,7` を [0,1,2,3,7] に展開する。budget は作品をまたいで共有する */
function expandIndexes(spec: string, part: string, budget: { remaining: number }): number[] {
  const result: number[] = [];
  const take = () => {
    if (budget.remaining <= 0) throw tooMany();
    budget.remaining--;
  };
  for (const token of spec.split(',')) {
    const range = token.match(/^(\d+)-(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (start > end) throw invalid(part);
      for (let i = start; i <= end; i++) {
        take();
        result.push(i);
      }
      continue;
    }
    if (!/^\d+$/.test(token)) throw invalid(part);
    take();
    result.push(Number(token));
  }
  return result;
}
