import { useRef, useState } from 'react';
import { Plus, RotateCcw } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { SelectItem, SelectSeparator } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { ClearableSelect } from '@/components/common/ClearableSelect';
import { api, type MasterData, type PlatformType } from '../../services/api';
import { useMasterData } from '../../contexts/useMasterData';
import { isPlatformSelectableFor } from '../../utils/platformSelectable';
import { contentAddKindLabel } from '../common/contentAddKinds';
import { MODIFIED_INPUT } from '../common/modifiedStyles';
import { NewPlatformDialog } from './NewPlatformDialog';

/** 選択欄の「新規登録」の値。プラットフォームの id（数字）とは重ならない */
const CREATE_VALUE = '__create__';

interface Props {
  value: number | '';
  onChange: (v: number | '') => void;
  platforms: MasterData['platforms'];
  /** 作品の種類。省略した画面では、作る種類が決まらないので「新規登録」を出さない */
  platformTypeFilter?: PlatformType;
  modified?: boolean;
  onReset?: () => void;
}

/** 作品のプラットフォームの欄。無ければその場で登録できる（名前だけ。残りはマスターデータ管理で足す） */
export function PlatformField({
  value,
  onChange,
  platforms,
  platformTypeFilter,
  modified,
  onReset
}: Props) {
  const { refresh } = useMasterData();
  const [dialogOpen, setDialogOpen] = useState(false);
  const createRequestedRef = useRef(false);
  const isSelectable = (type: PlatformType) =>
    !platformTypeFilter || isPlatformSelectableFor(platformTypeFilter, type);
  const selectable = platforms.filter((p) => isSelectable(p.type));

  const handleValueChange = (v: string) => {
    if (v === CREATE_VALUE) createRequestedRef.current = true;
    else onChange(v ? Number(v) : '');
  };

  // 選択欄が閉じ切ってから開く。選んだ時点で開くと、欄へ戻るフォーカスにダイアログの入力欄が負ける
  const handleSelectClosed = () => {
    if (!createRequestedRef.current) return;
    createRequestedRef.current = false;
    setDialogOpen(true);
  };

  // 名前は全種類で一意。この欄に出ない種類とぶつかると理由が分からないので、種類を添えて伝える
  const validateName = (name: string): string | null => {
    const same = platforms.find((p) => p.name === name);
    if (!same) return null;
    return isSelectable(same.type)
      ? '同じ名前がすでにあります。一覧から選んでください'
      : `「${contentAddKindLabel(same.type)}」に登録済みの名前です。別の名前にするか、マスターデータ管理で種類を確認してください`;
  };

  const handleCreate = async (name: string) => {
    if (!platformTypeFilter) return;
    const created = await api.createPlatform({ name, type: platformTypeFilter });
    // 先に一覧を取り直す。選択肢に無い id を選ぶと欄が空に見える
    await refresh();
    onChange(created.id);
    setDialogOpen(false);
  };

  return (
    <div className='space-y-1.5'>
      <div className='flex items-center gap-1.5'>
        <Label>プラットフォーム（任意）</Label>
        {modified && (
          <button
            type='button'
            onClick={onReset}
            className='text-muted-foreground hover:text-foreground'
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>
      <ClearableSelect
        value={value ? String(value) : ''}
        onValueChange={handleValueChange}
        onClear={() => onChange('')}
        onCloseAutoFocus={handleSelectClosed}
        placeholder='選択してください'
        triggerAriaLabel='プラットフォーム'
        clearAriaLabel='プラットフォームをクリア'
        triggerClassName={cn('w-full', modified && MODIFIED_INPUT)}
      >
        {selectable.map((p) => (
          <SelectItem key={p.id} value={String(p.id)}>
            {p.name}
          </SelectItem>
        ))}
        {platformTypeFilter && selectable.length > 0 && <SelectSeparator />}
        {platformTypeFilter && (
          <SelectItem value={CREATE_VALUE}>
            <Plus aria-hidden />
            新規登録
          </SelectItem>
        )}
      </ClearableSelect>
      {platformTypeFilter && selectable.length === 0 && (
        <p className='text-xs text-muted-foreground'>
          まだ登録がありません。欄を開くと登録できます
        </p>
      )}
      {platformTypeFilter && (
        <NewPlatformDialog
          open={dialogOpen}
          kindLabel={contentAddKindLabel(platformTypeFilter)}
          validate={validateName}
          onConfirm={handleCreate}
          onCancel={() => setDialogOpen(false)}
        />
      )}
    </div>
  );
}
