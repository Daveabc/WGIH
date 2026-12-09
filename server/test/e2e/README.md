# Browser E2E suites

Run against a TEMPORARY copy of the dev database and the real Express app (production data is never touched).

```
npm i playwright-core --prefix %TEMP%/wgih-e2e        # once, outside the repo
set PLAYWRIGHT_CORE=%TEMP%/wgih-e2e/node_modules/playwright-core
set BROWSER_PATH=C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe
node server/test/e2e/e2e-public.js    # homepage slider/sections/gallery/fallback/mobile
node server/test/e2e/e2e-admin.js     # admin dashboard: users, media, slider, news, attachments, countries, gallery, approvals
node server/test/e2e/e2e-rep.js       # representative dashboard + permission limits
node server/test/e2e/e2e-verify.js    # existing assets/profiles/content preserved + public pages
```
