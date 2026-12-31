import { useState } from 'react';
import { ItemTitle, ItemDescription } from '@/components/ui/item';
import { SelectItem } from '@/components/ui/select';
import { MasterTableLayout } from '@/components/master/MasterTableLayout';
import { MasterItemList } from '@/components/master/MasterItemList';
import { MasterItem } from '@/components/master/MasterItem';
import { EntityFormDialog } from '@/components/master/EntityFormDialog/EntityFormDialog';
import type { FieldDef } from '@/components/master/EntityFormDialog/fields';
import { DeleteConfirmDialog } from '@/components/master/DeleteConfirmDialog';
import { ClearableSelect } from '@/components/common/ClearableSelect';
import { ErrorBanner } from '@/components/common/ErrorBanner';
import { useTermAliases } from '@/hooks/useTermAliases';
import { useMasterEditDelete } from '@/hooks/useMasterEditDelete';
import { useMasterData } from '@/contexts/useMasterData';
import type { TermAlias, SiteTermKind } from '@/services/api';
import { EMPTY_TERM_MESSAGE } from './masterTermAliasesShared';
import { includesMatch } from '@/utils/kanaMatch';
import { MASTER_SEARCH_PLACEHOLDER, matchesRecordId } from '@/utils/masterListFilter';

interface Props {
  kind: SiteTermKind;
  /** 見出し・Select のラベルに使う呼び名（作品形式 / レーティング） */
  label: string;
  sourceTermPlaceholder: string;
  /** プラットフォーム絞り込みは3タブ共通で保持する。タブ切り替えでも消えない */
  platformId: number | null;
  onPlatformIdChange: (id: number | null) => void;
}

interface TermSubmit {
  sourceTerm: string;
  targetId: string;
}

/** 寄せ先の表示名。マスタから消えていれば targetId を出して分かるようにする */
function targetLabelOf(alias: TermAlias): string {
  return alias.target ?? `（削除済み: ${alias.targetId}）`;
}

/**
 * 用語対応表（作品形式 / レーティング。/master/role-aliases の該当タブ）。
 * 採録のサイト表記（sourceTerm）→ ContentType または MaturityRating。役割タブと同じ形の CRUD
 */
