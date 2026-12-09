import TimeSeriesDatasource from "osh-js/core/datasource/TimeSeries.datasource";

class DummyDataSource extends TimeSeriesDatasource {
    constructor(name, properties) {
        super(name, {
            reconnectTimeout: 1000 * 5, // default if not defined into properties
            type: 'SosGetResult',
            ...properties
        }, new Worker(new URL('./DummyDataSource.worker.js', import.meta.url), { type: 'module' }));
    }
}

export default DummyDataSource;
