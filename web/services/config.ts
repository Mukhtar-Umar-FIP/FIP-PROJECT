/**
 * Base URL of the FlashGen API (backend/). Set VITE_API_URL in .env.local for
 * development, and in the hosting provider's environment variables (e.g.
 * Vercel → Settings → Environment Variables) for production builds. Vite
 * bakes it in at build time, so redeploy after changing it.
 */
const configured = import.meta.env.VITE_API_URL as string | undefined

if (!configured && import.meta.env.PROD) {
  console.error(
    "VITE_API_URL is not set, so FlashGen is calling http://localhost:8000. " +
      "Set it to your backend's URL in your hosting provider's environment variables and redeploy.",
  )
}

export const API_URL = (configured || "http://localhost:8000").replace(/\/+$/, "")
