import { defaultAppSettings, writeAppSettings } from '../helpers/appSettings';

/** 部分指定。省略した側は既定（OFF）のまま */
export interface ImageImportOverride {
  resize?: { enabled: boolean; maxSize?: number };
  webp?: { enabled: boolean; quality?: number };
}

/**
 * テスト用: 一時 dataDir の settings.json に、アイコンとバナーの画像加工設定を書く。
 * `target` を省略すると両方へ同じ設定を書く。
 */
export async function writeImageImport(
  dataDir: string,
  override: ImageImportOverride,
  target: 'icon' | 'banner' | 'both' = 'both'
): Promise<void> {
  const base = defaultAppSettings.imageImport;
  const patch = (cur: typeof base.icon): typeof base.icon => ({
    resize: { ...cur.resize, ...override.resize },
    webp: { ...cur.webp, ...override.webp }
  });
  await writeAppSettings(dataDir, {
    ...defaultAppSettings,
    imageImport: {
      icon: target === 'banner' ? base.icon : patch(base.icon),
      banner: target === 'icon' ? base.banner : patch(base.banner)
    }
  });
}
