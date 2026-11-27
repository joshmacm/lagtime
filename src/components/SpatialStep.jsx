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

  const handleCalculate = () => {
    setLoading(true);
    setError('');
    setTimeout(() => {
      try {
        const { weights, thiessen } = calculateWeights(sharedData.catchment, sharedData.gauges);
        updateSharedData({ weights, thiessen });
      } catch (err) {
        console.error('Spatial calculation error', err);
        setError(err.message || 'Error calculating Thiessen polygons. Ensure catchment and gauge locations overlap.');
      }
      setLoading(false);
    }, 50);
  };

  // Build deterministic color mapping by gauge name
  const colorByGauge = {};
  (sharedData.gauges || []).forEach((g, idx) => {
    colorByGauge[g.name] = POLYGON_COLORS[idx % POLYGON_COLORS.length];
  });

  const renderThiessenPolygons = () => {
    if (!sharedData.thiessen) return null;
    return (
      <GeoJSON
        key={sharedData.thiessen.features?.length || 0}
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
        <p>Calculate Thiessen polygon area weights for the rain gauges.</p>

        <button
          className="btn btn-success w-100"
          onClick={handleCalculate}
          disabled={loading}
        >
          {loading ? 'Calculating...' : 'Calculate Rain Gauge Weightings'}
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
          <div className="table-container mt-4" style={{ maxHeight: '400px', overflowY: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Gauge Name</th>
                  <th>Weight (Area Fraction)</th>
                </tr>
              </thead>
              <tbody>
                {sharedData.weights.map((w, i) => (
                  <tr key={w.name || i}>
                    <td>
                      <span
                        style={{
                          display: 'inline-block',
                          width: '10px',
                          height: '10px',
                          borderRadius: '50%',
                          backgroundColor: colorByGauge[w.name] || POLYGON_COLORS[0],
                          marginRight: '8px'
                        }}
                      />
                      {w.name}
                    </td>
                    <td>{w.weight.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {sharedData.weights && (
          <button className="btn btn-primary w-100 mt-4" onClick={onNext}>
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
              {sharedData.gauges.map(g => (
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
