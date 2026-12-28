-- CreateTable
CREATE TABLE "archive_types" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "archive_type_assignments" (
    "content_type_id" TEXT NOT NULL,
    "archive_type_id" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,

    PRIMARY KEY ("content_type_id", "archive_type_id"),
    CONSTRAINT "archive_type_assignments_content_type_id_fkey" FOREIGN KEY ("content_type_id") REFERENCES "content_types" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "archive_type_assignments_archive_type_id_fkey" FOREIGN KEY ("archive_type_id") REFERENCES "archive_types" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
