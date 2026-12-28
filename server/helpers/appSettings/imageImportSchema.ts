import { z } from 'zod';

/** 長辺の上限 px の値域（設定 UI も import する） */
export const IMAGE_IMPORT_MAX_SIZE_MIN = 64;
export const IMAGE_IMPORT_MAX_SIZE_MAX = 8192;
/** WebP 品質の値域 */
export const IMAGE_IMPORT_QUALITY_MIN = 1;
export const IMAGE_IMPORT_QUALITY_MAX = 100;

export const DEFAULT_ICON_MAX_SIZE = 512;
export const DEFAULT_BANNER_MAX_SIZE = 1600;
export const DEFAULT_WEBP_QUALITY = 80;

const resizeSchema = (defaultMax: number) =>
  z
    .object({
      enabled: z.boolean().default(false),
      maxSize: z
        .number()
        .int()
        .min(IMAGE_IMPORT_MAX_SIZE_MIN)
        .max(IMAGE_IMPORT_MAX_SIZE_MAX)
        .default(defaultMax)
    })
    .strict();

const webpSchema = z
  .object({
    enabled: z.boolean().default(false),
    quality: z
      .number()
      .int()
      .min(IMAGE_IMPORT_QUALITY_MIN)
      .max(IMAGE_IMPORT_QUALITY_MAX)
      .default(DEFAULT_WEBP_QUALITY)
  })
  .strict();

const targetSchema = (defaultMax: number) =>
  z
    .object({
      resize: resizeSchema(defaultMax).default(() => ({ enabled: false, maxSize: defaultMax })),
      webp: webpSchema.default(() => ({ enabled: false, quality: DEFAULT_WEBP_QUALITY }))
    })
    .strict();

const defaultTarget = (maxSize: number) => ({
  resize: { enabled: false, maxSize },
  webp: { enabled: false, quality: DEFAULT_WEBP_QUALITY }
});

/**
 * 取り込む画像（アイコン・バナー）の加工設定（`data/settings.json` の imageImport）。
 * 既定はすべて OFF = 受け取った画像をそのまま保存する。
 */
export const imageImportSettingsSchema = z
  .object({
    icon: targetSchema(DEFAULT_ICON_MAX_SIZE).default(() => defaultTarget(DEFAULT_ICON_MAX_SIZE)),
    banner: targetSchema(DEFAULT_BANNER_MAX_SIZE).default(() =>
      defaultTarget(DEFAULT_BANNER_MAX_SIZE)
    )
  })
  .strict();

export type ImageImportSettings = z.infer<typeof imageImportSettingsSchema>;
export type ImageImportTargetSettings = ImageImportSettings['icon'];

/** 出荷時デフォルト（読み取り専用の基準。コピーして使う） */
export const defaultImageImportSettings: ImageImportSettings = {
  icon: defaultTarget(DEFAULT_ICON_MAX_SIZE),
  banner: defaultTarget(DEFAULT_BANNER_MAX_SIZE)
};

/** 毎回新しいオブジェクトを返す既定値（静的オブジェクトの共有を避ける） */
export const createDefaultImageImportSettings = (): ImageImportSettings => ({
  icon: defaultTarget(DEFAULT_ICON_MAX_SIZE),
  banner: defaultTarget(DEFAULT_BANNER_MAX_SIZE)
});
