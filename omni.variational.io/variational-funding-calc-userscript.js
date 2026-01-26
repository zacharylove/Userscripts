// ==UserScript==
// @name         Variational Funding Estimator
// @namespace    variational-tools
// @version      2026-01-26
// @description  Adds numeric funding value to Variational
// @author       inco
// @match        https://omni.variational.io/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=variational.io
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    function getFundingPercent() {
        // find label div whose own text node (not including sibling value) contains the label
        const labelCandidates = Array.from(document.querySelectorAll('div')).filter(d => {
            // get only direct child text nodes of this div
            let text = '';
            for (const node of d.childNodes) {
                if (node.nodeType === Node.TEXT_NODE) text += node.nodeValue;
            }
            return text && text.trim().includes('Funding / Countdown');
        });
        if (!labelCandidates.length) return null;
        const labelEl = labelCandidates[0];

        // prefer a sibling with slot="value"
        let valueContainer = labelEl.nextElementSibling;
        if (!valueContainer || valueContainer.getAttribute && valueContainer.getAttribute('slot') !== 'value') {
            // fallback: look for nearest sibling or descendant that likely holds the value
            valueContainer = labelEl.parentElement && labelEl.parentElement.querySelector('[slot="value"]') ||
                labelEl.parentElement && Array.from(labelEl.parentElement.children).find(c => c !== labelEl && c.textContent && /%/.test(c.textContent));
        }
        if (!valueContainer) return null;

        // collect all descendant visible text nodes
        const walker = document.createTreeWalker(valueContainer, NodeFilter.SHOW_TEXT, null);
        let node, text = '';
        while (node = walker.nextNode()) {
            text += node.nodeValue + ' ';
        }
        text = text.trim();

        // match percent-like token (allow optional % but prefer with %)
        const pctMatch = text.match(/[-+]?\d*\.?\d+%/) || text.match(/[-+]?\d*\.?\d+/);
        if (!pctMatch) return null;

        const raw = pctMatch[0].replace('%', '').trim();
        const num = parseFloat(raw);
        if (Number.isNaN(num)) return null;

        // rounding: 4 decimal places for values < 0.01 absolute, else 2
        const abs = Math.abs(num);
        const rounded = abs < 0.01 ? Math.round(num * 10000) / 10000 : Math.round(num * 100) / 100;
        return rounded;
    }

    function getFundingInterval() {
        // find label div whose own direct text node includes "Funding / Countdown" or "Funding / Cooldown"
        const labelCandidates = Array.from(document.querySelectorAll('div')).filter(d => {
            // build only direct-child text content (ignore sibling/value text)
            let directText = '';
            for (const n of d.childNodes) {
                if (n.nodeType === Node.TEXT_NODE) directText += n.nodeValue;
            }
            return directText && /Funding\s*\/\s*(Countdown|Cooldown)/i.test(directText.trim());
        });
        if (!labelCandidates.length) return null;
        const labelEl = labelCandidates[0];

        // get the direct-child text string and normalize whitespace
        let directText = '';
        for (const n of labelEl.childNodes) {
            if (n.nodeType === Node.TEXT_NODE) directText += n.nodeValue;
        }
        directText = directText.replace(/\s+/g, ' ').trim();

        // Try patterns: "4hr", "4 hr", "4h", or number before "Funding"
        let m = directText.match(/\b(\d+)\s*hr\b/i) || directText.match(/\b(\d+)\s*h\b/i) || directText.match(/\b(\d+)\b(?=\s*Funding)/i);
        if (!m) return null;

        return parseInt(m[1], 10);
    }


    function getTokenName() {
        // 1) try URL path last segment
        try {
            const parts = location.pathname.split('/').filter(Boolean);
            if (parts.length) {
                const last = parts[parts.length - 1];
                if (last) return decodeURIComponent(last);
            }
        } catch (e) {}

        // 2) fallback to button title or span text
        const btn = document.querySelector('[data-testid="asset-summary-token-selector"]');
        if (!btn) return null;
        const titleAttr = btn.getAttribute && btn.getAttribute('title');
        if (titleAttr && titleAttr.trim()) return titleAttr.trim();
        const spans = Array.from(btn.querySelectorAll('span'));
        for (const s of spans) {
            let direct = '';
            for (const n of s.childNodes) if (n.nodeType === Node.TEXT_NODE) direct += n.nodeValue;
            direct = direct.replace(/\s+/g, ' ').trim();
            if (direct) return direct;
        }
        let directBtnText = '';
        for (const n of btn.childNodes) if (n.nodeType === Node.TEXT_NODE) directBtnText += n.nodeValue;
        directBtnText = directBtnText.replace(/\s+/g, ' ').trim();
        return directBtnText || null;
    }




    /**
 * Finds a value in the positions table by the instrument name.
 * @param {string} instrumentKey - The ticker to search for (e.g., "SOL")
 * @returns {string|null} - The value found, or null if not found.
 */
    function getPositionValue(instrumentKey) {
        // 1. Select all rows using the test ID provided in the HTML
        const rows = document.querySelectorAll('[data-testid="positions-table-row"]');

        for (const row of rows) {
            // 2. The 'Instrument' column is the first child div (index 0)
            const instrumentCell = row.children[0];
            const instrumentName = instrumentCell.textContent.trim();

            // 3. Check if the cell contains our instrument (e.g., "SOL" in "SOL-PERP")
            if (instrumentName.includes(instrumentKey)) {
                // 4. The 'Value' column is the fourth child div (index 3)
                // Header map: 0:Instrument, 1:Quantity, 2:Mark, 3:Value
                const valueCell = row.children[3];

                // Clean the string (remove '$' and commas) if you want a pure number
                return valueCell.textContent.trim().replace(/[$,]/g, '');
            }
        }

        return null; // Return null if the instrument isn't found
    }

    function addFundingValueToHeader(value, fundingIntervalHours) {
        // 1. Find all potential labels in the header
        const labels = document.querySelectorAll('.tooltip-link');
        let valueContainer = null;

        // 2. Locate the one that contains "Funding" regardless of the "Xhr" prefix
        for (const label of labels) {
            if (label.textContent.includes('Funding')) {
                // The container we want is the sibling/child div with slot="value"
                valueContainer = label.parentElement.querySelector('[slot="value"]');
                break;
            }
        }

        if (!valueContainer) {
            console.error("Could not find the Funding section in the header.");
            return;
        }

        // 3. Prepare the new elements
        const isNegative = value < 0;
        const colorClass = isNegative ? 'text-red' : 'text-green';
        const formattedValue = (isNegative ? '-$' : '$') + Math.abs(value).toFixed(2);

        // Calculate hourly rate
        const hourlyValue = fundingIntervalHours ? value / fundingIntervalHours : value;
        const formattedHourly = (isNegative ? '-$' : '$') + Math.abs(hourlyValue).toFixed(2) + '/hr';

        // Check if we've already added our custom elements to avoid duplicates
        let customSeparator = document.getElementById('custom-sep-funding');
        let customValueDisp = document.getElementById('custom-val-funding');
        let customHourlySep = document.getElementById('custom-sep-hourly');
        let customHourlyDisp = document.getElementById('custom-val-hourly');

        if (customValueDisp) {
            // If it exists, just update the text and color
            customValueDisp.textContent = formattedValue;
            customValueDisp.className = `transition ease-in-out duration-300 text-left min-w-8 ${colorClass}`;
            customHourlyDisp.textContent = formattedHourly;
            customHourlyDisp.className = `transition ease-in-out duration-300 text-left min-w-8 ${colorClass}`;
        } else {
            // 4. Create the separator (the "/" mark)
            customSeparator = document.createElement('div');
            customSeparator.id = 'custom-sep-funding';
            customSeparator.className = 'text-blackwhite/50 min-w-4';
            customSeparator.textContent = '/';

            // 5. Create the value display
            customValueDisp = document.createElement('div');
            customValueDisp.id = 'custom-val-funding';
            customValueDisp.className = `transition ease-in-out duration-300 text-left min-w-8 ${colorClass}`;
            customValueDisp.textContent = formattedValue;

            // 6. Create hourly separator and display
            customHourlySep = document.createElement('div');
            customHourlySep.id = 'custom-sep-hourly';
            customHourlySep.className = 'text-blackwhite/50 min-w-4';
            customHourlySep.textContent = '/';

            customHourlyDisp = document.createElement('div');
            customHourlyDisp.id = 'custom-val-hourly';
            customHourlyDisp.className = `transition ease-in-out duration-300 text-left min-w-8 ${colorClass}`;
            customHourlyDisp.textContent = formattedHourly;

            // 7. Append to the end of the flex container
            valueContainer.appendChild(customSeparator);
            valueContainer.appendChild(customValueDisp);
            valueContainer.appendChild(customHourlySep);
            valueContainer.appendChild(customHourlyDisp);
        }
    }

    // Run a function every minute (not just every 60s)
    function scheduleOnTheMinute(task) {
        const now = new Date();

        // Calculate delay: 60,000ms minus (current seconds + ms)
        const msUntilNextMinute = 60000 - (now.getSeconds() * 1000 + now.getMilliseconds());

        setTimeout(() => {
            // 1. Wait 500ms for page values to update, then execute
            setTimeout(task, 500);

            // 2. Reschedule for the next minute to prevent drift
            scheduleOnTheMinute(task);
        }, msUntilNextMinute);
    }

    function updateFunding() {
        console.log("Updating funding! Current time:", new Date().toLocaleTimeString());
        let fundingPercent = getFundingPercent();
        const isNegative = fundingPercent < 0;
        // Funding interval in hours
        const fundingInterval = getFundingInterval();
        const tokenName = getTokenName();
        const tokenValue = getPositionValue(tokenName);

        const estFundingAmount = fundingPercent/100 * tokenValue
        console.log(`Every ${fundingInterval} hours, you ${isNegative ? "pay" : "earn"} \$${(fundingPercent/100) * tokenValue}`)

        addFundingValueToHeader(estFundingAmount, fundingInterval);
    }

    // Detect URL changes in SPA and re-run updateFunding
    let lastUrl = location.href;
    function onUrlChange() {
        if (location.href !== lastUrl) {
            lastUrl = location.href;
            // Small delay to let the page update its content
            setTimeout(updateFunding, 500);
        }
    }

    // Intercept pushState and replaceState for SPA navigation
    const originalPushState = history.pushState;
    history.pushState = function(...args) {
        originalPushState.apply(this, args);
        onUrlChange();
    };
    const originalReplaceState = history.replaceState;
    history.replaceState = function(...args) {
        originalReplaceState.apply(this, args);
        onUrlChange();
    };
    window.addEventListener('popstate', onUrlChange);

    // Wait for funding elements to be available before running
    function waitForFundingAndUpdate(retries = 10, delay = 500) {
        const fundingPercent = getFundingPercent();
        const tokenName = getTokenName();
        const tokenValue = getPositionValue(tokenName);

        if (fundingPercent !== null && tokenValue !== null) {
            updateFunding();
        } else if (retries > 0) {
            setTimeout(() => waitForFundingAndUpdate(retries - 1, delay), delay);
        } else {
            console.log("Funding elements not found after retries");
        }
    }

    // Run immediately on page load (with retries), then schedule for each minute
    waitForFundingAndUpdate();
    scheduleOnTheMinute(updateFunding);

})();