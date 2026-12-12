# How the engines were recreated

All nine are **synthesized**. Each combines two spectral measurements from reference audio with a generated engine pulse train. No source recordings are bundled. Recordings have different microphones, car modifications, background noise and sometimes different model years. The audio alone does not establish vehicle identity or whether every source is a physical car. These are timbre references, not certified recordings or measured torque curves.

| Profile | Reference and uploader | Limits |
| --- | --- | --- |
| Porsche GT3 | [CARSMANIA, GT3 rally](https://commons.wikimedia.org/wiki/File:Porsche_911_GT3_(997)_-_engine_and_exhaust_sound_(YouTube_Eh89UkPfUfA).opus) | 997 rally car, different generation |
| Porsche Turbo S | [Culture Of Car Knowledge, 991.2](https://commons.wikimedia.org/wiki/File:Porsche_911_Turbo_with_Fi_Exhaust_-_engine_and_exhaust_sound_(YouTube_y_PD2crK09Y).opus) | Aftermarket Fi exhaust |
| Porsche GT3 RS | [Supercars67, 2019 GT3 RS](https://commons.wikimedia.org/wiki/File:Porsche_911_GT3_RS_-_engine_and_exhaust_sound_(YouTube_1t2wz1iLHJ4).opus) | Earlier RS |
| Toyota Supra | [Fabio Rojas Pichardo, A80](https://commons.wikimedia.org/wiki/File:Toyota_Supra_(A80)_-_engine_and_exhaust_sound_(YouTube_YlRjnMnHRO4).opus) | Limited frequency range, high rpm extrapolated |
| Nissan Skyline GT-R | [LowFps, R34](https://commons.wikimedia.org/wiki/File:Nissan_Skyline_GT-R_-_engine_and_exhaust_sound_(YouTube_NpqxDM7pejs).opus) | Physical vehicle provenance unverified, potentially simulated |
| Mazda RX-7 | [Taz Ringer, twin rotor](https://commons.wikimedia.org/wiki/File:Mazda_RX-7_-_engine_and_exhaust_sound_(YouTube_4z0y1H2REvE).opus) | Exact generation unverified |
| Honda NSX | [Motor1, Acura NSX](https://commons.wikimedia.org/wiki/File:Honda_NSX_(2016)_-_engine_and_exhaust_sound_(YouTube-_xqpIXpkUGk).opus) | Second-generation V6 used as a proxy |
| Ford Mustang GT | [Cestni dirkač, Mustang 5.0](https://commons.wikimedia.org/wiki/File:Ford_Mustang_GT_(S550)_-_engine_and_exhaust_sound_(YouTube_2ceiDjGgpI8).opus) | Later S550 V8 used as a proxy for the classic |
| Lexus LFA | [Altair78, 1LR-GUE](https://commons.wikimedia.org/wiki/File:Lexus_LFA_revving_1LR-GUE_(2009).ogg) | Auto show with ambient noise |

Wikimedia Commons lists the first eight references under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) and the last under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) among other options. Some secondary uploads still await license review. The MIT license covers project code and does not relicense external media.

## Reproduce

Download the original audio files from those pages and run `python3 measure.py GT3.opus turbo.opus RS.opus supra.opus skyline.opus rx7.opus nsx.opus mustang.opus lfa.ogg` using their local paths. This optional offline analysis needs FFmpeg and NumPy. Only the first and last windows per row are used. Each 200 ms Hann-windowed spectrum is sampled around estimated half-order harmonic peaks, subtracting the local median floor. Estimates are based on observed peaks without synchronized tach data. Measured gains are normalized, rounded and written into motor.js. No waveform, phase or time series is retained. The renderer generates fresh waveforms, interpolates the two gain sets by RPM and throttle, then adds synthetic intake, boost, exhaust, gear cuts and randomized lift-off crackle.
