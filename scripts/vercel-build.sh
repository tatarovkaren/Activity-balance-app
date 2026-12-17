#!/usr/bin/env bash
set -euo pipefail

# Neither experiment may be enabled by a shared or production Vercel variable.
export EXPO_PUBLIC_WEIGHT_ONLY_PREVIEW=0 EXPO_PUBLIC_WEIGHT_ONLY_CLOUD_PREVIEW=0 EXPO_PUBLIC_WEIGHT_ONLY_WORKING_DEMO=0
if [[ "${VERCEL_ENV:-}" == preview && "${VERCEL_GIT_COMMIT_REF:-}" == work/weight-only-release-gates && "${AB_WEIGHT_ONLY_CLOUD_QA:-}" == 1 ]]; then
  qa_url="${EXPO_PUBLIC_SUPABASE_URL:-}"
  if [[ "${qa_url%/}" != https://pnqeznuzxrzybanuhwnr.supabase.co ]]; then
    echo 'Weight-only cloud QA requires its isolated Supabase project.' >&2
    exit 1
  fi
  export EXPO_PUBLIC_WEIGHT_ONLY_CLOUD_PREVIEW=1
  export EXPO_NO_DOTENV=1 EXPO_PUBLIC_PHOTO_ENDPOINT= EXPO_PUBLIC_CURATOR_FORM_KEY=disabled
elif [[ "${VERCEL_ENV:-}" == preview && "${VERCEL_GIT_COMMIT_REF:-}" == work/weight-only-release-gates ]]; then
  # Protected review link: the approved working UI using synthetic demo data only.
  export EXPO_NO_DOTENV=1 EXPO_PUBLIC_SUPABASE_URL= EXPO_PUBLIC_SUPABASE_ANON_KEY=
  export EXPO_PUBLIC_PHOTO_ENDPOINT= EXPO_PUBLIC_CURATOR_FORM_KEY=disabled
  export EXPO_PUBLIC_WEIGHT_ONLY_WORKING_DEMO=1
fi
if [[ "${VERCEL_ENV:-}" == preview && "${VERCEL_GIT_COMMIT_REF:-}" == work/weight-without-food-ui ]]; then
  export EXPO_NO_DOTENV=1 EXPO_PUBLIC_SUPABASE_URL= EXPO_PUBLIC_SUPABASE_ANON_KEY=
  export EXPO_PUBLIC_PHOTO_ENDPOINT= EXPO_PUBLIC_CURATOR_FORM_KEY=disabled
  export EXPO_PUBLIC_WEIGHT_ONLY_PREVIEW=1
fi

case "${VERCEL_GIT_COMMIT_REF:-}" in
  preview/chill-mode-live|preview/profile-energy-tabs|preview/advanced-day-102|preview/advanced-analytics-102|preview/advanced-profile-102|preview/curator-dashboard-102|preview/day-macro-labels-102|preview/day-large-numbers-102|preview/day-vitals-one-row-102|preview/advanced-ui-followup-102|preview/profile-fatsecret-connect|preview/day-curator-shortcut-102|preview/curator-adaptive-102|preview/day-weight-trend-102|preview/client-coach-replies|preview/light-day-calendar|preview/diary-mode-switch|preview/coach-reply-modal|preview/light-anchored-dialogs|preview/light-first-login|preview/basic-to-light|preview/diary-connection|preview/light-report-color|preview/repeat-meal|preview/day-vitals-parity|preview/light-wellbeing-scale|preview/curator-report-nutrition-goals|preview/advanced-report-at-bottom|preview/design-four-packages|preview/curator-touch-scroll|preview/day-steps-report|preview/interface-motion|preview/connection-popup|preview/help-0661|preview/light-advanced-day-ui|preview/chart-date-clear|preview/photolab-confirmed-grams|preview/android-system-back|preview/coach-report-status|preview/cloud-retry-popup|preview/report-image-formats|preview/connection-arrow-shape|preview/day-brand-mark|preview/coach-reply-history|preview/day-header-no-logo|preview/diary-planning-data02-ux06|preview/chart-exports-reliability-popup|preview/weigh-weekend-hours)
    export EXPO_NO_DOTENV=1 EXPO_PUBLIC_SUPABASE_URL= EXPO_PUBLIC_SUPABASE_ANON_KEY=
    export EXPO_PUBLIC_PHOTO_ENDPOINT= EXPO_PUBLIC_CURATOR_FORM_KEY=disabled
    ;;
  preview/p1-diary-sync|preview/coach-web-push|preview/multiple-workouts-85|fix/cloud-profile-relogin|preview/fatsecret-manual-65|preview/chill-forecast-info|preview/p2-performance)
    export EXPO_NO_DOTENV=1 EXPO_PUBLIC_PHOTO_ENDPOINT= EXPO_PUBLIC_CURATOR_FORM_KEY=disabled
    ;;
esac

# Guard all preview branches, including branches added after this release.
if [[ "${VERCEL_ENV:-}" == preview ]]; then
  preview_url=https://pnqeznuzxrzybanuhwnr.supabase.co
  export EXPO_NO_DOTENV=1
  if [[ -n "${EXPO_PUBLIC_SUPABASE_URL:-}" && "${EXPO_PUBLIC_SUPABASE_URL%/}" != "$preview_url" ]]; then
    echo 'Preview requires the isolated Supabase project.' >&2
    exit 1
  fi
  if [[ -z "${EXPO_PUBLIC_SUPABASE_URL:-}" ]]; then
    export EXPO_PUBLIC_SUPABASE_ANON_KEY=
  elif [[ -z "${EXPO_PUBLIC_SUPABASE_ANON_KEY:-}" ]]; then
    echo 'Preview Supabase configuration is incomplete.' >&2
    exit 1
  fi
fi

case "${VERCEL_ENV:-}" in
  production)
    production_url=https://zhrerdjqmjvdkqtkfend.supabase.co
    if [[ "${EXPO_PUBLIC_SUPABASE_URL:-}" != "$production_url" && "${EXPO_PUBLIC_SUPABASE_URL:-}" != "$production_url/" ]]; then
      export EXPO_PUBLIC_FATSECRET_MANUAL=0
    fi
    ;;
  "")
    ;;
  *)
    if [[ "${VERCEL_ENV}" != preview || "${VERCEL_GIT_COMMIT_REF:-}" != preview/fatsecret-manual-65 ]]; then
      export EXPO_PUBLIC_FATSECRET_MANUAL=0
    fi
    ;;
esac

exec npm run build:web
