const REFERENCE_BIKE_WEIGHT = 17;
const SPRUNG_FRACTION = 0.75;
const REAR_LOAD_FRACTION = 0.55;
const GRAVITY = 9.81;
const NEWTONS_PER_METRE_PER_LB_IN = 175.126835;

function sprungMass(riderWeight, bikeWeight) {
  return riderWeight + SPRUNG_FRACTION * bikeWeight;
}

export function suspension({ travel, stroke, spring, weight, bikeWeight = REFERENCE_BIKE_WEIGHT }) {
  const leverage = travel / stroke;
  const wheelRate = spring / leverage ** 2;
  const mass = sprungMass(weight, bikeWeight);
  const energy = 0.5 * spring * NEWTONS_PER_METRE_PER_LB_IN * (stroke / 1000) ** 2;
  return { leverage, wheelRate, mass, energy, drop: energy / (REAR_LOAD_FRACTION * mass * GRAVITY) };
}

export function equivalentSpring(reference, rider) {
  return reference.wheelRate * (rider.mass / reference.mass) * rider.leverage ** 2;
}

export function normalisedReach(reach, referenceHeight, riderHeight) {
  return reach * riderHeight / referenceHeight;
}

export function linearFit(points) {
  if (points.length < 2) return null;
  const meanX = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  let covariance = 0;
  let variance = 0;
  for (const { x, y } of points) {
    covariance += (x - meanX) * (y - meanY);
    variance += (x - meanX) ** 2;
  }
  if (!variance) return null;
  const slope = covariance / variance;
  return {
    min: Math.min(...points.map(point => point.x)),
    max: Math.max(...points.map(point => point.x)),
    at: x => meanY + slope * (x - meanX),
  };
}

const COIL_FIELDS = { Discipline: 'discipline', Name: 'name', Stroke: 'stroke', Travel: 'travel', Spring_rate: 'spring', Weight: 'weight', Speed_rating: 'speed' };
const REACH_FIELDS = { Name: 'name', Height: 'height', Discipline: 'discipline', Bike: 'bike', Reach: 'reach', Speed_rating: 'speed' };
const TEXT_FIELDS = new Set(['name', 'discipline', 'bike']);
const SOURCE_FIELDS = { Source: 'source', Frame_specs: 'frameSpecs', Rider_weight_source: 'weightSource', Notes: 'notes' };

function csvLine(line) {
  return Array.from(line.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g), ([, value]) => (
    value.startsWith('"') ? value.slice(1, -1).replaceAll('""', '"') : value
  ));
}

export function readSetups(csv, kind) {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  const fields = Object.entries(kind === 'coil' ? COIL_FIELDS : REACH_FIELDS);
  const headers = csvLine(header);
  const columns = fields.map(([source, dest]) => [headers.indexOf(source), dest]);
  if (columns.some(([index]) => index < 0)) throw new Error('Missing reference data column');
  const sourceColumns = Object.entries(SOURCE_FIELDS)
    .map(([source, dest]) => [headers.indexOf(source), dest])
    .filter(([index]) => index >= 0);
  return lines.filter(line => line.trim()).map((line, index) => {
    const values = csvLine(line);
    const row = Object.fromEntries(columns.map(([column, name]) => {
      const raw = values[column]?.trim() ?? '';
      if (TEXT_FIELDS.has(name)) return [name, raw];
      const value = Number(raw);
      if (!Number.isFinite(value) || value <= 0) throw new Error(`Invalid reference value at row ${index + 2}`);
      return [name, value];
    }));
    for (const [column, name] of sourceColumns) {
      if (values[column]) row[name] = values[column].trim();
    }
    return row;
  });
}
