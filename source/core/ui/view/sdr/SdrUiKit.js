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

/**
 * The small set of controls the SDR views and the receiver profiles are built from. Keeping it
 * here rather than on a view is what lets a profile render its own controls into any of them
 * without knowing which view it is being hosted by.
 */
class SdrUiKit {
    /**
     * Creates an element, optionally classed, filled and appended.
     * @param {String} tag - the tag name
     * @param {String} [className] - the class attribute
     * @param {Element} [parent] - the element to append to
     * @param {String} [text] - the text content
     * @return {Element} the created element
     */
    createElement(tag, className, parent, text) {
        const element = document.createElement(tag);
        if (isDefined(className)) {
            element.setAttribute('class', className);
        }
        if (isDefined(text)) {
            element.innerText = text;
        }
        if (isDefined(parent)) {
            parent.appendChild(element);
        }
        return element;
    }

    /**
     * Creates a push button.
     * @param {String} label - the button text
     * @param {String} className - the extra classes, '' for none
     * @param {Element} parent - the element to append to
     * @param {Function} onClick - function() called on click
     * @param {String} [title] - the tooltip
     * @return {Element} the button
     */
    createButton(label, className, parent, onClick, title) {
        const button = this.createElement('button', 'sdr-btn ' + (className || ''), parent, label);
        button.setAttribute('type', 'button');
        if (isDefined(title)) {
            button.setAttribute('title', title);
        }
        button.addEventListener('click', onClick);
        return button;
    }

    /**
     * Creates a select. The options are either plain values or {label, value} objects.
     * @param {Array} options - the selectable options
     * @param {any} selectedValue - the initially selected value
     * @param {Element} parent - the element to append to
     * @param {Function} onChange - function(value) called on change
     * @return {Element} the select
     */
    createSelect(options, selectedValue, parent, onChange) {
        const select = this.createElement('select', 'sdr-select', parent);
        for (let option of options) {
            const value = isDefined(option.value) ? option.value : option;
            const label = isDefined(option.label) ? option.label : option;
            const optionElement = this.createElement('option', undefined, select, label);
            optionElement.setAttribute('value', value);
            if (value === selectedValue) {
                optionElement.setAttribute('selected', 'selected');
            }
        }
        select.addEventListener('change', () => onChange(select.value));
        return select;
    }

    /**
     * Creates a labelled numeric input.
     * @return {Element} the input
     */
    createNumberField(label, value, step, parent, onChange, width) {
        const field = this.createElement('label', 'sdr-field', parent);
        this.createElement('span', 'sdr-field-label', field, label);
        const input = this.createElement('input', 'sdr-number-input', field);
        input.setAttribute('type', 'number');
        input.setAttribute('step', String(step));
        input.value = String(value);
        if (isDefined(width)) {
            input.style.width = width;
        }
        input.addEventListener('change', () => onChange(Number(input.value)));
        return input;
    }

    /**
     * Creates a labelled select bound to a list of values.
     * @return {Element} the select
     */
    createSelectField(label, options, selectedValue, parent, onChange) {
        const field = this.createElement('label', 'sdr-field', parent);
        this.createElement('span', 'sdr-field-label', field, label);
        return this.createSelect(options, selectedValue, field, onChange);
    }

    /**
     * Creates a labelled checkbox.
     * @return {Element} the input
     */
    createCheckbox(label, checked, parent, onChange) {
        const field = this.createElement('label', 'sdr-field sdr-field-inline sdr-checkbox-field', parent);
        const input = this.createElement('input', undefined, field);
        input.setAttribute('type', 'checkbox');
        input.checked = checked;
        input.addEventListener('change', () => onChange(input.checked));
        this.createElement('span', 'sdr-field-label', field, label);
        return input;
    }

    /**
     * Creates a labelled slider showing its value next to it. The 'input' event reports every
     * move, the 'change' event only the release, which is what a command should be sent on.
     * @return {Element} the slider
     */
    createSliderField(label, value, min, max, step, unit, parent, onChange) {
        const field = this.createElement('label', 'sdr-field sdr-field-inline', parent);
        this.createElement('span', 'sdr-field-label', field, label);
        const slider = this.createElement('input', 'sdr-slider', field);
        slider.setAttribute('type', 'range');
        slider.setAttribute('min', String(min));
        slider.setAttribute('max', String(max));
        slider.setAttribute('step', String(step));
        slider.value = String(value);
        const readout = this.createElement('span', 'sdr-slider-value', field, value + unit);
        slider.addEventListener('input', () => {
            readout.innerText = slider.value + unit;
            onChange(Number(slider.value));
        });
        slider.readout = readout;
        slider.unit = unit;
        return slider;
    }

    /**
     * Creates a group laying its children out in a row.
     * @return {Element} the group
     */
    createGroup(parent, className) {
        return this.createElement('div', 'sdr-group ' + (className || ''), parent);
    }
}

export default SdrUiKit;
