import React, { useState, useEffect } from 'react';
import createPlotlyComponent from 'react-plotly.js/factory';
const Plot = createPlotlyComponent(window.Plotly);
import { processEvents } from '../utils/engine';

function EventStep({ sharedData, updateSharedData, onNext }) {
  const [loading, setLoading] = useState(false);
  const [metrics, setMetrics] = useState([]);
  const [adjustingEventId, setAdjustingEventId] = useState(null);
  const [modalState, setModalState] = useState({ peak: null, centroid: null });

  // Load metrics from sharedData if they exist, to persist state
  useEffect(() => {
    if (sharedData.metrics && sharedData.metrics.length > 0) {
      setMetrics(sharedData.metrics);
    }
  }, [sharedData.metrics]);

  const handleAnalyse = () => {
    setLoading(true);
    setTimeout(() => {
      const res = processEvents(sharedData);
      setMetrics(res.metrics);
      updateSharedData({ eventsRaw: res.eventsRaw, metrics: res.metrics });
      setLoading(false);
    }, 100);
  };

  const handleToggleSelect = (id) => {
    const newMetrics = metrics.map(m => m.ID === id ? { ...m, selected: !m.selected } : m);
    setMetrics(newMetrics);
    updateSharedData({ metrics: newMetrics });
  };

  const handleAdjustClick = (m) => {
    setAdjustingEventId(m.ID);
    setModalState({ peak: m.Flow_Peak_Time, centroid: m.Rain_Centroid_Time });
  };

  const handleProceed = () => {
    const selectedEvents = metrics.filter(m => m.selected);
    updateSharedData({ selectedEvents });
    onNext();
  };

  const renderPlots = () => {
    if (metrics.length === 0) return null;

    return (
      <div className="grid grid-cols-2 mt-6">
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
        if (data.points[0].curveNumber === 1) {
          const clickedDate = new Date(data.points[0].x).getTime();
          setModalState(prev => ({ ...prev, peak: clickedDate }));
        }
      }
    };

    const handlePlotSelect = (data) => {
      if (data && data.range && data.range.x) {
        // Ensure we parse dates correctly depending on Plotly's string output format
        const minX = new Date(data.range.x[0]).getTime();
        const maxX = new Date(data.range.x[1]).getTime();
        
        const subDf = df.filter(d => d.datetime >= minX && d.datetime <= maxX);
        if (subDf.length > 0) {
          let totalRain = 0;
          let sumDtRain = 0;
          for (const d of subDf) {
            totalRain += d.areal_rain_mm;
            sumDtRain += d.datetime * d.areal_rain_mm;
          }
          if (totalRain > 0) {
            setModalState(prev => ({ ...prev, centroid: sumDtRain / totalRain }));
          }
        }
      }
    };

    const handleSaveAdjustments = () => {
      const newMetrics = metrics.map(x => {
        if (x.ID === adjustingEventId) {
          const lagH = (modalState.peak - modalState.centroid) / (1000 * 60 * 60);
          return { ...x, Flow_Peak_Time: modalState.peak, Rain_Centroid_Time: modalState.centroid, Lag_h: lagH };
        }
        return x;
      });
      setMetrics(newMetrics);
      updateSharedData({ metrics: newMetrics });
      setAdjustingEventId(null);
    };

    return (
      <div style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', backgroundColor: 'rgba(255, 255, 255, 0.8)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="glass-card" style={{ width: '90%', maxWidth: '1000px', backgroundColor: '#ffffff' }}>
          <h2>Adjust Event: {new Date(m.Event_Peak_Time).toISOString().split('T')[0]}</h2>
          <p>
            1. Click the Line Plot to pick a new Flow Peak.<br/>
            2. Use the 'Box Select' tool (top right of chart) on the Bar Plot to highlight a new rainfall window for the Centroid.
          </p>
          
          <Plot
            data={[
              { x: xDates, y: rain, type: 'bar', marker: { color: 'steelblue' }, name: 'Rain', yaxis: 'y2' },
              { x: xDates, y: level, type: 'scatter', mode: 'lines', line: { color: 'darkred', width: 2 }, name: sharedData.dataType }
            ]}
            layout={{
              height: 450, margin: { t: 20, r: 40, l: 40, b: 30 }, showlegend: false,
              paper_bgcolor: 'transparent', plot_bgcolor: 'transparent', font: { color: '#0f172a' },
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
        <h2>Event Selection & Adjustment</h2>
        <p>Extract event windows and compute lag times.</p>
        <button 
          className="btn btn-primary" 
          onClick={handleAnalyse}
          disabled={loading}
        >
          {loading ? 'Analysing...' : 'Analyse All POT Events'}
        </button>
        {metrics.length > 0 && (
          <button className="btn btn-success ml-4" onClick={handleProceed} style={{marginLeft: '1rem'}}>
            Proceed with Selected ({metrics.filter(m => m.selected).length})
          </button>
        )}
      </div>

      {renderPlots()}
    </div>
  );
}

export default EventStep;
