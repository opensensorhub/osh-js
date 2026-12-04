/***************************** BEGIN LICENSE BLOCK ***************************

 The contents of this file are subject to the Mozilla Public License, v. 2.0.
 If a copy of the MPL was not distributed with this file, You can obtain one
 at http://mozilla.org/MPL/2.0/.

 Software distributed under the License is distributed on an "AS IS" basis,
 WITHOUT WARRANTY OF ANY KIND, either express or implied. See the License
 for the specific language governing rights and limitations under the License.

 Copyright (C) 2026 Georobotix Inc. All Rights Reserved.

 ******************************* END LICENSE BLOCK ***************************/

import View from "../View.js";
import {isDefined, randomUUID} from "../../../utils/Utils.js";
import SdrModel from "./SdrModel.js";
import SdrStatusView from "./SdrStatusView.js";
import SdrControlView from "./SdrControlView.js";
import SdrSpectrumView from "./SdrSpectrumView.js";
import SdrWaterfallView from "./SdrWaterfallView.js";
import {createReceiverProfile} from "./profile/ReceiverProfileRegistry.js";
import '../../../resources/css/sdrview.css';

/**
 * The whole SDR display in one view: the status bar, the controls, the spectrum analyzer and the
 * waterfall spectrogram, stacked in a single container.
 *
 * It assembles the four views rather than drawing anything itself. They share one SdrModel, fed
 * here so a record is folded in once however many of them are watching, which is also what keeps
 * the waterfall coloured against the same dB window the spectrum is drawn in.
 *
 * Compose them yourself instead when they belong in different places on the page, or when only
 * some of them are wanted. @see SdrSpectrumView, SdrWaterfallView, SdrControlView, SdrStatusView
 *
 * @example
 * import SdrView from 'osh-js/core/ui/view/sdr/SdrView.js';
 *
 * const sdrView = new SdrView({
 *     container: 'sdr-container',
 *     layers: [spectrumLayer],
 *     centerFrequency: 98e6,
 *     sampleRate: 2.048e6,
 *     controlStream: receiverControl
 * });
 *
 * @extends View
 */
