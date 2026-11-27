const MS_PER_HOUR = 60 * 60 * 1000;

/**
 * Compute weighted-average rainfall centroid and max 15-min intensity for a slice of points.
 */
const computeRainStats = (points) => {
  let totalRain = 0;
  let sumDtRain = 0;
  let maxIntensity = 0;

  for (const d of points) {
    totalRain += d.areal_rain_mm;
    sumDtRain += d.datetime * d.areal_rain_mm;
    if (d.areal_rain_mm > maxIntensity) {
      maxIntensity = d.areal_rain_mm;
    }
  }

  if (totalRain <= 0) {
    return null;
  }

  return {
    totalRain,
    centroidDt: sumDtRain / totalRain,
    maxIntensity
  };
};

/**
 * Build hourly-aggregated series with rolling IET stats for UKCEH FEDS delineation.
 */
const buildHourlyFedsSeries = (tsDataArray, ietHours, rainThresh) => {
  const hourBuckets = new Map();

  for (const d of tsDataArray) {
    const hourMs = Math.floor(d.datetime / MS_PER_HOUR) * MS_PER_HOUR;
    let bucket = hourBuckets.get(hourMs);
    if (!bucket) {
      bucket = { hourMs, rainHr: 0, flowSum: 0, count: 0 };
      hourBuckets.set(hourMs, bucket);
    }
    bucket.rainHr += d.areal_rain_mm;
    bucket.flowSum += d.level_m;
    bucket.count += 1;
  }

  const hourly = Array.from(hourBuckets.values())
    .sort((a, b) => a.hourMs - b.hourMs)
    .map(b => ({
      hourMs: b.hourMs,
      rainHr: b.rainHr,
      flowHr: b.flowSum / b.count
    }));

  const n = hourly.length;
  const iet = Math.max(1, Math.round(ietHours));
  let rainWinSum = 0;
  let flowWinSum = 0;

  for (let k = 0; k < n; k++) {
    rainWinSum += hourly[k].rainHr;
    flowWinSum += hourly[k].flowHr;
    if (k >= iet) {
      rainWinSum -= hourly[k - iet].rainHr;
      flowWinSum -= hourly[k - iet].flowHr;
    }

    const winLen = Math.min(k + 1, iet);
    const rollRainBefore = rainWinSum;
    const flowSmoothLag = flowWinSum / winLen;

    hourly[k].outsideEventBefore =
      k >= iet - 1 &&
      hourly[k].rainHr < rainThresh &&
      rollRainBefore < rainThresh * iet &&
      hourly[k].flowHr <= flowSmoothLag;
  }

  return hourly;
};

/**
 * Delineate event start, end, and Rain Core using UKCEH FEDS methodology.
 */
