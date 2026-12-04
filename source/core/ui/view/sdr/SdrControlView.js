/***************************** BEGIN LICENSE BLOCK ***************************

 The contents of this file are subject to the Mozilla Public License, v. 2.0.
 If a copy of the MPL was not distributed with this file, You can obtain one
 at http://mozilla.org/MPL/2.0/.

 Software distributed under the License is distributed on an "AS IS" basis,
 WITHOUT WARRANTY OF ANY KIND, either express or implied. See the License
 for the specific language governing rights and limitations under the License.

 Copyright (C) 2026 Georobotix Inc. All Rights Reserved.

 ******************************* END LICENSE BLOCK ***************************/

import {isDefined} from "../../../utils/Utils.js";
import SdrComponentView from "./SdrComponentView.js";
import AudioView from "../audio/AudioView.js";
import AudioLevelCanvasVisualizer from "../audio/visualizer/level/AudioLevelCanvasVisualizer.js";
import {createReceiverProfile} from "./profile/ReceiverProfileRegistry.js";
import {randomUUID} from "../../../utils/Utils.js";

/**
 * Formats a frequency for the tuning input, which always shows kHz resolution.
 * @param {Number} mhz - the frequency (MHz)
 * @return {String} the formatted frequency
 */
export function formatFrequencyMhz(mhz) {
    if (isNaN(mhz) || mhz <= 0) {
        return '0.000';
    }
    return mhz.toFixed(3);
}

/**
 * Formats an elapsed duration as mm:ss.
 * @param {Number} seconds - the elapsed seconds
 * @return {String} the formatted duration
 */
export function formatDuration(seconds) {
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;
    return String(minutes).padStart(2, '0') + ':' + String(remainder).padStart(2, '0');
}

/**
 * Everything the user drives the display and the receiver with: the tuning, the display toggles,
 * the receiver controls and the audio.
 *
 * The receiver half is not written here. A ReceiverProfile builds its own controls into this
 * view's bar and carries out the verbs the generic controls call, which is what lets a new radio
 * be supported without this file changing.
 *
 * @example
 * import SdrControlView from 'osh-js/core/ui/view/sdr/SdrControlView.js';
 *
 * const controls = new SdrControlView({
 *     container: 'controls-container',
 *     layers: [spectrumLayer],
 *     receiverType: 'htl',
 *     controlStream: radioControl
 * });
 *
 * @extends SdrComponentView
 */
