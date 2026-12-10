# Rubens Tube Visualizer: Product Requirements

Dec 10, 2026 · Mark Plaga

## Overview

Rubens Tube is a full-screen, photoreal simulation of a flame tube that dances to music, built to run on a television like a living piece of art. The flames are driven by real acoustic physics, not a fake equalizer, so they form true standing waves. A hand-tracking theremin lets anyone in the room play the tube with their hands.

**Goals**

- Look real enough that a guest asks whether there is actual fire in the room.
- Feel high class: gallery lighting, fine materials, slow and confident camera work, nothing cartoonish.
- Show zero interface on the TV. Everything is controlled from a phone, from the keyboard, or by hand gestures.
- Offer several looks and layouts that each feel like a finished installation, not a settings screen.
- Play music from several sources, and let the theremin play alone or over the music.

**Non-goals for version 1**

- Streaming playback from Spotify. Its API does not hand third-party apps the raw audio, so the tube cannot "hear" it directly. Microphone input covers that case (see Music sources).
- Multi-user accounts, sign-in or cloud storage.
- Recording or exporting video (a later milestone).

## Viewing context

The TV shows a single 16:9 landscape picture, edge to edge, with nothing on screen but the scene. It is a web page opened full screen on a computer connected to the TV by HDMI. It must also work when opened in a TV's own browser, at a lower quality tier.

**Screen rules**

- 16:9 at 1920×1080 and 3840×2160. Wider or taller screens crop the scene's edges, never letterbox it.
- No cursor, buttons, menus, text, logos, debug readouts or loading spinners. The cursor hides after 1 second of stillness.
- Keep everything important inside a 5% title-safe margin, because some TVs overscan.
- Startup fades up from black over 3 seconds once the first frame is ready, so no half-loaded frame is ever seen.
- Feedback is never text. A change of look is a slow cross-dissolve. A volume change shows only in the flames. The one exception is a pairing code (see Controls), which appears only when no remote is connected and fades out once one joins.
- Built for viewing from the couch, 2–4 m from the screen. Detail must hold up at that distance, and nothing should flicker at a rate that bothers the eye.

**Idle behavior**

- When no music plays, the tube burns at rest: an even row of flames with gentle natural flicker and slow camera drift. It is a beautiful object even when silent.
- After 30 minutes of silence, the flames dim to a low pilot glow (TV burn-in protection), and they wake on any sound or remote command.

## Tube and flame rendering

Realism comes from three things working together: correct physics for flame height, convincing fire, and lighting where the fire lights the whole scene.

**The physics: a real standing wave**

- Simulate the gas inside the tube as a 1D acoustic waveguide (a finite-difference wave equation along about 256 cells). A speaker membrane drives one end, the far end is a closed cap, and the walls add a little damping.
- Feed the music's waveform into the speaker end, so the tube resonates the way a real one would. Pure tones lock into clean peaks. Music shifts and shimmers between patterns.
- Flame height at each hole follows the real mechanism: gas escapes in proportion to the square root of the local pressure, averaged over time. Where pressure swings hard (pressure antinodes), less gas gets out and the flames drop. Where pressure stays steady (nodes), the flames stand tallest. This falls out of the model on its own, so the pattern is physically right, with low flames at the closed ends.
- A "Tube length" setting changes which notes resonate. The default, 2.4 m, puts the strongest response in the range of bass and low vocals.
- Gas response lags slightly (about 50–100 ms) and flames carry momentum, so motion looks like fire rather than a bar graph.

**The flames**

- 60–120 holes, each a volumetric flame rendered by raymarching animated 3D noise, never flat sprites.
- Color comes from a blackbody temperature ramp: a blue base at the hole, a transparent bright core, a yellow-orange body, and a deep orange tip that fades into soft wisps.
- Neighboring flames merge when tall and separate when short, and they lean together with slow, invisible air drafts.
- At high volume, tips tear off into brief detached flamelets. Faint glowing embers are optional.
- A heat-shimmer pass bends the background above the flames, strongest where they are tallest.

**The tube and its setting**

