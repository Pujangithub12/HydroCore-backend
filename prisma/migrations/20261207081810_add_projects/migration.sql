/*
  Warnings:

  - You are about to drop the column `section` on the `License` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[projectId,type]` on the table `License` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `projectId` to the `License` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "ProjectSection" AS ENUM ('HYDRO', 'TRANSMISSION_LINE');

-- DropIndex
DROP INDEX "License_section_type_key";

-- AlterTable
ALTER TABLE "License" DROP COLUMN "section",
ADD COLUMN     "projectId" INTEGER NOT NULL;

-- DropEnum
DROP TYPE "LicenseSection";

-- CreateTable
CREATE TABLE "Project" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "section" "ProjectSection" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "License_projectId_type_key" ON "License"("projectId", "type");

-- AddForeignKey
ALTER TABLE "License" ADD CONSTRAINT "License_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