class SdrView extends View {
    /**
     * Create a View.
     * @param {Object} [properties={}] - the properties of the view
     * @param {String} properties.container - The div element to attach to
     * @param {Object[]} [properties.layers=[]] - The initial layers to add
     * @param {Boolean} [properties.autoDb=true] - Automatically track the dB floor and ceiling
     * @param {Number} [properties.minDb=-100] - The dB floor of the display
     * @param {Number} [properties.maxDb=-20] - The dB ceiling of the display
     * @param {Number} [properties.averaging=2] - The number of frames of the exponential smoothing. 1 disables it
     * @param {Boolean} [properties.peakHold=true] - Display the peak hold trace
     * @param {Number} [properties.peakHoldDecay=0.25] - The dB decay of the peak hold trace per frame
     * @param {Boolean} [properties.waterfall=true] - Display the waterfall spectrogram
     * @param {Number} [properties.waterfallSpeed=2] - The number of pixel rows drawn per spectrum frame
     * @param {String} [properties.colorPalette='heat'] - The waterfall palette: 'heat', 'viridis', 'jet' or 'cool'
     * @param {Number} [properties.spectrumHeight=215] - The height (px) of the spectrum canvas
     * @param {Number} [properties.waterfallHeight=160] - The height (px) of the waterfall canvas
     * @param {Number} [properties.centerFrequency=98000000] - The center frequency (Hz) used until the data reports one
     * @param {Number} [properties.sampleRate=2048000] - The sample rate / span (Hz) used until the data reports one
     * @param {Boolean} [properties.showStatus=true] - Display the status bar
     * @param {Boolean} [properties.showControls=true] - Display the tuning and display control bar
     * @param {Boolean} [properties.showReceiverControls] - Display the receiver control bar. Defaults to true
     * when a 'controlStream', a 'sendCommand' or an 'audioLayers' property is defined
     * @param {String|ReceiverProfile} [properties.receiverType='rtlsdr'] - the receiver profile, by
     * registered id or ready made. @see ReceiverProfileRegistry
     * @param {Object} [properties.controlStream] - A ConSys API ControlStream used to send the receiver commands
     * @param {Function} [properties.sendCommand] - function(payload, label) overriding how a command is sent
     * @param {Function} [properties.buildCommand] - function(parameters) building the command payload from the
     * receiver parameters. Defaults to parameters => ({parameters})
     * @param {Function} [properties.onTune] - function(frequencyHz) called when the user tunes the receiver
     * @param {Object[]} [properties.operatingModes] - the selectable operating modes as {label, value} objects
     * @param {String[]} [properties.audioModes] - the selectable demodulation modes
     * @param {String} [properties.operatingMode='SPECTRUM_AUDIO'] - the initial operating mode
     * @param {String} [properties.audioMode='OFF'] - the initial demodulation mode
     * @param {Number} [properties.gain=20.7] - the initial tuner gain (dB)
     * @param {Number} [properties.maxGain=49.6] - the highest tuner gain (dB) offered by the gain slider
     * @param {Boolean} [properties.autoGain=true] - the initial auto gain state
     * @param {Object[]} [properties.audioLayers=[]] - the 'audioData' layers carrying the demodulated
     * audio. They are played by an AudioView, the level meter being one of its visualizers
     * @param {String} [properties.audioCodec='pcm_s16le'] - the codec of the audio layers
     * @param {Boolean} [properties.showAudioControls] - Display the audio listening controls
     * @param {Number} [properties.volume=80] - the initial playback volume, from 0 to 100
     * @param {Number} [properties.squelch=-100] - the audio squelch threshold (dBFS)
     * @param {String} [properties.connectionMode='UNKNOWN'] - the HTL connection: '1GbE', '10GbE',
     * 'BOTH' or 'UNKNOWN'
     * @param {Boolean} [properties.showHtlControls=false] - open the HTL control panel on startup
     */
    constructor(properties) {
        const props = isDefined(properties) ? properties : {};

        // the layers are registered here rather than on the children: the model they share is fed
        // once, and a record folded in once, however many children are watching it
        super({
            supportedLayers: ['sdr'],
            visible: true,
            ...props
        });

        this.model = new SdrModel(props);
        this.showWaterfall = isDefined(props.waterfall) ? props.waterfall : true;
        this.showStatus = isDefined(props.showStatus) ? props.showStatus : true;
        this.showControls = isDefined(props.showControls) ? props.showControls : true;

        // the profile is built here so that the status view knows which badges to make room for
        // before the control view wires it up
        this.profile = createReceiverProfile(
            isDefined(props.receiverType) ? props.receiverType : 'rtlsdr', props);

        this.elementDiv.classList.add('sdr-card');
        this.children = [];

        if (this.showStatus) {
            this.statusView = new SdrStatusView({
                ...this.childProperties(props),
                container: this.createChildContainer('status'),
                layers: [],
                model: this.model,
                badges: this.profile.getStatusBadges()
            });
            this.children.push(this.statusView);
        }

        if (this.showControls || isDefined(props.controlStream) || isDefined(props.sendCommand)
            || (props.audioLayers || []).length > 0) {
            this.controlView = new SdrControlView({
                ...this.childProperties(props),
                container: this.createChildContainer('controls'),
                layers: [],
                model: this.model,
                statusView: this.statusView,
                receiverType: this.profile,
                showDisplayControls: this.showControls
            });
            this.children.push(this.controlView);
        }

        this.spectrumView = new SdrSpectrumView({
            ...this.childProperties(props),
            container: this.createChildContainer('spectrum'),
            layers: [],
            model: this.model,
            height: isDefined(props.spectrumHeight) ? props.spectrumHeight : 215
        });
        this.children.push(this.spectrumView);

        this.waterfallView = new SdrWaterfallView({
            ...this.childProperties(props),
            container: this.createChildContainer('waterfall', 'sdr-canvas-wrapper-waterfall'),
            layers: [],
            model: this.model,
            height: isDefined(props.waterfallHeight) ? props.waterfallHeight : 160
        });
        this.children.push(this.waterfallView);
        this.setWaterfallVisible(this.showWaterfall);

        // the waterfall toggle belongs to the composite: only it knows there is one to hide
        if (isDefined(this.controlView) && this.showControls) {
            this.waterfallButton = this.controlView.ui.createButton('Waterfall', '',
                this.controlView.autoDbButton.parentElement,
                () => this.setWaterfallVisible(!this.showWaterfall));
            this.refreshWaterfallButton();
        }
    }

