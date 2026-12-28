import { z } from 'zod';
import { MAX_FILES_PER_SET } from './fileSetPaths';

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;

/**
 * 採録の封筒に添える「実体ファイルの宣言」（`files`）の zod スキーマ。
 *
 * 実ファイルそのものはここでは運ばない。拡張は封筒と一緒に「何をいくつ、どういう順で
 * 送るつもりか」だけを宣言する（`bytes` / `sha256` のペアを作品内の順序で並べた配列）。
 * 実ファイルは後段（tusd 経由の別口）で1ファイルずつ届く。順序は配列の位置だけで運ぶ
 * （保存名の割り当ては `fileSetPaths.ts` 参照）。`name`（audio / video / other のみ）は
 * 画面に見せるための元の名前で、順序にも保存名にも使わない。
 *
 * ## kind ごとの上限は表で持つ
 * 今は images（原寸画像の連番）と text（本文テキスト）だけだが、動画を足す時期が来る。
 * 上限を if 分岐に埋め込まず `COLLECTED_FILE_KIND_LIMITS` の1行として持たせておけば、
 * 動画を足す時はこの表に1行足すだけで済む。
 *
 * ## kind 固有の上限は JSON Schema に出ない
 * 件数上限・1ファイルあたりのバイト数上限は `kind` に依存する条件なので `superRefine` で
 * 検証しており、`z.toJSONSchema` は custom refine を表現できない（`currency` の ISO 4217
 * 判定と同じ扱い。`scripts/export-inbox-schema.ts` 参照）。拡張側はこのファイルの表の値を
 * 読み、送信前に自前で判定すること。
 */

/**
 * kind ごとの上限（§14-6 の表）。`maxSetBytes` は 1 束（1 作品分の宣言）の合計バイト数。
 * `acceptsName` は要素に元のファイル名（`name`）を付けられる kind。
 * `maxItems` は `MAX_FILES_PER_SET`（保存名の桁数と配列の `.max()`）以下にすること
 */
export const COLLECTED_FILE_KIND_LIMITS = {
  /**
   * 原寸画像の連番（png / jpeg / webp / gif / psd / clip）。1 ファイルの上限は形式によらず
   * 同じ（宣言の時点では形式が分からず、大きな gif も来るため。通常のアップロードにも画像だけの上限は無い）
   */
  images: {
    maxItems: MAX_FILES_PER_SET,
    maxBytesPerFile: 2 * GIB,
    maxSetBytes: 8 * GIB,
    acceptsName: false
  },
  /** 本文テキスト。作品につき1ファイルのみ */
  text: { maxItems: 1, maxBytesPerFile: 8 * MIB, maxSetBytes: 8 * MIB, acceptsName: false },
  /** 音声（mp3 / wav / flac / m4a / ogg をマジックバイトで判定） */
  audio: { maxItems: 200, maxBytesPerFile: 2 * GIB, maxSetBytes: 8 * GIB, acceptsName: true },
  /** 動画（mp4 / m4v / mov / webm / mkv をマジックバイトで判定） */
  video: { maxItems: 50, maxBytesPerFile: 8 * GIB, maxSetBytes: 16 * GIB, acceptsName: true },
  /** その他の添付。中身は検証せず大きさと SHA-256 だけ照合して保管する */
  other: { maxItems: 100, maxBytesPerFile: 2 * GIB, maxSetBytes: 8 * GIB, acceptsName: true }
} as const satisfies Record<
  string,
  { maxItems: number; maxBytesPerFile: number; maxSetBytes: number; acceptsName: boolean }
>;

export type CollectedFileKind = keyof typeof COLLECTED_FILE_KIND_LIMITS;

/** z.enum に渡すための値配列（COLLECTED_FILE_KIND_LIMITS のキーと同期させる） */
const KIND_VALUES = Object.keys(COLLECTED_FILE_KIND_LIMITS) as [
  CollectedFileKind,
  ...CollectedFileKind[]
];

/**
 * 宣言1件分。ファイル名は持たない — 配列内の位置が順序のすべて。
 *
 * `bytes` は「正の安全な整数」のみ。浮動小数点の誤差・0・負値・`Number.MAX_SAFE_INTEGER`
 * を超える値は、実ファイル到着時のサイズ突き合わせで壊れるため受け付けない。
 */
