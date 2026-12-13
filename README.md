# Rubens Tube Visualizer

A full-screen simulation of a flame tube that dances to music, built to run on a television. The
flames are driven by real acoustic physics, so they form true standing waves. A hand-tracking theremin
lets anyone in the room play the tube. Requirements are in [PRD.md](PRD.md).

## Run it

```
npm install
npm run dev        # TV page at http://localhost:5173/, phone remote at /remote.html
npm test           # physics check: flame peaks at half a wavelength, low flames at the closed ends
npm run build      # static site in dist/
```

Open the TV page full screen on the computer connected to the TV (press **F**). The browser only
starts audio after one key press or click on that computer. Commands from the phone don't count, because
they arrive over the network. Until then the TV shows "Press any key or click here to turn on sound". The
first key press only turns sound on and starts playback; it never toggles anything off. Tapping ▶ on
the phone while sound is locked always means play, so you can't toggle it back off by retrying.

**Casting from a phone.** When you cast or mirror a phone's screen to the TV, the tube page runs on
that phone, so the go-ahead for sound is a tap on that phone's screen, not on the remote. The TV shows
"Tap the screen to turn on sound" until then. While the page is open it keeps the phone's screen awake,
because a sleeping screen stops the sound and usually the cast. If casting or another app interrupts
the sound, the page starts it again by itself. On an iPhone it plays even with the silent switch on
(iOS 17 and later; on older iOS, turn the silent switch off). Use a second phone as the remote: switching
apps on the casting phone would put the remote on the TV instead of the tube.

To never need that key press on the TV computer, do one of these once:

- **Chrome:** click the icon at the left of the address bar, open **Site settings**, and set **Sound**
  to **Allow**. Or start Chrome with `--autoplay-policy=no-user-gesture-required`, for example
  `chrome --kiosk --autoplay-policy=no-user-gesture-required <address of the TV page>`.
- **Edge:** Settings, Cookies and site permissions, **Media autoplay**, set to **Allow**.
- **Firefox:** the permissions icon in the address bar, **Autoplay**, set to **Allow Audio and Video**.
- **Safari (Mac):** Settings for This Website, **Auto-Play**, set to **Allow All Auto-Play**.

Open `remote.html` on a phone and type the six-digit code from the corner of the TV. A remote opened
in another window of the same browser connects without the relay, which is handy for testing.

## Install it as an app

Both pages install as apps with their own icons: **Rubens Tube** (the TV page, opens full screen) and
**Rubens Remote** (the phone remote).

- **Android (Chrome):** open the page, tap the ⋮ menu, then **Install app** (or **Add to Home screen**).
  Install Rubens Tube on the phone you cast from, and Rubens Remote on the phone you hold.
- **Mac (Chrome or Edge):** open the page and click the install icon at the right of the address bar,
  or ⋮ menu, **Cast, save and share**, **Install page as app**.
- **Mac (Safari 17 or later):** **File**, **Add to Dock**.
- **iPhone (Safari):** the Share button, then **Add to Home Screen**.

### Versions and updates

Every push to `main` is a release. The deploy stamps it as version `1.0.<run number>` (the
`major.minor` comes from `package.json`); nothing has to be bumped by hand. Installed apps check on
launch, every hour, and when brought back after 5 minutes, and then show **"… v1.0.N is ready. Update
now / Later"**. This is the same PWA-UPDATE-SYSTEM v2 as Lasersmith: one cache per release, the new
release waits until you choose Update now, and your settings and music are kept.

- **TV page:** the banner sits bottom left; tap it, or press **U**. The version shows under the pairing
  code. Because nobody sits at the TV, the remote's **Display** tab shows the TV's version and has an
  **Update the TV** button. After the TV reloads, tap the casting phone's screen once for sound.
- **Remote:** a banner at the top, and **Display**, **App version**, **Check for updates**.

Files: `src/pwa/sw.js` (the service worker, from Lasersmith), `src/pwa/update.js` (the banner and
checks), `tools/pwa-plugin.js` (stamps the release into both pages, `sw.js` and `version.json`),
`public/*.webmanifest`, and `public/icons/` (drawn by `npm run icons`, `tools/make-icons.mjs`).

### One app for both

The flame screen is seldom touched, so it shows no controls. Touch it (or move the mouse) and a
**☰ Menu** button appears for 5 seconds (or press **M**). The menu has every option the phone remote
has: play, sources, scenes, theremin, physics and display. It opens over the flames, so the flames and
the music keep going, and tapping ▶ in it starts the sound. **✕ Close menu** (or Esc) closes it. Its
Display tab shows the address and code for adding a phone as the remote.