    /**
     * Creates the div a child view attaches to, the View base resolving a container by id.
     * @private
     */
    createChildContainer(name, className) {
        const div = document.createElement('div');
        div.setAttribute('id', 'sdr-' + name + '-' + randomUUID());
        // .sdr-section undoes the height:100% every osh-view carries: stacked in one card the
        // children have to take the height of their content, not of the card
        div.setAttribute('class', 'sdr-section ' + (className || ''));
        this.elementDiv.appendChild(div);
        return div.getAttribute('id');
    }

    /**
     * The properties handed down to a child view. The container, the layers and the model are
     * set per child; 'css' is the class the caller put on the whole widget and would otherwise
     * be stamped on every child as well.
     * @private
     */
    childProperties(props) {
        const childProps = {...props};
        delete childProps.css;
        delete childProps.container;
        return childProps;
    }

    /**
     * Shows or hides the waterfall.
     * @param {Boolean} visible - whether the waterfall is shown
     */
    setWaterfallVisible(visible) {
        this.showWaterfall = visible;
        this.waterfallView.elementDiv.style.display = visible ? 'block' : 'none';
        if (visible) {
            this.waterfallView.onResize();
        }
        this.refreshWaterfallButton();
    }

    /**
     * @private
     */
    refreshWaterfallButton() {
        if (isDefined(this.waterfallButton)) {
            this.waterfallButton.classList.toggle('sdr-btn-active', this.showWaterfall);
        }
    }

    // ------------------------------------------------------------------ data

    async setData(dataSourceId, data) {
        if (data.type !== 'sdr') {
            return;
        }
        for (let props of data.values) {
            this.model.update(props);
        }
    }

    // ------------------------------------------------------------------ delegated api

    /**
     * Tunes the receiver to the given center frequency.
     * @param {Number} targetMhz - the center frequency (MHz)
     */
    tuneToMhz(targetMhz) {
        if (isDefined(this.controlView)) {
            this.controlView.tuneToMhz(targetMhz);
        }
    }

    /**
     * Changes the waterfall color palette.
     * @param {String} scheme - 'heat', 'viridis', 'jet' or 'cool'
     */
    setColorPalette(scheme) {
        this.waterfallView.setColorPalette(scheme);
    }

    /**
     * Turns the audio playback on or off.
     */
    toggleAudioListen() {
        if (isDefined(this.controlView)) {
            this.controlView.toggleAudioListen();
        }
    }

    /**
     * Starts or stops the audio recording.
     */
    toggleAudioRecording() {
        if (isDefined(this.controlView)) {
            this.controlView.toggleAudioRecording();
        }
    }

    // ------------------------------------------------------------------ lifecycle

    onResize() {
        for (let child of this.children) {
            if (isDefined(child.onResize)) {
                child.onResize();
            }
        }
    }

    reset() {
        super.reset();
        this.model.reset();
        for (let child of this.children) {
            // the children share this model, which has just been reset: resetting it again per
            // child would clear the stream state several times over
            if (isDefined(child.audio)) {
                child.audio.reset();
            }
        }
    }

    destroy() {
        for (let child of this.children) {
            child.destroy();
        }
        this.children = [];
        super.destroy();
    }
}

export default SdrView;
