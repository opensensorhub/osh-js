/***************************** BEGIN LICENSE BLOCK ***************************

 The contents of this file are subject to the Mozilla Public License, v. 2.0.
 If a copy of the MPL was not distributed with this file, You can obtain one
 at http://mozilla.org/MPL/2.0/.

 Software distributed under the License is distributed on an "AS IS" basis,
 WITHOUT WARRANTY OF ANY KIND, either express or implied. See the License
 for the specific language governing rights and limitations under the License.

 Copyright (C) 2026 Georobotix Inc. All Rights Reserved.

 ******************************* END LICENSE BLOCK ***************************/

import {isDefined} from "../../../utils/Utils.js";
import SdrComponentView from "./SdrComponentView.js";

// the band of the spectrum canvas reserved below the plot for the frequency axis
export const PLOT_TOP = 10;
export const PLOT_BOTTOM_MARGIN = 28;

/**
 * The spectrum analyzer: amplitude against frequency, with a dBFS grid, a frequency grid and
 * axis, the center and tuned frequency markers, a peak hold trace and a hover crosshair.
 *
 * @example
 * import SdrSpectrumView from 'osh-js/core/ui/view/sdr/SdrSpectrumView.js';
 *
 * const spectrum = new SdrSpectrumView({
 *     container: 'spectrum-container',
 *     layers: [spectrumLayer],
 *     peakHold: true,
 *     onTune: (frequencyHz) => console.log(frequencyHz)
 * });
 *
 * @extends SdrComponentView
 */
class SdrSpectrumView extends SdrComponentView {
    /**
     * @param {Object} properties - the properties of the view
     * @param {String} properties.container - the div element to attach to
     * @param {Object[]} [properties.layers=[]] - the 'sdr' layers to read
     * @param {SdrModel} [properties.model] - the model to share with the other SDR views
     * @param {Boolean} [properties.peakHold=true] - display the peak hold trace
     * @param {Number} [properties.height=215] - the height (px) of the canvas
     * @param {Boolean} [properties.showHeader=true] - display the title and the hover readout
     * @param {Boolean} [properties.clickToTune=true] - tune by clicking the spectrum
     * @param {Function} [properties.onTune] - function(frequencyHz) called on a click to tune
     */
    constructor(properties) {
        super(properties);
        const props = isDefined(properties) ? properties : {};

        this.peakHold = isDefined(props.peakHold) ? props.peakHold : true;
        this.canvasHeight = isDefined(props.height) ? props.height : 215;
        this.showHeader = isDefined(props.showHeader) ? props.showHeader : true;
        this.clickToTune = isDefined(props.clickToTune) ? props.clickToTune : true;

        // hover state
        this.tooltipVisible = false;
        this.tooltipX = -1;
        this.tooltipY = -1;

        this.animationFrameId = null;
        this.resizeObserver = null;

        this.buildDom();
        this.onResize();
        this.startRenderLoop();

        if (isDefined(window.ResizeObserver)) {
            this.resizeObserver = new ResizeObserver(() => this.onResize());
            this.resizeObserver.observe(this.elementDiv);
        }
    }

    /**
     * @private
     */
    buildDom() {
        const root = this.elementDiv;
        root.classList.add('sdr-canvas-wrapper');

        if (this.showHeader) {
            const header = this.ui.createElement('div', 'sdr-canvas-header', root);
            this.ui.createElement('span', 'sdr-canvas-title', header,
                'RF Spectrum Analyzer (Amplitude vs Frequency)');
            this.hoverReadout = this.ui.createElement('span', 'sdr-hover-readout', header, '');
        }

        this.canvas = this.ui.createElement('canvas', 'sdr-canvas', root);
        this.canvas.height = this.canvasHeight;

        this.canvas.addEventListener('mousemove', (event) => this.onMouseMove(event));
        this.canvas.addEventListener('mouseleave', () => this.onMouseLeave());
        this.canvas.addEventListener('click', (event) => this.onClick(event));
    }

    // ------------------------------------------------------------------ rendering

    /**
     * @private
     */
    startRenderLoop() {
        const loop = () => {
            if (!isDefined(this.canvas)) {
                return;
            }
            // the frame rate is only recomputed by an incoming record, so a stream that fell
            // silent would keep reading its last rate. Drop it to zero once nothing arrives
            this.model.checkIdle();
            this.render();
            this.animationFrameId = requestAnimationFrame(loop);
        };
        this.animationFrameId = requestAnimationFrame(loop);
    }

