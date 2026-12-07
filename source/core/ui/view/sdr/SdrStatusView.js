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

/**
 * The status bar: the stream state, the frequency plan, the operating mode, the detected peak
 * and the frame rate.
 *
 * It refreshes on a timer rather than per record, since a stream running at 30 frames a second
 * would otherwise rewrite the same text 30 times a second for no gain.
 *
 * @extends SdrComponentView
 */
class SdrStatusView extends SdrComponentView {
    /**
     * @param {Object} properties - the properties of the view
     * @param {String} properties.container - the div element to attach to
     * @param {Object[]} [properties.layers=[]] - the 'sdr' layers to read
     * @param {SdrModel} [properties.model] - the model to share with the other SDR views
     * @param {Number} [properties.refreshRate=250] - the readout refresh period (ms)
     * @param {Object[]} [properties.badges] - extra badges, as {id, className} objects, that a
     * receiver profile fills in through setBadge()
     */
    constructor(properties) {
        super(properties);
        const props = isDefined(properties) ? properties : {};

        this.refreshRate = isDefined(props.refreshRate) ? props.refreshRate : 250;
        this.readouts = {};
        this.extraBadges = {};

        this.buildDom(props.badges || []);
        this.refresh();
        this.refreshTimerId = setInterval(() => this.refresh(), this.refreshRate);
    }

    /**
     * @private
     */
    buildDom(badges) {
        // the layout class goes on a child rather than on elementDiv: the View base writes an
        // inline display onto elementDiv, which would win over the stylesheet's display:flex
        const root = this.ui.createElement('div', 'sdr-header', this.elementDiv);

        const leftGroup = this.ui.createElement('div', 'sdr-status-group', root);
        this.pulseElement = this.ui.createElement('span', 'sdr-pulse waiting', leftGroup);
        this.statusElement = this.ui.createElement('span', 'sdr-status-title', leftGroup, 'CONNECTING');
        this.frequencyBadge = this.ui.createElement('span', 'sdr-freq-badge', leftGroup, '--- MHz');
        this.spanBadge = this.ui.createElement('span', 'sdr-span-badge', leftGroup, 'Span: --- MHz');
        this.modeBadge = this.ui.createElement('span', 'sdr-chip sdr-chip-primary', leftGroup, '');

        // a profile hangs its own badges off the end of the left group
        for (let badge of badges) {
            this.extraBadges[badge.id] = this.ui.createElement('span',
                'sdr-chip ' + (badge.className || 'sdr-chip-muted'), leftGroup, badge.text || '');
            this.extraBadges[badge.id].style.display = isDefined(badge.text) ? 'inline-block' : 'none';
        }

        const rightGroup = this.ui.createElement('div', 'sdr-status-group', root);
        this.peakBadge = this.ui.createElement('span', 'sdr-chip sdr-chip-warning', rightGroup,
            'Peak: --- MHz (--- dB)');
        this.fpsBadge = this.ui.createElement('span', 'sdr-fps-badge', rightGroup, '0 fps');
    }

    /**
     * Sets, or hides, one of the extra badges a receiver profile declared.
     * @param {String} id - the badge id
     * @param {String} text - the badge text, '' to hide it
     * @param {String} [className] - the chip modifier coloring the badge
     */
    setBadge(id, text, className) {
        const badge = this.extraBadges[id];
        if (!isDefined(badge)) {
            return;
        }
        badge.innerText = text;
        badge.style.display = (text === '' || !isDefined(text)) ? 'none' : 'inline-block';
        if (isDefined(className)) {
            badge.setAttribute('class', 'sdr-chip ' + className);
        }
    }

    /**
     * Refreshes the readouts, skipping the untouched ones.
     */
    refresh() {
        const model = this.model;
        model.checkIdle();

        const values = {
            status: model.isPaused ? 'PAUSED' : (model.isLive ? 'LIVE' : 'CONNECTING'),
            pulse: model.isPaused ? 'paused' : (model.isLive ? 'live' : 'waiting'),
            frequency: (model.centerFrequencyHz / 1e6).toFixed(3) + ' MHz',
            span: 'Span: ' + (model.sampleRateHz / 1e6).toFixed(2) + ' MHz',
            mode: isDefined(model.operatingMode) ? model.operatingMode.replace('_', ' ') : '',
            peak: 'Peak: ' + model.peakFrequencyMhz + ' MHz (' + model.peakDb + ' dB)',
            fps: model.fps + ' fps'
        };

        if (values.status !== this.readouts.status) {
            this.statusElement.innerText = values.status;
            this.pulseElement.setAttribute('class', 'sdr-pulse ' + values.pulse);
        }
        if (values.frequency !== this.readouts.frequency) {
            this.frequencyBadge.innerText = values.frequency;
        }
        if (values.span !== this.readouts.span) {
            this.spanBadge.innerText = values.span;
        }
        if (values.mode !== this.readouts.mode) {
            this.modeBadge.innerText = values.mode;
            this.modeBadge.style.display = values.mode === '' ? 'none' : 'inline-block';
        }
        if (values.peak !== this.readouts.peak) {
            this.peakBadge.innerText = values.peak;
        }
        if (values.fps !== this.readouts.fps) {
            this.fpsBadge.innerText = values.fps;
        }

        this.readouts = values;
    }

    destroy() {
        if (isDefined(this.refreshTimerId)) {
            clearInterval(this.refreshTimerId);
            this.refreshTimerId = undefined;
        }
        super.destroy();
    }
}

export default SdrStatusView;
