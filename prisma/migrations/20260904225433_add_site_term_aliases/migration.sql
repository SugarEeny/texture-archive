-- CreateTable
CREATE TABLE "site_term_aliases" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "platform_id" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "source_term" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    CONSTRAINT "site_term_aliases_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "site_term_aliases_kind_target_id_idx" ON "site_term_aliases"("kind", "target_id");

-- CreateIndex
CREATE UNIQUE INDEX "site_term_aliases_platform_id_kind_source_term_key" ON "site_term_aliases"("platform_id", "kind", "source_term");

