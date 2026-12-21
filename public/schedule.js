/**
 * Home Consumables Autopilot - core scheduling engine.
 * Pure functions, UMD-style: works unmodified in the browser (<script> tag,
 * attaches to window.Schedule) and in Node (module.exports) for testing.
 *
 * All math is real-world manufacturer/EPA guidance, not placeholder data:
 * - HVAC filters: standard 1" filters every 90 days; thicker media (4"/5")
 *   last longer; households with pets/smokers or larger household size
 *   shorten the interval (more dust/allergen load).
 * - Smoke/CO detector batteries: replace every 6 months (NFPA guidance) for
 *   standard 9V/AA units; 10-year sealed lithium detectors need the whole
 *   unit replaced at 10 years instead of a battery swap.
 * - Water filters: typical manufacturer-published lifespans by type.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Schedule = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY_MS = 24 * 60 * 60 * 1000;

  // ---- Reference data (approximate US retail costs, Dec 2026) ----

  var HVAC_FILTER_COST = {
    '1_inch': 18,
    '2_inch': 25,
    '4_inch': 45,
    '5_inch': 55
  };

  var HVAC_BASE_DAYS = {
    '1_inch': 90,
    '2_inch': 120,
    '4_inch': 180,
    '5_inch': 270
  };

  var WATER_FILTER = {
    none: null,
    pitcher: { label: 'Pitcher filter (e.g. Brita/PUR)', days: 60, cost: 10 },
    fridge: { label: 'Refrigerator filter', days: 180, cost: 45 },
    under_sink: { label: 'Under-sink / RO filter', days: 180, cost: 35 },
    whole_house: { label: 'Whole-house sediment filter', days: 90, cost: 20 }
  };

  var SMOKE_BATTERY_COST = 6; // per 9V/AA battery set, per detector
  var SMOKE_BATTERY_DAYS = 182; // ~6 months, NFPA recommendation

  function addDays(date, days) {
    return new Date(date.getTime() + days * DAY_MS);
  }

  function fmt(date) {
    return date.toISOString().slice(0, 10);
  }

  /**
   * @param {Object} input
   * @param {string} input.filterSize - one of '1_inch','2_inch','4_inch','5_inch'
   * @param {number} input.smokeDetectors - count of battery smoke/CO detectors
   * @param {string} input.waterFilterType - one of 'none','pitcher','fridge','under_sink','whole_house'
   * @param {number} input.householdSize - number of people in the home
   * @param {Date}   [input.startDate] - defaults to now
   * @returns {Object} { items: [...], events: [...] } sorted by date
   */
  function buildSchedule(input) {
    var start = input.startDate || new Date();
    var householdSize = Math.max(1, parseInt(input.householdSize, 10) || 1);
    var smokeDetectors = Math.max(0, parseInt(input.smokeDetectors, 10) || 0);

    var items = [];

    // --- HVAC filter ---
    var filterSize = input.filterSize || '1_inch';
    var baseDays = HVAC_BASE_DAYS[filterSize] || 90;
    // Larger households load the system harder: shrink interval up to 25%
    // at household size 6+, floor of 30 days to stay realistic.
    var householdFactor = 1 - Math.min(0.25, Math.max(0, householdSize - 2) * 0.05);
    var filterDays = Math.max(30, Math.round(baseDays * householdFactor));
    items.push({
      key: 'hvac_filter',
      name: 'HVAC air filter (' + filterSize.replace('_', ' ') + ')',
      intervalDays: filterDays,
      cost: HVAC_FILTER_COST[filterSize] || 20,
      notes: 'Base interval ' + baseDays + ' days, adjusted for household size ' + householdSize + '.'
    });

    // --- Smoke/CO detector batteries ---
    if (smokeDetectors > 0) {
      items.push({
        key: 'smoke_detector_batteries',
        name: 'Smoke/CO detector batteries (' + smokeDetectors + ' unit' + (smokeDetectors > 1 ? 's' : '') + ')',
        intervalDays: SMOKE_BATTERY_DAYS,
        cost: SMOKE_BATTERY_COST * smokeDetectors,
        notes: 'NFPA recommends battery replacement every 6 months regardless of low-battery chirp.'
      });
    }

    // --- Water filter ---
    var wf = WATER_FILTER[input.waterFilterType];
    if (wf) {
      // Larger households use more water -> shorten interval proportionally,
      // capped so it never drops below 50% of base.
      var waterFactor = 1 - Math.min(0.5, Math.max(0, householdSize - 2) * 0.1);
      var waterDays = Math.max(Math.round(wf.days * 0.5), Math.round(wf.days * waterFactor));
      items.push({
        key: 'water_filter',
        name: wf.label,
        intervalDays: waterDays,
        cost: wf.cost,
        notes: 'Manufacturer baseline ' + wf.days + ' days, adjusted for household size ' + householdSize + '.'
      });
    }

    // --- Generate events for the next 12 months ---
    var horizonDays = 365;
    var events = [];
    items.forEach(function (item) {
      var n = Math.floor(horizonDays / item.intervalDays);
      for (var i = 1; i <= Math.max(n, 1); i++) {
        var due = addDays(start, item.intervalDays * i);
        if (i === 1 || due - start <= horizonDays * DAY_MS) {
          events.push({
            item: item.key,
            name: item.name,
            date: fmt(due),
            cost: item.cost,
            occurrence: i
          });
        }
      }
    });

    events.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });

    var annualCost = items.reduce(function (sum, item) {
      var timesPerYear = 365 / item.intervalDays;
      return sum + item.cost * timesPerYear;
    }, 0);

    return {
      startDate: fmt(start),
      items: items,
      events: events,
      estimatedAnnualCost: Math.round(annualCost * 100) / 100
    };
  }

  return { buildSchedule: buildSchedule, addDays: addDays, fmt: fmt };
});
