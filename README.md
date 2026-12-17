# SpendWise — Personal Expense & Budget Manager

A production-ready, three-tier full-stack web application for tracking personal income and expenses, setting monthly category budgets with real-time 80%/100% alerts, and exporting CSV/PDF financial reports.

---

## Tech Stack
- **Frontend:** HTML5, CSS3 (Flexbox/Grid, responsive 360px–1920px+, `@media print`), Vanilla ES6+ JavaScript, Chart.js (CDN)
- **Backend:** Node.js (v20+), Express.js REST API (Controller-Route-Middleware architecture)
- **Database:** SQLite 3 (`better-sqlite3`) with `PRAGMA foreign_keys = ON;`
- **Security:** `bcryptjs` (10 salt rounds), `jsonwebtoken` (JWT Bearer auth), `helmet`, `cors`, `dotenv`, parameterized SQL queries

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment (optional for local dev):**
   Copy `.env.example` to `.env` and set a strong `JWT_SECRET` if desired. Safe local defaults are built in.
   ```bash
   cp .env.example .env
   ```

3. **Start the application:**
   ```bash
   npm start
   ```
   The SQLite database (`./data/spendwise.db`) is automatically created, migrated, and seeded on first startup.

4. **Open in browser:**
   Visit `http://localhost:3000` (health check: `GET /api/health` -> `{"status":"ok"}`).

---

## Demo Admin Credentials

A demo administrator account is automatically seeded on startup so you can immediately test the **Admin Oversight** tab in `profile.html`:

- **Email:** `admin@spendwise.app`
- **Password:** `Admin@1234`
- **Role:** `admin`

---

## Free Deployment Guide (Render / Railway)

Because SpendWise serves the `client/` static frontend directly from `server/server.js`, it deploys as a **single Node.js web service**.

### Option A: Render
1. Push this repository to GitHub/GitLab.
2. Create a new **Web Service** on [Render](https://render.com) connected to your repo.
3. Configure:
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. Add **Environment Variables**:
   - `NODE_ENV` = `production`
   - `JWT_SECRET` = `<generate-a-long-random-string>`
   - `DB_PATH` = `/var/data/spendwise.db` (if using a Persistent Disk) or `./data/spendwise.db` (ephemeral demo)
5. **Persistent Disk Note for SQLite:**
   Render's free tier uses an ephemeral filesystem (data resets on redeploy/spin-down). To persist SQLite data across deploys, attach a **Persistent Disk** mounted at `/var/data` (available on Render paid disk plans) and set `DB_PATH=/var/data/spendwise.db`.

### Option B: Railway
1. Create a new project on [Railway](https://railway.app) from your GitHub repo.
2. Configure:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
3. Add **Variables**:
   - `NODE_ENV` = `production`
   - `JWT_SECRET` = `<generate-a-long-random-string>`
   - `DB_PATH` = `/data/spendwise.db`
4. **Persistent Volume Note for SQLite:**
   Attach a Railway **Volume** mounted at `/data` and set `DB_PATH=/data/spendwise.db` so your SQLite database persists across restarts and deployments.
