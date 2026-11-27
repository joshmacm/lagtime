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

/**
 * Find the CSV header row index by scanning for a line containing Date and Time columns.
 * Falls back to line 15 (standard 15-line metadata header) if not detected.
 */
const findHeaderLineIndex = (lines) => {
  const limit = Math.min(lines.length, 30);
  for (let i = 0; i < limit; i++) {
    const line = lines[i].trim();
    if (/^date[,;\t]/i.test(line) && /time/i.test(line)) {
      return i;
    }
  }
  return Math.min(15, lines.length);
};

/**
 * Parse DD/MM/YYYY or YYYY-MM-DD date strings combined with HH:MM(:SS) into UTC ms.
 */
const parseDateTime = (dateStr, timeStr) => {
  if (!dateStr || !timeStr) return null;
  const dTrim = dateStr.trim();
  const tTrim = timeStr.trim();
  let isoDate = null;

  if (dTrim.includes('/')) {
    const parts = dTrim.split('/');
    if (parts.length === 3) {
      const [dd, mm, yyyy] = parts;
      isoDate = `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
    }
  } else if (dTrim.includes('-')) {
    const parts = dTrim.split('-');
    if (parts.length === 3 && parts[0].length === 4) {
      isoDate = dTrim;
    }
  }

  if (!isoDate) return null;
  const dt = new Date(`${isoDate}T${tTrim}Z`);
  return Number.isNaN(dt.getTime()) ? null : dt.getTime();
};

export const parseRainGauges = async (files) => {
  const gauges = [];
  const rainDataList = {};

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const text = await readFileAsText(file);
    const lines = text.split(/\r?\n/);
    const headerIdx = findHeaderLineIndex(lines);

    // Extract Metadata (lines before header)
    let x = null, y = null;
    for (let j = 0; j < headerIdx; j++) {
      if (lines[j].includes('GlobalX:')) {
        const parsedX = parseFloat(lines[j].split(':')[1]?.trim());
        if (Number.isFinite(parsedX)) x = parsedX;
      }
      if (lines[j].includes('GlobalY:')) {
        const parsedY = parseFloat(lines[j].split(':')[1]?.trim());
        if (Number.isFinite(parsedY)) y = parsedY;
      }
    }

    const name = file.name.replace(/\.[^/.]+$/, ""); // strip extension

    if (x === null || y === null) {
      throw new Error(`Missing GlobalX or GlobalY coordinates in rain gauge file "${file.name}".`);
    }

    const coords = bngToWgs84(x, y);
    gauges.push({ name, x, y, lat: coords.lat, lon: coords.lon });

    // Parse Data
    const csvText = lines.slice(headerIdx).join('\n');
    const parsed = Papa.parse(csvText, { header: true, skipEmptyLines: true });
    const fields = parsed.meta?.fields || [];

    // Support standard column or fallback to first non-Date/Time value column
    const rainCol = fields.includes('Aggregated total [mm]')
      ? 'Aggregated total [mm]'
      : fields.find(f => !/^(date|time)$/i.test(f.trim()));

    if (!rainCol) {
      throw new Error(`Could not find rainfall value column in "${file.name}".`);
    }

    const processedData = parsed.data
      .map(row => {
        const dt = parseDateTime(row.Date, row.Time);
        const val = parseFloat(row[rainCol]);
        return {
          datetime: dt,
          value: Number.isFinite(val) ? val : null
        };
      })
      .filter(d => d.datetime !== null && d.value !== null);

    if (processedData.length === 0) {
      throw new Error(`No valid rows parsed from rain gauge file "${file.name}".`);
    }

    rainDataList[name] = processedData;
  }

  return { gauges, rainDataList };
};

export const parseLevelFile = async (file, valueCol) => {
  const text = await readFileAsText(file);
  const lines = text.split(/\r?\n/);
  const headerIdx = findHeaderLineIndex(lines);
  const csvText = lines.slice(headerIdx).join('\n');
  const parsed = Papa.parse(csvText, { header: true, skipEmptyLines: true });
  const fields = parsed.meta?.fields || [];

  if (fields.length > 0 && !fields.includes(valueCol)) {
    throw new Error(
      `Column "${valueCol}" not found in "${file.name}". Available columns: ${fields.join(', ')}`
    );
  }

  const rows = parsed.data
    .map(row => {
      const dt = parseDateTime(row.Date, row.Time);
      const val = parseFloat(row[valueCol]);
      return {
        datetime: dt,
        level_m: Number.isFinite(val) ? val : null
      };
    })
    .filter(d => d.datetime !== null && d.level_m !== null);

  if (rows.length === 0) {
    throw new Error(`No valid rows parsed from "${file.name}". Check Date/Time format and column "${valueCol}".`);
  }

  return rows;
};

export const parsePOTFile = async (file) => {
  const text = await readFileAsText(file);
  const lines = text.split(/\r?\n/);
  const headerIdx = findHeaderLineIndex(lines);
  const csvText = lines.slice(headerIdx).join('\n');
  const parsed = Papa.parse(csvText, { header: true, skipEmptyLines: true });

  const rows = parsed.data
    .map(row => {
      const dt = parseDateTime(row.Date, row.Time);
      return {
        datetime: dt,
        ...row
      };
    })
    .filter(d => d.datetime !== null);

  if (rows.length === 0) {
    throw new Error(`No valid POT event rows parsed from "${file.name}".`);
  }

  return rows;
};
