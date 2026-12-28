import { z } from 'zod';

/**
 * ダッシュボードの body（グループ / ウィジェットの木）と、ルートが受け取る入力の zod スキーマ。
 *
 * body を Prisma で正規化せず JSON 文字列で持つ理由は schema.prisma の Dashboard のコメント参照。
 * ここが唯一の検証点なので、全オブジェクトを `.strict()` にして未知キーを弾く。
 *
 * **型はフロントからも type-only で再 export される**（src/types/dashboard.ts）。
 * このファイルに Node 固有の import を足さないこと（zod のみ）。
 * 既定値の実体はフロント側に別途プレーンオブジェクトで置き、schema.test.ts が一致を機械強制する。
 */

// ============================================
// 共通
// ============================================

/** グリッド上の矩形。外側はキャンバス座標、内側はグループ相対座標 */
export const gridRectSchema = z
  .object({
    x: z.number().int().min(0).max(200),
    y: z.number().int().min(0).max(500),
    w: z.number().int().min(1).max(200),
    h: z.number().int().min(1).max(500)
  })
  .strict();

/** 任意色は #rrggbb のみ。ライト/ダーク共通で適用される（トークンを外れるため UI 側で警告する） */
const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, '色は #rrggbb 形式で指定してください');

export const boxSurfaceSchema = z.enum(['none', 'card', 'muted', 'accent']);
export const boxBorderSchema = z.enum(['none', 'thin', 'thick', 'custom']);
export const boxRadiusSchema = z.enum(['none', 'sm', 'md', 'lg', 'full']);
export const boxOverflowSchema = z.enum(['clip', 'scroll']);

const boxBorderSidesSchema = z
  .object({
    top: z.boolean().default(true),
    right: z.boolean().default(true),
    bottom: z.boolean().default(true),
    left: z.boolean().default(true)
  })
  .strict();

/**
 * グループ / ウィジェット共通の見た目。
 * surface はトークンのプリセット（既定）で、bg / borderColor は「詳細」を開いたときだけ載る任意色。
 * 任意色が入っていても surface は保持する（詳細を畳んだらプリセットへ戻れるようにするため）。
 */
export const boxStyleSchema = z
  .object({
    surface: boxSurfaceSchema.default('none'),
    bg: hexColorSchema.optional(),
    bgOpacity: z.number().min(0).max(1).default(1),
    border: boxBorderSchema.default('none'),
    borderColor: hexColorSchema.optional(),
    borderSides: boxBorderSidesSchema.default(() => ({
      top: true,
      right: true,
      bottom: true,
      left: true
    })),
    radius: boxRadiusSchema.default('md'),
    overflow: boxOverflowSchema.default('clip'),
    rotate: z.number().min(-180).max(180).default(0)
  })
  .strict();

const defaultBoxStyle = (): z.infer<typeof boxStyleSchema> => boxStyleSchema.parse({});

// ============================================
// ウィジェット
// ============================================

const widgetBase = {
  id: z.string().min(1).max(64),
  layout: gridRectSchema,
  style: boxStyleSchema.default(defaultBoxStyle)
};

/**
 * query は絞り込み + 並び替えを **URL クエリ文字列そのまま**で持つ（`ct=manga&sort=rating:desc`）。
 * customViewSchema.query と同じ設計で、フィルタ項目が増えてもサーバーを直さずに済む。
 * 解決は常に閲覧者の文脈で行われるため、ここに userId 相当は入らない。
 */
const querySchema = z.string().max(2000).default('');

export const contentListWidgetSchema = z
  .object({
    ...widgetBase,
    type: z.literal('content-list'),
    query: querySchema,
    limit: z.number().int().min(1).max(100).default(12),
    display: z.enum(['card', 'tile', 'row']).default('tile'),
    showTitle: z.boolean().default(true),
    showBadge: z.boolean().default(true)
  })
  .strict();