class SdrControlView extends SdrComponentView {
    /**
     * @param {Object} properties - the properties of the view
     * @param {String} properties.container - the div element to attach to
     * @param {Object[]} [properties.layers=[]] - the 'sdr' layers to read
     * @param {SdrModel} [properties.model] - the model to share with the other SDR views
     * @param {SdrStatusView} [properties.statusView] - the status view a profile hangs badges on
     * @param {String|ReceiverProfile} [properties.receiverType='rtlsdr'] - the receiver profile,
     * by registered id or ready made
     * @param {Object} [properties.controlStream] - a ConSys API ControlStream to command through
     * @param {Function} [properties.sendCommand] - function(payload, label) overriding how a
     * command is sent
     * @param {Function} [properties.buildCommand] - function(parameters) building the payload.
     * Defaults to parameters => ({parameters})
     * @param {Boolean} [properties.showDisplayControls=true] - display the tuning and display bar
     * @param {Boolean} [properties.showReceiverControls] - display the receiver bar. Defaults to
     * true when a 'controlStream', a 'sendCommand' or an 'audioLayers' is given
     * @param {Boolean} [properties.showAudioControls] - display the audio controls. Defaults to
     * true when an 'audioLayers' is given or the receiver can record
     * @param {Object[]} [properties.audioLayers=[]] - the 'audioData' layers carrying the
     * demodulated audio. They are played by an AudioView this view builds and keeps hidden,
     * the only thing on screen being the level meter it feeds
     * @param {String} [properties.audioCodec='pcm_s16le'] - the codec of the audio layers
     * @param {Number} [properties.volume=80] - the initial playback volume, from 0 to 100
     * @param {Number} [properties.squelch=-100] - the squelch threshold (dBFS)
     * @param {Function} [properties.onTune] - function(frequencyHz) called when the user tunes
     */
    constructor(properties) {
        super(properties);
        const props = isDefined(properties) ? properties : {};

        this.controlStream = props.controlStream;
        this.buildCommand = isDefined(props.buildCommand) ? props.buildCommand : (parameters => ({parameters}));
        this.showDisplayControls = isDefined(props.showDisplayControls) ? props.showDisplayControls : true;
        this.showReceiverControls = isDefined(props.showReceiverControls) ? props.showReceiverControls :
            (isDefined(props.controlStream) || isDefined(props.sendCommand) || (props.audioLayers || []).length > 0);

        // the tuning input is only overwritten by the datastream while the user is not typing in it
        this.isEditingTuneInput = false;
        this.isRecordingAudio = false;
        this.recordingDurationSec = 0;
        this.recordingTimerId = null;

        this.volume = isDefined(props.volume) ? props.volume : 80;
        this.squelch = isDefined(props.squelch) ? props.squelch : -100;
        this.isListening = false;
        // audio is only driven when there is an audio layer to drive it with
        this.audioLayers = isDefined(props.audioLayers) ? props.audioLayers : [];
        this.showAudioControls = isDefined(props.showAudioControls) ? props.showAudioControls :
            this.audioLayers.length > 0;

        this.profile = createReceiverProfile(
            isDefined(props.receiverType) ? props.receiverType : 'rtlsdr', props);
        this.profile.attach({
            model: this.model,
            ui: this.ui,
            send: (payload, label) => this.postCommand(payload, label),
            buildCommand: this.buildCommand,
            refresh: () => this.refreshToggles(),
            setBadge: (id, text, className) => {
                if (isDefined(props.statusView)) {
                    props.statusView.setBadge(id, text, className);
                }
            },
            getAudioSetting: (name) => (name === 'squelch' ? this.squelch : this.volume)
        });
        // a receiver that can record is worth the audio controls even with no audio stream wired
        if (!isDefined(props.showAudioControls) && this.profile.supportsRecording()) {
            this.showAudioControls = true;
        }

        this.buildDom();

        this.observe('plan', (model, props2) => {
            this.profile.onData(props2);
            this.refreshTuneInput();
        });
        this.observe('settings', () => this.refreshToggles());
        this.observe('tune', () => this.refreshTuneInput());
        // a click on the spectrum or the waterfall asks for a tune, which only this view can do
        this.observe('tuneRequest', (model, mhz) => this.tuneToMhz(mhz));

        this.refreshToggles();
    }

    // ------------------------------------------------------------------ DOM

