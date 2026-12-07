import { Router } from "express";
import { ProjectSection, LicenseType, type Project, type License } from "@prisma/client";
import { prisma } from "../prisma";
import { requireAuth } from "./auth";
import { getReminder } from "../reminders";

const router = Router();
router.use(requireAuth);

const SECTIONS = Object.values(ProjectSection);
const TYPES = Object.values(LicenseType);

type ProjectWithLicenses = Project & { licenses: License[] };

const toResponse = (p: ProjectWithLicenses) => ({
  id: p.id,
  name: p.name,
  licenses: p.licenses.map((l) => ({
    id: l.id,
    section: l.section,
    type: l.type,
    obtainedDate: l.obtainedDate,
    expiryDate: l.expiryDate,
    ...getReminder(l.expiryDate),
  })),
});

const licenseOrder = [{ section: "asc" as const }, { type: "asc" as const }];

// GET /api/projects -> all projects, each with its 6 licenses
router.get("/", async (_req, res) => {
  try {
    const projects = await prisma.project.findMany({
      orderBy: { createdAt: "asc" },
      include: { licenses: { orderBy: licenseOrder } },
    });
    res.json(projects.map(toResponse));
  } catch {
    res.status(500).json({ message: "Failed to load projects" });
  }
});

// POST /api/projects  body: { name }
// Creates the project with PPA, Survey License and Generation License
// for BOTH Hydro and Transmission Line (6 licenses in total)
router.post("/", async (req, res) => {
  const { name } = req.body ?? {};
  const cleanName = typeof name === "string" ? name.trim() : "";

  if (!cleanName) {
    return res.status(400).json({ message: "Project name is required" });
  }
  if (cleanName.length > 100) {
    return res.status(400).json({ message: "Project name is too long" });
  }

  try {
    const project = await prisma.project.create({
      data: {
        name: cleanName,
        licenses: {
          create: SECTIONS.flatMap((section) => TYPES.map((type) => ({ section, type }))),
        },
      },
      include: { licenses: { orderBy: licenseOrder } },
    });
    res.status(201).json(toResponse(project));
  } catch {
    res.status(500).json({ message: "Failed to create project" });
  }
});

export default router;