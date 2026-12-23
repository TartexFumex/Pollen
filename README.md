# Pollen

**Pollen** is a web app (PWA) that estimates your **following time** behind the car ahead, using only the phone's **rear camera** and **GPS**. It helps you keep to the **2-second rule**.

Your co-pilot is Pollen, a little bee whose mood follows your distance:

| Mood | Following time |
| --- | --- |
| Happy | 2 s or more |
| Worried | between 1 and 2 s |
| Stinger out | less than 1 s |
| Asleep | vehicle stopped |

The app is available in **French and English**. It follows the browser language (French for a French browser, English otherwise), and the language can be changed in **Settings**.

> **Safety**: Pollen gives an **indicative estimate**. It does not replace your attention or your judgment, and it can be wrong (lighting, rain, bends, unusual vehicles…). Mount and set up the phone **before** you leave, on a fixed holder. **Never handle the phone while driving.** Follow the rules of the road.

## Features

- **Vehicle detection in the browser** with TensorFlow.js and the COCO-SSD `lite_mobilenet_v2` model.
- **Distance estimated** in two ways: from the apparent width of the vehicle (~1.8 m), and from the phone height and the horizon line.
- **Night detection**: when it gets dark, the car ahead is also found by its two red tail lights.
- **GPS speed** to turn the distance into a following time.
- **Voice** announcements (Web Speech), in the interface language.
- **Vibration and beep** in the red zone.
- **Screen kept on** (Wake Lock).
- **Local trip history** (IndexedDB).
- **Guided setup**: automatic choice of the main camera, horizon and spirit level from the accelerometer and gyroscope, then **auto-calibration while driving** (phone height and lane center learned by following cars). A **manual setup** page is still available.
- **Focus kept on the road** when the browser allows it, and the **dashboard ignored** if the camera sees it.
- **Trip map** in the summary: the GPS route colored by zone, with a few towns passed through, found offline in a bundled list of French towns with more than 1,000 inhabitants (`src/data/towns-fr.json`, regenerated with `node scripts/build-towns.mjs`).
- **Demo mode** without a camera, to try the app.
- **French and English** interface (`src/i18n/`), bundled in the app so it works offline.
- **Installable PWA** that works **offline** (the model is cached on the first visit).

## Usage

1. On the phone, open **https://tartexfumex.github.io/Pollen/** (HTTPS is required for the camera and GPS).
2. Browser menu → **"Add to Home Screen"**.
3. Mount the phone on a holder, rear camera facing the road.
4. Follow the **guided setup** until the level turns green. During the first few minutes, the app finishes tuning itself.
5. **Start**, then leave the phone alone.

## Automatic calibration

- **Horizon**: computed from the gravity vector (`deviceorientation` / `devicemotion`) and the focal length, even when the phone is slightly tilted or in landscape.
- **Phone height**: for a car on the road, the gap below the horizon divided by its width in the image equals height ÷ 1.8 m, whatever the distance or focal length. The median of hundreds of measurements gives the height; learning is accepted when the measurements agree (median deviation < 12 %) and come from several distances. The tests check an error below 5 % on noisy simulated data.
- **Camera field of view**: 69° along the long side by default (24–28 mm equivalent main camera), converted for the image orientation. This is the main remaining source of uncertainty (about ±5 % on the distance); measuring with a car parked at a known distance, in manual setup, removes it.

## Night detection

At night the body of the car disappears and COCO-SSD often misses it. `src/lib/lights.ts` backs it up:

- **Day or night**: median brightness of the image above the horizon, with two thresholds so it does not flicker at dusk. The driving screen then shows "Night".
- **Tail lights**: red blobs around the horizon, paired when they have the same height and size, sit about 0.85 m above the road and are in our lane. Traffic lights, headlights, orange street lamps and reflections on a wet road are filtered out.
- **Distance**: from the spacing of the lights, 1.4 m on average for a car.
- **Confirmation**: a pair must be followed for 0.6 s (1.2 s when closer than 15 m) before it counts. When COCO-SSD sees the vehicle too, its box is used.

Limits: a vehicle with a single light (motorcycle, broken lamp) is not found this way, a truck or van with wider-set lights looks closer than it is, and beyond about 50 m the lights blur together.

