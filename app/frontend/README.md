# Web interface

React 19, TypeScript, Vite and Tailwind v4. The gateway serves the build at `/v2`.

```bash
# The gateway on :8000 first (see CONTRIBUTING.md), then:
npm ci
npm run dev        # http://localhost:5173/v2/, forwards /api to :8000
npm run build      # tsc -b && vite build, output in dist/
npx vitest run     # unit tests
npx eslint .
```

Type-check with `npx tsc -b`. `tsc --noEmit` checks no files in this setup.

| Directory | Contents |
|---|---|
| `src/pages` | One file per route |
| `src/components` | Shared components; `ui` and `reui` come from shadcn/ui and ReUI |
| `src/lib` | API client, i18n, pure logic with its tests |
| `src/locales` | All interface text, Chinese and English side by side |
| `e2e` | Playwright tests against a running gateway (`RST_E2E_PASSWORD`, `RST_E2E_BASE_URL`) |
