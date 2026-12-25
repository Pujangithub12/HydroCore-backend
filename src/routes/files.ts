import { Router, raw } from "express";
import fs from "fs";
import path from "path";
import * as db from "../db";
import type { AuthedRequest } from "../middleware/requireAuth";
import { canDeleteFile, fileLevel } from "../access";

const router = Router();
const MAX = "100mb";

// Upload: send the file bytes as the body, its name in the X-Filename header.
router.post("/", raw({ type: () => true, limit: MAX }), (req: AuthedRequest, res) => {
  const body = req.body as Buffer;
  if (!Buffer.isBuffer(body) || body.length === 0) return res.status(400).json({ message: "Empty file" });

  const name = decodeURIComponent(String(req.headers["x-filename"] || "file"));
  const id = db.newId();
  const storedName = id + path.extname(name).toLowerCase().replace(/[^.a-z0-9]/g, "");
  fs.writeFileSync(path.join(db.UPLOAD_DIR, storedName), body);

  const row = db.insert("files", {
    name,
    storedName,
    size: body.length,
    mime: String(req.headers["content-type"] || "application/octet-stream"),
    uploadedBy: req.user?.id,
  });
  res.status(201).json(row);
});

/** A short page instead of raw JSON, since these links open in a browser tab. */
const denied = (res: import("express").Response, text: string) =>
  res
    .status(403)
    .type("html")
    .send(
      `<!doctype html><meta charset="utf-8"><title>No access</title><body style="font:16px system-ui;padding:40px;color:#191919"><h2 style="margin:0 0 8px">No access</h2><p style="color:#5c6470">${text}</p></body>`,
    );

router.get("/:id", (req: AuthedRequest, res) => {
  const f = db.get("files", req.params.id);
  if (!f) return res.status(404).json({ message: "File not found" });
  const lvl = fileLevel(f.id, req.user!.id);
  if (lvl === "none") return denied(res, "You do not have access to this document. Ask its owner to share it with you.");
  if (req.query.download && lvl === "view") {
    return denied(res, "You can view this document but not download it. Ask its owner for download access.");
  }
  const disposition = req.query.download ? "attachment" : "inline";
  res.setHeader("Content-Type", String(f.mime));
  res.setHeader("Content-Disposition", `${disposition}; filename*=UTF-8''${encodeURIComponent(String(f.name))}`);
  res.sendFile(path.join(db.UPLOAD_DIR, String(f.storedName)));
});

router.get("/", (req: AuthedRequest, res) => {
  const ids = String(req.query.ids || "").split(",").filter(Boolean);
  res.json(db.list("files").filter((f) => ids.includes(f.id) && fileLevel(f.id, req.user!.id) !== "none"));
});

router.delete("/:id", (req: AuthedRequest, res) => {
  if (!canDeleteFile(req.params.id, req.user!.id)) return res.status(403).json({ message: "Only the document owner can delete this file" });
  db.remove("files", req.params.id) ? res.status(204).end() : res.status(404).json({ message: "Not found" });
});

export default router;
