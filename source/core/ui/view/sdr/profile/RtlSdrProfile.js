/***************************** BEGIN LICENSE BLOCK ***************************

 The contents of this file are subject to the Mozilla Public License, v. 2.0.
 If a copy of the MPL was not distributed with this file, You can obtain one
 at http://mozilla.org/MPL/2.0/.

 Software distributed under the License is distributed on an "AS IS" basis,
 WITHOUT WARRANTY OF ANY KIND, either express or implied. See the License
 for the specific language governing rights and limitations under the License.

 Copyright (C) 2026 Georobotix Inc. All Rights Reserved.

 ******************************* END LICENSE BLOCK ***************************/

import {isDefined} from "../../../../utils/Utils.js";
import ReceiverProfile from "./ReceiverProfile.js";

const DEFAULT_OPERATING_MODES = [
    {label: 'Spectrum / Audio', value: 'SPECTRUM_AUDIO'},
    {label: '1090 MHz ADS-B', value: 'ADSB_RECEIVER'},
    {label: '162 MHz AIS', value: 'AIS_RECEIVER'}
];

const DEFAULT_AUDIO_MODES = ['OFF', 'WFM', 'WFM_STEREO', 'NFM', 'AM', 'USB', 'LSB', 'CW'];

/**
 * An RTL-SDR style receiver: one flat set of parameters, all of them resent on every command.
 *
 * @extends ReceiverProfile
 */
class RtlSdrProfile extends ReceiverProfile {
    /**
     * @param {Object} [properties={}] - the profile properties
     * @param {Object[]} [properties.operatingModes] - the selectable operating modes
     * @param {String[]} [properties.audioModes] - the selectable demodulation modes
     * @param {Number} [properties.maxGain=49.6] - the highest gain (dB) offered by the slider
     */
    constructor(properties = {}) {
        super(properties);
        this.operatingModes = isDefined(properties.operatingModes) ?
            properties.operatingModes : DEFAULT_OPERATING_MODES;
        this.audioModes = isDefined(properties.audioModes) ?
            properties.audioModes : DEFAULT_AUDIO_MODES;
        this.maxGain = isDefined(properties.maxGain) ? properties.maxGain : 49.6;
    }

    get id() {
        return 'rtlsdr';
    }

    get label() {
        return 'RTL-SDR Receiver';
    }

    // ------------------------------------------------------------------ controls

    buildControls(container) {
        const ui = this.context.ui;
        ui.createElement('span', 'sdr-sublabel', container, 'RECEIVER:');

        this.operatingModeSelect = ui.createSelectField('Mode', this.operatingModes,
            this.model.operatingMode, container, (value) => this.setOperatingMode(value));

        this.autoGainButton = ui.createButton('Auto Gain', '', container,
            () => this.setAutoGain(!this.model.autoGain));

        this.gainField = ui.createElement('label', 'sdr-field sdr-field-inline', container);
        this.gainLabel = ui.createElement('span', 'sdr-field-label', this.gainField,
            this.model.gain + ' dB');
        this.gainSlider = ui.createElement('input', 'sdr-slider', this.gainField);
        this.gainSlider.setAttribute('type', 'range');
        this.gainSlider.setAttribute('min', '0');
        this.gainSlider.setAttribute('max', String(this.maxGain));
        this.gainSlider.setAttribute('step', '1');
        this.gainSlider.value = String(this.model.gain);
        this.gainSlider.addEventListener('input', () => {
            this.model.gain = Number(this.gainSlider.value);
            this.gainLabel.innerText = this.model.gain + ' dB';
        });
        this.gainSlider.addEventListener('change', () => this.setGain(this.model.gain));

        this.audioModeSelect = ui.createSelectField('Demod', this.audioModes,
            this.model.audioMode, container, (value) => this.setAudioMode(value));

        this.refresh();
    }

