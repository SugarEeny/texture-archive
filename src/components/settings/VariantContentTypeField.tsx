import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import type { UploadsSettings } from '../../services/uploadSettingsApi';
import { COLLECTED_FILE_KIND_ICONS } from '../../utils/collected/collectedFileKindIcons';
import { COLLECTED_FILE_KIND_LABELS } from '../../utils/collected/collectedFileSetView';
import { COLLECTED_FILE_KIND_VARIANT_OPTIONS } from '../../utils/collected/collectedFileKinds';
import { contentTypeStatsLabel } from '../stats/statsLabels';

type VariantTypes = UploadsSettings['inboxVariantContentTypes'];

/** 設定に持てる種類（動画・本文・その他は合う作品形式が 1 つなので持たない） */
const VARIANT_KINDS = ['images', 'audio'] as const;

interface VariantContentTypeFieldProps {
  value: VariantTypes;
  onChange: (next: VariantTypes) => void;
}

/** 束を差分にするときの、種類ごとの作品形式の既定 */
export function VariantContentTypeField({ value, onChange }: VariantContentTypeFieldProps) {
  return (
    <div
      data-setting='差分にするときの作品形式'
      className='space-y-3 rounded-xl border border-border p-4'
    >
      <div className='space-y-0.5'>
        <p className='text-sm font-medium'>差分にするときの作品形式</p>
        <p className='text-xs text-muted-foreground'>
          差分に載せる作品ファイルの種類ごとに、作る作品の形式を決めます。取り込むたびにダイアログで変えられます。
        </p>
      </div>
      <div className='space-y-1'>
        {VARIANT_KINDS.map((kind) => {
          const Icon = COLLECTED_FILE_KIND_ICONS[kind];
          const { label } = COLLECTED_FILE_KIND_LABELS[kind];
          return (
            <div
              key={kind}
              className='flex items-center gap-3 rounded-lg border border-border px-3 py-1.5'
            >
              <Icon className='size-4 text-muted-foreground' aria-hidden />
              <span className='flex-1 text-sm'>{label}</span>
              <Select
                value={value[kind]}
                onValueChange={(next) => onChange({ ...value, [kind]: next })}
              >
                <SelectTrigger aria-label={label} className='w-36 shrink-0'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COLLECTED_FILE_KIND_VARIANT_OPTIONS[kind].map((id) => (
                    <SelectItem key={id} value={id}>
                      {contentTypeStatsLabel(id).label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          );
        })}
      </div>
      <p className='text-xs text-muted-foreground'>
        本体の作品形式が合うときは本体に合わせます。動画・本文・その他は合う形式が 1
        つなので、設定はありません。
      </p>
    </div>
  );
}
