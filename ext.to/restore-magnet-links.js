// ==UserScript==
// @name         EXT Magnet
// @namespace    http://tampermonkey.net/
// @version      2025-11-07
// @description  Restores magnet links on search result page
// @author       You
// @match        https://ext.to/browse/*
// @grant        GM_xmlhttpRequest
// @require      https://cdnjs.cloudflare.com/ajax/libs/crypto-js/4.1.1/crypto-js.min.js
// @require      https://ext.to/static/js/core/jquery.min.js?1546462257145741
// ==/UserScript==

(function() {
    'use strict';

    window.csrfToken = "e20dc3d8f09deecd10060580e2350073";
    window.pageToken = "bafc2f9f0ece1e3047bba730cfb9d26e";



    window.computeHMAC = function (torrentId, timestamp, token) {
        var data = torrentId.toString() + '|' + timestamp.toString() + '|' + token;
        return CryptoJS.SHA256(data);
    }


    window.handleCopyMagnetLink = function (btn) {
        var $btn = $(btn);
        var torrentId = parseInt($btn.attr('data-id'));
        var timestamp = Math.floor(Date.now() / 1000);
        var hmacToken = computeHMAC(torrentId, timestamp, window.pageToken);
        var sessid = window.csrfToken || '';

        console.log(`Torrent ID: ${torrentId}`);
        console.log(`Timestamp: ${timestamp}`);
        console.log(`HMAC Token: ${hmacToken}`);
        console.log(`Session ID: ${sessid}`);
        

        if (!sessid) {
            alert('Session error. Please refresh the page.');
            return;
        }

        $btn.prop('disabled', true).css('opacity', '0.6');

        $.ajax({
            url: '/ajax/getTorrentMagnet.php',
            method: 'POST',
            dataType: 'json',
            data: {
                torrent_id: torrentId,
                action: 'get_magnet',
                timestamp: timestamp,
                hmac: hmacToken,
                sessid: sessid
            },
            success: function(response) {
                console.log(`Response: ${response}`);
                if (response.success && response.magnet) {
                    console.log(`Magnet: ${response.magnet}`);
                    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
                        navigator.clipboard.writeText(response.magnet).then(function() {
                            var originalHtml = $btn.html();
                            $btn.html('<i class="material-icons content-copy">check</i> Copied!');

                            setTimeout(function() {
                                $btn.html(originalHtml);
                            }, 2000);
                        }).catch(function() {
                            copyToClipboardLegacy(response.magnet, $btn);
                        });
                    } else {
                        copyToClipboardLegacy(response.magnet, $btn);
                    }
                } else {
                    alert(response.error || 'Error loading magnet link.');
                }
            },
            error: function() {
                alert('Connection error. Please try again.');
            },
            complete: function() {
                setTimeout(function() {
                    $btn.prop('disabled', false).css('opacity', '1');
                }, 500);
            }
        });
    }


    // First we find the search result table
    const searchResultTable = document.querySelector('.search-table');
    // Then we get all the trs of the table, in tbody
    const searchResultRows = searchResultTable.querySelectorAll('tbody tr');
    // Then we loop through each row
    searchResultRows.forEach(row => {
        // We need to identify the data id for each row from the torrent-title-link
        const torrentTitleLink = row.querySelector('.torrent-title-link');
        // The data id is at the end of the torrent-title-link href, with the format "this-is-the-name-<data id>/"
        const dataId = torrentTitleLink.href.split('-').pop().split('/')[0];

        // Now we add the copy magnet button under the btn-blocks div and add the data id
        const btnBlocks = row.querySelector('.btn-blocks');

        const copyMagnetButton  = document.createElement('a');
        copyMagnetButton.classList.add('btn', 'btn-primary', 'detail-download-link', 'copy-magnet-btn');
        copyMagnetButton.setAttribute('role', 'button');
        copyMagnetButton.setAttribute('title', 'Copy magnet link to clipboard');
        copyMagnetButton.innerHTML = `
            <i class="material-icons content-copy">content_copy</i>
            Copy Magnet Link
        `;
        copyMagnetButton.setAttribute('data-id', dataId);

        // Last, we add a clickEvent on the button for the following:
        copyMagnetButton.addEventListener('click', (e) => {
            e.preventDefault();
            console.log("handleTorrentDownload(copyMagnetButton, 'magnet');")
            window.handleCopyMagnetLink(copyMagnetButton);
            console.log("done")
        });
        btnBlocks.appendChild(copyMagnetButton);
    });



})();