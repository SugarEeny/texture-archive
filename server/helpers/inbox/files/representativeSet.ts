import { COLLECTED_FILE_KIND_LIMITS } from './collectedFilesSchema';

/**
 * 同じ採録に同じ state の束が複数（kind ごとに 1 行ずつ）ありうるようになったので、
 * kind を指定しない口（一覧の要約・詳細・配信・削除・破棄）が「どの束か」を黙って決めないよう、
 * 代表の選び方をここ 1 か所で決める。
 *
 * 規則: images を最優先（今までの唯一の束 = 画像の連番）、以下は `COLLECTED_FILE_KIND_LIMITS` の
 * 並び順（text → audio → video → other）。同じ kind の同じ state は一意制約で高々 1 行。
 * kind ごとの口（`?kind=` など）が入るまでの暫定で、DTO の形は代表の 1 群を返すまま。
 */
const KIND_PRIORITY: string[] = Object.keys(COLLECTED_FILE_KIND_LIMITS);

export function pickRepresentativeSet<T extends { kind: string; state: string }>(
  sets: T[],
  state: 'complete' | 'pending'
): T | null {
  const rank = (kind: string): number => {
    const i = KIND_PRIORITY.indexOf(kind);
    return i === -1 ? KIND_PRIORITY.length : i;
  };
  const candidates = sets.filter((s) => s.state === state);
  if (candidates.length === 0) return null;
  return candidates.reduce((best, s) => (rank(s.kind) < rank(best.kind) ? s : best));
}

/**
 * 画面に並べる kind の順（表示の順。上の代表の優先順とは別の定数）。
 * 束のある kind だけを、この順に並べて返す
 */
export const FILE_SET_KIND_DISPLAY_ORDER = ['images', 'text', 'video', 'audio', 'other'] as const;

export function groupSetsByKind<T extends { kind: string; state: string }>(
  sets: T[]
): { kind: (typeof FILE_SET_KIND_DISPLAY_ORDER)[number]; complete: T | null; pending: T | null }[] {
  return FILE_SET_KIND_DISPLAY_ORDER.flatMap((kind) => {
    const ofKind = sets.filter((s) => s.kind === kind);
    if (ofKind.length === 0) return [];
    return [
      {
        kind,
        complete: ofKind.find((s) => s.state === 'complete') ?? null,
        pending: ofKind.find((s) => s.state === 'pending') ?? null
      }
    ];
  });
}
