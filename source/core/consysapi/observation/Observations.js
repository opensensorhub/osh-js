/***************************** BEGIN LICENSE BLOCK ***************************

 The contents of this file are subject to the Mozilla Public License, v. 2.0.
 If a copy of the MPL was not distributed with this file, You can obtain one
 at http://mozilla.org/MPL/2.0/.

 Software distributed under the License is distributed on an "AS IS" basis,
 WITHOUT WARRANTY OF ANY KIND, either express or implied. See the License
 for the specific language governing rights and limitations under the License.

 Copyright (C) 2015-2022 Georobotix Inc. All Rights Reserved.

 Author: Mathieu Dhainaut <mathieu.dhainaut@gmail.com>

 ******************************* END LICENSE BLOCK ***************************/

import ConnectedSystemsApi from "../ConnectedSystemsApi";
import Collection from "../Collection";
import ConSysApiFetchObservationParser from "../../parsers/consysapi/collection/ConSysApiFetchObservation.parser";
import ObservationFilter from "./ObservationFilter";
import API from "../routes.conf";

class Observations extends ConnectedSystemsApi {
    /**
     * @param {Object} [networkProperties={}]
     * @param {String} networkProperties.endpointUrl - defines the Http(s) endpoint URL
     * @param {Boolean} networkProperties.tls - defines is use Http or Https secure protocol for fetching data
     * @param {String} [networkProperties.streamProtocol='ws'] - the Stream protocol to use: 'ws' pr 'mqtt'
     * @param {Object} [networkProperties.mqttOpts={}] - the Mqtt options if stream protocol is 'mqtt'
     * @param {String} networkProperties.mqttOpts.prefix - the Mqtt prefix value
     * @param {String} networkProperties.mqttOpts.endpointUrl - the Mqtt specific endpointUrl
     */
    constructor(networkProperties) {
        super(networkProperties);
        this.conSysApiFetchObservationParser = new ConSysApiFetchObservationParser(networkProperties);
    }

    /**
     * List or search all observations available through this API.
     * @param {ObservationFilter} [observationFilter=new ObservationFilter()] - default observation filter
     * @param {Number} [pageSize=10] - default page size
     * @param {Number} [pageOffset=0]
     * @return {Promise<Collection<Observation>>} - A Collection of Observation
     *
     */
    async searchObservations(observationFilter = new ObservationFilter(), pageSize= 10, pageOffset = 0) {
        return new Collection(
            this.baseUrl() + API.observations.search,
            this.networkProperties,
            observationFilter,
            pageSize,
            this.conSysApiFetchObservationParser,
            pageOffset
        );
    }

    /**
     * Get a specific observation resource by ID
     * @param {string} observationId ID of requested observation
     * @return {Promise<Observation>} - corresponding observation
     */
    async getObservationById(observationId) {
        const apiUrl = API.observations.by_id.replace('{id}', observationId);
        const jsonData = await this.fetchAsJson(apiUrl, undefined);
        return this.conSysApiFetchObservationParser.parseData(jsonData);
    }
}
export default Observations;
