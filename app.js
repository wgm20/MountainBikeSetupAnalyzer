import { equivalentSpring, linearFit, normalisedReach, readSetups, suspension } from './model.js?v=20261202';
import { renderChart, renderLegend } from './chart.js?v=20261202';

const byId = id => document.getElementById(id);
const form = byId('setup');
const chart = byId('chart');
const tooltip = byId('tooltip');
const chartSelect = byId('chart-select');
const modeInputs = [...document.querySelectorAll('input[name="mode"]')];
const storageKey = 'mtb-setup-analyzer-v1';
const modeFields = { coil: ['weight', 'bikeWeight', 'travel', 'stroke', 'spring'], reach: ['height', 'reach'] };
const numberFields = [...modeFields.coil, ...modeFields.reach];
const selectFields = ['discipline', 'minimum', 'speed'];
const data = { coil: [], reach: [] };
const loadState = { coil: 'loading', reach: 'loading' };
const modes = {
  coil: { spring: 'Spring rate', drop: 'Bottom-out model' },
  reach: { raw: 'Raw reach', normalised: 'Normalised reach' },
};
const copy = {
  spring: {
    title: 'Coil spring rate', key: 'Adjusted coil rate', unit: 'lb/in', step: 1,
    description: 'Reference rates scaled to your weight and average leverage.',
  },
  drop: {
    title: 'Bottom-out model', key: 'Equivalent drop height', unit: 'm', step: .01,
    description: 'Theoretical fall height from spring energy at full shock stroke.',
  },
  raw: {
    title: 'Frame reach', key: 'Frame reach', unit: 'mm', step: 1,
    description: 'Recorded frame reach compared with rider height.',
  },
  normalised: {
    title: 'Normalised frame reach', key: 'Normalised reach', unit: 'mm', step: 1,
    description: 'Reference reach scaled to your rider height.',
  },
};
const defaults = { mode: 'coil', coilChart: 'spring', reachChart: 'raw', name: '' };
for (const field of [...numberFields, ...selectFields]) defaults[field] = form.elements.namedItem(field).value;

let state = { ...defaults };
let view;
let shareTimer;

const format = (value, decimals = 0) => value.toLocaleString('en-GB', { maximumFractionDigits: decimals, minimumFractionDigits: decimals });
const disciplineName = value => value === 'DH' ? 'Downhill' : value;
const measure = (value, unit, decimals) => `${format(value, decimals)} ${unit}`;

function restore(values) {
  for (const field of numberFields) {
    const input = form.elements.namedItem(field);
    input.value = values[field] ?? defaults[field];
    if (input.validity.valid) state[field] = input.value;
  }
  for (const field of selectFields) {
    const select = form.elements.namedItem(field);
    if (Array.from(select.options).some(option => option.value === values[field])) state[field] = values[field];
  }
  if (typeof values.name === 'string') state.name = values.name.slice(0, 48);
  if (Object.hasOwn(modes, values.mode)) state.mode = values.mode;
  if (Object.hasOwn(modes.coil, values.coilChart)) state.coilChart = values.coilChart;
  if (Object.hasOwn(modes.reach, values.reachChart)) state.reachChart = values.reachChart;
}

function applyFields() {
  for (const field of [...numberFields, ...selectFields, 'name']) form.elements.namedItem(field).value = state[field];
  for (const input of modeInputs) input.checked = input.value === state.mode;
  setMode(state.mode);
}

function save() {
  try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch { /* Storage can be disabled. */ }
}

function setMode(mode) {
  state.mode = mode;
  const coil = mode === 'coil';
  byId('coil-fields').hidden = !coil;
  byId('reach-fields').hidden = coil;
  byId('setup-description').textContent = coil
    ? 'Enter your rider and rear suspension details.'
    : 'Compare your frame reach at your height.';
  chartSelect.replaceChildren(...Object.entries(modes[mode]).map(([key, label]) => new Option(label, key)));
  chartSelect.value = state[`${mode}Chart`];
}

