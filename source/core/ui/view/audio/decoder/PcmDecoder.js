/***************************** BEGIN LICENSE BLOCK ***************************

 The contents of this file are subject to the Mozilla Public License, v. 2.0.
 If a copy of the MPL was not distributed with this file, You can obtain one
 at http://mozilla.org/MPL/2.0/.

 Software distributed under the License is distributed on an "AS IS" basis,
 WITHOUT WARRANTY OF ANY KIND, either express or implied. See the License
 for the specific language governing rights and limitations under the License.

 Copyright (C) 2026 Georobotix Inc. All Rights Reserved.

 ******************************* END LICENSE BLOCK ***************************/

import {isDefined} from "../../../../utils/Utils.js";

// the codecs this decoder answers to, as a record may report its compression
const PCM_CODECS = ['pcm_s16le', 'pcm_s16be', 'pcm_s16', 's16le', 's16be', 'pcm', 'raw'];

/**
 * @param {String} codec - the codec a record reports, or the view was configured with
 * @return {Boolean} whether the PcmDecoder handles it
 */
export function isPcmCodec(codec) {
    return isDefined(codec) && PCM_CODECS.includes(String(codec).toLowerCase());
}

/**
 * Normalizes the many shapes a PCM payload arrives in into bytes. A driver may hand over a typed
 * array, an ArrayBuffer, an array of byte values or a base64 string.
 * @param {any} raw - the payload
 * @return {Uint8Array|null} the bytes, or null when the payload holds none
 */
export function toBytes(raw) {
    if (!isDefined(raw)) {
        return null;
    }
    if (raw instanceof Uint8Array) {
        return raw;
    }
    if (ArrayBuffer.isView(raw)) {
        return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    }
    if (raw instanceof ArrayBuffer) {
        return new Uint8Array(raw);
    }
    if (Array.isArray(raw)) {
        if (raw.length === 0) {
            return null;
        }
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) {
            bytes[i] = raw[i] & 0xff;
        }
        return bytes;
    }
    if (typeof raw === 'string') {
        try {
            const binary = atob(raw);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) {
                bytes[i] = binary.charCodeAt(i);
            }
            return bytes;
        } catch (e) {
            return null;
        }
    }
    // a wrapper object, as some parsers produce: {data: <typed array>}
    if (typeof raw === 'object' && isDefined(raw.data)) {
        return toBytes(raw.data);
    }
    return null;
}

/**
 * Decoder for uncompressed signed 16 bits mono PCM.
 *
 * It sits beside FfmpegAudio and WebCodecApi and answers to the same contract, so an AudioView
 * plays PCM the same way it plays an encoded stream. Unlike those two it decodes nothing: the
 * samples are already linear, so the only work is scaling them to the floats the Web Audio API
 * takes.
 *
 * Drivers that demodulate in place (an SDR receiver, for one) publish exactly this, which is why
 * it is worth a decoder of its own rather than a special case inside the view.
 *
 * @example
 * import AudioView from 'osh-js/core/ui/view/audio/AudioView.js';
 *
 * new AudioView({
 *     container: 'audio-container',
 *     codec: 'pcm_s16le',
 *     layers: [new AudioDataLayer({
 *         dataSourceId: audioDataSource.id,
 *         getFrameData:  (rec) => rec.audioData,
 *         getSampleRate: (rec) => rec.sampleRate,
 *         getTimestamp:  (rec) => rec.timestamp
 *     })]
 * });
 */
class PcmDecoder {
    /**
     * @param {Object} properties - the decoder properties
     * @param {AudioContext} properties.audioCtx - the context the buffers are created on
     * @param {String} [properties.codec='pcm_s16le'] - the PCM flavour, its suffix giving the
     * byte order when a record does not
     */
    constructor(properties) {
        this.audioCtx = properties.audioCtx;
        this.codec = isDefined(properties.codec) ? String(properties.codec).toLowerCase() : 'pcm_s16le';
        // only an explicit big endian codec switches the byte order: PCM is little endian by far
        // the most often, and a record saying nothing is taken to be
        this.littleEndian = !this.codec.endsWith('be');
    }

    /**
     * Turns one PCM record into an AudioBuffer and hands it on.
     * @param {Object} value - the audio record, as the AudioDataLayer reports it
     * @param {Number} timestamp - the record timestamp
     */
    async decode(value, timestamp) {
        const payload = isDefined(value.frameData) ? value.frameData : value;

        // already linear floats: the samples need no scaling at all. This is what the view's
        // former 'raw' path took, and it is kept so that it still means that
        if (payload instanceof Float32Array) {
            this.decodeFloat32(payload, value, timestamp);
            return;
        }

        const bytes = toBytes(payload);
        if (bytes === null) {
            return;
        }

        const sampleCount = Math.floor(bytes.byteLength / 2);
        if (sampleCount === 0) {
            return;
        }

        const sampleRate = this.sampleRateOf(value);
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        let audioBuffer;
        try {
            audioBuffer = this.audioCtx.createBuffer(1, sampleCount, sampleRate);
        } catch (e) {
            console.warn('[PcmDecoder] could not create a buffer at ' + sampleRate + ' Hz:', e);
            return;
        }

        const target = audioBuffer.getChannelData(0);
        for (let i = 0; i < sampleCount; i++) {
            target[i] = view.getInt16(i * 2, this.littleEndian) / 32768.0;
        }

        this.onDecodedBuffer(audioBuffer, timestamp);
    }

    /**
     * Wraps already linear samples.
     * @private
     */
    decodeFloat32(samples, value, timestamp) {
        if (samples.length === 0) {
            return;
        }
        const audioBuffer = this.audioCtx.createBuffer(1, samples.length, this.sampleRateOf(value));
        audioBuffer.copyToChannel(samples, 0, 0);
        this.onDecodedBuffer(audioBuffer, timestamp);
    }

    /**
     * @private
     * @return {Number} the sample rate of a record, the context's when it reports none
     */
    sampleRateOf(value) {
        return (isDefined(value.sampleRate) && value.sampleRate > 0) ?
            value.sampleRate : this.audioCtx.sampleRate;
    }

    onDecodedBuffer(decodedBuffer, timestamp) {}

    reset() {}
}

export default PcmDecoder;
