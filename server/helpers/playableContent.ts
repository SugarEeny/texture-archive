import type { Prisma } from './prismaClient';

/**
 * 「再生キューへ入れられる作品」の条件。
 *
 * 展開エンドポイント（routes/contents/playQueue.ts）と一覧の再生可能件数
 * （routes/contents/list.ts）の両方が使うので、route 同士で import し合わないよう
 * helper に置く。片方だけ条件を足すと「ボタンは出るのにキューが空」が起きる。
 */

/**
 * 再生装置（`<audio>` / `<video>`）を持つ種別。**ここに足す前に装置側の配線を通すこと** —
 * 装置が無いままキューへ入ると無言でスキップされ、利用者には「押しても何も起きない」に見える。
 */
export const PLAYABLE_QUEUE_TYPES = ['audio', 'voice', 'video'] as const;

/**
 * 実体があって再生できるか。
 *
 * `path: { not: null }` だけでは足りない。実体の貸し借り（duplicates の applyFileSource）は
 * 借り手の ContentFile 行を全削除するが **Content.path は null にしない**ので、
 * ファイルが1件も無い作品がキューへ入り再生時に 404 になる。
 * `fileName: null` の行も落とす（配信側がファイル名で引くため）。
 */
export const PLAYABLE_WHERE: Prisma.ContentWhereInput = {
  contentTypeId: { in: [...PLAYABLE_QUEUE_TYPES] },
  path: { not: null },
  fileSourceContentId: null,
  contentFiles: { some: { fileName: { not: null } } }
};
