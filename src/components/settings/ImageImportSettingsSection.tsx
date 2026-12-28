import { Image } from 'lucide-react';
import { SettingSwitchRow } from '../viewer/SettingSwitchRow';
import { IntegerSettingRow } from './IntegerSettingRow';
import { SettingsSection } from './SettingsSection';
import { useImageImportSettings, type ImageImportTarget } from '../../hooks/useImageImportSettings';
// 値域はサーバーのスキーマと同じものを読む（写すと片方だけ変わる。zod のみで Node 依存が無い）
import {
  IMAGE_IMPORT_MAX_SIZE_MIN,
  IMAGE_IMPORT_MAX_SIZE_MAX,
  IMAGE_IMPORT_QUALITY_MIN,
  IMAGE_IMPORT_QUALITY_MAX
} from '../../../server/helpers/appSettings/imageImportSchema';

const DESCRIPTION =
  '縮小・WebP 変換をしない場合は、受け取った画像をそのまま保存します（大きな画像が多いと一覧の表示が重くなることがあります）。' +
  '変更はこれから取り込む画像だけに効き、保存済みの画像は変わりません。SVG はそのまま、アニメーション GIF は動きを保ちます。';

const TARGETS: { key: ImageImportTarget; label: string; description: string }[] = [
  {
    key: 'icon',
    label: 'アイコン',
    description: 'プラットフォーム・パブリッシャー・クリエイター・タグのアイコン'
  },
  {
    key: 'banner',
    label: 'バナー',
    description: 'サブスクプランのバナー・クリエイターのカバー'
  }
];

/**
 * 取り込む画像（アイコン・バナー）を縮小・WebP 化するかの設定。既定はどちらも OFF（そのまま保存）。
 * 変更はこれから取り込む画像だけに効く。設定の保存はサーバー側でも requireAdmin で拒否される。
 */
export function ImageImportSettingsSection() {
  return (
    <SettingsSection
      id='import-images'
      title='取り込む画像'
      icon={Image}
      scope='server'
      description={DESCRIPTION}
    >
      <ImageImportFields />
    </SettingsSection>
  );
}

function ImageImportFields() {
  const { settings, loading, patchTarget } = useImageImportSettings();

  if (loading) return <p className='text-sm text-muted-foreground'>読み込み中...</p>;
  if (!settings) {
    return (
      <p className='text-sm text-muted-foreground'>取り込む画像の設定の読み込みに失敗しました</p>
    );
  }

  return (
    <>
      {TARGETS.map(({ key, label, description }) => {
        const { resize, webp } = settings[key];
        return (
          <section key={key} data-setting={label} aria-label={label} className='space-y-3'>
            <div className='space-y-0.5'>
              <h4 className='text-sm font-medium'>{label}</h4>
              <p className='text-xs text-muted-foreground'>{description}</p>
            </div>
            <SettingSwitchRow
              label='縮小する'
              checked={resize.enabled}
              onChange={(v) => patchTarget(key, 'resize', { enabled: v })}
            />
            {resize.enabled && (
              <IntegerSettingRow
                key={resize.maxSize}
                label='長辺の上限'
                unit='px'
                value={resize.maxSize}
                min={IMAGE_IMPORT_MAX_SIZE_MIN}
                max={IMAGE_IMPORT_MAX_SIZE_MAX}
                onCommit={(v) => patchTarget(key, 'resize', { maxSize: v })}
              />
            )}
            <SettingSwitchRow
              label='WebP に変換する'
              checked={webp.enabled}
              onChange={(v) => patchTarget(key, 'webp', { enabled: v })}
            />
            {webp.enabled && (
              <IntegerSettingRow
                key={webp.quality}
                label='品質'
                value={webp.quality}
                min={IMAGE_IMPORT_QUALITY_MIN}
                max={IMAGE_IMPORT_QUALITY_MAX}
                onCommit={(v) => patchTarget(key, 'webp', { quality: v })}
              />
            )}
          </section>
        );
      })}
    </>
  );
}
