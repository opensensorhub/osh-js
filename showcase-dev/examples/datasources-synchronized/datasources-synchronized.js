import {displayLocation, displayVideo, displayOrientation, displayError} from './display-values';
import {EventType} from 'osh-js/core/event/EventType';
import ConSysApi from "osh-js/core/datasource/consysapi/ConSysApi.datasource.js";
// #region snippet_datasource_synchronized
// create data source for Android phone GPS
import DataSynchronizer from 'osh-js/core/timesync/DataSynchronizer';
import {Mode} from 'osh-js/core/datasource/Mode';

const START_TIME = '2012-06-29T14:32:34.099333251Z';
const END_TIME = '2012-06-29T14:36:54.033333251Z';


const MIN_TIME = '2012-06-29T14:32:34.099333251Z';
const MAX_TIME = '2055-06-29T14:36:54.033333251Z';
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
    mode: Mode.REAL_TIME,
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
    mode: Mode.REAL_TIME,
    dataSources: [
        droneLocationDataSource,
        droneVideoDataSource,
        droneOrientationDataSource,
    ]
});

// connects each DataSource
dataSynchronizer.connect();

droneVideoDataSource.subscribe((message) => displayVideo(message.values), [EventType.DATA])
droneLocationDataSource.subscribe((message) => displayLocation(message.values), [EventType.DATA])
droneOrientationDataSource.subscribe((message) => displayOrientation(message.values), [EventType.DATA])
dataSynchronizer.subscribe((message) => displayError(message.timestamp), [EventType.TIME])

// start streaming
dataSynchronizer.connect();
// #endregion snippet_datasource_synchronized
