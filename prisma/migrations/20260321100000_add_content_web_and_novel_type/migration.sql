-- CreateTable: content_webs (WEBサービス取得形態)
CREATE TABLE "content_webs" (
    "content_id" INTEGER NOT NULL PRIMARY KEY,
    "url" TEXT,
    CONSTRAINT "content_webs_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Note: ContentType 'novel' and ArchiveTypes 'epub'/'txt' are added via seed data
-- Note: Platform type 'web' is a string value change (no schema migration needed)
