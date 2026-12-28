// Take the same route as a user clicking a light. Avoid toggling it back off.
export function chooseRow(card, entity) {
  const legend = card.shadowRoot?.querySelector('curve-legend');
  const index = legend?.curves.findIndex((c) => c.entityId === entity);
  const row = legend?.shadowRoot?.querySelectorAll('.row-select-btn')[index];
  if (!row || row.disabled) return false;
  if (row.getAttribute('aria-pressed') !== 'true') row.click();
  row.focus();
  row.scrollIntoView({ block: 'nearest' });
  return true;
}
