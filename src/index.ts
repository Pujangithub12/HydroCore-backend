import fs from "fs";

// Settings may come from a .env file next to package.json (for running on your own computer).
// On a host such as Render, set them as environment variables instead.
if (fs.existsSync(".env")) process.loadEnvFile(".env");

import type { ErrorRequestHandler } from "express";

async function main() {
  // Loaded after the .env file, since these read their settings when they start.
  const { default: express } = await import("express");
  const { default: cors } = await import("cors");
  const db = await import("./db");
  const { default: authRoutes } = await import("./routes/auth");
  const { default: recordRoutes } = await import("./routes/records");
  const { default: fileRoutes } = await import("./routes/files");
  const { requireAuth } = await import("./middleware/requireAuth");

  await db.init();

  const app = express();
  const PORT = Number(process.env.PORT || 5000);

  // One or more web app addresses, separated by commas, e.g. "https://hydrocore.vercel.app,http://localhost:5173".
  const origins = (process.env.CORS_ORIGIN || "http://localhost:5173")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  app.use(cors({ origin: origins }));
  app.use(express.json({ limit: "5mb" }));

  app.get("/", (_req, res) => {
    res.send("HydroCore backend is running");
  });
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, storage: db.storageKind() });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/files", requireAuth, fileRoutes);
  app.use("/api/records", requireAuth, recordRoutes);

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    void _next;
    console.error(err);
    if (res.headersSent) return;
    const status = typeof err?.status === "number" ? err.status : 500;
    res.status(status).json({ message: status === 500 ? "Something went wrong on the server. Please try again." : err.message });
  };
  app.use(onError);

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`HydroCore backend running on port ${PORT}, storing data in ${db.storageKind() === "supabase" ? "Supabase" : "local files"}`);
  });
}

main().catch((e) => {
  console.error("Could not start:", e instanceof Error ? e.message : e);
  process.exit(1);
});
