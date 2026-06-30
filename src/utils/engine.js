export const processEvents = (sharedData) => {
  const { rainDataList, weights, levelData, potData, topN } = sharedData;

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
  weights.forEach(w => weightLookup[w.name] = w.weight);

  // Precompute Areal Rainfall
  const tsDataMap = {};
  levelData.forEach(row => {
    let arealRain = 0;
    let rainValid = false;
    for (const gaugeName of Object.keys(rainDataList)) {
      const w = weightLookup[gaugeName] || 0;
      const r = rainMap[gaugeName][row.datetime];
      if (r !== undefined) {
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
  
  const h120 = 120 * 60 * 60 * 1000;
  const h24 = 24 * 60 * 60 * 1000;

  for (let i = 0; i < potData.length; i++) {
    const peakDt = potData[i].datetime;
    const windowStart = peakDt - h120;
    const windowEnd = peakDt + h24;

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

      const causalStart = actualPeakDt - h24;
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
        const lagH = (actualPeakDt - centroidDt) / (1000 * 60 * 60);

        metrics.push({
          ID: i + 1,
          Event_Peak_Time: peakDt,
          Flow_Peak_Time: actualPeakDt,
          Rain_Centroid_Time: centroidDt,
          Max_Level_m: maxLevel,
          Max_Rain_Intensity: rainIntensityMax,
          Lag_h: lagH,
          selected: true // Default to true (checked)
        });

        eventsRaw[i + 1] = evDf;
      }
    }
  }

  // Sort and take top N
  metrics.sort((a, b) => b.Max_Level_m - a.Max_Level_m);
  metrics = metrics.slice(0, topN);

  return { eventsRaw, metrics };
};
