import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

export const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";

// Route parameters here are always single values, never lists.
export type AuthedRequest = Request<Record<string, string>> & { user?: { id: string; email: string } };

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : (req.query.token as string | undefined);
  if (!token) return res.status(401).json({ message: "Not signed in" });
  try {
    req.user = jwt.verify(token, JWT_SECRET) as { id: string; email: string };
    next();
  } catch {
    res.status(401).json({ message: "Session expired, please sign in again" });
  }
}
