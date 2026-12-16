# BRIKERS 3D paving configurator

## Resume here · 2026-12-16

### Mitava Mosaic 6 Comfort · Venera

[codex/mitava-venera](https://github.com/dedebastard/brikers-kiemas/tree/codex/mitava-venera) starts from [2e1e513](https://github.com/dedebastard/brikers-kiemas/commit/2e1e5131b7e7db051fbbd37b88ebff0d0eceaf68), the verified [PR #29](https://github.com/dedebastard/brikers-kiemas/pull/29) Pages release. Check the branch and deployment status when resuming. After deployment open [Mitava Mosaic in Venera](https://dedebastard.github.io/brikers-kiemas/?product=mitavaMosaic6Comfort&main=venera&v=mitava1).

- Added the shared `venera` finish to the Mitava Colormix list in `colour-range.js`. The existing albedo, normal map and swatch are used with the same four sizes and mixed rows. Only the catalogue module version in `index.html` changed to `?v=mitava1`. No worker changes were needed.
- All 21 automated tests passed on Node 24. Compared 39 products against the base, with only this one added finish. Checked the UVs for all four widths in both orientations. Local Chromium tests under the Pages path at 1280×800 and 390×844 verified the selection link, texture loading, four Colormix swatches, switching back from grey, and the cart key. Inspected WebGL kerb and overhead views. Physical devices remain untested.

### Previous release · EKO 200 and EKO 400 gravel

Work on [codex/eko-gravel](https://github.com/dedebastard/brikers-kiemas/tree/codex/eko-gravel) started from the verified [edaa767 Pages deployment](https://github.com/dedebastard/brikers-kiemas/commit/edaa7677bd0a31cb15177e4d32414a390dd16d18) of [PR #28](https://github.com/dedebastard/brikers-kiemas/pull/28). Check the current PR head or merged Pages SHA before resuming. Follow the session checklist below in either Claude Code or Codex.

Open [EKO 200](https://dedebastard.github.io/brikers-kiemas/?product=garden200Modern&main=garden-grey&v=eko1) or [EKO 400](https://dedebastard.github.io/brikers-kiemas/?product=ekoGarden400&main=garden-grey&v=eko1) and select “Bortai iš arti”. The real product IDs are `garden200Modern` and `ekoGarden400`. Only permeable products use the new gravel. Other products retain the sand from PR #28.

- `eco-fill.js` generates a seamless mixture of cool grey and warm gravel in colour and bump maps. These are shared, lazy 512 px textures with mipmaps. The bed sits 7.5 mm below the concrete. Additional instanced 3D pebbles taper out around the kerb close-up, keeping far views inexpensive. If adding another close camera, revisit its coverage. The sizes and tones are artistic rendering choices.
- Short tufts have dark roots, lighter tips and a repeatable scatter. The house footprint and `garden.js` mould tests confine these and the stones to actual openings. The position checks use the pitch of each mould. If adding a third permeable model, add its own aperture profile.
- `realistic-app.js` reuses the bed through finish swaps and disposes the instanced stone and grass buffers when switching away. Keep the two shared textures alive. `index.html` pins the entry, `garden.js` and `eco-fill.js` to `?v=eko1`. The paving worker and earlier release keys are unchanged.
- [EKO tests](tests/eco-fill.test.mjs) exercise map reuse, real yard coverage, height limits, mould clearances and repeatability. Separately compared 100,000 points for each model against the previous opening mask at four margins. All classifications matched.
- All 21 tests passed with Node 24 and `node --test --test-concurrency=1 tests/*.cjs tests/*.mjs`. In Chromium with WebGL 2 and SwiftShader, the 1280×720 and 390×844 checks switched EKO products, all their finishes, the cart and Retro sand, then confirmed cleanup and restoration. Compared kerb views of both models and checked EKO 400 overhead. At 1024×768 the original entry point served locally under the Pages subpath loaded the versioned EKO modules, selected black EKO 400, kept two different kerbs in the cart and requested a WebGL frame. No quote was sent.
- Next QA on physical phones should check frame time and grass visibility. This release adds one instanced draw for stones in the kerb view area. The measured yard has 1,229 such pebbles for EKO 200 and 5,561 for EKO 400. Camera views were tested at simulated screen sizes.

### Previous release · Retro paving and joint sand

Continue from the latest verified `main`. This change is on [codex/retro-joints](https://github.com/dedebastard/brikers-kiemas/tree/codex/retro-joints), based on the verified Pages deployment of [10622db](https://github.com/dedebastard/brikers-kiemas/commit/10622db71e65b433124733cfdcf48686b7007418) from [PR #27](https://github.com/dedebastard/brikers-kiemas/pull/27). If the branch is still open, check its head before resuming. After merge, check the Pages build and deploy jobs on the merge SHA and branch from that version or a newer verified head.

Open [Bermuda Retro Grey](https://dedebastard.github.io/brikers-kiemas/?product=bermuda8Classic&main=retro-grey&v=retro2) or [Victorian Retro Mercury](https://dedebastard.github.io/brikers-kiemas/?product=victorian&main=retro-mercury&v=retro2). Use the kerb camera for the chipped corners and the overhead view for pattern alignment. The default selection remains unchanged.

- `colour-range.js` enables the existing five Retro finishes on Dekor 200 Modern, Prizma 6 Classic and Modern, Dekor 240 Classic, Bermuda 8 Classic and Victorian 6 Modern. No new texture files. A mix containing Retro uses worn geometry throughout, consistent with the earlier products. Pure standard finishes retain their original meshes.
- `retro-stone.js` applies the existing 12 deterministic wear variants to each new product. The three- and six-sided profiles sample the same pits, fractures and edge spalls in local edge coordinates on a subdivided fan. Keep the corner locks, cut profiles, physical thickness and two reduced meshes. `pattern-placements.js` follows the existing hex column offsets and Bermuda CAD pitch. Each triangle has its own seed and retains its colour side. The Retro triangle is a procedural mould approximation. The original CAD profile still serves standard finishes.
- `paving-joints.js` and `realistic-app.js` place a mineral sand layer 2–4.5 mm below the 60 mm top instead of 11 mm. Recess varies with bevel depth, wear, crown and relief. A shared, seeded texture supplies colour and bump with 1 mm texels and mipmaps. The kerb backing uses the existing 0.4 mm offset. At this checkpoint the two permeable products still had grass beds, superseded by the EKO work above. Check the sand level when adding a mould with deeper relief.
- `index.html` pins the affected modules to `?v=retro2`. Module workers do not inherit import maps, so update the URLs from `paving-build-client.js` through the worker's dependency chain as well when revising those modules. Preserve the existing version keys for unchanged modules.

### Checks for PR #28

- Run `node --test --test-concurrency=1 tests/*.cjs tests/*.mjs` with the browser setup below. All 17 tests passed on Node 24, including [eight Retro checks](tests/retro.test.mjs). Also compare the nine Retro products against the catalogue whenever updating availability. The three earlier products' position and normal buffers matched the base commit byte for byte for all variants and levels at 5 mm joints.
- Extra Chromium checks used WebGL 2 with SwiftShader. At 1280×720 and 390×844, all six products exposed five working Retro buttons. Swapping Retro tones reused geometry, returning to a plain colour rebuilt it, and both permeable products restored their grass. These are simulated viewports. Physical mobile GPU performance remains unmeasured.
- Full-yard verification used the actual house footprint and two finishes in all 22 product and pattern combinations. The cuts had finite attributes and each full stone belonged to one finish. The main-thread fallback was also exercised for Bermuda and Victorian with the worker disabled.
- Served the unmodified app under the Pages subpath locally on desktop and phone layouts. Confirmed the versioned worker, Victorian Retro Mercury, the two-kerb cart flow and WebGL frame requests. Captured a 16-sample Bermuda Retro Grey PNG with the studio download button. No live quote or analytics request was sent.
- For future visual QA, compare the same product, finish and camera. Check the shaded kerb, sunlit sand, small surface pits and triangle pairs. Keep the 5 mm display joint and the actual product pitch independent. Any future fine tuning of sand tint or wear severity should use matching product photos.

### Previous release · PR #27

The release from [codex/kiemas-continuity](https://github.com/dedebastard/brikers-kiemas/tree/codex/kiemas-continuity) combines [cart fixes](https://github.com/dedebastard/brikers-kiemas/commit/cfdc055db2d9eff8cfac4e8b080d6b630a578c4d) with [daylight, planting and progressive rendering](https://github.com/dedebastard/brikers-kiemas/commit/81a4ee351d96a025876c9f06f0193dc43b04d728). The previous Pages checkpoint on `main` was [4f5420b](https://github.com/dedebastard/brikers-kiemas/commit/4f5420b8da0aa4d83ace6ffca5c012d5d0e29f76). For subsequent sessions check the current `main` and its Pages deployment status before branching.

[Open the published Mercury selection](https://dedebastard.github.io/brikers-kiemas/?product=dekor240Comfort&main=dekor240-comfort-mercury&v=81a4ee3). That release pinned its changed JavaScript modules using `?v=81a4ee3` so cached copies of the old camera and cart cannot mix with the new entry point. For future releases update the affected URLs in the import map and the module script together. Verify the Pages build and deployment for the merged commit, then check the live app.

### Start a Claude Code or Codex session

1. Read this file, [INTEGRACIJA.md](INTEGRACIJA.md) and the user's latest brief. Keep the interface and user-facing updates in Lithuanian.
2. Run `git status --short --branch`, `git fetch origin --prune` and `git log -8 --oneline --decorate origin/main`. Check GitHub for open PRs and their head SHAs. If continuing an open PR, use its latest branch and inspect its diff. For separate work create a new branch from current verified main. Keep any local edits safe. Coordinate before two tools change the same branch.
3. Serve the repository root with `python3 -m http.server 8000 --bind 127.0.0.1`. Open http://127.0.0.1:8000/ with WebGL 2 enabled. Runtime modules, textures and models are already in this tree. Earlier export instructions referring to a dist directory or a build step describe a different snapshot.
4. Test the affected flow, run the checks below, then update this file before committing. Record the base commit, branch or PR, decisions, checks actually run and any gaps. Use the PR or `git rev-parse HEAD` for the latest commit ID. Hand off the branch and pending work to the next session.

## Earlier work from PR #27

### Garden daylight and framing

- The reference is a sunny landscaped yard with dappled light along the walk. The supplied house, paving layout, catalogue, textures, materials and saved choices remain in use. Open [the comparison selection](http://127.0.0.1:8000/?product=dekor240Comfort&main=dekor240-comfort-mercury) on the local server. The first-time default remains grey Victorian.
- Adjusted the responsive perspective camera to show more of the house and sky. On screens wider than 1.8:1 the camera aims lower to keep the near corner of the comparison area in view. The camera fit now lives in `scene-quality.js` with the shadow fit. The camera positions still feed the stone and lawn level of detail calculations. The visible backdrop uses a more distant section of the same panorama, rotated independently by 116°. The HDR environment still follows the physical sun for reflections. The sky fill rises from 0.60 to 0.73 after separating the solar disc. Subtle plaster variation reuses the existing roughness texture on painted walls.
- Added seeded trees beyond the drive, a multi-stem tree on the grass island, and a curved bed of ornamental grasses and flowers. The island tree follows the soil level when kerb heights change. Grass now receives flower and canopy shadows. Leaves transmit some sunlight. The extra depth allowance for close shadows retains the same lateral resolution.
- The new geometry uses the existing sun and progressive sky passes. Keep the centre of the overhead view open for product comparisons. No new asset downloads or runtime dependencies.

### Progressive PNG

- In `beauty-render.js`, read one full-resolution HDR texel per output pixel. Reject NaN and infinite samples before blending. Reuse the valid average on later frames. On a new capture, initialize invalid pixels from a horizontal neighbour or zero to avoid leaking the previous shot. The sample budget and tone mapping are unchanged.
- The [WebGL regression](tests/beauty.test.cjs) deliberately submits invalid float values. It failed with the previous shader and passed with this version, including a fresh capture that reuses the same render target.

### Cart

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
| Rendering | `scene-quality.js` calculates overview framing and shadow bounds. Three.js WebGL draws the scene with HDR lighting, a baked backdrop and sun shadows. `realistic-light.js`, `sky-occlusion.js` and `house-light.js` handle lighting. The detailed preview uses ambient occlusion, lens processing and up to 16 accumulated still samples. `beauty-render.js` supports a separate progressive capture. `requestRender()` cancels that capture when the view changes. |
| Integration | `selectionSnapshot()` feeds `studio-services.js` and `window.BrikersStudio`. The local cart uses `brikers-cart-v1` with separate paving and kerb keys. In host mode `embed-bridge.js` forwards both current lines to the parent via `cart:add`. Preserve the v1 payload and check GA consent before sending events. |

## Earlier validation and browser setup

- For the Pages release, served the app under `/brikers-kiemas/` locally with the published selection link. At desktop and mobile widths all seven changed JS files loaded with the same version. Both runs initialized Mercury, added a second kerb without duplicating paving and requested a WebGL frame. One parallel run of the mock quote retry test timed out waiting for the success view. Three consecutive full runs with `node --test --test-concurrency=1 tests/beauty.test.cjs tests/cart.test.cjs tests/garden.test.mjs` passed. No live quote was sent.

- Run `node --test tests/beauty.test.cjs tests/cart.test.cjs tests/garden.test.mjs` with Node 22.15+ or 24 and the browser setup below. All nine checks passed on Node 24. The four garden tests use the vendored Three.js modules to check all seven kerb profiles, projected leaf centres in the 3.3 × 2.6 m overhead comparison area, repeatable placement, shadow depth and framing at 12 canvas sizes from 320×600 to 3840×1080.
- Compared all 607 files from the base checkout against GitHub blob IDs. The base tree is `0f66776843d9e3bcde4b5e56615aeec4b55b88f2`. Confirmed 39 products appear exactly once across six categories. Each of the 116 product and pattern pairs has a label and thumbnail.
- Run `git diff --check`, `node --check cart.js` and `node --test tests/cart.test.cjs`. The browser tests use the Node Playwright package and Chromium. Install them outside the published root if needed. One option is to run `npm install --prefix ../brikers-qa playwright` and `../brikers-qa/node_modules/.bin/playwright install chromium`, then `NODE_PATH=../brikers-qa/node_modules node --test tests/cart.test.cjs` from the repo on macOS or Linux. Set `CHROMIUM_PATH` to use an existing compatible executable. All four tests passed against headless Chromium with mocked requests.
- The full studio initialized in Chromium at 1280×800 and 390×844. In both viewports a separate run with the render loop paused by the test harness passed the following flow. Add the default selection, close the cart, change QUADRO žemas to QUADRO 6 and add again. Expect one paving line and two kerbs, with focus on the new kerb. Adding the same combination again leaves three lines. These earlier checks cover cart behavior only.
- Checked the WebGL scene in headless Chromium with SwiftShader. During tuning, switched from grey Victorian to Dekor 240 Comfort in Mercury and checked the perspective, kerb and overhead views without shader errors. Also checked the phone framing at 390×844 with a reduced bake budget in the test harness.
- Used the download button on the Mercury selection at 1280×720 (920×660 canvas) for 16-sample PNGs before and after the changes, plus a kerb close-up after the camera refactor. The perspective position, target and field of view stayed identical through that refactor at 920×660 and 390×655. The first 120-second automation timeout was too short on the software renderer. Waiting for the render buffer resolved the timeout. No runtime quality limits were lowered.
- The desktop “Gražus vaizdas” run did not report completion within 720 seconds while other software renders ran. A separate 768×740 run with a 768×551 canvas used the normal compact settings. The harness waited for GPU readback on each of the first six samples to measure completed work. The app selected 24 samples, saved a valid beauty PNG and reset the mode on switching to the overhead camera. Repeated the same capture after fixing the accumulator. The first export had 53 fully black pixels including small square artifacts on the wall and kerb. The final export had zero. On this software renderer the final counter reached 24 at 84.2 s from test start, with pixel readback finishing at 206.1 s. Check actual download completion on target devices. The counter alone measures submitted work.

## Outstanding work

- The authored model has a raised garage plinth. The lower edge of the opening is at roughly 0.45 m and the driveway is at 0.06 m. Confirm the intended threshold or grade with the model owner before changing the house or paving geometry.
- [PR #19](https://github.com/dedebastard/brikers-kiemas/pull/19) describes a separate WordPress plugin. Confirm activation and delivery in an authorized staging environment. Browser tests here simulate the response. Treat the quote endpoint and GA settings as live.
- [PR #26](https://github.com/dedebastard/brikers-kiemas/pull/26) reports 29 passing and 21 failing legacy checks in a separate workspace. Recover the matching source scripts and fixtures before using that suite as a release check. The current repository contains the published app at its root.
- Profile the planting on a real phone, tablet and desktop GPU. Before camera culling, the garden, meadow and flower bed groups went from 689,449 to 798,497 triangles including instances. The subset casting shadows went from 341,990 to 527,990. These counts exclude the house, paving and outer lawn. Compare the three camera views, grass, kerb joints, shadows and the final beauty PNG. Record hardware, viewport, time to first frame, time to swap a finish and time to finish a capture before changing quality budgets.
