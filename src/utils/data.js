import Papa from 'papaparse';
import proj4 from 'proj4';

// British National Grid
proj4.defs("EPSG:27700", "+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +datum=OSGB36 +units=m +no_defs");

export const bngToWgs84 = (x, y) => {
  const [lon, lat] = proj4("EPSG:27700", "EPSG:4326", [x, y]);
  return { lat, lon };
};

const readFileAsText = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = (e) => reject(e);
    reader.readAsText(file);
  });
};

export const parseRainGauges = async (files) => {
  const gauges = [];
  const rainDataList = {};

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const text = await readFileAsText(file);
    const lines = text.split('\n');
    
    // Extract Metadata (first 15 lines)
    let x = null, y = null;
    for (let j = 0; j < 15 && j < lines.length; j++) {
      if (lines[j].includes('GlobalX:')) {
        x = parseFloat(lines[j].split(':')[1].trim());
      }
      if (lines[j].includes('GlobalY:')) {
        y = parseFloat(lines[j].split(':')[1].trim());
      }
    }

    const name = file.name.replace(/\.[^/.]+$/, ""); // strip extension
    
    if (x !== null && y !== null) {
      const coords = bngToWgs84(x, y);
      gauges.push({ name, x, y, lat: coords.lat, lon: coords.lon });
    }

    // Parse Data
    const csvText = lines.slice(15).join('\n');
    const parsed = Papa.parse(csvText, { header: true, skipEmptyLines: true });
    
    // Process rows: datetime and value
    const processedData = parsed.data.map(row => {
      // Date format is typically DD/MM/YYYY and Time is HH:MM:SS
      const parts = row.Date?.split('/');
      let dt = null;
      if (parts && parts.length === 3) {
        // Assume ISO for JS Date: YYYY-MM-DDTHH:MM:SSZ
        dt = new Date(`${parts[2]}-${parts[1]}-${parts[0]}T${row.Time}Z`);
      }
      return {
        datetime: dt ? dt.getTime() : null,
        value: parseFloat(row['Aggregated total [mm]']) || 0
      };
    }).filter(d => d.datetime !== null);

    rainDataList[name] = processedData;
  }

  return { gauges, rainDataList };
};

export const parseLevelFile = async (file, valueCol) => {
  const text = await readFileAsText(file);
  const lines = text.split('\n');
  const csvText = lines.slice(15).join('\n');
  const parsed = Papa.parse(csvText, { header: true, skipEmptyLines: true });
  
  return parsed.data.map(row => {
    const parts = row.Date?.split('/');
    let dt = null;
    if (parts && parts.length === 3) {
      dt = new Date(`${parts[2]}-${parts[1]}-${parts[0]}T${row.Time}Z`);
    }
    return {
      datetime: dt ? dt.getTime() : null,
      level_m: parseFloat(row[valueCol]) || 0
    };
  }).filter(d => d.datetime !== null);
};

export const parsePOTFile = async (file) => {
  const text = await readFileAsText(file);
  const lines = text.split('\n');
  const csvText = lines.slice(15).join('\n');
  const parsed = Papa.parse(csvText, { header: true, skipEmptyLines: true });
  
  return parsed.data.map(row => {
    const parts = row.Date?.split('/');
    let dt = null;
    if (parts && parts.length === 3) {
      dt = new Date(`${parts[2]}-${parts[1]}-${parts[0]}T${row.Time}Z`);
    }
    return {
      datetime: dt ? dt.getTime() : null,
      ...row
    };
  }).filter(d => d.datetime !== null);
};