## Focus and dashboard

- **Focus** (`src/lib/focus.ts`): on Chrome for Android, if the phone offers manual focus, the lens is locked far away. The lock is kept only if the road stays at least 85 % as sharp as with autofocus; otherwise the app returns to autofocus and tries again later, never while a car is being followed. Without manual focus, autofocus is aimed at a point near the horizon. Where neither exists (iPhone, some Android phones), the guided setup says so.
- **Dashboard** (`src/lib/dashboard.ts`): in the guided setup, a slider covers the dashboard. That part of the image is cropped before detection. If the dashboard hides the wheels of the car ahead, the distance comes from its width only, and auto-calibration skips that measurement.

## Languages

- Strings live in `src/i18n/fr.ts` (reference) and `src/i18n/en.ts`, which must have the same shape (checked by TypeScript and by `test/i18n.test.ts`).
- `src/i18n/index.ts` picks the language: the **Settings** choice (`auto`, `fr` or `en`, saved with the other settings), otherwise the first French or English entry in the browser languages, otherwise English. It also sets `<html lang>`.
- Numbers, dates and times follow the language (`1,5` / `1.5`, `21 h 04` / `9:04 PM`), and so does the voice.
- To add a language: copy `en.ts`, translate it, and add it to `LANGS` and to `LANG_NAMES` in `src/screens/Settings.tsx`.
- Stored values keep their French ids (zones `sur` / `attention` / `danger`, calibration mode `manuel`) so existing histories stay readable.
- The web app manifest (`vite.config.ts`) can only have one language and stays in French.

## Tech stack

- **React 19** + **TypeScript**, built with **Vite**
- **vite-plugin-pwa** (Workbox): manifest, service worker, offline cache, automatic updates
- **TensorFlow.js** + **COCO-SSD** `lite_mobilenet_v2` (npm packages bundled with the app)
- Browser APIs: **Web Speech**, **Geolocation**, **Wake Lock**, **IndexedDB**

## Development

```sh
npm install
npm run dev       # http://localhost:5173/Pollen/
npm run build     # builds dist/
npm run preview   # serves dist/ locally
npm test          # unit tests (Vitest)
npm run test:e2e  # end-to-end tests (Playwright, mobile and desktop)
```

The version shown at the bottom of Settings comes from `package.json`. Bump it with `npm version <x.y.z> --no-git-tag-version`.

Before the first `npm run test:e2e`, install the browser: `npx playwright install chromium`.
The unit tests (`test/`) cover the distance computation, picking the car ahead, tail lights at night, calibration, the demo-mode simulation, formats, languages and storage. The end-to-end tests (`e2e/`) play a full trip in demo mode in a real browser, in French and in English.

The camera works on `localhost`. To test on a phone, `npm run dev -- --host` exposes the server on the local network, but the camera requires HTTPS: use the deployed site instead.

## Files

```
index.html             Vite entry point
vite.config.ts         Vite + PWA config (base /Pollen/, Workbox cache)
src/main.tsx           React startup
src/App.tsx            app and navigation between screens
src/screens/*.tsx      screens
src/components/*.tsx   components (including Pollen the bee)
src/i18n/              French and English strings, language choice
src/lib/*.ts           detection, computation, IndexedDB storage, voice,
                       Pollen drawing, formatting, types
public/icons/          app icons
test/                  unit tests (Vitest)
e2e/                   end-to-end tests (Playwright)
.github/workflows/     deployment (deploy.yml) and PR CI (ci.yml):
                       types, unit tests, build, end-to-end tests
```

## Deployment

Automatic through **GitHub Actions** on every push to `main` (`.github/workflows/deploy.yml`: tests, build, end-to-end tests, then publishing `dist/`).

Once only: **Settings → Pages → Source: "GitHub Actions"**.

The service worker is regenerated on every build and updates itself (`registerType: 'autoUpdate'`).

## Privacy

Nothing is sent: camera images, GPS position and history **stay on the phone**. The only downloads are the app itself (including TensorFlow.js) and the detection model weights.

Town names and positions come from [GeoNames](https://www.geonames.org/) (CC BY 4.0 license), through the `all-the-cities` package.
