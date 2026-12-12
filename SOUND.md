# Audio sources and reuse

Each Play recording preview preserves playback speed and timing. Excerpts were trimmed, converted to mono, high-pass filtered, level adjusted, faded and encoded as MP3. During simulated driving the player crossfades between three or four pitch-adjusted loops per car. The engine tone comes entirely from these samples. Relative RPM is estimated by ear-independent spectral analysis and is approximate. The edited GT3 RS transients at 87.29, 87.64, 87.80 and 5.94 seconds supply optional crackle on every car. Their exact physical cause is unknown.

The model names come from public source descriptions. No independent vehicle inspection or tachometer data is available. Ambient sounds, exhaust modifications and variations between cars can be audible. Artwork is illustrative.

| Profile | Reference and uploader | Limits |
| --- | --- | --- |
| Porsche GT3 | [Mr.Alexandre, Porsche 992 GT3](https://commons.wikimedia.org/wiki/File:Porsche_992_-_engine_and_exhaust_sound_(YouTube_PqvY5ONBjxw).opus) | Compilation of different runs |
| Porsche Turbo | [Culture Of Car Knowledge, 991.2](https://commons.wikimedia.org/wiki/File:Porsche_911_Turbo_with_Fi_Exhaust_-_engine_and_exhaust_sound_(YouTube_y_PD2crK09Y).opus) | Aftermarket Fi exhaust |
| Porsche GT3 RS | [Supercars67, 2019 GT3 RS](https://commons.wikimedia.org/wiki/File:Porsche_911_GT3_RS_-_engine_and_exhaust_sound_(YouTube_1t2wz1iLHJ4).opus) | Earlier RS |
| Nissan Skyline GT-R | [ApelSINKA, R34](https://commons.wikimedia.org/wiki/File:Nissan_Skyline_R34_-_engine_and_exhaust_sound_(YouTube_2L4tuUZNQ_Q).opus) | Compilation, exact modifications unknown |
| Ford Mustang GT | [Cestni dirkač, Mustang 5.0](https://commons.wikimedia.org/wiki/File:Ford_Mustang_GT_(S550)_-_engine_and_exhaust_sound_(YouTube_2ceiDjGgpI8).opus) | S550 V8 audio, classic illustration |
| Lexus LFA | [Altair78, 1LR-GUE](https://commons.wikimedia.org/wiki/File:Lexus_LFA_revving_1LR-GUE_(2009).ogg) | Auto show with ambient noise |

The first five tracks and their edits are credited under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The Lexus audio and its edits are [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). These are the license listings on Wikimedia Commons. Some uploads still await independent license review. Keep the credits and links with redistributed audio. MIT covers project code only.

## Rebuild

Install FFmpeg, Python, NumPy and SciPy. Download the six source files linked above and run `python3 samples.py gt3.opus turbo.opus rs.opus r34.opus mustang.opus lfa.ogg`. The script contains all cut times and adjustment settings. It writes sounds.js. The legacy measure.py utility pertains only to the former synthesized player.
