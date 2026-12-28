import {
  appSettingsSchema,
  defaultDocumentInfoSlots,
  defaultTextViewerSurface,
  type AppSettings
} from './schema';
import { defaultCompletionLists } from './defaults';

/** v1 → v2: completionLists を補完してバージョンを上げる（validate なし）*/
function migrateV1toV2(obj: Record<string, unknown>): Record<string, unknown> {
  return {
    ...obj,
    version: 2,
    completionLists: Array.isArray(obj['completionLists'])
      ? obj['completionLists']
      : defaultCompletionLists
  };
}

/** v2 → v3: viewer の各タイプを {pc, sp} に分割する（validate なし）
 *
 * manga.pc は見開き(spread)に上書き、全タイプ sp は単ページ(single)強制。
 * その他フィールド(direction/imageGap/scrollMode)は両 surface に保持。
 */
function migrateV2toV3(obj: Record<string, unknown>): Record<string, unknown> {
  const viewer = obj['viewer'];
  if (!viewer || typeof viewer !== 'object') return obj;
  const v = viewer as Record<string, unknown>;
  const types = ['manga', 'cg', 'image'] as const;
  const newViewer: Record<string, unknown> = {};
  for (const t of types) {
    const flat = v[t];
    if (!flat || typeof flat !== 'object') return obj; // 不正形はそのまま返し最終 parse で弾く
    const f = flat as Record<string, unknown>;
    const pcLayout = t === 'manga' ? 'spread' : f['layout'];
    newViewer[t] = {
      pc: { ...f, layout: pcLayout },
      sp: { ...f, layout: 'single' }
    };
  }
  return { ...obj, version: 3, viewer: newViewer };
}

/** v3 → v4: scrollMode を pageMode にリネームし、scrollMode='vertical' を
 *  direction='ttb' + pageMode='scroll' に変換する（validate なし）
 */
function migrateV3toV4(obj: Record<string, unknown>): Record<string, unknown> {
  const viewer = obj['viewer'];
  if (!viewer || typeof viewer !== 'object') return obj;
  const v = viewer as Record<string, unknown>;
  const types = ['manga', 'cg', 'image'] as const;
  const newViewer: Record<string, unknown> = {};
  for (const t of types) {
    const typeData = v[t];
    if (!typeData || typeof typeData !== 'object') return obj;
    const td = typeData as Record<string, unknown>;
    const surfaces: Record<string, unknown> = {};
    for (const surface of ['pc', 'sp'] as const) {
      const s = td[surface];
      if (!s || typeof s !== 'object') return obj;
      const { scrollMode, ...rest } = s as Record<string, unknown>;
      if (scrollMode === 'vertical') {
        surfaces[surface] = { ...rest, direction: 'ttb', pageMode: 'scroll' };
      } else {
        surfaces[surface] = { ...rest, pageMode: 'paged' };
      }
    }
    newViewer[t] = surfaces;
  }
  return { ...obj, version: 4, viewer: newViewer };
}

/** v4 → v5: video カテゴリ（preferredCodec 既定 h264）を補完する（validate なし）*/
function migrateV4toV5(obj: Record<string, unknown>): Record<string, unknown> {
  const video = obj['video'];
  const valid = video && typeof video === 'object';
  return { ...obj, version: 5, video: valid ? video : { preferredCodec: 'h264' } };
}

/** v5 → v6: viewer.text（文章ビューアー設定）をデフォルト充填する（validate なし）*/
function migrateV5toV6(obj: Record<string, unknown>): Record<string, unknown> {
  const viewer = obj['viewer'];
  if (!viewer || typeof viewer !== 'object') return { ...obj, version: 6 };
  const v = viewer as Record<string, unknown>;
  const text = v['text'];
  if (text && typeof text === 'object') return { ...obj, version: 6 };
  return {
    ...obj,
    version: 6,
    viewer: {
      ...v,
      text: { pc: { ...defaultTextViewerSurface }, sp: { ...defaultTextViewerSurface } }
    }
  };
}

/** v6 → v7: 情報帯に中央スロットを追加し、6枠を新既定へ揃える（validate なし）
 *
 * 新キーの補完だけなら zod の .default() で足りるが、v6 世代は旧既定（上左=title 等）が
 * 既にファイルへ書き込まれており、それが残ると新既定（上中央=章 / 左下=ページ / 右下=時計）に
 * ならない。情報帯は導入直後で設定 UI も壊れていた（選択できなかった）ため、6枠ごと上書きする。
 */
