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

# Attempts to inherit the feature flags must fail closed outside their specific QA builds.
printf '%s\n' '#!/bin/sh' 'echo "${EXPO_PUBLIC_WEIGHT_ONLY_PREVIEW}:${EXPO_PUBLIC_WEIGHT_ONLY_CLOUD_PREVIEW}"' > "$test_dir/npm"
track_branch=work/weight-only-release-gates
test "$(VERCEL_ENV=production VERCEL_GIT_COMMIT_REF="$track_branch" AB_WEIGHT_ONLY_CLOUD_QA=1 EXPO_PUBLIC_WEIGHT_ONLY_CLOUD_PREVIEW=1 bash scripts/vercel-build.sh)" = '0:0'
test "$(VERCEL_GIT_COMMIT_REF="$track_branch" EXPO_PUBLIC_SUPABASE_URL="$preview" bash scripts/vercel-build.sh)" = '0:0'
test "$(VERCEL_GIT_COMMIT_REF="$track_branch" AB_WEIGHT_ONLY_CLOUD_QA=1 EXPO_PUBLIC_SUPABASE_URL="$preview" bash scripts/vercel-build.sh)" = '0:1'
test "$(VERCEL_GIT_COMMIT_REF=work/weight-without-food-ui EXPO_PUBLIC_SUPABASE_URL="$preview" bash scripts/vercel-build.sh)" = '1:0'
if VERCEL_GIT_COMMIT_REF="$track_branch" AB_WEIGHT_ONLY_CLOUD_QA=1 EXPO_PUBLIC_SUPABASE_URL=https://unexpected.example bash scripts/vercel-build.sh; then exit 1; fi
echo 'PASS weight-only build guard'

printf '%s\n' '#!/bin/sh' 'echo "${EXPO_PUBLIC_WEIGHT_ONLY_WORKING_DEMO}:${EXPO_PUBLIC_SUPABASE_URL:-empty}:${EXPO_PUBLIC_SUPABASE_ANON_KEY:-empty}"' > "$test_dir/npm"
test "$(VERCEL_GIT_COMMIT_REF="$track_branch" EXPO_PUBLIC_SUPABASE_URL="$preview" bash scripts/vercel-build.sh)" = '1:empty:empty'
test "$(VERCEL_ENV=production VERCEL_GIT_COMMIT_REF="$track_branch" EXPO_PUBLIC_WEIGHT_ONLY_WORKING_DEMO=1 bash scripts/vercel-build.sh)" = '0:empty:fixture'
echo 'PASS working-demo data isolation'
