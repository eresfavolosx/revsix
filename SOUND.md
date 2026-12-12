# Exhaust recording credits

The four tracks are exhaust demonstrations identified by their uploaders. Exact microphone positions, engine speeds and vehicle histories are unverified. Artwork illustrates the vehicle family and can differ from the recorded model year.

| Profile | Reference and uploader | Limits |
| --- | --- | --- |
| Porsche Carrera GTS | [FiExhaust, 992 Carrera GTS](https://commons.wikimedia.org/wiki/File:Porsche_Carrera_GTS_with_Fi_Exhaust_-_engine_and_exhaust_sound_(YouTube_RUVZVTWJZQE).opus) | Valvetronic Fi Exhaust, preview from 29.65 s |
| Porsche Turbo S | [Culture Of Car Knowledge, 991.2](https://commons.wikimedia.org/wiki/File:Porsche_911_Turbo_with_Fi_Exhaust_-_engine_and_exhaust_sound_(YouTube_y_PD2crK09Y).opus) | Aftermarket Fi exhaust |
| Nissan GT-R R32 | [GALAXY GOLD FILMS, R32 V・SPEC](https://commons.wikimedia.org/wiki/File:Nissan_Skyline_GT-R_with_HKS_exhaust_-_engine_and_exhaust_sound_(YouTube_3mz7fase9pk).opus) | HKS Super Drager muffler, preview from 12.55 s |
| Shelby GT500 | [LUNI Classic Cars, 2012 GT500](https://commons.wikimedia.org/wiki/File:Shelby_GT500_(2012)_-_engine_and_exhaust_sound_(YouTube_Zc3gxBIXnXU).opus) | Exhaust demonstration, preview from 18.68 s |

The recordings and edits use [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) as listed on Wikimedia Commons. Some uploads await independent license review. Keep these links and credits with redistributed audio. The MIT license covers code only.

## Playback

Play recording preserves source timing. The excerpts are trimmed, converted to mono, high-pass filtered, adjusted for level and faded. The bank is encoded at 44.1 kHz and 160 kbps MP3. Re-encoding cannot restore detail lost in the source.

Rev begins at the original playback rate. Driving blends four or five pitch-adjusted sections from that car. A lower throttle setting softens upper harmonics. The optional crackle effect uses short, edited transients from the selected recording. Their physical cause is unverified. Switch crackle off to hear the driving layers alone.

## Rebuild

Install FFmpeg, Python, NumPy and SciPy. Download the four files in table order. Run `python3 samples.py gts.opus turbo.opus r32.opus gt500.opus`. The script lists all cut times and generates sounds.js.

## Looping and crackle

Each layer uses five alternate restart points chosen by normalized waveform correlation. A smooth crossfade compensates for the similarity of the overlapping signals. Cubic interpolation and a small timing variation reduce repetitive playback at steady RPM. The RPM blend bands and the pitch reference for each clip are calibrated separately. Pitch is still estimated from the recording.

Sport and Race emphasize the attack while briefly reducing the engine underneath. The player avoids repeating the same attack consecutively. The master volume is unchanged. Start at low volume, especially on Race.
