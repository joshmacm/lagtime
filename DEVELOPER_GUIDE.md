# Developer Guide: Lag Time Analysis Web App

Welcome to the internal mechanics of the Lag Time Analysis Web App! This document is designed to help you understand how the code is structured, how the data flows, and where you should look if you need to modify or add new features.

---

## 1. High-Level Architecture

This app is built using **React** (via Vite) and operates entirely on the client-side (in the browser). The core philosophy of this app is to keep the state centralized and pass it down to individual "Steps" (components) that handle different parts of the analytical workflow.

### File Structure
```text
webapp/
├── index.html           # The entry point of the app (loads Plotly via CDN)
├── package.json         # Lists all dependencies (Turf.js, Leaflet, etc.)
├── src/
│   ├── main.jsx         # React bootstrapping (renders App.jsx)
│   ├── index.css        # All global styling, themes, and CSS variables
│   ├── App.jsx          # The "Brain" - holds the global state and navigation
│   ├── components/      # The UI components for each step
│   │   ├── UploadStep.jsx
│   │   ├── SpatialStep.jsx
│   │   ├── EventStep.jsx
│   │   └── ResultsStep.jsx
│   └── utils/           # The "Engine Room" - pure data processing logic
│       ├── data.js      # Parses CSVs and Shapefiles
│       ├── spatial.js   # Handles Turf.js Thiessen polygons
│       └── engine.js    # Time-series number crunching and lag calculation
```

---

## 2. The Data Flow (State Management)

If you look inside `src/App.jsx`, you will see a large object called `sharedData` created using the `useState` hook. This acts like a shared USB stick passed to every component.

```javascript
const [sharedData, setSharedData] = useState({
  catchment: null,      // GeoJSON of the catchment boundary
  gauges: [],           // Array of rain gauge coordinates
  rainDataList: null,   // The raw parsed 15-min rainfall data
  levelData: null,      // The raw parsed 15-min level/flow data
  potData: null,        // The Peaks Over Threshold events
  weights: null,        // Calculated area weights for each gauge
  eventsRaw: {},        // The windowed data for each event
  metrics: [],          // The final calculated lag times and peaks
  selectedEvents: []    // The events the user explicitly chose to keep
});
```

Whenever a component (like `UploadStep`) finishes its job, it calls `updateSharedData({...})`. Because React is reactive, this immediately updates the state in `App.jsx`, which unlocks the next tab in the navigation.

---

## 3. How the Code Works (Step-by-Step)

### Step 1: Data Upload (`UploadStep.jsx` & `utils/data.js`)
When a user uploads files, `UploadStep` hands them off to `utils/data.js`. 
- **Shapefiles**: Handled by `shpjs`, converting the binary `.zip` file into standard GeoJSON.
- **CSVs**: Handled by `PapaParse`. It reads the files line-by-line. Because the British National Grid (BNG) is used in the raw files, `proj4` is used to convert X/Y coordinates into WGS84 Lat/Lon coordinates so Leaflet can map them.

### Step 2: Spatial Analysis (`SpatialStep.jsx` & `utils/spatial.js`)
The heavy lifting here happens in `calculateWeights()` inside `utils/spatial.js`.
1. We create a bounding box around the catchment and expand it slightly.
2. We pass the rain gauge points and the bounding box to `turf.voronoi()` to create raw Thiessen polygons.
3. We loop through these polygons and use `turf.intersect()` to clip them precisely to the catchment boundary.
4. Finally, `turf.area()` computes the square meterage of each clipped polygon to figure out what percentage (weight) of the total catchment each rain gauge represents.

### Step 3: Event Engine (`EventStep.jsx` & `utils/engine.js`)
When the user clicks "Analyse All POT Events", `engine.js` takes over:
1. **Areal Rainfall**: It loops through the `levelData` timestamps, looks up the corresponding rainfall for that exact minute from all gauges, and multiplies them by the spatial weights calculated in Step 2.
2. **Windowing**: For every event in the POT CSV, it grabs a window (e.g., 5 days before, 1 day after).
3. **Centroid Math**: It finds the actual peak flow within that window, looks backward 24 hours to find the "causal rainfall", and calculates the "center of mass" (centroid) of that rainfall block using standard weighted average math.

**Interactive Adjustments:**
Inside `EventStep.jsx`, there is a `renderModal` function. If the user clicks "Adjust", this modal uses the `react-plotly.js` library. It listens for `onClick` (for setting a new peak) and `onSelected` (for highlighting a new rainfall window to recalculate the centroid).

### Step 4: Results (`ResultsStep.jsx`)
This step is a pure visualization component. It takes the `selectedEvents` from the `sharedData`, runs a simple linear regression algorithm built directly into the component, and feeds the resulting trend lines to Plotly.

---

## 4. How to Change Things

Here is a quick reference guide for common modifications:

### A. I want to change the visual theme or colors.
- Open `src/index.css`. 
- Right at the top in the `:root` block, you will see CSS variables like `--bg-color`, `--primary-color`, etc. Changing these will cascade throughout the entire application.

### B. I want to change the analysis time windows (e.g., look 10 days back instead of 5).
- Open `src/utils/engine.js`.
- Look for the variables `h120` (which means 120 hours / 5 days) and `h24`.
- Modify the math here to change how large the extracted event windows are.

### C. I want to add a new column to the Results summary table.
- Open `src/components/ResultsStep.jsx`.
- Scroll down to the `<table>` HTML. Add a new `<th>` (header) and a new `<td>` (data row).
- If you need a new calculation (like standard deviation of lag times), compute it at the top of the component using standard JavaScript array methods.

### D. I want to change how the map looks.
- Open `src/components/UploadStep.jsx` or `SpatialStep.jsx`.
- Find the `<MapContainer>` tag. You can change the base map by replacing the `url` property in the `<TileLayer>` component with any standard Leaflet tile provider (like Mapbox or CartoDB).

### E. I want to change the Plotly charts.
- **For Event Adjustments**: Go to `src/components/EventStep.jsx` and search for `<Plot>`. The `layout` object controls all visual aspects (margins, background colors, shapes).
- **For Trend Plots**: Go to `src/components/ResultsStep.jsx`. 
*(Note: Because of Vite bundling quirks, Plotly is loaded via CDN in `index.html`, and we use `window.Plotly` to render it in React. Do not install the full plotly.js NPM package).*
