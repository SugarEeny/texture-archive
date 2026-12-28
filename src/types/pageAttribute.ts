// ページ属性の型は server 側の zod スキーマを唯一の正とし、type-only で再 export する
// （src/types/viewer.ts / dashboard.ts と同じ取り決め）。
// server/routes/contents/pageAttributesSchema.ts は `import { z } from 'zod'` しか持たないので
// 境界を越えて安全。
// COMIC_PAGE_TYPES / pageAttributeInputSchema は値（配列・zod スキーマ）なので、type-only
// 再 export の対象外（フロントで語彙一覧が必要になったら別途検討する）。
export type {
  ComicPageType,
  PageAttributeInput,
  PageAttribute
} from '../../server/routes/contents/pageAttributesSchema';
