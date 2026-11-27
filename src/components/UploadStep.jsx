import React, { useState, useEffect } from 'react';
import shp from 'shpjs';
import * as turf from '@turf/turf';
import { parseRainGauges, parseLevelFile, parsePOTFile } from '../utils/data';
import { MapContainer, TileLayer, Marker, Popup, GeoJSON, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

// Fix leaflet icon issue in react
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

function FitBounds({ bounds }) {
  const map = useMap();
  useEffect(() => {
    if (bounds) {
      map.fitBounds(bounds, { padding: [24, 24] });
    }
  }, [map, bounds]);
  return null;
}

function UploadStep({ sharedData, updateSharedData, onNext }) {
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const [shpFile, setShpFile] = useState(null);
  const [rainFiles, setRainFiles] = useState([]);
  const [levelFile, setLevelFile] = useState(null);
  const [potFile, setPotFile] = useState(null);
  const [dataType, setDataType] = useState(sharedData.dataType || 'Level');
  const [valCol, setValCol] = useState('Relative value [m]');
  const [topN, setTopN] = useState(sharedData.topN || 10);

  const handleProcess = async () => {
    try {
      setLoading(true);
      setError('');

      // 1. Parse Shapefile
      setStatus('Parsing Shapefile...');
      let catchment = null;
      if (shpFile) {
        const buffer = await shpFile.arrayBuffer();
        catchment = await shp(buffer);
      }

      // 2. Parse Rain Gauges
      setStatus('Parsing Rain Gauges...');
      let gauges = [], rainDataList = null;
      if (rainFiles.length > 0) {
        const res = await parseRainGauges(rainFiles);
        gauges = res.gauges;
        rainDataList = res.rainDataList;
      }

      // 3. Parse Level & POT
      setStatus('Parsing Time-series Data...');
      let levelData = null, potData = null;
      if (levelFile) {
        levelData = await parseLevelFile(levelFile, valCol);
      }
      if (potFile) {
        potData = await parsePOTFile(potFile);
      }

      // Extract unit from valCol (e.g., "[m]" -> "m")
      const unitMatch = valCol.match(/\[(.*?)\]/);
      const dataUnit = unitMatch ? unitMatch[1] : 'units';

      // Reset downstream analysis state when new data is loaded
      updateSharedData({
        catchment,
        gauges,
        rainDataList,
        levelData,
        potData,
        dataType,
        dataUnit,
        topN,
        weights: null,
        thiessen: null,
        excludedGauges: [],
        eventsRaw: {},
        metrics: [],
        selectedEvents: []
      });

      setStatus('Done!');
      setTimeout(() => onNext(), 400);
    } catch (err) {
      console.error(err);
      setError(err.message || 'Failed to parse uploaded files.');
      setStatus('');
    } finally {
      setLoading(false);
    }
  };

  // Compute combined bounds for catchment + gauges
  let mapBounds = null;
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
    mapBounds = [
      [Math.min(...allLats), Math.min(...allLons)],
      [Math.max(...allLats), Math.max(...allLons)]
    ];
  }

  return (
    <div className="grid grid-cols-2">
      <div className="glass-card">
        <h2>Data Upload</h2>

        <div className="form-group">
          <label className="form-label">Catchment Shapefile (.zip)</label>
          <input type="file" className="form-control" accept=".zip" onChange={e => setShpFile(e.target.files[0])} />
        </div>

        <div className="form-group">
          <label className="form-label">Rain Gauge CSVs (Select multiple)</label>
          <input type="file" className="form-control" accept=".csv" multiple onChange={e => setRainFiles(Array.from(e.target.files))} />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="form-group">
            <label className="form-label">Level/Flow Gauge CSV</label>
            <input type="file" className="form-control" accept=".csv" onChange={e => setLevelFile(e.target.files[0])} />
          </div>
          <div className="form-group">
            <label className="form-label">POT Events CSV</label>
            <input type="file" className="form-control" accept=".csv" onChange={e => setPotFile(e.target.files[0])} />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div className="form-group">
            <label className="form-label">Data Type</label>
            <select className="form-control" value={dataType} onChange={e => setDataType(e.target.value)}>
              <option value="Level">Level</option>
              <option value="Flow">Flow</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">CSV Column Name</label>
            <input type="text" className="form-control" value={valCol} onChange={e => setValCol(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Top N Events</label>
            <input
              type="number"
              className="form-control"
              value={topN}
              min="1"
              onChange={e => setTopN(Math.max(1, parseInt(e.target.value, 10) || 1))}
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

        <hr />

        <button
          className="btn btn-primary w-100"
          onClick={handleProcess}
          disabled={loading || !shpFile || rainFiles.length === 0 || !levelFile || !potFile}
        >
          {loading ? status : 'Load & Map Data'}
        </button>
      </div>

      <div className="glass-card">
        <h2>Catchment Preview</h2>
        <div className="map-container">
          <MapContainer center={[54.5, -2.5]} zoom={6} style={{ height: '100%', width: '100%' }}>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <FitBounds bounds={mapBounds} />
            {sharedData.catchment && (
              <GeoJSON
                key={JSON.stringify(mapBounds)}
                data={sharedData.catchment}
                style={{ color: '#2563eb', weight: 2, fillOpacity: 0.15 }}
              />
            )}
            {sharedData.gauges.map(g => (
              <Marker key={g.name} position={[g.lat, g.lon]}>
                <Popup>{g.name}</Popup>
              </Marker>
            ))}
          </MapContainer>
        </div>
      </div>
    </div>
  );
}

export default UploadStep;
