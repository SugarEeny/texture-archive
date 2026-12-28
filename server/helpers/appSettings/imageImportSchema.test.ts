// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  imageImportSettingsSchema,
  defaultImageImportSettings,
  IMAGE_IMPORT_MAX_SIZE_MIN,
  IMAGE_IMPORT_MAX_SIZE_MAX,
  IMAGE_IMPORT_QUALITY_MIN,
  IMAGE_IMPORT_QUALITY_MAX
} from './imageImportSchema';
import { appSettingsSchema } from './schema';
import { defaultAppSettings } from './defaults';

/** imageImport キーを持たない旧世代の設定ファイル相当 */
const legacySettings = () => {
  const { imageImport: omitted, ...rest } = defaultAppSettings;
  void omitted;
  return rest;
};

describe('imageImportSettingsSchema', () => {
  it('空オブジェクトからすべて OFF の既定値（512 / 1600 / 80）が補われる', () => {
    expect(imageImportSettingsSchema.parse({})).toEqual({
      icon: { resize: { enabled: false, maxSize: 512 }, webp: { enabled: false, quality: 80 } },
      banner: { resize: { enabled: false, maxSize: 1600 }, webp: { enabled: false, quality: 80 } }
    });
    expect(defaultImageImportSettings.icon.resize.enabled).toBe(false);
  });

  it('値域の端は通り、外側は失敗する', () => {
    const withSize = (maxSize: number) => ({ icon: { resize: { enabled: true, maxSize } } });
    const withQ = (quality: number) => ({ banner: { webp: { enabled: true, quality } } });
    const ok = (v: unknown) => imageImportSettingsSchema.safeParse(v).success;
    expect(ok(withSize(IMAGE_IMPORT_MAX_SIZE_MIN))).toBe(true);
    expect(ok(withSize(IMAGE_IMPORT_MAX_SIZE_MIN - 1))).toBe(false);
    expect(ok(withSize(IMAGE_IMPORT_MAX_SIZE_MAX))).toBe(true);
    expect(ok(withSize(IMAGE_IMPORT_MAX_SIZE_MAX + 1))).toBe(false);
    expect(ok(withQ(IMAGE_IMPORT_QUALITY_MIN))).toBe(true);
    expect(ok(withQ(IMAGE_IMPORT_QUALITY_MIN - 1))).toBe(false);
    expect(ok(withQ(IMAGE_IMPORT_QUALITY_MAX))).toBe(true);
    expect(ok(withQ(IMAGE_IMPORT_QUALITY_MAX + 1))).toBe(false);
  });

  it('小数は失敗する', () => {
    const ok = (v: unknown) => imageImportSettingsSchema.safeParse(v).success;
    expect(ok({ icon: { resize: { maxSize: 512.5 } } })).toBe(false);
    expect(ok({ icon: { webp: { quality: 80.5 } } })).toBe(false);
  });

  it('各階層の未知キーは失敗する', () => {
    const ok = (v: unknown) => imageImportSettingsSchema.safeParse(v).success;
    expect(ok({ extra: 1 })).toBe(false);
    expect(ok({ icon: { extra: 1 } })).toBe(false);
    expect(ok({ icon: { resize: { extra: 1 } } })).toBe(false);
    expect(ok({ banner: { webp: { extra: 1 } } })).toBe(false);
  });

  it('補った結果は毎回別オブジェクト', () => {
    const a = imageImportSettingsSchema.parse({});
    const b = imageImportSettingsSchema.parse({});
    expect(a).not.toBe(b);
    expect(a.icon).not.toBe(b.icon);
    expect(a.icon.resize).not.toBe(b.icon.resize);
    expect(a.banner.webp).not.toBe(b.banner.webp);
  });
});

describe('appSettingsSchema の imageImport', () => {
  it('imageImport の無い設定が version 15 のまま既定で補われる', () => {
    const result = appSettingsSchema.safeParse(legacySettings());
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.version).toBe(15);
      expect(result.data.imageImport).toEqual(defaultImageImportSettings);
    }
  });

  it('defaultAppSettings に既定が入り、パース結果ごとに別オブジェクト', () => {
    expect(defaultAppSettings.imageImport).toEqual(defaultImageImportSettings);
    expect(defaultAppSettings.imageImport).not.toBe(defaultImageImportSettings);
    const a = appSettingsSchema.parse(legacySettings());
    const b = appSettingsSchema.parse(legacySettings());
    expect(a.imageImport).not.toBe(b.imageImport);
    expect(a.imageImport.icon.resize).not.toBe(b.imageImport.icon.resize);
  });
});
