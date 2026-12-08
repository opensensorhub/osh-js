// create data source for Android phone camera
import {Mode} from 'osh-js/core/datasource/Mode';
import DataSynchronizer from "osh-js/core/timesync/DataSynchronizer";
import ConSysApi from "osh-js/core/datasource/consysapi/ConSysApi.datasource";
import {EventType} from "osh-js/core/event/EventType";

const replayButtonElt = document.getElementById("replay");
const realtimeButtonElt = document.getElementById("realtime");
const dataContentElt = document.getElementById("data-content");
const masterTimeElt = document.getElementById("master-time");

const MODE = Mode.REPLAY;
const START_TIME =(new Date(Date.now() - 60 * 1000 * 5).toISOString());
const END_TIME = (new Date(Date.now()).toISOString());
const REPLAY_SPEED = 1.0;

const tls = true;

const mqttProps = {
    shared: true,
    prefix: '/api',
    endpointUrl: 'api.georobotix.io:443/ogc/t18'
};

const commonDatasourceOpts = {
    endpointUrl: 'api.georobotix.io/ogc/t18/api',
    protocol: 'mqtt',
    mqttOpts: mqttProps,
    tls: tls,
    startTime: START_TIME,
    endTime: END_TIME,
    minTime: START_TIME,
    maxTime: END_TIME,
    mode: MODE,
    prefetchBatchDuration: 10000,
    prefetchBatchSize: 50
};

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

const consysapiDataSynchronizer = new DataSynchronizer({
    replaySpeed: REPLAY_SPEED,
    masterTimeRefreshRate: 1,
    startTime: START_TIME,
    endTime: END_TIME,
    dataSources: [
        // droneOrientationDataSource,
        droneLocationDataSource
    ]
});

async function startConSysApiExample() {
    replayButtonElt.onclick = async () => {
        await consysapiDataSynchronizer.setMode(Mode.REPLAY);
        replayButtonElt.disabled = true;
        realtimeButtonElt.disabled = false;
        await consysapiDataSynchronizer.connect();
    }

    realtimeButtonElt.onclick = async () => {
        await consysapiDataSynchronizer.setMode(Mode.REAL_TIME);
        realtimeButtonElt.disabled = true;
        replayButtonElt.disabled = false;

        await consysapiDataSynchronizer.connect();
    }
    
    consysapiDataSynchronizer.subscribe(message => displayData(message), [EventType.DATA]);
    consysapiDataSynchronizer.subscribe(message => displayMasterTime(message), [EventType.MASTER_TIME]);
}

startConSysApiExample()

function displayData(data) {
    const values = data.values;
    // dataContentElt.innerText = values[0].data.time;
    dataContentElt.innerText = JSON.stringify(values,null,2) + "\n";
}

function displayMasterTime(message) {
    masterTimeElt.innerText = new Date(message.timestamp).toISOString();
}
