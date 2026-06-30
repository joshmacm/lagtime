import React, { useState } from 'react';
import { calculateWeights } from '../utils/spatial';
import { MapContainer, TileLayer, Polygon, Marker, Popup, GeoJSON } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

function SpatialStep({ sharedData, updateSharedData, onNext }) {
  const [loading, setLoading] = useState(false);

  const handleCalculate = async () => {
    setLoading(true);
    // Add small timeout to allow UI to update loading state
    setTimeout(() => {
      try {
        const { weights, thiessen } = calculateWeights(sharedData.catchment, sharedData.gauges);
        updateSharedData({ weights, thiessen });
      } catch (err) {
        console.error("Spatial calculation error", err);
        alert("Error calculating Thiessen polygons. Ensure catchment and gauge locations overlap correctly.");
      }
      setLoading(false);
    }, 100);
  };

  const getPolygonsFromGeoJSON = () => {
    if (!sharedData.thiessen) return null;
    return (
      <GeoJSON 
        data={sharedData.thiessen} 
        style={(feature) => ({
          color: 'black',
          weight: 1,
          fillOpacity: 0.5,
          fillColor: '#' + Math.floor(Math.random()*16777215).toString(16) // Random color per polygon
        })}
        onEachFeature={(feature, layer) => {
          if (feature.properties && feature.properties.name) {
            layer.bindPopup(`${feature.properties.name} (Weight: ${(feature.properties.weight).toFixed(3)})`);
          }
        }}
      />
    );
  };

  let bounds = null;
  if (sharedData.gauges && sharedData.gauges.length > 0) {
    const lats = sharedData.gauges.map(g => g.lat);
    const lons = sharedData.gauges.map(g => g.lon);
    bounds = [[Math.min(...lats), Math.min(...lons)], [Math.max(...lats), Math.max(...lons)]];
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

        {sharedData.weights && (
          <div className="table-container mt-4" style={{maxHeight: '400px', overflowY: 'auto'}}>
            <table>
              <thead>
                <tr>
                  <th>Gauge Name</th>
                  <th>Weight (Area Fraction)</th>
                </tr>
              </thead>
              <tbody>
                {sharedData.weights.map((w, i) => (
                  <tr key={i}>
                    <td>{w.name}</td>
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
              {getPolygonsFromGeoJSON()}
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