- Physically based materials: brushed brass, polished copper, blackened steel or glass, each with anisotropic highlights, fingerprints and fine wear. The metal darkens and tints with heat above the holes.
- Real details: hole drilling, a rubber membrane and speaker housing at one end, an end cap, a gas inlet with a brass valve, and support stands.
- The flames are the main light source. They cast moving warm light on the tube, the stands, the floor and the walls, with soft contact shadows and reflections on glossy surfaces.
- Cinematic finishing: HDR rendering with filmic tone mapping, gentle bloom on the flames, shallow depth of field, subtle film grain and vignette, and temporal anti-aliasing so the thin holes and edges never shimmer.

## Music sources

The tube can listen to five kinds of sound, chosen from the remote. Every source feeds the same acoustic simulation, so the flames behave the same way whatever is playing.

| Source | How it reaches the tube | Notes |
| --- | --- | --- |
| Music files | MP3, AAC, FLAC or WAV, dropped onto the computer or sent from the phone remote; played as a queue | Best quality and exact sync. Supports gapless playback and shuffle. |
| Room microphone | The computer's mic or a USB mic hears whatever is playing in the room | Works with Spotify, a record player, a live guitar or singing. Adds slight room echo to the input. |
| Browser tab or system audio | Chrome's screen-share audio capture picks up a Spotify web player tab, or system audio where the OS allows | A clean digital signal from Spotify. Needs a one-time sharing prompt on the computer at setup. |
| Tone generator | Built-in pure tones, slow sweeps and chords | The classic science-demo look: crisp, perfectly spaced peaks. Also good for calibration. |
| Theremin | Synthesized live from hand tracking | Can play alone or layered over any other source. |

**Physics modes**

- **Pure physics** (default): the tube responds exactly as a real one would. Some songs barely move it, because they rarely hit the tube's resonant notes.
- **Expressive**: the virtual tube length slowly retunes toward the song's dominant pitch and key, so patterns stay vivid through any music. The change happens over several seconds and is never visible as a jump.

**Extra analysis (subtle and secondary)**

- Loudness drives the gas supply, so a quiet passage lowers every flame and a crescendo raises them.
- Strong beats add a brief flare of brightness and a faint ripple of heat shimmer.
- Analysis never draws anything of its own. It only nudges the physics, light and camera, so the scene stays believable.

## Hand-tracking theremin

Anyone standing in front of the TV plays it like a real theremin: the right hand sets the pitch, the left hand sets the volume, and the flames answer immediately. There is no on-screen hand, cursor or guide. The flames are the only feedback.

**Camera**

- Primary: a webcam on the computer that drives the TV, mounted on top of or under the screen.
- Alternative: an iPhone on a small stand, running the hand tracker in its browser and sending only hand positions (a few hundred bytes per frame) to the TV page. This keeps camera load off the computer.
- Tracking uses Google's MediaPipe Hand Landmarker, which runs in the browser and tracks 21 points on each of 2 hands, on-device. No video is recorded, stored or sent anywhere.

**Playing**

- **Pitch (right hand):** hand height maps to pitch across 3 octaves by default (C3 to C6). Moving the hand toward the camera fine-tunes it, like approaching the pitch antenna.
- **Volume (left hand):** a raised hand is loud, a lowered hand is silent, and a closed fist mutes at once.
- **Glide and vibrato:** pitch slides continuously. A light smoothing filter removes camera jitter but keeps the natural tremor of the hand, which is what makes a theremin sing.
- **Scale snap (optional):** off (true theremin), chromatic, major, minor pentatonic, or "song key", which locks to the key of the music that is playing.
- **Left-handed mode** swaps the hands.
- **Start and stop:** the theremin wakes when two hands are raised and held for 1 second. It fades out over 300 ms when the hands drop or leave the frame.

**Sound**

- Synthesized in the browser with Web Audio. The default voice is a warm, classic electronic theremin (a sine with soft added harmonics).
- Other voices: pure sine, glass harmonica, bowed cello and choir pad.
- Convolution reverb models a concert hall, a stone chapel and a small wooden room, with the room matched to the current look.
- The theremin's own waveform drives the tube. A held note locks the flames into a clean standing wave, and sliding through resonant notes makes the peaks bloom and collapse.

