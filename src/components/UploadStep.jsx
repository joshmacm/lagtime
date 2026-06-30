import React, { useState } from 'react';
import shp from 'shpjs';
import { parseRainGauges, parseLevelFile, parsePOTFile } from '../utils/data';
import { MapContainer, TileLayer, Polygon, Marker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

// Fix leaflet icon issue in react
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

function UploadStep({ sharedData, updateSharedData, onNext }) {
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');

  const [shpFile, setShpFile] = useState(null);
  const [rainFiles, setRainFiles] = useState([]);
  const [levelFile, setLevelFile] = useState(null);
  const [potFile, setPotFile] = useState(null);
  const [dataType, setDataType] = useState('Level');
  const [valCol, setValCol] = useState('Relative value [m]');
  const [topN, setTopN] = useState(10);

  const handleProcess = async () => {
    try {
      setLoading(true);
      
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

      updateSharedData({
        catchment,
        gauges,
        rainDataList,
        levelData,
        potData,
        dataType,
        dataUnit,
        topN
      });

      setStatus('Done!');
      setTimeout(() => onNext(), 500);

    } catch (err) {
      console.error(err);
      setStatus('Error: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  // Map elements
  let catchmentCoords = [];
  if (sharedData.catchment) {
    try {
      // Very basic extraction of first polygon ring for simple display
      const firstFeature = sharedData.catchment.type === 'FeatureCollection' ? sharedData.catchment.features[0] : sharedData.catchment;
      if (firstFeature && firstFeature.geometry.type === 'Polygon') {
        catchmentCoords = firstFeature.geometry.coordinates[0].map(c => [c[1], c[0]]);
      }
    } catch(e) {}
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
            <input type="number" className="form-control" value={topN} min="1" onChange={e => setTopN(parseInt(e.target.value))} />
          </div>
        </div>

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
            {catchmentCoords.length > 0 && (
              <Polygon positions={catchmentCoords} pathOptions={{ color: 'blue', weight: 2 }} />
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
