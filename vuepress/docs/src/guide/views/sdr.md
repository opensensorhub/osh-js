# SDR

The SdrView displays the RF spectrum of a Software Defined Radio as two stacked canvases. It is
an assembly of four views sharing one model, each of which can also be used on its own:

| View | Shows |
| --- | --- |
| [SdrSpectrumView](#spectrum-waterfall-and-controls-apart) | the spectrum analyzer canvas |
| [SdrWaterfallView](#spectrum-waterfall-and-controls-apart) | the waterfall spectrogram canvas |
| [SdrControlView](#spectrum-waterfall-and-controls-apart) | the tuning, display, receiver and audio controls |
| [SdrStatusView](#spectrum-waterfall-and-controls-apart) | the stream state, frequency plan, peak and frame rate |

Receiver specifics live behind a [profile](#receiver-profiles) rather than in any of the views.

## Together

The SdrView stacks all four in one container:

- a **spectrum analyzer** (amplitude vs frequency) with a dBFS grid, a frequency grid and axis, the
  center frequency marker, the tuned frequency marker, a peak hold trace and a hover crosshair,
- a **waterfall spectrogram** (history vs frequency) scrolling one row per spectrum frame.

The frequency axis is drawn in its own band at the bottom of the spectrum canvas, the ticks carrying
the frequency in MHz and the axis label the unit. The tuned frequency is marked in rose whenever it
sits inside the displayed span but away from its center, which is what happens over a swept band.

The view handles the whole signal display chain: exponential averaging, peak hold with decay,
automatic dB floor/ceiling tracking, frame rate measurement and a 256 entry color palette.

<DocumentationLoad path="/guide/api/SdrView.html"/>

## Supported layers

Every one of these views supports type layers:
- sdr

## Spectrum, waterfall and controls apart

Build the views yourself when they belong in different places on the page, or when only some of
them are wanted. They have the same properties the SdrView passes down, plus a ***height*** each
for the two canvases.

What ties them together is the **SdrModel**: the frequency plan, the dB window, the smoothed
spectrum and the receiver settings. Hand the same one to several views and they stay in step —
the waterfall colours its rows against the dB window the spectrum is drawn in, and a click on
either canvas tunes through whichever control view shares that model. Give them none and each
builds its own, which is what makes a lone spectrum canvas work.

A view handed a model registers no layer: whoever owns the model feeds it, so a record is folded
in once however many views are watching.

```javascript
// one view owns the layer and feeds the model, the rest read it
const status = new SdrStatusView({container: 'status', layers: [spectrumLayer]});
const model = status.model;

new SdrControlView({container: 'controls', model, controlStream: receiverControl});
new SdrSpectrumView({container: 'spectrum', model, height: 300});
new SdrWaterfallView({container: 'waterfall', model, height: 120, colorPalette: 'viridis'});
```

A single canvas with nothing else needs no model of its own:

```javascript
new SdrSpectrumView({container: 'spectrum', layers: [spectrumLayer], showHeader: false});
```

## Receiver control

When a ConSys API ***controlStream*** (or a custom ***sendCommand*** function) is given, the view also
renders the receiver control bar and enables the interactive tuning:

- type a center frequency in MHz and press Enter or hit *Tune*,
- step the center frequency by ±100 kHz / ±1 MHz,
- click anywhere on the spectrum or on the waterfall to tune to that frequency,
- pick the operating mode, toggle the auto gain, set the tuner gain and pick the demodulation mode,
- start and stop the audio recording on the receiver.

Every command carries the full receiver parameter set, since the receiver expects all of them on each
command:

```json
{
  "parameters": {
    "operatingMode": "SPECTRUM_AUDIO",
    "centerFreq": 98.5,
    "gain": null,
    "autoGain": true,
    "sampleRate": 2048000,
    "agcMode": false,
    "audioMode": "WFM",
    "recordAudio": false
  }
}
```

The payload wrapper can be changed with the ***buildCommand*** property if your control stream expects
another shape, e.g. `buildCommand: parameters => ({params: {RECEIVER: parameters}})`.

The tuning input is only overwritten by the incoming observations while the user is not typing in it,
so the field does not fight the datastream. It is applied on Enter, on *Tune* or when it loses the
focus.

## Audio

The SDR views play no audio themselves. Demodulated audio is a stream like any other audio in osh-js:
it travels through an **AudioDataLayer** into an **AudioView**, which decodes it and queues it against
a clock. Hand the layers to ***audioLayers*** and the control view builds that AudioView, keeps it
hidden, and drives it from the listening controls — a *Listen* toggle, a volume slider, a squelch
slider and a *Record* button.

```javascript
import AudioDataLayer from 'osh-js/core/ui/layer/AudioDataLayer.js';

new SdrView({
    // ...
    audioLayers: [new AudioDataLayer({
        dataSourceId: audioDataSource.id,
        getFrameData:  (rec) => rec.result.audioData,
        getSampleRate: (rec) => rec.result.sampleRate,
        getChannels:   (rec) => rec.result.channels,
        getTimestamp:  (rec) => new Date(rec.phenomenonTime).getTime()
    })],
    audioCodec: 'pcm_s16le',
    volume: 80,
    squelch: -100
});
```

### Decoding

Demodulated audio is uncompressed, so it is decoded by **PcmDecoder**, which sits beside `FfmpegAudio`
and `WebCodecApi` and answers to the same contract. It reads signed 16 bits PCM, mono or interleaved
stereo, de-interleaving the channels into the AudioBuffer. The payload is accepted as a typed array, an
ArrayBuffer, an array of bytes or a base64 string, and `pcm_s16be` selects the big endian flavour.
An already linear `Float32Array` passes through untouched.

The decoder is chosen from the codec: any of `pcm_s16le`, `pcm_s16be`, `pcm_s16`, `s16le`, `s16be`,
`pcm` or `raw` picks it, anything else goes to the existing decoders. Give the channel count through
***getChannels*** — an interleaved frame cannot be split without it, and a stereo frame read as mono
plays at half speed.

### Level meter and squelch

The meter is **AudioLevelCanvasVisualizer**, an `AudioVisualizer` like the waveform and spectrogram
ones, so it can be used with any AudioView:

```javascript
new AudioView({
    container: 'audio',
    codec: 'pcm_s16le',
    layers: [audioLayer],
    visualizers: [new AudioLevelCanvasVisualizer({container: 'meter', squelch: -100})]
});
```

It measures the **decoded buffer** rather than an analyser node. An analyser sits after the gain in the
AudioView graph, so a meter reading one would fall with the volume and collapse to silence the moment
anything muted it — useless for driving a squelch, which has to know how loud the signal is regardless
of how loud it is being played.

The receivers squelch in hardware, so the control view only gates the playback itself once ***squelch***
is raised past -95 dBFS. Left at its default of -100 it measures without gating, and nothing the
receiver passed is cut. Gating is applied to the gain rather than by dropping frames, which keeps the
meter fed and lets the gate reopen as soon as the audio returns.

## Receiver profiles

None of the views knows anything about a particular radio. Everything one receiver does
differently from another — the shape of its commands, the controls it offers, how tuning, gain,
demodulation and recording reach it — lives in a **ReceiverProfile**, picked with
***receiverType***:

| id | Receiver |
| --- | --- |
| `rtlsdr` | an RTL-SDR style receiver, the default: one flat parameter set resent on every command |
| `htl` | an [HTL radio](#htl-radio): one nested command choice at a time, with its own control panel |

Supporting a new radio means writing a profile, not touching a view. Override only the verbs it
answers to; a `supportsX()` returning false tells the control view to leave that generic control
out. Register it under an id and point ***receiverType*** at it:

```javascript
import ReceiverProfile from 'osh-js/core/ui/view/sdr/profile/ReceiverProfile.js';
import {registerReceiverProfile} from 'osh-js/core/ui/view/sdr/profile/ReceiverProfileRegistry.js';

class MyRadioProfile extends ReceiverProfile {
    get id() { return 'myradio'; }

    // the verbs the generic controls call
    tune(frequencyMhz) { this.send({tuneHz: frequencyMhz * 1e6}, `Tune to ${frequencyMhz} MHz`); }
    supportsRecording() { return true; }
    setRecording(enabled) { this.send({record: enabled}, 'Record'); }

    // controls of its own, built into the receiver bar
    buildControls(container) {
        this.context.ui.createButton('Calibrate', '', container, () => this.send({calibrate: {}}, 'Calibrate'));
    }
}

registerReceiverProfile('myradio', (props) => new MyRadioProfile(props));

new SdrView({container: 'sdr-container', layers: [spectrumLayer], receiverType: 'myradio', ...});
```

A profile can also claim a status badge (***getStatusBadges***), hang a panel of its own below
the control bars (***buildPanel***), fold records into state it keeps (***onData***), and point
its demodulator somewhere sensible before the audio starts (***prepareForListening***). An
unrecognised ***receiverType*** falls back to the generic profile and logs which ids are known,
so a misspelling costs the receiver controls rather than the display.

## HTL radio

Setting ***receiverType*** to `htl` switches the view to the HTL radio command set. The HTL radio takes
one command choice at a time, so each command nests its parameters under the name of the choice rather
than sending the flat receiver parameters:

```json
{
  "parameters": {
    "controlScout": {
      "scoutId": 0,
      "centerFrequency": 145000000,
      "demodMode": "FM",
      "squelch": -100,
      "volume": 75
    }
  }
}
```

Mind the units: every HTL command takes frequencies in Hz except ***configureSpectrum***, whose
`startFrequency` and `stopFrequency` are MHz. The radio rejects the sweep outright when they are sent
in Hz.

The receiver bar is then replaced by the HTL control panel, opened with the *HTL Controls* button:

- the **spectrum scanner**: the swept band, the FFT bin count and the update rate (`configureSpectrum`).
  The start and stop inputs keep following the band the radio actually reports, so they stay honest
  after it clamps a requested sweep, and are only left alone while they are being edited,
- the **signal scout and its audio**: the scout, its frequency, its demodulation, the squelch, the
  volume, the listening toggle, the recording toggle (`controlScout`, `startAudioRecording`,
  `stopAudioRecording`) and a live audio level meter. These settings travel together in one
  `controlScout`, so each control applies as soon as it is changed, the sliders on release,
- the **10 GbE DDC tuner and collector**: tuner, tuning mode, Tx/Rx, AGC, preamp, IQ slot, bandwidth
  (`configureTuner`, `startCollector`, `stopCollector`, `halt`),
- the **unit actions**: `refreshStatus`, `startService`, `resetUnit` and `rebootUnit`.

***connectionMode*** states which connection the radio is reachable over and gates the panel
accordingly: `1GbE` offers the sweep and the scouts, `10GbE` the DDC tuner and the collectors, `BOTH`
all of them. It defaults to `UNKNOWN`, which leaves the 1 GbE controls enabled and settles on `1GbE` as
soon as a swept band is observed. It can also be set at runtime with `setConnectionMode(mode)`.

Tuning follows the same split: over 10 GbE the tuning controls drive the DDC tuner, otherwise they
drive the signal scout inside the swept band. Pointing the scout anywhere in the FM broadcast band
(88 - 108 MHz) also switches it to `FM`, that being the only demodulation that makes sense there; any
other band keeps whatever was picked. Turning the audio on pulls a scout that sits outside the swept
band back inside it first, since a scout can only demodulate what the radio is sweeping.

```javascript
new SdrView({
    container: 'sdr-container',
    layers: [spectrumLayer],
    receiverType: 'htl',
    connectionMode: 'BOTH',
    controlStream: radioControl,
    squelch: -100,
    volume: 75
});
```

## Swept bands

When the layer reports a ***startFrequency*** and a ***stopFrequency***, the display spans that band
instead of being centered on the tuned frequency: the span and the center come from the bounds, and
tuning moves the rose marker inside the band rather than recentering the display.

## Palettes

The ***colorPalette*** property selects the waterfall palette: `heat` (default, navy → blue → cyan →
green → yellow → orange → red → white), `viridis`, `jet` or `cool`. It can also be changed at runtime
with `setColorPalette(scheme)`.

## Example

<<< @/../../showcase/examples/sdr/sdr.js

<hr class="demo-hr"/>
<br/><br/>

<Example path="/showcase/sdr.html" style="border:none;width:100%;height: 620px" />
