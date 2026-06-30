import React from 'react';
import createPlotlyComponent from 'react-plotly.js/factory';
const Plot = createPlotlyComponent(window.Plotly);

function ResultsStep({ sharedData }) {
  const events = sharedData.selectedEvents || [];

  if (events.length === 0) {
    return <div className="glass-card">No events selected for analysis.</div>;
  }

  // Linear Regression helper
  const linearRegression = (x, y) => {
    const n = y.length;
    let sum_x = 0, sum_y = 0, sum_xy = 0, sum_xx = 0;
    for (let i = 0; i < n; i++) {
      sum_x += x[i];
      sum_y += y[i];
      sum_xy += (x[i] * y[i]);
      sum_xx += (x[i] * x[i]);
    }
    const slope = (n * sum_xy - sum_x * sum_y) / (n * sum_xx - sum_x * sum_x);
    const intercept = (sum_y - slope * sum_x) / n;
    return { slope, intercept };
  };

  const levels = events.map(e => e.Max_Level_m);
  const lags = events.map(e => e.Lag_h);
  const intensities = events.map(e => e.Max_Rain_Intensity);

  let trendStage = null;
  if (levels.length >= 2) {
    const lr = linearRegression(levels, lags);
    const minX = Math.min(...levels);
    const maxX = Math.max(...levels);
    trendStage = {
      x: [minX, maxX],
      y: [lr.slope * minX + lr.intercept, lr.slope * maxX + lr.intercept]
    };
  }

  let trendIntensity = null;
  if (intensities.length >= 2) {
    const lr = linearRegression(intensities, lags);
    const minX = Math.min(...intensities);
    const maxX = Math.max(...intensities);
    trendIntensity = {
      x: [minX, maxX],
      y: [lr.slope * minX + lr.intercept, lr.slope * maxX + lr.intercept]
    };
  }

  const avgLag = lags.reduce((a, b) => a + b, 0) / lags.length;
  const minLag = Math.min(...lags);
  const maxLag = Math.max(...lags);

  return (
    <div className="grid grid-cols-2">
      <div className="glass-card">
        <h2>Lag Time vs. Peak Stage</h2>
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
        <h2>Summary Statistics</h2>
        <div className="table-container">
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
      </div>
    </div>
  );
}

export default ResultsStep;