export const collectedFileItemSchema = z
  .object({
    bytes: z
      .number({ message: 'files.items[].bytes は数値で指定してください' })
      .int({ message: 'files.items[].bytes は整数で指定してください' })
      .positive({ message: 'files.items[].bytes は正の値で指定してください' })
      .max(Number.MAX_SAFE_INTEGER, { message: 'files.items[].bytes が大きすぎます' }),
    /** 小文字16進数64桁固定（SHA-256）。実ファイル到着時の検証鍵になる */
    sha256: z
      .string({ message: 'files.items[].sha256 は文字列で指定してください' })
      .regex(/^[0-9a-f]{64}$/, {
        message: 'files.items[].sha256 は小文字16進数64桁で指定してください'
      }),
    /**
     * 元の作品での 1 始まりのページ番号（任意）。一部のページだけを送る時に、何ページ目だったかを
     * 残すためのもの。並び順は今までどおり配列の位置で決まり、これは順序に使わない。
     * 「全要素に付ける / どれにも付けない」・昇順・images 限定は宣言全体の規則なので
     * `collectedFilesSchema` の superRefine で判定する
     */
    page: z
      .number({ message: 'files.items[].page は数値で指定してください' })
      .int({ message: 'files.items[].page は整数で指定してください' })
      .positive({ message: 'files.items[].page は 1 以上で指定してください' })
      .max(Number.MAX_SAFE_INTEGER, { message: 'files.items[].page が大きすぎます' })
      .optional(),
    /**
     * 元のファイル名（任意。audio / video / other だけ）。NFC にそろえて 255 文字まで。
     * 制御文字・`/`・`\\` は不可。保管して画面に見せるだけで、ディスク上の名前には使わない。
     * 宣言の同一性（manifest）には入れない（名前だけ直しても送り直しにならない）。
     * kind の制限は宣言全体の規則なので `collectedFilesSchema` の superRefine で判定する
     */
    name: z
      .string({ message: 'files.items[].name は文字列で指定してください' })
      .transform((value) => value.normalize('NFC'))
      .pipe(
        z
          .string()
          .min(1, { message: 'files.items[].name は1文字以上で指定してください' })
          .max(255, { message: 'files.items[].name は255文字以内で指定してください' })
          .refine((value) => !hasForbiddenNameChar(value), {
            message: 'files.items[].name に制御文字・/・\\ は使えません'
          })
      )
      .optional()
  })
  .strict();

/**
 * `page` の宣言全体の規則。問題が無ければ null、あれば 400 の文言を返す。
 * - どれにも付いていなければ今までどおり（位置 = 1, 2, 3… とみなす）
 * - 付けるなら全要素に（一部だけだと、付いていない要素の番号が決められない）
 * - 厳密な昇順（並び順は配列の位置なので、番号と矛盾させない。重複もここで弾く）
 * - images だけ（text は 1 ファイルで、ページを選んで送ることが無い）
 */
function checkPages(value: { kind: CollectedFileKind; items: { page?: number }[] }): string | null {
  const pages = value.items.map((item) => item.page);
  if (pages.every((page) => page === undefined)) return null;
  if (value.kind !== 'images') return 'files.items[].page は kind=images の場合だけ指定できます';
  if (pages.some((page) => page === undefined)) {
    return 'files.items[].page は全要素に付けるか、どれにも付けないかのどちらかにしてください';
  }
  const isAscending = (pages as number[]).every((page, i, all) => i === 0 || all[i - 1] < page);
  return isAscending ? null : 'files.items[].page は重複なしの昇順で指定してください';
}

/** `name` に使えない文字（制御文字 U+0000〜U+001F・U+007F、`/`、`\\`）を含むか */
function hasForbiddenNameChar(value: string): boolean {
  return [...value].some((ch) => {
    const code = ch.charCodeAt(0);
    return code <= 0x1f || code === 0x7f || ch === '/' || ch === '\\';
  });
}