const delineateEventFeds = (hourly, tsDataArray, peakDt, ietHours, pathHours, rainThresh) => {
  if (hourly.length < 3) return null;

  // Locate hourly peak nearest to the POT timestamp (within +/- 12h)
  const searchRadiusMs = 12 * MS_PER_HOUR;
  let n = -1;
  let bestFlow = -Infinity;
  for (let k = 0; k < hourly.length; k++) {
    if (Math.abs(hourly[k].hourMs - peakDt) <= searchRadiusMs) {
      if (hourly[k].flowHr > bestFlow) {
        bestFlow = hourly[k].flowHr;
        n = k;
      }
    }
  }
  if (n <= 0) return null;

  // Latest "outside event before" timestep prior to (n - PATH), within max 168h lookback
  const searchLimit = n - Math.max(0, Math.round(pathHours));
  const minLookbackIdx = Math.max(0, n - 168);
  let oebIdx = -1;
  for (let k = Math.min(searchLimit, hourly.length - 1); k >= minLookbackIdx; k--) {
    if (hourly[k].outsideEventBefore) {
      oebIdx = k;
      break;
    }
  }
  if (oebIdx < 0) return null;

  let flowStart = Math.max(0, oebIdx - 1);

  // Step back if rain >= threshold at FlowStart
  while (flowStart > minLookbackIdx && hourly[flowStart].rainHr >= rainThresh) {
    let prevOeb = -1;
    for (let k = flowStart - 1; k >= minLookbackIdx; k--) {
      if (hourly[k].outsideEventBefore) {
        prevOeb = k;
        break;
      }
    }
    if (prevOeb < 0) break;
    flowStart = prevOeb;
  }

  // Step forward if still on a flow recession with negligible rain
  while (
    flowStart + 1 < n &&
    hourly[flowStart].flowHr >= hourly[flowStart + 1].flowHr &&
    hourly[flowStart].rainHr <= 0.1
  ) {
    flowStart += 1;
  }
  if (flowStart > 0 && hourly[flowStart].rainHr >= 0.05) {
    flowStart -= 1;
  }

  // Ideal ending condition: flow returns 95% of the way back to FlowAtStart,
  // or stop at local trough before a new storm / max 168h post-peak
  const flowMax = hourly[n].flowHr;
  const flowAtStart = hourly[flowStart].flowHr;
  if (flowMax <= flowAtStart) return null;
  const flowAtEnd = flowAtStart + 0.05 * (flowMax - flowAtStart);
  const maxLookaheadIdx = Math.min(hourly.length - 1, n + 168);

  let flowEnd = -1;
  let minPostFlow = flowMax;
  let minPostIdx = n;
  for (let k = n + 1; k <= maxLookaheadIdx; k++) {
    if (hourly[k].flowHr < minPostFlow) {
      minPostFlow = hourly[k].flowHr;
      minPostIdx = k;
    }
    if (hourly[k].flowHr <= flowAtEnd) {
      flowEnd = Math.min(maxLookaheadIdx, k + 1);
      break;
    }
    // If flow has dropped noticeably and then starts rising into a new storm, end at the trough
    if (
      k > minPostIdx + 2 &&
      minPostFlow < flowAtStart + 0.5 * (flowMax - flowAtStart) &&
      hourly[k].flowHr > minPostFlow + 0.1 * (flowMax - flowAtStart)
    ) {
      flowEnd = minPostIdx;
      break;
    }
  }
  if (flowEnd < 0) {
    flowEnd = minPostIdx > n ? minPostIdx : maxLookaheadIdx;
  }
  if (flowStart >= flowEnd || flowStart >= n || flowEnd <= n) {
    return null;
  }

  // Preserve recession while still falling above FlowAtStart
  while (
    flowEnd + 1 <= maxLookaheadIdx &&
    hourly[flowEnd].flowHr > flowAtStart &&
    hourly[flowEnd].flowHr >= hourly[flowEnd + 1].flowHr
  ) {
    flowEnd += 1;
  }

  const evStartMs = hourly[flowStart].hourMs;
  const evEndMs = hourly[flowEnd].hourMs + MS_PER_HOUR;

  // Extract 15-min data with a 12h buffer for visual context
  const bufferMs = 12 * MS_PER_HOUR;
  const evDf = tsDataArray.filter(d => d.datetime >= evStartMs - bufferMs && d.datetime <= evEndMs + bufferMs);
  const coreFlowDf = tsDataArray.filter(d => d.datetime >= evStartMs && d.datetime <= evEndMs);
  if (coreFlowDf.length === 0) return null;

  let maxLevel = -Infinity;
  let actualPeakDt = null;
  for (const d of coreFlowDf) {
    if (d.level_m > maxLevel) {
      maxLevel = d.level_m;
      actualPeakDt = d.datetime;
    }
  }

  // FEDS Rain Core: isolate the main causal rainfall event up to the flow peak (flowStart .. peakHourIdx)
  const actualPeakHourMs = Math.floor(actualPeakDt / MS_PER_HOUR) * MS_PER_HOUR;
  let peakHourIdx = n;
  for (let k = flowStart; k <= flowEnd; k++) {
    if (hourly[k].hourMs >= actualPeakHourMs) {
      peakHourIdx = k;
      break;
    }
  }

  let rcPeak = flowStart;
  let maxRainHr = -1;
  for (let k = flowStart; k <= peakHourIdx; k++) {
    if (hourly[k].rainHr > maxRainHr) {
      maxRainHr = hourly[k].rainHr;
      rcPeak = k;
    }
  }

  const iet = Math.max(1, Math.round(ietHours));
  let rcS = rcPeak;
  let rcE = rcPeak;

  while (rcS > flowStart) {
    let maxPrev = 0;
    const from = Math.max(flowStart, rcS - iet);
    for (let k = from; k < rcS; k++) {
      if (hourly[k].rainHr > maxPrev) maxPrev = hourly[k].rainHr;
    }
    if (maxPrev > rainThresh) rcS -= 1;
    else break;
  }

  while (rcE < peakHourIdx) {
    let maxNext = 0;
    const to = Math.min(peakHourIdx, rcE + iet);
    for (let k = rcE + 1; k <= to; k++) {
      if (hourly[k].rainHr > maxNext) maxNext = hourly[k].rainHr;
    }
    if (maxNext > rainThresh) rcE += 1;
    else break;
  }

  const rcStartMs = hourly[rcS].hourMs;
  const rcEndMs = Math.min(actualPeakDt, hourly[rcE].hourMs + MS_PER_HOUR);
  const rainCorePoints = tsDataArray.filter(d => d.datetime >= rcStartMs && d.datetime <= rcEndMs);
  const rainStats = computeRainStats(rainCorePoints);
  if (!rainStats) return null;

  return {
    evDf,
    actualPeakDt,
    maxLevel,
    centroidDt: rainStats.centroidDt,
    rainIntensityMax: rainStats.maxIntensity,
    flowStartMs: evStartMs,
    flowEndMs: evEndMs,
    rainCoreStartMs: rcStartMs,
    rainCoreEndMs: rcEndMs,
    method: 'FEDS'
  };
};

