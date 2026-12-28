-- AlterTable
ALTER TABLE "platforms" ADD COLUMN "icon_path" TEXT;

-- CreateTable
CREATE TABLE "platform_domains" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "platform_id" INTEGER NOT NULL,
    "domain" TEXT NOT NULL,
    CONSTRAINT "platform_domains_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "creator_links" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "creator_id" INTEGER NOT NULL,
    "url" TEXT NOT NULL,
    "label" TEXT,
    "platform_id" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "creator_links_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "creators" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "creator_links_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "publisher_links" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "publisher_id" INTEGER NOT NULL,
    "url" TEXT NOT NULL,
    "label" TEXT,
    "platform_id" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "publisher_links_publisher_id_fkey" FOREIGN KEY ("publisher_id") REFERENCES "publishers" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "publisher_links_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "platform_domains_domain_key" ON "platform_domains"("domain");

-- CreateIndex
CREATE INDEX "platform_domains_platform_id_idx" ON "platform_domains"("platform_id");

-- CreateIndex
CREATE INDEX "creator_links_creator_id_idx" ON "creator_links"("creator_id");

-- CreateIndex
CREATE INDEX "creator_links_platform_id_idx" ON "creator_links"("platform_id");

-- CreateIndex
CREATE INDEX "publisher_links_publisher_id_idx" ON "publisher_links"("publisher_id");

-- CreateIndex
CREATE INDEX "publisher_links_platform_id_idx" ON "publisher_links"("platform_id");

