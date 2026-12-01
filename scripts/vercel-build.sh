#!/usr/bin/env bash
set -euo pipefail

case "${VERCEL_GIT_COMMIT_REF:-}" in
  preview/chill-mode-live)
    export EXPO_NO_DOTENV=1 EXPO_PUBLIC_SUPABASE_URL= EXPO_PUBLIC_SUPABASE_ANON_KEY=
    export EXPO_PUBLIC_PHOTO_ENDPOINT= EXPO_PUBLIC_CURATOR_FORM_KEY=disabled
    ;;
  preview/multiple-workouts-85|fix/cloud-profile-relogin)
    export EXPO_NO_DOTENV=1 EXPO_PUBLIC_PHOTO_ENDPOINT= EXPO_PUBLIC_CURATOR_FORM_KEY=disabled
    preview_url=https://pnqeznuzxrzybanuhwnr.supabase.co
    if [[ "${EXPO_PUBLIC_SUPABASE_URL:-}" != "$preview_url" && "${EXPO_PUBLIC_SUPABASE_URL:-}" != "$preview_url/" ]]; then
      export EXPO_PUBLIC_SUPABASE_URL= EXPO_PUBLIC_SUPABASE_ANON_KEY=
    fi
    ;;
esac

exec npm run build:web