function migrateV6toV7(obj: Record<string, unknown>): Record<string, unknown> {
  const viewer = obj['viewer'];
  if (!viewer || typeof viewer !== 'object') return { ...obj, version: 7 };
  const v = viewer as Record<string, unknown>;
  const text = v['text'];
  if (!text || typeof text !== 'object') return { ...obj, version: 7 };
  const t = text as Record<string, unknown>;

  const resetSlots = (surface: unknown): Record<string, unknown> => {
    const base = surface && typeof surface === 'object' ? (surface as Record<string, unknown>) : {};
    return { ...base, ...defaultDocumentInfoSlots };
  };

  return {
    ...obj,
    version: 7,
    viewer: { ...v, text: { pc: resetSlots(t['pc']), sp: resetSlots(t['sp']) } }
  };
}

/** v7 → v8: 文章ビューアーの scrollProgressDisplay を progressDisplay へリネームする（validate なし）
 *
 * 進捗表示はスクロール専用でなくなった（ページ送りでも切替可能）ため実態に合わせて改名。
 * .strict() スキーマなので旧キーが残ると parse で弾かれて全設定リセットになる。旧値があれば
 * 引き継ぎ、無ければ .default()（既定はページ数）に任せる。
 */
function migrateV7toV8(obj: Record<string, unknown>): Record<string, unknown> {
  const viewer = obj['viewer'];
  if (!viewer || typeof viewer !== 'object') return { ...obj, version: 8 };
  const v = viewer as Record<string, unknown>;
  const text = v['text'];
  if (!text || typeof text !== 'object') return { ...obj, version: 8 };
  const t = text as Record<string, unknown>;

  const renameKey = (surface: unknown): Record<string, unknown> => {
    if (!surface || typeof surface !== 'object') return {};
    const { scrollProgressDisplay, ...rest } = surface as Record<string, unknown>;
    return scrollProgressDisplay !== undefined
      ? { ...rest, progressDisplay: scrollProgressDisplay }
      : rest;
  };

  return {
    ...obj,
    version: 8,
    viewer: { ...v, text: { pc: renameKey(t['pc']), sp: renameKey(t['sp']) } }
  };
}

/** v8 → v9: 文章ビューアーに本文レイアウト（単ページ / 見開き）と区切り線を追加する（validate なし）
 *
 * 追加は新キーのみで既存キーの意味は変えないため、値の補完は zod の .default()（single / true）に任せ、
 * ここは version スタンプだけ行う。migrateV6toV7 のような上書きが要るのは、旧世代が既にファイルへ
 * 書き込んだ値を新既定へ揃え直したい場合だけ。
 */
function migrateV8toV9(obj: Record<string, unknown>): Record<string, unknown> {
  return { ...obj, version: 9 };
}

/** v9 → v10: 作品一覧のカードグリッド設定（列数モード / 幅モード）を追加する（validate なし）
 *
 * 追加は新キーのみで既存キーの意味は変えないため、値の補完は appSettingsSchema 側の
 * .default()（列数 1/2/3・最小幅 280px）に任せ、ここは version スタンプだけ行う。
 */
function migrateV9toV10(obj: Record<string, unknown>): Record<string, unknown> {
  return { ...obj, version: 10 };
}

/** v10 → v11: 作品一覧のカードグリッド設定を contentsGrid → contentsView へ改名する（validate なし）
 *
 * appSettingsSchema は .strict() なので、旧キー contentsGrid を残したまま返すと
 * 未知キーとして parse に失敗し設定全体が既定へ落ちる（v7→v8 の scrollProgressDisplay と同型の注意点）。
 * 値そのものは形を変えていないため、値の補完は appSettingsSchema 側の .default() に任せる。
 */
function migrateV10toV11(obj: Record<string, unknown>): Record<string, unknown> {
  const { contentsGrid, ...rest } = obj;
  return {
    ...rest,
    version: 11,
    ...(contentsGrid !== undefined ? { contentsView: contentsGrid } : {})
  };
}

/** v11 → v12: 作品一覧のサムネイル表示方法（切り抜き / 全体表示）を追加する（validate なし）
 *
 * 追加は新キーのみで既存キーの意味は変えないため、値の補完は contentsViewSchema 側の
 * .default('cover') に任せ、ここは version スタンプだけ行う（v8→v9 / v9→v10 と同型）。
 */
function migrateV11toV12(obj: Record<string, unknown>): Record<string, unknown> {
  return { ...obj, version: 12 };
}

/** v12 → v13: 作品一覧のタイル表示（1:1 サムネイル敷き詰め）を追加する（validate なし）
 *
 * 追加は新キーのみで既存キーの意味は変えないため、値の補完は contentsViewSchema 側の
 * tile.default() に任せ、ここは version スタンプだけ行う（v11→v12 と同型）。
 */
function migrateV12toV13(obj: Record<string, unknown>): Record<string, unknown> {
  return { ...obj, version: 13 };
}

/** v13 → v14: 作品一覧のカスタムビュー（views）を追加する（validate なし）
 *
 * 追加は新キーのみで既存キーの意味は変えないため、値の補完は appSettingsSchema 側の
 * views.default([]) に任せ、ここは version スタンプだけ行う（v11→v12 / v12→v13 と同型）。
 */
