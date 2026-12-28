import { LICENSES_PATH, type LicenseIndex } from '@/types/licenses';

async function fetchLicenseFile(file: string): Promise<Response> {
  const res = await fetch(`${LICENSES_PATH}/${file}`);
  if (!res.ok) throw new Error(`license file not available: ${file} (${res.status})`);
  return res;
}

export async function fetchLicenseIndex(): Promise<LicenseIndex> {
  return (await fetchLicenseFile('index.json')).json();
}

export async function fetchLicenseText(textId: string): Promise<string> {
  return (await fetchLicenseFile(`${textId}.txt`)).text();
}
