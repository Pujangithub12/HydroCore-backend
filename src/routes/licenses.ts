import { Router } from "express";
import { prisma } from "../prisma";
import { requireAuth } from "./auth";
import { getReminder } from "../reminders";
import { broadcastRefresh } from "../realtime";

const router = Router();
router.use(requireAuth);

type Parsed = { valid: true; value: Date | null | undefined } | { valid: false };

// undefined = not sent (leave unchanged), null/"" = clear the date
function parseDate(v: unknown): Parsed {
  if (v === undefined) return { valid: true, value: undefined };
  if (v === null || v === "") return { valid: true, value: null };
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return { valid: false };
  const d = new Date(`${v}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? { valid: false } : { valid: true, value: d };
}

// PUT /api/licenses/:id  body: { obtainedDate?: "YYYY-MM-DD" | null, expiryDate?: "YYYY-MM-DD" | null }
router.put("/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ message: "Invalid license id" });
  }

  const obtained = parseDate(req.body?.obtainedDate);
  const expiry = parseDate(req.body?.expiryDate);
  if (!obtained.valid || !expiry.valid) {
    return res.status(400).json({ message: "Dates must be in YYYY-MM-DD format" });
  }

  try {
    const existing = await prisma.license.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ message: "License not found" });
    }

    const finalObtained = obtained.value === undefined ? existing.obtainedDate : obtained.value;
    const finalExpiry = expiry.value === undefined ? existing.expiryDate : expiry.value;

    if (finalObtained && finalExpiry && finalExpiry < finalObtained) {
      return res.status(400).json({ message: "Expiry date cannot be before the obtained date" });
    }

    const updated = await prisma.license.update({
      where: { id },
      data: { obtainedDate: obtained.value, expiryDate: expiry.value },
    });

    if (expiry.value !== undefined) {
      // The expiry date changed, so earlier "read" marks no longer apply
      await prisma.notificationRead.deleteMany({ where: { licenseId: id } });
      broadcastRefresh();
    }

    res.json({ ...updated, ...getReminder(updated.expiryDate) });
  } catch {
    res.status(500).json({ message: "Failed to update license" });
  }
});

export default router;