    refresh() {
        if (!isDefined(this.autoGainButton)) {
            return;
        }
        this.autoGainButton.classList.toggle('sdr-btn-active', this.model.autoGain);
        // the gain only means anything while the receiver is not setting it itself
        this.gainField.style.display = this.model.autoGain ? 'none' : 'inline-flex';
        if (document.activeElement !== this.gainSlider) {
            this.gainSlider.value = String(this.model.gain);
            this.gainLabel.innerText = this.model.gain + ' dB';
        }
        this.operatingModeSelect.value = this.model.operatingMode;
        this.audioModeSelect.value = this.model.audioMode;
    }

    // ------------------------------------------------------------------ verbs

    supportsAudioMode() {
        return true;
    }

    supportsGain() {
        return true;
    }

    supportsOperatingMode() {
        return true;
    }

    supportsRecording() {
        return true;
    }

    tune(frequencyMhz) {
        this.sendReceiverCommand({centerFreq: frequencyMhz}, `Tune to ${frequencyMhz} MHz`);
    }

    setGain(gain) {
        this.model.gain = gain;
        this.model.autoGain = false;
        this.refreshHost();
        this.sendReceiverCommand({gain: gain, autoGain: false}, `Set Gain ${gain} dB`);
    }

    setAutoGain(enabled) {
        this.model.autoGain = enabled;
        this.refreshHost();
        this.sendReceiverCommand({autoGain: enabled}, `Auto Gain ${enabled ? 'ON' : 'OFF'}`);
    }

    setAudioMode(mode) {
        this.model.audioMode = mode;
        this.refreshHost();
        this.sendReceiverCommand({audioMode: mode}, `Demod Mode ${mode}`);
    }

    setOperatingMode(mode) {
        this.model.operatingMode = mode;
        this.sendReceiverCommand({operatingMode: mode}, `Operating Mode ${mode}`);
    }

    setRecording(enabled) {
        this.sendReceiverCommand({recordAudio: enabled},
            enabled ? 'Start Audio Recording' : 'Stop Audio Recording');
    }

    /**
     * Picks the demodulation matching the tuned frequency when the receiver is not demodulating,
     * so that turning the audio on produces something.
     */
    prepareForListening() {
        if (this.model.audioMode !== 'OFF') {
            return;
        }
        const mhz = this.model.tuneMhz;
        let mode = 'NFM';
        if (mhz >= 88.0 && mhz <= 108.0) {
            mode = 'WFM';
        } else if (mhz >= 118.0 && mhz <= 137.0) {
            mode = 'AM';
        }
        this.setAudioMode(mode);
    }

    // ------------------------------------------------------------------ commands

    /**
     * Builds the full receiver parameters, the receiver expecting all of them on every command.
     * @param {Object} overrides - the parameters changed by the user
     * @return {Object} the receiver parameters
     */
    buildReceiverParameters(overrides) {
        const model = this.model;
        const currentMhz = isDefined(overrides.centerFreq) ?
            Number(overrides.centerFreq) : (model.tuneMhz || (model.centerFrequencyHz / 1e6) || 98.0);

        const autoGain = isDefined(overrides.autoGain) ? Boolean(overrides.autoGain) : model.autoGain;
        let gain = null;
        if (!autoGain) {
            gain = isDefined(overrides.gain) ? Number(overrides.gain) : Number(model.gain);
            if (isNaN(gain)) {
                gain = 20.7;
            }
        }

        const audioMode = isDefined(overrides.audioMode) ? overrides.audioMode : model.audioMode;

        return {
            operatingMode: isDefined(overrides.operatingMode) ? overrides.operatingMode : model.operatingMode,
            centerFreq: parseFloat(currentMhz.toFixed(4)),
            gain: gain,
            autoGain: autoGain,
            sampleRate: isDefined(overrides.sampleRate) ? Number(overrides.sampleRate) : model.sampleRateHz,
            agcMode: false,
            audioMode: String(audioMode),
            recordAudio: isDefined(overrides.recordAudio) ?
                Boolean(overrides.recordAudio) : model.isRecordingAudio
        };
    }

    /**
     * @private
     */
    sendReceiverCommand(overrides, label) {
        this.send(this.buildReceiverParameters(overrides), label);
    }
}

export default RtlSdrProfile;
