import { Tabs, TabsList, TabsTrigger } from '../ui/tabs';
import type { ViewerSurface } from '../../types/viewer';

interface Props {
  value: ViewerSurface;
  onChange: (surface: ViewerSurface) => void;
}

/** PC / スマホ(SP) の端末切替タブ。設定画面のビューア設定パネルで使用。 */
export function ViewerSurfaceToggle({ value, onChange }: Props) {
  return (
    <Tabs value={value} onValueChange={(v) => onChange(v as ViewerSurface)}>
      <TabsList className='w-full'>
        <TabsTrigger value='pc' className='flex-1'>
          PC
        </TabsTrigger>
        <TabsTrigger value='sp' className='flex-1'>
          スマホ（SP）
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}
