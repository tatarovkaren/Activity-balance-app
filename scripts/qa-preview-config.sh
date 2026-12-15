#!/usr/bin/env bash
set -euo pipefail
# Substitute only the build step. All URLs are supplied by the local fixture.
test_dir=$(mktemp -d)
trap 'rm -rf "$test_dir"' EXIT
printf '%s\n' '#!/bin/sh' 'echo "${EXPO_PUBLIC_SUPABASE_URL:-empty}"' > "$test_dir/npm"
chmod +x "$test_dir/npm"
export PATH="$test_dir:$PATH" VERCEL_ENV=preview VERCEL_GIT_COMMIT_REF=preview/new-branch EXPO_PUBLIC_SUPABASE_ANON_KEY=fixture
preview=https://pnqeznuzxrzybanuhwnr.supabase.co
test "$(EXPO_PUBLIC_SUPABASE_URL="$preview" bash scripts/vercel-build.sh)" = "$preview"
test "$(EXPO_PUBLIC_SUPABASE_URL= bash scripts/vercel-build.sh)" = empty
if EXPO_PUBLIC_SUPABASE_URL=https://unexpected.example bash scripts/vercel-build.sh; then exit 1; fi
if EXPO_PUBLIC_SUPABASE_URL="$preview" EXPO_PUBLIC_SUPABASE_ANON_KEY= bash scripts/vercel-build.sh; then exit 1; fi
echo 'PASS preview guard'
