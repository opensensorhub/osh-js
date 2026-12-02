/***************************** BEGIN LICENSE BLOCK ***************************

 The contents of this file are subject to the Mozilla Public License, v. 2.0.
 If a copy of the MPL was not distributed with this file, You can obtain one
 at http://mozilla.org/MPL/2.0/.

 Software distributed under the License is distributed on an "AS IS" basis,
 WITHOUT WARRANTY OF ANY KIND, either express or implied. See the License
 for the specific language governing rights and limitations under the License.

 Copyright (C) 2026 Georobotix Inc. All Rights Reserved.

 ******************************* END LICENSE BLOCK ***************************/

import AudioCanvasVisualizer from "../AudioCanvasVisualizer.js";
import {isDefined} from "../../../../../utils/Utils.js";

// the quietest level the meter shows, anything below reading as an empty bar
const FLOOR_DB = -100;

/**
 * A level meter: the RMS level of the audio in dBFS, as a bar with a reading beside it, and an
 * optional squelch threshold marked on it.
 *
 * It measures the **decoded buffer** rather than an analyser node. An analyser sits after the
 * gain in the AudioView graph, so a meter reading one would fall with the volume and collapse to
 * silence the moment anything muted it — useless for driving a squelch, which has to know how
 * loud the signal is regardless of how loud it is being played.
 *
 * @example
 * import AudioLevelCanvasVisualizer from
 *     'osh-js/core/ui/view/audio/visualizer/level/AudioLevelCanvasVisualizer.js';
 *
 * const meter = new AudioLevelCanvasVisualizer({
 *     container: 'level-container',
 *     squelch: -100,
 *     onLevel: (db, gateOpen) => console.log(db, gateOpen)
 * });
 * new AudioView({container: 'audio', visualizers: [meter], layers: [audioLayer]});
 *
 * @extends AudioCanvasVisualizer
 */
class AudioLevelCanvasVisualizer extends AudioCanvasVisualizer {
    /**
     * @param {Object} properties - the properties of the visualizer
     * @param {String} properties.container - the div element to attach to
     * @param {String} [properties.css=''] - the css classes to set
     * @param {Number} [properties.squelch] - the threshold (dBFS) marked on the meter. Levels
     * below it read as closed
     * @param {Function} [properties.onLevel] - function(levelDb, gateOpen) called per frame
     * @param {String} [properties.openColor='#22c55e'] - the bar color above the threshold
     * @param {String} [properties.closedColor='#f59e0b'] - the bar color below it
     * @param {String} [properties.backgroundColor='#1e293b'] - the track color
     * @param {Boolean} [properties.showReading=true] - draw the dBFS reading beside the bar
     */
    constructor(properties) {
        super({
            fftSize: 1024,
            ...properties,
            type: 'time',
            format: 'float'
        });

        this.squelch = isDefined(properties.squelch) ? properties.squelch : FLOOR_DB;
        this.levelDb = FLOOR_DB;
        this.openColor = isDefined(properties.openColor) ? properties.openColor : '#22c55e';
        this.closedColor = isDefined(properties.closedColor) ? properties.closedColor : '#f59e0b';
        this.backgroundColor = isDefined(properties.backgroundColor) ?
            properties.backgroundColor : '#1e293b';
        this.showReading = isDefined(properties.showReading) ? properties.showReading : true;
    }

    /**
     * Sets the threshold the meter marks and reports against.
     * @param {Number} squelch - the threshold (dBFS)
     */
    setSquelch(squelch) {
        this.squelch = squelch;
    }

    /**
     * @return {Number} the level last measured (dBFS)
     */
    getLevelDb() {
        return this.levelDb;
    }

    /**
     * @return {Boolean} whether the level last measured passes the threshold
     */
    isGateOpen() {
        return this.levelDb >= this.squelch;
    }

    draw(decodedSample) {
        this.decodedSample = decodedSample;
        this.sampleNumber++;
        this.levelDb = this.measure(decodedSample.buffer);
        if (isDefined(this.properties.onLevel)) {
            this.properties.onLevel(this.levelDb, this.isGateOpen());
        }
    }

    /**
     * The RMS level of a decoded buffer, across every channel it carries.
     * @private
     * @param {AudioBuffer} buffer - the decoded buffer
     * @return {Number} the level (dBFS), rounded
     */
    measure(buffer) {
        if (!isDefined(buffer) || buffer.length === 0) {
            return FLOOR_DB;
        }
        let sumOfSquares = 0;
        let count = 0;
        for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
            const samples = buffer.getChannelData(channel);
            for (let i = 0; i < samples.length; i++) {
                sumOfSquares += samples[i] * samples[i];
            }
            count += samples.length;
        }
        if (count === 0) {
            return FLOOR_DB;
        }
        const rms = Math.sqrt(sumOfSquares / count);
        return Math.round(20 * Math.log10(Math.max(1e-5, rms)));
    }

    render() {
        const ctx = this.canvasCtx;
        const w = this.canvas.width;
        const h = this.canvas.height;
        if (!ctx || w <= 0 || h <= 0) {
            return;
        }

        const gateOpen = this.isGateOpen();
        const ratio = Math.max(0, Math.min(1, (this.levelDb - FLOOR_DB) / -FLOOR_DB));
        const readingWidth = this.showReading ? 62 : 0;
        const barWidth = Math.max(0, w - readingWidth);
        const barHeight = Math.max(6, Math.min(12, h - 4));
        const barTop = Math.round((h - barHeight) / 2);

        ctx.clearRect(0, 0, w, h);

        ctx.fillStyle = this.backgroundColor;
        ctx.fillRect(0, barTop, barWidth, barHeight);

        ctx.fillStyle = gateOpen ? this.openColor : this.closedColor;
        ctx.fillRect(0, barTop, Math.round(barWidth * ratio), barHeight);

        // the threshold, marked where the gate opens
        if (this.squelch > FLOOR_DB) {
            const squelchRatio = Math.max(0, Math.min(1, (this.squelch - FLOOR_DB) / -FLOOR_DB));
            ctx.fillStyle = '#e2e8f0';
            ctx.fillRect(Math.round(barWidth * squelchRatio), barTop - 2, 1, barHeight + 4);
        }

        if (this.showReading) {
            ctx.fillStyle = gateOpen ? '#cbd5e1' : '#94a3b8';
            ctx.font = '10px Consolas, monospace';
            ctx.textAlign = 'right';
            ctx.fillText(this.levelDb + ' dBFS', w, barTop + barHeight - 1);
            ctx.textAlign = 'left';
        }
    }

    reset() {
        this.levelDb = FLOOR_DB;
        this.sampleNumber = 0;
        if (isDefined(this.canvasCtx)) {
            this.canvasCtx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        }
    }
}

export default AudioLevelCanvasVisualizer;
