import { createPreviewHass, LIGHTENER_ENTITY } from '../fake-ha.js';
import '../../../custom_components/lightener_studio/frontend/lightener-curve-card.js';

// Keep the editor mounted between scans so changing the selection preserves a draft.
export function setupEditor(card, count) {
  const preview = createPreviewHass({ quiet: true, availableLights: [] });
  preview.loadCurves(
    Array.from({ length: count }, (_, i) => ({
      entityId: 'light.demo_segment_' + (i + 1),
      friendlyName: 'Segment ' + (i + 1),
      controlPoints: [1, 50, 100].map((level) => ({ lightener: level, target: level })),
    }))
  );
  card.setConfig({
    type: 'custom:lightener-curve-card',
    entity: LIGHTENER_ENTITY,
    title: 'Govee · 10 m',
  });
  card.hass = preview.hass;
  return (id) => {
    const legend = card.shadowRoot.querySelector('curve-legend');
    const index = legend?.curves.findIndex((c) => c.entityId === 'light.demo_segment_' + id);
    const row = legend?.shadowRoot.querySelectorAll('.row-select-btn')[index];
    if (!row || row.disabled) return false;
    if (row.getAttribute('aria-pressed') !== 'true') row.click();
    row.focus();
    row.scrollIntoView({ block: 'nearest' });
    return true;
  };
}
