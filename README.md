# MHT-CET Counsellor Pro

MHT-CET Counsellor Pro is a counselling dashboard for exploring MHT-CET college cutoff data, building CAP preference lists, comparing colleges, and exporting reports.

## Project Structure

```text
MHT-CET-Counsellor-Pro/
├── client/   # React + TypeScript + Vite frontend
└── server/   # Express + Prisma backend (SQLite)
```

## Key Features

- Cutoff Finder with filters for percentile, branch, district, category, seat pool, and quota
- CAP Option List tab with preference guidance
- Analytics and trends visualizations
- College comparison (up to 4 colleges)
- Report generation with CSV and PDF export
- JWT-based auth backend with admin-only user listing endpoint

## Tech Stack

### Frontend (`/client`)
- React 19 + TypeScript
- Vite
- Tailwind CSS + shadcn/ui
- Recharts, Framer Motion
- jsPDF + jsPDF AutoTable

### Backend (`/server`)
- Node.js + Express
- Prisma ORM
- SQLite (`server/prisma/dev.db`)
- JWT (`jsonwebtoken`) + password hashing (`bcryptjs`)

## Getting Started

### 1) Frontend

```bash
cd client
npm install
npm run dev
```

Frontend scripts:
- `npm run dev` – start Vite dev server
- `npm run build` – type-check and build production bundle
- `npm run lint` – run ESLint
- `npm run preview` – preview production build locally

### 2) Backend

```bash
cd server
npm install
npm start
```

Backend runs on `PORT` (default `5174`).

## Environment Variables

Set in `server/.env`:

- `JWT_SECRET` – signing key for JWT tokens (required for production)
- `PORT` – API server port (optional; defaults to `5174`)

## API Endpoints (Backend)

- `POST /auth/signup` – create user (`username`, `password`, optional `role`)
- `POST /auth/login` – login and receive JWT token
- `GET /auth/me` – get current user (requires a valid JWT bearer token)
- `GET /admin/users` – list users (requires admin JWT)

## Data Files Used by Frontend

Primary static files in `client/public/`:
- `mhtcet_cutoffs.json`
- `mhtcet_facets.json`

The dashboard loads these files at runtime for filtering and analytics.

## Notes

- The frontend currently works primarily with static dataset files in `client/public`.
- A placeholder `client/src/lib/supabase.ts` exists, but auth is implemented in the local Express API (`/server`).
