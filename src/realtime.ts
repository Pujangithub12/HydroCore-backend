import type { Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import jwt from "jsonwebtoken";
import { JWT_SECRET } from "./routes/auth";

const clients = new Set<WebSocket>();

// Attaches a WebSocket server at ws://localhost:5000/ws (login token required)
export function setupRealtime(server: Server) {
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (socket, req) => {
    const token = new URL(req.url ?? "", "http://localhost").searchParams.get("token");

    try {
      jwt.verify(token ?? "", JWT_SECRET);
    } catch {
      socket.close(4401, "Unauthorized");
      return;
    }

    clients.add(socket);
    socket.on("close", () => clients.delete(socket));
    socket.on("error", () => clients.delete(socket));
  });
}

// Tells every connected browser to reload its notifications
export function broadcastRefresh() {
  const message = JSON.stringify({ type: "refresh" });
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) client.send(message);
  }
}

// Reminder stages depend on today's date, so refresh everyone when the day changes
export function startDailyRefresh() {
  let lastDay = new Date().toISOString().slice(0, 10);

  setInterval(() => {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== lastDay) {
      lastDay = today;
      broadcastRefresh();
    }
  }, 60_000);
}