import crypto from "crypto";
import { createStore, type Change, type Row, type Snapshot, type Store } from "./store";

export type { Row };

/**
 * All records, held in memory so reads are instant, and saved through a Store (Supabase or local
 * files, see store.ts). Every change is saved first and only then applied in memory, so memory never
 * shows something the store does not have. Changes are saved one at a time, in order.
 * This assumes a single running server.
 */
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

const empty = () => Object.fromEntries(COLLECTIONS.map((c) => [c, []])) as unknown as Db;
let db: Db = empty();
let store: Store | undefined;

/** Which storage is in use: "supabase" or "local". */
export const storageKind = () => store?.kind;

let queue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(job: () => Promise<T>): Promise<T> {
  const result = queue.then(job);
  queue = result.catch(() => {});
  return result;
}

const st = () => {
  if (!store) throw new Error("Database not started");
  return store;
};

/** Connects to the store and loads every record. Must finish before the server takes requests. */
export async function init(s: Store = createStore()) {
  store = s;
  const loaded = await s.load();
  db = empty();
  for (const c of COLLECTIONS) db[c] = Array.isArray(loaded[c]) ? loaded[c] : [];
  const fixed = migrateIpcNumbers();
  if (fixed.length) await s.apply({ save: fixed.map((row) => ({ collection: "runningBills", row })), drop: [] }, db);
}

export const close = () => store?.close();

/**
 * Running bills are numbered as IPCs (interim payment certificates) now. Older data used "raNo" and
 * default names like "2nd RA Bill": rename the field to "ipcNo" and those names to "IPC : 02". Also mends
 * names saved as "IPC : undefined" by a page that still held the old data. Returns the changed bills.
 */
function migrateIpcNumbers(): Row[] {
  const changed = new Set<Row>();
  for (const b of db.runningBills) {
    if ("raNo" in b) {
      if (b.ipcNo === undefined) b.ipcNo = b.raNo;
      delete b.raNo;
      changed.add(b);
    }
    if (typeof b.name === "string" && /^(\d+(st|nd|rd|th) ra bill|ipc\s*:\s*(undefined|nan))$/i.test(b.name.trim()) && typeof b.ipcNo === "number") {
      b.name = `IPC : ${String(b.ipcNo).padStart(2, "0")}`;
      changed.add(b);
    }
  }
  return [...changed];
}

export const newId = () => crypto.randomUUID();

export function list(c: Collection, filter: Record<string, string> = {}): Row[] {
  return db[c].filter((r) => Object.entries(filter).every(([k, v]) => String(r[k]) === v));
}

export function get(c: Collection, id: string): Row | undefined {
  return db[c].find((r) => r.id === id);
}

/** Saves the change, then applies it to `next` and makes that the data in memory. */
async function commit(change: Change, next: Db) {
  await st().apply(change, next as unknown as Snapshot);
  db = next;
}

const copy = (): Db => Object.fromEntries(COLLECTIONS.map((c) => [c, [...db[c]]])) as unknown as Db;

export function insert(c: Collection, data: Record<string, unknown>): Promise<Row> {
  return oneAtATime(async () => {
    const now = new Date().toISOString();
    const row: Row = { ...data, id: newId(), createdAt: now, updatedAt: now };
    const next = copy();
    next[c].push(row);
    await commit({ save: [{ collection: c, row }], drop: [] }, next);
    return row;
  });
}

export function update(c: Collection, id: string, data: Record<string, unknown>): Promise<Row | undefined> {
  return oneAtATime(async () => {
    const i = db[c].findIndex((r) => r.id === id);
    if (i < 0) return undefined;
    const { id: _i, createdAt: _c, ...rest } = data;
    void _i;
    void _c;
    const row: Row = { ...db[c][i], ...rest, updatedAt: new Date().toISOString() };
    const next = copy();
    next[c][i] = row;
    await commit({ save: [{ collection: c, row }], drop: [] }, next);
    return row;
  });
}

/** The row and everything that depends on it, as [collection, row] pairs. */
function withDependants(c: Collection, id: string): [Collection, Row][] {
  const out: [Collection, Row][] = [];
  const take = (col: Collection, pred: (r: Row) => boolean) => {
    const found = db[col].filter(pred);
    found.forEach((r) => out.push([col, r]));
    return found.map((r) => r.id);
  };
  const billsOf = (contractorIds: string[]) => {
    const billIds = take("bills", (r) => contractorIds.includes(String(r.contractorId)));
    take("payments", (r) => billIds.includes(String(r.billId)));
  };

  if (!take(c, (r) => r.id === id).length) return [];
  if (c === "projects") {
    for (const child of ["licenses", "forestDocs", "forestMovements", "tasks", "documents", "runningBills"] as const) {
      take(child, (r) => r.projectId === id);
    }
    billsOf(take("contractors", (r) => r.projectId === id));
  }
  if (c === "contractors") billsOf([id]);
  if (c === "forestDocs") take("forestMovements", (r) => r.forestDocId === id);
  if (c === "bills") take("payments", (r) => r.billId === id);

  // Files attached to anything removed go too.
  const fileIds = out.flatMap(([, r]) => (Array.isArray(r.attachments) ? r.attachments.map(String) : []));
  take("files", (r) => fileIds.includes(r.id) && !out.some(([col, x]) => col === "files" && x.id === r.id));
  return out;
}

/** Delete a row and everything that depends on it, in one saved change. */
export function remove(c: Collection, id: string): Promise<boolean> {
  return oneAtATime(async () => {
    const gone = withDependants(c, id);
    if (!gone.length) return false;
    const goneRows = new Set(gone.map(([, r]) => r));
    const next = copy();
    for (const col of COLLECTIONS) next[col] = next[col].filter((r) => !goneRows.has(r));
    await commit({ save: [], drop: gone.map(([collection, r]) => ({ collection, id: r.id })) }, next);
    const names = gone.filter(([col]) => col === "files").map(([, f]) => String(f.storedName));
    await st().dropFiles(names);
    return true;
  });
}

export const saveFile = (name: string, body: Buffer, mime: string) => st().putFile(name, body, mime);
export const readFile = (name: string) => st().getFile(name);
