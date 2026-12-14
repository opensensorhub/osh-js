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
import DataStreamFilter from "./DataStreamFilter";
import API from "../routes.conf";
import ConSysApiDataStreamParser from "../../parsers/consysapi/collection/ConSysApiDataStream.parser";

class DataStreams extends ConnectedSystemsApi {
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
        this.conSysApiDataStreamParser = new ConSysApiDataStreamParser(networkProperties);
    }

    /**
     * List or search all datastreams available through this API.
     * @param {DataStreamFilter} [dataStreamFilter=new DataStreamFilter()] - default DataStream filter
     * @param {Number} [pageSize=10] - default page size
     * @return {Promise<Collection<DataStream>>} - A Collection of DataStream
     */
    async searchDataStreams(dataStreamFilter = new DataStreamFilter(), pageSize= 10, pageOffset = 0) {
        return new Collection(
            this.baseUrl() + API.datastreams.search,
            this.networkProperties,
            dataStreamFilter,
            pageSize,
            this.conSysApiDataStreamParser,
            pageOffset
        );
    }

    /**
     * Get a specific datastream resource by ID
     * @param {DataStreamFilter} [dataStreamFilter=new DataStreamFilter()] - default datastream filter
     * @return {Promise<DataStream>} - The corresponding DataStream
     */
    async getDataStreamById(datastreamId,dataStreamFilter = new DataStreamFilter()) {
        const apiUrl = API.datastreams.by_id.replace('{id}',datastreamId);
        const queryString = dataStreamFilter.toQueryString(['select','format']);
        const jsonData = await this.fetchAsJson(apiUrl, queryString);
        return this.conSysApiDataStreamParser.parseData(jsonData);
    }
}
export default DataStreams;
