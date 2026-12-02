import HeatMapLayer from 'osh-js/core/ui/layer/HeatMapLayer.js';
import LeafletView from 'osh-js/core/ui/view/map/LeafletView.js';
import ConSysApi from 'osh-js/core/datasource/consysapi/ConSysApi.datasource.js';
import DataSynchronizer from 'osh-js/core/timesync/DataSynchronizer';
import {Mode} from 'osh-js/core/datasource/Mode';


const REPLAY_SPEED = 2.0;

const heatmapConfig = {
    radius: 30,
    blur: 20,
    maxIntensity: 1.0,
    maxPoints: 100,
    opacity: 0.6,
    gradient: {0.2: '#0000ff', 0.4: '#00ffff', 0.6: '#00ff00', 0.8: '#ffff00', 1.0: '#ff0000'}
};

const TEN_MINUTE_MS = 2 * 60 * 1000;
const minTime = new Date(Date.now() - TEN_MINUTE_MS).toISOString();

let locationDataSource = new ConSysApi('Predator UAV (MISB simulated RT)', {
    endpointUrl: 'api.georobotix.io/ogc/t18/api',
    tls: true,
    startTime: minTime,
    endTime: (new Date(Date.now()).toISOString()),
    minTime: minTime,
    maxTime: (new Date(Date.now()).toISOString()),
    mode: Mode.REPLAY,
    replaySpeed: REPLAY_SPEED,
    prefetchBatchDuration: 10000,
    prefetchBatchSize: 250,
    resource: '/datastreams/o7pce3e60s0ie/observations',
    responseFormat: 'application/swe+json',
    timeShift: -16000
});

const dataSynchronizer = new DataSynchronizer({
    startTime: minTime,
    endTime: (new Date(Date.now()).toISOString()),
    minTime: minTime,
    maxTime: (new Date(Date.now()).toISOString()),
    replaySpeed: REPLAY_SPEED,
    dataSources: [locationDataSource]
});

let leafletHeatmapLayer = new HeatMapLayer({
    dataSourceId: locationDataSource.id,
    getLocation: {
        dataSourceIds : [locationDataSource.getId()],
        handler: (rec) => ({
            x: rec.location.lon + (Math.random() - 0.5) * 0.02,
            y: rec.location.lat + (Math.random() - 0.5) * 0.02
        })
    },
    getIntensity: {
        dataSourceIds : [locationDataSource.getId()],
        handler: (rec) => {
            return Math.random();
        }
    },
    ...heatmapConfig
});

let leafletView = new LeafletView({
    container: 'leafletMap',
    layers: [leafletHeatmapLayer],
    autoZoomOnFirstMarker: false,
    initialView: {
        lat: 34.706554163576364,
        lon: -86.68942354931004,
        zoom: 12
    }
});

dataSynchronizer.connect();
