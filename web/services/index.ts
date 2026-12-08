import { flashgenApi } from "./flashgen-api"
import type { FlashGenApi } from "./types"

/** The single entry point the UI uses to reach the backend. */
export const api: FlashGenApi = flashgenApi

export { authApi } from "./auth-api"
export { DEFAULT_SETTINGS } from "./flashgen-api"
export { session } from "./session"
export { ApiError } from "./types"
export type { AuthApi, FlashGenApi, SignUpResult } from "./types"