    /**
     * Draws the spectrum analyzer: grids, axis, markers, peak hold trace and spectrum trace.
     */
    render() {
        const canvas = this.canvas;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const w = canvas.width;
        const h = canvas.height;
        if (w <= 0 || h <= 0) return;

        const model = this.model;

        ctx.fillStyle = '#06090e';
        ctx.fillRect(0, 0, w, h);

        const min = model.minDb;
        const max = model.maxDb;
        const dbRange = Math.max(1, max - min);

        // the plot area, the band below it carrying the frequency axis
        const plotTop = PLOT_TOP;
        const plotBottom = h - PLOT_BOTTOM_MARGIN;
        const plotHeight = Math.max(1, plotBottom - plotTop);

        // dBFS horizontal grid lines
        ctx.strokeStyle = '#172033';
        ctx.lineWidth = 1;
        ctx.font = 'bold 10px monospace';
        ctx.fillStyle = '#94a3b8';

        const stepDb = dbRange <= 40 ? 10 : dbRange <= 80 ? 20 : 30;
        const startDb = Math.ceil(min / stepDb) * stepDb;
        for (let db = startDb; db <= max; db += stepDb) {
            const y = plotBottom - ((db - min) / dbRange) * plotHeight;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
            ctx.fillText(`${db} dB`, 6, y - 3);
        }

        // frequency vertical grid lines
        const spanHz = model.sampleRateHz;
        const startFrequencyHz = model.getStartFrequencyHz();
        const numDivs = 8;
        for (let f = 0; f <= numDivs; f++) {
            const x = (f / numDivs) * w;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, plotBottom);
            ctx.stroke();
        }

        // frequency axis baseline
        ctx.strokeStyle = '#334155';
        ctx.beginPath();
        ctx.moveTo(0, plotBottom);
        ctx.lineTo(w, plotBottom);
        ctx.stroke();

        // frequency axis ticks, the unit being carried by the axis label below them
        for (let f = 0; f <= numDivs; f++) {
            const x = (f / numDivs) * w;
            const frequencyAtX = (startFrequencyHz + (f / numDivs) * spanHz) / 1e6;
            ctx.textAlign = f === 0 ? 'left' : (f === numDivs ? 'right' : 'center');
            const labelX = f === 0 ? 4 : (f === numDivs ? w - 4 : x);
            ctx.fillText(frequencyAtX.toFixed(3), labelX, plotBottom + 13);
        }

        ctx.font = 'bold 12px sans-serif';
        ctx.fillStyle = '#38bdf8';
        ctx.textAlign = 'center';
        ctx.fillText('MHz', w / 2.0, h - 3);
        ctx.textAlign = 'left';

        // center frequency marker
        ctx.save();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(w / 2.0, 0);
        ctx.lineTo(w / 2.0, plotBottom);
        ctx.stroke();
        ctx.restore();

        // tuned frequency marker, drawn when the tuning sits inside the span but off its center
        const tunedHz = model.tuneMhz * 1e6;
        if (tunedHz >= startFrequencyHz && tunedHz <= startFrequencyHz + spanHz
            && Math.abs(tunedHz - model.centerFrequencyHz) > 100) {
            const tunedX = ((tunedHz - startFrequencyHz) / spanHz) * w;
            ctx.save();
            ctx.strokeStyle = '#f43f5e';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([2, 2]);
            ctx.beginPath();
            ctx.moveTo(tunedX, 0);
            ctx.lineTo(tunedX, plotBottom);
            ctx.stroke();
            ctx.fillStyle = '#f43f5e';
            ctx.font = 'bold 9px monospace';
            ctx.fillText(model.tuneMhz.toFixed(3), Math.min(Math.max(tunedX + 4, 4), w - 65), 14);
            ctx.restore();
        }

