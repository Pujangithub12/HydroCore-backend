import http from "http";
import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth";
import licenseRoutes from "./routes/licenses";
import projectRoutes from "./routes/projects";
import notificationRoutes from "./routes/notifications";
import { setupRealtime, startDailyRefresh } from "./realtime";

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json());

app.use("/api/auth", authRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/licenses", licenseRoutes);
app.use("/api/notifications", notificationRoutes);

const server = http.createServer(app);
setupRealtime(server);
startDailyRefresh();

server.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});