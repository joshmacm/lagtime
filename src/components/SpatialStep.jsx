import React, { useState, useEffect } from 'react';
import * as turf from '@turf/turf';
import { calculateWeights } from '../utils/spatial';
import { MapContainer, TileLayer, Marker, Popup, GeoJSON, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

const POLYGON_COLORS = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#84cc16',
  '#f97316',
  '#6366f1',
  '#14b8a6'
];

function FitBounds({ bounds }) {
  const map = useMap();
  useEffect(() => {
    if (bounds) {
      map.fitBounds(bounds, { padding: [24, 24] });
    }
  }, [map, bounds]);
  return null;
}

function SpatialStep({ sharedData, updateSharedData, onNext }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const excludedGauges = sharedData.excludedGauges || [];
  const activeGauges = (sharedData.gauges || []).filter(g => !excludedGauges.includes(g.name));

  const runWeightCalculation = (gaugesToUse, nextExcluded) => {
    setLoading(true);
    setError('');
    setTimeout(() => {
      try {
        const { weights, thiessen } = calculateWeights(sharedData.catchment, gaugesToUse);
        updateSharedData({
          weights,
          thiessen,
          ...(nextExcluded !== undefined ? { excludedGauges: nextExcluded } : {})
        });
      } catch (err) {
        console.error('Spatial calculation error', err);
        setError(err.message || 'Error calculating Thiessen polygons. Ensure catchment and gauge locations overlap.');
      }
      setLoading(false);
    }, 30);
  };

  const handleCalculate = () => {
    runWeightCalculation(activeGauges);
  };

  const handleToggleGauge = (gaugeName) => {
    const isExcluded = excludedGauges.includes(gaugeName);
    const nextExcluded = isExcluded
      ? excludedGauges.filter(name => name !== gaugeName)
      : [...excludedGauges, gaugeName];

    const nextActive = (sharedData.gauges || []).filter(g => !nextExcluded.includes(g.name));
    if (nextActive.length === 0) {
      setError('At least one rain gauge must remain included.');
      return;
    }

    setError('');
    // If weights are already computed, recalculate immediately so map & table stay in sync
    if (sharedData.weights) {
      runWeightCalculation(nextActive, nextExcluded);
    } else {
      updateSharedData({ excludedGauges: nextExcluded });
    }
  };

  // Build deterministic color mapping by gauge name
  const colorByGauge = {};
  (sharedData.gauges || []).forEach((g, idx) => {
    colorByGauge[g.name] = POLYGON_COLORS[idx % POLYGON_COLORS.length];
  });

  const weightByGauge = {};
  (sharedData.weights || []).forEach(w => {
    weightByGauge[w.name] = w.weight;
  });

  const renderThiessenPolygons = () => {
    if (!sharedData.thiessen) return null;
    const key = (sharedData.weights || []).map(w => `${w.name}:${w.weight.toFixed(4)}`).join('|');
    return (
      <GeoJSON
        key={key}
        data={sharedData.thiessen}
        style={(feature) => ({
          color: '#0f172a',
          weight: 1.5,
          fillOpacity: 0.45,
          fillColor: colorByGauge[feature?.properties?.name] || POLYGON_COLORS[0]
        })}
        onEachFeature={(feature, layer) => {
          if (feature.properties && feature.properties.name) {
            layer.bindPopup(`${feature.properties.name} (Weight: ${(feature.properties.weight).toFixed(3)})`);
          }
        }}
      />
    );
  };

  // Compute bounds covering both catchment and gauges
  let bounds = null;
  const allLats = [];
  const allLons = [];
  if (sharedData.catchment) {
    try {
      const [minLon, minLat, maxLon, maxLat] = turf.bbox(sharedData.catchment);
      if ([minLon, minLat, maxLon, maxLat].every(Number.isFinite)) {
        allLats.push(minLat, maxLat);
        allLons.push(minLon, maxLon);
      }
    } catch {
      // Ignore invalid bbox
    }
  }
  if (sharedData.gauges && sharedData.gauges.length > 0) {
    sharedData.gauges.forEach(g => {
      allLats.push(g.lat);
      allLons.push(g.lon);
    });
  }
  if (allLats.length > 0 && allLons.length > 0) {
    bounds = [
      [Math.min(...allLats), Math.min(...allLons)],
      [Math.max(...allLats), Math.max(...allLons)]
    ];
  }

  return (
    <div className="grid grid-cols-2">
      <div className="glass-card flex flex-col gap-4">
        <h2>Spatial Analysis</h2>
        <p>Select which rain gauges to include and calculate Thiessen polygon area weights.</p>

        <div className="table-container" style={{ maxHeight: '340px', overflowY: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th style={{ width: '70px' }}>Include</th>
                <th>Gauge Name</th>
                <th>Weight (Area Fraction)</th>
              </tr>
            </thead>
            <tbody>
              {(sharedData.gauges || []).map((g, i) => {
                const isIncluded = !excludedGauges.includes(g.name);
                const weight = weightByGauge[g.name];
                return (
                  <tr key={g.name || i} style={{ opacity: isIncluded ? 1 : 0.55 }}>
                    <td>
                      <input
                        type="checkbox"
                        checked={isIncluded}
                        onChange={() => handleToggleGauge(g.name)}
                        disabled={loading}
                      />
                    </td>
                    <td>
                      <span
                        style={{
                          display: 'inline-block',
                          width: '10px',
                          height: '10px',
                          borderRadius: '50%',
                          backgroundColor: isIncluded ? (colorByGauge[g.name] || POLYGON_COLORS[0]) : '#94a3b8',
                          marginRight: '8px'
                        }}
                      />
                      {g.name}
                    </td>
                    <td>
                      {isIncluded
                        ? (weight !== undefined ? weight.toFixed(4) : '—')
                        : 'Excluded'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <button
          className="btn btn-success w-100"
          onClick={handleCalculate}
          disabled={loading || activeGauges.length === 0}
        >
          {loading ? 'Calculating...' : `Calculate Weightings (${activeGauges.length} gauges)`}
        </button>

        {error && (
          <div
            style={{
              padding: '0.75rem 1rem',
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

        {sharedData.weights && (
          <button className="btn btn-primary w-100 mt-2" onClick={onNext}>
            Proceed to Event Selection
          </button>
        )}
      </div>

      <div className="glass-card">
        <h2>Thiessen Polygons</h2>
        <div className="map-container">
          {bounds ? (
            <MapContainer bounds={bounds} style={{ height: '100%', width: '100%' }}>
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <FitBounds bounds={bounds} />
              {renderThiessenPolygons()}
              {activeGauges.map(g => (
                <Marker key={g.name} position={[g.lat, g.lon]}>
                  <Popup>{g.name}</Popup>
                </Marker>
              ))}
            </MapContainer>
          ) : (
            <div className="flex items-center justify-center h-100">No spatial data</div>
          )}
        </div>
      </div>
    </div>
  );
}

export default SpatialStep;
