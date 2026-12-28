// A view owns its still and its decoded IDs. No geometry assumptions between
// photos: the same index links views, even if the camera turns around.
export function renderViews(root, views, active, count, open) {
  const panel = root.getElementById('atlas');
  panel.hidden = !views.length;
  const tabs = root.getElementById('views');
  const segments = root.getElementById('segments');
  tabs.replaceChildren();
  segments.replaceChildren();
  const found = new Map();
  views.forEach((view, index) => {
    for (const match of view.matches) {
      if (!found.has(match.id) || index === active) found.set(match.id, { index, match });
    }
    const tab = document.createElement('button');
    tab.textContent = 'View ' + (index + 1) + ' · ' + view.matches.length;
    tab.className = index === active ? '' : 'secondary';
    tab.setAttribute('aria-pressed', String(index === active));
    tab.onclick = () => open(index);
    tabs.append(tab);
  });
  const missing = [];
  for (let id = 1; id <= count; id++) {
    const button = document.createElement('button');
    button.textContent = id;
    const hit = found.get(id);
    button.disabled = !hit;
    if (hit) button.onclick = () => open(hit.index, hit.match);
    else missing.push(id);
    segments.append(button);
  }
  root.getElementById('coverage').textContent = found.size + ' of ' + count + ' segments found';
  root.getElementById('missing').textContent = missing.length
    ? 'Missing: ' + missing.join(', ')
    : 'Every segment is mapped. Pick a number to find it in a view.';
}
