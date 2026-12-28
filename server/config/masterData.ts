/**
 * 新規インストールに必ず必要なマスタデータの定義。
 *
 * ここが唯一の出所で、開発用シード（`prisma/seed.ts`）と起動時ブートストラップ
 * （`server/helpers/masterDataBootstrap.ts`）の両方がこれを読む。以前は seed.ts と
 * seed_master.ts が別々に定義を持っており、片方だけが更新された結果、本番向けの
 * 定義が実在しないモデル（productType）と存在しない種別（comic）を指したまま
 * 放置されていた。定義をここ以外に置かないこと。
 *
 * **行を足すときの注意**: ブートストラップは「テーブルが空のときだけ」投入するので、
 * ここへ追記しても **既存インストールには届かない**。配布したいならマイグレーションに
 * INSERT を書くこと（`docs/db-operations.md`）。
 */

export interface IdName {
  id: string;
  name: string;
}

/** 作品種別。id は Content.contentTypeId が参照する */
export const CONTENT_TYPES: IdName[] = [
  { id: 'manga', name: '漫画' },
  { id: 'voice', name: '音声作品' },
  { id: 'video', name: '動画' },
  { id: 'cg', name: 'CG集' },
  { id: 'image', name: '画像' },
  { id: 'audio', name: 'オーディオ' },
  { id: 'novel', name: '小説' },
  { id: 'files', name: 'その他ファイル' },
  { id: 'article', name: '記事' }
];

/** 格納形式。id は拡張子と一致させる（as-is だけは「変換せず配置」を表す特別値） */
export const ARCHIVE_TYPES: IdName[] = [
  { id: 'zip', name: 'Zip Archive' },
  { id: 'cbz', name: 'Comic Book Zip' },
  { id: 'as-is', name: 'Folder / As Is' },
  { id: 'mp4', name: 'MP4' },
  { id: 'mkv', name: 'MKV' },
  { id: 'avi', name: 'AVI' },
  { id: 'mov', name: 'MOV' },
  { id: 'wmv', name: 'WMV' },
  { id: 'webm', name: 'WebM' },
  { id: 'flv', name: 'FLV' },
  { id: 'm4v', name: 'M4V' },
  { id: 'mp3', name: 'MP3' },
  { id: 'flac', name: 'FLAC' },
  { id: 'wav', name: 'WAV' },
  { id: 'aac', name: 'AAC' },
  { id: 'ogg', name: 'OGG' },
  { id: 'wma', name: 'WMA' },
  { id: 'm4a', name: 'M4A' },
  { id: 'opus', name: 'Opus' },
  { id: 'jpg', name: 'JPEG' },
  { id: 'jpeg', name: 'JPEG (Alt)' },
  { id: 'png', name: 'PNG' },
  { id: 'gif', name: 'GIF' },
  { id: 'bmp', name: 'BMP' },
  { id: 'webp', name: 'WebP' },
  { id: 'avif', name: 'AVIF' },
  { id: 'svg', name: 'SVG' },
  { id: 'epub', name: 'EPUB' },
  { id: 'txt', name: 'テキストファイル' },
  { id: 'rar', name: 'RAR Archive' },
  { id: '7z', name: '7-Zip Archive' },
  { id: 'cbr', name: 'Comic Book RAR' },
  { id: 'cb7', name: 'Comic Book 7-Zip' },
  { id: 'pdf', name: 'PDF' },
  // サーバで統合画像を描いて表示する（server/helpers/renderedImage/）
  { id: 'psd', name: 'Photoshop (PSD)' },
  { id: 'clip', name: 'CLIP STUDIO PAINT' }
];

/**
 * 作品種別ごとに許可する格納形式。`[contentTypeId, archiveTypeId, isDefault?]`。
 *
 * これが無いと作品追加ページの種別自動判定（`src/utils/contentTypeCompat.ts` /
 * `src/hooks/useContentTypeAutoSelect.ts`）が候補を出せず、既定の格納形式も
 * 決まらないため、新規インストールでは実質アップロードができなくなる。
 *
 * 既定（true）は 1 つの拡張子に高々 1 つ。ドロップ時に自動で入る作品形式になる。
 * zip は形式が割れるので既定を付けない。既存の DB へは別途マイグレーションで反映する
 * （起動時の投入は表が空のときだけ）。
 */
export type ArchiveTypeAssignmentTuple = [string, string] | [string, string, true];

