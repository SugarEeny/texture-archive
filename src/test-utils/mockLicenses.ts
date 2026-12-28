import type { LicenseEntry, LicenseIndex } from '@/types/licenses';

export function createMockLicenseEntry(over: Partial<LicenseEntry> = {}): LicenseEntry {
  const name = over.name ?? 'react';
  return {
    name,
    version: '19.3.1',
    license: 'MIT',
    url: `https://www.npmjs.com/package/${name}`,
    textId: `text-${name}`,
    ...over
  };
}

export function createMockLicenseIndex(over: Partial<LicenseIndex> = {}): LicenseIndex {
  return {
    appTextId: 'agpl',
    bundled: [createMockLicenseEntry({ name: 'tusd', version: 'v2.10.4（改変あり）' })],
    packages: [
      createMockLicenseEntry({ name: 'hls.js', version: '1.7.5', license: 'Apache-2.0' }),
      createMockLicenseEntry({ name: 'isarray', version: '1.0.0', textId: null }),
      createMockLicenseEntry({ name: 'react' })
    ],
    ...over
  };
}

/** `/assets/licenses/` の応答。全文は `<textId> の全文` を返し、failing に入れたファイルは 404 */
export function mockLicenseFetch(index: LicenseIndex, failing: readonly string[] = []) {
  return async (input: RequestInfo | URL): Promise<Response> => {
    const file = String(input).split('/').at(-1)!;
    if (failing.includes(file)) return new Response(null, { status: 404 });
    if (file === 'index.json') return Response.json(index);
    return new Response(`${file.replace('.txt', '')} の全文`);
  };
}
