// ==UserScript==
// @name         Variational Funding Sum
// @namespace    variational-tools
// @version      2026-05-27
// @description  Sums funding payments for the selected instruments and date range on the Funding tab; one row per instrument.
// @author       inco
// @match        https://omni.variational.io/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=variational.io
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function() {
    'use strict';

    const API_PATH = '/api/transfers';
    const PAGE_SIZE = 100;

    // Capture the page's own funding query so we inherit its filters (instruments, date range).
    // Multi-select is expressed as reference_instrument=A,B (comma-separated, URL-encoded).
    let lastFundingQuery = null;
    const originalFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
        try {
            const raw = typeof input === 'string' ? input : (input && input.url) || '';
            if (raw.includes(API_PATH)) {
                const u = new URL(raw, window.location.origin);
                if (u.searchParams.get('type') === 'funding') {
                    lastFundingQuery = u;
                }
            }
        } catch (e) { /* ignore */ }
        return originalFetch(input, init);
    };

    async function streamFunding(baseUrl, onPage) {
        let offset = 0;
        while (true) {
            const u = new URL(baseUrl.toString());
            u.searchParams.set('limit', String(PAGE_SIZE));
            u.searchParams.set('offset', String(offset));
            const res = await originalFetch(u.toString(), {
                method: 'GET',
                mode: 'cors',
                credentials: 'include',
                headers: { 'accept': '*/*', 'content-type': 'application/json' },
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            const rows = (data && data.result) || [];
            if (!rows.length) break;
            onPage(rows);
            if (rows.length < PAGE_SIZE) break;
            offset += PAGE_SIZE;
        }
    }

    function parseDateRange(text) {
        // "Date: 5/21/2026 - 5/27/2026"
        const m = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s*-\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/);
        if (!m) return null;
        const start = new Date(+m[3], +m[1] - 1, +m[2], 0, 0, 0, 0);
        const end   = new Date(+m[6], +m[4] - 1, +m[5], 23, 59, 59, 999);
        return { start, end };
    }

    function extractUnderlying(refInstrumentId) {
        // "P-ESPORTS-USDC-3600" -> "ESPORTS"
        const m = refInstrumentId.match(/^P-(.+)-USDC-\d+$/);
        return m ? m[1] : refInstrumentId;
    }

    function resolveQuery() {
        // Prefer the captured page query — it carries the exact filters the table is showing,
        // including the full reference_instrument value (single or comma-separated).
        if (lastFundingQuery) return new URL(lastFundingQuery.toString());

        // Fallback: rebuild from visible UI state. We skip reference_instrument because
        // constructing it requires the funding interval, which isn't on the page.
        const dp = findDatepicker();
        const range = dp && parseDateRange(dp.textContent.trim());
        if (!range) throw new Error('Could not parse date range');
        const u = new URL('https://omni.variational.io/api/transfers');
        u.searchParams.set('type', 'funding');
        u.searchParams.set('order_by', 'created_at');
        u.searchParams.set('order', 'desc');
        u.searchParams.set('created_at_gte', range.start.toISOString());
        u.searchParams.set('created_at_lte', range.end.toISOString());
        return u;
    }

    function selectedInstrumentIds(url) {
        const v = url.searchParams.get('reference_instrument');
        if (!v) return [];
        return v.split(',').map(s => s.trim()).filter(Boolean);
    }

    // ---------- UI ----------

    const CSS = `
        .vfs-sum-btn {
            display: inline-flex; align-items: center; justify-content: center;
            height: 32px; padding: 0 12px; gap: 6px;
            border: none; border-radius: 6px;
            background-color: rgba(56, 189, 248, 0.12);
            color: #f7f5ef;
            font-size: 12px; cursor: pointer;
        }
        .vfs-sum-btn:hover:not(:disabled) { background-color: rgba(56, 189, 248, 0.22); }
        .vfs-sum-btn:disabled { opacity: 0.5; cursor: progress; }
        .vfs-results {
            display: flex; flex-direction: column; gap: 4px;
            margin: 0 2.5px;
        }
        .vfs-row {
            display: flex; align-items: center; gap: 12px;
            padding: 6px 12px;
            font-size: 12px;
            background-color: rgba(56, 189, 248, 0.06);
            border-radius: 4px;
        }
        .vfs-label { color: rgba(247, 245, 239, 0.85); font-weight: 600; min-width: 100px; }
        .vfs-value { font-variant-numeric: tabular-nums; }
        .vfs-value.pos { color: #22c55e; }
        .vfs-value.neg { color: #ef4444; }
        .vfs-value.zero { color: rgba(247, 245, 239, 0.6); }
        .vfs-meta { color: rgba(247, 245, 239, 0.5); margin-left: auto; font-variant-numeric: tabular-nums; }
    `;

    function ensureStyles() {
        if (document.getElementById('vfs-styles')) return;
        const s = document.createElement('style');
        s.id = 'vfs-styles';
        s.textContent = CSS;
        document.head.appendChild(s);
    }

    function onFundingTab() {
        return location.pathname === '/portfolio'
            && new URLSearchParams(location.search).get('tab') === 'fundingPayments';
    }

    function findDatepicker() {
        return document.querySelector('[data-testid="datepicker-dropdown-menu"]');
    }

    function ensureButton() {
        const dp = findDatepicker();
        if (!dp || !dp.parentElement) return null;
        let btn = document.getElementById('vfs-sum-btn');
        if (btn) return btn;
        btn = document.createElement('button');
        btn.id = 'vfs-sum-btn';
        btn.className = 'vfs-sum-btn';
        btn.type = 'button';
        btn.textContent = 'Sum';
        btn.title = 'Sum funding payments for the selected instruments and date range';
        btn.addEventListener('click', handleSumClick);
        dp.parentElement.insertBefore(btn, dp.nextSibling);
        return btn;
    }

    function ensureResultsContainer() {
        const dp = findDatepicker();
        const controlRow = dp && dp.parentElement && dp.parentElement.parentElement;
        if (!controlRow || !controlRow.parentElement) return null;
        let c = document.getElementById('vfs-results');
        if (c) return c;
        c = document.createElement('div');
        c.id = 'vfs-results';
        c.className = 'vfs-results';
        c.style.display = 'none';
        controlRow.parentElement.insertBefore(c, controlRow.nextSibling);
        return c;
    }

    function clearResults() {
        const c = ensureResultsContainer();
        if (!c) return;
        c.innerHTML = '';
        c.style.display = '';
    }

    function appendRow(label) {
        const c = ensureResultsContainer();
        if (!c) return null;
        const row = document.createElement('div');
        row.className = 'vfs-row';
        const labelEl = document.createElement('span');
        labelEl.className = 'vfs-label';
        labelEl.textContent = label;
        const valueEl = document.createElement('span');
        valueEl.className = 'vfs-value';
        valueEl.textContent = 'Loading…';
        const metaEl = document.createElement('span');
        metaEl.className = 'vfs-meta';
        row.append(labelEl, valueEl, metaEl);
        c.appendChild(row);
        return { row, valueEl, metaEl };
    }

    function setRowValue(row, total, count) {
        if (!row) return;
        row.valueEl.textContent = formatUsd(total);
        row.valueEl.classList.remove('pos', 'neg', 'zero');
        row.valueEl.classList.add(total > 0 ? 'pos' : total < 0 ? 'neg' : 'zero');
        row.metaEl.textContent = `${count} ${count === 1 ? 'transfer' : 'transfers'}`;
    }

    function setRowError(row, message) {
        if (!row) return;
        row.valueEl.textContent = 'Error';
        row.valueEl.classList.remove('pos', 'neg', 'zero');
        row.metaEl.textContent = message;
    }

    function formatUsd(v) {
        const neg = v < 0;
        const abs = Math.abs(v);
        const s = abs.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return (neg ? '-$' : '$') + s;
    }

    async function handleSumClick() {
        const btn = document.getElementById('vfs-sum-btn');
        btn.disabled = true;
        clearResults();

        try {
            const baseUrl = resolveQuery();
            const refIds = selectedInstrumentIds(baseUrl);

            if (refIds.length === 0) {
                const row = appendRow('All instruments');
                let total = 0, count = 0;
                await streamFunding(baseUrl, (rows) => {
                    for (const r of rows) {
                        const q = parseFloat(r.qty);
                        if (!Number.isNaN(q)) total += q;
                        count += 1;
                    }
                    setRowValue(row, total, count);
                });
                return;
            }

            // Pre-render one row per selected instrument, sorted by underlying name.
            const sortedIds = refIds.slice().sort((a, b) =>
                extractUnderlying(a).localeCompare(extractUnderlying(b))
            );
            const rowByUnderlying = new Map();
            for (const id of sortedIds) {
                const ul = extractUnderlying(id);
                rowByUnderlying.set(ul, appendRow(ul));
            }

            // Single paginated stream; group rows by underlying as they arrive.
            const totals = new Map();
            for (const ul of rowByUnderlying.keys()) totals.set(ul, { total: 0, count: 0 });

            await streamFunding(baseUrl, (rows) => {
                for (const r of rows) {
                    const ul = (r.reference_instrument && r.reference_instrument.underlying) || 'Unknown';
                    let agg = totals.get(ul);
                    if (!agg) {
                        // Underlying not in the pre-rendered set — likely shouldn't happen given
                        // the API echoes only requested instruments, but render a row if it does.
                        agg = { total: 0, count: 0 };
                        totals.set(ul, agg);
                        rowByUnderlying.set(ul, appendRow(ul));
                    }
                    const q = parseFloat(r.qty);
                    if (!Number.isNaN(q)) agg.total += q;
                    agg.count += 1;
                }
                for (const [ul, agg] of totals) {
                    setRowValue(rowByUnderlying.get(ul), agg.total, agg.count);
                }
            });

            // After the stream ends, finalize zero-data rows (still showing "Loading…").
            for (const [ul, agg] of totals) {
                if (rowByUnderlying.get(ul).valueEl.textContent === 'Loading…') {
                    setRowValue(rowByUnderlying.get(ul), agg.total, agg.count);
                }
            }
        } catch (err) {
            console.error('[Variational Funding Sum]', err);
            const c = ensureResultsContainer();
            if (c && !c.children.length) {
                const r = appendRow('Error');
                setRowError(r, (err && err.message) || String(err));
            }
        } finally {
            btn.disabled = false;
        }
    }

    function tick() {
        if (!onFundingTab()) {
            const btn = document.getElementById('vfs-sum-btn');
            const c = document.getElementById('vfs-results');
            if (btn) btn.remove();
            if (c) c.remove();
            return;
        }
        ensureStyles();
        ensureButton();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', tick);
    } else {
        tick();
    }
    setInterval(tick, 750);
})();