export const ARCHIVE_TYPE_ASSIGNMENTS: ArchiveTypeAssignmentTuple[] = [
  ['manga', 'cbz', true],
  ['manga', 'zip'],
  ['manga', 'jpg'],
  ['manga', 'jpeg'],
  ['manga', 'png'],
  ['manga', 'gif'],
  ['manga', 'webp'],
  ['voice', 'mp3', true],
  ['voice', 'flac', true],
  ['voice', 'wav', true],
  ['voice', 'aac', true],
  ['voice', 'ogg', true],
  ['voice', 'wma', true],
  ['voice', 'm4a', true],
  ['voice', 'opus', true],
  ['video', 'mp4', true],
  ['video', 'mkv', true],
  ['video', 'avi', true],
  ['video', 'mov', true],
  ['video', 'wmv', true],
  ['video', 'webm', true],
  ['video', 'flv', true],
  ['video', 'm4v', true],
  ['cg', 'cbz'],
  ['cg', 'zip'],
  ['cg', 'jpg'],
  ['cg', 'jpeg'],
  ['cg', 'png'],
  ['cg', 'gif'],
  ['cg', 'webp'],
  ['image', 'jpg', true],
  ['image', 'jpeg', true],
  ['image', 'png', true],
  ['image', 'gif', true],
  ['image', 'bmp', true],
  ['image', 'webp', true],
  ['image', 'avif', true],
  ['image', 'svg', true],
  ['image', 'psd', true],
  ['image', 'clip', true],
  ['audio', 'mp3'],
  ['audio', 'flac'],
  ['audio', 'wav'],
  ['audio', 'aac'],
  ['audio', 'ogg'],
  ['audio', 'wma'],
  ['audio', 'm4a'],
  ['audio', 'opus'],
  ['novel', 'epub', true],
  ['novel', 'txt', true],
  ['novel', 'zip'],
  ['files', 'rar', true],
  ['files', '7z'],
  ['files', 'cbr'],
  ['files', 'cb7'],
  ['files', 'as-is'],
  // PDF は画像系 3 種別で許可する。ドロップ時の既定はマンガ
  ['manga', 'pdf', true],
  ['cg', 'pdf'],
  ['image', 'pdf']
];

/** タプルを Prisma の createMany に渡せる行へ均す */
export function archiveTypeAssignmentRows(): {
  contentTypeId: string;
  archiveTypeId: string;
  isDefault: boolean;
}[] {
  return ARCHIVE_TYPE_ASSIGNMENTS.map(([contentTypeId, archiveTypeId, isDefault]) => ({
    contentTypeId,
    archiveTypeId,
    isDefault: isDefault ?? false
  }));
}

/** 視聴制限。id は Content.maturityRatingId と User.maturityAllows が参照する */
export const MATURITY_RATINGS: IdName[] = [
  { id: 'all', name: '全年齢' },
  { id: 'r18', name: 'R18' }
];

/** 成人向けのレーティング。これを許可された人（と制限の無い人）にだけ R18 タグを見せる（tagScope.ts） */
export const ADULT_MATURITY_RATING_ID = 'r18';

export const CREATOR_TYPES: IdName[] = [
  { id: 'author', name: '作者' },
  { id: 'scenario', name: 'シナリオ' },
  { id: 'illust', name: 'イラスト' },
  { id: 'voice', name: '声優' },
  { id: 'music', name: '音楽' }
];

/**
 * 起動時に投入する役割のうち**削除できないもの**の id 集合。削除不可の唯一の出所で、
 * `DELETE /creator-types/:id` のガード（`assertCreatorTypeDeletable`）と `GET /creator-types` の
 * `builtin` フラグの両方がここを読む。ここ以外に「消せない役割」の一覧を書かないこと。
 *
 * CREATOR_TYPES から導出しているのは、コードが id を直書きで参照する役割を消せてしまうと、
 * 主著者の割当（`server/routes/contents/create.ts` の 'author'）やファイル形式由来の役割写像
 * （`src/utils/fileMetadata/roleMap.ts` の DEFAULT_ROLE）が FK 違反や未知 id で壊れるから。
 * 参照元は 1 箇所ではない —
 * `grep -rn "'author'" server src --include='*.ts' --include='*.tsx'`
 * で filterBuilder / contentMapper / entityOverview / フロントの取り込み・引き継ぎ・編集ページにも当たる。
 * **id 直書きの参照があるものは builtin から外せない**（外すなら参照を全部消してから）。
 */
export const BUILTIN_CREATOR_TYPE_IDS: ReadonlySet<string> = new Set(
  CREATOR_TYPES.map((t) => t.id)
);

/**
 * Platform（プラットフォーム）はここでは定義しない。
 *
 * 動作に必須ではない（`Content.platformId` は nullable・入力も任意）ので、既定値を
 * 配らずユーザーが `/master/platforms` から自分で登録する運用にしている。開発用の
 * ダミーは `prisma/seed.ts` の `SEED_PLATFORMS` にだけ置くこと。
 */

/** id は autoincrement。**並び順は seed.ts が分割代入で参照する** */
export const TAG_CATEGORIES: { name: string }[] = [
  { name: 'ジャンル' },
  { name: '属性' },
  { name: 'キャラクター' },
  { name: 'その他' }
];
