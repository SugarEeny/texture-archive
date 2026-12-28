import { useEffect, useRef, useState } from 'react';
import { relationsApi } from '../../services/api/relationsApi';
import { logger } from '../../utils/logger';
import type { ContentDetail } from '../../types/ui';
import type { ContentRelationDto, ContentRelationsPayload } from '../../types/contentRelation';
import type { RelationDialogMode, RelationSubmission } from './relationForm';

type Source = Pick<ContentDetail, 'id' | 'relations' | 'nextWork' | 'childVariants'>;

interface DialogState {
  contentId: number;
  open: boolean;
  mode: RelationDialogMode;
  /** edit / replace の対象。add では使わない */
  relationId?: number;
}

const INITIAL_DIALOG: DialogState = { contentId: 0, open: false, mode: { type: 'add' } };

/**
 * 作品詳細の関連付け。表示する値と、追加・編集・置き換え・解除を持つ。
 *
 * **表示の差し替えはこの階層に 1 つだけ置く。** 「続きの作品」カードと関連タブが別々に持つと、
 * 片方が解除した行を出し続ける。詳細全体は取り直さず、書き込みの応答で上書きする。
 *
 * **上書きは元にした応答（`content.relations`）と組で持つ。** 別の作品へ移る・取り直すと
 * 参照が変わるので、前の値は自然に捨てられる。
 */
export function useContentRelations(content: Source) {
  const [override, setOverride] = useState<{
    base: ContentRelationDto[];
    payload: ContentRelationsPayload;
  } | null>(null);
  const view = override?.base === content.relations ? override.payload : content;

  const latestRef = useRef(content);
  useEffect(() => {
    latestRef.current = content;
  }, [content]);

  // 前の書き込みの応答を待ってから次を送る。応答は一覧の全体なので、前後すると古い値で上書きする
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const write = (request: () => Promise<ContentRelationsPayload>): Promise<void> => {
    const contentId = content.id;
    const run = queueRef.current
      .catch(() => undefined)
      .then(async () => {
        const payload = await request();
        if (latestRef.current.id !== contentId) return;
        setOverride({ base: latestRef.current.relations, payload });
      });
    queueRef.current = run;
    return run;
  };

  const [dialogState, setDialog] = useState<DialogState>(INITIAL_DIALOG);
  const dialog = {
    ...dialogState,
    open: dialogState.open && dialogState.contentId === content.id
  };
  const openDialog = (mode: RelationDialogMode, relationId?: number) =>
    setDialog({ contentId: content.id, open: true, mode, relationId });

  const submit = (submission: RelationSubmission) => {
    const contentId = content.id;
    if (submission.type === 'add') {
      return write(() => relationsApi.addRelation(contentId, submission.input));
    }
    const relationId = dialog.relationId as number;
    return write(() => relationsApi.updateRelation(contentId, relationId, submission.patch));
  };

  const [removing, setRemoving] = useState<{
    contentId: number;
    target: ContentRelationDto | null;
    error: string | null;
  }>({ contentId: 0, target: null, error: null });
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const current = removing.contentId === content.id ? removing : null;

  const confirmRemove = () => {
    const target = current?.target;
    if (!target || busyRef.current) return;
    const contentId = content.id;
    busyRef.current = true;
    setBusy(true);
    void write(() => relationsApi.removeRelation(contentId, target.id))
      .then(() => setRemoving({ contentId, target: null, error: null }))
      .catch((err: unknown) => {
        logger.error('relations', '関連付けの解除に失敗しました', err, { contentId });
        const message = err instanceof Error ? err.message : '関連付けを解除できませんでした';
        setRemoving({ contentId, target: null, error: message });
      })
      .finally(() => {
        busyRef.current = false;
        setBusy(false);
      });
  };

  return {
    relations: view.relations,
    nextWork: view.nextWork,
    /** 開いている作品の家族（本体とバリアント） */
    selfIds: [content.id, ...content.childVariants.map((v) => v.id)],
    /** 結んである所持の相手（「続きの作品」に出している分も含む） */
    relatedIds: view.relations.flatMap((r) => (r.work ? [r.work.id] : [])),
    dialog,
    openAdd: () => openDialog({ type: 'add' }),
    openEdit: (relation: ContentRelationDto) => openDialog({ type: 'edit', relation }, relation.id),
    openReplace: (relation: ContentRelationDto) =>
      openDialog({ type: 'replace', relation }, relation.id),
    setDialogOpen: (open: boolean) => setDialog((prev) => ({ ...prev, open })),
    submit,
    removal: {
      target: current?.target ?? null,
      error: current?.error ?? null,
      busy,
      request: (target: ContentRelationDto) =>
        setRemoving({ contentId: content.id, target, error: null }),
      cancel: () => setRemoving({ contentId: content.id, target: null, error: null }),
      dismissError: () => setRemoving({ contentId: content.id, target: null, error: null }),
      confirm: confirmRemove
    }
  };
}

export type ContentRelationsController = ReturnType<typeof useContentRelations>;
