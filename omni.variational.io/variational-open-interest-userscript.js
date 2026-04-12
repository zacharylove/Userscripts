// NOTE: Variational removed the API endpoints corresponding to open interest, so this userscript no longer works.

// ==UserScript==
// @name         Variational Open Interest (OBSOLETE)
// @namespace    variational-tools
// @version      2026-03-13
// @description  Adds long/short open interest breakdown to the Variational header
// @author       inco
// @match        https://omni.variational.io/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=variational.io
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    // Intercept window.fetch to piggyback off the page's own open interest queries.
    // We clone the response so the page still receives it unmodified.
    const originalFetch = window.fetch;
    window.fetch = async function (...args) {
        const response = await originalFetch.apply(this, args);
        const url = typeof args[0] === 'string' ? args[0] : (args[0] instanceof Request ? args[0].url : '');
        if (url.includes('/api/metadata/open_interest')) {
            response.clone().json().then(data => {
                if (data.long_qty != null && data.short_qty != null) {
                    updateOpenInterestDisplay(data.long_qty, data.short_qty);
                }
            }).catch(() => { });
        }
        return response;
    };

    function formatQty(qty) {
        const num = parseFloat(qty);
        if (isNaN(num)) return String(qty);
        if (Math.abs(num) >= 1_000_000) return (num / 1_000_000).toFixed(2) + 'M';
        if (Math.abs(num) >= 1_000) return (num / 1_000).toFixed(2) + 'K';
        return num.toFixed(2);
    }

    function findOpenInterestContainer() {
        // Find via tooltip-link divs (matches the "Open Interest" label style)
        const labels = document.querySelectorAll('.tooltip-link');
        for (const label of labels) {
            if (label.textContent.trim() === 'Open Interest') {
                return label.parentElement;
            }
        }
        // Fallback: search all divs by direct text node content
        for (const d of document.querySelectorAll('div')) {
            let directText = '';
            for (const n of d.childNodes) {
                if (n.nodeType === Node.TEXT_NODE) directText += n.nodeValue;
            }
            if (directText.trim() === 'Open Interest') return d.parentElement;
        }
        return null;
    }

    function updateOpenInterestDisplay(longQty, shortQty) {
        const container = findOpenInterestContainer();
        if (!container) {
            console.error('[OI] Could not find Open Interest container');
            return;
        }

        const valueSlot = container.querySelector('[slot="value"]');
        if (!valueSlot) {
            console.error('[OI] Could not find Open Interest value slot');
            return;
        }

        const formattedLong = formatQty(longQty);
        const formattedShort = formatQty(shortQty);

        const existing = document.getElementById('custom-oi-wrapper');

        // If the wrapper exists but is NOT inside the current value slot, it's stale
        // (the framework re-rendered the component). Remove it and re-inject.
        if (existing && !valueSlot.contains(existing)) {
            existing.remove();
        }

        const wrapper = document.getElementById('custom-oi-wrapper');
        if (wrapper) {
            wrapper.querySelector('#custom-oi-long').textContent = formattedLong;
            wrapper.querySelector('#custom-oi-short').textContent = formattedShort;
        } else {
            const newWrapper = document.createElement('span');
            newWrapper.id = 'custom-oi-wrapper';

            newWrapper.appendChild(document.createTextNode(' ('));

            const longEl = document.createElement('span');
            longEl.id = 'custom-oi-long';
            longEl.className = 'text-green';
            longEl.textContent = formattedLong;
            newWrapper.appendChild(longEl);

            newWrapper.appendChild(document.createTextNode(' / '));

            const shortEl = document.createElement('span');
            shortEl.id = 'custom-oi-short';
            shortEl.className = 'text-red';
            shortEl.textContent = formattedShort;
            newWrapper.appendChild(shortEl);

            newWrapper.appendChild(document.createTextNode(')'));

            valueSlot.appendChild(newWrapper);
        }
    }

    // Wait for the Open Interest container to appear in the DOM.
    // Actual data arrives via the fetch interceptor — this just ensures the
    // container elements exist so the first intercepted response can inject into them.
    function waitAndUpdate(retries = 20, delay = 500) {
        if (findOpenInterestContainer()) {
            // Container is ready; the next intercepted fetch will populate it.
        } else if (retries > 0) {
            setTimeout(() => waitAndUpdate(retries - 1, delay), delay);
        } else {
            console.log('[OI] Open Interest container not found after retries');
        }
    }

    // No explicit SPA cleanup needed — updateOpenInterestDisplay detects stale wrappers
    // by checking valueSlot.contains(wrapper) on every intercepted fetch.

    // Initial DOM readiness check
    waitAndUpdate();

})();
