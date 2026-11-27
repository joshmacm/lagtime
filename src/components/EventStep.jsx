import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import createPlotlyComponent from 'react-plotly.js/factory';
const Plot = createPlotlyComponent(window.Plotly);
import { processEvents } from '../utils/engine';

function EventStep({ sharedData, updateSharedData, onNext }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [metrics, setMetrics] = useState([]);
  const [adjustingEventId, setAdjustingEventId] = useState(null);
  const [adjustMode, setAdjustMode] = useState('peak'); // 'peak' | 'rain'
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [modalState, setModalState] = useState({
    peak: null,
    centroid: null,
    maxLevel: null,
    maxRainIntensity: null,
    rainCoreStart: null,
    rainCoreEnd: null
  });

  const [detectionMode, setDetectionMode] = useState(sharedData.detectionMode ?? 'feds');
  const [ietHours, setIetHours] = useState(sharedData.ietHours ?? 12);
  const [pathHours, setPathHours] = useState(sharedData.pathHours ?? 4);
  const [rainThresh, setRainThresh] = useState(sharedData.rainThresh ?? 0.4);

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
          detectionMode,
          ietHours,
          pathHours,
          rainThresh,
          preWindowHours,
          postWindowHours,
          causalWindowHours
        });
        syncMetrics(res.metrics, {
          eventsRaw: res.eventsRaw,
          detectionMode,
          ietHours,
          pathHours,
          rainThresh,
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
    setAdjustMode('peak');
    setModalState({
      peak: m.Flow_Peak_Time,
      centroid: m.Rain_Centroid_Time,
      maxLevel: m.Max_Level_m,
      maxRainIntensity: m.Max_Rain_Intensity,
      rainCoreStart: m.Rain_Core_Start,
      rainCoreEnd: m.Rain_Core_End
    });
  };

  const handleProceed = () => {
    const selectedEvents = metrics.filter(m => m.selected);
    updateSharedData({ selectedEvents });
    onNext();
  };

  const buildEventShapes = (m, peakTime, centroidTime, rainStartOverride, rainEndOverride) => {
    const shapes = [];
    const rcStart = rainStartOverride !== undefined ? rainStartOverride : m.Rain_Core_Start;
    const rcEnd = rainEndOverride !== undefined ? rainEndOverride : m.Rain_Core_End;

    if (rcStart && rcEnd) {
      shapes.push({
        type: 'rect',
        x0: new Date(rcStart).toISOString(),
        x1: new Date(rcEnd).toISOString(),
        y0: 0,
        y1: 1,
        yref: 'paper',
        fillcolor: 'rgba(59, 130, 246, 0.12)',
        line: { width: 0 },
        layer: 'below'
      });
    }

    if (m.Flow_Start_Time && m.Flow_End_Time) {
      shapes.push(
        {
          type: 'line',
          x0: new Date(m.Flow_Start_Time),
          x1: new Date(m.Flow_Start_Time),
          y0: 0,
          y1: 1,
          yref: 'paper',
          line: { color: 'rgba(100, 116, 139, 0.6)', dash: 'dot', width: 1.5 }
        },
        {
          type: 'line',
          x0: new Date(m.Flow_End_Time),
          x1: new Date(m.Flow_End_Time),
          y0: 0,
          y1: 1,
          yref: 'paper',
          line: { color: 'rgba(100, 116, 139, 0.6)', dash: 'dot', width: 1.5 }
        }
      );
    }

    shapes.push(
      {
        type: 'line',
        x0: new Date(centroidTime),
        x1: new Date(centroidTime),
        y0: 0,
        y1: 1,
        yref: 'paper',
        line: { color: '#3b82f6', dash: 'dash', width: 2 }
      },
      {
        type: 'line',
        x0: new Date(peakTime),
        x1: new Date(peakTime),
        y0: 0,
        y1: 1,
        yref: 'paper',
        line: { color: '#ef4444', dash: 'dash', width: 2 }
      }
    );

    return shapes;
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
          <span><strong style={{ color: 'rgba(59, 130, 246, 0.45)' }}>█</strong> Rain Core Window</span>
          <span><strong style={{ color: '#64748b' }}>··</strong> Event Start / End</span>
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
                  <div className="flex items-center gap-2">
                    <h3 className="mb-0">
                      {new Date(m.Event_Peak_Time).toISOString().split('T')[0]} (Lag: {m.Lag_h.toFixed(1)}h)
                    </h3>
                    {m.Method && (
                      <span
                        style={{
                          fontSize: '0.7rem',
                          padding: '2px 6px',
                          borderRadius: '999px',
                          backgroundColor: m.Method === 'FEDS' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(100, 116, 139, 0.15)',
                          color: m.Method === 'FEDS' ? '#047857' : '#475569',
                          fontWeight: 600
                        }}
                      >
                        {m.Method}
                      </span>
                    )}
                  </div>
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
                    shapes: buildEventShapes(m, m.Flow_Peak_Time, m.Rain_Centroid_Time)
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

    const xDates = df.map(d => new Date(d.datetime).toISOString());
    const rain = df.map(d => d.areal_rain_mm);
    const level = df.map(d => d.level_m);

    const handlePlotClick = (data) => {
      if (adjustMode !== 'peak') return;
      if (data.points && data.points.length > 0) {
        const pt = data.points.find(p => p.pointIndex !== undefined);
        if (pt && df[pt.pointIndex]) {
          const row = df[pt.pointIndex];
          setModalState(prev => ({
            ...prev,
            peak: row.datetime,
            maxLevel: row.level_m
          }));
        }
      }
    };

    const handlePlotSelect = (data) => {
      if (data && data.range && data.range.x) {
        const parseUtc = (val) => {
          if (typeof val === 'number') return val;
          const str = String(val).trim();
          const iso = str.includes('T') ? (str.endsWith('Z') ? str : `${str}Z`) : `${str.replace(' ', 'T')}Z`;
          return new Date(iso).getTime();
        };
        const minX = parseUtc(data.range.x[0]);
        const maxX = parseUtc(data.range.x[1]);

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
              maxRainIntensity: maxIntensity,
              rainCoreStart: minX,
              rainCoreEnd: maxX
            }));
          }
        }
      }
    };

    const handleNudgePeak = (stepDelta) => {
      const curIdx = df.findIndex(d => d.datetime === modalState.peak);
      const baseIdx = curIdx >= 0 ? curIdx : df.reduce((best, d, idx) =>
        Math.abs(d.datetime - modalState.peak) < Math.abs(df[best].datetime - modalState.peak) ? idx : best, 0);
      const nextIdx = Math.max(0, Math.min(df.length - 1, baseIdx + stepDelta));
      const row = df[nextIdx];
      setModalState(prev => ({
        ...prev,
        peak: row.datetime,
        maxLevel: row.level_m
      }));
    };

    const handleResetToAuto = () => {
      setModalState({
        peak: m.Auto_Flow_Peak_Time ?? m.Flow_Peak_Time,
        centroid: m.Auto_Rain_Centroid_Time ?? m.Rain_Centroid_Time,
        maxLevel: m.Auto_Max_Level_m ?? m.Max_Level_m,
        maxRainIntensity: m.Auto_Max_Rain_Intensity ?? m.Max_Rain_Intensity,
        rainCoreStart: m.Rain_Core_Start,
        rainCoreEnd: m.Rain_Core_End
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
            Rain_Core_Start: modalState.rainCoreStart ?? x.Rain_Core_Start,
            Rain_Core_End: modalState.rainCoreEnd ?? x.Rain_Core_End,
            Lag_h: lagH
          };
        }
        return x;
      });
      syncMetrics(newMetrics);
      setAdjustingEventId(null);
    };

    const previewLagH = (modalState.peak - modalState.centroid) / (1000 * 60 * 60);
    const fmtUtc = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

    return createPortal(
      <div
        style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.55)',
          backdropFilter: 'blur(4px)',
          zIndex: 9999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem'
        }}
        onClick={(e) => { if (e.target === e.currentTarget) setAdjustingEventId(null); }}
      >
        <div
          className="glass-card"
          style={{
            width: isFullScreen ? '98vw' : '100%',
            maxWidth: isFullScreen ? 'none' : '1000px',
            height: isFullScreen ? '96vh' : 'auto',
            maxHeight: isFullScreen ? '96vh' : '92vh',
            overflowY: 'auto',
            backgroundColor: '#ffffff',
            display: 'flex',
            flexDirection: 'column'
          }}
        >
          <div className="flex justify-between items-center mb-3" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            <h2 className="mb-0">
              Adjust Event: {new Date(m.Event_Peak_Time).toISOString().split('T')[0]} (Lag: {previewLagH.toFixed(1)}h)
            </h2>
            <div className="flex items-center gap-2">
              <button
                className="btn btn-outline"
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.875rem' }}
                onClick={() => setIsFullScreen(prev => !prev)}
              >
                {isFullScreen ? 'Exit Full Screen' : 'Full Screen'}
              </button>
              <button className="btn btn-outline" style={{ padding: '0.4rem 0.75rem', fontSize: '0.875rem' }} onClick={handleResetToAuto}>
                Reset to Auto
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3 mb-3" style={{ flexWrap: 'wrap' }}>
            <button
              className={`btn ${adjustMode === 'peak' ? 'btn-primary' : 'btn-outline'}`}
              style={{ padding: '0.45rem 0.9rem', fontSize: '0.875rem' }}
              onClick={() => setAdjustMode('peak')}
            >
              1. Pick Flow Peak (Click anywhere on chart)
            </button>
            <button
              className={`btn ${adjustMode === 'rain' ? 'btn-primary' : 'btn-outline'}`}
              style={{ padding: '0.45rem 0.9rem', fontSize: '0.875rem' }}
              onClick={() => setAdjustMode('rain')}
            >
              2. Select Rainfall Window (Drag horizontally)
            </button>
          </div>

          <Plot
            data={[
              { x: xDates, y: rain, type: 'bar', marker: { color: 'steelblue' }, name: 'Rain (mm)', yaxis: 'y2' },
              { x: xDates, y: level, type: 'scatter', mode: 'lines', line: { color: 'darkred', width: 2.5 }, name: sharedData.dataType }
            ]}
            layout={{
              height: isFullScreen ? Math.max(520, window.innerHeight - 280) : 400,
              margin: { t: 16, r: 50, l: 50, b: 35 },
              showlegend: false,
              paper_bgcolor: 'transparent',
              plot_bgcolor: 'transparent',
              font: { color: '#0f172a' },
              hovermode: 'x unified',
              dragmode: adjustMode === 'rain' ? 'select' : false,
              selectdirection: 'h',
              xaxis: { gridcolor: 'rgba(0,0,0,0.1)' },
              yaxis: { title: `${sharedData.dataType} (${sharedData.dataUnit})`, gridcolor: 'rgba(0,0,0,0.1)' },
              yaxis2: { title: 'Rain (mm)', overlaying: 'y', side: 'right', autorange: 'reversed', showgrid: false },
              shapes: buildEventShapes(
                m,
                modalState.peak,
                modalState.centroid,
                modalState.rainCoreStart,
                modalState.rainCoreEnd
              )
            }}
            config={{
              responsive: true,
              displayModeBar: true,
              modeBarButtonsToRemove: ['lasso2d', 'autoScale2d']
            }}
            style={{ width: '100%', cursor: adjustMode === 'peak' ? 'crosshair' : 'col-resize' }}
            onClick={handlePlotClick}
            onSelected={handlePlotSelect}
          />

          <div
            className="flex justify-between items-center mt-3"
            style={{
              flexWrap: 'wrap',
              gap: '0.75rem',
              padding: '0.75rem 1rem',
              backgroundColor: '#f8fafc',
              borderRadius: '8px',
              border: '1px solid rgba(0,0,0,0.08)',
              fontSize: '0.875rem'
            }}
          >
            <div className="flex items-center gap-2">
              <span><strong style={{ color: '#ef4444' }}>Flow Peak:</strong> {fmtUtc(modalState.peak)}</span>
              <button className="btn btn-outline" style={{ padding: '0.15rem 0.5rem', fontSize: '0.8rem' }} onClick={() => handleNudgePeak(-1)}>
                -15m
              </button>
              <button className="btn btn-outline" style={{ padding: '0.15rem 0.5rem', fontSize: '0.8rem' }} onClick={() => handleNudgePeak(1)}>
                +15m
              </button>
            </div>
            <div>
              <span><strong style={{ color: '#3b82f6' }}>Rain Centroid:</strong> {fmtUtc(modalState.centroid)}</span>
            </div>
          </div>

          <div className="flex gap-4 mt-4 justify-end">
            <button className="btn btn-outline" onClick={() => setAdjustingEventId(null)}>Cancel</button>
            <button className="btn btn-success" onClick={handleSaveAdjustments}>Save Changes</button>
          </div>
        </div>
      </div>,
      document.body
    );
  };

  return (
    <div>
      {renderModal()}
      <div className="glass-card">
        <h2>Event Selection &amp; Adjustment</h2>
        <p>Extract event windows and compute lag times using UKCEH FEDS delineation or fixed windows.</p>

        <div className="form-group mb-4" style={{ maxWidth: '420px' }}>
          <label className="form-label">Detection &amp; Centroid Method</label>
          <select
            className="form-control"
            value={detectionMode}
            onChange={e => setDetectionMode(e.target.value)}
          >
            <option value="feds">UKCEH FEDS (Smart Delineation &amp; Rain Core)</option>
            <option value="fixed">Fixed Window (Legacy)</option>
          </select>
        </div>

        {detectionMode === 'feds' ? (
          <div className="grid grid-cols-3 gap-4 mb-4">
            <div className="form-group mb-0">
              <label className="form-label">Inter-Event Time, IET (hours)</label>
              <input
                type="number"
                className="form-control"
                min="1"
                value={ietHours}
                onChange={e => setIetHours(Math.max(1, parseInt(e.target.value, 10) || 12))}
              />
            </div>
            <div className="form-group mb-0">
              <label className="form-label">Catchment Travel Time, PATH (hours)</label>
              <input
                type="number"
                className="form-control"
                min="0"
                value={pathHours}
                onChange={e => setPathHours(Math.max(0, parseInt(e.target.value, 10) || 0))}
              />
            </div>
            <div className="form-group mb-0">
              <label className="form-label">Rain Threshold (mm/hr)</label>
              <input
                type="number"
                className="form-control"
                min="0"
                step="0.1"
                value={rainThresh}
                onChange={e => setRainThresh(Math.max(0, parseFloat(e.target.value) || 0.4))}
              />
            </div>
          </div>
        ) : (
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
        )}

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
