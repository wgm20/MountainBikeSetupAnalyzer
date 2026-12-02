const SVG = 'http://www.w3.org/2000/svg';
const COLOURS = { Enduro: 'var(--enduro)', DH: 'var(--downhill)', user: 'var(--lime)', fit: 'var(--fit)' };

export function pinkbikeArticle(url) {
  return url?.startsWith('https://www.pinkbike.com/') ? url : '';
}

function node(tag, attributes, text) {
  const element = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  return element;
}

function axis(values, markCount, minimumStep, floor) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, minimumStep * 2);
  const estimate = span / markCount;
  const power = 10 ** Math.floor(Math.log10(estimate));
  const step = Math.max(minimumStep, power * [1, 2, 2.5, 5, 10].find(scale => scale * power >= estimate));
  const low = Math.max(floor, Math.floor((min - step * 0.18) / step) * step);
  const high = Math.ceil((max + step * 0.18) / step) * step;
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, index) => low + index * step);
  return { low, high, ticks };
}

export function renderChart(svg, tooltip, view) {
  tooltip.hidden = true;
  svg.replaceChildren();
  if (!view) return;

  const width = Math.max(240, Math.round(svg.parentElement.clientWidth));
  const compact = width < 460;
  const height = compact ? 268 : 298;
  const left = 55;
  const right = width - 13;
  const top = 12;
  const bottom = height - 43;
  const { points, fit, user, xLabel, yLabel, yStep } = view;
  const markers = [...points, ...(user ? [user] : [])];
  const trend = fit ? [fit.at(fit.min), fit.at(fit.max)] : [];
  if (!markers.length) return;

  const xAxis = axis(markers.map(point => point.x), compact ? 4 : 6, 1, 0);
  const yAxis = axis([...markers.map(point => point.y), ...trend], 5, yStep, 0);
  const xPos = value => left + (right - left) * (value - xAxis.low) / (xAxis.high - xAxis.low);
  const yPos = value => bottom - (bottom - top) * (value - yAxis.low) / (yAxis.high - yAxis.low);
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('aria-label', `${yLabel} by ${xLabel}`);

  const scaffolding = node('g', { 'aria-hidden': 'true' });
  for (const tick of xAxis.ticks) {
    const x = xPos(tick);
    scaffolding.append(
      node('line', { class: 'chart-grid', x1: x, x2: x, y1: top, y2: bottom }),
      node('text', { class: 'chart-text', x, y: bottom + 17, 'text-anchor': 'middle' }, Number(tick.toFixed(2))),
    );
  }
  for (const tick of yAxis.ticks) {
    const y = yPos(tick);
    scaffolding.append(
      node('line', { class: 'chart-grid', x1: left, x2: right, y1: y, y2: y }),
      node('text', { class: 'chart-text', x: left - 7, y, 'text-anchor': 'end', 'dominant-baseline': 'middle' }, Number(tick.toFixed(2))),
    );
  }
  scaffolding.append(
    node('path', { class: 'chart-axis', d: `M ${left} ${top} V ${bottom} H ${right}`, fill: 'none' }),
    node('text', { class: 'axis-title', x: (left + right) / 2, y: height - 6, 'text-anchor': 'middle' }, xLabel),
    node('text', { class: 'axis-title', transform: `translate(13 ${(top + bottom) / 2}) rotate(-90)`, 'text-anchor': 'middle' }, yLabel),
  );
  if (fit) scaffolding.append(node('line', {
    x1: xPos(fit.min), x2: xPos(fit.max), y1: yPos(trend[0]), y2: yPos(trend[1]),
    stroke: COLOURS.fit, 'stroke-width': 1.7, 'stroke-dasharray': '6 5',
  }));
  svg.append(scaffolding);

  const elements = [...(user ? [user] : []), ...points].map((point, index) => {
    const x = xPos(point.x);
    const y = yPos(point.y);
    const own = point === user;
    const article = pinkbikeArticle(point.source);
    const activation = article ? '. Opens Pinkbike in a new tab' : '';
    const radius = own ? 8 : 2 + point.speed * (compact ? .24 : .33);
    const group = node(article ? 'a' : 'g', {
      class: 'chart-point', transform: `translate(${x} ${y})`, tabindex: index ? -1 : 0,
      'aria-label': `${point.name}. ${point.detail}${activation}`,
      ...(article ? { href: article, target: '_blank', rel: 'noopener noreferrer' } : { role: 'button' }),
    });
    const style = { fill: COLOURS[point.discipline] ?? COLOURS.Enduro, 'fill-opacity': .76, stroke: '#182017' };
    const halfSide = radius * .86;
    let marker;
    if (own) {
      marker = node('path', { d: 'M 0 -8 8 0 0 8 -8 0 Z', fill: COLOURS.user, stroke: '#151e11', 'stroke-width': 1.3 });
    } else if (point.discipline === 'DH') {
      marker = node('rect', { x: -halfSide, y: -halfSide, width: halfSide * 2, height: halfSide * 2, rx: 1, ...style });
    } else {
      marker = node('circle', { r: radius, ...style });
    }
    group.append(node('circle', { class: 'hit-area', r: Math.max(11, radius + 5) }), node('circle', { class: 'halo', r: radius + 4 }), marker);

    const show = () => {
      const name = document.createElement('strong');
      const detail = document.createElement('span');
      name.textContent = point.name;
      detail.textContent = point.detail;
      tooltip.replaceChildren(name, detail);
      if (article) {
        const action = document.createElement('span');
        action.className = 'tooltip-source';
        action.textContent = 'Open Pinkbike article';
        tooltip.append(action);
      }
      tooltip.hidden = false;
      tooltip.style.left = `${Math.max(0, Math.min(width - tooltip.offsetWidth, x + 12))}px`;
      tooltip.style.top = `${Math.max(0, y - tooltip.offsetHeight - 7)}px`;
    };
    group.addEventListener('pointerenter', show);
    group.addEventListener('pointerleave', () => { if (document.activeElement !== group) tooltip.hidden = true; });
    group.addEventListener('focus', show);
    group.addEventListener('blur', () => { tooltip.hidden = true; });
    group.addEventListener('click', () => {
      group.focus();
      show();
    });
    group.addEventListener('keydown', event => {
      if (event.key === 'Escape') tooltip.hidden = true;
      if (!article && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        show();
      }
      const movement = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!movement) return;
      event.preventDefault();
      const next = elements[(index + movement + elements.length) % elements.length];
      group.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    });
    return group;
  });
  if (user) {
    const [own, ...references] = elements;
    svg.append(...references, own);
  } else {
    svg.append(...elements);
  }
}

export function renderLegend(container, points, fit, user) {
  const entries = [];
  if (user) entries.push(['user', 'Your setup']);
  if (points.some(point => point.discipline === 'Enduro')) entries.push(['Enduro', 'Enduro']);
  if (points.some(point => point.discipline === 'DH')) entries.push(['DH', 'Downhill']);
  if (fit) entries.push(['fit', 'Linear fit']);
  container.replaceChildren(...entries.map(([key, label]) => {
    const item = document.createElement('span');
    const mark = document.createElement('i');
    mark.className = key;
    mark.style.color = COLOURS[key];
    mark.setAttribute('aria-hidden', 'true');
    item.append(mark, label);
    return item;
  }));
}
