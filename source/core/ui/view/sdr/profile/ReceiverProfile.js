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

/**
 * Everything one kind of receiver does differently from another: the shape of its commands, the
 * controls it offers and how tuning, gain, demodulation and recording reach it.
 *
 * The SDR views know nothing about any particular radio. They hand a profile a container to
 * build its controls into and call the verbs below; a profile for a new receiver is written
 * without touching a view.
 *
 * Subclasses override what they support and leave the rest alone. A verb returning false tells
 * the control view the profile does not offer it, so the generic control can be left out.
 *
 * @example
 * import ReceiverProfile from 'osh-js/core/ui/view/sdr/profile/ReceiverProfile.js';
 * import {registerReceiverProfile} from 'osh-js/core/ui/view/sdr/profile/ReceiverProfileRegistry.js';
 *
 * class MyRadioProfile extends ReceiverProfile {
 *     get id() { return 'myradio'; }
 *     tune(frequencyMhz) {
 *         this.send({tuneHz: frequencyMhz * 1e6}, `Tune to ${frequencyMhz} MHz`);
 *     }
 * }
 * registerReceiverProfile('myradio', (props) => new MyRadioProfile(props));
 */
class ReceiverProfile {
    /**
     * @param {Object} [properties={}] - the profile properties, as passed to the view
     */
    constructor(properties = {}) {
        this.properties = properties;
        this.model = null;
        this.context = null;
    }

    /**
     * @return {String} the id this profile is registered under
     */
    get id() {
        return 'generic';
    }

    /**
     * @return {String} a human readable name for the receiver
     */
    get label() {
        return 'Receiver';
    }

    /**
     * Binds the profile to the view hosting it.
     * @param {Object} context - the host
     * @param {SdrModel} context.model - the shared model
     * @param {Function} context.send - function(payload, label) posting a command
     * @param {Function} context.buildCommand - function(parameters) wrapping the payload
     * @param {SdrUiKit} context.ui - the control toolkit
     * @param {Function} context.refresh - asks the host to refresh its controls
     */
    attach(context) {
        this.context = context;
        this.model = context.model;
    }

    /**
     * Posts a command through the host's command sink.
     * @protected
     * @param {Object} parameters - the command parameters
     * @param {String} label - a human readable label
     */
    send(parameters, label) {
        if (isDefined(this.context)) {
            this.context.send(this.context.buildCommand(parameters), label);
        }
    }

    /**
     * Asks the host to refresh the controls after a state change.
     * @protected
     */
    refreshHost() {
        if (isDefined(this.context) && isDefined(this.context.refresh)) {
            this.context.refresh();
        }
    }

    // ------------------------------------------------------------------ controls

    /**
     * Declares the extra status badges this profile fills in, as {id, className} objects.
     * @return {Object[]} the badges
     */
    getStatusBadges() {
        return [];
    }

    /**
     * Builds the receiver controls into the receiver bar. The default builds nothing.
     * @param {Element} container - the element to build into
     */
    buildControls(container) {}

    /**
     * Builds any control belonging next to the display toggles rather than in the receiver bar,
     * a panel toggle for instance. The default builds nothing.
     * @param {Element} container - the element to build into
     */
    buildDisplayControls(container) {}

    /**
     * Builds any panel the profile wants below the control bar. The default builds nothing.
     * @param {Element} container - the element to build into
     */
    buildPanel(container) {}

    /**
     * Syncs the profile's own controls to the model after a change.
     */
    refresh() {}

    // ------------------------------------------------------------------ verbs

    /**
     * @return {Boolean} whether the generic tuning controls apply to this receiver
     */
    supportsTuning() {
        return true;
    }

    /**
     * Tunes the receiver.
     * @param {Number} frequencyMhz - the frequency (MHz)
     */
    tune(frequencyMhz) {}

    /**
     * @return {Boolean} whether the generic demodulation select applies
     */
    supportsAudioMode() {
        return false;
    }

    /**
     * Sets the demodulation mode.
     * @param {String} mode - the demodulation mode
     */
    setAudioMode(mode) {}

    /**
     * @return {Boolean} whether the generic gain controls apply
     */
    supportsGain() {
        return false;
    }

    /**
     * Sets the tuner gain, turning the auto gain off.
     * @param {Number} gain - the gain (dB)
     */
    setGain(gain) {}

    /**
     * Turns the auto gain on or off.
     * @param {Boolean} enabled - whether the auto gain is on
     */
    setAutoGain(enabled) {}

    /**
     * @return {Boolean} whether the generic operating mode select applies
     */
    supportsOperatingMode() {
        return false;
    }

    /**
     * Sets the receiver operating mode.
     * @param {String} mode - the operating mode
     */
    setOperatingMode(mode) {}

    /**
     * @return {Boolean} whether the receiver can record its demodulated audio
     */
    supportsRecording() {
        return false;
    }

    /**
     * Starts or stops the audio recording.
     * @param {Boolean} enabled - whether to record
     */
    setRecording(enabled) {}

    /**
     * Called before the audio playback starts, so a profile can point its demodulator at
     * something sensible first.
     */
    prepareForListening() {}

    /**
     * Called when the user has finished changing the volume or the squelch. Receivers taking
     * either as a command resend it here; the rest leave it alone, the playback being local.
     */
    onAudioSettingChanged() {}

    // ------------------------------------------------------------------ data

    /**
     * Folds one record into whatever state the profile keeps of its own.
     * @param {Object} props - the SdrLayer properties
     */
    onData(props) {}

    /**
     * Releases anything the profile holds.
     */
    destroy() {}
}

export default ReceiverProfile;
