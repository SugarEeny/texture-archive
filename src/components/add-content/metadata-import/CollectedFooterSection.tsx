import { Link } from 'react-router-dom';
import { CheckCard } from '../../common/CheckCard';
import { cn } from '../../../lib/utils';
import type {
  CollectedDialogContext,
  CollectedImportExtras,
  RoleAliasChange
} from '../../../utils/collected/collectedTypes';
import type { TermAliasChange } from '../../../utils/collected/buildTermAliasChanges';

interface Props {
  context: CollectedDialogContext;
  /** 人が選んだ役割のうち、対応表に覚える差分（対応表どおりの行は含まない） */
  aliasChanges: readonly RoleAliasChange[];
  creatorTypes: { id: string; name: string }[];
  /** 人が選んだ作品形式・レーティングのうち、用語対応表に覚える差分 */
  termAliasChanges: readonly TermAliasChange[];
  contentTypes: { id: string; name: string }[];
  maturityRatings: { id: string; name: string }[];
  extras: CollectedImportExtras;
  onExtrasChange: (next: CollectedImportExtras) => void;
}

/** kind ごとに寄せ先の名前を引く。マスタに無ければ id をそのまま出す */
function termTargetName(
  change: TermAliasChange,
  id: string,
  contentTypes: { id: string; name: string }[],
  maturityRatings: { id: string; name: string }[]
): string {
  const list = change.kind === 'workFormat' ? contentTypes : maturityRatings;
  return list.find((x) => x.id === id)?.name ?? id;
}

function termChangeLabel(
  change: TermAliasChange,
  contentTypes: { id: string; name: string }[],
  maturityRatings: { id: string; name: string }[]
): string {
  const name = (id: string) => termTargetName(change, id, contentTypes, maturityRatings);
  return change.from === null
    ? `新しく覚える対応: ${change.sourceTerm} → ${name(change.to)}`
    : `変更: ${change.sourceTerm} ${name(change.from)} → ${name(change.to)}`;
}

/** 警告は枠に置く（design_system 1.4）。必須未入力の注意書きと同じ形 */
const WARNING_BOX = 'rounded-lg border border-warning px-3 py-2 text-xs text-warning';

/** 編集ページで作品が既に別の鍵を持っているか。取り込むと保存で置き換わる */
function keyDiffers(context: CollectedDialogContext): boolean {
  const key = context.existingKey;
  return (
    key !== null && (key.platformId !== context.platformId || key.externalId !== context.externalId)
  );
}

/**
 * 編集中の作品がこの採録の鍵を既に持っている（= linkedContent はその作品自身）。
 * 「既に別の作品に紐付いている」警告ではなく、鍵が変わらない旨の案内にする
 */
function linkedToSelf(context: CollectedDialogContext): boolean {
  const key = context.existingKey;
  return (
    key !== null && key.platformId === context.platformId && key.externalId === context.externalId
  );
}

/**
 * 採録由来のダイアログの下部。鍵の案内・既存の紐付けの警告・「選んだ対応を覚える」。
 * 値の取り込みではなく「保存後に何をするか」の意思をここで受ける
 */
export function CollectedFooterSection({
  context,
  aliasChanges,
  creatorTypes,
  termAliasChanges,
  contentTypes,
  maturityRatings,
  extras,
  onExtrasChange
}: Props) {
  const roleName = (id: string) => creatorTypes.find((ct) => ct.id === id)?.name ?? id;
  const { linkedContent } = context;

  return (
    <section data-testid='collected-footer-section' className='space-y-3'>
      <h3 className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
        採録との紐付け
      </h3>
      <p className='text-xs text-muted-foreground'>
        プラットフォーム / 商品 ID（{context.platformName} / {context.externalId}
        ）は保存後に紐付けます
      </p>

      {linkedContent && linkedToSelf(context) && (
        <p className='text-xs text-muted-foreground'>
          この作品に紐付け済みです（鍵は変わりません）
        </p>
      )}
      {linkedContent && !linkedToSelf(context) && (
        <p className={WARNING_BOX}>
          この採録は既に作品「{linkedContent.title}」{linkedContent.deletedAt && '（ゴミ箱）'}
          に紐付いています。
          <Link to={`/contents/${linkedContent.id}`} className='ml-1 underline'>
            作品を開く
          </Link>
        </p>
      )}
      {keyDiffers(context) && (
        <p className={WARNING_BOX}>
          この作品には別の作品 ID（{context.existingKey?.externalId}
          ）が入っています。取り込むと置き換わります
        </p>
      )}

      <CheckCard
        id='collected-remember-aliases'
        label='選んだ対応を覚える'
        note='次回から同じ表記は自動で入ります'
        checked={extras.rememberAliases}
        onCheckedChange={(next) => onExtrasChange({ ...extras, rememberAliases: next })}
      />
      {(aliasChanges.length > 0 || termAliasChanges.length > 0) && (
        <ul
          className={cn(
            'space-y-0.5 pl-6 text-xs',
            !extras.rememberAliases && 'text-muted-foreground'
          )}
        >
          {aliasChanges.map((c) => (
            <li key={`role-${c.sourceRole}`}>
              {c.from === null
                ? `新しく覚える対応: ${c.sourceRole} → ${roleName(c.to)}`
                : `変更: ${c.sourceRole} ${roleName(c.from)} → ${roleName(c.to)}`}
            </li>
          ))}
          {termAliasChanges.map((c) => (
            <li key={`term-${c.kind}-${c.sourceTerm}`}>
              {termChangeLabel(c, contentTypes, maturityRatings)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
