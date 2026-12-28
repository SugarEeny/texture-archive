import { z } from 'zod';
import { HttpError } from '../HttpError';
import { mergeReleaseDateTime } from '../releaseDateTime';

/**
 * API の releaseDate / releasedAt → Content の列の値。作成（POST）と更新（PUT・一括反映）が同じ規則で書く。
 *
 * - releaseDate は**先頭の `YYYY-MM-DD` だけ**を暦の日付（UTC 0 時）として読む。旧フォームは
 *   `YYYY-MM-DD HH:mm` を送っており、丸ごと new Date するとプロセスの TZ で日付がずれていた
 * - releasedAt はオフセット必須（推定で 9 時間ずれた値を入れない）
 * - 日時は日付があるときだけ。日付を送らずに日時を書くと、日付とずれた時刻ができうる
 */

const DATE_RE = /^(\d{4}-\d{2}-\d{2})(?:[ T].*)?$/;
const instantSchema = z.iso.datetime({ offset: true });

function parseReleaseDate(v: string): Date {
  const m = DATE_RE.exec(v);
  const d = m ? new Date(`${m[1]}T00:00:00.000Z`) : null;
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== m![1]) {
    throw new HttpError(400, 'releaseDate は YYYY-MM-DD で指定してください');
  }
  return d;
}

function parseReleasedAt(v: string): Date {
  if (!instantSchema.safeParse(v).success) {
    throw new HttpError(400, 'releasedAt はオフセット付きの ISO 8601 で指定してください');
  }
  return new Date(v);
}

const WITHOUT_DATE = 'releasedAt は releaseDate と一緒に指定してください';

export interface ReleaseInput {
  releaseDate?: string | null;
  releasedAt?: string | null;
}

/** 作成時。日付が無ければ日時も無い */
export function releaseColumnsForCreate(body: ReleaseInput): {
  releaseDate: Date | null;
  releasedAt: Date | null;
} {
  if (body.releasedAt && !body.releaseDate) throw new HttpError(400, WITHOUT_DATE);
  return {
    releaseDate: body.releaseDate ? parseReleaseDate(body.releaseDate) : null,
    releasedAt: body.releasedAt ? parseReleasedAt(body.releasedAt) : null
  };
}

/**
 * 更新時。返すのは書くべき列だけ（キーが無ければ書かない）。日付だけ送られたときは
 * 今の行を読み、同じ日なら時刻を残す・日付が変わるなら外す（mergeReleaseDateTime）
 */
export async function releaseColumnsForUpdate(
  updates: ReleaseInput,
  readCurrent: () => Promise<{ releaseDate: Date | null; releasedAt: Date | null } | null>
): Promise<{ releaseDate?: Date | null; releasedAt?: Date | null }> {
  const { releaseDate, releasedAt } = updates;
  if (releasedAt && !releaseDate) throw new HttpError(400, WITHOUT_DATE);
  if (releaseDate === undefined) return releasedAt === null ? { releasedAt: null } : {};
  if (releaseDate === null) return { releaseDate: null, releasedAt: null };

  const date = parseReleaseDate(releaseDate);
  if (releasedAt !== undefined) {
    return { releaseDate: date, releasedAt: releasedAt ? parseReleasedAt(releasedAt) : null };
  }
  const current = await readCurrent();
  const merged = mergeReleaseDateTime(
    {
      date: current?.releaseDate?.toISOString().slice(0, 10) ?? null,
      at: current?.releasedAt?.toISOString() ?? null
    },
    { date: date.toISOString().slice(0, 10) }
  );
  return { releaseDate: date, releasedAt: merged.at ? new Date(merged.at) : null };
}
