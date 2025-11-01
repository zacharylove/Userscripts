// ==UserScript==
// @name         Solscan Account Parser
// @namespace    variational-tools
// @version      0.1
// @description  Parses instruction input accounts 
// @author       inco
// @match        https://solscan.io/tx/*
// @grant        GM_setClipboard
// ==/UserScript==

(function() {
  'use strict';

  function waitForSelector(selector, { timeout = 15000, interval = 200 } = {}) {
    return new Promise((resolve, reject) => {
      const start = Date.now();
      const handle = setInterval(() => {
        const el = document.querySelector(selector);
        if (el) {
          clearInterval(handle);
          resolve(el);
        } else if (Date.now() - start > timeout) {
          clearInterval(handle);
          reject(new Error('Timeout waiting for selector: ' + selector));
        }
      }, interval);
    });
  }

  function parseInputAccounts() {
    const result = {};

    const anchors = Array.from(document.querySelectorAll('a[href^="/account/"]'));

    for (const a of anchors) {
      const addr = (a.textContent || '').trim();
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)) continue;

      const labelEl = findLabelForAnchor(a);
      if (!labelEl) continue;

      const raw = (labelEl.textContent || '').trim();
      const key = raw.replace(/^#\d+\s*-\s*/i, '').replace(/:$/, '').trim();
      if (!key) continue;

      result[key] = addr;
    }

    if (Object.keys(result).length) {
      try {
        updateAccountParserContent(result);
        window.solscanInputAccountMap = result;
      } catch (e) {
        console.log('Failed to update account parser content', e);
      }
    }

    return result;
  }

  function updateAccountParserContent(result) {
    const content = document.getElementById('account-parser-content');
    const jsonBtn = document.getElementById('json-format');
    const jsonChecked = jsonBtn && jsonBtn.getAttribute('aria-checked') === 'true';
    // Pretty print json if jsonChecked
    const text = jsonChecked
        ? JSON.stringify(result, null, 2)
        : Object.values(result).join('\n');
    content.textContent = text;
  }

  function findLabelForAnchor(a) {
    const labelPattern = /^#\d+\s*-\s*.+:?$/;

    function findDeepMatch(root) {
      const stack = [root];
      while (stack.length) {
        const el = stack.pop();
        if (el && el.nodeType === 1) {
          const t = (el.textContent || '').trim();
          if (t && labelPattern.test(t)) return el;
          for (let i = el.children.length - 1; i >= 0; i--) stack.push(el.children[i]);
        }
      }
      return null;
    }

    let node = a;
    for (let up = 0; up < 8 && node; up++, node = node.parentElement) {
      const parent = node.parentElement;
      if (!parent) break;
      const siblings = Array.from(parent.children);
      const idx = siblings.indexOf(node);
      for (let j = idx - 1; j >= 0; j--) {
        const labelEl = findDeepMatch(siblings[j]);
        if (labelEl) return labelEl;
      }
    }
    return null;
  }

  function copySolscanAccountsToClipboard() {
    if (!window.solscanInputAccountMap) return;
    try {
      GM_setClipboard(JSON.stringify(window.solscanInputAccountMap, null, 2), 'text');
      console.log('Copied solscanInputAccountMap to clipboard');
    } catch (e) {
      console.warn('GM_setClipboard failed', e);
    }
  }

  window.copySolscanAccounts = copySolscanAccountsToClipboard;

  const PANEL_HTML = `<div id="account-parser-panel" class="p-4 border border-border rounded-lg">
    <div class="gap-2 flex flex-col">
        <div class="gap-2 flex-row items-stretch justify-between flex-wrap mb-3 flex lg:hidden">
            <div class="not-italic text-neutral7 text-[14px] leading-[24px] font-bold capitalize">Account Parser</div>

            <div class="flex gap-2 flex-row ">
                
                
                <div class="gap-1 flex-row items-center justify-start flex-wrap flex">
                    <div class="not-italic font-normal text-neutral7 text-[12px] leading-[16px]">JSON Format
                    </div>
                    <button id="json-format" type="button" role="switch" aria-checked="false" data-state="unchecked" value="on" class="peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-neutral2 hover:opacity-75">
                        <span data-state="unchecked" class="pointer-events-none block h-4 w-4 rounded-full bg-background shadow-lg ring-0 transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0">
                        </span>
                    </button>
                </div>
                <div data-orientation="vertical" role="none" class="shrink-0 h-[100%] w-[1px] bg-neutral3">
                </div>
                <div class="flex gap-3 flex-row items-center justify-start flex-wrap cursor-pointer" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="radix-:r7p:" data-state="closed">
                    <button id="copy-accounts" class="whitespace-nowrap ring-offset-background focus-visible:outline-none disabled:pointer-events-none rounded-lg inline-flex items-center justify-center font-bold transition-colors text-white bg-primarySolana-800 hover:bg-primarySolana-900 disabled:opacity-40 ring-transparent ring-offset-0 focus-visible:ring-offset-0 focus-visible:ring-transparent py-[6px] text-[12px] leading-2 gap-1 h-7 px-3" style="width:120px">
                        Copy to clipboard
                    </button>
                </div> 
            </div>
        </div>
        <div id="account-parser-content" class="text-neutral5 p-2 border border-border rounded-lg" style="white-space:pre">
            
        </div>
    </div>
</div>`;

  function insertPanel() {
    if (document.getElementById('account-parser-panel')) return;


    const firstAnchor = Array.from(document.querySelectorAll('.not-italic.font-normal.text-neutral5')).find( el => el.textContent.includes('Input Accounts'));
    const panel = document.createElement('div');
    panel.innerHTML = PANEL_HTML;
    const root = panel.firstElementChild;

    let node = firstAnchor;
    while (node && !node.previousElementSibling && node.parentElement) {
      node = node.parentElement;
    }

    if (node && node.parentElement) {
      node.parentElement.insertBefore(root, node);
    } else {
      // Wait for DOM load and check one more time
      setTimeout(insertPanel, 100);
      
    }

    const jsonBtn = root.querySelector('#json-format');
    const knob = jsonBtn ? jsonBtn.querySelector('span') : null;
    if (jsonBtn) {
      jsonBtn.addEventListener('click', () => {
        const checked = jsonBtn.getAttribute('aria-checked') === 'true';
        const next = !checked;
        jsonBtn.setAttribute('aria-checked', String(next));
        jsonBtn.dataset.state = next ? 'checked' : 'unchecked';
        if (knob) knob.setAttribute('data-state', next ? 'checked' : 'unchecked');
        updateAccountParserContent(window.solscanInputAccountMap);
      });
    }

    const copyBtn = root.querySelector('#copy-accounts');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        const map = parseInputAccounts();
        const jsonChecked = jsonBtn && jsonBtn.getAttribute('aria-checked') === 'true';
        const text = jsonChecked
          ? JSON.stringify(map, null, 2)
          : Object.values(map).join('\n');
        try {
          GM_setClipboard(text, 'text');
          copyBtn.textContent = 'Copied!';
          setTimeout(() => {
            copyBtn.textContent = 'Copy to clipboard';
          }, 1000);
          console.log('Copied accounts to clipboard');
        } catch (e) {
          console.warn('Copy failed', e);
        }
      });
    }
  }

  function init() {
    waitForSelector('a[href^="/account/"]', {
      timeout: 20000,
      interval: 250,
    })
      .then(() => {
        insertPanel();
        waitForSelector('#json-format', {
          timeout: 20000,
          interval: 250,
        })
          .then(() => {
            parseInputAccounts();
          })
          .catch(() => {});
      })
      .catch(() => {});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();