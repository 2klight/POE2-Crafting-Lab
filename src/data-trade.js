/*
 * Trade prices measured by the project owner with "What sells" (classvalue.js) — asking prices on the official trade site,
 * median of the five cheapest listings. Versioned data: replaced as a whole from the report of a full check, together with its date and league.
 * Used by the craft ranking (radar.js) only in the league they were taken in; a player's own fresh check always wins.
 * Item types whose comparison item has changed since (gloves, shield, focus) are not included.
 */
(function (root) {
  'use strict';
  const PCL = root.PCL = root.PCL || {};
  PCL.TradePack = { v: 1, league: 'Conquerors of Wraeclast', at: '2026-12-22T02:30:00Z', classes: {
    body_es: { base: [6, 4900], claims: { spirit: [413.5, 355], life: [27.6, 255], res: [110.3, 552] } },
    body_ev: { base: [7, 3609], claims: { spirit: [551.3, 120], life: [137.8, 77], res: [55.1, 362] } },
    helmet: { base: [16, 8974], claims: { rarity: [27.6, 2521], crit: [90, 731], minion: [110.3, 556], res: [55.1, 3198] } },
    boots: { base: [5, 5396], claims: { ms: [27.6, 2193], life: [55.1, 139], rarity: [27.6, 649], res: [40, 851] } },
    belt: { base: [0.9, 10000], claims: { life: [8, 10000], res: [27.6, 3559], str: [3, 1415] } }
  } };
})(typeof globalThis !== 'undefined' ? globalThis : this);
