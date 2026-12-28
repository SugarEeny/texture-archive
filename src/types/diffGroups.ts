// 差分グループ（作品内の同じ絵の表情・服・文字違いのページの束）の型。
//
// サーバの zod スキーマを唯一の正とし、type-only で再 export する
// （`src/types/pageAttribute.ts` と同じ取り決め。`server/routes/contents/diffGroupsSchema.ts`
// は zod 以外の import を持たないので境界を越えて安全）。
export type {
  DiffGroupPageRef,
  DiffGroupsStatus,
  DiffGroupsResponse,
  DiffGroupEditInput,
  DiffGroupRecomputeInput,
  DiffGroupsRecomputeResponse
} from '../../server/routes/contents/diffGroupsSchema';
