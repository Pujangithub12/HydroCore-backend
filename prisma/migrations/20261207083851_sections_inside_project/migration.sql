/*
  Warnings:

  - You are about to drop the column `section` on the `Project` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[projectId,section,type]` on the table `License` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `section` to the `License` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "License_projectId_type_key";

-- AlterTable
ALTER TABLE "License" ADD COLUMN     "section" "ProjectSection" NOT NULL;

-- AlterTable
ALTER TABLE "Project" DROP COLUMN "section";

-- CreateIndex
CREATE UNIQUE INDEX "License_projectId_section_type_key" ON "License"("projectId", "section", "type");
