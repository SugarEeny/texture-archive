/**
 * 責務: このタブ固有の client id（書き込みリクエストの X-Client-Id に載せる発信元の印）
 * 利用元: apiFetch / useInboxListStaleness
 * 注意: sessionStorage には置かない（タブの複製で同じ id になり、別タブの変更を自分のものと誤認する）。
 *       crypto.randomUUID は secure context 限定なので、LAN の HTTP では getRandomValues から v4 を組む。
 */
let clientId: string | null = null;

function generate(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function getClientId(): string {
  clientId ??= generate();
  return clientId;
}

/** テスト専用 */
export function resetClientIdForTest(): void {
  clientId = null;
}
