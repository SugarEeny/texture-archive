/**
 * node_modules に**実際に入っている**パッケージの名前・版・ライセンス・全文を集める。
 * Docker のイメージは node_modules を開発用の依存ごと配るので、dev の区別はしない。
 */
import fs from 'node:fs';
import path from 'node:path';
import { readLicenseFiles, readReadmeSection } from './licenseText';

export interface CollectedPackage {
  name: string;
  version: string;
  license: string;
  url: string;
  text: string | null;
}

type LegacyLicense = string | { type?: string };

interface PackageJson {
  name?: string;
  version?: string;
  license?: LegacyLicense;
  licenses?: LegacyLicense[];
}

/** `package.json` に表記が無いときに、全文から見分けるための一文 */
const MIT_GRANT =
  /Permission is hereby granted, free of charge, to any person obtaining\s+a\s+copy/;

function readLicenseName(pkg: PackageJson, files: string | null): string {
  const nameOf = (l: LegacyLicense | undefined) => (typeof l === 'string' ? l : l?.type);
  const listed = (pkg.licenses ?? []).map(nameOf).filter(Boolean).join(' OR ');
  return nameOf(pkg.license) || listed || (files && MIT_GRANT.test(files) ? 'MIT' : '不明');
}

/** `standardText` は、全文を同梱していないパッケージに添える標準の文面（standardTexts.ts） */
export function collectPackages(
  root: string,
  standardText: (license: string) => string | null = () => null
): CollectedPackage[] {
  // npm が「実際に入れたもの」を書く一覧。package-lock.json は他の OS 用の未導入のものも含む
  const lockFile = path.join(root, 'node_modules/.package-lock.json');
  const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8')) as {
    packages: Record<string, unknown>;
  };
  const found = new Map<string, CollectedPackage>();
  for (const location of Object.keys(lock.packages)) {
    const dir = path.join(root, location);
    const jsonFile = path.join(dir, 'package.json');
    if (!fs.existsSync(jsonFile)) continue;
    const pkg = JSON.parse(fs.readFileSync(jsonFile, 'utf8')) as PackageJson;
    if (!pkg.name || !pkg.version) continue;
    const id = `${pkg.name}@${pkg.version}`;
    if (found.has(id)) continue;
    const files = readLicenseFiles(dir);
    const license = readLicenseName(pkg, files);
    const fallback = () =>
      [readReadmeSection(dir), standardText(license)].filter(Boolean).join('\n\n') || null;
    found.set(id, {
      name: pkg.name,
      version: pkg.version,
      license,
      url: `https://www.npmjs.com/package/${pkg.name}/v/${pkg.version}`,
      text: files ?? fallback()
    });
  }
  return [...found.values()].sort(
    (a, b) =>
      a.name.localeCompare(b.name, 'en') ||
      a.version.localeCompare(b.version, 'en', { numeric: true })
  );
}
