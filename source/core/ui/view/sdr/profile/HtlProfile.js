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

const DEFAULT_HTL_DEMOD_MODES = ['FM', 'WFM', 'AM', 'USB', 'LSB', 'CW'];

const CONNECTION_MODE_LABELS = {
    '1GbE': 'HTL 1 GbE',
    '10GbE': 'HTL 10 GbE',
    'BOTH': 'HTL Dual 1/10 GbE',
    'UNKNOWN': 'HTL SDR'
};

const CONNECTION_MODE_CLASSES = {
    '1GbE': 'sdr-chip-success',
    '10GbE': 'sdr-chip-purple',
    'BOTH': 'sdr-chip-cyan',
    'UNKNOWN': 'sdr-chip-muted'
};

/**
 * An HTL radio. It takes one command choice at a time, so each command nests its parameters
 * under the name of the choice rather than sending a flat parameter set, and it offers a far
 * wider control surface than a tuned receiver: a swept spectrum scanner, signal scouts that
 * demodulate inside the sweep, and a 10 GbE DDC with tuners and collectors.
 *
 * Which half of that is available depends on how the radio is reached, which the connection mode
 * states: 1 GbE carries the sweep and the scouts, 10 GbE the DDC.
 *
 * @extends ReceiverProfile
 */
class HtlProfile extends ReceiverProfile {
    /**
     * @param {Object} [properties={}] - the profile properties
     * @param {String} [properties.connectionMode='UNKNOWN'] - '1GbE', '10GbE', 'BOTH' or 'UNKNOWN'
     * @param {Boolean} [properties.showHtlControls=false] - open the control panel on startup
     * @param {String[]} [properties.htlDemodModes] - the selectable scout demodulation modes
     * @param {Number} [properties.htlStartFrequency=130000000] - the initial sweep start (Hz)
     * @param {Number} [properties.htlStopFrequency=170000000] - the initial sweep stop (Hz)
     * @param {Number} [properties.htlNumPoints=1024] - the initial sweep FFT bin count
     * @param {Number} [properties.htlUpdateRate=10] - the initial sweep update rate (Hz)
     * @param {Number} [properties.htlScoutId=0] - the scout the tuning controls drive
     * @param {Number} [properties.htlScoutFrequency=145000000] - the initial scout frequency (Hz)
     * @param {Number} [properties.htlTunerId=0] - the DDC tuner the tuning controls drive
     * @param {Number} [properties.htlTunerFrequency=150000000] - the initial tuner frequency (Hz)
     */
    constructor(properties = {}) {
        super(properties);
        const props = properties;

        this.connectionMode = isDefined(props.connectionMode) ? props.connectionMode : 'UNKNOWN';
        this.showPanel = isDefined(props.showHtlControls) ? props.showHtlControls : false;
        this.demodModes = isDefined(props.htlDemodModes) ? props.htlDemodModes : DEFAULT_HTL_DEMOD_MODES;

        // 1 GbE spectrum scanner
        this.startFrequencyHz = isDefined(props.htlStartFrequency) ? props.htlStartFrequency : 130000000;
        this.stopFrequencyHz = isDefined(props.htlStopFrequency) ? props.htlStopFrequency : 170000000;
        this.numPoints = isDefined(props.htlNumPoints) ? props.htlNumPoints : 1024;
        this.updateRate = isDefined(props.htlUpdateRate) ? props.htlUpdateRate : 10;
        // while the user is typing in the sweep inputs the datastream no longer overwrites them
        this.isEditingSweep = false;

        // 1 GbE signal scout
        this.scoutId = isDefined(props.htlScoutId) ? props.htlScoutId : 0;
        this.scoutFrequencyHz = isDefined(props.htlScoutFrequency) ? props.htlScoutFrequency : 145000000;
        this.demodMode = this.demodModes[0];

        // 10 GbE DDC tuner and collector
        this.tunerId = isDefined(props.htlTunerId) ? props.htlTunerId : 0;
        this.tunerFrequencyHz = isDefined(props.htlTunerFrequency) ? props.htlTunerFrequency : 150000000;
        this.tunerMode = 'AutoTune';
        this.txRxMode = 'Rx';
        this.tunerAgc = true;
        this.tunerAttenuation = 0;
        this.tunerTxPower = 0;
        this.tunerPreamp = false;
        this.tunerDropResources = false;
        this.collectorSlot = 'iq0';
        this.collectorTunerId = -1;
        this.collectorFrequencyHz = 150000000;
        this.collectorBandwidthHz = 2000000;
        this.collectorSampleRate = 0;
        this.collectorSnapshotSamples = 0;
        this.collectorAgc = true;
        this.collectorAttenuation = 0;
        this.collectorPreamp = false;
        this.collectorTriggerType = 'None';
        this.collectorId = -1;
        this.haltType = 'All';
        this.serviceName = 'DDC';
    }

