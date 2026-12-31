import { YesNoField } from './YesNoField';

interface Props {
  value: boolean;
  onChange: (value: boolean) => void;
}

/** タグ編集ダイアログの「成人向け」欄 */
export function TagAdultField({ value, onChange }: Props) {
  return (
    <YesNoField
      label='成人向け'
      note='あり にすると、R18 の作品を見られないユーザーにはこのタグが表示されません'
      value={value}
      onChange={onChange}
    />
  );
}