**Targets**

- Hand movement to sound: under 50 ms. Hand movement to flames: under 80 ms.
- Tracking holds at 30 fps or better in ordinary living-room lamp light.

## Looks, layouts and flames

Appearance is set by three independent choices: the scene (tube, setting and light), the layout (how the tube is composed and filmed), and the flame color. Any combination works, and each scene ships with a recommended pairing. Every change is a slow 2–3 second cross-dissolve.

**Scenes**

| Scene | Tube | Setting and light |
| --- | --- | --- |
| Gallery Noir | Blackened steel | A dark gallery with one overhead spotlight; the tube rests on a low plinth over polished black concrete that mirrors the flames. Minimal and sculptural. |
| Still Water | Bronze | The tube floats on slim stands above a black reflecting pool. The flames double in the water, which ripples faintly with the bass. |
| Victorian Laboratory | Polished brass | A mahogany workbench, glass apparatus and old books in soft focus behind, warm low lamplight, a little dust in the air. |
| Night Conservatory | Copper with verdigris | Iron and glass conservatory at night, palms and ferns in silhouette, rain on the panes, cool moonlight against the warm fire. |
| Concert Stage | Matte black | A dark stage with thin haze and a single rim light; the beams catch the heat shimmer. |
| Marble Museum | Borosilicate glass | White marble plinth, cool museum light, the gas column faintly visible through the glass. The brightest, cleanest scene. |

**Layouts**

| Layout | Composition |
| --- | --- |
| Hero | One tube centered at eye level, a slight three-quarter angle, the room around it. |
| Panorama | A low camera; the tube spans the full width and the flames fill the frame. |
| Macro | Close and shallow focus; 8–12 flames fill the screen while the camera glides slowly along the tube. |
| Stereo pair | Two parallel tubes, one driven by the left channel and one by the right. |
| Organ | Three tubes of different lengths, stepped like organ pipes, tuned to bass, middle and treble. |
| Flame table | The 2D version (a Pyro Board): a square grid of flames seen from a high angle, with ripples spreading across it. |

**Flame color**

- Natural: propane (yellow-orange, the default) and natural gas (cleaner, with more blue).
- Mineral: copper (green-tipped), strontium (crimson), potassium (lilac) and boron (bright green). These are real flame-test colors, so they still look believable.
- Spectral (artistic): color follows pitch, low notes deep red and high notes violet. Off by default.

**Camera**

- Movement is slow and deliberate: one gentle dolly or drift every 60–120 seconds, never handheld shake or quick cuts.
- "Gallery mode" rotates through scenes on a timer (default every 20 minutes) for all-day display.

## Controls

All controls live off the TV: a phone remote does nearly everything, a keyboard covers the basics, and a few hand gestures work from the couch.

**Phone remote**

- A companion page on the same site, opened on the phone. Its design matches the art: dark, quiet, generous type.
- Pairing: the TV shows a 6-digit room code in small type in a corner only while no remote is connected. The phone types it once and remembers it after that. Up to 8 phones can join one TV.
- Sections:
    1. **Now playing:** source, play/pause, skip, volume, and sending music files from the phone.
    2. **Scene:** scene, layout and flame color, each shown as a small live preview tile.
    3. **Theremin:** on/off, voice, range, scale snap, reverb room, left-handed mode.
    4. **Physics:** pure or expressive mode, tube length, gas flow (overall flame height).
    5. **Display:** quality tier, gallery-mode timer, idle dimming, camera motion on/off.

**Keyboard (on the computer driving the TV)**

- Space: play/pause. Left/right arrows: previous/next scene. Up/down arrows: gas flow. L: next layout. C: next flame color. T: theremin on/off. F: full screen. Q: cycle quality tier.

**Hand gestures (camera on, theremin off)**