function readInputs() {
  const invalid = [];
  for (const field of numberFields) {
    const input = form.elements.namedItem(field);
    const active = modeFields[state.mode].includes(field);
    input.setAttribute('aria-invalid', String(active && !input.validity.valid));
    if (input.validity.valid) state[field] = input.value;
    if (active && !input.validity.valid) invalid.push(input);
  }
  for (const field of [...selectFields, 'name']) state[field] = form.elements.namedItem(field).value;
  const error = byId('input-error');
  const [first] = invalid;
  error.hidden = !first;
  const label = first?.labels[0]?.firstChild.textContent.trim();
  error.textContent = first ? `${label} must be between ${first.min} and ${first.max}.` : '';
  return !first;
}

function renderMetrics(items) {
  byId('metrics').replaceChildren(...items.map(([label, value, unit]) => {
    const card = document.createElement('div');
    card.className = 'panel metric';
    const title = document.createElement('p');
    const figure = document.createElement('strong');
    const suffix = document.createElement('small');
    title.textContent = label;
    figure.textContent = value;
    suffix.textContent = unit;
    figure.append(suffix);
    card.append(title, figure);
    return card;
  }));
}

function renderSources(cell, point) {
  cell.className = 'reference-source';
  const links = [['source', 'Bike check'], ['frameSpecs', 'Frame specs'], ['weightSource', 'Rider weight']];
  for (const [field, label] of links) {
    const url = point[field];
    if (!url?.startsWith('https://')) continue;
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = label;
    link.setAttribute('aria-label', `${label} for ${point.name}`);
    cell.append(link);
  }
  if (point.notes) {
    const note = document.createElement('p');
    note.textContent = point.notes;
    cell.append(note);
  }
}

function renderTable(headings, rows) {
  const table = byId('data-table');
  const head = document.createElement('thead');
  const header = head.insertRow();
  const hasSources = rows.some(({ point }) => point.source || point.frameSpecs || point.weightSource || point.notes);
  for (const title of headings) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = title;
    header.append(cell);
  }
  if (hasSources) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.className = 'reference-source';
    cell.textContent = 'Sources and notes';
    header.append(cell);
  }
  const body = document.createElement('tbody');
  for (const { values, point } of rows) {
    const row = body.insertRow();
    const [name, ...data] = values;
    const rider = document.createElement('th');
    rider.scope = 'row';
    rider.textContent = name;
    row.append(rider);
    for (const value of data) row.insertCell().textContent = value;
    if (hasSources) renderSources(row.insertCell(), point);
  }
  if (!rows.length) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = headings.length;
    cell.textContent = 'No matching reference setups.';
  }
  table.replaceChildren(head, body);
}

function makeView(kind, settings, references, valid) {
  const { travel, stroke, spring, weight, bikeWeight, height, reach } = settings;
  const isCoil = state.mode === 'coil';
  const isDrop = kind === 'drop';
  const isNormalised = kind === 'normalised';
  const userSuspension = isCoil && valid ? suspension({ travel, stroke, spring, weight, bikeWeight }) : null;
  const config = copy[kind];
  const xLabel = isCoil ? 'Rear wheel travel (mm)' : 'Rider height (cm)';
  const axisUnit = isCoil ? 'mm' : 'cm';
  const yLabel = `${config.key} (${config.unit})`;
  const decimals = y => isDrop ? 2 : kind === 'raw' && !Number.isInteger(y) ? 1 : 0;
  const detail = (x, y, source) => `${measure(x, axisUnit, 0)} · ${measure(y, config.unit, decimals(y))}${source ? ` · ${source}` : ''}`;
  const points = references.map(reference => {
    const x = isCoil ? reference.travel : reference.height;
    let y = reference.reach;
    if (isCoil) {
      const refSuspension = suspension(reference);
      y = isDrop ? refSuspension.drop : userSuspension && equivalentSpring(refSuspension, userSuspension);
    } else if (isNormalised) {
      y = valid ? normalisedReach(reference.reach, reference.height, height) : null;
    }
    const setup = isCoil ? `${reference.spring} lb/in coil at ${reference.weight} kg` : reference.bike;
    const source = [setup, disciplineName(reference.discipline), `Speed ${reference.speed}/10`].filter(Boolean).join(' · ');
    return { ...reference, x, y, detail: y === null ? source : detail(x, y, source) };
  });
  const plotted = points.filter(point => point.y !== null);
  const name = state.name.trim() || 'Your setup';
  const x = isCoil ? travel : height;
  const y = isCoil ? (isDrop ? userSuspension?.drop : spring) : reach;
  const user = valid ? { x, y, name, speed: Number(state.speed), detail: detail(x, y, `Speed ${state.speed}/10`) } : null;
  const fit = linearFit(plotted);
  const withinFit = user && fit && x >= fit.min && x <= fit.max;
  const fitValue = withinFit ? fit.at(x) : null;
  return { points, plotted, user, fit, xLabel, yLabel, yStep: config.step, fitValue, userSuspension };
}

