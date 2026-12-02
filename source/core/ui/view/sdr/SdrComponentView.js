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
import {isDefined} from "../../../utils/Utils.js";
import SdrModel from "./SdrModel.js";
import SdrUiKit from "./SdrUiKit.js";
import '../../../resources/css/sdrview.css';

/**
 * The part the SDR views have in common: an SdrModel they read, and the small UI kit they build
 * their controls from.
 *
 * A view either owns its model or is handed one. Handed one, it registers no layer of its own:
 * whoever owns the model feeds it, so a record is folded in once however many views are watching.
 * Owning it, the view subscribes to its layers like any other view and feeds the model itself,
 * which is what makes each of these usable on its own.
 *
 * @extends View
 */
class SdrComponentView extends View {
    /**
     * @param {Object} properties - the properties of the view
     * @param {String} properties.container - the div element to attach to
     * @param {Object[]} [properties.layers=[]] - the 'sdr' layers to read. Ignored when a 'model'
     * is given, its owner feeding it instead
     * @param {SdrModel} [properties.model] - the model to share. One is created when absent
     */
    constructor(properties) {
        const props = isDefined(properties) ? properties : {};
        // a shared model is fed by its owner: subscribing to the layers here would fold every
        // record in once per view
        const sharesModel = isDefined(props.model);

        super({
            supportedLayers: ['sdr'],
            visible: true,
            ...props,
            layers: sharesModel ? [] : (props.layers || [])
        });

        this.ui = new SdrUiKit();
        this.model = sharesModel ? props.model : new SdrModel(props);
        this.ownsModel = !sharesModel;
        this.subscriptions = [];
    }

    /**
     * Subscribes to a model event for as long as this view lives.
     * @protected
     * @param {String} event - the model event
     * @param {Function} listener - the function called with the model
     */
    observe(event, listener) {
        this.subscriptions.push(this.model.on(event, listener));
    }

    async setData(dataSourceId, data) {
        if (data.type !== 'sdr') {
            return;
        }
        for (let props of data.values) {
            this.model.update(props);
        }
    }

    reset() {
        super.reset();
        // a shared model is reset by its owner, once
        if (this.ownsModel) {
            this.model.reset();
        }
    }

    destroy() {
        for (let unsubscribe of this.subscriptions) {
            unsubscribe();
        }
        this.subscriptions = [];
        super.destroy();
    }
}

export default SdrComponentView;
