import fs from "fs";
import path from "path";
import { Pool } from "pg";
import { createClient } from "@supabase/supabase-js";

/**
 * Where HydroCore keeps its data. There are two kinds of storage:
 *
 * - Supabase, used when DATABASE_URL is set: records in a Postgres table, uploaded files in a
 *   private Storage bucket.
 * - Local files, used otherwise: records in DATA_DIR/db.json, uploaded files in DATA_DIR/uploads.
 *
 * Both are given every change as one batch, so a batch is saved completely or not at all.
 */
export type Row = { id: string; createdAt: string; updatedAt: string; [key: string]: unknown };
export type Snapshot = Record<string, Row[]>;
export type Change = { save: { collection: string; row: Row }[]; drop: { collection: string; id: string }[] };

export interface Store {
  readonly kind: "supabase" | "local";
  load(): Promise<Snapshot>;
  /** `all` is the full data after the change, for stores that write everything at once. */
  apply(change: Change, all: Snapshot): Promise<void>;
  putFile(name: string, body: Buffer, mime: string): Promise<void>;
  getFile(name: string): Promise<Buffer>;
  dropFiles(names: string[]): Promise<void>;
  close(): Promise<void>;
}

function required(name: string, ...alternatives: string[]) {
  for (const n of [name, ...alternatives]) if (process.env[n]) return process.env[n]!;
  throw new Error(`Missing environment variable ${name}. It is needed when DATABASE_URL is set.`);
}

const TABLE = "hydrocore_records";

/** Why the key cannot work for this server, if it is clearly a public key; otherwise undefined. */
function publicKeyProblem(key: string): string | undefined {
  const fix = "Use the secret key (sb_secret_..., or the legacy service_role key) from Supabase > Project Settings > API Keys.";
  if (key.startsWith("sb_publishable_")) return `SUPABASE_SECRET_KEY is the publishable (public) key. ${fix}`;
  const payload = key.split(".")[1];
  if (key.startsWith("eyJ") && payload) {
    try {
      const role = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).role;
      if (role && role !== "service_role") return `SUPABASE_SECRET_KEY is the "${role}" (public) key. ${fix}`;
    } catch {
      // Not a readable token: let Supabase judge it.
    }
  }
  return undefined;
}

function supabaseStore(): Store {
  const secretKey = required("SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY").trim();
  const keyProblem = publicKeyProblem(secretKey);
  if (keyProblem) throw new Error(keyProblem);

  const url = process.env.DATABASE_URL!;
  const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const pool = new Pool({
    connectionString: url,
    max: 5,
    // Supabase requires an encrypted connection. Its certificate is signed by Supabase's own
    // authority, which Node does not know, so the link is encrypted without checking the signer.
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
  pool.on("error", (e) => console.error("Database connection error:", e.message));

  const supabase = createClient(required("SUPABASE_URL").trim(), secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const bucketName = process.env.SUPABASE_BUCKET || "hydrocore-files";
  const bucket = () => supabase.storage.from(bucketName);

  return {
    kind: "supabase",

    async load() {
      await pool.query(`
        create table if not exists ${TABLE} (
          collection text not null,
          id         text not null,
          data       jsonb not null,
          created_at timestamptz not null default now(),
          primary key (collection, id)
        );
        -- No policies: only this server (with the database password) can read or write the table,
        -- never the public Supabase API.
        alter table ${TABLE} enable row level security;
      `);

      const { data: found } = await supabase.storage.getBucket(bucketName);
      if (!found) {
        const { error } = await supabase.storage.createBucket(bucketName, { public: false });
        if (error && !/already exists/i.test(error.message)) {
          const hint = /row-level security|unauthorized|403/i.test(error.message)
            ? " The key in SUPABASE_SECRET_KEY is not allowed to manage Storage: use the secret key (sb_secret_..., or service_role), not the publishable or anon key."
            : "";
          throw new Error(`Could not create the storage bucket: ${error.message}.${hint}`);
        }
      }

      const { rows } = await pool.query<{ collection: string; data: Row }>(
        `select collection, data from ${TABLE} order by created_at, id`,
      );
      const all: Snapshot = {};
      for (const r of rows) (all[r.collection] ??= []).push(r.data);
      return all;
    },

    async apply(change) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        for (const { collection, row } of change.save) {
          await client.query(
            `insert into ${TABLE} (collection, id, data) values ($1, $2, $3)
             on conflict (collection, id) do update set data = excluded.data`,
            [collection, row.id, JSON.stringify(row)],
          );
        }
        for (const { collection, id } of change.drop) {
          await client.query(`delete from ${TABLE} where collection = $1 and id = $2`, [collection, id]);
        }
        await client.query("commit");
      } catch (e) {
        await client.query("rollback").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },

    async putFile(name, body, mime) {
      const { error } = await bucket().upload(name, body, { contentType: mime, upsert: true });
      if (error) throw new Error(`Could not store the file: ${error.message}`);
    },

    async getFile(name) {
      const { data, error } = await bucket().download(name);
      if (error || !data) throw new Error(`Could not read the file: ${error?.message ?? "not found"}`);
      return Buffer.from(await data.arrayBuffer());
    },

    async dropFiles(names) {
      if (!names.length) return;
      const { error } = await bucket().remove(names);
      if (error) console.error("Could not delete stored files:", error.message);
    },

    close: () => pool.end(),
  };
}

export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), "data"));

function localStore(): Store {
  const uploads = path.join(DATA_DIR, "uploads");
  const dbFile = path.join(DATA_DIR, "db.json");

  return {
    kind: "local",

    async load() {
      fs.mkdirSync(uploads, { recursive: true });
      if (!fs.existsSync(dbFile)) return {};
      try {
        return JSON.parse(fs.readFileSync(dbFile, "utf8"));
      } catch {
        console.error("Could not read db.json, starting with an empty database");
        return {};
      }
    },

    async apply(_change, all) {
      // Write to a temporary file, then rename it over db.json, so a crash never leaves half a file.
      const tmp = dbFile + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(all, null, 2));
      fs.renameSync(tmp, dbFile);
    },

    async putFile(name, body) {
      fs.writeFileSync(path.join(uploads, name), body);
    },

    async getFile(name) {
      return fs.readFileSync(path.join(uploads, name));
    },

    async dropFiles(names) {
      for (const n of names) fs.rm(path.join(uploads, n), { force: true }, () => {});
    },

    close: async () => {},
  };
}

export const createStore = (): Store => (process.env.DATABASE_URL ? supabaseStore() : localStore());
export const createLocalStore = localStore;