function render(valid) {
  const { mode, discipline, minimum } = state;
  const kind = state[`${mode}Chart`];
  const config = copy[kind];
  const isCoil = mode === 'coil';
  const references = data[mode].filter(reference => (discipline === 'All' || discipline === reference.discipline) && reference.speed >= Number(minimum));
  const settings = Object.fromEntries(numberFields.map(field => [field, Number(state[field])]));
  const result = makeView(kind, settings, references, valid);
  const { user, fit, fitValue, userSuspension, yLabel } = result;

  const metrics = isCoil
    ? [['Coil spring', valid ? format(settings.spring) : '—', 'lb/in'],
       ['Average leverage', userSuspension ? format(userSuspension.leverage, 2) : '—', ': 1'],
       ['Wheel rate', userSuspension ? format(userSuspension.wheelRate, 1) : '—', 'lb/in']]
    : [['Frame reach', valid ? format(settings.reach) : '—', 'mm'],
       ['Rider height', valid ? format(settings.height) : '—', 'cm'],
       ['Reference fit', fitValue === null ? '—' : format(fitValue), 'mm']];
  renderMetrics(metrics);

  byId('chart-title').textContent = config.title;
  byId('chart-description').textContent = config.description;
  const loadError = byId('load-error');
  loadError.hidden = loadState[mode] !== 'failed';
  loadError.textContent = 'Reference data could not load. Reload the page to try again.';
  const refCount = references.length;
  byId('reference-count').textContent = loadState[mode] === 'loading'
    ? 'Loading reference setups…'
    : `${refCount} reference setup${refCount === 1 ? '' : 's'}`;
  byId('table-count').textContent = `(${refCount})`;

  const note = byId('chart-note');
  if (kind === 'drop' && user) {
    note.textContent = `Your setup stores ${measure(userSuspension.energy, 'J', 0)} at full stroke, equivalent to ${measure(user.y, 'm', 2)} in this model.`;
  } else if (fitValue !== null) {
    const delta = Math.round(user.y - fitValue);
    const difference = delta ? `${format(Math.abs(delta))} ${config.unit} ${delta > 0 ? 'above' : 'below'}` : 'in line with';
    note.textContent = `Your setup is ${difference} the reference fit of ${measure(fitValue, config.unit, 0)} at ${measure(user.x, isCoil ? 'mm' : 'cm', 0)}.`;
  } else if (user && fit) {
    note.textContent = 'Your travel or height is outside the range of the filtered references.';
  } else {
    note.textContent = user && loadState[mode] === 'ready' && refCount < 2 ? 'Select more reference setups to compare a trend.' : '';
  }
  note.hidden = !note.textContent;

  const headings = isCoil
    ? ['Rider / setup', 'Discipline', 'Speed', 'Travel (mm)', 'Stroke (mm)', 'Weight (kg)', 'Coil (lb/in)', yLabel]
    : ['Rider', 'Bike', 'Discipline', 'Speed', 'Height (cm)', 'Raw reach (mm)', ...(kind === 'normalised' ? [yLabel] : [])];
  const rows = result.points.map(point => {
    const discipline = disciplineName(point.discipline);
    const adjusted = point.y === null ? '—' : format(point.y, kind === 'drop' ? 2 : 0);
    const values = isCoil
      ? [point.name, discipline, point.speed, point.travel, point.stroke, point.weight, point.spring, adjusted]
      : [point.name, point.bike, discipline, point.speed, point.height, point.reach, ...(kind === 'normalised' ? [adjusted] : [])];
    return { values, point };
  });
  renderTable(headings, rows);
  view = { ...result, points: result.plotted };
  renderChart(chart, tooltip, view);
  renderLegend(byId('legend'), view.points, fit, user);
}

