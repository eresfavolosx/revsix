# Tesla Gas

Tesla Gas is an independent engine sound simulator for a foreground browser. It uses Web Audio and works without an account, billing integration, vehicle API or backend. The gauges are for entertainment. The app has no access to the actual drivetrain, brakes or external speaker.

## Try it

[Open Tesla Gas](https://teslagas.novu.works/?audio=8) · [Firebase URL](https://open-tesla-drive.web.app/?audio=8)

Start audio and open the information button to see **Exhaust position**. Rear is the default. It selects the surround pair on supported quad and 5.1 outputs. On stereo devices it uses virtual positioning, best assessed with headphones. Choose Direct stereo for an unprocessed output path. For a physical rear bias on a stereo vehicle browser, adjust Media Player settings while parked. Drag Balance toward the rear seats. This affects other media. See the [Model Y manual](https://www.tesla.com/ownersmanual/modely/en_us/Owners_Manual.pdf#page=180).

Run `python3 -m http.server 8080 --bind 127.0.0.1` and visit http://localhost:8080. For a single-file demo run `python3 standalone.py` and open the generated HTML in a modern browser. Use HTTPS for GPS outside localhost. The local file can use a legacy audio fallback.

Set up while parked. Keep volume low enough to hear warnings. Use automatic mode on the road. Have a passenger handle changes. Some in-car browsers restrict media, geolocation or background execution. A phone connected over Bluetooth is another playback option. The page stops audio and GPS when hidden.

- Select a car and tap Play recording with the engine off to hear an excerpt at its original speed.
- Start engine and hold Gas (up arrow) in Test drive. Lift to coast or hold Brake (down arrow). Hold Rev (space) at rest. Tap speed to switch mph and km/h.
- Auto shifts according to load and acceleration, settles into a higher gear at cruise and kicks down when acceleration resumes. Choose Manual to hold gears at redline. Tap −/+ or use left/right arrows. A downshift above the next gear's limit is blocked. Switching modes keeps the engine running and defaults to Auto.
- Cycle Crackle between Off, Sport and Race. Release the throttle above 2,500 rpm or shift under load to hear the effect. A higher-RPM downshift rev-matches first, then plays up to two attacks in Sport or four in Race.
- Select GPS drive, start and grant location. Reported speed takes precedence. When speed is missing or near zero, successive positions provide a distance estimate. GPS · Stationary means no measurable motion, GPS · Estimated uses changing positions, and GPS · Live uses reported speed. When updates stall the app alternates location accuracy modes and restarts the watch. Coarse speed or sparse position changes need confirmation. After parking, stop the engine to review the session summary. Speed expires after 5.5 seconds by default. After two consistent slow intervals between moving fixes, GPS · Last speed labels a held value until the expected interval plus 1.5 seconds, capped at 13.5 seconds. A stale incoming fix cannot restart the timer. Frozen or unavailable positions cannot reliably provide speed. GPS lag, road noise and Bluetooth latency affect the result.

## Sound design

Choose the 911 Carrera GTS or 911 Turbo S with Fi Exhaust, the Skyline GT-R R32 with an HKS Super Drager or the Shelby GT500. Each preview, rev, driving layer and optional crackle comes from that car’s own exhaust demonstration. Driving adjusts pitch, tone and volume in response to RPM and throttle. See [SOUND.md](SOUND.md) for credits and limitations.

- `drive.js` contains profile and ratio tables, manual and automatic gear selection and GPS estimation.
- `motor.js` plays the loop layers, shift cuts, stereo reflections and optional transients from `sounds.js`.
- `app.js` drives the dashboard, controls, permission lifecycle and Web Audio worklet. No coordinates leave the app or enter storage. Only the sound profile, volume, crackle, exhaust position and speed unit persist locally. Hosting providers and devices can still process ordinary network and location-service requests.

## Tests

Run `node --test engine.test.cjs` with Node 22 or later and FFmpeg. For UI smoke tests, install Python Playwright with Chromium, start the local server above and run `python3 smoke.py http://localhost:8080`. Run `python3 routing.py http://localhost:8080` to check the selector and isolated stereo, quad and 5.1 buses. Browser tests inject simulated location events. Physical vehicle playback and GPS require separate validation.

## Audio comparison

The comparison is local. It includes matched WAVs and a single offline HTML player with embedded MP3s. Install NumPy, SciPy and FFmpeg with an MP3 encoder for the audio tools. Run from this checkout.

```sh
mkdir -p ../listen/baseline
git archive 22a0898 drive.js motor.js sounds.js | tar -x -C ../listen/baseline
node render.cjs ../listen/v6 ../listen/baseline
node render.cjs ../listen/v7
python3 compare.py ../listen/v6 ../listen/v7 ../listen/player
python3 analyze.py ../listen/v6 ../listen/v7
```

To include a third virtual-rear mix, start the server above and run the following with Python Playwright and Chromium installed.

```sh
python3 routing.py http://localhost:8080 ../listen/v7 ../listen/v8
python3 compare.py ../listen/v6 ../listen/v7 ../listen/player ../listen/v8
```

Open `../listen/player/Tesla Gas - Listen.html`. Select a car and compare A and B at the same timestamp. The last trial starts in third for two manual downshifts with Race enabled. Both renders use the same driver inputs. Shift points and simulated vehicle speeds can differ. The original excerpts are independent demonstrations.

## Firebase Hosting

The Firebase display name is Tesla Gas. The existing project ID remains `open-tesla-drive`. To publish the static site to this existing project from an authenticated checkout, run the following commands. No project creation or billing upgrade is required.

```sh
node --test engine.test.cjs
npx --yes firebase-tools@15.39.0 deploy --only hosting --project open-tesla-drive
```

### Separate installations

No build step or Firebase SDK is required. The following creates an isolated new project and publishes only the staged static files to its default site. Use an available project ID. Stop if project creation fails and do not deploy over another site's contents.

```sh
npx --yes firebase-tools@15.39.0 login
bash deploy-new.sh tesla-gas-yourname
```

To update the same dedicated project use `npx --yes firebase-tools@15.39.0 deploy --only hosting --project YOUR_PROJECT_ID`. Do not commit credentials or Firebase CLI login state.

## License

Code is MIT. Audio has separate [Creative Commons terms](SOUND.md). Car artwork is AI-generated for this project and included under the same terms to the extent the contributors hold rights. Brand names, marks and vehicle designs remain with their respective owners. No endorsement or affiliation with Tesla, Porsche, any other manufacturer or TeslaSound is implied.
