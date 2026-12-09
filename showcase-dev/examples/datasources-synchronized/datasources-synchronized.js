import {displayLocation, displayVideo, displayOrientation, displayError} from './display-values';
import {EventType} from 'osh-js/core/event/EventType';
import ConSysApi from "osh-js/core/datasource/consysapi/ConSysApi.datasource.js";
// #region snippet_datasource_synchronized
// create data source for Android phone GPS
import DataSynchronizer from 'osh-js/core/timesync/DataSynchronizer';
import {Mode} from 'osh-js/core/datasource/Mode';

const currentTime = Date.now();
const START_TIME = new Date(currentTime - 10 * 60 * 1000).toISOString();
const END_TIME = new Date(currentTime).toISOString();


const MIN_TIME = START_TIME;
const MAX_TIME = END_TIME;
const tls = true;

const dsReplaySpeed = 2.6;

const commonDatasourceOpts = {
    endpointUrl:  'api.georobotix.io/ogc/t18/api',
    protocol: 'mqtt',
    mqttOpts: {
        shared: true,
        prefix: '/api',
        endpointUrl: 'api.georobotix.io:443/ogc/t18'
    },
    tls: tls,
    startTime: START_TIME,
    endTime: END_TIME,
    minTime: MIN_TIME,
    maxTime: MAX_TIME,
    mode: Mode.REPLAY,
    replaySpeed: dsReplaySpeed,
    prefetchBatchDuration: 10000,
    prefetchBatchSize: 250
};

const droneVideoDataSource = new ConSysApi('MISB Drone - Video', {
    ...commonDatasourceOpts,
    resource: '/datastreams/h225hesual08g/observations',
    responseFormat: 'application/swe+binary',
});

/*Not working, waiting for the correct sign to pass instead of swe+binary into MQTT protocol
*/

const droneLocationDataSource = new ConSysApi('MISB UAS - Platform Location', {
    ...commonDatasourceOpts,
    resource: '/datastreams/o7pce3e60s0ie/observations',
    responseFormat: 'application/swe+json',
});

const droneOrientationDataSource = new ConSysApi('MISB UAS - Platform Attitude', {
    ...commonDatasourceOpts,
    resource: '/datastreams/mlme3gtdfepvc/observations',
    responseFormat: 'application/swe+json',
});

const dataSynchronizer = new DataSynchronizer({
    replaySpeed: dsReplaySpeed,
    masterTimeRefreshRate: 250,
    startTime: START_TIME,
    endTime: END_TIME,
    minTime: MIN_TIME,
    maxTime: MAX_TIME,
    mode: Mode.REPLAY,
    dataSources: [
        droneLocationDataSource,
        droneVideoDataSource,
        droneOrientationDataSource,
    ]
});

droneVideoDataSource.subscribe((message) => displayVideo(message.values), [EventType.DATA])
droneLocationDataSource.subscribe((message) => displayLocation(message.values), [EventType.DATA])
droneOrientationDataSource.subscribe((message) => displayOrientation(message.values), [EventType.DATA])
dataSynchronizer.subscribe((message) => displayError(message.timestamp), [EventType.TIME])

// start streaming
dataSynchronizer.connect();
// #endregion snippet_datasource_synchronized
