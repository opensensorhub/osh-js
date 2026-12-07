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

// how long a stream may stay silent before the frame rate readout falls back to zero
export const FPS_IDLE_TIMEOUT_MS = 2000;

/**
 * The state every SDR view reads: the frequency plan, the dB window, the smoothed spectrum and
 * the receiver settings the datastream reports.
 *
 * It holds no DOM of its own. Splitting the display into separate views only works because they
 * share one of these: the waterfall has to colour its rows against the same dB window the
 * spectrum is drawn in, and the controls have to tune against the same frequency plan both are
 * drawn against. Were each view to keep its own copy they would drift apart within a frame.
 *
 * Views subscribe with on('frame'|'plan'|'settings'|'audio', fn).
 */
class SdrModel {
    /**
     * @param {Object} [properties={}] - the initial state
     * @param {Number} [properties.centerFrequency=98000000] - the center frequency (Hz)
     * @param {Number} [properties.sampleRate=2048000] - the sample rate / span (Hz)
     * @param {Boolean} [properties.autoDb=true] - track the dB floor and ceiling automatically
     * @param {Number} [properties.minDb=-100] - the dB floor
     * @param {Number} [properties.maxDb=-20] - the dB ceiling
     * @param {Number} [properties.averaging=2] - the frames of exponential smoothing, 1 disables it
     * @param {Number} [properties.peakHoldDecay=0.25] - the dB the peak hold decays per frame
     * @param {String} [properties.operatingMode='SPECTRUM_AUDIO'] - the receiver operating mode
     * @param {String} [properties.audioMode='OFF'] - the demodulation mode
     * @param {Number} [properties.gain=20.7] - the tuner gain (dB)
     * @param {Boolean} [properties.autoGain=true] - the auto gain state
     */
    constructor(properties = {}) {
        const props = properties;

        // display settings
        this.autoDb = isDefined(props.autoDb) ? props.autoDb : true;
        this.minDb = isDefined(props.minDb) ? props.minDb : -100;
        this.maxDb = isDefined(props.maxDb) ? props.maxDb : -20;
        this.averaging = isDefined(props.averaging) ? props.averaging : 2;
        this.peakHoldDecay = isDefined(props.peakHoldDecay) ? props.peakHoldDecay : 0.25;

        // frequency plan
        this.centerFrequencyHz = isDefined(props.centerFrequency) ? props.centerFrequency : 98000000;
        this.sampleRateHz = isDefined(props.sampleRate) ? props.sampleRate : 2048000;
        this.numBins = 0;
        // a datastream reporting a start and a stop frequency sweeps a band instead of being tuned
        // to a center frequency: the frequency plan then comes from those bounds
        this.hasStartStop = false;
        this.bandStartHz = undefined;
        this.bandStopHz = undefined;

        // receiver settings, as last reported or commanded
        this.operatingMode = isDefined(props.operatingMode) ? props.operatingMode : 'SPECTRUM_AUDIO';
        this.audioMode = isDefined(props.audioMode) ? props.audioMode : 'OFF';
        this.gain = isDefined(props.gain) ? props.gain : 20.7;
        this.autoGain = isDefined(props.autoGain) ? props.autoGain : true;
        this.isRecordingAudio = false;

        // stream state
        this.isLive = false;
        this.isPaused = false;
        this.fps = 0;
        this.frameCounter = 0;
        this.lastFpsTime = Date.now();
        // when the stream goes quiet the frame counter simply stops, so the last rate would stay
        // on screen forever. This is what the idle check measures the silence against
        this.lastFrameTime = 0;
        this.peakFrequencyMhz = '---';
        this.peakDb = '---';

        // tuning, which is the frequency the user asked for rather than the one being displayed
        this.tuneMhz = this.centerFrequencyHz / 1e6;
        this.tuneMhzIsDefault = true;

        // dsp buffers
        this.smoothedBins = null;
        this.peakHoldBins = null;

        this.listeners = {};
    }

    // ------------------------------------------------------------------ events

    /**
     * Subscribes to a model event: 'frame' for a new spectrum, 'plan' for a frequency plan
     * change, 'settings' for a receiver setting, 'tune' / 'tuneRequest' for the tuning.
     * @param {String} event - the event name
     * @param {Function} listener - the function called with the model
     * @return {Function} a function removing the subscription
     */
    on(event, listener) {
        if (!isDefined(this.listeners[event])) {
            this.listeners[event] = [];
        }
        this.listeners[event].push(listener);
        return () => {
            this.listeners[event] = this.listeners[event].filter(l => l !== listener);
        };
    }

