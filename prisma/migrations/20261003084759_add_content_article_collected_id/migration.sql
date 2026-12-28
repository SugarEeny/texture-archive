-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_content_articles" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "content_id" INTEGER NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'article',
    "title" TEXT,
    "body" TEXT NOT NULL,
    "source_url" TEXT,
    "published_at" DATETIME,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "collected_id" INTEGER,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "content_articles_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_articles_collected_id_fkey" FOREIGN KEY ("collected_id") REFERENCES "collected_metadata" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_content_articles" ("body", "content_id", "created_at", "id", "kind", "published_at", "sort_order", "source_url", "title", "updated_at") SELECT "body", "content_id", "created_at", "id", "kind", "published_at", "sort_order", "source_url", "title", "updated_at" FROM "content_articles";
DROP TABLE "content_articles";
ALTER TABLE "new_content_articles" RENAME TO "content_articles";
CREATE INDEX "content_articles_content_id_idx" ON "content_articles"("content_id");
CREATE INDEX "content_articles_collected_id_idx" ON "content_articles"("collected_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

