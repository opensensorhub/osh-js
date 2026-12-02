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

/**
 * The waterfall spectrogram: history against frequency, one row drawn per spectrum frame and
 * coloured against the same dB window the spectrum is drawn in.
 *
 * A row is drawn as the model reports a frame rather than on an animation frame, so the history
 * follows the data rather than the display: a stream running faster than the display still
 * scrolls one row per frame, and a stalled stream stops scrolling instead of smearing.
 *
 * @example
 * import SdrWaterfallView from 'osh-js/core/ui/view/sdr/SdrWaterfallView.js';
 *
 * const waterfall = new SdrWaterfallView({
 *     container: 'waterfall-container',
 *     layers: [spectrumLayer],
 *     colorPalette: 'viridis'
 * });
 *
 * @extends SdrComponentView
 */
class SdrWaterfallView extends SdrComponentView {
    /**
     * @param {Object} properties - the properties of the view
     * @param {String} properties.container - the div element to attach to
     * @param {Object[]} [properties.layers=[]] - the 'sdr' layers to read
     * @param {SdrModel} [properties.model] - the model to share with the other SDR views
     * @param {String} [properties.colorPalette='heat'] - 'heat', 'viridis', 'jet' or 'cool'
     * @param {Number} [properties.waterfallSpeed=2] - the pixel rows drawn per spectrum frame
     * @param {Number} [properties.height=160] - the height (px) of the canvas
     * @param {Boolean} [properties.showHeader=true] - display the title and the dB legend
     * @param {Boolean} [properties.clickToTune=true] - tune by clicking the waterfall
     * @param {Function} [properties.onTune] - function(frequencyHz) called on a click to tune
     */
    constructor(properties) {
        super(properties);
        const props = isDefined(properties) ? properties : {};

        this.colorPalette = isDefined(props.colorPalette) ? props.colorPalette : 'heat';
        this.waterfallSpeed = isDefined(props.waterfallSpeed) ? props.waterfallSpeed : 2;
        this.canvasHeight = isDefined(props.height) ? props.height : 160;
        this.showHeader = isDefined(props.showHeader) ? props.showHeader : true;
        this.clickToTune = isDefined(props.clickToTune) ? props.clickToTune : true;

        this.paletteRgb = new Uint8Array(256 * 3);
        this.initPalette(this.colorPalette);
        this.rowCanvas = null;
        this.rowCtx = null;
        this.resizeObserver = null;
        this.legendLabels = {};

        this.buildDom();
        this.onResize();
        this.clear();

        this.observe('frame', (model, bins) => this.renderRow(bins));
        this.observe('reset', () => this.clear());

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
                'Waterfall Spectrogram (History vs Frequency)');
            this.hoverReadout = this.ui.createElement('span', 'sdr-hover-readout', header, '');
            const legend = this.ui.createElement('div', 'sdr-legend', header);
            this.minDbLabel = this.ui.createElement('span', 'sdr-legend-label', legend,
                this.model.minDb + ' dB');
            this.ui.createElement('div', 'sdr-legend-gradient', legend);
            this.maxDbLabel = this.ui.createElement('span', 'sdr-legend-label', legend,
                this.model.maxDb + ' dB');
        }

        this.canvas = this.ui.createElement('canvas', 'sdr-canvas', root);
        this.canvas.height = this.canvasHeight;
        this.canvas.addEventListener('mousemove', (event) => this.onMouseMove(event));
        this.canvas.addEventListener('mouseleave', () => this.onMouseLeave());
        this.canvas.addEventListener('click', (event) => this.onClick(event));
    }

    // ------------------------------------------------------------------ palette

    /**
     * Builds the 256 RGB entries lookup table used to color the waterfall.
     * @param {String} scheme - 'heat', 'viridis', 'jet' or 'cool'
     */
    initPalette(scheme) {
        for (let i = 0; i < 256; i++) {
            const norm = i / 255.0;
            let r = 0;
            let g = 0;
            let b = 0;

            if (scheme === 'viridis') {
                r = Math.floor(255 * (0.28 + 0.72 * norm * norm));
                g = Math.floor(255 * (0.05 + 0.95 * Math.sin(norm * Math.PI * 0.9)));
                b = Math.floor(255 * (0.45 + 0.55 * (1.0 - norm)));
            } else if (scheme === 'jet') {
                const fourVal = 4 * norm;
                r = Math.min(255, Math.max(0, Math.floor(255 * (1.5 - Math.abs(fourVal - 3)))));
                g = Math.min(255, Math.max(0, Math.floor(255 * (1.5 - Math.abs(fourVal - 2)))));
                b = Math.min(255, Math.max(0, Math.floor(255 * (1.5 - Math.abs(fourVal - 1)))));
            } else if (scheme === 'cool') {
                r = Math.floor(255 * norm);
                g = Math.floor(255 * (1.0 - norm));
                b = 255;
            } else {
                // standard RF heat: navy -> blue -> cyan -> green -> yellow -> orange -> red -> white
                if (norm < 0.15) {
                    const t = norm / 0.15;
                    r = Math.floor(10 * t);
                    g = Math.floor(15 * t);
                    b = Math.floor(40 + 120 * t);
                } else if (norm < 0.35) {
                    const t = (norm - 0.15) / 0.2;
                    r = Math.floor(10 + 20 * t);
                    g = Math.floor(15 + 185 * t);
                    b = Math.floor(160 + 95 * t);
                } else if (norm < 0.55) {
                    const t = (norm - 0.35) / 0.2;
                    r = Math.floor(30 + 30 * t);
                    g = Math.floor(200 + 40 * t);
                    b = Math.floor(255 * (1.0 - t));
                } else if (norm < 0.75) {
                    const t = (norm - 0.55) / 0.2;
                    r = Math.floor(60 + 195 * t);
                    g = Math.floor(240 + 15 * t);
                    b = 0;
                } else if (norm < 0.9) {
                    const t = (norm - 0.75) / 0.15;
                    r = 255;
                    g = Math.floor(255 * (1.0 - 0.7 * t));
                    b = 0;
                } else {
                    const t = (norm - 0.9) / 0.1;
                    r = 255;
                    g = Math.floor(76 + 179 * t);
                    b = Math.floor(255 * t);
                }
            }

            this.paletteRgb[i * 3] = Math.min(255, Math.max(0, r));
            this.paletteRgb[i * 3 + 1] = Math.min(255, Math.max(0, g));
            this.paletteRgb[i * 3 + 2] = Math.min(255, Math.max(0, b));
        }
    }

    /**
     * Changes the waterfall color palette.
     * @param {String} scheme - 'heat', 'viridis', 'jet' or 'cool'
     */
    setColorPalette(scheme) {
        this.colorPalette = scheme;
        this.initPalette(scheme);
    }

    // ------------------------------------------------------------------ rendering

    /**
     * Scrolls the waterfall down and draws the given spectrum frame as its new top row.
     * @param {Float32Array} bins - the spectrum amplitude bins
     */
    renderRow(bins) {
        const canvas = this.canvas;
        if (!isDefined(canvas) || !isDefined(bins)) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const w = canvas.width;
        const h = canvas.height;
        if (w <= 0 || h <= 0) return;

        this.refreshLegend();

        const speed = this.waterfallSpeed;
        ctx.drawImage(canvas, 0, 0, w, h - speed, 0, speed, w, h - speed);

        if (this.rowCanvas === null) {
            this.rowCanvas = document.createElement('canvas');
        }
        if (this.rowCanvas.width !== w) {
            this.rowCanvas.width = w;
            this.rowCanvas.height = 1;
            this.rowCtx = this.rowCanvas.getContext('2d');
        }
        if (!this.rowCtx) return;

        const rowImageData = this.rowCtx.createImageData(w, 1);
        const data = rowImageData.data;
        const min = this.model.minDb;
        const range = Math.max(1, this.model.maxDb - min);
        const count = bins.length;

        for (let x = 0; x < w; x++) {
            const binIndex = Math.floor((x / w) * count);
            let norm = (bins[binIndex] - min) / range;
            if (norm < 0) norm = 0;
            if (norm > 1) norm = 1;

            const paletteIndex = Math.floor(norm * 255) * 3;
            const dataIndex = x * 4;

            data[dataIndex] = this.paletteRgb[paletteIndex];
            data[dataIndex + 1] = this.paletteRgb[paletteIndex + 1];
            data[dataIndex + 2] = this.paletteRgb[paletteIndex + 2];
            data[dataIndex + 3] = 255;
        }

        this.rowCtx.putImageData(rowImageData, 0, 0);
        ctx.drawImage(this.rowCanvas, 0, 0, w, 1, 0, 0, w, speed);
    }

    /**
     * @private
     */
    refreshLegend() {
        if (!isDefined(this.minDbLabel)) {
            return;
        }
        const min = this.model.minDb + ' dB';
        const max = this.model.maxDb + ' dB';
        if (min !== this.legendLabels.min) {
            this.minDbLabel.innerText = min;
            this.legendLabels.min = min;
        }
        if (max !== this.legendLabels.max) {
            this.maxDbLabel.innerText = max;
            this.legendLabels.max = max;
        }
    }

    /**
     * Fills the waterfall with the background color.
     */
    clear() {
        if (!isDefined(this.canvas)) return;
        const ctx = this.canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#06090e';
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    onResize() {
        if (!isDefined(this.canvas)) {
            return;
        }
        const measured = this.canvas.clientWidth
            || (this.canvas.parentElement && this.canvas.parentElement.clientWidth)
            || 600;
        const width = Math.max(300, Math.round(measured));
        if (this.canvas.width === width) {
            return;
        }

        // keep the spectrogram history across the resize
        let previousCanvas = null;
        if (this.canvas.width > 0 && this.canvas.height > 0) {
            previousCanvas = document.createElement('canvas');
            previousCanvas.width = this.canvas.width;
            previousCanvas.height = this.canvas.height;
            const previousCtx = previousCanvas.getContext('2d');
            if (previousCtx) {
                previousCtx.drawImage(this.canvas, 0, 0);
            }
        }

        this.canvas.width = width;
        const ctx = this.canvas.getContext('2d');
        if (ctx) {
            ctx.fillStyle = '#06090e';
            ctx.fillRect(0, 0, width, this.canvas.height);
            if (previousCanvas !== null) {
                ctx.drawImage(previousCanvas, 0, 0, width, this.canvas.height);
            }
        }
    }

    // ------------------------------------------------------------------ interactions

    /**
     * @private
     */
    toCanvasX(event) {
        const rect = this.canvas.getBoundingClientRect();
        const scaleX = rect.width > 0 ? this.canvas.width / rect.width : 1;
        return (event.clientX - rect.left) * scaleX;
    }

    onMouseMove(event) {
        if (!isDefined(this.hoverReadout)) {
            return;
        }
        const mhz = (this.model.frequencyAtRatio(this.toCanvasX(event) / this.canvas.width) / 1e6).toFixed(4);
        this.hoverReadout.innerText = `${mhz} MHz`;
    }

    onMouseLeave() {
        if (isDefined(this.hoverReadout)) {
            this.hoverReadout.innerText = '';
        }
    }

    onClick(event) {
        if (!this.clickToTune) {
            return;
        }
        const frequencyHz = this.model.frequencyAtRatio(this.toCanvasX(event) / this.canvas.width);
        if (isDefined(this.properties.onTune)) {
            this.properties.onTune(Math.round(frequencyHz));
        }
        this.model.emit('tuneRequest', parseFloat((frequencyHz / 1e6).toFixed(4)));
    }

    // ------------------------------------------------------------------ lifecycle

    destroy() {
        if (this.resizeObserver !== null) {
            this.resizeObserver.disconnect();
            this.resizeObserver = null;
        }
        this.canvas = undefined;
        super.destroy();
    }
}

export default SdrWaterfallView;
