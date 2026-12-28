import { CopyCheck } from 'lucide-react';
import { SettingSwitchRow } from '../viewer/SettingSwitchRow';
import { useDuplicateSettings, type FingerprintKind } from '../../hooks/useDuplicateSettings';
import { SettingsSection } from './SettingsSection';

interface FingerprintKindRow {
  key: FingerprintKind;
  label: string;
  description: string;
}

/**
 * 種別ごとに 1 行。**まとめて 1 つの ON/OFF にしない**のは計算コストが桁違いで、
 * 「動画だけ切る」が自然な要求になるため（→ appSettings/schema.ts の duplicates）。
 */
const FINGERPRINT_KINDS: FingerprintKindRow[] = [
  {
    key: 'image',
    label: '画像・漫画・CG集・PDF',
    description:
      'ページ画像から知覚ハッシュを計算します。1 ページあたり数ミリ秒で、取り込みへの影響はほとんどありません。'
  },
  {
    key: 'video',
    label: '動画（16フレーム抽出）',
    description:
      '動画から 16 フレームを抜き出して知覚ハッシュを計算します。1 本あたり数秒かかるため、まとめて取り込む間だけ OFF にするのも有効です。'
  },
  {
    key: 'audio',
    label: '音声',
    description:
      '音響指紋を計算します。fpcalc（chromaprint）が必要です。無い環境では自動的に無効になります。'
  }
];

/**
 * ハッシュ計算（重複検出）の節。**サーバー全体の設定**（取り込み時に指紋を計算するか）だけを持つ。
 *
 * OFF はこれから取り込む分にだけ効き、計算済みの指紋は消さない。
 * 変更はサーバー側でも requireAdmin で拒否される。
 */
export function HashSettingsSection() {
  const { settings, loading, setFingerprintOnUpload } = useDuplicateSettings();
  return (
    <SettingsSection
      id='hashes'
      title='ハッシュ計算（重複検出）'
      icon={CopyCheck}
      scope='server'
      description='重複検出に使うハッシュ（知覚ハッシュ・音響指紋）を、作品の取り込み時に計算します。OFF にしても計算済みのハッシュは消えません（これから取り込む分にだけ効きます）。'
    >
      {!settings ? (
        <p className='text-sm text-muted-foreground'>
          {loading ? '読み込み中...' : '重複検出設定の読み込みに失敗しました'}
        </p>
      ) : (
        FINGERPRINT_KINDS.map((kind) => (
          <SettingSwitchRow
            key={kind.key}
            label={kind.label}
            description={kind.description}
            checked={settings.fingerprintOnUpload[kind.key]}
            onChange={(v) => setFingerprintOnUpload(kind.key, v)}
          />
        ))
      )}
    </SettingsSection>
  );
}
