-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "content_type_assignment";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "subscription_plans" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "tier" INTEGER NOT NULL,
    "author_id" INTEGER,
    "archived_at" DATETIME,
    CONSTRAINT "subscription_plans_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "creators" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "price_records" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "content_id" INTEGER NOT NULL,
    "price_type" TEXT NOT NULL,
    "price" DECIMAL,
    "currency" TEXT NOT NULL DEFAULT 'JPY',
    "base_amount" DECIMAL,
    "base_currency" TEXT NOT NULL DEFAULT 'JPY',
    "note" TEXT,
    "acquired_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" DATETIME,
    "subscription_plan_id" INTEGER,
    CONSTRAINT "price_records_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "price_records_subscription_plan_id_fkey" FOREIGN KEY ("subscription_plan_id") REFERENCES "subscription_plans" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_content_purchases" (
    "content_id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "publisher_id" INTEGER NOT NULL,
    "series_id" INTEGER,
    CONSTRAINT "content_purchases_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_purchases_publisher_id_fkey" FOREIGN KEY ("publisher_id") REFERENCES "publishers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "content_purchases_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "series" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_content_purchases" ("content_id", "publisher_id", "series_id") SELECT "content_id", "publisher_id", "series_id" FROM "content_purchases";
DROP TABLE "content_purchases";
ALTER TABLE "new_content_purchases" RENAME TO "content_purchases";
CREATE TABLE "new_content_social_medias" (
    "content_id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "author_id" INTEGER NOT NULL,
    "series_id" INTEGER,
    CONSTRAINT "content_social_medias_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_social_medias_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "creators" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "content_social_medias_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "series" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_content_social_medias" ("content_id") SELECT "content_id" FROM "content_social_medias";
DROP TABLE "content_social_medias";
ALTER TABLE "new_content_social_medias" RENAME TO "content_social_medias";
CREATE TABLE "new_content_subscriptions" (
    "content_id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "author_id" INTEGER NOT NULL,
    "plan_id" INTEGER,
    CONSTRAINT "content_subscriptions_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_subscriptions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "creators" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "content_subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_content_subscriptions" ("author_id", "content_id") SELECT "author_id", "content_id" FROM "content_subscriptions";
DROP TABLE "content_subscriptions";
ALTER TABLE "new_content_subscriptions" RENAME TO "content_subscriptions";
CREATE TABLE "new_contents" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "platform_id" INTEGER,
    "content_type_id" TEXT NOT NULL,
    "maturity_rating_id" TEXT,
    "parent_content_id" INTEGER,
    "thumbnail_path" TEXT,
    "path" TEXT,
    "label" TEXT,
    "release_date" DATETIME,
    "score" INTEGER DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accessed_at" DATETIME,
    "deleted_at" DATETIME,
    CONSTRAINT "contents_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "contents_content_type_id_fkey" FOREIGN KEY ("content_type_id") REFERENCES "content_types" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "contents_maturity_rating_id_fkey" FOREIGN KEY ("maturity_rating_id") REFERENCES "maturity_ratings" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "contents_parent_content_id_fkey" FOREIGN KEY ("parent_content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_contents" ("accessed_at", "content_type_id", "created_at", "deleted_at", "id", "label", "maturity_rating_id", "parent_content_id", "path", "platform_id", "release_date", "score", "thumbnail_path", "title", "updated_at") SELECT "accessed_at", "content_type_id", "created_at", "deleted_at", "id", "label", "maturity_rating_id", "parent_content_id", "path", "platform_id", "release_date", "score", "thumbnail_path", "title", "updated_at" FROM "contents";
DROP TABLE "contents";
ALTER TABLE "new_contents" RENAME TO "contents";
CREATE TABLE "new_tags" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "primary_parent_id" INTEGER,
    "category_id" INTEGER,
    CONSTRAINT "tags_primary_parent_id_fkey" FOREIGN KEY ("primary_parent_id") REFERENCES "tags" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "tags_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "tag_categories" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_tags" ("category_id", "id", "primary_parent_id", "title") SELECT "category_id", "id", "primary_parent_id", "title" FROM "tags";
DROP TABLE "tags";
ALTER TABLE "new_tags" RENAME TO "tags";
CREATE UNIQUE INDEX "tags_title_primary_parent_id_key" ON "tags"("title", "primary_parent_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
