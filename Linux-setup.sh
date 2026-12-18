#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

MODE="${1:-setup}"

run_setup() {
  echo "============================================================"
  echo "  CAMPUS TRACK-PRO :: LINUX / macOS DEPENDENCY SETUP"
  echo "============================================================"
  echo ""

  # 1. Check Node.js and npm
  if ! command -v node >/dev/null 2>&1; then
    echo "[ERROR] Node.js is not installed or not in PATH."
    echo "        Install Node.js 18+ LTS from https://nodejs.org/ and re-run ./Linux-setup.sh."
    exit 1
  fi

  if ! command -v npm >/dev/null 2>&1; then
    echo "[ERROR] npm was not found in PATH. Reinstall Node.js 18+ LTS and try again."
    exit 1
  fi

  NODE_MAJOR="$(node -v | sed 's/^v//' | cut -d. -f1)"
  echo "[OK] Detected Node.js v${NODE_MAJOR} (Node 18+ required for Ollama fetch)"
  if [ "$NODE_MAJOR" -lt 18 ]; then
    echo "[WARN] Node.js 18+ is required for /api/ai/ask native fetch. Please upgrade Node.js."
  fi
  echo ""

  # 2. Verify expected folder structure (without altering project layout)
  if [ ! -f "$ROOT_DIR/server/package.json" ] || [ ! -f "$ROOT_DIR/client/package.json" ]; then
    echo "[ERROR] server/package.json or client/package.json not found."
    echo "        Make sure Linux-setup.sh is saved in the root CAMPUS TRACK-PRO folder."
    exit 1
  fi

  # 3. Create server/.env from server/.env.example if missing
  if [ ! -f "$ROOT_DIR/server/.env" ]; then
    if [ -f "$ROOT_DIR/server/.env.example" ]; then
      cp "$ROOT_DIR/server/.env.example" "$ROOT_DIR/server/.env"
      echo "[OK] Created server/.env from server/.env.example"
    else
      cat <<'EOF' > "$ROOT_DIR/server/.env"
DATABASE_URL="postgresql://postgres:password@localhost:5432/campustrack?schema=public"
JWT_SECRET="campustrack_pro_super_secret_jwt_key_2026"
GOOGLE_MAPS_API_KEY=""
PORT=5000
OLLAMA_MODEL="gemma4:12b"
EOF
      echo "[OK] Created default server/.env"
    fi
  else
    echo "[OK] server/.env already exists (kept your existing settings)"
  fi

  # 4. Create client/.env if missing (for optional Google Maps API key)
  if [ ! -f "$ROOT_DIR/client/.env" ]; then
    printf "VITE_GOOGLE_MAPS_API_KEY=\n" > "$ROOT_DIR/client/.env"
    echo "[OK] Created client/.env (add your Google Maps API key there for satellite tiles)"
  else
    echo "[OK] client/.env already exists (kept your existing settings)"
  fi
  echo ""

  # 5. Install Server Dependencies & Generate Prisma Client
  echo "[1/3] Installing SERVER dependencies..."
  (cd "$ROOT_DIR/server" && npm install)

  echo ""
  echo "[2/3] Generating Prisma Client..."
  (cd "$ROOT_DIR/server" && npm run prisma:generate) || \
    echo "[WARN] Prisma generate returned a warning. App can still run in in-memory mode."
  echo ""

  # 6. Install Client Dependencies
  echo "[3/3] Installing CLIENT dependencies..."
  (cd "$ROOT_DIR/client" && npm install)
  echo ""

  # 7. Optional Ollama Check
  if command -v ollama >/dev/null 2>&1; then
    echo "[OK] Ollama detected in PATH. Pull model if needed: ollama pull gemma4:12b"
  else
    echo "[INFO] Ollama not found in PATH. AI Assistant will use Telemetry Engine Fallback."
  fi

  echo ""
  echo "============================================================"
  echo "  SETUP COMPLETE!"
  echo "  Launch anytime with: ./Linux-setup.sh --start"
  echo "============================================================"
}

start_app() {
  if [ ! -d "$ROOT_DIR/server/node_modules" ] || [ ! -d "$ROOT_DIR/client/node_modules" ] || [ ! -f "$ROOT_DIR/server/.env" ]; then
    echo "[INFO] Dependencies or .env missing. Running setup first..."
    run_setup
  fi

  echo ""
  echo "============================================================"
  echo "  LAUNCHING CAMPUS TRACK-PRO"
  echo "============================================================"

  SERVER_PID=""
  CLIENT_PID=""

  cleanup() {
    echo ""
    echo "Stopping CampusTrack Pro..."
    [ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null || true
    [ -n "$CLIENT_PID" ] && kill "$CLIENT_PID" 2>/dev/null || true
    wait 2>/dev/null || true
  }
  trap cleanup INT TERM EXIT

  echo "[1/2] Starting Backend Server on http://localhost:5000 ..."
  (cd "$ROOT_DIR/server" && npm run dev) &
  SERVER_PID=$!

  sleep 3

  echo "[2/2] Starting Frontend Client on http://localhost:5173 ..."
  (cd "$ROOT_DIR/client" && npm run dev) &
  CLIENT_PID=$!

  sleep 3

  URL="http://localhost:5173"
  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 &
  elif command -v open >/dev/null 2>&1; then
    open "$URL"
  fi

  echo ""
  echo "============================================================"
  echo "  CampusTrack Pro is running!"
  echo "  - Frontend : http://localhost:5173"
  echo "  - Backend  : http://localhost:5000"
  echo "  TIP: Open a 2nd browser tab to test Driver + Student live!"
  echo "  Press Ctrl+C in this terminal to stop both servers."
  echo "============================================================"

  wait
}

case "$MODE" in
  --start)
    start_app
    ;;
  --setup-and-start)
    run_setup
    start_app
    ;;
  setup|--setup|"")
    run_setup
    ;;
  *)
    echo "Usage: ./Linux-setup.sh [--setup | --start | --setup-and-start]"
    exit 1
    ;;
esac
