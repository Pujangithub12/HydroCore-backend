/**
 * Copies the data saved on this computer (DATA_DIR, by default ./data) into Supabase: every record
 * and every uploaded file. Run it once, with the Supabase settings in .env:  npm run import
 *
 * Records already in Supabase with the same id are overwritten with the local copy; others are kept.
 */
import fs from "fs";

if (fs.existsSync(".env")) process.loadEnvFile(".env");

async function main() {
  const { createStore, createLocalStore, DATA_DIR } = await import("./store");
  const { COLLECTIONS } = await import("./db");

  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL (and the other Supabase settings) in .env first.");

  const local = createLocalStore();
  const remote = createStore();
  const data = await local.load();
  await remote.load(); // creates the table and the bucket if needed

  console.log(`Copying from ${DATA_DIR} to Supabase`);
  for (const c of COLLECTIONS) {
    const rows = data[c] ?? [];
    if (c === "files") {
      for (const f of rows) {
        try {
          await remote.putFile(String(f.storedName), await local.getFile(String(f.storedName)), String(f.mime));
        } catch (e) {
          console.warn(`  file ${String(f.name)} skipped: ${e instanceof Error ? e.message : e}`);
        }
      }
    }
    await remote.apply({ save: rows.map((row) => ({ collection: c, row })), drop: [] }, {});
    console.log(`  ${c.padEnd(16)} ${rows.length}`);
  }
  await remote.close();
  console.log("Done.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
