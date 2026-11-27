export const processEvents = (sharedData) => {
  const {
    rainDataList,
    weights,
    levelData,
    potData,
    topN,
    preWindowHours = 120,
    postWindowHours = 24,
    causalWindowHours = 24
  } = sharedData;

  // Build lookup for rain by gauge
  const rainMap = {};
  for (const [gaugeName, data] of Object.entries(rainDataList)) {
    rainMap[gaugeName] = {};
    for (const row of data) {
      rainMap[gaugeName][row.datetime] = row.value;
    }
  }

  // Build weight lookup
  const weightLookup = {};
  weights.forEach(w => { weightLookup[w.name] = w.weight; });

  // Precompute Areal Rainfall
  const tsDataMap = {};
  levelData.forEach(row => {
    let arealRain = 0;
    let rainValid = false;
    for (const gaugeName of Object.keys(rainDataList)) {
      const w = weightLookup[gaugeName] || 0;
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

  const eventsRaw = {};
  let metrics = [];

  const msPerHour = 60 * 60 * 1000;
  const preMs = preWindowHours * msPerHour;
  const postMs = postWindowHours * msPerHour;
  const causalMs = causalWindowHours * msPerHour;

  for (let i = 0; i < potData.length; i++) {
    const peakDt = potData[i].datetime;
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

      let totalRain = 0;
      let rainIntensityMax = 0;
      for (const d of causalWin) {
        totalRain += d.areal_rain_mm;
        if (d.areal_rain_mm > rainIntensityMax) rainIntensityMax = d.areal_rain_mm;
      }

      if (causalWin.length > 0 && totalRain > 0) {
        let sumDtRain = 0;
        for (const d of causalWin) {
          sumDtRain += d.datetime * d.areal_rain_mm;
        }
        const centroidDt = sumDtRain / totalRain;
        const lagH = (actualPeakDt - centroidDt) / msPerHour;

        metrics.push({
          ID: i + 1,
          Event_Peak_Time: peakDt,
          Flow_Peak_Time: actualPeakDt,
          Rain_Centroid_Time: centroidDt,
          Max_Level_m: maxLevel,
          Max_Rain_Intensity: rainIntensityMax,
          Lag_h: lagH,
          Auto_Flow_Peak_Time: actualPeakDt,
          Auto_Rain_Centroid_Time: centroidDt,
          Auto_Max_Level_m: maxLevel,
          Auto_Max_Rain_Intensity: rainIntensityMax,
          Auto_Lag_h: lagH,
          selected: true
        });

        eventsRaw[i + 1] = evDf;
      }
    }
  }

  // Sort by peak level descending and take top N
  metrics.sort((a, b) => b.Max_Level_m - a.Max_Level_m);
  metrics = metrics.slice(0, topN);

  return { eventsRaw, metrics };
};
