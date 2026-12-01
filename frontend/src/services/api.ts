import axios, { AxiosError, type AxiosInstance } from 'axios'

import type { ApiErrorBody } from '@/types'

/** The single Axios client; authentication is carried by the server's HttpOnly cookie. */
export const api: AxiosInstance = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  timeout: 15_000,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

let handleUnauthorized: () => void = () => undefined

export function setUnauthorizedHandler(handler: () => void): void {
  handleUnauthorized = handler
}

api.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (
      error instanceof AxiosError &&
      error.response?.status === 401 &&
      !error.config?.url?.endsWith('/auth/login')
    ) {
      handleUnauthorized()
    }
    return Promise.reject(error)
  },
)

/** A normalized error for the UI. Use it in catch blocks instead of reading axios internals. */
export interface ApiError {
  /** HTTP status, or null when the server couldn't be reached. */
  status: number | null
  /** All messages from the backend (validation errors send one per field). */
  messages: string[]
  /** Seconds from a Retry-After header, else null. */
  retryAfterSeconds: number | null
  isNetworkError: boolean
}

export function toApiError(error: unknown): ApiError {
  if (!(error instanceof AxiosError)) {
    return { status: null, messages: [], retryAfterSeconds: null, isNetworkError: false }
  }
  const response = error.response
  if (!response) {
    return { status: null, messages: [], retryAfterSeconds: null, isNetworkError: true }
  }
  const body = response.data as Partial<ApiErrorBody> | undefined
  const message = body?.message
  const retryAfter = Number.parseInt(String(response.headers['retry-after'] ?? ''), 10)
  return {
    status: response.status,
    messages: Array.isArray(message) ? message : message ? [message] : [],
    retryAfterSeconds: Number.isFinite(retryAfter) ? retryAfter : null,
    isNetworkError: false,
  }
}
