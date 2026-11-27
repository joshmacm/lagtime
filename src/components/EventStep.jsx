import React, { useState, useEffect } from 'react';
import createPlotlyComponent from 'react-plotly.js/factory';
const Plot = createPlotlyComponent(window.Plotly);
import { processEvents } from '../utils/engine';

function EventStep({ sharedData, updateSharedData, onNext }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [metrics, setMetrics] = useState([]);
  const [adjustingEventId, setAdjustingEventId] = useState(null);
  const [modalState, setModalState] = useState({
    peak: null,
    centroid: null,
    maxLevel: null,
    maxRainIntensity: null
  });

  const [preWindowHours, setPreWindowHours] = useState(sharedData.preWindowHours ?? 120);
  const [postWindowHours, setPostWindowHours] = useState(sharedData.postWindowHours ?? 24);
  const [causalWindowHours, setCausalWindowHours] = useState(sharedData.causalWindowHours ?? 24);

  // Load metrics from sharedData if they exist, to persist state
  useEffect(() => {
    if (sharedData.metrics && sharedData.metrics.length > 0) {
      setMetrics(sharedData.metrics);
    }
  }, [sharedData.metrics]);

  const syncMetrics = (newMetrics, extraUpdates = {}) => {
    setMetrics(newMetrics);
    updateSharedData({
      ...extraUpdates,
      metrics: newMetrics,
      selectedEvents: newMetrics.filter(m => m.selected)
    });
  };

  const handleAnalyse = () => {
    setLoading(true);
    setError('');
    setTimeout(() => {
      try {
        const res = processEvents({
          ...sharedData,
          preWindowHours,
          postWindowHours,
          causalWindowHours
        });
        syncMetrics(res.metrics, {
          eventsRaw: res.eventsRaw,
          preWindowHours,
          postWindowHours,
          causalWindowHours
        });
        if (res.metrics.length === 0) {
          setError('No events with valid rainfall and level data were found in the configured windows.');
        }
      } catch (err) {
        console.error('Event processing error:', err);
        setError(err.message || 'Error processing events.');
      } finally {
        setLoading(false);
      }
    }, 50);
  };

  const handleToggleSelect = (id) => {
    const newMetrics = metrics.map(m => (m.ID === id ? { ...m, selected: !m.selected } : m));
    syncMetrics(newMetrics);
  };

  const handleAdjustClick = (m) => {
    setAdjustingEventId(m.ID);
    setModalState({
      peak: m.Flow_Peak_Time,
      centroid: m.Rain_Centroid_Time,
      maxLevel: m.Max_Level_m,
      maxRainIntensity: m.Max_Rain_Intensity
    });
  };

  const handleProceed = () => {
    const selectedEvents = metrics.filter(m => m.selected);
    updateSharedData({ selectedEvents });
    onNext();
  };

  const renderPlots = () => {
    if (metrics.length === 0) return null;

    return (
      <>
        <div
          className="glass-card mt-6"
          style={{ padding: '12px 20px', display: 'flex', flexWrap: 'wrap', gap: '1.5rem', fontSize: '0.875rem' }}
        >
          <span><strong style={{ color: 'steelblue' }}>■</strong> Areal Rainfall (mm)</span>
          <span><strong style={{ color: 'darkred' }}>—</strong> {sharedData.dataType} ({sharedData.dataUnit})</span>
          <span><strong style={{ color: '#3b82f6' }}>--</strong> Rainfall Centroid</span>
          <span><strong style={{ color: '#ef4444' }}>--</strong> Flow/Level Peak</span>
        </div>

        <div className="grid grid-cols-2 mt-4">
          {metrics.map(m => {
            const df = sharedData.eventsRaw[m.ID];
            if (!df) return null;

            const xDates = df.map(d => new Date(d.datetime));
            const rain = df.map(d => d.areal_rain_mm);
            const level = df.map(d => d.level_m);

            return (
              <div key={m.ID} className="glass-card">
                <div className="flex justify-between items-center mb-2">
                  <h3 className="mb-0">
                    {new Date(m.Event_Peak_Time).toISOString().split('T')[0]} (Lag: {m.Lag_h.toFixed(1)}h)
                  </h3>
                  <div className="flex items-center gap-4">
                    <button
                      className="btn btn-outline"
                      style={{ padding: '0.25rem 0.5rem', fontSize: '0.875rem' }}
                      onClick={() => handleAdjustClick(m)}
                    >
                      Adjust
                    </button>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={m.selected}
                        onChange={() => handleToggleSelect(m.ID)}
                      />
                      Keep
                    </label>
                  </div>
                </div>

                <Plot
                  data={[
                    {
                      x: xDates,
                      y: rain,
                      type: 'bar',
                      marker: { color: 'steelblue' },
                      name: 'Rain (mm)',
                      yaxis: 'y2'
                    },
                    {
                      x: xDates,
                      y: level,
                      type: 'scatter',
                      mode: 'lines',
                      line: { color: 'darkred', width: 2 },
                      name: sharedData.dataType
                    }
                  ]}
                  layout={{
                    height: 300,
                    margin: { t: 20, r: 40, l: 40, b: 30 },
                    showlegend: false,
                    paper_bgcolor: 'transparent',
                    plot_bgcolor: 'transparent',
                    font: { color: '#0f172a' },
                    xaxis: {
                      gridcolor: 'rgba(0,0,0,0.1)'
                    },
                    yaxis: {
                      title: `${sharedData.dataType} (${sharedData.dataUnit})`,
                      gridcolor: 'rgba(0,0,0,0.1)'
                    },
                    yaxis2: {
                      title: 'Rain (mm)',
                      overlaying: 'y',
                      side: 'right',
                      autorange: 'reversed',
                      showgrid: false
                    },
                    shapes: [
                      {
                        type: 'line',
                        x0: new Date(m.Rain_Centroid_Time),
                        x1: new Date(m.Rain_Centroid_Time),
                        y0: 0,
                        y1: 1,
                        yref: 'paper',
                        line: { color: '#3b82f6', dash: 'dash', width: 2 }
                      },
                      {
                        type: 'line',
                        x0: new Date(m.Flow_Peak_Time),
                        x1: new Date(m.Flow_Peak_Time),
                        y0: 0,
                        y1: 1,
                        yref: 'paper',
                        line: { color: '#ef4444', dash: 'dash', width: 2 }
                      }
                    ]
                  }}
                  config={{ responsive: true, displayModeBar: false }}
                  style={{ width: '100%' }}
                />
              </div>
            );
          })}
        </div>
      </>
    );
  };

  const renderModal = () => {
    if (!adjustingEventId) return null;

    const m = metrics.find(x => x.ID === adjustingEventId);
    const df = sharedData.eventsRaw[adjustingEventId];
    if (!m || !df) return null;

    const xDates = df.map(d => new Date(d.datetime));
    const rain = df.map(d => d.areal_rain_mm);
    const level = df.map(d => d.level_m);

    const handlePlotClick = (data) => {
      if (data.points && data.points.length > 0) {
        // Curve 1 is the scatter line (level)
        const pt = data.points.find(p => p.curveNumber === 1);
        if (pt) {
          const clickedDate = new Date(pt.x).getTime();
          const clickedLevel = typeof pt.y === 'number' ? pt.y : modalState.maxLevel;
          setModalState(prev => ({
            ...prev,
            peak: clickedDate,
            maxLevel: clickedLevel
          }));
        }
      }
    };

    const handlePlotSelect = (data) => {
      if (data && data.range && data.range.x) {
        const minX = new Date(data.range.x[0]).getTime();
        const maxX = new Date(data.range.x[1]).getTime();

        const subDf = df.filter(d => d.datetime >= minX && d.datetime <= maxX);
        if (subDf.length > 0) {
          let totalRain = 0;
          let sumDtRain = 0;
          let maxIntensity = 0;
          for (const d of subDf) {
            totalRain += d.areal_rain_mm;
            sumDtRain += d.datetime * d.areal_rain_mm;
            if (d.areal_rain_mm > maxIntensity) maxIntensity = d.areal_rain_mm;
          }
          if (totalRain > 0) {
            setModalState(prev => ({
              ...prev,
              centroid: sumDtRain / totalRain,
              maxRainIntensity: maxIntensity
            }));
          }
        }
      }
    };

    const handleResetToAuto = () => {
      setModalState({
        peak: m.Auto_Flow_Peak_Time ?? m.Flow_Peak_Time,
        centroid: m.Auto_Rain_Centroid_Time ?? m.Rain_Centroid_Time,
        maxLevel: m.Auto_Max_Level_m ?? m.Max_Level_m,
        maxRainIntensity: m.Auto_Max_Rain_Intensity ?? m.Max_Rain_Intensity
      });
    };

    const handleSaveAdjustments = () => {
      const newMetrics = metrics.map(x => {
        if (x.ID === adjustingEventId) {
          const lagH = (modalState.peak - modalState.centroid) / (1000 * 60 * 60);
          return {
            ...x,
            Flow_Peak_Time: modalState.peak,
            Rain_Centroid_Time: modalState.centroid,
            Max_Level_m: modalState.maxLevel ?? x.Max_Level_m,
            Max_Rain_Intensity: modalState.maxRainIntensity ?? x.Max_Rain_Intensity,
            Lag_h: lagH
          };
        }
        return x;
      });
      syncMetrics(newMetrics);
      setAdjustingEventId(null);
    };

    const previewLagH = (modalState.peak - modalState.centroid) / (1000 * 60 * 60);

    return (
      <div style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', backgroundColor: 'rgba(255, 255, 255, 0.85)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="glass-card" style={{ width: '90%', maxWidth: '1000px', backgroundColor: '#ffffff' }}>
          <div className="flex justify-between items-center mb-2">
            <h2 className="mb-0">
              Adjust Event: {new Date(m.Event_Peak_Time).toISOString().split('T')[0]} (Lag: {previewLagH.toFixed(1)}h)
            </h2>
            <button className="btn btn-outline" style={{ padding: '0.4rem 0.75rem', fontSize: '0.875rem' }} onClick={handleResetToAuto}>
              Reset to Auto
            </button>
          </div>
          <p>
            1. Click the Line Plot to pick a new Flow Peak.<br />
            2. Use the &apos;Box Select&apos; tool (top right of chart) on the Bar Plot to highlight a new rainfall window for the Centroid.
          </p>

          <Plot
            data={[
              { x: xDates, y: rain, type: 'bar', marker: { color: 'steelblue' }, name: 'Rain', yaxis: 'y2' },
              { x: xDates, y: level, type: 'scatter', mode: 'lines', line: { color: 'darkred', width: 2 }, name: sharedData.dataType }
            ]}
            layout={{
              height: 450,
              margin: { t: 20, r: 40, l: 40, b: 30 },
              showlegend: false,
              paper_bgcolor: 'transparent',
              plot_bgcolor: 'transparent',
              font: { color: '#0f172a' },
              dragmode: 'select',
              xaxis: { gridcolor: 'rgba(0,0,0,0.1)' },
              yaxis: { title: `${sharedData.dataType} (${sharedData.dataUnit})`, gridcolor: 'rgba(0,0,0,0.1)' },
              yaxis2: { title: 'Rain (mm)', overlaying: 'y', side: 'right', autorange: 'reversed', showgrid: false },
              shapes: [
                { type: 'line', x0: new Date(modalState.centroid), x1: new Date(modalState.centroid), y0: 0, y1: 1, yref: 'paper', line: { color: '#3b82f6', dash: 'dash', width: 2 } },
                { type: 'line', x0: new Date(modalState.peak), x1: new Date(modalState.peak), y0: 0, y1: 1, yref: 'paper', line: { color: '#ef4444', dash: 'dash', width: 2 } }
              ]
            }}
            config={{ responsive: true, displayModeBar: true }}
            style={{ width: '100%' }}
            onClick={handlePlotClick}
            onSelected={handlePlotSelect}
          />

          <div className="flex gap-4 mt-6 justify-end">
            <button className="btn btn-outline" onClick={() => setAdjustingEventId(null)}>Cancel</button>
            <button className="btn btn-success" onClick={handleSaveAdjustments}>Save Changes</button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div>
      {renderModal()}
      <div className="glass-card">
        <h2>Event Selection &amp; Adjustment</h2>
        <p>Extract event windows and compute lag times.</p>

        <div className="grid grid-cols-3 gap-4 mb-4">
          <div className="form-group mb-0">
            <label className="form-label">Pre-Peak Window (hours)</label>
            <input
              type="number"
              className="form-control"
              min="1"
              value={preWindowHours}
              onChange={e => setPreWindowHours(Math.max(1, parseInt(e.target.value, 10) || 120))}
            />
          </div>
          <div className="form-group mb-0">
            <label className="form-label">Post-Peak Window (hours)</label>
            <input
              type="number"
              className="form-control"
              min="1"
              value={postWindowHours}
              onChange={e => setPostWindowHours(Math.max(1, parseInt(e.target.value, 10) || 24))}
            />
          </div>
          <div className="form-group mb-0">
            <label className="form-label">Causal Rain Window (hours)</label>
            <input
              type="number"
              className="form-control"
              min="1"
              value={causalWindowHours}
              onChange={e => setCausalWindowHours(Math.max(1, parseInt(e.target.value, 10) || 24))}
            />
          </div>
        </div>

        {error && (
          <div
            style={{
              padding: '0.75rem 1rem',
              marginBottom: '1rem',
              borderRadius: '8px',
              backgroundColor: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              color: '#b91c1c',
              fontSize: '0.9rem'
            }}
          >
            {error}
          </div>
        )}

        <button
          className="btn btn-primary"
          onClick={handleAnalyse}
          disabled={loading}
        >
          {loading ? 'Analysing...' : 'Analyse All POT Events'}
        </button>
        {metrics.length > 0 && (
          <button className="btn btn-success ml-4" onClick={handleProceed} style={{ marginLeft: '1rem' }}>
            Proceed with Selected ({metrics.filter(m => m.selected).length})
          </button>
        )}
      </div>

      {renderPlots()}
    </div>
  );
}

export default EventStep;
