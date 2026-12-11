This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Activity Balance regression policy

- Before changing application code or configuration, including UI-only changes, verify the QA-01 baseline on the unmodified base revision: 9 six-month cases (three goals × three recording patterns) plus 15 edge cases. From a clean dependency install, run `npm test -- src/core/simulation-baseline.test.ts src/core/simulation-expanded.test.ts`. Record the base commit and any pre-existing failures before editing the algorithm.
- Before merging any change to the application, the candidate commit must pass the full GitHub Actions `Chill Preview checks / validate` run: lint, typecheck, all tests (including both QA-01 suites), web build and local browser smoke. Browser checks include Light and Advanced, Russian and English, responsive screens and the curator cabinet. A prior commit's green run is not evidence for a changed candidate.
- Do not skip or weaken the regression scenarios to get a green run. For intentional changes to expected algorithm behavior, document the reason, compare against the baseline and add a test for the new behavior. Use synthetic data; these tests do not replace live acceptance for auth, sync, or delivery.
- Make changes in a branch and use a pull request. Do not merge on a failing, cancelled, missing or pending check, even if repository settings let you bypass it. Production publication still requires the owner's approval.

## QA-02: user-facing help and explanatory copy

- For every application change, including a copy-only change, check the candidate's actual behavior against inline explanations and info buttons, Profile, Help/FAQ, and any linked methodology or coach help. Review RU and EN and Light and Advanced; mark unavailable or unaffected surfaces with a reason. Do not infer output from a count, estimate, mode, or display label alone.
- In the task or PR list the exact candidate, checks and surfaces, and the outcome (matches, discrepancy, or not applicable with a reason). Include proposed copy for discrepancies. Send the result to Karen for explicit approval before merge or release, even when no copy change is needed. Request a fresh review after a material change. This gate is separate from QA-01 and production authorization.
