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
 * Decoder for uncompressed signed 16 bits PCM, mono or interleaved stereo.
 *
 * It sits beside FfmpegAudio and WebCodecApi and answers to the same contract, so an AudioView
 * plays PCM the same way it plays an encoded stream. Unlike those two it decodes nothing: the
 * samples are already linear, so the work is scaling them to the floats the Web Audio API takes
 * and splitting the interleaved channels apart.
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
 *         getChannels:   (rec) => rec.channels,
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
     * @param {Number} [properties.channels=1] - the channel count assumed when a record carries none
     */
    constructor(properties) {
        this.audioCtx = properties.audioCtx;
        this.codec = isDefined(properties.codec) ? String(properties.codec).toLowerCase() : 'pcm_s16le';
        this.channels = isDefined(properties.channels) ? properties.channels : 1;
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

        // already linear floats: the samples need no scaling, only splitting by channel. This is
        // what the view's former 'raw' path took, and it is kept so that it still means that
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

        const channels = this.channelCountOf(value);
        const sampleRate = (isDefined(value.sampleRate) && value.sampleRate > 0) ?
            value.sampleRate : this.audioCtx.sampleRate;
        // an interleaved frame carries one sample per channel per frame
        const frameCount = Math.floor(sampleCount / channels);
        if (frameCount === 0) {
            return;
        }

        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        let audioBuffer;
        try {
            audioBuffer = this.audioCtx.createBuffer(channels, frameCount, sampleRate);
        } catch (e) {
            console.warn('[PcmDecoder] could not create a buffer for ' + channels
                + ' channels at ' + sampleRate + ' Hz:', e);
            return;
        }

        // de-interleave: the samples arrive L,R,L,R... and each channel wants its own array
        for (let channel = 0; channel < channels; channel++) {
            const target = audioBuffer.getChannelData(channel);
            for (let frame = 0; frame < frameCount; frame++) {
                const byteOffset = ((frame * channels) + channel) * 2;
                target[frame] = view.getInt16(byteOffset, this.littleEndian) / 32768.0;
            }
        }

        this.onDecodedBuffer(audioBuffer, timestamp);
    }

    /**
     * Wraps already linear samples, de-interleaving them when the record reports two channels.
     * @private
     */
    decodeFloat32(samples, value, timestamp) {
        if (samples.length === 0) {
            return;
        }
        const channels = this.channelCountOf(value);
        const frameCount = Math.floor(samples.length / channels);
        if (frameCount === 0) {
            return;
        }
        const sampleRate = (isDefined(value.sampleRate) && value.sampleRate > 0) ?
            value.sampleRate : this.audioCtx.sampleRate;

        const audioBuffer = this.audioCtx.createBuffer(channels, frameCount, sampleRate);
        if (channels === 1) {
            audioBuffer.copyToChannel(samples.subarray(0, frameCount), 0, 0);
        } else {
            for (let channel = 0; channel < channels; channel++) {
                const target = audioBuffer.getChannelData(channel);
                for (let frame = 0; frame < frameCount; frame++) {
                    target[frame] = samples[(frame * channels) + channel];
                }
            }
        }
        this.onDecodedBuffer(audioBuffer, timestamp);
    }

    /**
     * @private
     * @return {Number} the channel count of a record, 1 or 2
     */
    channelCountOf(value) {
        const reported = isDefined(value.channels) ? value.channels : this.channels;
        const count = Number(reported);
        if (isNaN(count) || count < 1) {
            return 1;
        }
        // the Web Audio API takes more, but an interleaved PCM feed in the wild is mono or stereo
        return Math.min(2, Math.floor(count));
    }

    onDecodedBuffer(decodedBuffer, timestamp) {}

    reset() {}
}

export default PcmDecoder;
