/** Base URL of the FlashGen API (backend/). Set VITE_API_URL in .env.local to change it. */
export const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:8000").replace(/\/+$/, "")
