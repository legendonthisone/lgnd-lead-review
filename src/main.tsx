import { StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import OwnerApp from './owner/OwnerLazy.tsx'

// "/" is the public demo (sample data, no login, no backend). "/owner" is the signed-in app.
// The owner code is loaded only on /owner, so the demo never loads the backend SDK.
const isOwnerRoute = /^\/owner\/?$/.test(window.location.pathname)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isOwnerRoute ? (
      <Suspense fallback={<p>Loading…</p>}>
        <OwnerApp />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
)
