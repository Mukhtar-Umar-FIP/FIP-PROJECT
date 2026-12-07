import { API_URL } from "./config"
import { getAccessToken, refreshSession, session } from "./session"
import { ApiError } from "./types"

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE"
  /** Sent as a JSON body. */
  json?: unknown
  /** Sent as multipart/form-data (file uploads). */
  form?: FormData
  signal?: AbortSignal
  /** Attach the signed-in user's token (default). Off for sign-in and sign-up. */
  auth?: boolean
  /** Use this access token instead of the stored session's. */
  token?: string
}

const NETWORK_MESSAGE = "Can't reach the FlashGen server. Check your connection, or that the backend is running, and try again."

function fallbackMessage(status: number) {
  if (status === 413) return "That file is too large."
  if (status === 429) return "Too many requests. Please wait a moment and try again."
  if (status >= 500) return "Something went wrong on our side. Please try again."
  return "The request couldn't be completed."
}

/** Call the FlashGen API. Errors come back as ApiError with the server's message and code. */
export async function request<T>(path: string, options: RequestOptions = {}, retried = false): Promise<T> {
  const { method = "GET", json, form, signal, auth = true, token } = options
  const headers: Record<string, string> = { Accept: "application/json" }
  if (json !== undefined) headers["Content-Type"] = "application/json"

  if (token) headers.Authorization = `Bearer ${token}`
  else if (auth) {
    const access = await getAccessToken()
    if (!access) throw new ApiError("unauthorized", "Please sign in to continue.")
    headers.Authorization = `Bearer ${access}`
  }

  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: json !== undefined ? JSON.stringify(json) : form,
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error
    throw new ApiError("network", NETWORK_MESSAGE)
  }

  // The access token was rejected: renew it once and retry, else sign out.
  if (response.status === 401 && auth && !token) {
    if (!retried && (await refreshSession())) return request<T>(path, options, true)
    session.set(null, "expired")
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { detail?: unknown; code?: unknown } | null
    const message = typeof body?.detail === "string" ? body.detail : fallbackMessage(response.status)
    const code = typeof body?.code === "string" ? body.code : response.status === 404 ? "not_found" : "unknown"
    throw new ApiError(code, message, response.status)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}