export function MasterTermAliasesTab({
  kind,
  label,
  sourceTermPlaceholder,
  platformId,
  onPlatformIdChange
}: Props) {
  const masterData = useMasterData();
  const list = useTermAliases(kind, platformId);
  const [search, setSearch] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // 常に削除できるので理由は無い。失敗は編集ダイアログの中に出る
  const { editTarget, openEdit, closeEdit, editActions, deleteTarget, deleteConfirm } =
    useMasterEditDelete<TermAlias>({
      deleteFn: (a) => list.deleteTermAlias(a.id),
      deleteFallback: '対応の削除に失敗しました'
    });

  const targetChoices =
    kind === 'workFormat' ? masterData.contentTypes : masterData.maturityRatings;
  const targetOptions = targetChoices.map((t) => ({ value: t.id, label: t.name }));
  const platformOptions = masterData.platforms.map((p) => ({ value: p.id, label: p.name }));

  const editFields: FieldDef[] = [
    {
      kind: 'text',
      key: 'sourceTerm',
      label: 'サイトの表記',
      placeholder: sourceTermPlaceholder,
      required: true
    },
    {
      kind: 'select',
      key: 'targetId',
      label,
      options: targetOptions,
      placeholder: `${label}を選ぶ`,
      required: true
    }
  ];
  // platformId / kind は鍵の一部で変更不可（変えたければ削除して作り直す）。作成時だけ選ぶ
  const createFields: FieldDef[] = [
    {
      kind: 'select',
      key: 'platformId',
      label: 'プラットフォーム',
      options: platformOptions,
      placeholder: 'プラットフォームを選ぶ',
      required: true
    },
    ...editFields
  ];

  const q = search.trim();
  const filtered = list.aliases.filter(
    (a) => includesMatch(`${a.sourceTerm} ${a.target ?? ''}`, q) || matchesRecordId(a.id, q)
  );

  // 失敗は throw して EntityFormDialog に入力を残させる（reset を飛ばす契約）
  const handleCreate = async (data: TermSubmit & { platformId: number }) => {
    try {
      await list.createTermAlias({ ...data, kind });
      setFormError(null);
      setIsAddOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '対応の作成に失敗しました');
      throw err;
    }
  };

  const handleUpdate = async (data: TermSubmit) => {
    if (!editTarget) return;
    try {
      await list.updateTermAlias(editTarget.id, data);
      setFormError(null);
      closeEdit();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '対応の更新に失敗しました');
      throw err;
    }
  };

  const platformFilter = (
    <ClearableSelect
      value={list.platformId === null ? '' : String(list.platformId)}
      onValueChange={(v) => {
        const id = Number(v);
        list.setPlatformId(id);
        onPlatformIdChange(id);
      }}
      onClear={() => {
        list.setPlatformId(null);
        onPlatformIdChange(null);
      }}
      placeholder='すべてのプラットフォーム'
      triggerAriaLabel='プラットフォームで絞り込み'
      clearAriaLabel='プラットフォームの絞り込みを解除'
      size='sm'
      triggerClassName='w-52 bg-card'
    >
      {masterData.platforms.map((p) => (
        <SelectItem key={p.id} value={p.id}>
          {p.name}
        </SelectItem>
      ))}
    </ClearableSelect>
  );

  return (
    <>
      {/* 一覧の取得失敗だけを出す（削除などの操作の失敗は編集ダイアログの中） */}
      <ErrorBanner error={list.error} onDismiss={() => undefined} />
      <div className='flex-1 min-h-0'>
        <MasterTableLayout
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder={MASTER_SEARCH_PLACEHOLDER}
          actions={platformFilter}
          onAdd={() => setIsAddOpen(true)}
        >
          <MasterItemList
            isLoading={list.isLoading}
            isEmpty={filtered.length === 0}
            search={search}
            emptyMessage={EMPTY_TERM_MESSAGE}
          >
            {filtered.map((a) => (
              <MasterItem key={a.id} onOpen={() => openEdit(a)}>
                <ItemTitle>
                  {a.sourceTerm} → {targetLabelOf(a)}
                </ItemTitle>
                <ItemDescription>{a.platform}</ItemDescription>
              </MasterItem>
            ))}
          </MasterItemList>
        </MasterTableLayout>
      </div>

      <EntityFormDialog
        open={isAddOpen}
        onOpenChange={(open) => {
          setIsAddOpen(open);
          if (!open) setFormError(null);
        }}
        title='対応を追加'
        fields={createFields}
        mapToSubmit={({ values }) => ({
          platformId: Number(values['platformId']),
          sourceTerm: String(values['sourceTerm'] ?? '').trim(),
          targetId: String(values['targetId'] ?? '')
        })}
        onSubmit={handleCreate}
        error={formError}
      />

      <EntityFormDialog
        key={editTarget?.id ?? 'edit'}
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            closeEdit();
            setFormError(null);
          }
        }}
        title={`対応を編集（${label} / ${editTarget?.platform ?? ''}）`}
        recordId={editTarget?.id}
        fields={editFields}
        initialValues={(editTarget ?? undefined) as Record<string, unknown> | undefined}
        mapToSubmit={({ values }) => ({
          sourceTerm: String(values['sourceTerm'] ?? '').trim(),
          targetId: String(values['targetId'] ?? '')
        })}
        onSubmit={handleUpdate}
        error={formError}
        actions={editActions}
      />

      <DeleteConfirmDialog
        {...deleteConfirm}
        entityName={
          deleteTarget ? `${deleteTarget.sourceTerm} → ${targetLabelOf(deleteTarget)}` : ''
        }
      />
    </>
  );
}