function migrateV13toV14(obj: Record<string, unknown>): Record<string, unknown> {
  return { ...obj, version: 14 };
}

/** v14 → v15: viewer / views をユーザー個人の設定（UserSetting テーブル）へ分離する
 *
 * **旧キーを必ず削除すること**。appSettingsSchema は .strict() なので、viewer/views が
 * 残ったままだと未知キー扱いで parse に失敗し、store.ts の recover() が走って
 * video / completionLists / contentsView を含む**設定全体が既定へリセット**される。
 * （v10→v11 の contentsGrid、v7→v8 の scrollProgressDisplay で踏んだのと同じ罠）
 *
 * 移送そのものは DB を持たない本ファイルでは行えないため、起動時の
 * runUserSettingsBootstrap が settings.json を生 JSON として読んで実施する。
 */
function migrateV14toV15(obj: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = { ...obj, version: 15 };
  delete next['viewer'];
  delete next['views'];
  return next;
}

/**
 * v1 → v14 の連鎖だけを適用し、**viewer / views を保持したまま**返す。
 *
 * v15 で viewer / views は appSettings から外れたが、旧バージョンの settings.json に
 * 入っている viewer は古い形（v6 の4隅スロット等）のことがある。ユーザー設定へ移送する
 * 前にここで最新形へ正規化しないと、userSettingsBootstrap の safeParse が落ちて
 * ユーザーのビューア設定が失われる。
 */
export function migrateToV14(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  let obj = raw as Record<string, unknown>;

  if (obj['version'] === 1) {
    obj = migrateV1toV2(obj);
  }
  if (obj['version'] === 2) {
    obj = migrateV2toV3(obj);
  }
  if (obj['version'] === 3) {
    obj = migrateV3toV4(obj);
  }
  if (obj['version'] === 4) {
    obj = migrateV4toV5(obj);
  }
  if (obj['version'] === 5) {
    obj = migrateV5toV6(obj);
  }
  if (obj['version'] === 6) {
    obj = migrateV6toV7(obj);
  }
  if (obj['version'] === 7) {
    obj = migrateV7toV8(obj);
  }
  if (obj['version'] === 8) {
    obj = migrateV8toV9(obj);
  }
  if (obj['version'] === 9) {
    obj = migrateV9toV10(obj);
  }
  if (obj['version'] === 10) {
    obj = migrateV10toV11(obj);
  }
  if (obj['version'] === 11) {
    obj = migrateV11toV12(obj);
  }
  if (obj['version'] === 12) {
    obj = migrateV12toV13(obj);
  }
  if (obj['version'] === 13) {
    obj = migrateV13toV14(obj);
  }
  return obj;
}

export function migrate(raw: unknown): AppSettings | null {
  let obj = migrateToV14(raw);
  if (!obj) return null;

  if (obj['version'] === 14) {
    obj = migrateV14toV15(obj);
  }
  // v15 でも旧キーが残っていれば落とす（手書き設定・部分的な巻き戻しの救済）
  if (obj['version'] === 15 && (obj['viewer'] !== undefined || obj['views'] !== undefined)) {
    obj = migrateV14toV15(obj);
  }

  obj = renameLegacyCompletionListNames(obj);

  const parsed = appSettingsSchema.safeParse(obj);
  return parsed.success ? parsed.data : null;
}

/** 既定リストの旧名 → 現在の名前（id と旧名の両方が一致した行だけ読み替える） */
const LEGACY_COMPLETION_LIST_NAMES: Record<string, { from: string; to: string }> = {
  'default-publisher': { from: '同じ出版社', to: '同じパブリッシャー' }
};

/**
 * 既定値の名前だけ直しても、保存済みの settings.json には旧名が残る。
 * version は上げず読み込みのたびに読み替える（ユーザーが付けた名前は旧名と一致しないので残る）。
 * スキーマを素通りしたファイルは migrate() を通らないので、store.ts は {@link renameLegacyNames} も呼ぶ
 */
function renameLegacyCompletionListNames(obj: Record<string, unknown>): Record<string, unknown> {
  const lists = obj['completionLists'];
  if (!Array.isArray(lists)) return obj;
  return {
    ...obj,
    completionLists: lists.map((list: unknown) => {
      if (!list || typeof list !== 'object') return list;
      const row = list as Record<string, unknown>;
      const legacy =
        typeof row['id'] === 'string' ? LEGACY_COMPLETION_LIST_NAMES[row['id']] : undefined;
      return legacy && row['name'] === legacy.from ? { ...row, name: legacy.to } : row;
    })
  };
}

/** 検証済みの設定に旧既定名の読み替えだけを当てる（readAppSettings の素通り経路用） */
export function renameLegacyNames(settings: AppSettings): AppSettings {
  return renameLegacyCompletionListNames(settings) as AppSettings;
}