    /**
     * @private
     */
    buildDom() {
        const root = this.elementDiv;
        const ui = this.ui;

        if (this.showDisplayControls) {
            const controlsBar = ui.createElement('div', 'sdr-controls-bar', root);
            const tuneGroup = ui.createGroup(controlsBar);

            const tuneField = ui.createElement('label', 'sdr-field', tuneGroup);
            ui.createElement('span', 'sdr-field-label', tuneField, 'Center (MHz)');
            this.tuneInput = ui.createElement('input', 'sdr-tune-input', tuneField);
            this.tuneInput.setAttribute('type', 'text');
            this.tuneInput.setAttribute('placeholder', '0000.000');
            this.tuneInput.value = formatFrequencyMhz(this.model.tuneMhz);
            this.tuneInput.addEventListener('focus', () => this.isEditingTuneInput = true);
            this.tuneInput.addEventListener('blur', () => this.applyTuneInput());
            this.tuneInput.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') {
                    this.applyTuneInput();
                }
            });

            ui.createButton('Tune', 'sdr-btn-primary', tuneGroup, () => this.applyTuneInput());

            const stepGroup = ui.createElement('div', 'sdr-btn-group', tuneGroup);
            ui.createButton('-1M', 'sdr-btn-xs', stepGroup, () => this.stepFrequency(-1.0), 'Down 1 MHz');
            ui.createButton('-100k', 'sdr-btn-xs', stepGroup, () => this.stepFrequency(-0.1), 'Down 100 kHz');
            ui.createButton('+100k', 'sdr-btn-xs', stepGroup, () => this.stepFrequency(0.1), 'Up 100 kHz');
            ui.createButton('+1M', 'sdr-btn-xs', stepGroup, () => this.stepFrequency(1.0), 'Up 1 MHz');

            const displayGroup = ui.createGroup(controlsBar);
            // a profile hangs whatever display level control it has here, next to the generic ones
            this.profile.buildDisplayControls(displayGroup);

            this.autoDbButton = ui.createButton('Auto dB', '', displayGroup, () => {
                this.model.autoDb = !this.model.autoDb;
                this.refreshToggles();
            }, 'Automatically scale dB floor and ceiling');

            this.pauseButton = ui.createButton('Pause', '', displayGroup, () => {
                this.model.setPaused(!this.model.isPaused);
                this.refreshToggles();
            });
        }

        // ---- the profile's own panel, below the bars
        this.profile.buildPanel(root);

        // ---- receiver controls
        if (this.showReceiverControls) {
            const receiverBar = ui.createElement('div', 'sdr-rx-controls', root);
            this.receiverBar = receiverBar;
            this.profile.buildControls(receiverBar);

            if (this.showAudioControls) {
                this.buildAudioControls(receiverBar);
            }
        }
    }

    /**
     * @private
     */
    buildAudioControls(container) {
        const ui = this.ui;

        this.listenButton = ui.createButton('Listen', '', container, () => this.toggleAudioListen(),
            'Play the demodulated audio in the browser');

        this.volumeField = ui.createElement('label', 'sdr-field sdr-field-inline', container);
        ui.createElement('span', 'sdr-field-label', this.volumeField, 'Vol');
        this.volumeSlider = ui.createElement('input', 'sdr-slider sdr-volume-slider', this.volumeField);
        this.volumeSlider.setAttribute('type', 'range');
        this.volumeSlider.setAttribute('min', '0');
        this.volumeSlider.setAttribute('max', '100');
        this.volumeSlider.setAttribute('step', '1');
        this.volumeSlider.value = String(this.volume);
        this.volumeSlider.addEventListener('input', () => this.setVolume(Number(this.volumeSlider.value)));
        // the sliders only reach the receiver on release, so dragging does not flood it
        this.volumeSlider.addEventListener('change', () => this.profile.onAudioSettingChanged());

        this.squelchSlider = ui.createSliderField('SQL', this.squelch, -120, 0, 1, 'dB', container,
            (value) => this.setSquelch(value));
        this.squelchSlider.addEventListener('change', () => this.profile.onAudioSettingChanged());

        if (this.profile.supportsRecording()) {
            this.recordButton = ui.createButton('Record', '', container, () => this.toggleAudioRecording(),
                'Record the demodulated audio on the receiver');
            this.recordingBadge = ui.createElement('span', 'sdr-chip sdr-chip-danger', container, '');
            this.recordingBadge.style.display = 'none';
        }

        // ---- the level meter, an AudioVisualizer drawing into its own row
        this.audioMeterRow = ui.createElement('div', 'sdr-audio-meter', this.elementDiv);
        ui.createElement('span', 'sdr-field-label', this.audioMeterRow, 'Audio Level');
        const meterHost = ui.createElement('div', 'sdr-audio-meter-canvas', this.audioMeterRow);
        meterHost.setAttribute('id', 'sdr-level-' + randomUUID());
        this.audioGateBadge = ui.createElement('span', 'sdr-chip sdr-chip-muted', this.audioMeterRow, 'SQUELCHED');
        this.audioMeterRow.style.display = this.audioLayers.length > 0 ? 'flex' : 'none';

        this.buildAudioView(meterHost.getAttribute('id'));
    }

    /**
     * Builds the AudioView playing the demodulated audio, with the level meter among its
     * visualizers. The audio is a stream of its own, so it travels through an AudioDataLayer and
     * is decoded and queued by the AudioView rather than by anything here.
     * @private
     */
    buildAudioView(meterContainerId) {
        this.levelVisualizer = new AudioLevelCanvasVisualizer({
            container: meterContainerId,
            squelch: this.squelch,
            css: 'sdr-level-canvas',
            onLevel: (levelDb, gateOpen) => this.onAudioLevel(levelDb, gateOpen)
        });

        if (this.audioLayers.length === 0) {
            return;
        }

        // the AudioView draws nothing of its own, so it lives in a container of its own that is
        // never shown: the only thing on screen is the meter it feeds
        const audioHost = this.ui.createElement('div', 'sdr-audio-host', this.elementDiv);
        audioHost.setAttribute('id', 'sdr-audio-' + randomUUID());
        audioHost.style.display = 'none';

        this.audioView = new AudioView({
            container: audioHost.getAttribute('id'),
            layers: this.audioLayers,
            codec: isDefined(this.properties.audioCodec) ? this.properties.audioCodec : 'pcm_s16le',
            // the audio starts muted: it only plays once the user asks to listen
            gain: 0,
            playSound: true,
            visualizers: [this.levelVisualizer]
        });
    }

    // ------------------------------------------------------------------ refresh

    /**
     * Syncs every control to the model and the profile.
     */
    refreshToggles() {
        if (isDefined(this.autoDbButton)) {
            this.autoDbButton.classList.toggle('sdr-btn-active', this.model.autoDb);
            this.pauseButton.innerText = this.model.isPaused ? 'Resume' : 'Pause';
            this.pauseButton.classList.toggle('sdr-btn-warning', this.model.isPaused);
        }
        if (isDefined(this.listenButton)) {
            this.listenButton.innerText = this.isListening ? 'Listening' : 'Listen';
            this.listenButton.classList.toggle('sdr-btn-success', this.isListening);
            this.volumeField.style.display = this.isListening ? 'inline-flex' : 'none';
        }
        if (isDefined(this.recordButton)) {
            this.recordButton.innerText = this.isRecordingAudio ? 'Stop Rec' : 'Record';
            this.recordButton.classList.toggle('sdr-btn-danger', this.isRecordingAudio);
            this.recordingBadge.style.display = this.isRecordingAudio ? 'inline-block' : 'none';
            this.recordingBadge.innerText = '● REC ' + formatDuration(this.recordingDurationSec);
        }
        this.profile.refresh();
    }

    /**
     * @private
     */
    refreshTuneInput() {
        if (isDefined(this.tuneInput) && !this.isEditingTuneInput) {
            this.tuneInput.value = formatFrequencyMhz(this.model.tuneMhz);
        }
    }

    /**
     * Called by the level visualizer as it measures each decoded frame. The meter draws itself;
     * what is left here is the gate badge and the squelch, which has to act on the playback.
     * @private
     * @param {Number} levelDb - the level measured (dBFS)
     * @param {Boolean} gateOpen - whether it passes the squelch
     */
    onAudioLevel(levelDb, gateOpen) {
        if (isDefined(this.audioGateBadge)) {
            const text = gateOpen ? 'GATE OPEN' : 'SQUELCHED';
            if (text !== this.gateBadgeText) {
                this.audioGateBadge.innerText = text;
                this.audioGateBadge.setAttribute('class',
                    'sdr-chip ' + (gateOpen ? 'sdr-chip-success' : 'sdr-chip-muted'));
                this.gateBadgeText = text;
            }
        }
        this.applyGain();
    }

    /**
     * Sets the AudioView gain from the listening state, the volume and the squelch together.
     *
     * The squelch is applied here rather than by dropping frames because the level is measured
     * off the decoded buffer, before the gain: muting cannot starve the meter that decides when
     * to unmute, and the gate opens again as soon as the audio comes back.
     * @private
     */
    applyGain() {
        if (!isDefined(this.audioView)) {
            return;
        }
        const squelched = isDefined(this.levelVisualizer) && !this.levelVisualizer.isGateOpen();
        const gain = (this.isListening && !squelched) ? Math.max(0, Math.min(1, this.volume / 100.0)) : 0;
        this.audioView.setGain(gain);
    }

    /**
     * Sets the playback volume.
     * @param {Number} volume - the volume, from 0 to 100
     */
    setVolume(volume) {
        this.volume = volume;
        this.applyGain();
    }

    /**
     * Sets the squelch threshold the level meter marks and gates against.
     * @param {Number} squelch - the threshold (dBFS)
     */
    setSquelch(squelch) {
        this.squelch = squelch;
        if (isDefined(this.levelVisualizer)) {
            this.levelVisualizer.setSquelch(squelch);
        }
        this.applyGain();
    }

    // ------------------------------------------------------------------ tuning

    /**
     * Tunes the receiver to the given center frequency.
     * @param {Number} targetMhz - the center frequency (MHz)
     */
    tuneToMhz(targetMhz) {
        const value = typeof targetMhz === 'number' ? targetMhz : parseFloat(String(targetMhz));
        if (isNaN(value) || value <= 0) {
            return;
        }

        this.model.setTuneMhz(value);
        // a swept band keeps its own center, the tuning only moving the marker inside it
        if (!this.model.hasStartStop) {
            this.model.centerFrequencyHz = Math.round(value * 1e6);
        }

        this.profile.tune(value);

        if (isDefined(this.properties.onTune)) {
            this.properties.onTune(Math.round(value * 1e6));
        }
    }

    /**
     * Steps the center frequency.
     * @param {Number} deltaMhz - the frequency step (MHz)
     */
    stepFrequency(deltaMhz) {
        this.tuneToMhz(parseFloat((this.model.tuneMhz + deltaMhz).toFixed(4)));
    }

    /**
     * Tunes to the frequency typed in the tuning input, then puts it back under the control of
     * the datastream.
     * @private
     */
    applyTuneInput() {
        const value = parseFloat(this.tuneInput.value);
        this.isEditingTuneInput = false;
        if (!isNaN(value) && value > 0) {
            this.tuneToMhz(value);
        }
        this.tuneInput.value = formatFrequencyMhz(this.model.tuneMhz);
    }

    // ------------------------------------------------------------------ audio

    /**
     * Turns the audio playback on or off. Turning it on lets the profile point its demodulator
     * at something sensible first.
     */
    toggleAudioListen() {
        this.isListening = !this.isListening;
        this.applyGain();
        // the browsers only let an audio context run after a user gesture, and this is one
        if (this.isListening && isDefined(this.audioView) && isDefined(this.audioView.audioCtx)
            && this.audioView.audioCtx.state === 'suspended') {
            this.audioView.audioCtx.resume();
        }
        this.refreshToggles();
        if (this.isListening) {
            this.profile.prepareForListening();
        }
    }

    /**
     * Starts or stops the audio recording. Receivers that report nothing back have their elapsed
     * time counted here.
     */
    toggleAudioRecording() {
        this.isRecordingAudio = !this.isRecordingAudio;
        this.profile.setRecording(this.isRecordingAudio);
        if (this.isRecordingAudio) {
            this.startRecordingTimer();
        } else {
            this.stopRecordingTimer();
        }
        this.refreshToggles();
    }

    /**
     * @private
     */
    startRecordingTimer() {
        this.stopRecordingTimer();
        this.recordingDurationSec = 0;
        this.recordingTimerId = setInterval(() => {
            this.recordingDurationSec++;
            this.refreshToggles();
        }, 1000);
    }

    /**
     * @private
     */
    stopRecordingTimer() {
        if (this.recordingTimerId !== null) {
            clearInterval(this.recordingTimerId);
            this.recordingTimerId = null;
        }
    }

    // ------------------------------------------------------------------ commands

    /**
     * Posts a command, however this view was told to.
     * @private
     */
    postCommand(payload, label) {
        if (isDefined(this.properties.sendCommand)) {
            this.properties.sendCommand(payload, label);
        } else if (isDefined(this.controlStream)) {
            this.controlStream.postCommand(JSON.stringify(payload));
        }
    }

    // ------------------------------------------------------------------ lifecycle

    reset() {
        super.reset();
        if (isDefined(this.levelVisualizer)) {
            this.levelVisualizer.reset();
        }
        this.refreshToggles();
    }

    destroy() {
        this.stopRecordingTimer();
        if (isDefined(this.audioView)) {
            this.audioView.destroy();
        }
        this.profile.destroy();
        super.destroy();
    }
}

export default SdrControlView;