    get id() {
        return 'htl';
    }

    get label() {
        return this.connectionModeLabel();
    }

    // ------------------------------------------------------------------ connection

    /**
     * @return {Boolean} whether the connection offers the sweep and the signal scouts
     */
    is1GbeCapable() {
        return this.connectionMode === '1GbE' || this.connectionMode === 'BOTH'
            || this.connectionMode === 'UNKNOWN';
    }

    /**
     * @return {Boolean} whether the connection offers the DDC tuners and collectors
     */
    is10GbeCapable() {
        return this.connectionMode === '10GbE' || this.connectionMode === 'BOTH';
    }

    /**
     * @return {String} the human readable label of the current connection
     */
    connectionModeLabel() {
        const label = CONNECTION_MODE_LABELS[this.connectionMode];
        return isDefined(label) ? label : CONNECTION_MODE_LABELS.UNKNOWN;
    }

    /**
     * @private
     */
    connectionModeClass() {
        const className = CONNECTION_MODE_CLASSES[this.connectionMode];
        return isDefined(className) ? className : CONNECTION_MODE_CLASSES.UNKNOWN;
    }

    /**
     * Sets the connection, which gates the controls the panel offers.
     * @param {String} mode - '1GbE', '10GbE', 'BOTH' or 'UNKNOWN'
     */
    setConnectionMode(mode) {
        if (this.connectionMode === mode) {
            return;
        }
        this.connectionMode = mode;
        this.refresh();
        this.refreshHost();
    }

    getStatusBadges() {
        return [{id: 'htlConnection', className: this.connectionModeClass(),
            text: this.connectionModeLabel()}];
    }

    // ------------------------------------------------------------------ controls

    buildDisplayControls(container) {
        const ui = this.context.ui;
        this.panelToggle = ui.createButton('HTL Controls', '', container, () => {
            this.showPanel = !this.showPanel;
            this.refresh();
        }, 'Toggle the HTL radio control panel');
    }

