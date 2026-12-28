-- CreateTable
CREATE TABLE "content_articles" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "content_id" INTEGER NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'article',
    "title" TEXT,
    "body" TEXT NOT NULL,
    "source_url" TEXT,
    "published_at" DATETIME,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "content_articles_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "content_articles_content_id_idx" ON "content_articles"("content_id");

