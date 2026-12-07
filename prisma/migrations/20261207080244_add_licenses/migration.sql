-- CreateEnum
CREATE TYPE "LicenseSection" AS ENUM ('HYDRO', 'TRANSMISSION_LINE');

-- CreateEnum
CREATE TYPE "LicenseType" AS ENUM ('PPA', 'SURVEY_LICENSE', 'GENERATION_LICENSE');

-- CreateTable
CREATE TABLE "License" (
    "id" SERIAL NOT NULL,
    "section" "LicenseSection" NOT NULL,
    "type" "LicenseType" NOT NULL,
    "expiryDate" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "License_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "License_section_type_key" ON "License"("section", "type");