function update() {
  const valid = readInputs();
  save();
  render(valid);
}

function announce(message) {
  const notice = byId('share-notice');
  byId('status').textContent = message;
  notice.textContent = message;
  notice.hidden = false;
  clearTimeout(shareTimer);
  shareTimer = setTimeout(() => { notice.hidden = true; }, 2200);
}

async function copyLink() {
  if (!readInputs()) {
    form.querySelector('[aria-invalid="true"]')?.focus();
    return;
  }
  const url = new URL(location.href);
  const values = Object.entries(state).filter(([key, value]) => key !== 'name' && value !== defaults[key]);
  url.hash = `setup&${new URLSearchParams(values)}`;
  try {
    await navigator.clipboard.writeText(url.href);
    byId('share-fallback').hidden = true;
    announce('Setup link copied');
  } catch {
    const input = byId('share-url');
    input.value = url.href;
    byId('share-fallback').hidden = false;
    input.focus();
    input.select();
  }
}

try { restore(JSON.parse(localStorage.getItem(storageKey)) ?? {}); } catch { /* Use defaults if storage is unavailable. */ }
if (location.hash.startsWith('#setup&')) {
  state = { ...defaults };
  restore(Object.fromEntries(new URLSearchParams(location.hash.slice(7))));
}
applyFields();
render(readInputs());

form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('input', update);
for (const input of modeInputs) input.addEventListener('change', () => {
  setMode(input.value);
  update();
});
chartSelect.addEventListener('change', () => {
  state[`${state.mode}Chart`] = chartSelect.value;
  update();
});
byId('reset').addEventListener('click', () => {
  const mode = state.mode;
  state = { ...defaults, mode };
  if (location.hash.startsWith('#setup&')) history.replaceState(null, '', location.pathname + location.search);
  applyFields();
  update();
  announce('Setup reset');
});
byId('share').addEventListener('click', copyLink);
byId('share-fallback').addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  byId('share-fallback').hidden = true;
  byId('share').focus();
});
document.querySelector('a[href="#method"]').addEventListener('click', () => { byId('method').open = true; });
if (location.hash === '#method') byId('method').open = true;
chart.addEventListener('pointerdown', event => {
  if (!event.target.closest('.chart-point')) tooltip.hidden = true;
});
let plotWidth = 0;
new ResizeObserver(([entry]) => {
  const width = Math.round(entry.contentRect.width);
  if (width === plotWidth) return;
  plotWidth = width;
  renderChart(chart, tooltip, view);
}).observe(byId('plot'));

for (const [mode, file] of Object.entries({ coil: './Data.csv', reach: './Data_Reach.csv' })) {
  fetch(`${file}?v=20261202`)
    .then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    })
    .then(csv => {
      data[mode] = readSetups(csv, mode);
      loadState[mode] = 'ready';
    })
    .catch(error => {
      loadState[mode] = 'failed';
      console.error('Unable to load reference setups', error);
    })
    .finally(() => { if (state.mode === mode) render(readInputs()); });
}
