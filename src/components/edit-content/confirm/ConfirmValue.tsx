import { ImageOff, Star } from 'lucide-react';
import { SquareThumb } from '../../common/SquareThumb';
import { PeopleAvatar } from '../../people/PeopleAvatar';
import { cn } from '../../../lib/utils';
import type { ConfirmValue as ConfirmValueModel } from './buildEditConfirmView';
import {
  resolveConfirmEntityVisual,
  type ConfirmEntityRef,
  type ConfirmEntitySources
} from './confirmEntityVisual';

const AVATAR_KIND = {
  publishers: 'publisher',
  creators: 'creator',
  series: 'series',
  platforms: 'platform'
} as const;

interface EntityProps {
  entityRef: ConfirmEntityRef;
  sources: ConfirmEntitySources;
  kindLabel?: string;
  className?: string;
}

/** 16px の角丸アイコン（画像があれば画像、無ければ頭文字）+ 名前 */
export function ConfirmEntity({ entityRef, sources, kindLabel, className }: EntityProps) {
  const { imageUrl } = resolveConfirmEntityVisual(entityRef, sources);
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5', className)}>
      <PeopleAvatar
        kind={AVATAR_KIND[entityRef.kind]}
        id={entityRef.id ?? 0}
        name={entityRef.name}
        imageUrl={imageUrl}
        className='size-4 rounded-sm border border-border text-[11px] leading-3.5 font-bold text-muted-foreground'
      />
      <span className='min-w-0 break-words'>
        {kindLabel && <span className='mr-1 text-muted-foreground'>{kindLabel}</span>}
        {entityRef.name}
      </span>
    </span>
  );
}

interface Props {
  value: ConfirmValueModel;
  sources: ConfirmEntitySources;
  className?: string;
}

/** 変更前 / 変更後の値 1 つの描画 */
export function ConfirmValue({ value, sources, className }: Props) {
  switch (value.type) {
    case 'empty':
      return <span className={cn('text-muted-foreground', className)}>未設定</span>;
    case 'text':
      return <span className={cn('break-words', className)}>{value.text}</span>;
    case 'score':
      return value.score === null ? (
        <span className={cn('text-muted-foreground', className)}>未評価</span>
      ) : (
        <span className={cn('inline-flex items-center gap-1', className)}>
          <Star className='size-3.5 fill-current' aria-hidden />
          {value.score}
        </span>
      );
    case 'entity':
      return (
        <ConfirmEntity
          entityRef={value.ref}
          sources={sources}
          kindLabel={value.kindLabel}
          className={className}
        />
      );
    case 'thumb':
      return (
        <span className={cn('inline-block size-10 shrink-0', className)}>
          <SquareThumb
            src={value.url}
            alt='サムネイル'
            className='rounded-sm'
            fallback={<ImageOff className='size-4' aria-hidden />}
          />
        </span>
      );
  }
}