export const processEvents = (sharedData) => {
  const {
    rainDataList,
    weights,
    levelData,
    potData,
    topN,
    detectionMode = 'feds',
    ietHours = 12,
    pathHours = 4,
    rainThresh = 0.4,
    preWindowHours = 120,
    postWindowHours = 24,
    causalWindowHours = 24
  } = sharedData;

  // Build lookup for rain by gauge (only active gauges with weight > 0)
  const weightLookup = {};
  weights.forEach(w => {
    if (w.weight > 0) weightLookup[w.name] = w.weight;
  });

  const activeGaugeNames = Object.keys(weightLookup).filter(name => rainDataList[name]);
  const rainMap = {};
  for (const gaugeName of activeGaugeNames) {
    rainMap[gaugeName] = {};
    for (const row of rainDataList[gaugeName]) {
      rainMap[gaugeName][row.datetime] = row.value;
    }
  }

  // Precompute Areal Rainfall
  const tsDataMap = {};
  levelData.forEach(row => {
    let arealRain = 0;
    let rainValid = false;
    for (const gaugeName of activeGaugeNames) {
      const w = weightLookup[gaugeName];
      const r = rainMap[gaugeName][row.datetime];
      if (r !== undefined && r !== null && Number.isFinite(r)) {
        arealRain += r * w;
        rainValid = true;
      }
    }
    tsDataMap[row.datetime] = {
      datetime: row.datetime,
      level_m: row.level_m,
      areal_rain_mm: rainValid ? arealRain : 0
    };
  });

  const tsDataArray = Object.values(tsDataMap).sort((a, b) => a.datetime - b.datetime);
  const hourly = detectionMode === 'feds'
    ? buildHourlyFedsSeries(tsDataArray, ietHours, rainThresh)
    : null;

  const eventsRaw = {};
  let metrics = [];

  const preMs = preWindowHours * MS_PER_HOUR;
  const postMs = postWindowHours * MS_PER_HOUR;
  const causalMs = causalWindowHours * MS_PER_HOUR;

  for (let i = 0; i < potData.length; i++) {
    const peakDt = potData[i].datetime;
    let result = null;

    if (detectionMode === 'feds' && hourly) {
      result = delineateEventFeds(hourly, tsDataArray, peakDt, ietHours, pathHours, rainThresh);
    }

    // Fixed-window mode (or fallback if FEDS couldn't delineate an event)
    if (!result) {
      const windowStart = peakDt - preMs;
      const windowEnd = peakDt + postMs;
      const evDf = tsDataArray.filter(d => d.datetime >= windowStart && d.datetime <= windowEnd);

      if (evDf.length > 0) {
        let maxLevel = -Infinity;
        let actualPeakDt = null;
        for (const d of evDf) {
          if (d.level_m > maxLevel) {
            maxLevel = d.level_m;
            actualPeakDt = d.datetime;
          }
        }

        const causalStart = actualPeakDt - causalMs;
        const causalWin = evDf.filter(d => d.datetime >= causalStart && d.datetime <= actualPeakDt);
        const rainStats = computeRainStats(causalWin);

        if (rainStats) {
          result = {
            evDf,
            actualPeakDt,
            maxLevel,
            centroidDt: rainStats.centroidDt,
            rainIntensityMax: rainStats.maxIntensity,
            flowStartMs: null,
            flowEndMs: null,
            rainCoreStartMs: causalStart,
            rainCoreEndMs: actualPeakDt,
            method: detectionMode === 'feds' ? 'Fixed (Fallback)' : 'Fixed'
          };
        }
      }
    }

    if (result) {
      const lagH = (result.actualPeakDt - result.centroidDt) / MS_PER_HOUR;
      metrics.push({
        ID: i + 1,
        Event_Peak_Time: peakDt,
        Flow_Peak_Time: result.actualPeakDt,
        Rain_Centroid_Time: result.centroidDt,
        Max_Level_m: result.maxLevel,
        Max_Rain_Intensity: result.rainIntensityMax,
        Lag_h: lagH,
        Flow_Start_Time: result.flowStartMs,
        Flow_End_Time: result.flowEndMs,
        Rain_Core_Start: result.rainCoreStartMs,
        Rain_Core_End: result.rainCoreEndMs,
        Method: result.method,
        Auto_Flow_Peak_Time: result.actualPeakDt,
        Auto_Rain_Centroid_Time: result.centroidDt,
        Auto_Max_Level_m: result.maxLevel,
        Auto_Max_Rain_Intensity: result.rainIntensityMax,
        Auto_Lag_h: lagH,
        selected: true
      });

      eventsRaw[i + 1] = result.evDf;
    }
  }

  // Sort by peak level descending and take top N
  metrics.sort((a, b) => b.Max_Level_m - a.Max_Level_m);
  metrics = metrics.slice(0, topN);

  return { eventsRaw, metrics };
};
