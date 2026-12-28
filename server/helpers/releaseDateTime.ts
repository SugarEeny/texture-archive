/**
 * 作品が世に出た日付（releaseDate）と日時（releasedAt）の扱い。純関数で、画面（src/utils/releaseDateTime.ts）と
 * サーバの一括反映が同じものを読む。
 *
 * - releaseDate は**暦の日付**（UTC 0 時に置いた値。時刻もタイムゾーンも持たない）。サイトの地域の日付
 * - releasedAt は**瞬間**（UTC の ISO）。null なら時刻不明で、00:00 で埋めない
 *
 * ここではプロセスの TZ を読まない（本番の Docker は UTC、開発機は JST）。端末の TZ で読み書きするのは
 * 画面側の関数だけ。
 */

export interface ReleaseDateTime {
  /** `YYYY-MM-DD` */
  date: string | null;
  /** UTC の ISO */
  at: string | null;
}

/** 届いた日付と日時。日時は無いことがある */
export interface IncomingReleaseDateTime {
  date: string;
  at?: string | null;
}

const OFFSET_RE = /(?:([zZ])|([+-])(\d{2}):?(\d{2}))$/;

/** オフセット付きの日時を、**値に書かれたオフセット**（= サイトの地域）の暦の日付にする */
export function releaseDateOfInstant(iso: string): string {
  const m = OFFSET_RE.exec(iso);
  const ms = Date.parse(iso);
  if (!m || Number.isNaN(ms)) throw new Error(`オフセット付きの日時ではありません: ${iso}`);
  const offsetMinutes = m[1] ? 0 : (m[2] === '-' ? -1 : 1) * (Number(m[3]) * 60 + Number(m[4]));
  return new Date(ms + offsetMinutes * 60_000).toISOString().slice(0, 10);
}

/** 同じ瞬間なら書き方によらず同じ文字列にする */
export function toUtcIso(iso: string): string {
  return new Date(iso).toISOString();
}

/** 採録の payload から作品へ入れる日付と日時。日付は releaseDate を正とし、無ければ日時のオフセットでの日付 */
export function collectedReleaseDateTime(payload: { releaseDate?: string; releasedAt?: string }): {
  date: string | undefined;
  at: string | undefined;
} {
  const { releaseDate, releasedAt } = payload;
  return {
    date: releaseDate ?? (releasedAt ? releaseDateOfInstant(releasedAt) : undefined),
    at: releasedAt ? toUtcIso(releasedAt) : undefined
  };
}

/**
 * 取り込む日付と日時を作品の値へ重ねる。日付だけ届いたときは、日付が同じなら作品の時刻を残し、
 * 日付が変わるなら外す（別の日の時刻を残さない）
 */
export function mergeReleaseDateTime(
  current: ReleaseDateTime,
  incoming: IncomingReleaseDateTime
): ReleaseDateTime {
  if (incoming.at) return { date: incoming.date, at: incoming.at };
  return { date: incoming.date, at: incoming.date === current.date ? current.at : null };
}

/**
 * 取り込みが「作品に時刻を足すだけ」か。上書きなしでも既定で選ぶための判定
 * （日付が入っている作品の日付は既定で選ばないので、これが無いと送り直した時刻が入らない）
 */
export function addsReleaseTime(
  current: ReleaseDateTime,
  incoming: IncomingReleaseDateTime
): boolean {
  return (
    Boolean(incoming.at) && !current.at && current.date !== null && current.date === incoming.date
  );
}
