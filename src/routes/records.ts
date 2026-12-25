import { Router } from "express";
import * as db from "../db";
import type { AuthedRequest } from "../middleware/requireAuth";
import { canAttach, canEdit, canManage, cleanAccess, docLevel, withRights } from "../access";

/** Collections the app may read and write through the generic API. */
const EDITABLE: db.Collection[] = [
  "projects",
  "licenses",
  "forestDocs",
  "forestMovements",
  "contractors",
  "bills",
  "runningBills",
  "payments",
  "tasks",
  "documents",
  "inventory",
  "materials",
  "worksProgress",
  "manpower",
  "equipment",
];

/** Fields the server owns: never taken from the request body. */
const SERVER_FIELDS = ["id", "createdAt", "updatedAt", "createdBy", "myAccess", "canManage", "canEdit"];

const router = Router();

router.param("collection", (req, res, next, value) => {
  if (!EDITABLE.includes(value)) return res.status(404).json({ message: `Unknown collection ${value}` });
  next();
});

const col = (req: { params: { collection?: string } }) => req.params.collection as db.Collection;
const uid = (req: AuthedRequest) => req.user!.id;

function bodyOf(req: AuthedRequest) {
  const body = { ...(req.body as Record<string, unknown>) };
  for (const k of SERVER_FIELDS) delete body[k];
  return body;
}

/** For documents: every newly attached file must be one the user may already download. */
function badAttachment(body: Record<string, unknown>, existing: unknown, userId: string) {
  if (!Array.isArray(body.attachments)) return undefined;
  const before = Array.isArray(existing) ? existing : [];
  return body.attachments.find((id) => !before.includes(id) && !canAttach(String(id), userId));
}

router.get("/:collection", (req: AuthedRequest, res) => {
  const filter = Object.fromEntries(
    Object.entries(req.query).filter(([, v]) => typeof v === "string"),
  ) as Record<string, string>;
  const rows = db.list(col(req), filter);
  if (col(req) !== "documents") return res.json(rows);
  // Documents the user has no access to are left out entirely.
  res.json(rows.filter((d) => docLevel(d, uid(req)) !== "none").map((d) => withRights(d, uid(req))));
});

router.get("/:collection/:id", (req: AuthedRequest, res) => {
  const row = db.get(col(req), req.params.id);
  if (!row || (col(req) === "documents" && docLevel(row, uid(req)) === "none")) {
    return res.status(404).json({ message: "Not found" });
  }
  res.json(col(req) === "documents" ? withRights(row, uid(req)) : row);
});

router.post("/:collection", async (req: AuthedRequest, res) => {
  if (!req.body || typeof req.body !== "object") return res.status(400).json({ message: "Body required" });
  const body = bodyOf(req);
  if (col(req) === "documents") {
    if (badAttachment(body, [], uid(req))) return res.status(403).json({ message: "You cannot attach that file" });
    Object.assign(body, cleanAccess(body));
  }
  const row = await db.insert(col(req), { ...body, createdBy: uid(req) });
  res.status(201).json(col(req) === "documents" ? withRights(row, uid(req)) : row);
});

router.put("/:collection/:id", async (req: AuthedRequest, res) => {
  const body = bodyOf(req);
  if (col(req) === "documents") {
    const doc = db.get("documents", req.params.id);
    if (!doc || docLevel(doc, uid(req)) === "none") return res.status(404).json({ message: "Not found" });
    if (!canEdit(doc, uid(req))) return res.status(403).json({ message: "Only the owner can change this document" });
    const changesAccess =
      ("everyone" in body && body.everyone !== (doc.everyone ?? "download")) ||
      ("grants" in body && JSON.stringify(cleanAccess(body).grants) !== JSON.stringify(doc.grants ?? {}));
    if (changesAccess && !canManage(doc, uid(req))) {
      return res.status(403).json({ message: "Only the owner can change who has access" });
    }
    if (!canManage(doc, uid(req))) {
      delete body.everyone;
      delete body.grants;
    } else {
      Object.assign(body, cleanAccess(body));
      // Older documents have no recorded owner; whoever first restricts one becomes its owner,
      // otherwise everyone could still change its access.
      if (!doc.createdBy && changesAccess) body.createdBy = uid(req);
    }
    if (badAttachment(body, doc.attachments, uid(req))) return res.status(403).json({ message: "You cannot attach that file" });
    const row = (await db.update("documents", doc.id, body))!;
    return res.json(withRights(row, uid(req)));
  }
  const row = await db.update(col(req), req.params.id, body);
  row ? res.json(row) : res.status(404).json({ message: "Not found" });
});

router.delete("/:collection/:id", async (req: AuthedRequest, res) => {
  if (col(req) === "documents") {
    const doc = db.get("documents", req.params.id);
    if (!doc || docLevel(doc, uid(req)) === "none") return res.status(404).json({ message: "Not found" });
    if (!canEdit(doc, uid(req))) return res.status(403).json({ message: "Only the owner can delete this document" });
  }
  (await db.remove(col(req), req.params.id)) ? res.status(204).end() : res.status(404).json({ message: "Not found" });
});

export default router;