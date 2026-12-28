// jest-dom の matcher（toBeInTheDocument など）を vitest 5 の expect の型に載せる。
//
// vitest 4 までは jest-dom が付けるグローバルの `jest.Matchers` を拾っていたが、vitest 5 は拾わない。
// jest-dom 7.0.1 の vitest 用の型（`@testing-library/jest-dom/vitest`）は `Assertion<T>`（型引数 1 つ）を
// 拡張していて、vitest 5 の `Assertion<R, T>` と宣言が合わない。そこで vitest 公式の拡張点 `Matchers<R, T>`
// へ載せる。jest-dom が vitest 5 に対応した版を出したら、このファイルを消して setup.ts の import を
// `@testing-library/jest-dom/vitest` へ替える
import type { TestingLibraryMatchers } from '@testing-library/jest-dom/matchers';

declare module 'vitest' {
  // 宣言のマージは型引数の名前・数を vitest 側と揃える必要がある（T は使わないが消せない）。
  // 中身は継承だけで足りる（空の interface で親の matcher を取り込む）
  /* eslint-disable @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unused-vars -- 上記 */
  interface Matchers<
    R extends void | Promise<void> = void | Promise<void>,
    T = unknown
  > extends TestingLibraryMatchers<unknown, R> {}
  /* eslint-enable @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unused-vars */
}