    /**
     * @private
     */
    emit(event, payload) {
        const listeners = this.listeners[event];
        if (!isDefined(listeners)) {
            return;
        }
        for (let listener of listeners.slice()) {
            listener(this, payload);
        }
    }

    // ------------------------------------------------------------------ data

    /**
     * Folds one record, as the SdrLayer reports it, into the model.
     * @param {Object} props - the SdrLayer properties
     */
    update(props) {
        if (this.isPaused || !isDefined(props)) {
            return;
        }

        this.updateSettings(props);
        this.updatePlan(props);
        this.updateSpectrum(props);
    }

    /**
     * @private
     */
    updateSettings(props) {
        let changed = false;
        for (let key of ['operatingMode', 'audioMode']) {
            if (isDefined(props[key]) && props[key] !== this[key]) {
                this[key] = props[key];
                changed = true;
            }
        }
        if (isDefined(props.gain) && props.gain !== this.gain) {
            this.gain = props.gain;
            changed = true;
        }
        if (isDefined(props.autoGain) && props.autoGain !== this.autoGain) {
            this.autoGain = props.autoGain;
            changed = true;
        }
        if (isDefined(props.recordingAudio) && props.recordingAudio !== this.isRecordingAudio) {
            this.isRecordingAudio = props.recordingAudio;
            changed = true;
        }
        if (changed) {
            this.emit('settings', props);
        }
    }

    /**
     * @private
     */
    updatePlan(props) {
        // a start and a stop frequency describe a swept band (e.g. a wideband sweep) rather than a
        // receiver tuned to a center frequency: they then drive both the span and the center
        const bandStartHz = props.startFrequency;
        const bandStopHz = props.stopFrequency;
        this.hasStartStop = isDefined(bandStartHz) && isDefined(bandStopHz)
            && bandStartHz > 0 && bandStopHz > bandStartHz;

        if (this.hasStartStop) {
            this.bandStartHz = bandStartHz;
            this.bandStopHz = bandStopHz;
            const bandSpan = bandStopHz - bandStartHz;
            const bandCenter = (bandStartHz + bandStopHz) / 2.0;
            this.sampleRateHz = Math.round(bandSpan);
            this.centerFrequencyHz = Math.round(bandCenter);
            // only recenter the tuning when it still is the initial one or sits outside the band
            if (this.tuneMhzIsDefault || Math.abs(this.tuneMhz * 1e6 - bandCenter) > bandSpan / 2.0) {
                this.setTuneMhz(bandCenter / 1e6);
            }
        }

        // inside a swept band the reported center frequency is only kept when it falls in the band
        if (isDefined(props.centerFrequency)
            && (!this.hasStartStop
                || (props.centerFrequency > bandStartHz && props.centerFrequency < bandStopHz))) {
            this.setCenterFrequency(props.centerFrequency);
        }
        if (isDefined(props.sampleRate)) {
            this.sampleRateHz = props.sampleRate;
        }

        // the explicit frequency axis calibrates the span and the center when they are not reported
        const frequencyAxis = props.frequencyAxis;
        if (isDefined(frequencyAxis) && frequencyAxis.length >= 2) {
            const span = Math.abs(frequencyAxis[frequencyAxis.length - 1] - frequencyAxis[0]);
            if (span > 0 && !this.hasStartStop && !isDefined(props.sampleRate)) {
                this.sampleRateHz = Math.round(span);
            }
            if (!this.hasStartStop && !isDefined(props.centerFrequency)) {
                this.setCenterFrequency(
                    Math.round((frequencyAxis[0] + frequencyAxis[frequencyAxis.length - 1]) / 2.0));
            }
        }

        this.emit('plan', props);
    }

