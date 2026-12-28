import { SliderNumberField } from '../common/SliderNumberField';

interface Props {
  value: number;
  onChange: (gap: number) => void;
}

/** 画像間余白コントロール（0–64px）。 */
export function ImageGapField({ value, onChange }: Props) {
  return (
    <SliderNumberField
      label='画像間余白'
      description='見開き・縦読み時に使用'
      value={value}
      min={0}
      max={64}
      step={1}
      unit='px'
      onChange={onChange}
    />
  );
}
