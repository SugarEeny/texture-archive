// 役割（CreatorType）の id の形式。サーバ（server/helpers/creatorRoles/creatorTypeGuards.ts）と同じ規則。
// フォーム側で先に弾いて、400 が返ってきて初めて分かる形にしない。

export const CREATOR_TYPE_ID_MAX_LENGTH = 32;
export const CREATOR_TYPE_ID_PATTERN = new RegExp(`^[a-z0-9-]{1,${CREATOR_TYPE_ID_MAX_LENGTH}}$`);
export const CREATOR_TYPE_ID_HINT = `ID は英小文字・数字・ハイフンのみ、${CREATOR_TYPE_ID_MAX_LENGTH} 文字まで`;

export function isValidCreatorTypeId(id: string): boolean {
  return CREATOR_TYPE_ID_PATTERN.test(id);
}
