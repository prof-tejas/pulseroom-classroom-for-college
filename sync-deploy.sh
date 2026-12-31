#!/usr/bin/env bash
# sync-deploy.sh — Zero-token local build, GitHub push, and Vercel Production sync
# Usage (Git Bash on Windows):
#   ./sync-deploy.sh              # Build check + push to GitHub (triggers Vercel auto-deploy)
#   ./sync-deploy.sh --fast       # Skip local npm run build and push immediately
#   ./sync-deploy.sh --direct     # Also trigger direct `vercel --prod` deploy via Vercel CLI

set -euo pipefail

PROJECT_DIR="/c/Users/Ranjana 2/Documents/Classroom Interactive Webpage"
SKIP_BUILD=false
DIRECT_VERCEL=false

for arg in "$@"; do
  case "$arg" in
    --fast) SKIP_BUILD=true ;;
    --direct) DIRECT_VERCEL=true ;;
  esac
done

finish() {
  echo ""
  read -r -p "Press Enter to close..."
}
trap finish EXIT

echo "=========================================="
echo "  PulseRoom — Local Sync & Vercel Deploy"
echo "=========================================="

if [ ! -d "$PROJECT_DIR" ]; then
  echo "Error: Project folder not found at: $PROJECT_DIR"
  exit 1
fi

cd "$PROJECT_DIR"

# 1. Verify git repository & branch
if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "Error: This folder is not a Git repository."
  exit 1
fi

BRANCH="$(git branch --show-current)"
echo "Folder : $PROJECT_DIR"
echo "Branch : $BRANCH"
echo ""

# 2. Protect .env.local from ever being pushed to GitHub
if [ -f ".gitignore" ] && ! grep -qxF ".env.local" .gitignore && ! grep -qxF ".env*.local" .gitignore; then
  echo ".env.local" >> .gitignore
  echo "Added .env.local to .gitignore for safety."
fi

# 3. Check for changes
if [ -z "$(git status --porcelain)" ]; then
  echo "No local file changes detected. Nothing to push."
  if [ "$DIRECT_VERCEL" = true ]; then
    echo "Running direct Vercel production deploy..."
    vercel --prod
  fi
  exit 0
fi

echo "Changed files:"
git status -s
echo ""

# 4. Remind if .env.local was modified recently (since it is gitignored)
if [ -f ".env.local" ] && [ -n "$(find .env.local -mmin -60 2>/dev/null || true)" ]; then
  echo "[Note] .env.local was edited within the last hour."
  echo "       Remember: .env.local is not pushed to GitHub. Update any new keys in"
  echo "       Vercel Dashboard -> Project Settings -> Environment Variables."
  echo ""
fi

# 5. Remind if supabase/schema.sql changed
if git status --porcelain | grep -q "schema.sql"; then
  echo "[Note] supabase/schema.sql was modified."
  echo "       Remember to run the updated SQL in Supabase Dashboard -> SQL Editor."
  echo ""
fi

# 6. Local production build check (prevents pushing broken code to Vercel)
if [ "$SKIP_BUILD" = false ]; then
  echo "Running local build check (npm run build)..."
  npm run build
  echo "Build passed!"
  echo ""
else
  echo "Skipping local build check (--fast mode)."
  echo ""
fi

# 7. Commit message (press Enter for automatic timestamp message)
DEFAULT_MSG="Update $(date '+%Y-%m-%d %H:%M')"
read -r -p "Commit message [Enter for '$DEFAULT_MSG']: " COMMIT_MSG
COMMIT_MSG="${COMMIT_MSG:-$DEFAULT_MSG}"

# 8. Stage, commit, and push to GitHub (triggers Vercel Production auto-deploy)
git add .
git reset -q -- .env.local 2>/dev/null || true
git commit -m "$COMMIT_MSG"

echo ""
echo "Pushing to GitHub ($BRANCH)..."
git push origin "$BRANCH"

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