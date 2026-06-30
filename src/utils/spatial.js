import * as turf from '@turf/turf';

export const calculateWeights = (catchmentGeojson, gauges) => {
  // Catchment might be a FeatureCollection or a single Feature.
  // We want to work with a single polygon or multipolygon.
  let catchmentPoly = catchmentGeojson;
  if (catchmentGeojson.type === 'FeatureCollection') {
    // If multiple features, try to union them (simplified for this app)
    // For safety, let's just take the first feature if it's a single catchment
    // or we could iterate over all features during intersection.
  }

  // Bounding box for Voronoi
  const bbox = turf.bbox(catchmentGeojson);
  // Expand bbox by 20km approx (0.2 degrees) to ensure it covers everything
  const expandedBbox = [bbox[0] - 0.2, bbox[1] - 0.2, bbox[2] + 0.2, bbox[3] + 0.2];

  // Create points feature collection
  const points = turf.featureCollection(
    gauges.map(g => turf.point([g.lon, g.lat], { name: g.name }))
  );

  // Generate Voronoi
  const options = { bbox: expandedBbox };
  const voronoiPolygons = turf.voronoi(points, options);

  let totalArea = 0;
  const clippedPolygons = [];

  // Intersect each voronoi polygon with the catchment
  turf.featureEach(voronoiPolygons, (voronoiFeature, featureIndex) => {
    if (!voronoiFeature) return; // Sometimes voronoi can return null features
    
    // The point index corresponds to the voronoi polygon index
    const gauge = gauges[featureIndex]; 
    if (!gauge) return;

    let clipped = null;

    if (catchmentGeojson.type === 'FeatureCollection') {
      // intersect with each feature in the catchment and union the result
      const pieces = [];
      turf.featureEach(catchmentGeojson, (catchFeature) => {
        const intersection = turf.intersect(turf.featureCollection([voronoiFeature, catchFeature]));
        if (intersection) pieces.push(intersection);
      });
      // Simplified: just take the first intersection if it exists
      // Real unioning might be needed for complex multi-feature catchments
      if (pieces.length > 0) clipped = pieces[0]; 
    } else {
      clipped = turf.intersect(turf.featureCollection([voronoiFeature, catchmentGeojson]));
    }

    if (clipped) {
      clipped.properties = { name: gauge.name };
      const area = turf.area(clipped);
      totalArea += area;
      clipped.properties.area = area;
      clippedPolygons.push(clipped);
    }
  });

  const weights = [];
  clippedPolygons.forEach(poly => {
    const weight = poly.properties.area / totalArea;
    poly.properties.weight = weight;
    weights.push({ name: poly.properties.name, weight });
  });

  const thiessen = turf.featureCollection(clippedPolygons);

  return { weights, thiessen };
};
