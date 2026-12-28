/**
 * 統計の時間軸を切る唯一の場所。日 / 月 / 年 / 曜日 / 時間帯のバケットは全てここを通す。
 *
 * **プロセスの TZ に依存してはいけない**。本番は Docker（node:22-alpine・TZ 未設定＝UTC）、
 * 開発機は JST なので、`getHours` / `getDate` / `getMonth` / `getFullYear` / `getDay` /
 * `toLocaleDateString` を使うと同じデータがヒートマップ上で丸1日ずれる。
 * ここでは「オフセットを足した瞬間を作って `getUTC*` で読む」方式に統一している。
 *
 * 日の境界（既定 JST 04:00）は設定で変更でき、**保存側は境界を確定させない**（生の時刻を残す）。
 * そのため境界を後から変えても過去分に遡って効く。
 */

/** JST の UTC オフセット（分）。設定の既定値 */
export const JST_OFFSET_MINUTES = 540;

export interface StatDayOptions {
  /** ローカル時刻の UTC オフセット（分）。JST なら 540 */
  tzOffsetMinutes: number;
  /** 日の変わり目（ローカル時刻の時。0〜23 の整数のみ） */
  boundaryHour: number;
}

/**
 * 境界シフト済みの「見かけの UTC 時刻」を作る。
 * これを getUTC* で読むと、ローカル時刻から境界時間分を引いた値が得られる。
 */
function shifted(instantMs: number, opt: StatDayOptions): Date {
  return new Date(instantMs + (opt.tzOffsetMinutes - opt.boundaryHour * 60) * 60_000);
}

/** ローカル時刻そのもの（境界シフトなし）。時計としての「何時か」「何曜日か」用 */
function localClock(instantMs: number, opt: StatDayOptions): Date {
  return new Date(instantMs + opt.tzOffsetMinutes * 60_000);
}

/** 集計キーの日（`YYYY-MM-DD`）。境界時刻より前は前日に入る */
export function toStatDay(instantMs: number, opt: StatDayOptions): string {
  return shifted(instantMs, opt).toISOString().slice(0, 10);
}

/** 集計キーの月（`YYYY-MM`）。日と同じ境界に従う */
export function toStatMonth(instantMs: number, opt: StatDayOptions): string {
  return shifted(instantMs, opt).toISOString().slice(0, 7);
}

/** 集計キーの年（`YYYY`）。日と同じ境界に従う */
export function toStatYear(instantMs: number, opt: StatDayOptions): string {
  return shifted(instantMs, opt).toISOString().slice(0, 4);
}

export interface StatDayParts {
  /** 集計キーの日（境界シフト後） */
  day: string;
  /** 曜日。日曜 = 0。**境界シフトは掛けない**（時計としての曜日） */
  weekday: number;
  /** 時（0〜23）。**境界シフトは掛けない**（「深夜2時に読みがち」を出すため実時計の値が要る） */
  hour: number;
}

/**
 * 日別・曜日別・時間帯別を1回で得る。
 *
 * day だけが境界シフト後の値なのは意図的。深夜2時の閲覧は集計キーとしては「前日」に入れたいが、
 * 24時間クロックと曜日×時間帯パンチカードでは実際の時計の 2 時・その日の曜日でなければ意味がない。
 */
export function statDayParts(instantMs: number, opt: StatDayOptions): StatDayParts {
  const clock = localClock(instantMs, opt);
  return {
    day: toStatDay(instantMs, opt),
    weekday: clock.getUTCDay(),
    hour: clock.getUTCHours()
  };
}