export const contentSingleWidgetSchema = z
  .object({
    ...widgetBase,
    type: z.literal('content-single'),
    mode: z.enum(['fixed', 'slideshow']).default('fixed'),
    /** mode='fixed' のときに飾る作品。未選択は null */
    contentId: z.number().int().positive().nullable().default(null),
    /** mode='slideshow' のときの候補。random は候補を取ってクライアント側でシャッフルする */
    query: querySchema,
    limit: z.number().int().min(1).max(100).default(20),
    order: z.enum(['sequential', 'random']).default('sequential'),
    intervalSec: z.number().int().min(3).max(3600).default(10),
    transition: z.enum(['none', 'fade', 'slide']).default('fade'),
    fit: z.enum(['cover', 'contain']).default('cover'),
    showTitle: z.boolean().default(false)
  })
  .strict();

export const textWidgetSchema = z
  .object({
    ...widgetBase,
    type: z.literal('text'),
    text: z.string().max(2000).default(''),
    size: z.enum(['sm', 'md', 'lg', 'xl']).default('md'),
    align: z.enum(['left', 'center', 'right']).default('left'),
    weight: z.enum(['normal', 'medium', 'bold']).default('normal')
  })
  .strict();

/**
 * href は **アプリ内の絶対パスのみ**（`/contents?list=3` 等）。
 * 外部 URL や `javascript:` を許すと、公開ダッシュボード経由で他ユーザーに任意 URL を踏ませられる。
 */
const internalHrefSchema = z
  .string()
  .min(1)
  .max(500)
  .regex(/^\/(?!\/)[^\s]*$/, 'リンク先はアプリ内のパス（/ で始まる）を指定してください');

export const linkWidgetSchema = z
  .object({
    ...widgetBase,
    type: z.literal('link'),
    items: z
      .array(
        z
          .object({
            id: z.string().min(1).max(64),
            icon: z.string().max(64).default('list-filter'),
            label: z.string().min(1).max(40),
            href: internalHrefSchema
          })
          .strict()
      )
      .max(20)
      .default([])
  })
  .strict();

export const dashboardWidgetSchema = z.discriminatedUnion('type', [
  contentListWidgetSchema,
  contentSingleWidgetSchema,
  textWidgetSchema,
  linkWidgetSchema
]);

export const WIDGET_TYPES = ['content-list', 'content-single', 'text', 'link'] as const;

// ============================================
// グループ / body
// ============================================

/**
 * グループは外側グリッドのアイテム。ウィジェットは必ずグループ配下に入る（裸のウィジェットは無い）。
 *
 * innerCols / innerRows はグループ内グリッドの分解能で、**内側の行高と列幅はどちらもグループの
 * 箱の大きさから逆算される**（キャンバスの fit モードと同じ考え方）。
 * 当初は「セルを正方にすればグループのリサイズで中身が等比スケールする」と考えていたが、
 * それだとグループの高さ（外側 rows × 行高）と中身が必要とする高さ（内側行数 × colWidth）が
 * 独立に決まってしまい、どうリサイズしても一致せず中身が切れる。実機で踏んで方針を変えた。
 */
export const dashboardGroupSchema = z
  .object({
    id: z.string().min(1).max(64),
    layout: gridRectSchema,
    /** 未指定 = 見出しを出さない。単体ウィジェット用の透明グループはこれ */
    title: z.string().max(60).optional(),
    innerCols: z.union([z.literal(6), z.literal(12), z.literal(24)]).default(12),
    innerRows: z.number().int().min(1).max(48).default(6),
    style: boxStyleSchema.default(defaultBoxStyle),
    widgets: z.array(dashboardWidgetSchema).max(40).default([])
  })
  .strict();

