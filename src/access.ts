import * as db from "./db";

/**
 * Access rules for Legal & Design documents.
 *
 * - The person who uploaded a document (its owner, `createdBy`) always has full access and is the
 *   only one who can change who else may see it, or delete it once it is restricted.
 * - `everyone` is the level for every other signed-in user (default "download", i.e. open).
 * - `grants[userId]` raises the level for one person above `everyone`.
 * - A file attached to one or more documents may be opened by anyone who can view one of those
 *   documents, and downloaded by anyone who may download one of them.
 */
export type Level = "none" | "view" | "download";
export const LEVELS: Level[] = ["none", "view", "download"];
const RANK: Record<Level, number> = { none: 0, view: 1, download: 2 };

export const isLevel = (v: unknown): v is Level => typeof v === "string" && (LEVELS as string[]).includes(v);
const higher = (a: Level, b: Level) => (RANK[a] >= RANK[b] ? a : b);
export const atLeast = (have: Level, need: Level) => RANK[have] >= RANK[need];

const everyoneOf = (doc: db.Row): Level => (isLevel(doc.everyone) ? doc.everyone : "download");

/** Owner (or anyone, for old documents saved before owners were recorded). */
export const canManage = (doc: db.Row, userId: string) => !doc.createdBy || doc.createdBy === userId;

export function docLevel(doc: db.Row, userId: string): Level {
  if (canManage(doc, userId)) return "download";
  const grants = (doc.grants ?? {}) as Record<string, unknown>;
  const g = grants[userId];
  return higher(everyoneOf(doc), isLevel(g) ? g : "none");
}

/** Edit the details or delete: the owner, or anyone while the document is fully open. */
export const canEdit = (doc: db.Row, userId: string) => canManage(doc, userId) || everyoneOf(doc) === "download";

const docsWithFile = (fileId: string) =>
  db.list("documents").filter((d) => Array.isArray(d.attachments) && d.attachments.includes(fileId));

/** The user's level for a file, or null when the file is not part of any document (no extra rules). */
export function fileLevel(fileId: string, userId: string): Level | null {
  const docs = docsWithFile(fileId);
  if (!docs.length) return null;
  const file = db.get("files", fileId);
  if (file?.uploadedBy === userId) return "download";
  return docs.reduce<Level>((lvl, d) => higher(lvl, docLevel(d, userId)), "none");
}

/** Whether the user may delete a file outright. */
export function canDeleteFile(fileId: string, userId: string) {
  const docs = docsWithFile(fileId);
  if (!docs.length) return true;
  return docs.every((d) => canManage(d, userId));
}

/**
 * A user may only attach a file to a document if they could already download it. This stops someone
 * copying a restricted file's id into a document of their own to get around the rules.
 */
export function canAttach(fileId: string, userId: string) {
  const lvl = fileLevel(fileId, userId);
  return lvl === null || lvl === "download";
}

/** Clean the access fields sent by the client. */
export function cleanAccess(body: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  if ("everyone" in body) out.everyone = isLevel(body.everyone) ? body.everyone : "download";
  if ("grants" in body) {
    const grants: Record<string, Level> = {};
    const raw = body.grants && typeof body.grants === "object" ? (body.grants as Record<string, unknown>) : {};
    for (const [uid, lvl] of Object.entries(raw)) if (isLevel(lvl) && lvl !== "none") grants[uid] = lvl;
    out.grants = grants;
  }
  return out;
}

/** What the client is told about its own rights (never stored). */
export const withRights = (doc: db.Row, userId: string) => ({
  ...doc,
  myAccess: docLevel(doc, userId),
  canManage: canManage(doc, userId),
  canEdit: canEdit(doc, userId),
});