- Raise both hands and hold for 1 second: start the theremin.
- Open-palm swipe left or right: previous or next scene.
- Make two fists and hold for 1 second: stop the theremin.

**Saved state**

- The TV page remembers its last scene, layout, flame color, source and settings, so it reopens exactly as it was left.

## Technical architecture

Rubens Tube is a static web app with one tiny server, the relay for the phone remote. Everything else runs in the browser on the computer that drives the TV.

```mermaid
flowchart LR
    subgraph Sources["Sound sources"]
        F[Music files]
        M[Room microphone]
        T[Tab or system audio]
        G[Tone generator]
        S[Theremin synth]
    end
    C[Webcam or iPhone] --> H["Hand tracker<br/>MediaPipe, 21 points per hand"]
    H --> S
    Sources --> A["Audio engine<br/>Web Audio: mixes the sources,<br/>plays them, measures loudness"]
    A --> TS["Tube simulation<br/>1D wave equation, 256 cells,<br/>driven by the waveform"]
    TS --> FF["Flame field<br/>Flame height per hole from<br/>square-root gas flow"]
    FF --> R["Renderer<br/>Three.js on WebGL2: flames,<br/>firelight, bloom, shimmer"]
    R --> TV[TV, full screen]
    P["Phone remote<br/>Joins the Boxsmith-style relay,<br/>a Hugging Face Space"] --> ST["Settings<br/>Scene, layout, flame color,<br/>physics mode, quality tier"]
    ST --> TS
    ST -- look and layout --> R
```

Every source, the theremin included, is mixed in the audio engine and drives the same tube simulation. The phone remote changes settings that reach both the physics and the renderer.

**Stack**

- **Site:** HTML and JavaScript built with Vite, hosted on GitHub Pages. The TV page and the remote page are two routes of the same site.
- **Rendering:** Three.js on WebGL2, moving to its WebGPU renderer where the browser supports it. Flames are a raymarched volume shader; the scenes use physically based materials and compressed textures.
- **Audio and physics:** the Web Audio API. The tube simulation runs in an AudioWorklet, so it sees the exact waveform at audio rate, and posts the flame heights to the render loop 60 times a second.
- **Hand tracking:** MediaPipe Tasks Vision in a Web Worker on the GPU, so tracking never stalls the animation.
- **Remote:** the WebSocket relay from Boxsmith, described below.
- **Storage:** settings in local storage; music files kept in the browser's IndexedDB on the TV computer.
- **Privacy:** no accounts, no analytics, and camera frames never leave the device.

**Remote relay (reused from Boxsmith)**

The phone remote uses the same relay as Boxsmith: a Node.js WebSocket server of about 100 lines, built on the `ws` library and running as a Docker Hugging Face Space. The `relay/` folder from markplaga/Boxsmith is copied into its own Space, MarkTheArtist/rubens-tube-relay, so the two apps never share rooms or limits. The Boxsmith Space at `wss://marktheartist-boxsmith-relay.hf.space/ws` works unchanged as a fallback.

- **Rooms:** the TV joins as host with a 6-digit code, and phones join as remotes (up to 8 per room). The first message is `{"t":"join","room":"482917","role":"host"}` or `"role":"remote"`.
- **Passing messages:** the relay sends the host's messages to every remote, and each remote's messages to the host. Nothing is stored. Phones send setting changes; the TV sends back its state (scene, layout, now playing) so every phone stays in sync.
- **Limits:** 60 messages a second per screen, with a `rate_limited` error past that, and 32 MiB per message. Volume and gas-flow sliders are throttled to 20 updates a second to stay well under the cap.
- **Keep-alive:** the relay pings every 25 seconds. If the TV drops, its room is kept for 10 minutes; phones get `hostgone`, then `hostback` when the TV returns, and reconnect without re-pairing.
- **Security:** `ALLOWED_ORIGINS` is set to `https://markplaga.github.io`, so only the Rubens Tube pages can connect.
- **Client code:** the `Link()` function from Boxsmith's `remote.js` is ported as is. It uses BroadcastChannel for windows in the same browser (handy for testing) plus the WebSocket, removes duplicates by message ID, and reconnects with backoff up to 15 seconds. A `?relay=` URL setting overrides the relay address and is remembered.
- **Music files from the phone:** sent with Boxsmith's chunk format (`{"t":"chunk","id","part","of","data"}`) in 1 MiB pieces, base64-encoded, paced by the socket's buffer, and confirmed with a `got` message. A 10 MB song arrives in about 14 pieces with a progress bar on the phone.
- **Cold start:** the free Space sleeps when idle, so the first connection can take a few seconds. The TV keeps the pairing code visible until a phone joins, so the wait never looks broken.
- **iPhone camera option:** hand positions at 30 frames a second fit inside the 60-per-second limit, but the trip through the Space adds delay. The webcam stays the primary theremin camera, and the iPhone path is for setups where latency matters less.

