# Lag Time Analysis Web App

A modern, lightning-fast web application for hydrological event processing and lag time analysis. 

This tool was originally built in R Shiny and has been completely ported to a client-side React application. By moving the complex spatial and time-series computations into the browser using powerful JavaScript libraries, this web app completely eliminates server bottlenecks and provides instantaneous feedback.

## Features

- **Local Processing**: Upload Catchment shapefiles and time-series CSVs (Rain, Level/Flow, POT). All data is processed locally on your machine—no data ever leaves your browser.
- **Spatial Analysis**: Instantaneously calculates Thiessen polygon weights for rain gauges using Turf.js, replacing heavy GIS desktop software.
- **Event Extraction**: Rapidly iterates through Peaks Over Threshold (POT) events to extract data windows and compute causal areal rainfall.
- **Interactive Adjustments**: Visually inspect hydrographs and hyetographs for each event. Use interactive Plotly charts to manually adjust Flow Peaks and recalculate rainfall Centroids using box-selection.
- **Results & Trends**: View summary statistics and linear regression trends comparing Lag Time against Peak Stage and Rainfall Intensity.

## Technology Stack

- **Framework**: React via [Vite](https://vitejs.dev/)
- **Spatial Operations**: [Turf.js](https://turfjs.org/) for browser-based geospatial analysis
- **Data Parsing**: [PapaParse](https://www.papaparse.com/) for high-speed CSV processing and `shpjs` for shapefiles
- **Mapping**: [Leaflet](https://leafletjs.com/) and React-Leaflet
- **Charting**: [Plotly.js](https://plotly.com/javascript/) loaded via CDN for heavy interactive visualizations
- **Styling**: Custom CSS featuring a modern, light-mode glassmorphism aesthetic

## Running Locally

To run the application locally on your machine:

1. Make sure you have [Node.js](https://nodejs.org/) installed.
2. Clone this repository and navigate to the project folder.
3. Install the dependencies:
   ```bash
   npm install
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
5. Open your browser to the local URL provided (usually `http://localhost:5173`).

## Deployment

This application is configured to automatically deploy to GitHub Pages via GitHub Actions.

Any time code is pushed to the `main` branch, the `.github/workflows/deploy.yml` workflow triggers a production build and publishes the static files to GitHub Pages. Because the app is entirely client-side, it costs nothing to host!
