import { createClient } from '@aws-amplifygen3/backend-client-js'

// Only the owner page imports this file, and main.tsx loads that page lazily, so the public
// demo at "/" never loads the SDK and never calls the backend.
// The URL and publishable key are inlined at build time by vite.config.ts (both are safe in
// browser code). Nothing here can bypass row level security.
type Client = ReturnType<typeof createClient<any>>

const url: string = import.meta.env.AMPLIFY_BACKEND_URL ?? ''
const key: string = import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? ''

let client: Client | undefined

export function isBackendConfigured(): boolean {
  return url !== '' && key !== ''
}

export function backend(): Client {
  if (!client) client = createClient(url, key)
  return client
}
