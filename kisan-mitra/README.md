# Kisan Mitra – connected project (React + Express + PostgreSQL)

kisan-mitra/
├─ backend/    Express API + PostgreSQL   (runs on http://localhost:3000)
├─ frontend/   React app (Vite)           (runs on http://localhost:5173)
└─ docker-compose.yml   local PostgreSQL

The two parts are already connected: frontend/vite.config.js forwards every /api call to the backend on port 3000.

## Run (3 terminals)
1. Database:   docker compose up -d
2. Install:    npm run install:all
3. Settings:   copy backend/.env.example to backend/.env, set JWT_SECRET, generate a stable base64 32-byte PROFILE_ENCRYPTION_KEY (see backend/.env.example), and add GEMINI_API_KEY for BhoomiBot. Set NODE_ENV=development and ALLOW_DEV_OTP=true only for local OTP testing; configure HTTPS CORS_ORIGINS for a separate production frontend origin.
4. Terminal A: cd backend  &&  npm run dev
5. Terminal B: cd frontend &&  npm run dev
6. Open http://localhost:5173

## Offline and accessibility features
Install the app from a supported browser while online; the service worker caches the app shell and scheme list. Scheme eligibility is calculated on-device. Profile, loan, checklist, and application-tracker data are cached only after opting in under Profile; bank account numbers are excluded, private cached data is cleared on logout, and offline edits are read-only. Reconnect and use the header status control to refresh data. Installable service workers require HTTPS outside localhost.

Voice input and read-aloud use the browser's Web Speech APIs and may not be available in every browser or language. Loan PDF export opens the browser print dialog; choose “Save as PDF”.

## Run as one app (production style)
npm run install:all && npm run build && npm start     -> http://localhost:3000