    buildPanel(container) {
        const ui = this.context.ui;
        const panel = ui.createElement('div', 'sdr-htl-panel', container);
        this.panel = panel;

        // ---- panel header and unit actions
        const panelHeader = ui.createElement('div', 'sdr-htl-header', panel);
        const titleGroup = ui.createGroup(panelHeader);
        ui.createElement('span', 'sdr-htl-title', titleGroup, 'HTL RADIO CONTROLS');
        this.modeBadge = ui.createElement('span', 'sdr-chip ' + this.connectionModeClass(),
            titleGroup, this.connectionModeLabel());

        const actionGroup = ui.createGroup(panelHeader);
        ui.createButton('Refresh Status', 'sdr-btn-xs', actionGroup, () => this.refreshStatus(),
            'Publish the latest core unit status');
        ui.createButton('Reset Unit', 'sdr-btn-xs sdr-btn-warning', actionGroup, () => this.resetUnit(),
            'Reset the tuners and the collectors to their factory defaults');
        ui.createButton('Reboot Radio', 'sdr-btn-xs sdr-btn-danger', actionGroup, () => this.rebootUnit(),
            'Reboot the HTL radio unit');

        // ---- 1 GbE spectrum sweep
        this.sweepSection = ui.createElement('div', 'sdr-htl-section', panel);
        const sweepHeader = ui.createElement('div', 'sdr-htl-section-header', this.sweepSection);
        ui.createElement('span', 'sdr-htl-section-title', sweepHeader, 'SPECTRUM SCANNER CONFIGURATION');
        this.sweepNotice = ui.createElement('span', 'sdr-htl-notice', sweepHeader,
            '(Requires a 1 GbE connection)');

        const sweepRow = ui.createGroup(this.sweepSection);
        this.startInput = ui.createNumberField('Start (MHz)', this.startFrequencyHz / 1e6, 1, sweepRow,
            (value) => this.startFrequencyHz = value * 1e6, '110px');
        this.stopInput = ui.createNumberField('Stop (MHz)', this.stopFrequencyHz / 1e6, 1, sweepRow,
            (value) => this.stopFrequencyHz = value * 1e6, '110px');
        // hold both inputs against the datastream for as long as the user is editing either
        for (let input of [this.startInput, this.stopInput]) {
            input.addEventListener('focus', () => this.isEditingSweep = true);
            input.addEventListener('input', () => this.isEditingSweep = true);
        }
        ui.createSelectField('FFT Bins', [512, 1024, 2048, 4096, 8192], this.numPoints, sweepRow,
            (value) => this.numPoints = Number(value));
        ui.createSelectField('Rate (Hz)', [1, 2, 5, 10, 15, 20, 25, 30], this.updateRate, sweepRow,
            (value) => this.updateRate = Number(value));
        ui.createButton('Apply Sweep', 'sdr-btn-primary', sweepRow, () => this.applySpectrumConfig());

        // ---- 1 GbE signal scout and demodulated audio
        this.scoutSection = ui.createElement('div', 'sdr-htl-section', panel);
        const scoutHeader = ui.createElement('div', 'sdr-htl-section-header', this.scoutSection);
        const scoutTitleGroup = ui.createGroup(scoutHeader);
        ui.createElement('span', 'sdr-htl-section-title', scoutTitleGroup,
            'SIGNAL SCOUT & AUDIO DEMODULATION');
        this.scoutNotice = ui.createElement('span', 'sdr-htl-notice', scoutHeader,
            '(Requires a 1 GbE connection)');

        // the scout settings travel together in one controlScout command, so every control here
        // applies immediately rather than waiting for 'Apply Scout'
        const scoutRow = ui.createGroup(this.scoutSection);
        ui.createSelectField('Scout ID', [0, 1, 2, 3], this.scoutId, scoutRow,
            (value) => this.scoutId = Number(value));
        this.scoutInput = ui.createNumberField('Scout Freq (MHz)', this.scoutFrequencyHz / 1e6, 0.025,
            scoutRow, (value) => {
                this.scoutFrequencyHz = value * 1e6;
                this.selectDemodForFrequency(value);
                this.applyScout();
            }, '120px');
        ui.createButton('Set Peak', 'sdr-btn-xs', scoutRow, () => this.setScoutToPeak(),
            'Set the scout frequency to the detected peak frequency');
        this.demodSelect = ui.createSelectField('Demod', this.demodModes, this.demodMode, scoutRow,
            (value) => {
                this.demodMode = value;
                this.applyScout();
            });
        ui.createButton('Apply Scout', 'sdr-btn-primary', scoutRow, () => this.applyScout());

        // ---- 10 GbE DDC tuner and collector
        this.ddcSection = ui.createElement('div', 'sdr-htl-section', panel);
        const ddcHeader = ui.createElement('div', 'sdr-htl-section-header', this.ddcSection);
        ui.createElement('span', 'sdr-htl-section-title', ddcHeader,
            '10 GbE DDC TUNER & COLLECTOR TASKING');
        this.ddcNotice = ui.createElement('span', 'sdr-htl-notice', ddcHeader,
            '(Requires a 10 GbE connection)');

        const tunerRow = ui.createGroup(this.ddcSection);
        ui.createSelectField('Tuner', [0, 1], this.tunerId, tunerRow,
            (value) => this.tunerId = Number(value));
        ui.createSelectField('Tune Mode', ['AutoTune', 'ManualTune'], this.tunerMode, tunerRow,
            (value) => this.tunerMode = value);
        this.tunerInput = ui.createNumberField('Tuner (MHz)', this.tunerFrequencyHz / 1e6, 0.1, tunerRow,
            (value) => this.tunerFrequencyHz = value * 1e6, '110px');
        ui.createSelectField('Tx/Rx', ['Rx', 'Tx', 'FullDuplex'], this.txRxMode, tunerRow,
            (value) => this.txRxMode = value);
        ui.createCheckbox('AGC', this.tunerAgc, tunerRow, (checked) => this.tunerAgc = checked);
        ui.createCheckbox('Preamp', this.tunerPreamp, tunerRow, (checked) => this.tunerPreamp = checked);
        ui.createButton('Apply Tuner', 'sdr-btn-primary', tunerRow, () => this.applyTuner());

        const collectorRow = ui.createGroup(this.ddcSection);
        ui.createSelectField('IQ Slot', ['iq0', 'iq1'], this.collectorSlot, collectorRow,
            (value) => this.collectorSlot = value);
        ui.createSelectField('BW (MHz)', [0.5, 1.0, 2.0, 5.0, 10.0, 20.0],
            this.collectorBandwidthHz / 1e6, collectorRow,
            (value) => this.collectorBandwidthHz = Number(value) * 1e6);
        ui.createButton('Start Collect', 'sdr-btn-success', collectorRow, () => this.startCollector());
        ui.createButton('Stop', 'sdr-btn-danger', collectorRow, () => this.stopCollector());
        ui.createButton('Halt All', 'sdr-btn-warning', collectorRow, () => this.halt());

        // ---- format service
        const serviceRow = ui.createGroup(panel, 'sdr-htl-footer');
        ui.createSelectField('Format Service', ['DDC', 'HSTA'], this.serviceName, serviceRow,
            (value) => this.serviceName = value);
        ui.createButton('Start Service', 'sdr-btn-xs', serviceRow, () => this.startService());

        this.refresh();
    }

