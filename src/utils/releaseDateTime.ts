/**
 * 作品が世に出た日付と日時の、画面側の読み書き。
 *
 * 時刻は**端末のタイムゾーン**で見せ、入力も端末のタイムゾーンとして読む（閲覧環境は日本に限らない）。
 * 日付だけの値（releaseDate）は暦の日付なので、端末の TZ で読まずに UTC の部品で読む。
 *
 * フォームの値は `YYYY-MM-DD`（時刻なし）か `YYYY-MM-DD HH:mm[:ss[.SSS]]`（端末の TZ）の 1 本の文字列。
 * 秒・ミリ秒は 0 でなければ持つ（取り込みダイアログも編集もフォームの値を通るので、ここで落とすと消える）。
 * 純関数の規則（取り込みの重ね方など）はサーバと共有する。
 */
export {
  releaseDateOfInstant,
  toUtcIso,
  collectedReleaseDateTime,
  mergeReleaseDateTime,
  addsReleaseTime,
  type ReleaseDateTime,
  type IncomingReleaseDateTime
} from '../../server/helpers/releaseDateTime';

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** 時刻欄の入力の細かさ */
export type TimePrecision = 'minute' | 'second' | 'millisecond';

/** 端末の TZ の日付と時刻。時刻は 0 でない桁まで（`HH:mm` / `HH:mm:ss` / `HH:mm:ss.SSS`） */
function localParts(d: Date) {
  const ms = d.getMilliseconds();
  const s = d.getSeconds();
  let time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (s || ms) time += `:${pad(s)}`;
  if (ms) time += `.${pad(ms, 3)}`;
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time };
}

/** 時刻の文字列が持つ桁。空は分 */
export function timePrecisionOf(time: string): TimePrecision {
  if (time.includes('.')) return 'millisecond';
  return time.split(':').length > 2 ? 'second' : 'minute';
}

/** 精度より下の桁を切り捨てる。細かい精度へは値を変えない（切り替えただけで変更扱いにしない） */
export function truncateTime(time: string, precision: TimePrecision): string {
  if (precision === 'minute') return time.slice(0, 5);
  if (precision === 'second') return time.slice(0, 8);
  return time;
}

function validDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 作品の値 → フォームの値。秒・ミリ秒は 0 でなければ持つ */
export function formValueOf(releaseDate: string | null, releasedAt: string | null): string {
  const at = validDate(releasedAt);
  if (at) {
    const { date, time } = localParts(at);
    return `${date} ${time}`;
  }
  return releaseDate ? releaseDate.slice(0, 10) : '';
}

/** フォームの値 → 送る値。時刻が無ければ日時は null（00:00 で埋めない） */
export function splitReleaseFormValue(value: string): {
  releaseDate: string | null;
  releasedAt: string | null;
} {
  const [date = '', time = ''] = value.trim().split(' ');
  if (!date) return { releaseDate: null, releasedAt: null };
  if (!time) return { releaseDate: date, releasedAt: null };
  const [y, mo, d] = date.split('-').map(Number);
  const [hm, frac = ''] = time.split('.');
  const [h, mi, s = 0] = hm.split(':').map(Number);
  // 小数部は桁が足りなければ右を 0 で埋め、ミリ秒より細かい桁は捨てる（Date はミリ秒まで）
  const ms = Number(frac.padEnd(3, '0').slice(0, 3));
  return {
    releaseDate: date,
    releasedAt: new Date(y, mo - 1, d, h, mi, s, ms).toISOString()
  };
}

/**
 * 購入日の欄の値 → API の acquiredAt。時刻が無ければ `YYYY-MM-DD`（時刻不明）、あれば UTC の ISO、
 * 空なら undefined（省略してサーバの今にする）。API の読み方は server/helpers/priceRecordAcquiredAt.ts
 */
export function toAcquiredAtInput(value: string): string | undefined {
  const { releaseDate, releasedAt } = splitReleaseFormValue(value);
  return releasedAt ?? releaseDate ?? undefined;
}

/** 表示用。日時があれば端末の TZ で `YYYY/MM/DD HH:mm[:ss[.SSS]]`（0 の桁は出さない）、無ければ暦の日付 */
export function formatReleaseDateTime(
  releaseDate: string | null | undefined,
  releasedAt: string | null | undefined
): string | null {
  const at = validDate(releasedAt);
  if (at) {
    const { date, time } = localParts(at);
    return `${date.replaceAll('-', '/')} ${time}`;
  }
  const day = validDate(releaseDate);
  return day ? day.toISOString().slice(0, 10).replaceAll('-', '/') : null;
}

/**
 * 価格記録の取得日（購入日）の表示。時刻ありなら端末の TZ で値が持つ桁まで、
 * 時刻不明なら暦の日付（UTC 0 時に置いた値）だけ
 */
export function formatAcquiredAt(acquiredAt: string, acquiredTimeKnown: boolean): string | null {
  return acquiredTimeKnown
    ? formatReleaseDateTime(null, acquiredAt)
    : formatReleaseDateTime(acquiredAt, null);
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** `YYYY-MM-DD`（時刻不明の日付）か。採録の購入日は日付だけでも届く */
export function isDateOnly(v: string): boolean {
  return DATE_ONLY_RE.test(v);
}

/** 採録の購入日 → 購入日の欄の値。日付だけなら日付だけ（時刻を作らない） */
export function purchaseFormValueOf(purchasedAt: string): string {
  return isDateOnly(purchasedAt) ? purchasedAt : formValueOf(null, purchasedAt);
}

/** 採録の購入日の日付（`YYYY/MM/DD`）。日付だけなら暦の日付、日時なら端末の TZ の日付。壊れた値は空 */
export function formatPurchaseDay(purchasedAt: string): string {
  return purchaseFormValueOf(purchasedAt).slice(0, 10).replaceAll('-', '/');
}
