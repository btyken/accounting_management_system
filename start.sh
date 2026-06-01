#!/bin/bash
# ============================================================
# Accounting App — One-Command Startup Script
# Usage: ./start.sh
# ============================================================
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$SCRIPT_DIR/backend"
FRONTEND_DIR="$SCRIPT_DIR/frontend"
DB_NAME="accounting_db"

# ── Colours ──────────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
BLUE='\033[0;34m'; BOLD='\033[1m'; RESET='\033[0m'

log()  { echo -e "${BLUE}▶${RESET} $1"; }
ok()   { echo -e "${GREEN}✔${RESET} $1"; }
warn() { echo -e "${YELLOW}⚠${RESET}  $1"; }
err()  { echo -e "${RED}✘${RESET} $1"; exit 1; }

echo ""
echo -e "${BOLD}╔══════════════════════════════════════╗${RESET}"
echo -e "${BOLD}║   Accounting & Finance System        ║${RESET}"
echo -e "${BOLD}╚══════════════════════════════════════╝${RESET}"
echo ""

# ── 1. Check Node.js ─────────────────────────────────────────
log "Checking Node.js..."
if ! command -v node &>/dev/null; then
  err "Node.js not found. Install it from https://nodejs.org (v18+)"
fi
NODE_VER=$(node -e "process.stdout.write(process.version.slice(1).split('.')[0])")
[ "$NODE_VER" -lt 18 ] && err "Node.js v18+ required (found v${NODE_VER})"
ok "Node.js $(node -v)"

# ── 2. Check / start PostgreSQL ──────────────────────────────
log "Checking PostgreSQL..."
if ! command -v psql &>/dev/null; then
  echo ""
  warn "PostgreSQL not found. Install it with:"
  echo "    brew install postgresql@16"
  echo "    brew services start postgresql@16"
  echo "    export PATH=\"/opt/homebrew/opt/postgresql@16/bin:\$PATH\""
  echo ""
  err "Please install PostgreSQL and re-run this script."
fi
ok "PostgreSQL $(psql --version | awk '{print $3}')"

# Start PostgreSQL if it isn't running
if ! pg_isready -q 2>/dev/null; then
  log "Starting PostgreSQL..."
  if command -v brew &>/dev/null; then
    brew services start postgresql@16 2>/dev/null || brew services start postgresql 2>/dev/null || true
    sleep 2
  fi
  pg_isready -q || err "Could not start PostgreSQL. Run: brew services start postgresql"
fi
ok "PostgreSQL is running"

# ── 3. Create database if missing ───────────────────────────
log "Checking database '$DB_NAME'..."
createdb -U postgres "$DB_NAME" 2>/dev/null && ok "Database created" || ok "Database already exists"

# ── 4. Run migration (idempotent check) ──────────────────────
log "Checking schema..."
TABLE_COUNT=$(psql -U postgres "$DB_NAME" -tAc "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public'" 2>/dev/null || echo "0")
if [ "$TABLE_COUNT" -lt 5 ]; then
  log "Running migration..."
  psql -U postgres "$DB_NAME" -f "$BACKEND_DIR/migrations/001_schema.sql" \
    && ok "Schema + seed data applied" \
    || err "Migration failed. Check the error above."
else
  ok "Schema already applied ($TABLE_COUNT tables found)"
fi

# ── 5. Install backend dependencies ─────────────────────────
log "Installing backend dependencies..."
cd "$BACKEND_DIR"
if [ ! -d node_modules ] || [ package.json -nt node_modules ]; then
  npm install --silent && ok "Backend packages installed" || err "npm install failed in backend/"
else
  ok "Backend packages up to date"
fi

# ── 6. Install frontend dependencies ────────────────────────
log "Installing frontend dependencies..."
cd "$FRONTEND_DIR"
if [ ! -d node_modules ] || [ package.json -nt node_modules ]; then
  npm install --silent && ok "Frontend packages installed" || err "npm install failed in frontend/"
else
  ok "Frontend packages up to date"
fi

# ── 7. Launch both servers ───────────────────────────────────
echo ""
echo -e "${BOLD}Starting servers...${RESET}"
echo ""

# Kill any processes already on these ports
lsof -ti:3001 | xargs kill -9 2>/dev/null || true
lsof -ti:5173 | xargs kill -9 2>/dev/null || true
sleep 1

# Backend
cd "$BACKEND_DIR"
node src/server.js &
BACKEND_PID=$!

# Wait briefly and confirm it's up
sleep 2
if ! kill -0 $BACKEND_PID 2>/dev/null; then
  err "Backend failed to start. Check that DATABASE_URL in backend/.env is correct."
fi
ok "Backend running on http://localhost:3001  (PID $BACKEND_PID)"

# Frontend
cd "$FRONTEND_DIR"
npm run dev -- --open &
FRONTEND_PID=$!
sleep 2
ok "Frontend running on http://localhost:5173  (PID $FRONTEND_PID)"

echo ""
echo -e "${BOLD}╔══════════════════════════════════════════════╗${RESET}"
echo -e "${BOLD}║  App is live!  http://localhost:5173         ║${RESET}"
echo -e "${BOLD}║                                              ║${RESET}"
echo -e "${BOLD}║  Login:  admin  /  admin123                  ║${RESET}"
echo -e "${BOLD}╚══════════════════════════════════════════════╝${RESET}"
echo ""
echo "  Press Ctrl+C to stop both servers."
echo ""

# ── Cleanup on exit ─────────────────────────────────────────
cleanup() {
  echo ""
  log "Shutting down..."
  kill $BACKEND_PID $FRONTEND_PID 2>/dev/null || true
  ok "Stopped."
}
trap cleanup EXIT INT TERM

# Keep script alive until Ctrl+C
wait
