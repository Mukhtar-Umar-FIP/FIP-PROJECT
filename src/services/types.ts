import type {
  CardStatus,
  Deck,
  DeckUpdate,
  ExtractedFile,
  GenerationRequest,
  GenerationResult,
  NewDeckInput,
  Settings,
  UsageStats,
  User,
} from "@/types"

/**
 * The contract between the UI and the backend.
 *
 * The UI only talks to these interfaces. Decks, generation and stats go to
 * the FlashGen API (backend/, see ./flashgen-api.ts); settings are
 * preferences kept in this browser.
 */
export interface FlashGenApi {
  decks: {
    list(): Promise<Deck[]>
    get(id: string): Promise<Deck | null>
    create(input: NewDeckInput): Promise<Deck>
    update(id: string, patch: DeckUpdate): Promise<Deck>
    remove(id: string): Promise<void>
    recordReview(deckId: string, cardId: string, status: CardStatus): Promise<Deck>
    completeSession(deckId: string): Promise<Deck>
    resetProgress(deckId: string): Promise<Deck>
  }
  generation: {
    generate(request: GenerationRequest, signal?: AbortSignal): Promise<GenerationResult>
    extractText(file: File): Promise<ExtractedFile>
  }
  settings: {
    get(): Promise<Settings>
    update(next: Settings): Promise<Settings>
  }
  stats: {
    get(): Promise<UsageStats>
  }
  /** Resets this browser's preferences to the defaults. Decks are not affected. */
  reset(): Promise<void>
}

export interface SignUpResult {
  /** False when the account must be confirmed from an email first. */
  signedIn: boolean
  message: string
}

export interface AuthApi {
  signUp(input: { name: string; email: string; password: string }): Promise<SignUpResult>
  signIn(email: string, password: string): Promise<User>
  /** Signs in with tokens from an email confirmation link. */
  adoptTokens(tokens: { accessToken: string; refreshToken: string; expiresAt: number }): Promise<User>
  signOut(): Promise<void>
  me(): Promise<User>
  updateProfile(changes: Partial<Pick<User, "name" | "institution">>): Promise<User>
}

/**
 * An error from the API. `code` is the server's stable error code
 * (e.g. "not_found", "invalid_input", "insufficient_material",
 * "invalid_credentials", "unauthorized", "rate_limited") or one of the
 * client-side codes "network" and "unknown".
 */
export class ApiError extends Error {
  readonly code: string
  readonly status?: number

  constructor(code: string, message: string, status?: number) {
    super(message)
    this.name = "ApiError"
    this.code = code
    this.status = status
  }
}
