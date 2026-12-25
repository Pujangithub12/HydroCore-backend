import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth";
import recordRoutes from "./routes/records";
import fileRoutes from "./routes/files";
import { requireAuth } from "./middleware/requireAuth";

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({ origin: process.env.CORS_ORIGIN || "http://localhost:5173" }));
app.use(express.json({ limit: "5mb" }));

app.use("/api/auth", authRoutes);
app.use("/api/files", requireAuth, fileRoutes);
app.use("/api/records", requireAuth, recordRoutes);

app.listen(Number(PORT), "0.0.0.0", () => {
  console.log(`HydroCore backend running on port ${PORT}`);
});