**Controlling another screen.** The top of the menu says which screen it controls: **This screen**, a
remembered **Screen 123 456**, or **+ Another screen** (enter the code shown at the top of the other
screen's menu). Switching takes one tap either way, and this screen's flames keep going while its menu
controls another one. The last three other screens are remembered; a code no screen answers to is
dropped with a note saying so.

**Both.** Once another screen is remembered, **Both: this + 123 456** controls the two at once: every
change in the menu goes to both, and the theremin played on this screen also plays on the other one
(this screen sends the notes it plays, pitch and volume only, about 30 a second through the relay;
the other screen's own camera stands aside while they arrive). Turning Both on makes the other
screen look and tune like this one (scene, layout, color, tube length, physics, gas and the theremin's
voice, range and scale), and with "Tube resonances" each note is locked again to the other screen's own
tube, so its flames dance as well as its speaker plays. It keeps going with the menu closed;
**This screen** or another choice ends it. The other screen needs one tap of its own before it can
make sound.

A remote opened on its own (the Rubens Remote app, or `remote.html`) has **Show the flames on this
device ›**, which turns that device into the flame screen.

## Controls

| Where | What |
| --- | --- |
| Phone remote | Now playing, Scene, Theremin, Physics, Display |
| Keyboard | Space play/pause · ←/→ scene · ↑/↓ gas flow · L layout · C flame color · T theremin · H hand preview · F full screen · Q quality tier · M menu · U update the app |
| Hands (theremin on) | Both hands raised for 1 s: start · open-palm swipe: previous/next scene · two fists for 1 s: stop |
| Drag and drop | Drop MP3, AAC, FLAC or WAV files on the TV page to queue them |

## How it is built

| Part | File | Notes |
| --- | --- | --- |
| Tube simulation | `src/audio/tube-worklet.js` | AudioWorklet. 1D finite-difference waveguide (up to 256 cells), speaker at one end, closed cap at the other. Flame height is the time-averaged square root of local pressure. Also a 2D plate for the flame table. |
| Audio engine | `src/audio/engine.js` | Music-file queue (gapless, shuffle, IndexedDB), room microphone, tab or system audio, tone generator. Every source feeds the same simulation. |
| Analysis | `src/audio/analysis.js` | Loudness, beats, dominant pitch and key. Only nudges gas, light and (in Expressive mode) tube length. |
| Theremin | `src/hands/*`, `src/audio/theremin-synth.js` | MediaPipe Hand Landmarker (worker first, main thread as fallback), five voices, three convolution reverbs, scale snap, gestures. |
| Flames | `src/render/flames.js` | One raymarched volume per tube: animated 3D noise, blackbody-style color ramp, merging neighbors, drafts, torn-off flamelets. |
| Scenes and layouts | `src/render/world.js`, `tube.js`, `textures.js` | Six scenes, six layouts, seven flame colors. All textures are procedural, so there are no image downloads. |
| Finishing | `src/render/stage.js` | HDR, cross-dissolves, heat shimmer, depth of field, bloom, filmic tone mapping, grain, vignette, quality tiers and the frame-time watchdog. |
| TV page | `src/tv/main.js` | State, keyboard, pairing code, idle dimming, gallery mode. |
| Remote | `src/remote/*`, `src/shared/link.js` | `Link()` ported from Boxsmith's `remote.js`: BroadcastChannel plus relay WebSocket, de-duplication, backoff, 1 MiB chunks with `got` confirmation. |
| Relay | `relay/` | Copied from markplaga/Boxsmith. See `relay/README.md` to deploy it as its own Space. |

## Deploying

- **Site:** `.github/workflows/pages.yml` builds and publishes `dist/` to GitHub Pages on every push to
  `main` (enable Pages with "GitHub Actions" as the source).
- **Relay:** create the Docker Space `MarkTheArtist/rubens-tube-relay` from `relay/` and set
  `ALLOWED_ORIGINS=https://markplaga.github.io`. Until it exists the pages fall back to the Boxsmith
  relay, and `?relay=wss://host/ws` overrides the address.

## Where this build stands against the PRD

Built and exercised in a headless browser: the physics (tested), all five sources' plumbing, both
physics modes, six scenes, six layouts, seven flame colors, dissolves, quality tiers, idle dimming,
gallery mode, saved state, keyboard, pairing, the remote's five sections, and music files sent from the
phone through a locally run relay.

Not yet done, or done differently:

- **Temporal anti-aliasing** is not implemented. Edges use 4x MSAA plus film grain.
- **WebGPU** is not used; rendering is WebGL2 only.
- **Embers** (optional in the PRD) are not drawn.
- **Reflections** in polished floors and the pool show the flames only, not the tube.
- **Remote preview tiles** are small animated sketches of each look, not renders from the TV.
- **MediaPipe** loads its WebAssembly from jsDelivr and its model from Google's model store the first
  time the theremin is switched on. Camera frames still never leave the device.
- **Tab or system audio** needs a key press on the TV computer before the browser shows its share prompt.

Not verified here, because this was built on a cloud machine with no GPU, camera, microphone or TV:

- Frame rates per tier, the 60 ms sound-to-flame and 50 ms hand-to-sound targets, and the 12-hour run.
- Hand tracking and gestures with a real camera, and the iPhone-as-camera path.
- The realism review against real Rubens tube footage.
- The deployed relay Space and the GitHub Pages site (neither has been created).
