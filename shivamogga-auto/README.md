# Shivamogga Prepaid Auto-Rickshaw Ecosystem

Full-stack **JavaScript-only** application using React + Three.js + Leaflet/OSRM + QRCode + Socket.IO + Express + Neon PostgreSQL.

## Quick Start (Windows PowerShell)

1. **Database (Neon PostgreSQL):**
   - Paste `backend/schema.sql` into your Neon SQL Editor and run it.
   - Copy `backend/.env.example` to `backend/.env` and paste your Neon `DATABASE_URL`.

2. **Start Backend:**
   ```powershell
   cd backend
   npm.cmd install
   npm.cmd start
   ```

3. **Start Frontend (second terminal):**
   ```powershell
   cd frontend
   npm.cmd install
   npm.cmd run dev
   ```

4. Open `http://localhost:5173`.
   - **Traffic Police Admin:** Phone `9000000001` | Password `police123`
