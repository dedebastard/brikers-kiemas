# BRIKERS 3D paving configurator

## Resume here · 2026-12-16

The active repository is [dedebastard/brikers-kiemas](https://github.com/dedebastard/brikers-kiemas). Work on the cart continues on `codex/kiemas-continuity`, based on [4f5420b](https://github.com/dedebastard/brikers-kiemas/commit/4f5420b8da0aa4d83ace6ffca5c012d5d0e29f76) on `main`. That checkpoint includes [PR #26](https://github.com/dedebastard/brikers-kiemas/pull/26), the “Gražus vaizdas” capture. GitHub Pages build and deployment checks passed there. At inspection all 26 PRs had merged. Seven Claude branch tips matched merged PR heads and the other two were ancestors of main. Check again at the start of each session.

### Start a Claude Code or Codex session

1. Read this file, [INTEGRACIJA.md](INTEGRACIJA.md) and the user's latest brief. Keep the interface and user-facing updates in Lithuanian.
2. Run `git status --short --branch`, `git fetch origin --prune` and `git log -8 --oneline --decorate origin/main`. Check GitHub for open PRs and their head SHAs. If continuing an open PR, use its latest branch and inspect its diff. For separate work create a new branch from current verified main. Keep any local edits safe. Coordinate before two tools change the same branch.
3. Serve the repository root with `python3 -m http.server 8000 --bind 127.0.0.1`. Open http://127.0.0.1:8000/ with WebGL 2 enabled. Runtime modules, textures and models are already in this tree. Earlier export instructions referring to a dist directory or a build step describe a different snapshot.
4. Test the affected flow, run the checks below, then update this file before committing. Record the base commit, branch or PR, decisions, checks actually run and any gaps. Use the PR or `git rev-parse HEAD` for the latest commit ID. Hand off the branch and pending work to the next session.

## Completed on this branch

- Fixed local cart detection for a change of kerb model or colour on an existing paving selection. The button checks both line keys. Adding the missing line focuses its quantity and reports just that addition to analytics. Repeating a complete selection opens the cart.
- Kept the fractional part of quantities when using the plus and minus buttons. A 24,5 m² entry becomes 25,5 m² after one increment.
- Made quote sending use one snapshot for the request body, the text and the successful lead totals. A late success clears only submitted lines whose key, addition time and quantity still match. Newly added or edited lines stay in the cart. A closed form reports the result via a toast.
- Added [cart browser regressions](tests/cart.test.cjs) for the selection, decimal quantities, a delayed response, retry and host-owned cart behavior.

## Architecture and decisions

| Area | Live code and behavior |
| --- | --- |
| Entry | `index.html` loads `studio-config.js`, a Three.js import map and `realistic-app.js`. The latter owns selection, camera, rendering and the save flow. `realistic.html` and `mano-kiemas.html` redirect old links to the studio. |
| Catalogue | `products.js`, `product-picker.js`, `colour-range.js`, `laying-patterns.js` and `assets/catalogue.json` feed the picker. Preserve product, colour, pattern and kerb IDs, URL parameters, texture scale and saved selections. |
| Model and geometry | `test-house.js` loads `assets/brikers-test-house.glb` and its layout. The authored house and landscape stay in the scene. The paving builder uses `paving-build-client.js`, `paving-worker.js` and `paving-build.js` with a main-thread fallback and bounded cache. Reuse geometry for compatible finish swaps. Keep stale-result checks around async work. |
| Rendering | Three.js WebGL draws the scene with HDR lighting, a baked backdrop and sun shadows. `realistic-light.js`, `sky-occlusion.js` and `house-light.js` handle lighting. The detailed preview uses ambient occlusion, lens processing and up to 16 accumulated still samples. `beauty-render.js` supports a separate progressive capture. `requestRender()` cancels that capture when the view changes. |
| Integration | `selectionSnapshot()` feeds `studio-services.js` and `window.BrikersStudio`. The local cart uses `brikers-cart-v1` with separate paving and kerb keys. In host mode `embed-bridge.js` forwards both current lines to the parent via `cart:add`. Preserve the v1 payload and check GA consent before sending events. |

## Validation

- Compared all 607 files from the base checkout against GitHub blob IDs. The base tree is `0f66776843d9e3bcde4b5e56615aeec4b55b88f2`. Confirmed 39 products appear exactly once across six categories. Each of the 116 product and pattern pairs has a label and thumbnail.
- Run `git diff --check`, `node --check cart.js` and `node --test tests/cart.test.cjs`. The browser tests use the Node Playwright package and Chromium. Install them outside the published root if needed. One option is to run `npm install --prefix ../brikers-qa playwright` and `../brikers-qa/node_modules/.bin/playwright install chromium`, then `NODE_PATH=../brikers-qa/node_modules node --test tests/cart.test.cjs` from the repo on macOS or Linux. Set `CHROMIUM_PATH` to use an existing compatible executable. All four tests passed against headless Chromium with mocked requests.
- The full studio initialized in Chromium at 1280×800 and 390×844. In both viewports a separate run with the render loop paused by the test harness passed the following flow. Add the default selection, close the cart, change QUADRO žemas to QUADRO 6 and add again. Expect one paving line and two kerbs, with focus on the new kerb. Adding the same combination again leaves three lines. Continuous WebGL screenshot capture timed out on software rendering. These checks cover cart behavior only.

## Outstanding work

- [PR #19](https://github.com/dedebastard/brikers-kiemas/pull/19) describes a separate WordPress plugin. Confirm activation and delivery in an authorized staging environment. Browser tests here simulate the response. Treat the quote endpoint and GA settings as live.
- [PR #26](https://github.com/dedebastard/brikers-kiemas/pull/26) reports 29 passing and 21 failing legacy checks in a separate workspace. Recover the matching source scripts and fixtures before using that suite as a release check. The current repository contains the published app at its root.
- Compare the three camera views, grass, kerb joints, shadows and the final beauty PNG on a real phone, tablet and desktop GPU. Record hardware, viewport, time to first frame, time to swap a finish and time to finish a capture before changing quality budgets.