    refresh() {
        if (isDefined(this.panelToggle)) {
            this.panelToggle.classList.toggle('sdr-btn-active', this.showPanel);
        }
        if (!isDefined(this.panel)) {
            return;
        }
        this.panel.style.display = this.showPanel ? 'block' : 'none';

        // each connection only offers part of the radio, the rest is dimmed out
        const is1Gbe = this.is1GbeCapable();
        const is10Gbe = this.is10GbeCapable();
        this.sweepSection.classList.toggle('sdr-htl-section-disabled', !is1Gbe);
        this.scoutSection.classList.toggle('sdr-htl-section-disabled', !is1Gbe);
        this.ddcSection.classList.toggle('sdr-htl-section-disabled', !is10Gbe);
        this.sweepNotice.style.display = is1Gbe ? 'none' : 'inline';
        this.scoutNotice.style.display = is1Gbe ? 'none' : 'inline';
        this.ddcNotice.style.display = is10Gbe ? 'none' : 'inline';

        this.modeBadge.innerText = this.connectionModeLabel();
        this.modeBadge.setAttribute('class', 'sdr-chip ' + this.connectionModeClass());

        if (isDefined(this.context) && isDefined(this.context.setBadge)) {
            this.context.setBadge('htlConnection', this.connectionModeLabel(), this.connectionModeClass());
        }
    }

    // ------------------------------------------------------------------ verbs

    supportsRecording() {
        return true;
    }

    tune(frequencyMhz) {
        // over 10 GbE the tuning drives a DDC tuner, over 1 GbE a signal scout inside the sweep
        if (this.connectionMode === '10GbE') {
            this.applyTuner(frequencyMhz);
        } else {
            this.setScoutFrequency(frequencyMhz * 1e6);
            this.selectDemodForFrequency(frequencyMhz);
            this.applyScout();
        }
    }

    setRecording(enabled) {
        if (enabled) {
            this.sendHtlCommand('startAudioRecording', {directory: '', prefix: ''},
                'Start Audio Recording');
        } else {
            this.sendHtlCommand('stopAudioRecording', {confirm: true}, 'Stop Audio Recording');
        }
    }

    /**
     * The squelch and the volume are scout settings on an HTL radio, so a change to either has
     * to reach it rather than only the local playback.
     */
    onAudioSettingChanged() {
        this.applyScout();
    }

    /**
     * An HTL scout only demodulates what it is pointed at, so make sure it sits inside the swept
     * band before asking it for audio.
     */
    prepareForListening() {
        if (this.model.hasStartStop) {
            const startMhz = Math.min(this.startFrequencyHz, this.stopFrequencyHz) / 1e6;
            const stopMhz = Math.max(this.startFrequencyHz, this.stopFrequencyHz) / 1e6;
            const scoutMhz = this.scoutFrequencyHz / 1e6;
            if (scoutMhz < startMhz || scoutMhz > stopMhz) {
                const inBand = (this.model.tuneMhz >= startMhz && this.model.tuneMhz <= stopMhz) ?
                    this.model.tuneMhz : parseFloat(((startMhz + stopMhz) / 2.0).toFixed(3));
                this.setScoutFrequency(inBand * 1e6);
            }
        }
        this.selectDemodForFrequency(this.scoutFrequencyHz / 1e6);
        this.applyScout();
    }

