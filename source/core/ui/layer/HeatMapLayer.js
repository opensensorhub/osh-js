/***************************** BEGIN LICENSE BLOCK ***************************

 The contents of this file are subject to the Mozilla Public License, v. 2.0.
 If a copy of the MPL was not distributed with this file, You can obtain one
 at http://mozilla.org/MPL/2.0/.

 Software distributed under the License is distributed on an "AS IS" basis,
 WITHOUT WARRANTY OF ANY KIND, either express or implied. See the License
 for the specific language governing rights and limitations under the License.

 Copyright (C) 2026 Georobotix Inc. All Rights Reserved.

 ******************************* END LICENSE BLOCK ***************************/

import {
    assertNumber,
    assertObject,
    assertPositive,
    hasValue,
    isDefined
} from "../../utils/Utils.js";
import Layer from "./Layer.js";

/**
 * @extends Layer
 * @example
 *
 * import HeatMapLayer from 'core/ui/layer/HeatMapLayer.js';
 *
 * let heatMapLayer = new HeatMapLayer({
 *     getLocation: {
 *         dataSourceIds: [temperatureDataSource.getId()],
 *         handler: function(rec) {
 *             return {
 *                 x: rec.lon,
 *                 y: rec.lat
 *             };
 *         }
 *     },
 *     getIntensity: {
 *         dataSourceIds: [temperatureDataSource.getId()],
 *         handler: function(rec) {
 *             return rec.temperature / 100; // normalize 0-1
 *         }
 *     },
 *     radius: 25,
 *     blur: 15,
 *     maxPoints: 500,
 *     opacity: 0.6,
 *     gradient: {0.4: 'blue', 0.6: 'cyan', 0.7: 'lime', 0.8: 'yellow', 1.0: 'red'}
 * });
 */
class HeatMapLayer extends Layer {
    /**
     * Create the HeatMapLayer
     * @param {Object} properties
     * @param {Object} [properties.location] - initial location {x, y}
     * @param {Number} [properties.intensity=1.0] - heat value at the point (0-1 or raw)
     * @param {Number} [properties.radius=25] - pixel radius of each point's influence
     * @param {Number} [properties.blur=15] - pixel blur/feathering of each point
     * @param {Number} [properties.maxIntensity=1.0] - ceiling for intensity normalization
     * @param {Number} [properties.maxPoints=500] - maximum number of accumulated points
     * @param {Number} [properties.opacity=0.6] - layer opacity
     * @param {Object} [properties.gradient] - color stops object, e.g. {0.4:'blue', 0.6:'cyan', 1:'red'}
     * @param {Function} [properties.getLocation] - function returning {x, y} per record
     * @param {Function} [properties.getIntensity] - function returning intensity per record
     * @param {Function} [properties.getRadius] - function returning dynamic radius
     * @param {Function} [properties.getHeatMapId] - map an id to a unique heatmap
     */
    constructor(properties) {
        super(properties);
        this.type = 'heatmap';
    }

    init(properties = this.properties) {
        super.init(properties);
        const props = {
            heatMapId: () => this.getId(),
            location: null,
            locations: [],
            intensity: 1.0,
            radius: 25,
            blur: 15,
            maxIntensity: 1.0,
            maxPoints: 500,
            opacity: 0.6,
            gradient: {0.4: 'blue', 0.6: 'cyan', 0.7: 'lime', 0.8: 'yellow', 1.0: 'red'},
            options: {}
        };

        if (hasValue(properties.location)) {
            assertObject(properties.location, "location");
            props.location = properties.location;
        }

        if (hasValue(properties.intensity)) {
            assertNumber(properties.intensity, "intensity");
            props.intensity = properties.intensity;
        }

        if (hasValue(properties.radius)) {
            assertPositive(properties.radius, "radius");
            props.radius = properties.radius;
        }

        if (hasValue(properties.blur)) {
            assertPositive(properties.blur, "blur");
            props.blur = properties.blur;
        }

        if (hasValue(properties.maxIntensity)) {
            assertPositive(properties.maxIntensity, "maxIntensity");
            props.maxIntensity = properties.maxIntensity;
        }

        if (hasValue(properties.maxPoints)) {
            assertPositive(properties.maxPoints, "maxPoints");
            props.maxPoints = properties.maxPoints;
        }

        if (hasValue(properties.opacity)) {
            assertNumber(properties.opacity, "opacity");
            props.opacity = properties.opacity;
        }

        if (isDefined(properties.gradient)) {
            props.gradient = properties.gradient;
        }

        this.definedId('heatMapId', props);

        if (this.checkFn("getLocation")) {
            let fn = async (rec, timestamp, options) => {
                let loc = await this.getFunc('getLocation')(rec, timestamp, options);
                const currentProps = this.getCurrentProps();
                if (!currentProps.locations) {
                    currentProps.locations = [];
                }

                let pointIntensity = currentProps.intensity;
                if (this.checkFn("getIntensity")) {
                    pointIntensity = await this.getFunc('getIntensity')(rec, timestamp, options);
                }

                currentProps.locations.push({
                    x: loc.x,
                    y: loc.y,
                    intensity: pointIntensity
                });

                if (currentProps.locations.length > currentProps.maxPoints) {
                    currentProps.locations.shift();
                }
            };
            this.addFn(this.getDataSourcesIdsByProperty('getLocation'), fn);
        }

        if (this.checkFn("getRadius")) {
            let fn = async (rec, timestamp, options) => {
                this.updateProperty('radius', await this.getFunc('getRadius')(rec, timestamp, options));
            };
            this.addFn(this.getDataSourcesIdsByProperty('getRadius'), fn);
        }
    }

    clear() {
        const currentProps = this.getCurrentProps();
        if (currentProps) {
            currentProps.locations = [];
        }
    }
}

export default HeatMapLayer;
