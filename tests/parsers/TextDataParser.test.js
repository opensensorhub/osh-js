import TextDataParser from "../../source/core/parsers/TextDataParser";

const TIME_DEF = 'http://www.opengis.net/def/property/OGC/0/SamplingTime';
const t1 = '2024-01-01T00:00:00Z';
const encoding = { type: 'TextEncoding', tokenSeparator: ',', blockSeparator: '\n' };
const time =  { type: 'Time', name: 'time', definition: TIME_DEF };
const temp = { type: 'Quantity', name: 'temp' };
const rec = (...fields) => ({ type: 'DataRecord', name: 'rec', fields });

const parse = (schema, data, enc = encoding) => new TextDataParser(schema, enc).parseDataBlock(data);

describe('TextDataParser', () => {
    test('Time not nested, no root record name', () => {
        const schema = { type: 'DataRecord', fields: [time, temp] };
        const [r] = parse(schema, `${t1},1`);
        expect(r.temp).toBe(1);
        expect(r.timestamp).toBe(Date.parse(t1));
    });

    test('Time not nested, named root record', () => {
        const [r] = parse(rec(time, temp), `${t1},1`);
        expect(r.rec.temp).toBe(1);
        expect(r.timestamp).toBe(Date.parse(t1));
    });

    test('Time nested in a datarecord', () => {
        const schema = rec({type: 'DataRecord', name: 'header', fields: [time]}, temp);
        const [r] = parse(schema, `${t1},1`);
        expect(r.rec.header.time).toBe('2024-01-01T00:00:00.000Z');
        expect(r.timestamp).toBe(Date.parse(t1));
    });

    test('Time nested in a datarecord inside a datarecord', () => {
        const inner = {type: 'DataRecord', name: 'b', fields: [time]};
        const schema = rec({type: 'DataRecord', name: 'a', fields: [inner]}, temp);
        expect(parse(schema, `${t1},1`)[0].timestamp).toBe(Date.parse(t1));
    });
});