    onData(props) {
        // the scout is the one the controls name: it is no longer read back off the audio, the
        // audio having moved onto a stream of its own that the spectrum layer never sees
        if (!this.model.hasStartStop) {
            return;
        }
        // the sweep inputs keep following the band actually reported, so they stay honest after
        // the radio clamps a requested sweep. They are left alone while the user types
        if (!this.isEditingSweep) {
            this.setSweepRange(this.model.bandStartHz, this.model.bandStopHz);
        }
        // only the 1 GbE connection sweeps a band, so it identifies itself by doing so
        if (this.connectionMode === 'UNKNOWN') {
            this.setConnectionMode('1GbE');
        }
    }

    // ------------------------------------------------------------------ commands

    /**
     * Sends an HTL command. The HTL radio takes one command choice at a time, so the parameters
     * are nested under the name of the choice instead of being flat as on an RTL-SDR receiver.
     * @param {String} choiceName - the name of the command choice
     * @param {Object} parameters - the parameters of the choice
     * @param {String} label - a human readable label of the command
     */
    sendHtlCommand(choiceName, parameters, label) {
        this.send({[choiceName]: parameters}, label);
    }

    /**
     * Sets the band the spectrum scanner sweeps, without sending it to the radio.
     * @param {Number} startHz - the start frequency (Hz)
     * @param {Number} stopHz - the stop frequency (Hz)
     */
    setSweepRange(startHz, stopHz) {
        this.startFrequencyHz = startHz;
        this.stopFrequencyHz = stopHz;
        if (isDefined(this.startInput)) {
            this.startInput.value = (startHz / 1e6).toFixed(3);
            this.stopInput.value = (stopHz / 1e6).toFixed(3);
        }
    }

    /**
     * Applies the spectrum scanner configuration.
     */
    applySpectrumConfig() {
        const startHz = Number(this.startFrequencyHz);
        const stopHz = Number(this.stopFrequencyHz);
        if (isNaN(startHz) || isNaN(stopHz) || stopHz <= startHz) {
            return;
        }
        this.isEditingSweep = false;
        // the sweep bounds are the one HTL command taking MHz: sent in Hz the radio rejects them
        this.sendHtlCommand('configureSpectrum', {
            startFrequency: startHz / 1e6,
            stopFrequency: stopHz / 1e6,
            numPoints: Number(this.numPoints),
            updateRate: Number(this.updateRate)
        }, 'Configure Spectrum');
    }

    /**
     * Applies the signal scout settings: its center frequency, its demodulation, its squelch and
     * its volume. The squelch and the volume are the audio view's, the radio taking them here.
     */
    applyScout() {
        const frequencyHz = Number(this.scoutFrequencyHz);
        if (isNaN(frequencyHz) || frequencyHz <= 0) {
            return;
        }
        this.sendHtlCommand('controlScout', {
            scoutId: Number(this.scoutId),
            centerFrequency: frequencyHz,
            demodMode: this.demodMode,
            squelch: Number(this.getAudioSetting('squelch', -100)),
            volume: Number(this.getAudioSetting('volume', 80))
        }, `Control Scout ${this.scoutId}`);
    }

    /**
     * @private
     */
    getAudioSetting(name, fallback) {
        if (isDefined(this.context) && isDefined(this.context.getAudioSetting)) {
            const value = this.context.getAudioSetting(name);
            if (isDefined(value)) {
                return value;
            }
        }
        return fallback;
    }

    /**
     * Switches the scout to FM over the FM broadcast band, where it is the only demodulation
     * that makes sense. Any other band keeps whatever the user picked.
     * @param {Number} mhz - the scout frequency (MHz)
     */
    selectDemodForFrequency(mhz) {
        if (mhz >= 88.0 && mhz <= 108.0 && this.demodMode !== 'FM' && this.demodModes.includes('FM')) {
            this.demodMode = 'FM';
            if (isDefined(this.demodSelect)) {
                this.demodSelect.value = 'FM';
            }
        }
    }