## Performance and quality targets

The scene must hold a steady frame rate on modest hardware, so it ships with four quality tiers and picks one automatically at startup.

| Tier | Typical hardware | Internal render | Target |
| --- | --- | --- | --- |
| Cinema | Apple Silicon Mac or a PC with a recent graphics card | 3840×2160 | 60 fps |
| High | A recent laptop with integrated graphics | 1920×1080 | 60 fps |
| Standard | Older laptops, such as a 2018 Intel MacBook Pro | 1280×720, upscaled to the screen | 30–60 fps |
| TV browser | A smart TV's built-in browser | 960×540, simplified flames | 30 fps |

**Rules**

- If frames take longer than 20 ms for 5 seconds in a row, drop one tier quietly, with no visible jump. Never fall below 30 fps.
- Sound to flame response: under 60 ms. Theremin: as in its section.
- First frame within 5 seconds on home Wi-Fi; total download under 40 MB, with compressed textures.
- Run 12 hours straight with no memory growth, stutter or audio drift.

**Quality bar**

- Each scene is judged side by side with real Rubens tube footage at matching tones. It passes when a viewer cannot tell which flames are real at couch distance.
- Pure tones must produce peaks spaced at half a wavelength, matching the real tube's physics.

## Milestones

Build in five stages, each ending in something that already looks good on the TV.

1. **Physics and flames:** the acoustic simulation and the volumetric flames, driven by the tone generator, on one tube in Gallery Noir. Done when pure tones produce correctly spaced peaks and the flames pass a first realism review.
2. **Music:** music files, room microphone and tab audio capture; loudness and beat nudges; pure and expressive physics modes.
3. **Theremin:** webcam hand tracking, the synth voices and reverb, gestures, and tuning latency to the targets.
4. **Phone remote and polish:** pairing, the remote page, saved state, quality tiers, idle dimming and full TV testing.
5. **Scenes and layouts:** the remaining five scenes, all six layouts, the flame colors and gallery mode.

## Open questions

- [ ] Which computer will drive the TV? A 2018 Intel MacBook Pro lands in the Standard tier, while an Apple Silicon Mac or a gaming PC would unlock Cinema at 4K.
- [ ] Webcam on the computer, or an iPhone on a stand as the hand-tracking camera?
- [ ] Relay: a new Space for Rubens Tube (the plan), or share MarkTheArtist/boxsmith-relay to keep one Space running?
- [ ] Should the theremin be recordable, with a share-a-clip export in a later version?
- [ ] Should real sound play from the tube's "speaker", or should the TV's speakers carry all audio? (The current plan uses the TV's speakers.)
- [ ] Which two scenes matter most for milestone 1, besides Gallery Noir?

## Sources

- [Rubens tube (Wikipedia)](https://en.wikipedia.org/wiki/Rubens_tube): flame height and pressure nodes
- [An investigation of Rubens flame tube resonances (Gardner, Gee and Dix, BYU)](https://physics.byu.edu/docs/publication/645)
- [MediaPipe Hand Landmarker for Web (Google)](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js)
- [Spotify Web API Development Mode changes, February 2026](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security)
- [Boxsmith relay server and README (markplaga/Boxsmith)](https://github.com/markplaga/Boxsmith/tree/main/relay)
