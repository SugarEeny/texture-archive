-- 既存データに重複があると CREATE UNIQUE INDEX は失敗し、Docker の migrate deploy が
-- 途中で止まって起動不能になる（過去に users テーブル欠落で同じ壊れ方をしている）。
-- **適用前に、対象 DB でこれを実行して 0 件であることを確認すること**:
--
--   SELECT platform_id, external_id, COUNT(*) AS n
--     FROM contents
--    WHERE external_id IS NOT NULL AND platform_id IS NOT NULL
--    GROUP BY platform_id, external_id
--   HAVING n > 1;
--
-- 出てきた場合は、どちらを残すかを決めてから重複整理（/duplicates）で統合するか、
-- 残さない側の external_id を NULL にしてから適用する。
-- NULL は UNIQUE の対象外なので、NULL 化すれば必ず通る。

-- CreateIndex
CREATE UNIQUE INDEX "contents_platform_id_external_id_key" ON "contents"("platform_id", "external_id");