    /**
     * Points the signal scout at the peak currently detected in the spectrum.
     */
    setScoutToPeak() {
        const peakMhz = parseFloat(this.model.peakFrequencyMhz);
        if (isNaN(peakMhz) || peakMhz <= 0) {
            return;
        }
        this.setScoutFrequency(peakMhz * 1e6);
        this.selectDemodForFrequency(peakMhz);
        this.applyScout();
    }

    /**
     * Sets the scout center frequency, without sending it to the radio.
     * @param {Number} frequencyHz - the center frequency (Hz)
     */
    setScoutFrequency(frequencyHz) {
        this.scoutFrequencyHz = frequencyHz;
        if (isDefined(this.scoutInput)) {
            this.scoutInput.value = (frequencyHz / 1e6).toFixed(3);
        }
    }

    /**
     * Applies the 10 GbE DDC tuner settings.
     * @param {Number} [frequencyMhz] - the center frequency (MHz), the panel's when absent
     */
    applyTuner(frequencyMhz) {
        const targetMhz = isDefined(frequencyMhz) ? frequencyMhz : this.tunerFrequencyHz / 1e6;
        const frequencyHz = targetMhz * 1e6;
        if (isNaN(frequencyHz) || frequencyHz <= 0) {
            return;
        }
        this.tunerFrequencyHz = frequencyHz;
        if (isDefined(this.tunerInput)) {
            this.tunerInput.value = targetMhz.toFixed(3);
        }
        this.sendHtlCommand('configureTuner', {
            tunerId: Number(this.tunerId),
            mode: this.tunerMode,
            centerFrequency: frequencyHz,
            txRxMode: this.txRxMode,
            agcEnabled: Boolean(this.tunerAgc),
            attenuation: Number(this.tunerAttenuation || 0),
            txPower: Number(this.tunerTxPower || 0),
            enablePreamp: Boolean(this.tunerPreamp),
            dropResources: Boolean(this.tunerDropResources)
        }, `Configure Tuner ${this.tunerId}`);
    }

    /**
     * Starts the 10 GbE DDC collector on the selected IQ slot.
     */
    startCollector() {
        this.sendHtlCommand('startCollector', {
            slot: this.collectorSlot,
            tunerId: Number(this.collectorTunerId),
            centerFrequency: Number(this.collectorFrequencyHz),
            bandwidth: Number(this.collectorBandwidthHz),
            sampleRate: Number(this.collectorSampleRate || 0),
            snapshotNumSamples: Number(this.collectorSnapshotSamples || 0),
            agcEnabled: Boolean(this.collectorAgc),
            attenuation: Number(this.collectorAttenuation || 0),
            enablePreamp: Boolean(this.collectorPreamp),
            triggerType: this.collectorTriggerType,
            triggerStartTime: new Date().toISOString(),
            collectorId: Number(this.collectorId)
        }, `Start Collector ${this.collectorSlot}`);
    }

    /**
     * Stops the 10 GbE DDC collector on the selected IQ slot.
     */
    stopCollector() {
        this.sendHtlCommand('stopCollector', {
            slot: this.collectorSlot,
            collectorId: -1
        }, `Stop Collector ${this.collectorSlot}`);
    }

    /**
     * Halts the radio resources.
     */
    halt() {
        this.sendHtlCommand('halt', {type: this.haltType}, `Halt ${this.haltType}`);
    }

    /**
     * Asks the radio to publish its latest core unit status.
     */
    refreshStatus() {
        // these two take no parameters: a 'confirm' the schema does not declare is rejected
        this.sendHtlCommand('refreshStatus', {}, 'Refresh Status');
    }

    /**
     * Starts the selected format service.
     */
    startService() {
        this.sendHtlCommand('startService', {serviceName: this.serviceName},
            `Start Service ${this.serviceName}`);
    }

    /**
     * Resets the tuners and the collectors to their factory defaults.
     */
    resetUnit() {
        this.sendHtlCommand('resetUnit', {}, 'Reset Unit');
    }

    /**
     * Reboots the radio unit. Every stream disconnects while it restarts.
     */
    rebootUnit() {
        this.sendHtlCommand('rebootUnit', {confirm: true}, 'Reboot Unit');
    }
}

export default HtlProfile;
