import { memo, type ComponentProps } from 'react';
import { cn } from '../../../lib/utils';
import { PayeeCreatorField } from './PayeeCreatorField';

type FieldProps = Omit<ComponentProps<typeof PayeeCreatorField>, 'label'>;

/**
 * 詳細の最上部「マスタのクリエイター」の欄。**常にセレクト**（選ぶ / 変える / 作る）で、
 * 決済・プラン・プロフィールの 3 タブが同じ対応を共有する。
 * 見出し + セレクト + 状態タグ + 作るリンクは `PayeeCreatorField` と同じで、共通の対応であることを注記する。
 * `disabled` は確定中・案の読み込み中（コンテナの busy）。
 * 未対応（未選択）の間は 3 タブとも確定できないので、欄を警告の枠で囲み、注記で選ぶか作るよう促す。
 */
export const CreatorMappingField = memo(function CreatorMappingField(props: FieldProps) {
  const missing = props.selected === null;
  return (
    <div
      data-testid='creator-mapping-field'
      className={cn('flex flex-col gap-1.5', missing && 'rounded-xl border border-warning p-3')}
    >
      <PayeeCreatorField {...props} label='マスタのクリエイター' />
      {missing ? (
        <p className='text-xs text-warning'>クリエイターが未対応です。選ぶか作ると確定できます。</p>
      ) : (
        <p className='text-xs text-muted-foreground'>決済・プラン・プロフィールに共通の対応。</p>
      )}
    </div>
  );
});
