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
import RtlSdrProfile from "./RtlSdrProfile.js";
import HtlProfile from "./HtlProfile.js";

const factories = {
    'rtlsdr': (properties) => new RtlSdrProfile(properties),
    'htl': (properties) => new HtlProfile(properties)
};

/**
 * Registers a receiver profile under an id, so that a view can be pointed at it with
 * receiverType: '<id>'. Registering over an existing id replaces it.
 * @param {String} id - the id to register under
 * @param {Function} factory - function(properties) returning a ReceiverProfile
 */
export function registerReceiverProfile(id, factory) {
    factories[id] = factory;
}

/**
 * @return {String[]} the registered profile ids
 */
export function getReceiverProfileIds() {
    return Object.keys(factories);
}

/**
 * Builds the profile a view asked for. An unknown id falls back to the generic profile rather
 * than throwing, so a misspelt receiverType costs the receiver controls rather than the display.
 * @param {String|ReceiverProfile} receiverType - the profile id, or a ready made profile
 * @param {Object} [properties={}] - the properties handed to the factory
 * @return {ReceiverProfile} the profile
 */
export function createReceiverProfile(receiverType, properties = {}) {
    if (isDefined(receiverType) && typeof receiverType === 'object') {
        return receiverType;
    }
    const factory = factories[receiverType];
    if (!isDefined(factory)) {
        if (isDefined(receiverType) && receiverType !== 'generic') {
            console.warn(`[SdrView] unknown receiverType '${receiverType}', `
                + `known profiles: ${getReceiverProfileIds().join(', ')}`);
        }
        return new ReceiverProfile(properties);
    }
    return factory(properties);
}
