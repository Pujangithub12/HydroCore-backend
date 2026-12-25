import fs from "fs";
import path from "path";
import crypto from "crypto";

export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), "data"));
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const DB_FILE = path.join(DATA_DIR, "db.json");

export type Row = { id: string; createdAt: string; updatedAt: string; [key: string]: unknown };

export const COLLECTIONS = [
  "users",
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
  "files",
] as const;
export type Collection = (typeof COLLECTIONS)[number];

type Db = Record<Collection, Row[]>;

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function load(): Db {
  const empty = Object.fromEntries(COLLECTIONS.map((c) => [c, []])) as unknown as Db;
  if (!fs.existsSync(DB_FILE)) return empty;
  try {
    return { ...empty, ...JSON.parse(fs.readFileSync(DB_FILE, "utf8")) };
  } catch {
    console.error("Could not parse db.json, starting with an empty database");
    return empty;
  }
}

const db: Db = load();

function save() {
  const tmp = DB_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

/**
 * Running bills are numbered as IPCs (interim payment certificates) now. Older data used "raNo" and
 * default names like "2nd RA Bill": rename the field to "ipcNo" and those names to "IPC : 02". Also mends
 * names saved as "IPC : undefined" by a page that still held the old data.
 */
function migrateIpcNumbers(): boolean {
  let changed = false;
  for (const b of db.runningBills) {
    if ("raNo" in b) {
      if (b.ipcNo === undefined) b.ipcNo = b.raNo;
      delete b.raNo;
      changed = true;
    }
    if (typeof b.name === "string" && /^(\d+(st|nd|rd|th) ra bill|ipc\s*:\s*(undefined|nan))$/i.test(b.name.trim()) && typeof b.ipcNo === "number") {
      b.name = `IPC : ${String(b.ipcNo).padStart(2, "0")}`;
      changed = true;
    }
  }
  return changed;
}
if (migrateIpcNumbers()) save();

export const newId = () => crypto.randomUUID();

export function list(c: Collection, filter: Record<string, string> = {}): Row[] {
  return db[c].filter((r) => Object.entries(filter).every(([k, v]) => String(r[k]) === v));
}

export function get(c: Collection, id: string): Row | undefined {
  return db[c].find((r) => r.id === id);
}

export function insert(c: Collection, data: Record<string, unknown>): Row {
  const now = new Date().toISOString();
  const row: Row = { ...data, id: newId(), createdAt: now, updatedAt: now };
  db[c].push(row);
  save();
  return row;
}

export function update(c: Collection, id: string, data: Record<string, unknown>): Row | undefined {
  const row = get(c, id);
  if (!row) return undefined;
  const { id: _i, createdAt: _c, ...rest } = data;
  void _i;
  void _c;
  Object.assign(row, rest, { updatedAt: new Date().toISOString() });
  save();
  return row;
}

/** Removes matching rows; returns the removed rows. Does not save (caller saves). */
function removeWhere(c: Collection, pred: (r: Row) => boolean): Row[] {
  const removed = db[c].filter(pred);
  db[c] = db[c].filter((r) => !pred(r));
  return removed;
}

function deleteFileRows(ids: unknown) {
  if (!Array.isArray(ids)) return;
  for (const f of removeWhere("files", (r) => ids.includes(r.id))) {
    fs.rm(path.join(UPLOAD_DIR, String(f.storedName)), { force: true }, () => {});
  }
}

const withFiles = (rows: Row[]) => rows.forEach((r) => deleteFileRows(r.attachments));

/** Delete a row and everything that depends on it. */
export function remove(c: Collection, id: string): boolean {
  const removed = removeWhere(c, (r) => r.id === id);
  if (!removed.length) return false;
  withFiles(removed);

  if (c === "projects") {
    for (const child of ["licenses", "forestDocs", "forestMovements", "tasks", "documents", "runningBills"] as const) {
      withFiles(removeWhere(child, (r) => r.projectId === id));
    }
    const contractors = removeWhere("contractors", (r) => r.projectId === id);
    withFiles(contractors);
    const contractorIds = contractors.map((r) => r.id);
    const bills = removeWhere("bills", (r) => contractorIds.includes(String(r.contractorId)));
    withFiles(bills);
    const billIds = bills.map((b) => b.id);
    removeWhere("payments", (r) => billIds.includes(String(r.billId)));
  }
  if (c === "contractors") {
    const bills = removeWhere("bills", (r) => r.contractorId === id);
    withFiles(bills);
    const billIds = bills.map((b) => b.id);
    removeWhere("payments", (r) => billIds.includes(String(r.billId)));
  }
  if (c === "forestDocs") withFiles(removeWhere("forestMovements", (r) => r.forestDocId === id));
  if (c === "bills") removeWhere("payments", (r) => r.billId === id);
  if (c === "files") deleteFileRows([id]);

  save();
  return true;
}