/** `name` を付けられない kind（images / text）に付いていたら 400 の文言を返す */
function checkNames(value: { kind: CollectedFileKind; items: { name?: string }[] }): string | null {
  if (COLLECTED_FILE_KIND_LIMITS[value.kind].acceptsName) return null;
  if (value.items.every((item) => item.name === undefined)) return null;
  return 'files.items[].name は kind=audio / video / other の場合だけ指定できます';
}

/**
 * 実体ファイルの宣言。**`.strict()`**（封筒本体と同じ流儀 — 未知キーは黙って捨てず 400 で弾く）。
 *
 * `items` の最小件数は kind によらず1（0件なら `files` 自体を封筒から省くのが正しい形）。
 * 件数・1ファイルあたりのバイト数・合計バイト数の上限は kind ごとに違うため、
 * 配列レベルの `.max()` では表現しきれず `superRefine` で判定する。
 */
export const collectedFilesSchema = z
  .object({
    kind: z.enum(KIND_VALUES, {
      message: `files.kind は ${KIND_VALUES.join(' / ')} のいずれかで指定してください`
    }),
    items: z
      .array(collectedFileItemSchema)
      .min(1, { message: 'files.items は1件以上指定してください' })
      .max(MAX_FILES_PER_SET, {
        message: `files.items は${MAX_FILES_PER_SET}件以内で指定してください`
      })
  })
  .strict()
  .superRefine((value, ctx) => {
    const limits = COLLECTED_FILE_KIND_LIMITS[value.kind];
    if (value.items.length > limits.maxItems) {
      ctx.addIssue({
        code: 'custom',
        path: ['items'],
        message: `files.items は kind=${value.kind} の場合${limits.maxItems}件以内で指定してください`
      });
    }
    let totalBytes = 0;
    value.items.forEach((entry, index) => {
      totalBytes += entry.bytes;
      if (entry.bytes > limits.maxBytesPerFile) {
        ctx.addIssue({
          code: 'custom',
          path: ['items', index, 'bytes'],
          message: `files.items[${index}].bytes は kind=${value.kind} の場合${limits.maxBytesPerFile}バイト以内で指定してください`
        });
      }
    });
    if (totalBytes > limits.maxSetBytes) {
      ctx.addIssue({
        code: 'custom',
        path: ['items'],
        message: `files の合計バイト数は kind=${value.kind} の場合${limits.maxSetBytes}バイト以内で指定してください`
      });
    }
    const nameIssue = checkNames(value);
    if (nameIssue !== null) ctx.addIssue({ code: 'custom', path: ['items'], message: nameIssue });
    const pageIssue = checkPages(value);
    if (pageIssue !== null) ctx.addIssue({ code: 'custom', path: ['items'], message: pageIssue });
  });

/** 1 採録に添えられる束の数の上限（kind の種類数。重複不可なので 5 を超えない） */
export const MAX_FILE_SETS_PER_COLLECTED = Object.keys(COLLECTED_FILE_KIND_LIMITS).length;

/**
 * 封筒の `files`。今までの 1 つのオブジェクトに加え、kind ごとの配列でも受ける（§14-2）。
 * 配列は kind の重複を 400 にする（1 採録・1 kind につき束は 1 つ）。
 * 配列の各要素は `collectedFilesSchema` なので、上限・`name`・`page` の規則は同じ
 */
export const collectedFilesDeclarationSchema = z.union([
  collectedFilesSchema,
  z
    .array(collectedFilesSchema)
    .min(1, { message: 'files は1件以上指定してください' })
    .max(MAX_FILE_SETS_PER_COLLECTED, {
      message: `files は${MAX_FILE_SETS_PER_COLLECTED}件以内で指定してください`
    })
    .superRefine((value, ctx) => {
      const seen = new Set<string>();
      value.forEach((entry, index) => {
        if (seen.has(entry.kind)) {
          ctx.addIssue({
            code: 'custom',
            path: [index, 'kind'],
            message: `files の kind が重複しています: ${entry.kind}`
          });
        }
        seen.add(entry.kind);
      });
    })
]);

export type CollectedFileItem = z.infer<typeof collectedFileItemSchema>;
export type CollectedFiles = z.infer<typeof collectedFilesSchema>;
export type CollectedFilesDeclaration = z.infer<typeof collectedFilesDeclarationSchema>;
