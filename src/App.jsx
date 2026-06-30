import React, { useState } from 'react';
import UploadStep from './components/UploadStep';
import SpatialStep from './components/SpatialStep';
import EventStep from './components/EventStep';
import ResultsStep from './components/ResultsStep';
import './index.css';

function App() {
  const [activeTab, setActiveTab] = useState(1);
  const [sharedData, setSharedData] = useState({
    catchment: null, // GeoJSON
    gauges: [], // [{ name, x, y, lat, lon }]
    rainData: null, // parsed rain CSVs
    levelData: null, // parsed level CSV
    potData: null, // parsed POT CSV
    dataType: 'Level',
    dataUnit: 'm',
    topN: 10,
    weights: null, // spatial weights
    thiessen: null, // Thiessen polygons GeoJSON
    eventsRaw: {}, // windowed data
    metrics: [], // event metrics
    selectedEvents: [] // final selected events for results
  });

  const updateSharedData = (updates) => {
    setSharedData(prev => ({ ...prev, ...updates }));
  };

  return (
    <div className="container animate-fade-in">
      <header className="mb-6">
        <h1>Lag Time Analysis</h1>
      </header>

      <div className="nav-tabs">
        <button 
          className={`nav-tab ${activeTab === 1 ? 'active' : ''}`}
          onClick={() => setActiveTab(1)}
        >
          1. Data Upload
        </button>
        <button 
          className={`nav-tab ${activeTab === 2 ? 'active' : ''}`}
          onClick={() => setActiveTab(2)}
          disabled={!sharedData.catchment || sharedData.gauges.length === 0}
        >
          2. Spatial Analysis
        </button>
        <button 
          className={`nav-tab ${activeTab === 3 ? 'active' : ''}`}
          onClick={() => setActiveTab(3)}
          disabled={!sharedData.weights || !sharedData.levelData}
        >
          3. Event Selection
        </button>
        <button 
          className={`nav-tab ${activeTab === 4 ? 'active' : ''}`}
          onClick={() => setActiveTab(4)}
          disabled={sharedData.selectedEvents.length === 0}
        >
          4. Results & Trends
        </button>
      </div>

      <main>
        {activeTab === 1 && (
          <UploadStep 
            sharedData={sharedData} 
            updateSharedData={updateSharedData}
            onNext={() => setActiveTab(2)}
          />
        )}
        {activeTab === 2 && (
          <SpatialStep 
            sharedData={sharedData} 
            updateSharedData={updateSharedData}
            onNext={() => setActiveTab(3)}
          />
        )}
        {activeTab === 3 && (
          <EventStep 
            sharedData={sharedData} 
            updateSharedData={updateSharedData}
            onNext={() => setActiveTab(4)}
          />
        )}
        {activeTab === 4 && (
          <ResultsStep 
            sharedData={sharedData} 
          />
        )}
      </main>
    </div>
  );
}

export default App;
