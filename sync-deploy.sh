#!/usr/bin/env bash
# sync-deploy.sh — Zero-token local checks, GitHub push, and Vercel Production sync
# Usage (Git Bash on Windows):
#   ./sync-deploy.sh              # Typecheck + lint + build + commit + push to GitHub
#   ./sync-deploy.sh --fast       # Skip local checks/build and push immediately
#   ./sync-deploy.sh --dry-run    # Run checks & show what would deploy (no commit/push)
#   ./sync-deploy.sh --direct     # Also trigger direct `vercel --prod` via Vercel CLI

set -euo pipefail

DEFAULT_PROJECT_DIR="/c/Users/Ranjana 2/Documents/Classroom Interactive Webpage"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -d "$SCRIPT_DIR/.git" ]; then
  PROJECT_DIR="$SCRIPT_DIR"
else
  PROJECT_DIR="$DEFAULT_PROJECT_DIR"
fi

SKIP_BUILD=false
DIRECT_VERCEL=false
DRY_RUN=false

for arg in "$@"; do
  case "$arg" in
    --fast) SKIP_BUILD=true ;;
    --direct) DIRECT_VERCEL=true ;;
    --dry-run) DRY_RUN=true ;;
    -h|--help)
      sed -n '2,7p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg"
      echo "Use --fast, --dry-run, --direct, or --help"
      exit 1
      ;;
  esac
done

finish() {
  echo ""
  if [ -t 0 ]; then
    read -r -p "Press Enter to close..."
  fi
}
trap finish EXIT

echo "=========================================="
echo "  PulseRoom — Local Verify & Vercel Sync"
echo "=========================================="

if [ ! -d "$PROJECT_DIR" ]; then
  echo "Error: Project folder not found at: $PROJECT_DIR"
  exit 1
fi

cd "$PROJECT_DIR"

# 1. Verify git repository & active branch
if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "Error: This folder is not a Git repository."
  exit 1
fi

BRANCH="$(git branch --show-current || true)"
if [ -z "$BRANCH" ]; then
  echo "Error: Detached HEAD state. Checkout a branch (e.g. main) before deploying."
  exit 1
fi

echo "Folder : $PROJECT_DIR"
echo "Branch : $BRANCH"
if [ "$DRY_RUN" = true ]; then
  echo "Mode   : DRY RUN (no git commit/push, no Vercel CLI)"
fi
echo ""

# 2. Protect .env*.local secrets from ever being committed (handles CRLF safely)
if [ -f ".gitignore" ]; then
  if ! tr -d '\r' < .gitignore | grep -qxE '\.env\*?(\.local)?'; then
    printf '\n.env*.local\n' >> .gitignore
    echo "Added .env*.local to .gitignore for safety."
  fi
fi

# 3. Check working tree status & unpushed local commits
STATUS_OUTPUT="$(git status --porcelain)"
AHEAD_COUNT=0
if git rev-parse --abbrev-ref --symbolic-full-name '@{u}' >/dev/null 2>&1; then
  AHEAD_COUNT="$(git rev-list --count '@{u}..HEAD')"
fi

if [ -z "$STATUS_OUTPUT" ] && [ "$AHEAD_COUNT" -eq 0 ]; then
  echo "No local changes or unpushed commits detected."
  if [ "$DIRECT_VERCEL" = true ] && [ "$DRY_RUN" = false ]; then
    if command -v vercel >/dev/null 2>&1; then
      echo "Running direct Vercel production deploy..."
      vercel --prod
    else
      echo "Vercel CLI not installed."
    fi
  fi
  exit 0
fi

if [ -n "$STATUS_OUTPUT" ]; then
  echo "Changed files:"
  git status -s
  echo ""
fi

if [ "$AHEAD_COUNT" -gt 0 ]; then
  echo "Unpushed local commits ready: $AHEAD_COUNT"
  echo ""
fi

# 4. Remind if .env.local was modified recently (since it is gitignored)
if [ -f ".env.local" ] && [ -n "$(find .env.local -mmin -60 2>/dev/null || true)" ]; then
  echo "[Note] .env.local was edited within the last hour."
  echo "       Remember: .env.local is not pushed to GitHub. Sync any new keys"
  echo "       (e.g. ADMIN_EMAILS) in Vercel -> Project Settings -> Environment Variables."
  echo ""
fi

# 5. Detect modified/new SQL schema or migrations for Supabase Dashboard
SQL_CHANGES="$(echo "$STATUS_OUTPUT" | grep -E "supabase/(schema\.sql|migrations/.*\.sql)" || true)"
if [ -n "$SQL_CHANGES" ]; then
  echo "[Supabase SQL Reminder] Database SQL files changed:"
  echo "$SQL_CHANGES" | sed 's/^/       /'
  echo "       Run any new migration(s) in chronological order inside Supabase Dashboard -> SQL Editor:"
  for mig in supabase/migrations/*.sql; do
    [ -e "$mig" ] && echo "         - $mig"
  done
  echo ""
fi

# 6. Local verification checks (TypeScript + ESLint + Production Build)
if [ "$SKIP_BUILD" = false ]; then
  echo "Step 1/3: Running TypeScript check (tsc --noEmit)..."
  if [ -x "./node_modules/.bin/tsc" ]; then
    ./node_modules/.bin/tsc --noEmit
  else
    npx tsc --noEmit
  fi

  echo "Step 2/3: Running ESLint (npm run lint)..."
  npm run lint

  echo "Step 3/3: Running local production build (npm run build)..."
  npm run build
  echo "All local checks and build passed!"
  echo ""
else
  echo "Skipping local typecheck, lint, and build (--fast mode)."
  echo ""
fi

if [ "$DRY_RUN" = true ]; then
  echo "Dry run complete. Nothing was committed or pushed."
  exit 0
fi

# 7. Stage & commit working tree changes if present
if [ -n "$STATUS_OUTPUT" ]; then
  DEFAULT_MSG="Update $(date '+%Y-%m-%d %H:%M')"
  read -r -p "Commit message [Enter for '$DEFAULT_MSG']: " COMMIT_MSG
  COMMIT_MSG="${COMMIT_MSG:-$DEFAULT_MSG}"

  git add .
  git reset -q -- .env.local .env*.local 2>/dev/null || true
  if ! git diff --cached --quiet; then
    git commit -m "$COMMIT_MSG"
  else
    echo "Nothing staged to commit after safety exclusions."
  fi
fi

# 8. Push to GitHub (triggers Vercel Production auto-deploy)
echo ""
echo "Pushing to GitHub (origin/$BRANCH)..."
git push -u origin "$BRANCH"

# 9. Optional direct Vercel CLI deploy
if [ "$DIRECT_VERCEL" = true ]; then
  if command -v vercel >/dev/null 2>&1; then
    echo ""
    echo "Deploying directly via Vercel CLI..."
    vercel --prod
  else
    echo ""
    echo "Vercel CLI not installed. GitHub push already triggered Vercel auto-deploy."
  fi
fi

echo ""
echo "Done! Code pushed to GitHub — Vercel will update your live site in ~1 minute."
