/*
  Warnings:

  - You are about to drop the `product_creator_assignment` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `product_tag_assignment` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `product_type_assignment` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `product_types` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `products` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `stores` table. If the table is not empty, all the data it contains will be lost.
  - The primary key for the `creator_types` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - The primary key for the `maturity_ratings` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - You are about to drop the column `rating` on the `maturity_ratings` table. All the data in the column will be lost.
  - The primary key for the `statuses` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - Added the required column `name` to the `maturity_ratings` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "product_types_name_key";

-- DropIndex
DROP INDEX "stores_name_key";

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "product_creator_assignment";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "product_tag_assignment";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "product_type_assignment";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "product_types";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "products";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "stores";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "platforms" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'purchase'
);

-- CreateTable
CREATE TABLE "content_types" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "contents" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "external_id" TEXT,
    "title" TEXT NOT NULL,
    "platform_id" INTEGER,
    "main_content_type_id" TEXT,
    "maturity_rating_id" TEXT,
    "status_id" TEXT,
    "thumbnail" TEXT,
    "path" TEXT,
    "url" TEXT,
    "release_date" DATETIME,
    "score" INTEGER DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accessed_at" DATETIME,
    CONSTRAINT "contents_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "contents_main_content_type_id_fkey" FOREIGN KEY ("main_content_type_id") REFERENCES "content_types" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "contents_maturity_rating_id_fkey" FOREIGN KEY ("maturity_rating_id") REFERENCES "maturity_ratings" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "contents_status_id_fkey" FOREIGN KEY ("status_id") REFERENCES "statuses" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "content_purchases" (
    "content_id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "publisher_id" INTEGER NOT NULL,
    "series_id" INTEGER,
    "price" INTEGER,
    "purchase_date" DATETIME,
    CONSTRAINT "content_purchases_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_purchases_publisher_id_fkey" FOREIGN KEY ("publisher_id") REFERENCES "publishers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "content_purchases_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "series" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "content_subscriptions" (
    "content_id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "tier" TEXT,
    "author_id" INTEGER NOT NULL,
    CONSTRAINT "content_subscriptions_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_subscriptions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "creators" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "content_variants" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "content_id" INTEGER NOT NULL,
    "content_type_id" TEXT,
    "variant_type" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "path" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "accessed_at" DATETIME,
    CONSTRAINT "content_variants_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_variants_content_type_id_fkey" FOREIGN KEY ("content_type_id") REFERENCES "content_types" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "content_creator_assignment" (
    "content_id" INTEGER NOT NULL,
    "creator_id" INTEGER NOT NULL,
    "creator_type_id" TEXT NOT NULL,

    PRIMARY KEY ("content_id", "creator_id", "creator_type_id"),
    CONSTRAINT "content_creator_assignment_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_creator_assignment_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "creators" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_creator_assignment_creator_type_id_fkey" FOREIGN KEY ("creator_type_id") REFERENCES "creator_types" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "content_tag_assignment" (
    "content_id" INTEGER NOT NULL,
    "tag_id" INTEGER NOT NULL,

    PRIMARY KEY ("content_id", "tag_id"),
    CONSTRAINT "content_tag_assignment_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_tag_assignment_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "content_type_assignment" (
    "content_id" INTEGER NOT NULL,
    "content_type_id" TEXT NOT NULL,

    PRIMARY KEY ("content_id", "content_type_id"),
    CONSTRAINT "content_type_assignment_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_type_assignment_content_type_id_fkey" FOREIGN KEY ("content_type_id") REFERENCES "content_types" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_creator_types" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL
);
INSERT INTO "new_creator_types" ("id", "name") SELECT "id", "name" FROM "creator_types";
DROP TABLE "creator_types";
ALTER TABLE "new_creator_types" RENAME TO "creator_types";
CREATE UNIQUE INDEX "creator_types_name_key" ON "creator_types"("name");
CREATE TABLE "new_maturity_ratings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL
);
INSERT INTO "new_maturity_ratings" ("id") SELECT "id" FROM "maturity_ratings";
DROP TABLE "maturity_ratings";
ALTER TABLE "new_maturity_ratings" RENAME TO "maturity_ratings";
CREATE UNIQUE INDEX "maturity_ratings_name_key" ON "maturity_ratings"("name");
CREATE TABLE "new_statuses" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "color_hex" TEXT NOT NULL DEFAULT '#999'
);
INSERT INTO "new_statuses" ("id", "name") SELECT "id", "name" FROM "statuses";
DROP TABLE "statuses";
ALTER TABLE "new_statuses" RENAME TO "statuses";
CREATE UNIQUE INDEX "statuses_name_key" ON "statuses"("name");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "platforms_name_key" ON "platforms"("name");

-- CreateIndex
CREATE UNIQUE INDEX "content_types_name_key" ON "content_types"("name");
