# Userscripts

This repository contains a collection of miscellaneous [Tampermonkey](https://www.tampermonkey.net/)/[Greasemonkey](https://www.greasespot.net/) userscripts- mostly small adjustments and utilities meant for personal use.


### [Variational](https://omni.variational.io/) 
 - `variational-pnl-userscript.js`: Adds Total PnL to the Portfolio page & header (does not include refunds)
 - `variational-funding-sum-userscript.js`: Adds a button to sum funding payments for selected instruments & date range on the Funding tab of the Portfolio page
 - `variational-open-interest-userscript.js`: Adds long/short open interest breakdown for to markets' headers (OBSOLETE- Omni has removed short/long values from the open interest endpoint)
 - `variational-funding-calc-userscript.js`: Calculates the exact amount of funding you will receive/pay for a selected instrument at the next funding interval, based on the size of your open position in the market. Displays next to funding % in the market header.


### Solscan
 - `solscan-account-parser.js`: Parses the input accounts of a Solana transaction instruction on [Solscan](https://solscan.io/) into an easily copiable format- used for duplicating Solana transactions.