    /**
     * @private
     */
    updateSpectrum(props) {
        const bins = props.amplitude;
        if (!isDefined(bins) || bins.length === 0) {
            return;
        }

        const count = bins.length;
        this.numBins = count;
        this.isLive = true;
        this.frameCounter++;

        const now = Date.now();
        this.lastFrameTime = now;
        if (now - this.lastFpsTime >= 1000) {
            this.fps = this.frameCounter;
            this.frameCounter = 0;
            this.lastFpsTime = now;
        }

        if (this.smoothedBins === null || this.smoothedBins.length !== count) {
            this.smoothedBins = new Float32Array(count);
            this.peakHoldBins = new Float32Array(count);
            for (let i = 0; i < count; i++) {
                const value = Number(bins[i]) || -100.0;
                this.smoothedBins[i] = value;
                this.peakHoldBins[i] = value;
            }
        }

        // exponential smoothing and peak hold
        const alpha = 1.0 / Math.max(1, this.averaging);
        let maxPower = -999;
        let minPower = 999;
        let maxBinIndex = 0;

        for (let i = 0; i < count; i++) {
            const value = Number(bins[i]);
            const cleanValue = (isNaN(value) || !isFinite(value)) ? -100.0 : value;

            this.smoothedBins[i] = (1.0 - alpha) * this.smoothedBins[i] + alpha * cleanValue;

            if (cleanValue > this.peakHoldBins[i]) {
                this.peakHoldBins[i] = cleanValue;
            } else {
                this.peakHoldBins[i] -= this.peakHoldDecay;
            }

            if (cleanValue > maxPower) {
                maxPower = cleanValue;
                maxBinIndex = i;
            }
            if (cleanValue < minPower) {
                minPower = cleanValue;
            }
        }

        // peak frequency readout
        const startFrequencyHz = this.centerFrequencyHz - this.sampleRateHz / 2.0;
        const binWidthHz = this.sampleRateHz / count;
        this.peakFrequencyMhz = ((startFrequencyHz + maxBinIndex * binWidthHz) / 1e6).toFixed(3);
        this.peakDb = maxPower.toFixed(1);

        // auto dB floor/ceiling tracking
        if (this.autoDb && minPower < 500 && maxPower > -500 && minPower <= maxPower) {
            const targetMin = Math.max(-140, Math.min(-30, Math.floor(minPower - 6)));
            const targetMax = Math.max(targetMin + 15, Math.min(10, Math.ceil(maxPower + 10)));
            this.minDb = Math.round(0.85 * this.minDb + 0.15 * targetMin);
            this.maxDb = Math.round(0.85 * this.maxDb + 0.15 * targetMax);
            if (this.maxDb <= this.minDb) {
                this.maxDb = this.minDb + 20;
            }
        }

        this.emit('frame', this.smoothedBins);
    }

    // ------------------------------------------------------------------ frequency plan

    /**
     * Sets the current center frequency, and the tuning with it.
     * @param {Number} frequencyHz - the center frequency (Hz)
     */
    setCenterFrequency(frequencyHz) {
        this.centerFrequencyHz = frequencyHz;
        this.setTuneMhz(frequencyHz / 1e6);
    }

    /**
     * Sets the tuned frequency.
     * @param {Number} mhz - the tuned frequency (MHz)
     */
    setTuneMhz(mhz) {
        this.tuneMhz = parseFloat(mhz.toFixed(4));
        this.tuneMhzIsDefault = false;
        this.emit('tune', this.tuneMhz);
    }

    /**
     * @return {Number} the frequency (Hz) of the left edge of the display
     */
    getStartFrequencyHz() {
        return this.centerFrequencyHz - this.sampleRateHz / 2.0;
    }

    /**
     * Converts a horizontal position into the frequency it stands for.
     * @param {Number} ratio - the position across the span, from 0 to 1
     * @return {Number} the frequency (Hz)
     */
    frequencyAtRatio(ratio) {
        return this.getStartFrequencyHz() + ratio * this.sampleRateHz;
    }

    // ------------------------------------------------------------------ state

    /**
     * Pauses or resumes the display. A paused model folds no record in.
     * @param {Boolean} paused - whether to pause
     */
    setPaused(paused) {
        this.isPaused = paused;
        this.emit('settings', {});
    }

    /**
     * Drops the frame rate to zero once the stream has been silent, the counter being driven by
     * incoming records alone.
     * @return {Boolean} whether the rate changed
     */
    checkIdle() {
        const now = Date.now();
        if (this.fps !== 0 && now - this.lastFpsTime >= FPS_IDLE_TIMEOUT_MS
            && now - this.lastFrameTime > FPS_IDLE_TIMEOUT_MS) {
            this.fps = 0;
            return true;
        }
        return false;
    }

    /**
     * Clears everything a stream produced, keeping the settings it was configured with.
     */
    reset() {
        this.smoothedBins = null;
        this.peakHoldBins = null;
        this.isLive = false;
        this.fps = 0;
        this.frameCounter = 0;
        this.lastFrameTime = 0;
        this.numBins = 0;
        this.hasStartStop = false;
        this.peakFrequencyMhz = '---';
        this.peakDb = '---';
        this.emit('reset');
    }
}

export default SdrModel;
