// contentMapper は 3 ファイルに分割済み（shared / formatContentItem / formatContentDetail）。
// 既存の import 先を維持するための再エクスポート。
export { formatContentItem, type ContentItemInput } from './contentMapper/formatContentItem';
export { formatContentDetail, type ContentDetailInput } from './contentMapper/formatContentDetail';
