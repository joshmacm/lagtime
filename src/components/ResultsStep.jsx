import React from 'react';
import createPlotlyComponent from 'react-plotly.js/factory';
const Plot = createPlotlyComponent(window.Plotly);

function ResultsStep({ sharedData }) {
  const events = sharedData.selectedEvents || [];

  if (events.length === 0) {
    return <div className="glass-card">No events selected for analysis.</div>;
  }

  // Linear Regression helper with zero-variance guard and R^2 calculation
  const linearRegression = (x, y) => {
    const n = y.length;
    if (n < 2) return null;
    let sum_x = 0, sum_y = 0, sum_xy = 0, sum_xx = 0, sum_yy = 0;
    for (let i = 0; i < n; i++) {
      sum_x += x[i];
      sum_y += y[i];
      sum_xy += x[i] * y[i];
      sum_xx += x[i] * x[i];
      sum_yy += y[i] * y[i];
    }
    const denom = n * sum_xx - sum_x * sum_x;
    if (denom === 0) return null;

    const slope = (n * sum_xy - sum_x * sum_y) / denom;
    const intercept = (sum_y - slope * sum_x) / n;

    const ssTot = sum_yy - (sum_y * sum_y) / n;
    let ssRes = 0;
    for (let i = 0; i < n; i++) {
      const pred = slope * x[i] + intercept;
      ssRes += (y[i] - pred) ** 2;
    }
    const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0;

    return { slope, intercept, r2 };
  };

  const levels = events.map(e => e.Max_Level_m);
  const lags = events.map(e => e.Lag_h);
  const intensities = events.map(e => e.Max_Rain_Intensity);

  let trendStage = null;
  const stageLR = linearRegression(levels, lags);
  if (stageLR) {
    const minX = Math.min(...levels);
    const maxX = Math.max(...levels);
    trendStage = {
      x: [minX, maxX],
      y: [stageLR.slope * minX + stageLR.intercept, stageLR.slope * maxX + stageLR.intercept],
      ...stageLR
    };
  }

  let trendIntensity = null;
  const intensityLR = linearRegression(intensities, lags);
  if (intensityLR) {
    const minX = Math.min(...intensities);
    const maxX = Math.max(...intensities);
    trendIntensity = {
      x: [minX, maxX],
      y: [intensityLR.slope * minX + intensityLR.intercept, intensityLR.slope * maxX + intensityLR.intercept],
      ...intensityLR
    };
  }

  const avgLag = lags.reduce((a, b) => a + b, 0) / lags.length;
  const minLag = Math.min(...lags);
  const maxLag = Math.max(...lags);

  const formatDateTime = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 16);

  const handleExportCSV = () => {
    const headers = [
      'ID',
      'Event_Peak_Time_UTC',
      'Flow_Peak_Time_UTC',
      'Rain_Centroid_Time_UTC',
      `Max_${sharedData.dataType}_${sharedData.dataUnit}`,
      'Max_Rain_Intensity_mm',
      'Lag_h'
    ];
    const rows = events.map(e => [
      e.ID,
      new Date(e.Event_Peak_Time).toISOString(),
      new Date(e.Flow_Peak_Time).toISOString(),
      new Date(e.Rain_Centroid_Time).toISOString(),
      e.Max_Level_m.toFixed(4),
      e.Max_Rain_Intensity.toFixed(4),
      e.Lag_h.toFixed(4)
    ]);

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'lag_time_results.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-2">
      <div className="glass-card">
        <h2>Lag Time vs. Peak {sharedData.dataType}</h2>
        {trendStage && (
          <p style={{ fontSize: '0.875rem', marginBottom: '0.5rem' }}>
            y = {trendStage.slope.toFixed(3)}x {trendStage.intercept >= 0 ? '+' : '-'} {Math.abs(trendStage.intercept).toFixed(3)} &nbsp;|&nbsp; R² = {trendStage.r2.toFixed(3)}
          </p>
        )}
        <Plot
          data={[
            {
              x: levels,
              y: lags,
              type: 'scatter',
              mode: 'markers',
              marker: { color: '#ef4444', size: 10 },
              name: 'Events'
            },
            ...(trendStage ? [{
              x: trendStage.x,
              y: trendStage.y,
              type: 'scatter',
              mode: 'lines',
              line: { color: '#0f172a', dash: 'dot' },
              name: 'Trend'
            }] : [])
          ]}
          layout={{
            height: 350,
            margin: { t: 20, r: 20, l: 40, b: 40 },
            paper_bgcolor: 'transparent',
            plot_bgcolor: 'transparent',
            font: { color: '#0f172a' },
            xaxis: { title: `Peak ${sharedData.dataType} (${sharedData.dataUnit})`, gridcolor: 'rgba(0,0,0,0.1)' },
            yaxis: { title: 'Lag Time (h)', gridcolor: 'rgba(0,0,0,0.1)' }
          }}
          config={{ responsive: true, displayModeBar: false }}
          style={{ width: '100%' }}
        />
      </div>

      <div className="glass-card">
        <h2>Lag Time vs. Rainfall Intensity</h2>
        {trendIntensity && (
          <p style={{ fontSize: '0.875rem', marginBottom: '0.5rem' }}>
            y = {trendIntensity.slope.toFixed(3)}x {trendIntensity.intercept >= 0 ? '+' : '-'} {Math.abs(trendIntensity.intercept).toFixed(3)} &nbsp;|&nbsp; R² = {trendIntensity.r2.toFixed(3)}
          </p>
        )}
        <Plot
          data={[
            {
              x: intensities,
              y: lags,
              type: 'scatter',
              mode: 'markers',
              marker: { color: '#3b82f6', size: 10 },
              name: 'Events'
            },
            ...(trendIntensity ? [{
              x: trendIntensity.x,
              y: trendIntensity.y,
              type: 'scatter',
              mode: 'lines',
              line: { color: '#0f172a', dash: 'dot' },
              name: 'Trend'
            }] : [])
          ]}
          layout={{
            height: 350,
            margin: { t: 20, r: 20, l: 40, b: 40 },
            paper_bgcolor: 'transparent',
            plot_bgcolor: 'transparent',
            font: { color: '#0f172a' },
            xaxis: { title: 'Max 15min Rainfall (mm)', gridcolor: 'rgba(0,0,0,0.1)' },
            yaxis: { title: 'Lag Time (h)', gridcolor: 'rgba(0,0,0,0.1)' }
          }}
          config={{ responsive: true, displayModeBar: false }}
          style={{ width: '100%' }}
        />
      </div>

      <div className="glass-card" style={{ gridColumn: 'span 2' }}>
        <div className="flex justify-between items-center mb-4">
          <h2 className="mb-0">Summary Statistics</h2>
          <button className="btn btn-primary" onClick={handleExportCSV}>
            Download Results CSV
          </button>
        </div>
        <div className="table-container mb-6">
          <table>
            <thead>
              <tr>
                <th>Event Count</th>
                <th>Avg Lag (h)</th>
                <th>Min Lag (h)</th>
                <th>Max Lag (h)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{events.length}</td>
                <td>{avgLag.toFixed(2)}</td>
                <td>{minLag.toFixed(2)}</td>
                <td>{maxLag.toFixed(2)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h3>Selected Events Breakdown</h3>
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Event Date (UTC)</th>
                <th>Flow Peak (UTC)</th>
                <th>Rain Centroid (UTC)</th>
                <th>Peak {sharedData.dataType} ({sharedData.dataUnit})</th>
                <th>Max Rain (mm)</th>
                <th>Lag Time (h)</th>
              </tr>
            </thead>
            <tbody>
              {events.map(e => (
                <tr key={e.ID}>
                  <td>{new Date(e.Event_Peak_Time).toISOString().split('T')[0]}</td>
                  <td>{formatDateTime(e.Flow_Peak_Time)}</td>
                  <td>{formatDateTime(e.Rain_Centroid_Time)}</td>
                  <td>{e.Max_Level_m.toFixed(3)}</td>
                  <td>{e.Max_Rain_Intensity.toFixed(2)}</td>
                  <td><strong>{e.Lag_h.toFixed(2)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default ResultsStep;
