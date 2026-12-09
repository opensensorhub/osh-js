/***************************** BEGIN LICENSE BLOCK ***************************
 
 The contents of this file are subject to the Mozilla Public License, v. 2.0.
 If a copy of the MPL was not distributed with this file, You can obtain one
 at http://mozilla.org/MPL/2.0/.
 
 Software distributed under the License is distributed on an "AS IS" basis,
 WITHOUT WARRANTY OF ANY KIND, either express or implied. See the License
 for the specific language governing rights and limitations under the License.
 
 Copyright (C) 2015-2021 Georobotix Inc. All Rights Reserved.
 
 Author: Mathieu Dhainaut <mathieu.dhainaut@gmail.com>
 
 ******************************* END LICENSE BLOCK ***************************/

import * as mqttModule from './mqtt.min.js';
import {isDefined} from "../utils/Utils.js";

const mqtt = mqttModule.default ?? globalThis.mqtt;
class MqttProvider {
    /**
     * Build the MqttProvider.
     * @param {Object} properties - the object properties
     * @param {String} properties.endpoint - the mqtt endpoint[:port]
     * @param {String} properties.clientId - the clientId
     * @param {String} [properties.mqttPrefix='/api'] - a prefix to each topic
     * @param {Object} properties.options - the MQTT.js property options as defined  [mqtt.Client(streamBuilder, options)]{@link https://github.com/mqttjs/MQTT.js#mqttclientstreambuilder-options}
     * Note that the credentials are passed in the object options as for the mqtt.js client.
     */
    constructor(properties) {
        this.properties = properties;
        
        if (!isDefined(properties)) {
            throw Error('endpoint and clientId are mandatory properties');
        }
        
        if (!isDefined(properties.endpoint)) {
            throw Error('endpoint is a mandatory property');
        }
        
        if (!isDefined(properties.clientId)) {
            throw Error('clientId is a mandatory property');
        }
        
        this.mqttPrefix = '/api';
        if (isDefined(properties.mqttPrefix)) {
            this.mqttPrefix = properties.mqttPrefix;
        }
        
        this.topics = [];
        this.mqttCallbacks = {};
        
        let options = {
            reconnectPeriod: 30,
            connectTimeout: 30 * 1000,
            clientId: 'mqttjs_' + Math.random().toString(16).substr(2, 8),
            wsOptions: {
                binaryType: 'arraybuffer'
            }
        };
        
        // merge generic options
        if (isDefined(this.properties.options)) {
            options = {
                ...options,
                ...this.properties.options
            };
        }
        
        this.options = options;
        this.endpoint = properties.endpoint+'/mqtt';
        this.clientId = properties.clientId;
        this.client = null;
    }
    
    
    async subscribe(topic, callback) {
        if(this.topics.includes(topic)) {
            // already subscribed, skipping
            return;
        }
        if (!isDefined(this.client)) {
            throw Error('You must connect the client before subscribing any topic');
        }
        // waiting for the client gets connected
        let interval;
        const topicQuery = `${this.mqttPrefix}${topic}`;
        this.topics.push(topic);
        return new Promise((resolve, error) => {
            interval = setInterval(() => {
                if (this.client.connected) {
                    try {
                        // subscribe
                        // store callback for this topic
                        if (!(topicQuery in this.mqttCallbacks)) {
                            this.mqttCallbacks[topicQuery] = [];
                        }
                        
                        this.mqttCallbacks[topicQuery].push({
                            callbackFn: callback,
                            topic: topic
                        });
                        
                        this.client.subscribe(`${topicQuery}`, function (err, granted) {
                            if (err) {
                                error(err);
                            } else {
                                const rejected = Array.isArray(granted) && granted.some(subscription =>
                                    typeof subscription.qos === 'number' && subscription.qos >= 128);
                                if (rejected) {
                                    const subscriptionError = new Error(`Broker rejected MQTT subscription to ${topicQuery}`);
                                    error(subscriptionError);
                                } else {
                                    resolve(granted);
                                }
                            }
                        });
                    } catch (exception) {
                        console.error(exception);
                    } finally {
                        clearInterval(interval);
                    }
                }
            }, 100);
        });
    }
    
    
    publish(topic, payload) {
        const topicQuery = `${this.mqttPrefix}${topic}`;
        this.client.publish(topicQuery, payload);
    }
    
    /**
     * Check to unsuscribe to any topic listened by this dsId
     * If the topic is only subscribed by the dsId, unsubscribe from broken
     * Otherwise, remove from the list of subscribe topic/dsId
     * @param topic
     */
    async unsubscribe(topic) {
        const topicQuery = `${this.mqttPrefix}${topic}`;
        delete this.mqttCallbacks[topicQuery];
        this.topics = this.topics.filter(subscribedTopic => subscribedTopic !== topic);
        return new Promise((resolve, reject) => {
            this.client.unsubscribe(topicQuery, {}, err => {
                if (err) {
                    const messageErr = `Cannot unsubscribe topic: ${topicQuery}: ${err}`;
                    console.error(messageErr);
                    reject(new Error(messageErr));
                } else {
                    resolve();
                }
            });
        });
    }
    
    async unsubscribeAll() {
        // unsubscribe topic
        for (let topic of this.topics) {
            await this.unsubscribe(topic);
        }
        this.topics = [];
    }
    
    connect() {
        if(!isDefined(this.client)) {
            // connects to the broker specified by the given url and options and returns a Client.
            this.client = mqtt.connect(this.endpoint, {...this.options});
            const that = this;
            this.client.on('connect', e => {
                console.info(`Mqtt client is connected to ${that.endpoint}`);
            });
            this.client.on('message', this.onMessage.bind(this));
            
            this.client.on('reconnect', () => {
                console.warn(`Mqtt client is attempting to reconnect to ${that.endpoint}`);
            });
            
            this.client.on('close', () => {
                console.warn(`Mqtt client connection closed for ${that.endpoint}`);
            });
            
            this.client.on('offline', e => {
                console.error(`Mqtt client offline: the server ${that.endpoint} seems offline. Will attempt to reconnect.`);
            });
            
            this.client.on('error', e => {
                console.error(`Mqtt client error for ${that.endpoint}:`, e);
            });
        }
    }
    
    async onMessage(topic, message) {
        if (topic in this.mqttCallbacks) {
            // callback for the corresponding topic
            for (let callback of this.mqttCallbacks[topic]) {
                // callback to all subscription registered
                callback.callbackFn(new Uint8Array(message).subarray(message.byteOffset).buffer, callback.topic);
            }
        }
    }
    
    disconnect() {
        if (!isDefined(this.client)) {
            throw Error('The client has not been created yet');
        }
        // close the client
        this.client.end();
        this.mqttCallbacks = {};
        this.client = null;
    }
    
    isConnected() {
        return isDefined(this.client) && this.client.connected;
    }
    
    reset() {}
}

export default MqttProvider;
