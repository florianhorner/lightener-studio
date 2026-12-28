// This entry point is bundled separately, never imported from the demo.
import { mountFinder } from './finder.js';
import { chooseRow } from './select.js';
import { markup, styles } from 'lab-template';

class SegmentLab extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  setConfig(config) {
    if (config.type !== 'custom:lightener-segment-lab') throw new Error('Unexpected card type');
  }

  set hass(value) {
    this.ha = value;
    if (this.card) this.card.hass = value;
  }

  connectedCallback() {
    const root = this.shadowRoot;
    root.innerHTML = '<style>' + styles + '</style>' + markup;
    root.querySelector('main > p').textContent =
      'Live experiment · Use a stand. Your camera stays on this device. Test one segment before a full scan.';
    root.querySelector('#editor p').textContent = 'Live group · Saving a shape changes the group.';
    root.querySelector('details').remove();
    root.querySelector('#settings').hidden = true;
    root.querySelector('.view').hidden = true;
    root.querySelector('#demo').hidden = true;
    root.querySelector('#camera').textContent = 'Check Home Assistant group';
    const status = root.querySelector('#message');
    const card = root.querySelector('lightener-curve-card');
    const call = (action, args = {}) => {
      if (!this.ha?.user.is_admin) throw new Error('Administrator access required.');
      if (action === 'pulse' && card._previewActive)
        throw new Error('Turn off Preview on lights before scanning.');
      return this.ha.callWS({ type: 'lightener_segment_lab/scan', action, ...args });
    };
    const button = root.querySelector('#camera');
    button.onclick = async () => {
      button.disabled = true;
      try {
        if (!customElements.get('lightener-curve-card'))
          throw new Error('Load the Lightener Studio card resource first.');
        const { group, segments } = await call('describe');
        if (!this.isConnected || !root.contains(card)) return;
        root.querySelector('#camera').textContent = 'Use camera';
        root.querySelector('.view').hidden = false;
        this.stop = mountFinder(root, {
          hardware: { group, segments, call },
          setupEditor: () => {
            this.card = card;
            card.setConfig({ type: 'custom:lightener-curve-card', entity: group });
            card.hass = this.ha;
            return (id) => chooseRow(card, segments[id - 1]);
          },
        });
      } catch (error) {
        status.textContent = error.message || 'Group unavailable. Check the component.';
      } finally {
        button.disabled = false;
      }
    };
  }

  disconnectedCallback() {
    this.stop?.();
    this.stop = null;
    this.card = null;
  }
}
customElements.define('lightener-segment-lab', SegmentLab);
