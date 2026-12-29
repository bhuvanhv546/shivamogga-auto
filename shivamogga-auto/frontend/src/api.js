import { io } from "socket.io-client";

export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:5000")
  .trim()
  .replace(/\/+$/, "");

export const socket = io(API_URL, {
  transports: ["websocket", "polling"],
});
