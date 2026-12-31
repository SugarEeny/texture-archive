import { useId, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PublisherIconPicker } from '@/components/master/PublisherIconPicker';
import { useMasterData } from '@/contexts/useMasterData';
import { api } from '@/services/api';
import { ApiError } from '@/services/apiFetch';
import { logger } from '@/utils/logger';

/** 作成された人物。呼び出し側が選択済みへ入れて一覧へ戻すために必要な最小限だけ返す */
export interface EntityPickerCreatedPerson {
  id: number;
  name: string;
  distinguishingText: string | null;
}

export interface EntityPickerCreateFormProps {
  kind: 'creator' | 'publisher';
  /** 検索欄に入っていた文字列を名前の初期値として引き継ぐ */
  initialName: string;
  /** 一覧へ戻る */
  onBack: () => void;
  /** 作成に成功した。呼び出し側が選択済みへ入れて一覧へ戻す */
  onCreated: (person: EntityPickerCreatedPerson) => void;
}

/**
 * 重複（同名）はサーバーが 409 で返す。文言でマッチするとサーバー側の言い回しを変えた瞬間に
 * 黙って壊れるため、`ApiError.status` だけで判定する。
 */
function isDuplicateError(e: unknown): boolean {
  return e instanceof ApiError && e.status === 409;
}

function toErrorMessage(e: unknown, kind: 'creator' | 'publisher'): string {
  if (isDuplicateError(e)) {
    // creator は識別テキストとの組で一意なので、回避策まで示せる
    return kind === 'creator'
      ? '同じ名前が既に登録されています。識別テキストを変えて区別できます。'
      : '同じ名前が既に登録されています。';
  }
  return e instanceof Error ? e.message : '作成に失敗しました';
}

export function EntityPickerCreateForm({
  kind,
  initialName,
  onBack,
  onCreated
}: EntityPickerCreateFormProps) {
  const { refresh: refreshMasterData } = useMasterData();
  const nameId = useId();
  const distinguishingTextId = useId();
  const [name, setName] = useState(initialName);
  const [distinguishingText, setDistinguishingText] = useState('');
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isCreator = kind === 'creator';
  const trimmedName = name.trim();

  async function createPerson(): Promise<EntityPickerCreatedPerson> {
    if (isCreator) {
      const created = await api.createCreator({
        name: trimmedName,
        distinguishingText: distinguishingText.trim() || null
      });
      return {
        id: created.id,
        name: created.name,
        distinguishingText: created.distinguishingText
      };
    }
    const created = await api.createPublisher({ name: trimmedName });
    return { id: created.id, name: created.name, distinguishingText: null };
  }

  async function uploadIcon(id: number, file: File): Promise<void> {
    if (isCreator) await api.uploadCreatorIcon(id, file);
    else await api.uploadPublisherIcon(id, file);
  }

  async function handleCreate(): Promise<void> {
    if (!trimmedName || isCreating) return;
    setError(null);
    setIsCreating(true);

    let created: EntityPickerCreatedPerson;
    try {
      created = await createPerson();
    } catch (e) {
      setError(toErrorMessage(e, kind));
      setIsCreating(false);
      return;
    }

    if (iconFile) {
      try {
        await uploadIcon(created.id, iconFile);
      } catch (e) {
        // 人物自体は作成済み。アイコンだけの失敗で選択を止めると、やり直しが二重登録になる
        logger.warn('EntityPickerCreateForm', 'アイコンのアップロードに失敗しました', {
          id: created.id,
          err: String(e)
        });
      }
    }

    // プラン・契約の作者の選択肢にも出す（選ぶのは待たせない）
    if (isCreator) void refreshMasterData();
    setIsCreating(false);
    onCreated(created);
  }

  return (
    <div className='flex flex-col gap-4 bg-card'>
      <div className='flex items-center gap-1'>
        <Button
          type='button'
          variant='ghost'
          size='icon'
          aria-label='一覧へ戻る'
          className='text-muted-foreground'
          onClick={onBack}
        >
          <ChevronLeft size={16} />
        </Button>
        <h2 className='text-sm font-medium'>
          {isCreator ? 'クリエイターを作成' : 'パブリッシャーを作成'}
        </h2>
      </div>

      <div className='flex flex-col gap-3'>
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor={nameId}>名前</Label>
          <Input
            id={nameId}
            className='bg-background'
            value={name}
            placeholder={isCreator ? 'クリエイター名' : 'パブリッシャー名'}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        {isCreator && (
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor={distinguishingTextId}>識別テキスト</Label>
            <Input
              id={distinguishingTextId}
              className='bg-background'
              value={distinguishingText}
              placeholder='同名と区別するメモ（例: 漫画家）'
              onChange={(e) => setDistinguishingText(e.target.value)}
            />
          </div>
        )}

        <div className='flex flex-col gap-1.5'>
          <Label>アイコン</Label>
          <PublisherIconPicker onFileSelect={setIconFile} />
        </div>
      </div>

      {error && <p className='text-sm text-destructive'>{error}</p>}

      <div className='flex justify-end gap-2 border-t border-border pt-3'>
        <Button type='button' variant='outline' disabled={isCreating} onClick={onBack}>
          戻る
        </Button>
        <Button type='button' disabled={!trimmedName || isCreating} onClick={handleCreate}>
          作成して選択
        </Button>
      </div>
    </div>
  );
}
