import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { SettingSwitchRow } from '../viewer/SettingSwitchRow';
import { SettingValueStepper } from './SettingValueStepper';
import type { ContentsViewTileSettings } from '../../types/contentsView';

const RADIUS_OPTIONS = [
  { value: 'none', label: 'なし' },
  { value: 'sm', label: '小' },
  { value: 'md', label: '中' },
  { value: 'lg', label: '大' }
];

interface Props {
  tile: ContentsViewTileSettings;
  onChange: (patch: Partial<ContentsViewTileSettings>) => void;
}

/**
 * タイル表示専用の見た目設定（角丸・余白・タイトル/バッジ表示）。
 * サイズ（列数/幅）は ContentsViewSizeFields が別途担当する（ContentsViewFields.tsx 参照）。
 */
export function ContentsViewTileFields({ tile, onChange }: Props) {
  return (
    <div className='space-y-2'>
      <ChoiceCardGroup
        label='角丸'
        value={tile.radius}
        onChange={(v) => onChange({ radius: v as ContentsViewTileSettings['radius'] })}
        options={RADIUS_OPTIONS}
      />
      <SettingValueStepper
        label='タイル間の余白'
        value={tile.gapPx}
        min={0}
        max={32}
        step={2}
        unit='px'
        onChange={(v) => onChange({ gapPx: v })}
      />
      <SettingSwitchRow
        label='タイトルを表示'
        checked={tile.showTitle}
        onChange={(v) => onChange({ showTitle: v })}
        description='サムネイルの下に作品名を1行だけ表示します'
      />
      <SettingSwitchRow
        label='バッジを表示'
        checked={tile.showBadge}
        onChange={(v) => onChange({ showBadge: v })}
        description='サムネイル左上に種別・年齢レーティングを表示します'
      />
    </div>
  );
}