        const bins = model.smoothedBins;
        if (bins === null || bins.length < 2) {
            ctx.fillStyle = '#64748b';
            ctx.font = '13px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Awaiting SDR RF spectrum data...', w / 2, (plotTop + plotBottom) / 2);
            ctx.textAlign = 'left';
            return;
        }

        const count = bins.length;
        const denom = count - 1;

        // peak hold trace
        if (this.peakHold && model.peakHoldBins !== null) {
            ctx.beginPath();
            for (let i = 0; i < count; i++) {
                const x = (i / denom) * w;
                const value = Math.max(min, Math.min(max, model.peakHoldBins[i]));
                const y = plotBottom - ((value - min) / dbRange) * plotHeight;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
            ctx.lineWidth = 1.0;
            ctx.stroke();
        }

        // spectrum fill polygon
        ctx.beginPath();
        ctx.moveTo(0, plotBottom);
        for (let i = 0; i < count; i++) {
            const x = (i / denom) * w;
            const value = Math.max(min, Math.min(max, bins[i]));
            const y = plotBottom - ((value - min) / dbRange) * plotHeight;
            ctx.lineTo(x, y);
        }
        ctx.lineTo(w, plotBottom);
        ctx.closePath();

        const gradient = ctx.createLinearGradient(0, plotTop, 0, plotBottom);
        gradient.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
        gradient.addColorStop(0.5, 'rgba(14, 165, 233, 0.15)');
        gradient.addColorStop(1, 'rgba(14, 165, 233, 0.0)');
        ctx.fillStyle = gradient;
        ctx.fill();

        // spectrum trace
        ctx.save();
        ctx.shadowColor = '#00f5d4';
        ctx.shadowBlur = 4;
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
            const x = (i / denom) * w;
            const value = Math.max(min, Math.min(max, bins[i]));
            const y = plotBottom - ((value - min) / dbRange) * plotHeight;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = '#00f5d4';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();

        // hover crosshair, kept out of the frequency axis band
        if (this.tooltipVisible && this.tooltipX >= 0 && this.tooltipY >= 0 && this.tooltipY <= plotBottom) {
            ctx.save();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
            ctx.setLineDash([2, 3]);
            ctx.beginPath();
            ctx.moveTo(this.tooltipX, 0);
            ctx.lineTo(this.tooltipX, plotBottom);
            ctx.moveTo(0, this.tooltipY);
            ctx.lineTo(w, this.tooltipY);
            ctx.stroke();
            ctx.restore();
        }
    }

    onResize() {
        if (!isDefined(this.canvas)) {
            return;
        }
        // the canvas itself measures 0 before it is laid out, so fall back to its wrapper: a
        // backing store sized off a stale width is what skews the grid spacing against the trace
        const measured = this.canvas.clientWidth
            || (this.canvas.parentElement && this.canvas.parentElement.clientWidth)
            || 600;
        const width = Math.max(300, Math.round(measured));
        if (this.canvas.width !== width) {
            this.canvas.width = width;
        }
    }

    // ------------------------------------------------------------------ interactions

    /**
     * Converts a mouse position into canvas coordinates. The canvas is laid out by css but drawn
     * in its own backing store pixels, and the two only agree when the layout width happens to
     * match: without scaling, the crosshair drifts away from the cursor.
     * @private
     */
    toCanvasCoordinates(event) {
        const rect = this.canvas.getBoundingClientRect();
        const scaleX = rect.width > 0 ? this.canvas.width / rect.width : 1;
        const scaleY = rect.height > 0 ? this.canvas.height / rect.height : 1;
        return {
            x: (event.clientX - rect.left) * scaleX,
            y: (event.clientY - rect.top) * scaleY
        };
    }

    onMouseMove(event) {
        const {x, y} = this.toCanvasCoordinates(event);
        this.tooltipVisible = true;
        this.tooltipX = x;
        this.tooltipY = y;

        if (!isDefined(this.hoverReadout)) {
            return;
        }
        const mhz = (this.model.frequencyAtRatio(x / this.canvas.width) / 1e6).toFixed(4);
        // the amplitude is only read off the plot area, the band below it being the frequency axis
        const plotBottom = this.canvas.height - PLOT_BOTTOM_MARGIN;
        const plotHeight = Math.max(1, plotBottom - PLOT_TOP);
        const clampedY = Math.max(PLOT_TOP, Math.min(plotBottom, y));
        const dbRange = Math.max(1, this.model.maxDb - this.model.minDb);
        const dbAtY = this.model.maxDb - ((clampedY - PLOT_TOP) / plotHeight) * dbRange;
        this.hoverReadout.innerText = `${mhz} MHz | ${dbAtY.toFixed(1)} dBFS`;
    }

    onMouseLeave() {
        this.tooltipVisible = false;
        if (isDefined(this.hoverReadout)) {
            this.hoverReadout.innerText = '';
        }
    }

    onClick(event) {
        if (!this.clickToTune) {
            return;
        }
        const {x} = this.toCanvasCoordinates(event);
        const frequencyHz = this.model.frequencyAtRatio(x / this.canvas.width);
        if (isDefined(this.properties.onTune)) {
            this.properties.onTune(Math.round(frequencyHz));
        }
        this.model.emit('tuneRequest', parseFloat((frequencyHz / 1e6).toFixed(4)));
    }

    // ------------------------------------------------------------------ lifecycle

    destroy() {
        if (this.animationFrameId !== null) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
        if (this.resizeObserver !== null) {
            this.resizeObserver.disconnect();
            this.resizeObserver = null;
        }
        this.canvas = undefined;
        super.destroy();
    }
}

export default SdrSpectrumView;
