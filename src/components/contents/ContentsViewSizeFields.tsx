import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { SettingValueStepper } from './SettingValueStepper';
import { ContentsViewSizePreview } from './ContentsViewSizePreview';
import { useCurrentContentsViewTier } from '../../hooks/useContentsViewVars';
import { CONTENTS_VIEW_TIER_LABELS, type ContentsViewSize } from '../../utils/contentsView';

const MODE_OPTIONS = [
  { value: 'columns', label: '列数で指定', description: '端末の種類ごとに並べる枚数を決めます' },
  {
    value: 'width',
    label: '幅で指定',
    description: 'カード1枚の幅を決め、画面幅に応じて列数が自動で増減します'
  }
];

const BASIS_OPTIONS = [
  { value: 'min', label: '最小幅', description: 'この幅を下回らない範囲でできるだけ多く並べます' },
  { value: 'max', label: '最大幅', description: 'この幅を超えない範囲でできるだけ少なく並べます' }
];

interface Limits {
  /** 列数モードの上限（カード 10 / タイル 16） */
  columnMax: number;
  widthMin: number;
  widthMax: number;
  widthStep: number;
}

interface Props {
  size: ContentsViewSize;
  onChange: (patch: Partial<ContentsViewSize>) => void;
  /** 実寸プレビューに使うグリッドの実効幅。不明なら null */
  containerWidth: number | null;
  /** 実寸プレビュー・幅モードの列数算出に使う gap（px） */
  gapPx: number;
  limits: Limits;
  /** プレビュー文言・幅ステッパーのラベルに使う単位名（「カード」「タイル」） */
  unitLabel: string;
}

/**
 * サイズ設定（列数 or 幅）フォーム本体。カード / タイルで共用する
 * （ContentsViewFields.tsx から抽出。limits/unitLabel で表示形式ごとの差を吸収する）。
 * 設定は端末ローカルの表示設定ドロワー専用のため、編集するのは「今見ているティア」だけ
 * （他ティアの値を触っても背後のグリッドは変化せず、リアルタイム確認という目的と噛み合わないため）。
 */
export function ContentsViewSizeFields({
  size,
  onChange,
  containerWidth,
  gapPx,
  limits,
  unitLabel
}: Props) {
  const currentTier = useCurrentContentsViewTier();

  return (
    <>
      <ChoiceCardGroup
        label='サイズの決め方'
        value={size.mode}
        onChange={(v) => onChange({ mode: v as 'columns' | 'width' })}
        options={MODE_OPTIONS}
      />

      {size.mode === 'columns' ? (
        <SettingValueStepper
          label={`${CONTENTS_VIEW_TIER_LABELS[currentTier]} の列数`}
          value={size.columns[currentTier]}
          min={1}
          max={limits.columnMax}
          onChange={(v) => onChange({ columns: { ...size.columns, [currentTier]: v } })}
        />
      ) : (
        <div className='space-y-2'>
          <ChoiceCardGroup
            label='幅の基準'
            value={size.width.basis}
            onChange={(v) => onChange({ width: { ...size.width, basis: v as 'min' | 'max' } })}
            options={BASIS_OPTIONS}
          />
          <SettingValueStepper
            label={`${unitLabel}1枚あたりの幅`}
            value={size.width.px}
            min={limits.widthMin}
            max={limits.widthMax}
            step={limits.widthStep}
            unit='px'
            onChange={(v) => onChange({ width: { ...size.width, px: v } })}
          />
        </div>
      )}

      <ContentsViewSizePreview
        size={size}
        gapPx={gapPx}
        containerWidth={containerWidth}
        tier={currentTier}
        unitLabel={unitLabel}
      />
    </>
  );
}