export const dashboardBodySchema = z
  .object({
    groups: z.array(dashboardGroupSchema).max(30).default([])
  })
  .strict()
  .superRefine((body, ctx) => {
    const seen = new Set<string>();
    for (const group of body.groups) {
      if (seen.has(group.id)) {
        ctx.addIssue({ code: 'custom', message: `グループ ID が重複しています: ${group.id}` });
      }
      seen.add(group.id);
      for (const widget of group.widgets) {
        if (seen.has(widget.id)) {
          ctx.addIssue({
            code: 'custom',
            message: `ウィジェット ID が重複しています: ${widget.id}`
          });
        }
        seen.add(widget.id);
      }
    }
  });

// ============================================
// キャンバス（Dashboard 行のメタ）
// ============================================

/** 'scroll' = 行高 px 固定で縦に伸びる / 'fit' = 行数を決めて行高を自動算出し1画面に収める */
export const dashboardFitModeSchema = z.enum(['scroll', 'fit']);
/** キャンバスの列数 = グリッドの分解能 */
export const dashboardColsSchema = z.union([z.literal(12), z.literal(24), z.literal(48)]);

const dashboardMetaShape = {
  name: z.string().min(1).max(50),
  icon: z.string().max(64).default('layout-dashboard'),
  isPublic: z.boolean().default(false),
  cols: dashboardColsSchema.default(24),
  fitMode: dashboardFitModeSchema.default('scroll'),
  rowHeight: z.number().int().min(8).max(200).default(40),
  rows: z.number().int().min(2).max(64).default(16),
  allowOverlap: z.boolean().default(false)
};

/** POST /api/dashboards */
export const createDashboardSchema = z
  .object({
    ...dashboardMetaShape,
    body: dashboardBodySchema.default(() => ({ groups: [] }))
  })
  .strict();

/** PUT /api/dashboards/:id — メタ + body を丸ごと差し替える（編集ドロワーからの保存） */
export const putDashboardSchema = createDashboardSchema;

/**
 * PATCH /api/dashboards/:id — メタだけを部分更新する。
 * サイドバーからの共有トグル / リネームは body を持っていないため PUT を使えない。
 */
export const patchDashboardSchema = z
  .object({
    name: dashboardMetaShape.name.optional(),
    icon: z.string().max(64).optional(),
    isPublic: z.boolean().optional(),
    cols: dashboardColsSchema.optional(),
    fitMode: dashboardFitModeSchema.optional(),
    rowHeight: z.number().int().min(8).max(200).optional(),
    rows: z.number().int().min(2).max(64).optional(),
    allowOverlap: z.boolean().optional()
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: '更新する項目がありません' });

/** PUT /api/dashboards/order — 配列の順序がそのまま sortOrder になる */
export const reorderDashboardsSchema = z
  .object({ ids: z.array(z.string().min(1)).max(100) })
  .strict();

// ============================================
// 型
// ============================================

export type GridRect = z.infer<typeof gridRectSchema>;
export type BoxSurface = z.infer<typeof boxSurfaceSchema>;
export type BoxBorder = z.infer<typeof boxBorderSchema>;
export type BoxRadius = z.infer<typeof boxRadiusSchema>;
export type BoxOverflow = z.infer<typeof boxOverflowSchema>;
export type BoxStyle = z.infer<typeof boxStyleSchema>;
export type ContentListWidget = z.infer<typeof contentListWidgetSchema>;
export type ContentSingleWidget = z.infer<typeof contentSingleWidgetSchema>;
export type TextWidget = z.infer<typeof textWidgetSchema>;
export type LinkWidget = z.infer<typeof linkWidgetSchema>;
export type LinkWidgetItem = LinkWidget['items'][number];
export type DashboardWidget = z.infer<typeof dashboardWidgetSchema>;
export type DashboardWidgetType = DashboardWidget['type'];
export type DashboardGroup = z.infer<typeof dashboardGroupSchema>;
export type DashboardBody = z.infer<typeof dashboardBodySchema>;
export type DashboardFitMode = z.infer<typeof dashboardFitModeSchema>;
export type DashboardCols = z.infer<typeof dashboardColsSchema>;
