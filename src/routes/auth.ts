import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import * as db from "../db";
import { JWT_SECRET, requireAuth, type AuthedRequest } from "../middleware/requireAuth";

const router = Router();

const signToken = (user: db.Row) =>
  jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: "7d" });

export const ROLES = ["superadmin", "manager", "finance", "user"] as const;
export type Role = (typeof ROLES)[number];
const isRole = (r: unknown): r is Role => typeof r === "string" && (ROLES as readonly string[]).includes(r);
export const roleOf = (u?: db.Row): Role => (isRole(u?.role) ? u!.role : "user");

/**
 * There must always be a Super Admin. If there is none (e.g. accounts made before roles existed),
 * the oldest account becomes one.
 */
async function ensureSuperAdmin() {
  const users = db.list("users");
  if (!users.length || users.some((u) => roleOf(u) === "superadmin")) return;
  const oldest = [...users].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))[0]!;
  await db.update("users", oldest.id, { role: "superadmin" });
}

const publicUser = (u: db.Row) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  organization: u.organization,
  role: roleOf(u),
  createdAt: u.createdAt,
});

/** Only a Super Admin may continue. */
async function requireSuperAdmin(req: AuthedRequest, res: import("express").Response, next: import("express").NextFunction) {
  await ensureSuperAdmin();
  if (roleOf(db.get("users", req.user!.id)) !== "superadmin") {
    return res.status(403).json({ message: "Only a Super Admin can do this" });
  }
  next();
}

const findByEmail = (email: string) =>
  db.list("users").find((u) => String(u.email).toLowerCase() === email.toLowerCase());

router.post("/signup", async (req, res) => {
  const { name, email, password, organization } = req.body ?? {};

  if (!name || !email || !password) {
    return res.status(400).json({ message: "Name, email and password are required" });
  }
  if (password.length < 6) {
    return res.status(400).json({ message: "Password must be at least 6 characters" });
  }
  if (findByEmail(email)) {
    return res.status(409).json({ message: "Email already registered" });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  // The very first account runs the system; everyone after starts as a normal user.
  const role: Role = db.list("users").length === 0 ? "superadmin" : "user";
  const user = await db.insert("users", { name, email, organization: organization || "", passwordHash, role });

  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

router.post("/login", async (req, res) => {
  const { email, password } = req.body ?? {};

  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  const user = findByEmail(email);
  if (!user || !(await bcrypt.compare(password, String(user.passwordHash)))) {
    return res.status(401).json({ message: "Invalid email or password" });
  }

  await ensureSuperAdmin();
  res.json({ token: signToken(user), user: publicUser(db.get("users", user.id)!) });
});

router.get("/me", requireAuth, async (req: AuthedRequest, res) => {
  await ensureSuperAdmin();
  const user = db.get("users", req.user!.id);
  if (!user) return res.status(401).json({ message: "Account no longer exists" });
  res.json({ user: publicUser(user) });
});

/** Everyone with an account, for choosing who can see a document. */
router.get("/users", requireAuth, async (_req, res) => {
  await ensureSuperAdmin();
  res.json(
    db
      .list("users")
      .map(publicUser)
      .sort((a, b) => String(a.name).localeCompare(String(b.name))),
  );
});

const superAdminCount = () => db.list("users").filter((u) => roleOf(u) === "superadmin").length;

router.put("/users/:id/role", requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  const target = db.get("users", req.params.id);
  if (!target) return res.status(404).json({ message: "User not found" });
  const role = req.body?.role;
  if (!isRole(role)) return res.status(400).json({ message: "Unknown role" });
  if (roleOf(target) === "superadmin" && role !== "superadmin" && superAdminCount() <= 1) {
    return res.status(400).json({ message: "There must be at least one Super Admin" });
  }
  res.json(publicUser((await db.update("users", target.id, { role }))!));
});

router.delete("/users/:id", requireAuth, requireSuperAdmin, async (req: AuthedRequest, res) => {
  const target = db.get("users", req.params.id);
  if (!target) return res.status(404).json({ message: "User not found" });
  if (target.id === req.user!.id) return res.status(400).json({ message: "You cannot remove your own account" });
  if (roleOf(target) === "superadmin" && superAdminCount() <= 1) {
    return res.status(400).json({ message: "There must be at least one Super Admin" });
  }
  // Their documents would otherwise have no owner who can manage access: hand them to the admin.
  for (const d of db.list("documents").filter((d) => d.createdBy === target.id)) {
    const grants = { ...((d.grants ?? {}) as Record<string, unknown>) };
    delete grants[target.id];
    await db.update("documents", d.id, { createdBy: req.user!.id, grants });
  }
  for (const d of db.list("documents")) {
    const grants = (d.grants ?? {}) as Record<string, unknown>;
    if (target.id in grants) {
      const next = { ...grants };
      delete next[target.id];
      await db.update("documents", d.id, { grants: next });
    }
  }
  await db.remove("users", target.id);
  res.status(204).end();
});

export default router;
