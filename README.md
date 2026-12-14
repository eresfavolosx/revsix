# Gasify

Gasify is an independent EV engine sound simulator for a foreground browser (Tesla, Rivian, Hyundai Ioniq, Polestar, and phones over Bluetooth). It uses Web Audio and works without an account, billing integration, vehicle API or backend. The gauges are for entertainment. The app has no access to the actual drivetrain, brakes or external speaker.

## Try it

[Open Gasify](https://teslagas.novu.works/?audio=21) · [Firebase URL](https://open-tesla-drive.web.app/?audio=21)

**Exhaust** starts with a dry, centred sound. **Cabin** adds interior colour and reflections. The choice persists. Open the information button after starting audio to see the current output. With **Rear** selected, both mixes use the surround pair on supported quad or 5.1 outputs. On stereo, only Cabin uses virtual rear positioning. Select Direct stereo to bypass rear routing. For a physical rear bias on a stereo vehicle browser, adjust Media Player settings while parked. Drag Balance toward the rear seats. This affects other media. See the [Model Y manual](https://www.tesla.com/ownersmanual/modely/en_us/Owners_Manual.pdf#page=180).

Run `python3 -m http.server 8080 --bind 127.0.0.1` and visit http://localhost:8080. For a single-file demo run `python3 standalone.py` and open the generated HTML in a modern browser. Use HTTPS for GPS outside localhost. The local file can use a legacy audio fallback.

Set up while parked. Keep volume low enough to hear warnings. Use automatic mode on the road. Have a passenger handle changes. Some in-car browsers restrict media, geolocation or background execution. A phone connected over Bluetooth is another playback option. The page stops audio and GPS when hidden.

- Select a car and tap Play recording with the engine off to hear an excerpt at its original speed.
- Start engine plays a recorded startup and blends into idle. The 992 Carrera 4 GTS and Lexus LFA run into idle from their own recordings. Only custom profiles use the Gallardo fallback. Hold Gas (up arrow) in Test drive. Lift to coast or hold Brake (down arrow). Hold Rev (space) at rest. Tap speed to switch mph and km/h.
- Auto shifts according to load and acceleration, settles into a higher gear at cruise and kicks down when acceleration resumes. Choose Manual to hold gears at redline. Tap −/+ or use left/right arrows. A downshift above the next gear's limit is blocked. Switching modes keeps the engine running and defaults to Auto.
- Crackle starts in Sport. During sustained hard acceleration, listen for a short pop as RPM climbs through 62% of redline. Race adds a Turbo S exhaust blast at the shift cut, followed by a longer crackle. Downshifts delay the blast for the rev match. Lifting above 2,450 RPM and loaded gear changes can add a recorded burst. Loaded upshifts and rev-matched downshifts take priority over an earlier lift. High-RPM shifts can also trigger after releasing the accelerator. Lift at high RPM to hear spaced exhaust pops that subside as revs fall. Off keeps the shifts and rev matching without the extra accents.
- Select GPS drive, start and grant location. Reported speed takes precedence. When speed is missing or near zero, successive positions provide a distance estimate. GPS · Stationary means no measurable motion, GPS · Estimated uses changing positions, and GPS · Live uses reported speed. When updates stall the app alternates location accuracy modes and restarts the watch. Coarse speed or sparse position changes need confirmation. After parking, stop the engine to review the session summary. Speed expires after 5.5 seconds by default. After two consistent slow intervals between moving fixes, GPS · Last speed labels a held value until the expected interval plus 1.5 seconds, capped at 13.5 seconds. A stale incoming fix cannot restart the timer. Frozen or unavailable positions cannot reliably provide speed. GPS lag, road noise and Bluetooth latency affect the result.

## Track gauges

Select **G-meter** in the garage. The circular plot shows forward and lateral acceleration, with braking below center and right turns to the right. The outer ring and acceleration bar saturate at 1 G. Peak readings, approximate distance, top speed and session time reset when starting or changing driving mode. Shift lights follow simulated RPM, starting at 37% of redline. The display has no access to wheel speeds, pedal position, motor output, regeneration or temperatures.

- **Test drive** uses simulated speed changes. There is no simulated steering, so lateral G is unavailable.
- **GPS drive** estimates longitudinal G from speed differences and lateral G from average speed times course change per second. Turn rate is GPS course change in degrees per second. Slow fixes, weak accuracy, low speed or missing heading can leave readings blank. GPS estimates smooth out brief peaks. Distance excludes unreliable intervals.
- **Setup** offers optional device motion. While parked with the engine off, secure the phone upright in portrait facing the rear or flat face up with the top forward. Select the mount and calibrate. Motion is sampled in device axes and can include tilt, vibration and gravity errors. Recalibrate after any change. If the browser denies access or motion updates stop, GPS estimates remain available. The app keeps these measurements in memory only.
- **Lap timer** is optional for a closed course. Enable before starting GPS drive near the intended line. The first pair of precise positions with movement and a course sets a 40 m wide virtual line. Timing uses same-direction crossings after leaving a 75 m radius and a minimum lap duration of 15 seconds. Gaps over 2.2 seconds between fixes or position accuracy worse than 12 m interrupt timing. A subsequent valid crossing starts a fresh lap. This is approximate timing.

See [Tesla's Track Mode documentation](https://www.tesla.com/ownersmanual/2020_2024_modely/en_gb/GUID-92CA3DCA-EDA3-4243-861E-2C770F5506FD.html) for the vehicle feature. This independent dashboard does not enable Track Mode or change the car.

## Custom sounds (beta)

With the engine stopped, select **All cars → Create my sound**. Try the GTS example or choose a recording of a single steady pull. Set the four-stroke cylinder count, starting and ending RPM and redline. Optional recordings supply steady idle and a lift over the same RPM range in reverse. Select **Generate and select**, then **Play recording** for the source or **Start engine** for the simulation. Switch back via the garage.

Use browser-decodable audio up to 12 MB per file. Sweeps must be 2–20 seconds and idle 1–20 seconds. The first channel is used. One temporary custom slot lives in the tab. Reload to clear. No file transfer or server storage is involved.

`custom.js` follows the first two firing harmonics near a linear RPM ramp, resamples by shaft angle and matches loop boundaries by waveform correlation. Accurate RPM hints matter. Background sounds and incorrect hints can cause audible loops and pitch errors. A single pull cannot supply missing idle, overrun, shift or crackle recordings. Custom sounds use generic six-speed gearing, with extra crackles disabled.

## Sound design

Choose the 911 Carrera GTS or 911 Turbo S with Fi Exhaust, the Skyline GT-R R32 with an HKS Super Drager, the Shelby GT500, the Lexus LFA or the Ferrari FF. Each car has its own previews, revs and driving layers. The six built-in cars blend their individual shifts with optional Porsche GTS release clusters. The natural burble varies by car. Driving adjusts pitch, tone and volume in response to RPM and throttle. See [SOUND.md](SOUND.md) for credits and limitations.

- `drive.js` contains profile and ratio tables, manual and automatic gear selection and GPS estimation.
- `motor.js` plays the loop layers, shift cuts, stereo reflections and optional transients from `sounds.js`.
- `app.js` drives the dashboard, controls, permission lifecycle and Web Audio worklet. No coordinates leave the app or enter storage. Only the sound profile, mix, volume, crackle, exhaust position and speed unit persist locally. Hosting providers and devices can still process ordinary network and location-service requests.

## Tests

Run `node --test engine.test.cjs` with Node 22 or later and FFmpeg. For UI smoke tests, install Python Playwright with Chromium, start the local server above and run `python3 smoke.py http://localhost:8080`. Run `python3 track_test.py http://localhost:8080` for simulated motion, GPS fallback and lap timing. Run `python3 custom_test.py http://localhost:8080` for import and playback. Run `python3 routing.py http://localhost:8080` to check the selector and isolated stereo, quad and 5.1 buses. Browser tests inject simulated location events. Physical vehicle playback and GPS require separate validation.

## Audio comparison

The comparison is local. It includes matched WAVs and a single offline HTML player with embedded MP3s. Install NumPy, SciPy and FFmpeg with an MP3 encoder for the audio tools. Run from this checkout.

With the local server running on port 8080, run the following commands. The first render uses the previous checkout. The routing test applies the stereo virtual rear path to the optional Cabin mix.

```sh
mkdir -p ../listen/baseline
git archive 5d26919 drive.js motor.js sounds.js render.cjs | tar -x -C ../listen/baseline
CRACKLE=2 node ../listen/baseline/render.cjs ../listen/v20
CRACKLE=2 node render.cjs ../listen/v21
CRACKLE=2 MIX=cabin node render.cjs ../listen/cabin
python3 routing.py http://localhost:8080 ../listen/cabin ../listen/rear
python3 compare.py ../listen/v20 ../listen/v21 ../listen/player ../listen/rear
python3 analyze.py ../listen/v20 ../listen/v21
```

Open `../listen/player/Tesla Gas - Listen.html`. Switch among Audio 19, Exhaust and Cabin at the same timestamp. The final trial has two manual downshifts. Both versions use Race throughout. The source excerpts are independent demonstrations. The renderer accepts `CRACKLE=0` for Off, `CRACKLE=2` for Race and `VOLUME=100` to test the brightest setting. The output gain stays at unity for peak checks.

## Firebase Hosting

The Firebase display name is Gasify. The existing project ID remains `open-tesla-drive`. To publish the static site to this existing project from an authenticated checkout, run the following commands. No project creation or billing upgrade is required.

```sh
node --test engine.test.cjs
npx --yes firebase-tools@15.39.0 deploy --only hosting --project open-tesla-drive
```

### Separate installations

No build step or Firebase SDK is required. The following creates an isolated new project and publishes only the staged static files to its default site. Use an available project ID. Stop if project creation fails and do not deploy over another site's contents.

```sh
npx --yes firebase-tools@15.39.0 login
bash deploy-new.sh gasify-yourname
```

To update the same dedicated project use `npx --yes firebase-tools@15.39.0 deploy --only hosting --project YOUR_PROJECT_ID`. Do not commit credentials or Firebase CLI login state.

## License

Code is MIT. Audio has separate [Creative Commons terms](SOUND.md). Car artwork is AI-generated for this project and included under the same terms to the extent the contributors hold rights. Brand names, marks and vehicle designs remain with their respective owners. No endorsement or affiliation with Tesla, Porsche, any other manufacturer or TeslaSound is implied.
