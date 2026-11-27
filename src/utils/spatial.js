import * as turf from '@turf/turf';

const getCatchmentFeatures = (catchmentGeojson) => {
  if (!catchmentGeojson) return [];
  if (catchmentGeojson.type === 'FeatureCollection') {
    return catchmentGeojson.features.filter(f => f && f.geometry);
  }
  if (catchmentGeojson.type === 'Feature') {
    return [catchmentGeojson];
  }
  return [turf.feature(catchmentGeojson)];
};

export const calculateWeights = (catchmentGeojson, gauges) => {
  if (!gauges || gauges.length === 0) {
    throw new Error('At least one rain gauge is required.');
  }

  const catchmentFeatures = getCatchmentFeatures(catchmentGeojson);
  if (catchmentFeatures.length === 0) {
    throw new Error('Catchment shapefile contains no valid polygon features.');
  }

  // Single-gauge edge case: 100% of catchment belongs to the single gauge
  if (gauges.length === 1) {
    const gauge = gauges[0];
    let totalArea = 0;
    const singlePolygons = catchmentFeatures.map(f => {
      const area = turf.area(f);
      totalArea += area;
      return {
        ...f,
        properties: {
          ...f.properties,
          name: gauge.name,
          area,
          weight: 1
        }
      };
    });

    if (totalArea <= 0) {
      throw new Error('Catchment has zero area.');
    }

    return {
      weights: [{ name: gauge.name, weight: 1 }],
      thiessen: turf.featureCollection(singlePolygons)
    };
  }

  // Bounding box for Voronoi, expanded by ~20km (0.2 degrees)
  const bbox = turf.bbox(catchmentGeojson);
  const expandedBbox = [bbox[0] - 0.2, bbox[1] - 0.2, bbox[2] + 0.2, bbox[3] + 0.2];

  const points = turf.featureCollection(
    gauges.map(g => turf.point([g.lon, g.lat], { name: g.name }))
  );

  const voronoiPolygons = turf.voronoi(points, { bbox: expandedBbox });

  let totalArea = 0;
  const areaByGauge = {};
  const clippedPolygons = [];

  turf.featureEach(voronoiPolygons, (voronoiFeature, featureIndex) => {
    if (!voronoiFeature) return;

    const gauge = gauges[featureIndex];
    if (!gauge) return;

    // Intersect with every feature in the catchment so multi-feature catchments aren't truncated
    for (const catchFeature of catchmentFeatures) {
      const intersection = turf.intersect(turf.featureCollection([voronoiFeature, catchFeature]));
      if (intersection) {
        const area = turf.area(intersection);
        if (area > 0) {
          totalArea += area;
          areaByGauge[gauge.name] = (areaByGauge[gauge.name] || 0) + area;
          intersection.properties = { name: gauge.name, area };
          clippedPolygons.push(intersection);
        }
      }
    }
  });

  if (totalArea <= 0 || clippedPolygons.length === 0) {
    throw new Error('No overlap found between Thiessen polygons and catchment boundary.');
  }

  const weights = Object.entries(areaByGauge).map(([name, area]) => ({
    name,
    weight: area / totalArea
  }));

  const weightByGauge = Object.fromEntries(weights.map(w => [w.name, w.weight]));
  clippedPolygons.forEach(poly => {
    poly.properties.weight = weightByGauge[poly.properties.name] || 0;
  });

  return {
    weights,
    thiessen: turf.featureCollection(clippedPolygons)
  };
};
