-- CreateTable
CREATE TABLE "publishers" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "series" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "stores" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "statuses" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "maturity_ratings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "rating" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "product_types" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "creator_types" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "tags" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "parent_id" INTEGER,
    CONSTRAINT "tags_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "tags" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "creators" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "distinguishing_text" TEXT
);

-- CreateTable
CREATE TABLE "products" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "publisher_id" INTEGER NOT NULL,
    "series_id" INTEGER,
    "main_product_type_id" INTEGER,
    "maturity_rating_id" INTEGER,
    "store_id" INTEGER,
    "status_id" INTEGER,
    "thumbnail" TEXT,
    "path" TEXT,
    "url" TEXT,
    "price" INTEGER,
    "purchase_date" DATETIME,
    "release_date" DATETIME,
    "score" INTEGER DEFAULT 0,
    CONSTRAINT "products_publisher_id_fkey" FOREIGN KEY ("publisher_id") REFERENCES "publishers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "products_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "series" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "products_main_product_type_id_fkey" FOREIGN KEY ("main_product_type_id") REFERENCES "product_types" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "products_maturity_rating_id_fkey" FOREIGN KEY ("maturity_rating_id") REFERENCES "maturity_ratings" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "products_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "products_status_id_fkey" FOREIGN KEY ("status_id") REFERENCES "statuses" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "product_creator_assignment" (
    "product_id" INTEGER NOT NULL,
    "creator_id" INTEGER NOT NULL,
    "creator_type_id" INTEGER NOT NULL,

    PRIMARY KEY ("product_id", "creator_id", "creator_type_id"),
    CONSTRAINT "product_creator_assignment_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "product_creator_assignment_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "creators" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "product_creator_assignment_creator_type_id_fkey" FOREIGN KEY ("creator_type_id") REFERENCES "creator_types" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "product_tag_assignment" (
    "product_id" INTEGER NOT NULL,
    "tag_id" INTEGER NOT NULL,

    PRIMARY KEY ("product_id", "tag_id"),
    CONSTRAINT "product_tag_assignment_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "product_tag_assignment_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "product_type_assignment" (
    "product_id" INTEGER NOT NULL,
    "product_type_id" INTEGER NOT NULL,

    PRIMARY KEY ("product_id", "product_type_id"),
    CONSTRAINT "product_type_assignment_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "product_type_assignment_product_type_id_fkey" FOREIGN KEY ("product_type_id") REFERENCES "product_types" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "publishers_name_key" ON "publishers"("name");

-- CreateIndex
CREATE UNIQUE INDEX "series_title_key" ON "series"("title");

-- CreateIndex
CREATE UNIQUE INDEX "stores_name_key" ON "stores"("name");

-- CreateIndex
CREATE UNIQUE INDEX "statuses_name_key" ON "statuses"("name");

-- CreateIndex
CREATE UNIQUE INDEX "maturity_ratings_rating_key" ON "maturity_ratings"("rating");

-- CreateIndex
CREATE UNIQUE INDEX "product_types_name_key" ON "product_types"("name");

-- CreateIndex
CREATE UNIQUE INDEX "creator_types_name_key" ON "creator_types"("name");

-- CreateIndex
CREATE UNIQUE INDEX "tags_title_key" ON "tags"("title");

-- CreateIndex
CREATE UNIQUE INDEX "creators_name_distinguishing_text_key" ON "creators"("name", "distinguishing_text");
