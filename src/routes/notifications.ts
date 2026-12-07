import { Router, type Request } from "express";
import { prisma } from "../prisma";
import { requireAuth } from "./auth";
import { getReminder } from "../reminders";

const router = Router();
router.use(requireAuth);

const getUserId = (req: Request) => (req as Request & { userId?: number }).userId as number;

// Every license that currently has a reminder stage (6 months / 1 month / 1 week / expired)
async function currentReminders() {
  const licenses = await prisma.license.findMany({
    where: { expiryDate: { not: null } },
    include: { project: true },
  });

  return licenses
    .map((license) => ({ license, ...getReminder(license.expiryDate) }))
    .filter((item) => item.reminder !== null);
}

// GET /api/notifications
router.get("/", async (req, res) => {
  try {
    const userId = getUserId(req);
    const [items, reads] = await Promise.all([
      currentReminders(),
      prisma.notificationRead.findMany({ where: { userId } }),
    ]);

    const readSet = new Set(reads.map((r) => `${r.licenseId}:${r.stage}`));

    const result = items
      .map(({ license, daysLeft, reminder }) => ({
        licenseId: license.id,
        projectId: license.projectId,
        projectName: license.project.name,
        section: license.section,
        type: license.type,
        expiryDate: license.expiryDate,
        daysLeft,
        reminder,
        read: readSet.has(`${license.id}:${reminder}`),
      }))
      .sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0));

    res.json(result);
  } catch {
    res.status(500).json({ message: "Failed to load notifications" });
  }
});

// POST /api/notifications/read  body: { licenseId? }  (no licenseId = mark all as read)
router.post("/read", async (req, res) => {
  const { licenseId } = req.body ?? {};
  if (licenseId !== undefined && !Number.isInteger(licenseId)) {
    return res.status(400).json({ message: "Invalid licenseId" });
  }

  try {
    const userId = getUserId(req);
    const items = await currentReminders();
    const target = licenseId === undefined ? items : items.filter((i) => i.license.id === licenseId);

    await prisma.notificationRead.createMany({
      data: target.map((i) => ({ userId, licenseId: i.license.id, stage: i.reminder! })),
      skipDuplicates: true,
    });

    res.json({ ok: true });
  } catch {
    res.status(500).json({ message: "Failed to mark as read" });
  }
});

export default router;