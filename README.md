# Tesla Gas

Tesla Gas is an independent engine sound simulator for a foreground browser. It uses Web Audio and works without an account, billing integration, vehicle API or backend. The gauges are for entertainment. The app has no access to the actual drivetrain, brakes or external speaker.

## Try it

Run `python3 -m http.server 8080 --bind 127.0.0.1` and visit http://localhost:8080. For a single-file demo run `python3 standalone.py` and open the generated HTML in a modern browser. Use HTTPS for GPS outside localhost. The local file can use a legacy audio fallback.

Set up while parked. Keep volume low enough to hear warnings. Use automatic mode on the road. Have a passenger handle changes. Some in-car browsers restrict media, geolocation or background execution. A phone connected over Bluetooth is another playback option. The page stops audio and GPS when hidden.

- Select a car and tap Play recording with the engine off to hear an excerpt at its original speed.
- Start engine and hold Gas (up arrow) in Test drive. Lift to coast or hold Brake (down arrow). Hold Rev (space) at rest. Tap speed to switch mph and km/h.
- Choose Manual to hold gears at redline. Tap −/+ or use left/right arrows. A downshift above the next gear's limit is blocked. Switching modes keeps the engine running and defaults to Auto.
- Cycle Crackle between Off, Sport and Race. Release the throttle above 2,500 rpm or shift under load to hear the effect.
- Select GPS drive, start and grant location. Reported speed takes precedence. When speed is missing or near zero, successive positions provide a distance estimate. GPS · Stationary means no measurable motion, GPS · Estimated uses changing positions, and GPS · Live uses reported speed. When updates stall the app alternates location accuracy modes and restarts the watch. Coarse speed or sparse position changes need confirmation. After parking, stop the engine to review the session summary. Poor fixes are filtered and the simulation decays to idle after 5.5 seconds without valid speed. GPS lag, road noise and Bluetooth latency affect the result.

## Sound design

The top row features exhaust recordings from a 911 Carrera GTS with Fi Exhaust, a Skyline GT-R R32 with an HKS Super Drager and a Shelby GT500. These and the Turbo play a recorded throttle blip when you press Rev at a standstill. The garage also includes the 911 GT3, GT3 RS, Skyline GT-R R34, Mustang GT 5.0 and Lexus LFA. Driving changes pitch and level with RPM and throttle. See [SOUND.md](SOUND.md) for credits, licenses and limitations. The same edited GT3 RS transients provide crackle for all cars.

- `drive.js` contains profile and ratio tables, manual and automatic gear selection and GPS estimation.
- `motor.js` plays the loop layers, shift cuts, stereo reflections and optional transients from `sounds.js`.
- `app.js` drives the dashboard, controls, permission lifecycle and Web Audio worklet. No coordinates leave the app or enter storage. Only the sound profile, volume, crackle and speed unit persist locally. Hosting providers and devices can still process ordinary network and location-service requests.

## Tests

Run `node --test engine.test.cjs` with Node 22 or later and FFmpeg. For UI smoke tests, install Python Playwright with Chromium, start the local server above and run `python3 smoke.py http://localhost:8080`. Browser tests inject simulated location events. Physical vehicle playback and GPS require separate validation.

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
