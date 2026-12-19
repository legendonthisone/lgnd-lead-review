import { lazy } from 'react'

// Loaded only on /owner, so the public demo never downloads the backend SDK.
const OwnerLazy = lazy(() => import('./OwnerApp.tsx'))

export default OwnerLazy
