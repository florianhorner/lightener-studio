// @vitest-environment jsdom

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

type PanelHass = {
  user: { is_admin: boolean };
  states: Record<
    string,
    { attributes?: { friendly_name?: string; entity_id?: string }; state?: string }
  >;
  callWS: ReturnType<typeof vi.fn>;
  callApi: ReturnType<typeof vi.fn>;
  dockedSidebar?: 'auto' | 'docked' | 'always_hidden';
  kioskMode?: boolean;
  localize?: (key: string) => string;
};

type PanelInstance = HTMLElement & {
  hass: PanelHass;
  narrow: boolean;
  _card: HTMLElement & {
    emitDirtyState: (dirty: boolean) => void;
    emitMembershipState: (open: boolean) => void;
    saveShouldSucceed: boolean;
    canCreateGroup?: boolean;
    suggestOnFirstOpen?: boolean;
    config?: { entity: string; firstRun?: boolean };
  };
  _lightenerEntities: Array<{ entity_id: string; name: string; config_entry_id?: string }>;
  _pendingEntity: string | null;
  _launchNativeAddFlow: () => void;
  _loadLightenerEntities: () => Promise<void>;
  _setSelectedEntity: (entityId: string | null) => void;
  _handoffNotice: string | null;
  _requestedConfigEntryId: string | null;
  _selectedEntity: string | null;
  _loadingEntities: boolean;
  _loadEntitiesError: string | null;
  _render: () => void;
  _getEntityLabel: (entityId: string | null) => string;
  _renderEntityLoadError: () => void;
  connectedCallback: () => void;
  disconnectedCallback: () => void;
};

function makePanelHass(overrides: Partial<PanelHass> = {}): PanelHass {
  return {
    user: { is_admin: true },
    states: {},
    callWS: vi.fn().mockResolvedValue({ entities: [] }),
    callApi: vi.fn(),
    ...overrides,
  };
}

async function mountPanel(hass: PanelHass = makePanelHass()): Promise<PanelInstance> {
  const Panel = customElements.get('lightener-editor-panel');
  if (!Panel) {
    throw new Error('lightener-editor-panel was not defined');
  }
  const panel = new Panel() as PanelInstance;
  document.body.appendChild(panel);
  panel.hass = hass;
  await Promise.resolve();
  await Promise.resolve();
  return panel;
}

async function flushPanel(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

function groupSwitcher(panel: HTMLElement): HTMLButtonElement {
  return panel.shadowRoot!.querySelector<HTMLButtonElement>('#group-switcher')!;
}

function groupMenu(panel: HTMLElement): HTMLElement {
  return panel.shadowRoot!.querySelector<HTMLElement>('#group-menu')!;
}

function groupItems(panel: HTMLElement): HTMLButtonElement[] {
  return Array.from(groupMenu(panel).querySelectorAll<HTMLButtonElement>('[data-entity]'));
}

function groupLabels(panel: HTMLElement): string[] {
  return groupItems(panel).map((item) => item.querySelector('.menu-label')!.textContent ?? '');
}

function groupValues(panel: HTMLElement): string[] {
  return groupItems(panel).map((item) => item.dataset.entity ?? '');
}

function selectedGroup(panel: HTMLElement): string | null {
  return (
    groupItems(panel).find((item) => item.getAttribute('aria-checked') === 'true')?.dataset
      .entity ?? null
  );
}

/** New group lives in the card's ⋮ menu; the switcher menu lists groups only. */
function switcherOffersNewGroup(panel: HTMLElement): boolean {
  const menu = groupMenu(panel);
  return (
    menu.querySelector('#new-group-item, [role="separator"]') !== null ||
    (menu.textContent ?? '').includes('New group')
  );
}

/** What the card's ⋮ item does: the card announces it, the panel navigates. */
function chooseNewGroupFromCard(panel: PanelInstance): void {
  panel._card.dispatchEvent(
    new CustomEvent('lightener-new-group', { bubbles: true, composed: true })
  );
}

function groupHeadline(panel: HTMLElement): string {
  return panel.shadowRoot!.querySelector('#group-name')!.textContent ?? '';
}

function openGroupMenu(panel: HTMLElement): void {
  groupSwitcher(panel).click();
}

function chooseGroup(panel: HTMLElement, entityId: string): void {
  openGroupMenu(panel);
  groupItems(panel)
    .find((item) => item.dataset.entity === entityId)!
    .click();
}

function pressKey(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

function setSearch(search: string): void {
  const url = new URL(window.location.href);
  url.search = search;
  window.history.replaceState(null, '', url.toString());
}

beforeAll(async () => {
  if (!customElements.get('lightener-curve-card')) {
    class FakeCurveCard extends HTMLElement {
      config?: { type: string; entity: string; embedded?: boolean };
      hass?: unknown;
      dirty = false;
      saveShouldSucceed = true;

      setConfig(config: { type: string; entity: string; embedded?: boolean }) {
        this.config = config;
      }

      emitDirtyState(dirty: boolean) {
        this.dirty = dirty;
        this.dispatchEvent(
          new CustomEvent('curve-dirty-state', {
            detail: { dirty },
            bubbles: true,
            composed: true,
          })
        );
      }

      emitMembershipState(open: boolean) {
        this.dispatchEvent(
          new CustomEvent('lightener-membership-state', {
            detail: { open },
            bubbles: true,
            composed: true,
          })
        );
      }

      async saveCurves() {
        if (this.saveShouldSucceed) {
          this.emitDirtyState(false);
        }
        return this.saveShouldSucceed;
      }
    }

    customElements.define('lightener-curve-card', FakeCurveCard);
  }

  // @ts-expect-error Runtime JS asset imported directly for the custom panel test.
  await import('../../custom_components/lightener_studio/frontend/lightener-panel.js');
});

describe('lightener-editor-panel', () => {
  beforeEach(() => {
    document.body.replaceChildren();
    window.localStorage.clear();
    window.sessionStorage.clear();
    // Switching groups rewrites ?config_entry=; never let it leak into the
    // next panel's constructor.
    setSearch('');
    // Use the panel's own published CARD_VERSION so this doesn't drift on version bumps.
    const panelVer = (window as unknown as { __LIGHTENER_PANEL_CARD_VERSION__?: string })
      .__LIGHTENER_PANEL_CARD_VERSION__;
    (
      window as unknown as { __LIGHTENER_CURVE_CARD_VERSION__?: string }
    ).__LIGHTENER_CURVE_CARD_VERSION__ = panelVer ?? '0.0.0';
  });

  it('marks only routine ready guidance for compact hiding and keeps the switcher stable', async () => {
    const panel = await mountPanel(
      makePanelHass({
        callWS: vi
          .fn()
          .mockResolvedValue({ entities: [{ entity_id: 'light.alpha', name: 'Alpha' }] }),
      })
    );
    await flushPanel();
    const switcher = groupSwitcher(panel);
    const intro = panel.shadowRoot!.querySelector('.panel-intro')!;
    const status = panel.shadowRoot!.querySelector('#status-msg')!;
    expect(groupHeadline(panel)).toBe('Alpha');
    expect(intro.classList.contains('ready')).toBe(true);
    expect(status.classList.contains('routine-ready-hint')).toBe(true);

    panel._card.emitMembershipState(true);
    expect(status.classList.contains('routine-ready-hint')).toBe(false);
    expect(status.textContent).toContain('Finish editing lights');
    panel._card.emitMembershipState(false);
    expect(status.classList.contains('routine-ready-hint')).toBe(true);

    switcher.focus();
    const option = groupItems(panel)[0];
    panel._handoffNotice = 'The group is still starting.';
    panel._render();
    expect(status.classList.contains('routine-ready-hint')).toBe(false);
    expect(status.classList.contains('notice')).toBe(true);
    expect(status.textContent).toBe(panel._handoffNotice);
    panel._handoffNotice = null;
    panel._render();
    expect(status.classList.contains('routine-ready-hint')).toBe(true);
    expect(groupSwitcher(panel)).toBe(switcher);
    expect(groupItems(panel)[0]).toBe(option);
    expect(panel.shadowRoot!.activeElement).toBe(switcher);
  });

  it.each(['loading', 'empty', 'error'] as const)(
    'restores guidance through ready → %s → ready',
    async (view) => {
      const entities = [{ entity_id: 'light.alpha', name: 'Alpha' }];
      const panel = await mountPanel(
        makePanelHass({ callWS: vi.fn().mockResolvedValue({ entities }) })
      );
      await flushPanel();
      const intro = panel.shadowRoot!.querySelector('.panel-intro')!;
      const status = panel.shadowRoot!.querySelector('#status-msg')!;
      const switcher = groupSwitcher(panel);
      switcher.focus();
      panel._lightenerEntities = [];
      panel._selectedEntity = null;
      panel._loadingEntities = view === 'loading';
      panel._loadEntitiesError =
        view === 'error' ? 'Could not load Lightener Studio groups.' : null;
      panel._render();
      expect(intro.classList.contains('ready')).toBe(false);
      expect(status.classList.contains('routine-ready-hint')).toBe(false);
      expect(status.textContent!.length).toBeGreaterThan(0);
      expect(panel.shadowRoot!.activeElement).toBe(switcher);

      panel._lightenerEntities = entities;
      panel._selectedEntity = 'light.alpha';
      panel._loadingEntities = false;
      panel._loadEntitiesError = null;
      panel._render();
      expect(intro.classList.contains('ready')).toBe(true);
      expect(status.classList.contains('routine-ready-hint')).toBe(true);
      expect(groupSwitcher(panel)).toBe(switcher);
      expect(panel.shadowRoot!.activeElement).toBe(switcher);
    }
  );

  it('opens Home Assistant navigation from a narrow editor panel', async () => {
    const panel = await mountPanel(
      makePanelHass({
        localize: (key) =>
          key === 'ui.sidebar.sidebar_toggle' ? 'Open Home Assistant navigation' : key,
      })
    );
    panel.narrow = true;
    await flushPanel();

    const menu = panel.shadowRoot!.querySelector<HTMLElement & { label?: string }>(
      '#sidebar-menu-button'
    );
    expect(menu).not.toBeNull();
    expect(menu?.hidden).toBe(false);
    expect(menu?.label).toBe('Open Home Assistant navigation');

    const events: Event[] = [];
    const onToggle = (event: Event) => events.push(event);
    document.body.addEventListener('hass-toggle-menu', onToggle);
    try {
      menu!.click();
    } finally {
      document.body.removeEventListener('hass-toggle-menu', onToggle);
    }

    expect(events).toHaveLength(1);
    expect(events[0].bubbles).toBe(true);
    expect(events[0].composed).toBe(true);
  });

  it('matches Home Assistant menu visibility for hidden, docked, and kiosk layouts', async () => {
    const hass = makePanelHass({ dockedSidebar: 'always_hidden' });
    const panel = await mountPanel(hass);
    const menu = panel.shadowRoot!.querySelector<HTMLElement>('#sidebar-menu-button');

    expect(menu).not.toBeNull();
    expect(menu?.hidden).toBe(false);

    const events: Event[] = [];
    const onToggle = (event: Event) => events.push(event);
    document.body.addEventListener('hass-toggle-menu', onToggle);
    try {
      menu!.click();
    } finally {
      document.body.removeEventListener('hass-toggle-menu', onToggle);
    }

    expect(events).toHaveLength(1);
    expect(events[0].bubbles).toBe(true);
    expect(events[0].composed).toBe(true);

    panel.hass = { ...hass, dockedSidebar: 'auto' };
    await flushPanel();
    expect(menu?.hidden).toBe(true);

    panel.hass = { ...hass, dockedSidebar: 'docked' };
    await flushPanel();
    expect(menu?.hidden).toBe(true);

    panel.narrow = true;
    await flushPanel();
    expect(menu?.hidden).toBe(false);

    panel.hass = { ...hass, kioskMode: true };
    await flushPanel();
    expect(menu?.hidden).toBe(true);
  });

  it.each([true, false])(
    'clears a missing group and offers an accessible escape (admin: %s)',
    async (isAdmin) => {
      const Panel = customElements.get('lightener-editor-panel');
      if (!Panel) {
        throw new Error('lightener-editor-panel was not defined');
      }
      const panel = new Panel() as HTMLElement & {
        hass: unknown;
        _card: HTMLElement | null;
        _lightenerEntities: Array<{ entity_id: string; name: string; config_entry_id?: string }>;
        _requestedConfigEntryId: string | null;
      };

      document.body.appendChild(panel);
      panel._requestedConfigEntryId = 'entry-1';
      panel._lightenerEntities = [
        { entity_id: 'light.test', name: 'Test Light', config_entry_id: 'entry-1' },
      ];
      panel.hass = makePanelHass({ user: { is_admin: isAdmin } });
      await Promise.resolve();

      const mount = panel.shadowRoot!.querySelector('#card-mount')!;
      expect(mount.children).toHaveLength(1);
      expect(panel._card).not.toBeNull();
      expect(
        (panel._card as HTMLElement & { config?: { embedded?: boolean } }).config
      ).toMatchObject({
        entity: 'light.test',
        embedded: true,
      });
      // The sidebar inherits the card's Joy defaults without separate state.
      expect((panel._card as HTMLElement & { config?: object }).config).not.toHaveProperty('joy');

      panel._lightenerEntities = [];
      panel.hass = makePanelHass({ user: { is_admin: isAdmin } });
      await Promise.resolve();

      expect(mount.children).toHaveLength(1);
      expect(panel._card).toBeNull();
      expect(panel.shadowRoot!.querySelector('#status-msg')!.textContent).toBe(
        'This Lightener Studio setup has no editable group yet.'
      );
      expect(mount.textContent).toContain('No editable group yet');
      const escape = mount.querySelector<HTMLAnchorElement>('a')!;
      expect(escape.textContent).toBe(isAdmin ? 'Open Integrations' : 'Choose another group');
      expect(escape.getAttribute('href')).toBe(
        isAdmin ? '/config/integrations' : '/lightener-editor'
      );
      expect(escape.rel).toBe(isAdmin ? '' : 'external');
    }
  );

  it('renders a retryable load error instead of the no-groups empty state', async () => {
    const hass = makePanelHass({
      callWS: vi.fn().mockRejectedValueOnce(new Error('list failed')),
    });

    const panel = await mountPanel(hass);
    await flushPanel();

    const status = panel.shadowRoot!.querySelector('#status-msg')!;
    const mount = panel.shadowRoot!.querySelector('#card-mount')!;
    expect(status.className).toBe('error');
    expect(status.textContent).toBe(
      'Could not load Lightener Studio groups. Check the connection and try again.'
    );
    expect(mount.textContent).toContain('Groups did not load');
    expect(mount.textContent).toContain('Retry');
    expect(mount.textContent).not.toContain('Create your first group');
  });

  it('uses the full product name in the unnamed-group and load-error fallbacks', async () => {
    const panel = await mountPanel();
    await flushPanel();

    expect(panel._getEntityLabel(null)).toBe('this Lightener Studio group');
    panel._loadEntitiesError = null;
    panel._renderEntityLoadError();
    expect(panel.shadowRoot!.querySelector('.load-error-state p')!.textContent).toBe(
      'Could not load Lightener Studio groups.'
    );
  });

  it('reloads groups when the retry action succeeds after a list failure', async () => {
    const hass = makePanelHass({
      callWS: vi
        .fn()
        .mockRejectedValueOnce(new Error('list failed'))
        .mockResolvedValueOnce({
          entities: [{ entity_id: 'light.alpha', name: 'Alpha' }],
        }),
    });

    const panel = await mountPanel(hass);
    await flushPanel();

    panel
      .shadowRoot!.querySelector<HTMLButtonElement>('.load-error-state .empty-state-cta')!
      .click();
    await flushPanel();

    const switcher = groupSwitcher(panel);
    expect(hass.callWS).toHaveBeenCalledTimes(2);
    expect(switcher.disabled).toBe(false);
    expect(selectedGroup(panel)).toBe('light.alpha');
    expect(panel.shadowRoot!.querySelector('#card-mount')!.textContent).not.toContain(
      'Groups did not load'
    );
  });

  it('ignores duplicate retry clicks while a group reload is still in flight', async () => {
    let resolveRetryList: (value: {
      entities: Array<{ entity_id: string; name: string }>;
    }) => void = () => {};
    const retryList = new Promise<{ entities: Array<{ entity_id: string; name: string }> }>(
      (resolve) => {
        resolveRetryList = resolve;
      }
    );
    const hass = makePanelHass({
      callWS: vi
        .fn()
        .mockRejectedValueOnce(new Error('list failed'))
        .mockReturnValueOnce(retryList),
    });

    const panel = await mountPanel(hass);
    await flushPanel();

    const retry = panel.shadowRoot!.querySelector<HTMLButtonElement>(
      '.load-error-state .empty-state-cta'
    )!;
    retry.click();
    retry.click();
    expect(hass.callWS).toHaveBeenCalledTimes(2);

    resolveRetryList({ entities: [{ entity_id: 'light.alpha', name: 'Alpha' }] });
    await flushPanel();

    const switcher = groupSwitcher(panel);
    expect(hass.callWS).toHaveBeenCalledTimes(2);
    expect(switcher.disabled).toBe(false);
    expect(selectedGroup(panel)).toBe('light.alpha');
    expect(panel.shadowRoot!.querySelector('#card-mount')!.textContent).not.toContain(
      'Groups did not load'
    );
  });

  it('rechecks an empty group list when HA states change after native setup returns', async () => {
    const firstStates = {};
    const nextStates = {
      'light.alpha': {
        state: 'on',
        attributes: { friendly_name: 'Alpha', entity_id: 'light.a' },
      },
    };
    const hass = makePanelHass({
      states: firstStates,
      callWS: vi
        .fn()
        .mockResolvedValueOnce({ entities: [] })
        .mockResolvedValueOnce({
          entities: [{ entity_id: 'light.alpha', name: 'Alpha' }],
        }),
    });

    const panel = await mountPanel(hass);
    await flushPanel();
    expect(panel.shadowRoot!.querySelector('#card-mount')!.textContent).toContain(
      'Create your first group'
    );

    panel.hass = { ...hass, states: nextStates };
    await flushPanel();

    const switcher = groupSwitcher(panel);
    expect(hass.callWS).toHaveBeenCalledTimes(2);
    expect(switcher.disabled).toBe(false);
    expect(selectedGroup(panel)).toBe('light.alpha');
  });

  it('rechecks when HA states change while an empty group list request is in flight', async () => {
    const firstStates = {};
    const nextStates = {
      'light.alpha': {
        state: 'on',
        attributes: { friendly_name: 'Alpha', entity_id: 'light.a' },
      },
    };
    let resolveFirstList: (value: { entities: never[] }) => void = () => {};
    const firstList = new Promise<{ entities: never[] }>((resolve) => {
      resolveFirstList = resolve;
    });
    const hass = makePanelHass({
      states: firstStates,
      callWS: vi
        .fn()
        .mockReturnValueOnce(firstList)
        .mockResolvedValueOnce({
          entities: [{ entity_id: 'light.alpha', name: 'Alpha' }],
        }),
    });

    const panel = await mountPanel(hass);
    panel.hass = { ...hass, states: nextStates };

    resolveFirstList({ entities: [] });
    await flushPanel();

    const switcher = groupSwitcher(panel);
    expect(hass.callWS).toHaveBeenCalledTimes(2);
    expect(switcher.disabled).toBe(false);
    expect(selectedGroup(panel)).toBe('light.alpha');
  });

  describe('load state machine and select stability', () => {
    it('times out a hung group list call and shows the retryable error state', async () => {
      vi.useFakeTimers();
      try {
        const hass = makePanelHass({
          callWS: vi
            .fn()
            // First call hangs forever — only the panel's own timeout can end it.
            .mockReturnValueOnce(new Promise(() => {}))
            .mockResolvedValueOnce({
              entities: [{ entity_id: 'light.alpha', name: 'Alpha' }],
            }),
        });

        const panel = await mountPanel(hass);
        const internals = panel as unknown as { _loadingEntities: boolean };
        expect(internals._loadingEntities).toBe(true);
        expect(panel.shadowRoot!.querySelector('#card-mount')!.textContent).toContain(
          'Loading groups'
        );

        await vi.advanceTimersByTimeAsync(10_000);
        await flushPanel();

        const status = panel.shadowRoot!.querySelector('#status-msg')!;
        const mount = panel.shadowRoot!.querySelector('#card-mount')!;
        expect(internals._loadingEntities).toBe(false);
        expect(status.className).toBe('error');
        expect(status.textContent).toContain('Could not load Lightener Studio groups');
        expect(mount.textContent).toContain('Groups did not load');
        expect(mount.textContent).toContain('Retry');

        // Retry re-arms the load and recovers.
        panel
          .shadowRoot!.querySelector<HTMLButtonElement>('.load-error-state .empty-state-cta')!
          .click();
        await flushPanel();

        const switcher = groupSwitcher(panel);
        expect(hass.callWS).toHaveBeenCalledTimes(2);
        expect(switcher.disabled).toBe(false);
        expect(selectedGroup(panel)).toBe('light.alpha');
        expect(mount.textContent).not.toContain('Groups did not load');
      } finally {
        vi.useRealTimers();
      }
    });

    it('mounts the card from fallback entities while the group list call is still pending', async () => {
      // Fake timers keep the panel's 10s load timeout from firing for real
      // after this test ends and mutating a stale panel mid-suite.
      vi.useFakeTimers();
      try {
        const hass = makePanelHass({
          states: {
            'light.alpha': {
              state: 'on',
              attributes: { friendly_name: 'Alpha', entity_id: 'light.a' },
            },
          },
          callWS: vi.fn().mockReturnValue(new Promise(() => {})),
        });

        const panel = await mountPanel(hass);
        await flushPanel();

        const switcher = groupSwitcher(panel);
        const mount = panel.shadowRoot!.querySelector('#card-mount')!;
        // Fallback entities make the panel editable — no contradictory
        // "populated select above a Loading groups box" state.
        expect(switcher.disabled).toBe(false);
        expect(selectedGroup(panel)).toBe('light.alpha');
        expect(mount.textContent).not.toContain('Loading groups');
        expect(mount.querySelector('lightener-curve-card')).not.toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps a fallback-served editor mounted when the group list call times out', async () => {
      vi.useFakeTimers();
      try {
        const hass = makePanelHass({
          states: {
            'light.alpha': {
              state: 'on',
              attributes: { friendly_name: 'Alpha', entity_id: 'light.a' },
            },
          },
          callWS: vi.fn().mockReturnValue(new Promise(() => {})),
        });

        const panel = await mountPanel(hass);
        await flushPanel();

        // Fallback entities make 'light.alpha' selectable and editable
        // before the slow lightener/list_entities call ever settles.
        expect(selectedGroup(panel)).toBe('light.alpha');

        await vi.advanceTimersByTimeAsync(10_000);
        await flushPanel();

        const status = panel.shadowRoot!.querySelector('#status-msg')!;
        const mount = panel.shadowRoot!.querySelector('#card-mount')!;
        // The editor is still alive via fallback entities — no error UI,
        // no torn-down card, even though the real list call never returned.
        expect(status.className).not.toBe('error');
        expect(mount.textContent).not.toContain('Groups did not load');
        expect(mount.querySelector('lightener-curve-card')).not.toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('defers fallback-backed retries until HA publishes a new state snapshot', async () => {
      vi.useFakeTimers();
      try {
        const states = {
          'light.alpha': {
            state: 'on',
            attributes: { friendly_name: 'Alpha', entity_id: 'light.a' },
          },
        };
        const hass = makePanelHass({
          states,
          callWS: vi
            .fn()
            .mockReturnValueOnce(new Promise(() => {}))
            .mockResolvedValueOnce({ entities: [{ entity_id: 'light.alpha', name: 'Alpha' }] }),
        });

        const panel = await mountPanel(hass);
        await vi.advanceTimersByTimeAsync(10_000);
        await flushPanel();

        // The panel's finally block re-applies hass. That tick, plus any later
        // tick using the same snapshot, must preserve the fallback editor
        // without starting another list_entities request.
        expect(hass.callWS).toHaveBeenCalledTimes(1);
        panel.hass = { ...hass, states };
        await flushPanel();
        expect(hass.callWS).toHaveBeenCalledTimes(1);

        // A new HA states object is the automatic retry boundary.
        panel.hass = {
          ...hass,
          states: {
            ...states,
            'light.beta': {
              state: 'off',
              attributes: { friendly_name: 'Beta', entity_id: 'light.b' },
            },
          },
        };
        await flushPanel();
        expect(hass.callWS).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it('logs a late WebSocket failure after preserving a fallback editor', async () => {
      vi.useFakeTimers();
      const lateFailure = new Error('socket closed');
      let rejectRequest: (error: Error) => void = () => {};
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const hass = makePanelHass({
          states: {
            'light.alpha': {
              state: 'on',
              attributes: { friendly_name: 'Alpha', entity_id: 'light.a' },
            },
          },
          callWS: vi.fn().mockReturnValue(
            new Promise((_, reject: (error: Error) => void) => {
              rejectRequest = reject;
            })
          ),
        });

        await mountPanel(hass);
        await vi.advanceTimersByTimeAsync(10_000);
        rejectRequest(lateFailure);
        await flushPanel();

        expect(errorSpy).toHaveBeenLastCalledWith(
          '[Lightener] Lightener groups request failed after timeout:',
          lateFailure
        );
      } finally {
        errorSpy.mockRestore();
        vi.useRealTimers();
      }
    });

    it.each([
      {
        title: 'Unique names stand alone',
        entities: [
          { entity_id: 'light.beta', name: 'Beta' },
          { entity_id: 'light.alpha', name: 'Alpha' },
        ],
        labels: ['Beta', 'Alpha'],
      },
      {
        title: 'Duplicate names include IDs',
        entities: [
          { entity_id: 'light.alpha', name: 'Room' },
          { entity_id: 'light.beta', name: 'Room' },
          { entity_id: 'light.gamma', name: 'Other room' },
        ],
        labels: ['Room (light.alpha)', 'Room (light.beta)', 'Other room'],
      },
      {
        title: 'Unnamed groups fall back to IDs',
        entities: [{ entity_id: 'light.unnamed', name: '' }],
        labels: ['light.unnamed'],
      },
      {
        title: 'Formatted labels do not collide with literal names',
        entities: [
          { entity_id: 'light.alpha', name: 'Room' },
          { entity_id: 'light.beta', name: 'Room' },
          { entity_id: 'light.gamma', name: 'Room (light.alpha)' },
        ],
        labels: [
          'Room (light.alpha) (light.alpha)',
          'Room (light.beta)',
          'Room (light.alpha) (light.gamma)',
        ],
      },
      {
        title: 'Disambiguation skips existing literal suffix chains',
        entities: [
          { entity_id: 'light.alpha', name: 'Room' },
          { entity_id: 'light.beta', name: 'Room' },
          { entity_id: 'light.gamma', name: 'Room (light.alpha)' },
          { entity_id: 'light.delta', name: 'Room (light.alpha) (light.alpha)' },
          { entity_id: 'light.epsilon', name: 'Room (light.alpha) (light.alpha) (light.alpha)' },
          { entity_id: 'light.zeta', name: 'Room (light.alpha) (light.gamma)' },
        ],
        labels: [
          'Room (light.alpha) (light.alpha) (light.alpha) (light.alpha)',
          'Room (light.beta)',
          'Room (light.alpha) (light.gamma) (light.gamma)',
          'Room (light.alpha) (light.alpha)',
          'Room (light.alpha) (light.alpha) (light.alpha)',
          'Room (light.alpha) (light.gamma)',
        ],
      },
      {
        title: 'Fallback labels do not collide with literal names',
        entities: [
          { entity_id: 'light.alpha', name: '' },
          { entity_id: 'light.beta', name: 'light.alpha' },
          { entity_id: 'light.gamma', name: 'light.alpha (light.alpha)' },
        ],
        labels: [
          'light.alpha (light.alpha) (light.alpha)',
          'light.alpha (light.beta)',
          'light.alpha (light.alpha) (light.gamma)',
        ],
      },
    ])('$title', async ({ entities, labels }) => {
      const panel = await mountPanel(
        makePanelHass({ callWS: vi.fn().mockResolvedValue({ entities }) })
      );
      await flushPanel();
      expect(groupLabels(panel)).toEqual(labels);
      expect(new Set(groupLabels(panel)).size).toBe(entities.length);
      expect(groupValues(panel)).toEqual(entities.map((entity) => entity.entity_id));
    });

    it('updates duplicate labels in both directions without changing selection', async () => {
      const panel = await mountPanel(
        makePanelHass({
          callWS: vi.fn().mockResolvedValue({
            entities: [
              { entity_id: 'light.alpha', name: 'Alpha' },
              { entity_id: 'light.beta', name: 'Beta' },
            ],
          }),
        })
      );
      await flushPanel();
      panel._setSelectedEntity('light.beta');

      panel._lightenerEntities = [
        { entity_id: 'light.alpha', name: 'Room' },
        { entity_id: 'light.beta', name: 'Room' },
      ];
      panel.hass = makePanelHass();
      expect(groupLabels(panel)).toEqual(['Room (light.alpha)', 'Room (light.beta)']);
      expect(selectedGroup(panel)).toBe('light.beta');

      panel._lightenerEntities = [{ entity_id: 'light.beta', name: 'Room' }];
      panel.hass = makePanelHass();
      expect(groupLabels(panel)).toEqual(['Room']);
      expect(selectedGroup(panel)).toBe('light.beta');
    });

    it('applies label-only changes immediately and keeps the open menu on the same group', async () => {
      const panel = await mountPanel(
        makePanelHass({
          callWS: vi.fn().mockResolvedValue({
            entities: [
              { entity_id: 'light.alpha', name: 'Room' },
              { entity_id: 'light.beta', name: 'Room' },
            ],
          }),
        })
      );
      await flushPanel();
      panel._setSelectedEntity('light.beta');
      openGroupMenu(panel);
      expect(panel.shadowRoot!.activeElement).toBe(groupItems(panel)[1]);

      for (const name of ['Earlier name', 'Latest name']) {
        panel._lightenerEntities = [
          { entity_id: 'light.alpha', name: 'Room' },
          { entity_id: 'light.beta', name },
        ];
        panel.hass = makePanelHass();
        await flushPanel();
      }
      expect(groupLabels(panel)).toEqual(['Room', 'Latest name']);
      expect(groupHeadline(panel)).toBe('Latest name');
      expect(selectedGroup(panel)).toBe('light.beta');
      expect(groupMenu(panel).hidden).toBe(false);
      expect(panel.shadowRoot!.activeElement).toBe(groupItems(panel)[1]);

      panel._lightenerEntities = [
        { entity_id: 'light.alpha', name: 'Room' },
        { entity_id: 'light.beta', name: 'Room' },
      ];
      panel.hass = makePanelHass();
      expect(groupLabels(panel)).toEqual(['Room (light.alpha)', 'Room (light.beta)']);
      expect(groupHeadline(panel)).toBe('Room (light.beta)');
      expect(selectedGroup(panel)).toBe('light.beta');
    });

    it('re-labels formatted-label collisions immediately and keeps the selection', async () => {
      const panel = await mountPanel(
        makePanelHass({
          callWS: vi.fn().mockResolvedValue({
            entities: [
              { entity_id: 'light.alpha', name: 'Room' },
              { entity_id: 'light.beta', name: 'Room' },
              { entity_id: 'light.gamma', name: 'Other room' },
            ],
          }),
        })
      );
      await flushPanel();
      panel._setSelectedEntity('light.beta');

      panel._lightenerEntities = [
        { entity_id: 'light.alpha', name: 'Room' },
        { entity_id: 'light.beta', name: 'Room' },
        { entity_id: 'light.gamma', name: 'Room (light.beta)' },
      ];
      panel.hass = makePanelHass();
      await flushPanel();
      expect(groupLabels(panel)).toEqual([
        'Room (light.alpha)',
        'Room (light.beta) (light.beta)',
        'Room (light.beta) (light.gamma)',
      ]);
      expect(groupValues(panel)).toEqual(['light.alpha', 'light.beta', 'light.gamma']);
      expect(selectedGroup(panel)).toBe('light.beta');

      panel._lightenerEntities[2] = { entity_id: 'light.gamma', name: 'Other room' };
      panel.hass = makePanelHass();
      expect(groupLabels(panel)).toEqual(['Room (light.alpha)', 'Room (light.beta)', 'Other room']);
      expect(selectedGroup(panel)).toBe('light.beta');
    });

    it('does not rebuild menu items when the entity list is unchanged', async () => {
      const Panel = customElements.get('lightener-editor-panel');
      if (!Panel) {
        throw new Error('lightener-editor-panel was not defined');
      }
      const panel = new Panel() as PanelInstance;
      document.body.appendChild(panel);
      panel._lightenerEntities = [
        { entity_id: 'light.alpha', name: 'Alpha' },
        { entity_id: 'light.beta', name: 'Beta' },
      ];
      panel.hass = makePanelHass();
      await flushPanel();

      const before = groupItems(panel);
      expect(before).toHaveLength(2);

      // Another hass tick with the same entity list must not touch the items.
      panel.hass = makePanelHass();
      await flushPanel();

      const after = groupItems(panel);
      expect(after).toHaveLength(2);
      expect(after[0]).toBe(before[0]);
      expect(after[1]).toBe(before[1]);

      // Selection change with an identical list only updates the checked state.
      panel._setSelectedEntity('light.beta');
      await flushPanel();
      expect(selectedGroup(panel)).toBe('light.beta');
      expect(groupItems(panel)[0]).toBe(before[0]);
      expect(groupItems(panel)[1]).toBe(before[1]);
    });

    it('shows the loading state while a retry is in flight, not the empty state', async () => {
      vi.useFakeTimers();
      try {
        const hass = makePanelHass({
          callWS: vi.fn().mockReturnValue(new Promise(() => {})),
        });

        const panel = await mountPanel(hass);
        await vi.advanceTimersByTimeAsync(10_000);
        await flushPanel();

        const mount = panel.shadowRoot!.querySelector('#card-mount')!;
        expect(mount.textContent).toContain('Groups did not load');

        // Retry resets to first-load semantics: the panel must say it is
        // looking for groups again, not claim there are none.
        panel
          .shadowRoot!.querySelector<HTMLButtonElement>('.load-error-state .empty-state-cta')!
          .click();
        await flushPanel();

        expect(mount.textContent).toContain('Loading groups');
        expect(mount.textContent).toContain(
          'Looking for Lightener Studio groups in Home Assistant.'
        );
        expect(panel.shadowRoot!.querySelector('#status-msg')!.textContent).toBe(
          'Loading Lightener Studio groups...'
        );
        expect(mount.textContent).not.toContain('Groups did not load');
      } finally {
        vi.useRealTimers();
      }
    });

    it('applies a slow-but-successful group list response after the timeout fired', async () => {
      vi.useFakeTimers();
      try {
        let resolveLate!: (value: unknown) => void;
        const late = new Promise((resolve) => {
          resolveLate = resolve;
        });
        const hass = makePanelHass({ callWS: vi.fn().mockReturnValue(late) });

        const panel = await mountPanel(hass);
        await vi.advanceTimersByTimeAsync(10_000);
        await flushPanel();

        const mount = panel.shadowRoot!.querySelector('#card-mount')!;
        expect(mount.textContent).toContain('Groups did not load');

        // The original request finally answers. The timeout must be soft:
        // the result lands, the error lifts, no Retry click required.
        resolveLate({ entities: [{ entity_id: 'light.alpha', name: 'Alpha' }] });
        await flushPanel();

        const switcher = groupSwitcher(panel);
        expect(switcher.disabled).toBe(false);
        expect(selectedGroup(panel)).toBe('light.alpha');
        expect(mount.textContent).not.toContain('Groups did not load');
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('reloads once instead of reusing a pre-registered stale curve card class', async () => {
    const Panel = customElements.get('lightener-editor-panel');
    if (!Panel) {
      throw new Error('lightener-editor-panel was not defined');
    }
    const panel = new Panel() as HTMLElement & {
      _ensureCardScriptLoaded: () => Promise<void>;
      _reloadForStaleCard: () => void;
    };
    let reloadRequested = false;
    (
      window as unknown as { __LIGHTENER_CURVE_CARD_VERSION__?: string }
    ).__LIGHTENER_CURVE_CARD_VERSION__ = '2.14.0';
    panel._reloadForStaleCard = () => {
      reloadRequested = true;
    };

    await panel._ensureCardScriptLoaded();

    expect(reloadRequested).toBe(true);
  });

  it('does not import or reload when the registered card class version matches CARD_VERSION', async () => {
    const Panel = customElements.get('lightener-editor-panel');
    if (!Panel) {
      throw new Error('lightener-editor-panel was not defined');
    }
    const panel = new Panel() as HTMLElement & {
      _ensureCardScriptLoaded: () => Promise<void>;
      _reloadForStaleCard: () => void;
      _cardScriptPromise: Promise<unknown> | null;
    };
    let reloadRequested = false;
    const w = window as unknown as {
      __LIGHTENER_CURVE_CARD_VERSION__?: string;
      __LIGHTENER_PANEL_CARD_VERSION__?: string;
    };
    const prev = w.__LIGHTENER_CURVE_CARD_VERSION__;
    // Derive the expected version from the panel's own published constant rather
    // than hardcoding it — scripts/sync-version keeps it in sync with manifest.json.
    const panelCardVersion = w.__LIGHTENER_PANEL_CARD_VERSION__;
    if (!panelCardVersion)
      throw new Error('__LIGHTENER_PANEL_CARD_VERSION__ not set by panel module');
    w.__LIGHTENER_CURVE_CARD_VERSION__ = panelCardVersion;
    panel._reloadForStaleCard = () => {
      reloadRequested = true;
    };

    try {
      await panel._ensureCardScriptLoaded();
      expect(reloadRequested).toBe(false);
      // The pre-registered branch returns before the import() path: the cached
      // script promise must stay at its constructor-initialized null.
      expect(panel._cardScriptPromise).toBeNull();
    } finally {
      if (prev === undefined) {
        delete w.__LIGHTENER_CURVE_CARD_VERSION__;
      } else {
        w.__LIGHTENER_CURVE_CARD_VERSION__ = prev;
      }
    }
  });

  it('imports the card from the stable route with its version as a query, as dashboards load it', async () => {
    const Panel = customElements.get('lightener-editor-panel');
    if (!Panel) {
      throw new Error('lightener-editor-panel was not defined');
    }
    const panel = new Panel() as HTMLElement & {
      _ensureCardScriptLoaded: () => Promise<void>;
      _reloadForStaleCard: () => void;
      _cardModuleUrl?: string;
      _cardScriptPromise?: Promise<unknown>;
    };
    // Clear any previous promise so the URL is re-computed.
    panel._cardScriptPromise = undefined;
    // Unregister the fake card temporarily so the URL-construction branch runs.
    const savedGet = customElements.get.bind(customElements);
    vi.spyOn(customElements, 'get').mockImplementationOnce((name) => {
      if (name === 'lightener-curve-card') return undefined;
      return savedGet(name);
    });

    // Do not await: the assignment to _cardModuleUrl is synchronous (before the
    // import() call), so we can read it immediately. import() itself will reject in
    // jsdom (no real module loader) but we only need the URL here.
    panel._ensureCardScriptLoaded().catch(() => {});

    // One stable route, never a path-stamped .<version>.js segment (that would
    // 404 until Home Assistant restarts). The version is a query only: the
    // integration registers the same address for dashboards, so the module is
    // evaluated once, and a new address after an update cannot come from a cache.
    const version = (window as unknown as { __LIGHTENER_PANEL_CARD_VERSION__?: string })
      .__LIGHTENER_PANEL_CARD_VERSION__;
    expect(version).toMatch(/^\d+\.\d+\.\d+/);
    expect(panel._cardModuleUrl).toBe(`/lightener/lightener-curve-card.js?v=${version}`);
  });

  it('builds the card address the way the integration does', () => {
    // The panel is a plain script with no exports, so the function is lifted out
    // of its source. tests/fixtures/card_address_cases.json is the table the
    // integration is checked against in test_init.py: both sides must give the
    // same address for every version shape, or the card module is evaluated twice.
    const read = (path: string) =>
      readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
    const source = read('../../custom_components/lightener_studio/frontend/lightener-panel.js');
    const lifted = source.match(
      /const CARD_MODULE_PATH = [^\n]+\n(?:\/\/[^\n]*\n)*function cardModuleUrl\(version\) \{[\s\S]*?\n\}/
    );
    expect(lifted).not.toBeNull();
    const cardModuleUrl = new Function(`${lifted![0]}\nreturn cardModuleUrl;`)() as (
      version: unknown
    ) => string;
    const cases = JSON.parse(read('../../tests/fixtures/card_address_cases.json')) as Array<{
      version: string;
      address: string;
    }>;
    expect(cases.length).toBeGreaterThan(5);
    for (const { version, address } of cases) {
      expect(cardModuleUrl(version), `version "${version}"`).toBe(address);
    }
    expect(cardModuleUrl(undefined)).toBe('/lightener/lightener-curve-card.js');
  });

  it('reloads after import when the service-worker-served card version is stale', async () => {
    const Panel = customElements.get('lightener-editor-panel');
    if (!Panel) {
      throw new Error('lightener-editor-panel was not defined');
    }
    const panel = new Panel() as HTMLElement & {
      _ensureCardScriptLoaded: () => Promise<void>;
      _reloadForStaleCard: () => void;
      _cardScriptPromise?: Promise<unknown>;
    };
    let reloadRequested = false;
    panel._reloadForStaleCard = () => {
      reloadRequested = true;
    };
    // Simulate: the SW served a stale cached bundle that reported an old version at
    // eval time. A pre-resolved promise stands in for the completed import().
    panel._cardScriptPromise = Promise.resolve();
    (
      window as unknown as { __LIGHTENER_CURVE_CARD_VERSION__?: string }
    ).__LIGHTENER_CURVE_CARD_VERSION__ = '2.14.0';
    // Mask the already-registered FakeCurveCard so _ensureCardScriptLoaded skips
    // the pre-registered-class branch and reaches the post-import stale check.
    const savedGet = customElements.get.bind(customElements);
    const getSpy = vi.spyOn(customElements, 'get').mockImplementation((name) => {
      if (name === 'lightener-curve-card') return undefined;
      return savedGet(name);
    });

    try {
      await panel._ensureCardScriptLoaded();
      expect(reloadRequested).toBe(true);
    } finally {
      getSpy.mockRestore();
    }
  });

  // Upgrade-scenario backstop: with the card served from a stable URL, the HA
  // service worker can serve a stale cached bundle after an update. The stale-card
  // reload guard is what forces the fresh (background-revalidated) bundle to take
  // over. It MUST reload exactly once and never loop — a loop would trap the user
  // in a reload cycle. (The full "update, then refresh" SW behavior needs
  // validation with a real HA service worker; jsdom has no SW/caches.)
  // window.location.reload is non-configurable in jsdom and cannot be spied, so
  // these assert the reload-once / no-loop guarantee via its actual mechanism: the
  // sessionStorage guard. _reloadForStaleCard writes CARD_VERSION to sessionStorage
  // immediately before window.location.reload(), and returns early (no reload) when
  // that key is already present or when sessionStorage throws. setItem-called-once
  // therefore stands in for reload-attempted-once.
  it('arms the reload guard exactly once and suppresses a repeat for the same version', () => {
    const Panel = customElements.get('lightener-editor-panel');
    if (!Panel) {
      throw new Error('lightener-editor-panel was not defined');
    }
    const panel = new Panel() as HTMLElement & { _reloadForStaleCard: () => void };
    window.sessionStorage.clear();
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    try {
      panel._reloadForStaleCard();
      // Second call for the same version is blocked by the sessionStorage guard,
      // so it never reaches the setItem-then-reload path again.
      panel._reloadForStaleCard();
      expect(setItemSpy).toHaveBeenCalledTimes(1);
    } finally {
      setItemSpy.mockRestore();
      window.sessionStorage.clear();
    }
  });

  it('does not throw or arm a reload when sessionStorage is unavailable (no reload loop)', () => {
    const Panel = customElements.get('lightener-editor-panel');
    if (!Panel) {
      throw new Error('lightener-editor-panel was not defined');
    }
    const panel = new Panel() as HTMLElement & { _reloadForStaleCard: () => void };
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('sessionStorage blocked');
    });
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    try {
      // The read throws inside the guard's try/catch, so it bails before reloading.
      expect(() => panel._reloadForStaleCard()).not.toThrow();
      expect(setItemSpy).not.toHaveBeenCalled();
    } finally {
      getItemSpy.mockRestore();
      setItemSpy.mockRestore();
    }
  });

  it('does not throw or reload when the sessionStorage write is blocked (read ok)', () => {
    const Panel = customElements.get('lightener-editor-panel');
    if (!Panel) {
      throw new Error('lightener-editor-panel was not defined');
    }
    const panel = new Panel() as HTMLElement & { _reloadForStaleCard: () => void };
    window.sessionStorage.clear();
    // Read succeeds (no prior key), but the write throws — e.g. Safari private mode
    // historically. The write is inside the same try/catch, so the guard must bail
    // (return before reload) rather than throw.
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('sessionStorage write blocked');
    });
    try {
      expect(() => panel._reloadForStaleCard()).not.toThrow();
    } finally {
      setItemSpy.mockRestore();
      window.sessionStorage.clear();
    }
  });

  it('does not reload a second time across a reload boundary when the card stays stale', async () => {
    // The real loop risk: page loads → stale → reload → page reloads → the SW is
    // STILL serving the stale bundle → the guard must NOT reload again. The
    // sessionStorage key (persisted across the reload) is what defends against it.
    // Modeled as two fresh panels sharing sessionStorage, both seeing a stale global.
    const Panel = customElements.get('lightener-editor-panel');
    if (!Panel) {
      throw new Error('lightener-editor-panel was not defined');
    }
    const w = window as unknown as { __LIGHTENER_CURVE_CARD_VERSION__?: string };
    const prev = w.__LIGHTENER_CURVE_CARD_VERSION__;
    window.sessionStorage.clear();
    // SW keeps serving a stale card bundle across reloads: never matches CARD_VERSION.
    w.__LIGHTENER_CURVE_CARD_VERSION__ = '2.14.0';
    // Mask the pre-registered class so both loads reach the post-import stale check.
    const savedGet = customElements.get.bind(customElements);
    const getSpy = vi.spyOn(customElements, 'get').mockImplementation((name) => {
      if (name === 'lightener-curve-card') return undefined;
      return savedGet(name);
    });
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    try {
      // First load: stale detected → real guard arms (writes the key) → reload.
      const first = new Panel() as HTMLElement & {
        _ensureCardScriptLoaded: () => Promise<void>;
        _cardScriptPromise?: Promise<unknown>;
      };
      first._cardScriptPromise = Promise.resolve();
      await first._ensureCardScriptLoaded();
      // Second load AFTER the reload: key persists, card still stale. The guard must
      // short-circuit on the persisted key and NOT arm/reload again.
      const second = new Panel() as HTMLElement & {
        _ensureCardScriptLoaded: () => Promise<void>;
        _cardScriptPromise?: Promise<unknown>;
      };
      second._cardScriptPromise = Promise.resolve();
      await second._ensureCardScriptLoaded();
      // Exactly one arm across both loads → no reload loop.
      expect(setItemSpy).toHaveBeenCalledTimes(1);
    } finally {
      getSpy.mockRestore();
      setItemSpy.mockRestore();
      window.sessionStorage.clear();
      if (prev === undefined) {
        delete w.__LIGHTENER_CURVE_CARD_VERSION__;
      } else {
        w.__LIGHTENER_CURVE_CARD_VERSION__ = prev;
      }
    }
  });

  it('does not reload after import when the loaded card version matches CARD_VERSION', async () => {
    // Negative arm of the post-import stale check (lightener-panel.js): a
    // freshly-served card whose version matches the panel must NOT trigger a reload.
    const Panel = customElements.get('lightener-editor-panel');
    if (!Panel) {
      throw new Error('lightener-editor-panel was not defined');
    }
    const panel = new Panel() as HTMLElement & {
      _ensureCardScriptLoaded: () => Promise<void>;
      _reloadForStaleCard: () => void;
      _cardScriptPromise?: Promise<unknown>;
    };
    let reloadRequested = false;
    panel._reloadForStaleCard = () => {
      reloadRequested = true;
    };
    const w = window as unknown as {
      __LIGHTENER_CURVE_CARD_VERSION__?: string;
      __LIGHTENER_PANEL_CARD_VERSION__?: string;
    };
    const prev = w.__LIGHTENER_CURVE_CARD_VERSION__;
    const panelCardVersion = w.__LIGHTENER_PANEL_CARD_VERSION__;
    if (!panelCardVersion) {
      throw new Error('__LIGHTENER_PANEL_CARD_VERSION__ not set by panel module');
    }
    // The (revalidated) card reports the same version the panel was compiled for.
    w.__LIGHTENER_CURVE_CARD_VERSION__ = panelCardVersion;
    panel._cardScriptPromise = Promise.resolve();
    const savedGet = customElements.get.bind(customElements);
    const getSpy = vi.spyOn(customElements, 'get').mockImplementation((name) => {
      if (name === 'lightener-curve-card') return undefined;
      return savedGet(name);
    });
    try {
      await panel._ensureCardScriptLoaded();
      expect(reloadRequested).toBe(false);
    } finally {
      getSpy.mockRestore();
      if (prev === undefined) {
        delete w.__LIGHTENER_CURVE_CARD_VERSION__;
      } else {
        w.__LIGHTENER_CURVE_CARD_VERSION__ = prev;
      }
    }
  });

  it('shows an inline save or discard guard before switching entities with unsaved changes', async () => {
    const Panel = customElements.get('lightener-editor-panel');
    if (!Panel) {
      throw new Error('lightener-editor-panel was not defined');
    }
    const panel = new Panel() as HTMLElement & {
      hass: unknown;
      _card: HTMLElement & { emitDirtyState: (dirty: boolean) => void };
      _lightenerEntities: Array<{ entity_id: string; name: string }>;
      _pendingEntity: string | null;
    };
    document.body.appendChild(panel);
    panel._lightenerEntities = [
      { entity_id: 'light.alpha', name: 'Alpha' },
      { entity_id: 'light.beta', name: 'Beta' },
    ];
    panel.hass = makePanelHass();
    await Promise.resolve();

    panel._card.emitDirtyState(true);

    chooseGroup(panel, 'light.beta');

    expect(panel._pendingEntity).toBe('light.beta');
    expect(selectedGroup(panel)).toBe('light.alpha');
    expect(panel.shadowRoot!.querySelector('#switch-guard')!.hasAttribute('hidden')).toBe(false);
    expect(panel.shadowRoot!.querySelector('#switch-guard-text')!.textContent).toContain(
      'Unsaved changes in Alpha'
    );
  });

  it.each([
    {
      title: 'Duplicate group names',
      names: ['Room', 'Room'],
      labels: ['Room (light.alpha)', 'Room (light.beta)'],
    },
    { title: 'Unnamed groups', names: ['', ''], labels: ['light.alpha', 'light.beta'] },
    { title: 'Unique group names', names: ['Alpha', 'Beta'], labels: ['Alpha', 'Beta'] },
  ])('$title match between picker and unsaved-switch message', async ({ names, labels }) => {
    const panel = await mountPanel(
      makePanelHass({
        callWS: vi.fn().mockResolvedValue({
          entities: [
            { entity_id: 'light.alpha', name: names[0] },
            { entity_id: 'light.beta', name: names[1] },
          ],
        }),
      })
    );
    await flushPanel();
    panel._card.emitDirtyState(true);
    expect(groupLabels(panel)).toEqual(labels);
    chooseGroup(panel, 'light.beta');

    expect(panel._pendingEntity).toBe('light.beta');
    expect(selectedGroup(panel)).toBe('light.alpha');
    expect(panel.shadowRoot!.querySelector('#switch-guard-text')!.textContent).toBe(
      `Unsaved changes in ${labels[0]}. Save or discard before switching to ${labels[1]}.`
    );
  });

  it('disambiguates formatted labels in both the picker and dirty-switch message', async () => {
    const panel = await mountPanel(
      makePanelHass({
        callWS: vi.fn().mockResolvedValue({
          entities: [
            { entity_id: 'light.alpha', name: 'Room' },
            { entity_id: 'light.beta', name: 'Room' },
            { entity_id: 'light.gamma', name: 'Room (light.alpha)' },
          ],
        }),
      })
    );
    await flushPanel();
    panel._card.emitDirtyState(true);
    const labels = groupLabels(panel);
    expect(labels[0]).not.toBe(labels[2]);
    chooseGroup(panel, 'light.gamma');

    expect(panel._pendingEntity).toBe('light.gamma');
    expect(selectedGroup(panel)).toBe('light.alpha');
    expect(panel._card.config?.entity).toBe('light.alpha');
    expect(panel.shadowRoot!.querySelector('#switch-guard-text')!.textContent).toBe(
      `Unsaved changes in ${labels[0]}. Save or discard before switching to ${labels[2]}.`
    );
  });

  it('gates group switching and new-group navigation while Add or remove lights is open', async () => {
    const Panel = customElements.get('lightener-editor-panel');
    if (!Panel) {
      throw new Error('lightener-editor-panel was not defined');
    }
    const panel = new Panel() as PanelInstance;
    document.body.appendChild(panel);
    panel._lightenerEntities = [
      { entity_id: 'light.alpha', name: 'Alpha' },
      { entity_id: 'light.beta', name: 'Beta' },
    ];
    panel.hass = makePanelHass();
    await flushPanel();

    const switcher = groupSwitcher(panel);
    openGroupMenu(panel);
    expect(groupMenu(panel).hidden).toBe(false);

    // Add or remove lights opening closes an open menu and gates the whole switcher
    // and the card's New group event.
    panel._card.emitMembershipState(true);
    expect(switcher.disabled).toBe(true);
    expect(groupMenu(panel).hidden).toBe(true);
    const nav = vi.spyOn(window.history, 'pushState');
    try {
      switcher.click();
      expect(groupMenu(panel).hidden).toBe(true);
      groupItems(panel)[1].click();
      chooseNewGroupFromCard(panel);
      expect(panel._card.config).toMatchObject({ entity: 'light.alpha' });
      expect(nav).not.toHaveBeenCalled();
    } finally {
      nav.mockRestore();
    }

    panel._card.emitMembershipState(false);
    expect(switcher.disabled).toBe(false);
    chooseGroup(panel, 'light.beta');
    await flushPanel();
    expect(panel._card.config).toMatchObject({ entity: 'light.beta' });
  });

  it('saves pending edits before switching entities when the inline guard save action is used', async () => {
    const Panel = customElements.get('lightener-editor-panel');
    if (!Panel) {
      throw new Error('lightener-editor-panel was not defined');
    }
    const panel = new Panel() as HTMLElement & {
      hass: unknown;
      _card: HTMLElement & {
        emitDirtyState: (dirty: boolean) => void;
        saveShouldSucceed: boolean;
        config?: { entity: string };
      };
      _lightenerEntities: Array<{ entity_id: string; name: string }>;
    };
    document.body.appendChild(panel);
    panel._lightenerEntities = [
      { entity_id: 'light.alpha', name: 'Alpha' },
      { entity_id: 'light.beta', name: 'Beta' },
    ];
    panel.hass = makePanelHass();
    await Promise.resolve();

    panel._card.emitDirtyState(true);
    panel._card.saveShouldSucceed = true;

    chooseGroup(panel, 'light.beta');

    (panel.shadowRoot!.querySelector('#switch-save') as HTMLButtonElement).click();
    await Promise.resolve();
    await Promise.resolve();

    expect(panel._card.config).toMatchObject({ entity: 'light.beta' });
    expect(selectedGroup(panel)).toBe('light.beta');
    expect(panel.shadowRoot!.querySelector('#switch-guard')!.hasAttribute('hidden')).toBe(true);
  });

  it('completes a pending switch when the current card becomes clean outside the guard actions', async () => {
    const Panel = customElements.get('lightener-editor-panel');
    if (!Panel) {
      throw new Error('lightener-editor-panel was not defined');
    }
    const panel = new Panel() as HTMLElement & {
      hass: unknown;
      _card: HTMLElement & {
        emitDirtyState: (dirty: boolean) => void;
        config?: { entity: string };
      };
      _lightenerEntities: Array<{ entity_id: string; name: string }>;
      _pendingEntity: string | null;
    };
    document.body.appendChild(panel);
    panel._lightenerEntities = [
      { entity_id: 'light.alpha', name: 'Alpha' },
      { entity_id: 'light.beta', name: 'Beta' },
    ];
    panel.hass = makePanelHass();
    await Promise.resolve();

    panel._card.emitDirtyState(true);

    chooseGroup(panel, 'light.beta');

    expect(panel._pendingEntity).toBe('light.beta');
    expect(selectedGroup(panel)).toBe('light.alpha');

    panel._card.emitDirtyState(false);
    await Promise.resolve();

    expect(panel._pendingEntity).toBeNull();
    expect(panel._card.config).toMatchObject({ entity: 'light.beta' });
    expect(selectedGroup(panel)).toBe('light.beta');
    expect(panel.shadowRoot!.querySelector('#switch-guard')!.hasAttribute('hidden')).toBe(true);
  });

  describe('group switcher header', () => {
    const alpha = { entity_id: 'light.alpha', name: 'Alpha', config_entry_id: 'entry-a' };
    const beta = { entity_id: 'light.beta', name: 'Beta', config_entry_id: 'entry-b' };
    const gamma = { entity_id: 'light.gamma', name: 'Gamma', config_entry_id: 'entry-c' };

    async function mountGroups(
      overrides: Partial<PanelHass> = {},
      entities: Array<{ entity_id: string; name: string; config_entry_id?: string }> = [
        alpha,
        beta,
        gamma,
      ]
    ) {
      const panel = await mountPanel(
        makePanelHass({ callWS: vi.fn().mockResolvedValue({ entities }), ...overrides })
      );
      await flushPanel();
      return panel;
    }

    it('is one row: the curve mark, the group name as the headline, then the toolbar host', async () => {
      const panel = await mountGroups();
      const root = panel.shadowRoot!;
      const toolbar = root.querySelector('.panel-toolbar')!;

      const mark = root.querySelector('.brand-mark')!;
      expect(mark.getAttribute('role')).toBe('img');
      expect(mark.getAttribute('aria-label')).toBe('Lightener Studio');
      // The wordmark text is gone: the mark is the only brand element.
      expect(root.querySelector('svg text')).toBeNull();
      expect(root.querySelector('.wordmark')).toBeNull();

      const headline = root.querySelector('h1.headline')!;
      expect(headline.textContent!.trim()).toBe('Alpha');
      expect(headline.querySelector('#group-switcher')).toBe(groupSwitcher(panel));

      // Removed: the Group label, the native select and the + New group button.
      expect(root.querySelector('label')).toBeNull();
      expect(root.querySelector('select')).toBeNull();
      expect(root.querySelector('#new-group-btn')).toBeNull();

      const order = Array.from(toolbar.children).map((child) => child.className || child.id);
      expect(order).toEqual(['brand', 'switcher', 'toolbar-host']);
      expect(toolbar.querySelector('#toolbar-host')).toBe(root.querySelector('#toolbar-host'));
    });

    it('names the shell as a container so the card can query the header width', async () => {
      const panel = await mountGroups();
      const css = panel.shadowRoot!.querySelector('style')!.textContent!;
      expect(css).toMatch(/\.shell\s*\{[^}]*container:\s*lightener-shell\s*\/\s*inline-size/);
      const shell = panel.shadowRoot!.querySelector('.shell')!;
      expect(shell.contains(panel.shadowRoot!.querySelector('.panel-toolbar'))).toBe(true);
      expect(shell.contains(panel.shadowRoot!.querySelector('#card-mount'))).toBe(true);
      expect(css).toContain('@container lightener-shell (max-width: 559.98px)');
    });

    describe('Edit mode bed', () => {
      function toolbarOf(panel: HTMLElement): HTMLElement {
        return panel.shadowRoot!.querySelector<HTMLElement>('.panel-toolbar')!;
      }
      async function setMode(panel: PanelInstance, mode: string | null): Promise<void> {
        if (mode === null) panel._card.removeAttribute('data-mode');
        else panel._card.setAttribute('data-mode', mode);
        await flushPanel();
      }

      it('starts in View, takes the bed when the card reports Edit and returns with it', async () => {
        const panel = await mountGroups();
        expect(toolbarOf(panel).dataset.mode).toBe('view');
        await setMode(panel, 'edit');
        expect(toolbarOf(panel).dataset.mode).toBe('edit');
        await setMode(panel, 'view');
        expect(toolbarOf(panel).dataset.mode).toBe('view');
        await setMode(panel, 'edit');
        await setMode(panel, null);
        expect(toolbarOf(panel).dataset.mode).toBe('view');
      });

      it('picks up a card that is already in Edit when it is attached', async () => {
        const panel = await mountGroups();
        const card = panel._card;
        card.setAttribute('data-mode', 'edit');
        await flushPanel();
        panel.disconnectedCallback();
        expect(toolbarOf(panel).dataset.mode).toBe('view');
        panel.connectedCallback();
        expect(toolbarOf(panel).dataset.mode).toBe('edit');
      });

      it('returns to View when the card is cleared, and ignores a detached card', async () => {
        const panel = await mountGroups();
        const card = panel._card;
        await setMode(panel, 'edit');
        (panel as unknown as { _clearCard: () => void })._clearCard();
        expect(toolbarOf(panel).dataset.mode).toBe('view');
        card.setAttribute('data-mode', 'edit');
        await flushPanel();
        expect(toolbarOf(panel).dataset.mode).toBe('view');
      });

      it('paints the bed without changing the header box, and not under reduced motion', async () => {
        const panel = await mountGroups();
        const css = panel.shadowRoot!.querySelector('style')!.textContent!;
        // The bed is background plus an inset rule: no border or padding differs by mode.
        expect(css).toMatch(
          /\.panel-toolbar\[data-mode="edit"\]\s*\{\s*background-color:\s*var\(--edit-bed\);\s*box-shadow:\s*inset 0 -2px 0 #2563eb;\s*\}/
        );
        expect(css).toMatch(
          /--edit-bed:\s*color-mix\(\s*in srgb,\s*var\(--primary-text-color\) 8%,\s*var\(--card-background-color\)\s*\)/
        );
        expect(css).toMatch(/\.panel-toolbar\s*\{[^}]*box-shadow:\s*inset 0 -2px 0 transparent/);
        expect(css).toMatch(/\.panel-toolbar\s*\{[^}]*background-color 150ms ease/);
        expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.panel-toolbar,/);
      });
    });

    it('keeps the full group name as text and title, and lists groups only', async () => {
      const long = 'The upstairs landing and stair lights above the garage entrance';
      const panel = await mountGroups({}, [{ ...alpha, name: long }, beta]);
      expect(groupHeadline(panel)).toBe(long);
      expect(groupSwitcher(panel).title).toBe(long);
      expect(groupSwitcher(panel).textContent).toContain(long);

      expect(groupLabels(panel)).toEqual([long, 'Beta']);
      // No separator and no New group item: that action moved into the card's ⋮ menu.
      const menu = groupMenu(panel);
      expect(switcherOffersNewGroup(panel)).toBe(false);
      expect(menu.lastElementChild!.getAttribute('role')).toBe('menuitemradio');
      expect(menu.children).toHaveLength(2);
    });

    it('lists every group on a scoped route and opens the requested one', async () => {
      setSearch('?config_entry=entry-b&keepme=1');
      const panel = await mountGroups();
      expect(groupValues(panel)).toEqual(['light.alpha', 'light.beta', 'light.gamma']);
      expect(selectedGroup(panel)).toBe('light.beta');
      expect(groupHeadline(panel)).toBe('Beta');
      expect(panel._card.config).toMatchObject({ entity: 'light.beta' });
      // Opening the requested group does not rewrite the URL.
      expect(window.location.search).toBe('?config_entry=entry-b&keepme=1');
      // A scoped link never hides New group from an administrator's ⋮ menu.
      expect(panel._card.canCreateGroup).toBe(true);
    });

    it('asks the sidebar card to suggest shapes on a first open', async () => {
      const panel = await mountGroups();
      expect(panel._card.suggestOnFirstOpen).toBe(true);
    });

    it('lets config_entry win over the stored last-selected group', async () => {
      window.localStorage.setItem('lightener_editor_entity', 'light.alpha');
      setSearch('?config_entry=entry-c');
      const panel = await mountGroups();
      expect(panel._card.config).toMatchObject({ entity: 'light.gamma' });
      expect(selectedGroup(panel)).toBe('light.gamma');
    });

    it('still opens the stored group when the route is not scoped', async () => {
      window.localStorage.setItem('lightener_editor_entity', 'light.gamma');
      const panel = await mountGroups();
      expect(panel._card.config).toMatchObject({ entity: 'light.gamma' });
    });

    it('updates config_entry in the URL on switch and preserves other params', async () => {
      setSearch('?config_entry=entry-a&keepme=1');
      const panel = await mountGroups();
      const replaceState = vi.spyOn(window.history, 'replaceState');
      try {
        chooseGroup(panel, 'light.gamma');
        await flushPanel();
        expect(panel._card.config).toMatchObject({ entity: 'light.gamma' });
        const params = new URLSearchParams(window.location.search);
        expect(params.get('config_entry')).toBe('entry-c');
        expect(params.get('keepme')).toBe('1');
        expect(replaceState).toHaveBeenCalled();
        expect(panel._requestedConfigEntryId).toBe('entry-c');
        expect(window.localStorage.getItem('lightener_editor_entity')).toBe('light.gamma');
      } finally {
        replaceState.mockRestore();
      }
    });

    it('adds config_entry on switch from an unscoped route, and a reload returns to that group', async () => {
      const hass = makePanelHass({
        callWS: vi.fn().mockResolvedValue({ entities: [alpha, beta, gamma] }),
      });
      const panel = await mountPanel(hass);
      await flushPanel();
      expect(window.location.search).toBe('');
      chooseGroup(panel, 'light.beta');
      await flushPanel();
      expect(window.location.search).toBe('?config_entry=entry-b');

      window.localStorage.clear();
      panel.remove();
      const reloaded = await mountPanel(hass);
      await flushPanel();
      expect(reloaded._card.config).toMatchObject({ entity: 'light.beta' });
    });

    it('does not rewrite the URL when a dirty switch is held by the guard', async () => {
      setSearch('?config_entry=entry-a');
      const panel = await mountGroups();
      panel._card.emitDirtyState(true);
      chooseGroup(panel, 'light.beta');
      expect(panel._pendingEntity).toBe('light.beta');
      expect(window.location.search).toBe('?config_entry=entry-a');
      expect(panel._card.config).toMatchObject({ entity: 'light.alpha' });
      expect(groupMenu(panel).hidden).toBe(true);
      expect(panel.shadowRoot!.activeElement).toBe(groupSwitcher(panel));
    });

    it('still lists every group when config_entry points at a deleted group, then recovers on a pick', async () => {
      setSearch('?config_entry=deleted-entry&keepme=1');
      const panel = await mountGroups();
      expect(panel._card).toBeNull();
      expect(groupValues(panel)).toEqual(['light.alpha', 'light.beta', 'light.gamma']);
      expect(selectedGroup(panel)).toBeNull();
      expect(groupSwitcher(panel).disabled).toBe(false);
      expect(switcherOffersNewGroup(panel)).toBe(false);

      chooseGroup(panel, 'light.alpha');
      await flushPanel();
      expect(panel._card.config).toMatchObject({ entity: 'light.alpha' });
      expect(panel.shadowRoot!.querySelector('.load-error-state')).toBeNull();
      expect(groupHeadline(panel)).toBe('Alpha');
      const params = new URLSearchParams(window.location.search);
      expect(params.get('config_entry')).toBe('entry-a');
      expect(params.get('keepme')).toBe('1');
    });

    it('does not restrict the group chosen after a delete on a scoped route', async () => {
      setSearch('?config_entry=entry-b');
      const callWS = vi
        .fn()
        .mockResolvedValueOnce({ entities: [alpha, beta, gamma] })
        .mockResolvedValue({ entities: [alpha, gamma] });
      const panel = await mountPanel(makePanelHass({ callWS }));
      await flushPanel();
      expect(panel._card.config).toMatchObject({ entity: 'light.beta' });

      panel._card.dispatchEvent(
        new CustomEvent('lightener-group-deleted', {
          detail: { entityId: 'light.beta' },
          bubbles: true,
          composed: true,
        })
      );
      await flushPanel();
      await flushPanel();
      expect(groupValues(panel)).toEqual(['light.alpha', 'light.gamma']);
      expect(panel._card.config).toMatchObject({ entity: 'light.alpha' });
      expect(window.location.search).toBe('?config_entry=entry-a');
    });

    it('drops config_entry when the last group is deleted on a scoped route', async () => {
      setSearch('?config_entry=entry-a&keepme=1');
      const callWS = vi
        .fn()
        .mockResolvedValueOnce({ entities: [alpha] })
        .mockResolvedValue({ entities: [] });
      const panel = await mountPanel(makePanelHass({ callWS }));
      await flushPanel();
      panel._card.dispatchEvent(
        new CustomEvent('lightener-group-deleted', {
          detail: { entityId: 'light.alpha' },
          bubbles: true,
          composed: true,
        })
      );
      await flushPanel();
      await flushPanel();
      expect(panel._card).toBeNull();
      expect(window.location.search).toBe('?keepme=1');
      expect(panel.shadowRoot!.querySelector('#card-mount')!.textContent).toContain(
        'Create your first group'
      );
    });

    it('offers New group in the card to admins only and never in the switcher', async () => {
      const admin = await mountGroups();
      expect(admin._card.canCreateGroup).toBe(true);
      expect(switcherOffersNewGroup(admin)).toBe(false);
      admin.remove();

      const member = await mountGroups({ user: { is_admin: false } });
      expect(groupValues(member)).toEqual(['light.alpha', 'light.beta', 'light.gamma']);
      expect(member._card.canCreateGroup).toBe(false);
      expect(switcherOffersNewGroup(member)).toBe(false);
    });

    it('follows administrator status on later hass updates', async () => {
      const panel = await mountGroups();
      expect(panel._card.canCreateGroup).toBe(true);
      panel.hass = { ...panel.hass, user: { is_admin: false } };
      await flushPanel();
      expect(panel._card.canCreateGroup).toBe(false);
      panel.hass = { ...panel.hass, user: { is_admin: true } };
      await flushPanel();
      expect(panel._card.canCreateGroup).toBe(true);
    });

    it('opens the native add flow from the card on a scoped route', async () => {
      setSearch('?config_entry=entry-b');
      const panel = await mountGroups();
      const nav = vi.spyOn(window.history, 'pushState');
      try {
        chooseNewGroupFromCard(panel);
        expect(nav).toHaveBeenCalledTimes(1);
        expect(nav.mock.calls[0][2]).toBe(
          '/config/integrations/dashboard/add?brand=lightener_studio'
        );
      } finally {
        nav.mockRestore();
      }
    });

    it('does not navigate from the card for a member', async () => {
      const panel = await mountGroups({ user: { is_admin: false } });
      const nav = vi.spyOn(window.history, 'pushState');
      try {
        chooseNewGroupFromCard(panel);
        expect(nav).not.toHaveBeenCalled();
      } finally {
        nav.mockRestore();
      }
    });

    it('stops listening to the card when the card is removed', async () => {
      const panel = await mountGroups();
      const card = panel._card;
      const nav = vi.spyOn(window.history, 'pushState');
      try {
        (panel as unknown as { _clearCard: () => void })._clearCard();
        expect(panel._card).toBeNull();
        card.dispatchEvent(new CustomEvent('lightener-new-group', { bubbles: true }));
        expect(nav).not.toHaveBeenCalled();
      } finally {
        nav.mockRestore();
      }
    });

    it('keeps the header nodes stationary through loading, error and recovery', async () => {
      const hass = makePanelHass({
        callWS: vi
          .fn()
          .mockRejectedValueOnce(new Error('list failed'))
          .mockResolvedValue({ entities: [alpha] }),
      });
      const panel = await mountPanel(hass);
      await flushPanel();
      const root = panel.shadowRoot!;
      const nodes = [
        '.panel-toolbar',
        '.brand-mark',
        '.headline',
        '#group-switcher',
        '#toolbar-host',
      ].map((selector) => [selector, root.querySelector(selector)] as const);
      expect(groupHeadline(panel)).toBe('Groups unavailable');
      // With no groups to choose, the switcher is disabled; Retry is the way forward.
      expect(groupSwitcher(panel).disabled).toBe(true);
      expect(switcherOffersNewGroup(panel)).toBe(false);

      root.querySelector<HTMLButtonElement>('.load-error-state .empty-state-cta')!.click();
      expect(groupHeadline(panel)).toBe('Loading groups…');
      await flushPanel();
      expect(groupHeadline(panel)).toBe('Alpha');

      panel._lightenerEntities = [];
      panel._selectedEntity = null;
      panel._render();
      expect(groupHeadline(panel)).toBe('No groups yet');

      for (const [selector, node] of nodes) {
        expect(root.querySelector(selector), selector).toBe(node);
      }
    });

    it('disables the switcher when there is nothing to choose, for a member and an admin', async () => {
      const member = await mountGroups({ user: { is_admin: false } }, []);
      expect(groupSwitcher(member).disabled).toBe(true);
      expect(groupHeadline(member)).toBe('No groups yet');
      member.remove();

      // An admin has no New group in the switcher any more; the empty state's
      // Create group action is the way to the native flow.
      const admin = await mountGroups({}, []);
      expect(groupSwitcher(admin).disabled).toBe(true);
      expect(groupHeadline(admin)).toBe('No groups yet');
      expect(admin.shadowRoot!.querySelector('#card-mount .empty-state-cta')!.textContent).toBe(
        'Create group'
      );
    });

    describe('keyboard and pointer', () => {
      it('exposes menu semantics and toggles aria-expanded', async () => {
        const panel = await mountGroups();
        const button = groupSwitcher(panel);
        expect(button.getAttribute('aria-haspopup')).toBe('menu');
        expect(button.getAttribute('aria-controls')).toBe('group-menu');
        expect(button.getAttribute('aria-expanded')).toBe('false');
        expect(groupMenu(panel).getAttribute('role')).toBe('menu');
        expect(groupMenu(panel).hidden).toBe(true);

        button.click();
        expect(button.getAttribute('aria-expanded')).toBe('true');
        expect(groupMenu(panel).hidden).toBe(false);
        const items = groupItems(panel);
        expect(items.every((item) => item.getAttribute('role') === 'menuitemradio')).toBe(true);
        expect(items.map((item) => item.getAttribute('aria-checked'))).toEqual([
          'true',
          'false',
          'false',
        ]);

        button.click();
        expect(button.getAttribute('aria-expanded')).toBe('false');
        expect(groupMenu(panel).hidden).toBe(true);
        expect(panel.shadowRoot!.activeElement).toBe(button);
      });

      it('opens with ArrowDown on the selected group and ArrowUp on the last item', async () => {
        const panel = await mountGroups();
        panel._setSelectedEntity('light.beta');
        const button = groupSwitcher(panel);
        button.focus();

        const down = pressKey(button, 'ArrowDown');
        expect(down.defaultPrevented).toBe(true);
        expect(groupMenu(panel).hidden).toBe(false);
        expect(panel.shadowRoot!.activeElement).toBe(groupItems(panel)[1]);

        pressKey(panel.shadowRoot!.activeElement!, 'Escape');
        expect(panel.shadowRoot!.activeElement).toBe(button);
        pressKey(button, 'ArrowUp');
        expect(panel.shadowRoot!.activeElement).toBe(groupItems(panel)[2]);
      });

      it('moves with arrows, wraps, and jumps with Home and End', async () => {
        const panel = await mountGroups();
        const button = groupSwitcher(panel);
        button.click();
        const [a, b, c] = groupItems(panel);
        const active = () => panel.shadowRoot!.activeElement;
        expect(active()).toBe(a);

        pressKey(active()!, 'ArrowDown');
        expect(active()).toBe(b);
        pressKey(active()!, 'ArrowDown');
        expect(active()).toBe(c);
        pressKey(active()!, 'ArrowDown');
        expect(active()).toBe(a);
        pressKey(active()!, 'ArrowUp');
        expect(active()).toBe(c);
        pressKey(active()!, 'Home');
        expect(active()).toBe(a);
        pressKey(active()!, 'End');
        expect(active()).toBe(c);
      });

      it('closes on Escape, returns focus, and keeps Escape away from editor shortcuts', async () => {
        const panel = await mountGroups();
        const outer = vi.fn();
        panel.addEventListener('keydown', outer);
        const button = groupSwitcher(panel);
        button.click();
        const event = pressKey(panel.shadowRoot!.activeElement!, 'Escape');
        expect(event.defaultPrevented).toBe(true);
        expect(outer).not.toHaveBeenCalled();
        expect(groupMenu(panel).hidden).toBe(true);
        expect(panel.shadowRoot!.activeElement).toBe(button);

        // With the menu closed, Escape is not the switcher's to swallow.
        pressKey(button, 'Escape');
        expect(outer).toHaveBeenCalledTimes(1);
      });

      it('keeps handled arrow keys inside the switcher', async () => {
        const panel = await mountGroups();
        const outer = vi.fn();
        panel.addEventListener('keydown', outer);
        groupSwitcher(panel).click();
        pressKey(panel.shadowRoot!.activeElement!, 'ArrowDown');
        pressKey(panel.shadowRoot!.activeElement!, 'ArrowUp');
        expect(outer).not.toHaveBeenCalled();
      });

      it('closes on Tab without trapping focus', async () => {
        const panel = await mountGroups();
        groupSwitcher(panel).click();
        const event = pressKey(panel.shadowRoot!.activeElement!, 'Tab');
        expect(event.defaultPrevented).toBe(false);
        expect(groupMenu(panel).hidden).toBe(true);
      });

      it('closes on a pointer press outside the switcher but not inside it', async () => {
        const panel = await mountGroups();
        groupSwitcher(panel).click();
        groupMenu(panel).dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));
        expect(groupMenu(panel).hidden).toBe(false);

        document.body.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));
        expect(groupMenu(panel).hidden).toBe(true);
        expect(groupSwitcher(panel).getAttribute('aria-expanded')).toBe('false');
      });

      it('chooses a group with the keyboard and returns focus to the switcher', async () => {
        const panel = await mountGroups();
        const button = groupSwitcher(panel);
        button.focus();
        pressKey(button, 'ArrowDown');
        pressKey(panel.shadowRoot!.activeElement!, 'ArrowDown');
        (panel.shadowRoot!.activeElement as HTMLButtonElement).click();
        await flushPanel();
        expect(panel._card.config).toMatchObject({ entity: 'light.beta' });
        expect(groupHeadline(panel)).toBe('Beta');
        expect(groupMenu(panel).hidden).toBe(true);
        expect(panel.shadowRoot!.activeElement).toBe(button);
      });

      it('stops listening for outside presses once the panel is removed', async () => {
        const panel = await mountGroups();
        const remove = vi.spyOn(document, 'removeEventListener');
        try {
          groupSwitcher(panel).click();
          panel.remove();
          expect(remove).toHaveBeenCalledWith('pointerdown', expect.any(Function), true);
        } finally {
          remove.mockRestore();
        }
      });
    });
  });

  describe('native Add-Integration handoff', () => {
    const ADD_FLOW_PATH = '/config/integrations/dashboard/add?brand=lightener_studio';

    // Capture the pushState path + the location-changed event in one helper so each
    // test can assert "we navigated the HA UI to the native add flow".
    function spyNavigation() {
      const pushStateSpy = vi.spyOn(window.history, 'pushState');
      let locationChangedDetail: { replace?: boolean } | null = null;
      const onLocationChanged = (event: Event) => {
        locationChangedDetail = (event as CustomEvent).detail ?? {};
      };
      window.addEventListener('location-changed', onLocationChanged);
      return {
        pushStateSpy,
        getLocationChangedDetail: () => locationChangedDetail,
        cleanup: () => {
          window.removeEventListener('location-changed', onLocationChanged);
          pushStateSpy.mockRestore();
        },
      };
    }

    it('the card\'s "New group" ⋮ item navigates to the native Add Lightener flow', async () => {
      const panel = await mountPanel(
        makePanelHass({
          callWS: vi.fn().mockResolvedValue({ entities: [{ entity_id: 'light.a', name: 'A' }] }),
        })
      );
      await flushPanel();
      const nav = spyNavigation();
      try {
        // Admin → the card offers the item and announces the choice.
        expect(panel._card.canCreateGroup).toBe(true);

        chooseNewGroupFromCard(panel);

        // pushState was called with the native add-flow route (domain pre-selected).
        expect(nav.pushStateSpy).toHaveBeenCalledTimes(1);
        const [, , path] = nav.pushStateSpy.mock.calls[0];
        expect(path).toBe(ADD_FLOW_PATH);
        // ...and the HA router was notified via a location-changed event.
        expect(nav.getLocationChangedDetail()).toEqual({ replace: false });
      } finally {
        nav.cleanup();
      }
    });

    it('empty-state CTA navigates to the native Add Lightener flow', async () => {
      // No Lightener entities → the empty state renders its "Create group"
      // CTA, which must also hand off to the native flow.
      const panel = await mountPanel();
      const nav = spyNavigation();
      try {
        const cta = panel.shadowRoot!.querySelector<HTMLButtonElement>(
          '#card-mount .empty-state-cta'
        )!;
        expect(cta).toBeTruthy();
        expect(cta.textContent).toBe('Create group');

        cta.click();

        expect(nav.pushStateSpy).toHaveBeenCalledTimes(1);
        const [, , path] = nav.pushStateSpy.mock.calls[0];
        expect(path).toBe(ADD_FLOW_PATH);
        expect(nav.getLocationChangedDetail()).toEqual({ replace: false });
      } finally {
        nav.cleanup();
      }
    });
  });

  describe('cog-flow handoff via ?action=new', () => {
    const ADD_FLOW_PATH = '/config/integrations/dashboard/add?brand=lightener_studio';

    function setSearch(search: string) {
      const url = new URL(window.location.href);
      url.search = search;
      window.history.replaceState(null, '', url.toString());
    }

    function spyNavigation() {
      const pushStateSpy = vi.spyOn(window.history, 'pushState');
      let locationChangedFired = false;
      const onLocationChanged = () => {
        locationChangedFired = true;
      };
      window.addEventListener('location-changed', onLocationChanged);
      return {
        pushStateSpy,
        getLocationChangedFired: () => locationChangedFired,
        cleanup: () => {
          window.removeEventListener('location-changed', onLocationChanged);
          pushStateSpy.mockRestore();
        },
      };
    }

    beforeEach(() => {
      setSearch('');
    });

    it('auto-launches the native add flow when an admin lands with ?action=new', async () => {
      setSearch('?action=new');
      const nav = spyNavigation();
      try {
        await mountPanel();
        // Give _maybeAutoOpenCreateGroup a microtask to fire after set hass.
        await Promise.resolve();

        // Navigated to the native add flow exactly once.
        const addFlowCalls = nav.pushStateSpy.mock.calls.filter(([, , p]) => p === ADD_FLOW_PATH);
        expect(addFlowCalls).toHaveLength(1);
        expect(nav.getLocationChangedFired()).toBe(true);
        // ?action=new is stripped so a refresh doesn't re-trigger the handoff.
        expect(window.location.search).not.toContain('action=new');
      } finally {
        nav.cleanup();
      }
    });

    it('does NOT auto-launch for non-admin users (no permission to create)', async () => {
      setSearch('?action=new');
      const nav = spyNavigation();
      try {
        const hass = makePanelHass({ user: { is_admin: false } });
        const panel = await mountPanel(hass);
        await Promise.resolve();

        const addFlowCalls = nav.pushStateSpy.mock.calls.filter(([, , p]) => p === ADD_FLOW_PATH);
        expect(addFlowCalls).toHaveLength(0);
        // Param still gets cleared so refresh doesn't keep retrying.
        expect((panel as unknown as { _pendingAction: string | null })._pendingAction).toBeNull();
      } finally {
        nav.cleanup();
      }
    });

    it('still auto-launches when the route is scoped to a config_entry', async () => {
      setSearch('?action=new&config_entry=existing');
      const replaceStateSpy = vi.spyOn(window.history, 'replaceState');
      const nav = spyNavigation();
      try {
        await mountPanel();
        await Promise.resolve();
        const addFlowCalls = nav.pushStateSpy.mock.calls.filter(([, , p]) => p === ADD_FLOW_PATH);
        expect(addFlowCalls).toHaveLength(1);
        // Only action=new is stripped; the scope stays for the return trip.
        const stripped = String(
          replaceStateSpy.mock.calls.find(([, , url]) =>
            String(url ?? '').includes('config_entry=existing')
          )?.[2]
        );
        expect(stripped).toContain('config_entry=existing');
        expect(stripped).not.toContain('action=new');
      } finally {
        replaceStateSpy.mockRestore();
        nav.cleanup();
      }
    });

    it('strips ?action=new from the panel history entry while preserving other params', async () => {
      // The handoff rewrites the CURRENT history entry (replaceState) to drop
      // action=new before navigating away (pushState) to the native add flow.
      // That keeps the panel's own back-button entry clean — other params like
      // keepme=1 survive on it. We assert the replaceState URL directly because
      // the subsequent pushState navigation moves location.search to the add route.
      setSearch('?action=new&keepme=1');
      const replaceStateSpy = vi.spyOn(window.history, 'replaceState');
      const nav = spyNavigation();
      try {
        await mountPanel();
        await Promise.resolve();
        const stripCall = replaceStateSpy.mock.calls.find(([, , url]) =>
          String(url ?? '').includes('keepme=1')
        );
        expect(stripCall).toBeTruthy();
        const strippedUrl = String(stripCall![2]);
        expect(strippedUrl).toContain('keepme=1');
        expect(strippedUrl).not.toContain('action=new');
      } finally {
        nav.cleanup();
        replaceStateSpy.mockRestore();
      }
    });

    it('does nothing when no action param is present', async () => {
      setSearch('');
      const nav = spyNavigation();
      try {
        await mountPanel();
        await Promise.resolve();
        const addFlowCalls = nav.pushStateSpy.mock.calls.filter(([, , p]) => p === ADD_FLOW_PATH);
        expect(addFlowCalls).toHaveLength(0);
      } finally {
        nav.cleanup();
      }
    });
  });

  describe('exact Lightener Studio handoff', () => {
    const oldGroup = { entity_id: 'light.old', name: 'Old', config_entry_id: 'old-entry' };
    const newGroup = { entity_id: 'light.new', name: 'New', config_entry_id: 'new-entry' };
    const groupList = { entities: [oldGroup, newGroup] };

    function rejectedHandoff(code: string, entities = groupList.entities) {
      return makePanelHass({
        callWS: vi
          .fn()
          .mockImplementation(({ type }: { type: string }) =>
            type === 'lightener/resolve_handoff'
              ? Promise.reject({ code, message: 'Handoff expired' })
              : Promise.resolve({ entities })
          ),
      });
    }

    async function selectGroupAndReopen(panel: PanelInstance, hass: PanelHass) {
      chooseGroup(panel, 'light.new');
      await flushPanel();
      expect(panel._card.config).toMatchObject({ entity: 'light.new', firstRun: false });
      panel.remove();

      const returned = await mountPanel(hass);
      await flushPanel();
      expect(returned._card.config).toMatchObject({ entity: 'light.new', firstRun: false });
      expect(
        hass.callWS.mock.calls.filter(([message]) => message.type === 'lightener/resolve_handoff')
      ).toHaveLength(1);
      expect(hass.callApi).not.toHaveBeenCalled();
    }

    function setSearch(search: string) {
      const url = new URL(window.location.href);
      url.search = search;
      window.history.replaceState(null, '', url.toString());
    }

    beforeEach(() => setSearch(''));

    it('resolves the token to one config entry and enables first-run coaching', async () => {
      setSearch('?handoff=one-time-token&keepme=1');
      const hass = makePanelHass({
        callWS: vi.fn().mockImplementation((message: { type: string; token?: string }) => {
          if (message.type === 'lightener/resolve_handoff') {
            expect(message.token).toBe('one-time-token');
            return Promise.resolve({ config_entry_id: 'new-entry', first_run_eligible: true });
          }
          if (message.type === 'lightener/list_entities') {
            return Promise.resolve(groupList);
          }
          return Promise.reject(new Error(`Unexpected ${message.type}`));
        }),
      });

      const panel = await mountPanel(hass);
      await flushPanel();
      await flushPanel();

      expect(panel._card.config).toMatchObject({
        entity: 'light.new',
        firstRun: true,
      });
      expect(window.location.search).toContain('keepme=1');
      expect(window.location.search).not.toContain('handoff');
    });

    it('offers New group only after the handoff token clears and a hass update arrives', async () => {
      setSearch('?handoff=one-time-token');
      const hass = makePanelHass({
        callWS: vi.fn().mockImplementation((message: { type: string }) => {
          if (message.type === 'lightener/resolve_handoff') {
            return Promise.resolve({ config_entry_id: 'new-entry', first_run_eligible: false });
          }
          if (message.type === 'lightener/list_entities') {
            return Promise.resolve(groupList);
          }
          return Promise.reject(new Error(`Unexpected ${message.type}`));
        }),
      });

      const panel = await mountPanel(hass);
      await flushPanel();
      await flushPanel();

      expect(window.location.search).not.toContain('handoff');
      expect(panel._card.canCreateGroup).toBe(true);
      // Losing administrator status on a later hass update withdraws it again.
      panel.hass = { ...hass, user: { is_admin: false } };
      await flushPanel();
      expect(panel._card.canCreateGroup).toBe(false);
    });

    it('keeps the query while setup retries, then strips it after success', async () => {
      vi.useFakeTimers();
      try {
        setSearch('?handoff=slow-token');
        const hass = makePanelHass({
          callWS: vi
            .fn()
            .mockRejectedValueOnce({ code: 'unknown_command' })
            .mockResolvedValueOnce({ config_entry_id: 'new-entry', first_run_eligible: true })
            .mockResolvedValueOnce({
              entities: [{ entity_id: 'light.new', name: 'New', config_entry_id: 'new-entry' }],
            }),
        });

        const panel = await mountPanel(hass);
        await flushPanel();
        expect(window.location.search).toContain('handoff=slow-token');
        await vi.advanceTimersByTimeAsync(250);
        await flushPanel();
        await flushPanel();

        expect(panel._card.config).toMatchObject({ entity: 'light.new', firstRun: true });
        expect(window.location.search).not.toContain('handoff');
      } finally {
        vi.useRealTimers();
      }
    });

    it('recovers the exact group on refresh after setup outlasts automatic retries', async () => {
      vi.useFakeTimers();
      try {
        setSearch('?handoff=delayed-token');
        let setupReady = false;
        const hass = makePanelHass({
          callWS: vi.fn().mockImplementation((message: { type: string }) => {
            if (message.type === 'lightener/resolve_handoff') {
              return setupReady
                ? Promise.resolve({ config_entry_id: 'new-entry', first_run_eligible: false })
                : Promise.reject({ code: 'unknown_command' });
            }
            return Promise.resolve(groupList);
          }),
        });
        const waiting = await mountPanel(hass);
        await flushPanel();
        await vi.advanceTimersByTimeAsync(3750);
        await flushPanel();
        expect(waiting._card).toBeNull();
        expect(waiting.shadowRoot!.textContent).toContain('Could not open this group. Try again.');
        expect(window.location.search).toContain('handoff=delayed-token');

        waiting.remove();
        setupReady = true;
        const refreshed = await mountPanel(hass);
        await flushPanel();
        await flushPanel();

        expect(refreshed._card.config).toMatchObject({ entity: 'light.new' });
        expect(window.location.search).not.toContain('handoff');
        expect(hass.callApi).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it.each([false, true])(
      'retries an exhausted handoff without opening another group (state fallback: %s)',
      async (withFallback) => {
        vi.useFakeTimers();
        try {
          setSearch('?handoff=retry-exhausted-token&keepme=1');
          window.localStorage.setItem('lightener_editor_entity', 'light.old');
          let setupReady = false;
          const hass = makePanelHass({
            states: withFallback
              ? { 'light.old': { attributes: { entity_id: 'light.member' } } }
              : {},
            callWS: vi.fn().mockImplementation((message: { type: string }) => {
              if (message.type === 'lightener/resolve_handoff') {
                return setupReady
                  ? Promise.resolve({ config_entry_id: 'new-entry', first_run_eligible: false })
                  : Promise.reject({ code: 'unknown_command' });
              }
              return Promise.resolve(groupList);
            }),
          });
          const panel = await mountPanel(hass);
          await flushPanel();
          expect(panel.shadowRoot!.querySelector('.loading-state')).not.toBeNull();
          await vi.advanceTimersByTimeAsync(3750);
          await flushPanel();
          expect(hass.callWS).toHaveBeenCalledTimes(5);

          const retry = panel.shadowRoot!.querySelector<HTMLButtonElement>(
            '.load-error-state button'
          )!;
          expect(retry.textContent).toBe('Retry');
          retry.click();
          await flushPanel();
          // A failed manual retry gets a fresh automatic retry budget. It must
          // neither list unrelated groups nor offer creation while unresolved.
          expect(hass.callWS).toHaveBeenCalledTimes(6);
          expect(
            hass.callWS.mock.calls.every(
              ([message]) => message.type === 'lightener/resolve_handoff'
            )
          ).toBe(true);
          expect(panel._card).toBeNull();
          expect(panel.shadowRoot!.querySelector('.loading-state')).not.toBeNull();
          expect(panel.shadowRoot!.textContent).not.toContain('Create group');
          expect(switcherOffersNewGroup(panel)).toBe(false);
          expect(window.location.search).toContain('handoff=retry-exhausted-token');
          panel.hass = hass;
          await flushPanel();
          expect(hass.callWS).toHaveBeenCalledTimes(6);

          setupReady = true;
          await vi.advanceTimersByTimeAsync(250);
          await flushPanel();
          expect(panel._card.config).toMatchObject({ entity: 'light.new', firstRun: false });
          expect(panel._requestedConfigEntryId).toBe('new-entry');
          expect(window.location.search).toContain('config_entry=new-entry');
          expect(window.location.search).toContain('keepme=1');
          expect(window.location.search).not.toContain('handoff');
          expect(hass.callApi).not.toHaveBeenCalled();
        } finally {
          vi.useRealTimers();
        }
      }
    );

    it('opens the first group through the sidebar and after an ordinary return visit', async () => {
      const hass = makePanelHass({
        callWS: vi.fn().mockResolvedValue({
          entities: [{ entity_id: 'light.first', name: 'First', config_entry_id: 'first-entry' }],
        }),
      });

      const sidebar = await mountPanel(hass);
      await flushPanel();
      expect(sidebar._card.config).toMatchObject({ entity: 'light.first', firstRun: false });
      sidebar.remove();

      const returned = await mountPanel(hass);
      await flushPanel();
      expect(returned._card.config).toMatchObject({ entity: 'light.first', firstRun: false });
      expect(
        hass.callWS.mock.calls.every(([message]) => message.type === 'lightener/list_entities')
      ).toBe(true);
      expect(hass.callApi).not.toHaveBeenCalled();
    });

    it('does not re-fire resolve while a retry backoff timer is pending', async () => {
      vi.useFakeTimers();
      try {
        setSearch('?handoff=retry-token');
        let resolveCalls = 0;
        const hass = makePanelHass({
          callWS: vi.fn().mockImplementation((message: { type: string }) => {
            if (message.type === 'lightener/resolve_handoff') {
              resolveCalls += 1;
              return Promise.reject({ code: 'unknown_command' });
            }
            return Promise.resolve({ entities: [] });
          }),
        });

        const panel = await mountPanel(hass);
        await flushPanel();
        // First attempt failed and scheduled a 250ms retry; token still set.
        expect(resolveCalls).toBe(1);

        // HA pushes several state updates during the backoff window. Each drives
        // `set hass` -> _resolveStudioHandoff(); the pending-timer guard must
        // block them so no extra resolve fires and the timer is not orphaned.
        panel.hass = hass;
        panel.hass = hass;
        panel.hass = hass;
        await flushPanel();
        expect(resolveCalls).toBe(1);

        // The single scheduled retry still fires exactly once when it elapses.
        await vi.advanceTimersByTimeAsync(250);
        await flushPanel();
        expect(resolveCalls).toBe(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it('waits for the resolved config entry entity instead of guessing another group', async () => {
      vi.useFakeTimers();
      try {
        setSearch('?handoff=entity-lag-token');
        const hass = makePanelHass({
          callWS: vi
            .fn()
            .mockResolvedValueOnce({ config_entry_id: 'new-entry', first_run_eligible: true })
            .mockResolvedValueOnce({ entities: [oldGroup] })
            .mockResolvedValueOnce(groupList),
        });

        const panel = await mountPanel(hass);
        await flushPanel();
        expect(panel._card).toBeNull();
        expect(panel.shadowRoot!.textContent).toContain('Loading Lightener Studio groups');

        await vi.advanceTimersByTimeAsync(250);
        await flushPanel();
        expect(panel._card.config).toMatchObject({ entity: 'light.new', firstRun: true });
      } finally {
        vi.useRealTimers();
      }
    });

    it.each(['?config_entry=new-entry', '?handoff=entity-lag-token'])(
      'keeps entity retries bounded during state updates from %s',
      async (search) => {
        vi.useFakeTimers();
        try {
          setSearch(search);
          let entityReady = false;
          const hass = makePanelHass({
            callWS: vi
              .fn()
              .mockImplementation((message: { type: string }) =>
                Promise.resolve(
                  message.type === 'lightener/resolve_handoff'
                    ? { config_entry_id: 'new-entry', first_run_eligible: false }
                    : { entities: entityReady ? [oldGroup, newGroup] : [] }
                )
              ),
          });
          const panel = await mountPanel(hass);
          await flushPanel();
          const listCalls = () =>
            hass.callWS.mock.calls.filter(([message]) => message.type === 'lightener/list_entities')
              .length;
          const publishStates = async () => {
            for (let update = 0; update < 4; update++) {
              panel.hass = { ...hass, states: {} };
              await flushPanel();
            }
          };

          for (const [index, delay] of [250, 500, 1000, 2000].entries()) {
            await publishStates();
            expect(listCalls()).toBe(index + 1);
            expect(panel.shadowRoot!.querySelector('.loading-state')).not.toBeNull();
            await vi.advanceTimersByTimeAsync(delay);
            await flushPanel();
          }

          await publishStates();
          await vi.advanceTimersByTimeAsync(10_000);
          expect(listCalls()).toBe(5);
          expect(panel._card).toBeNull();
          expect(panel._requestedConfigEntryId).toBe('new-entry');
          const retry = panel.shadowRoot!.querySelector<HTMLButtonElement>(
            '.load-error-state button'
          );
          expect(retry?.textContent).toBe('Retry');

          entityReady = true;
          retry!.click();
          await flushPanel();
          await flushPanel();
          expect(listCalls()).toBe(6);
          expect(panel._card.config).toMatchObject({ entity: 'light.new' });
          panel.remove();
        } finally {
          vi.useRealTimers();
        }
      }
    );

    it.each(['native', 'resolved handoff', 'unresolved handoff'])(
      'resumes %s retries after reconnect without resetting the budget',
      async (entry) => {
        vi.useFakeTimers();
        try {
          setSearch(entry === 'native' ? '?config_entry=new-entry' : '?handoff=retry-token');
          let ready = false;
          const hass = makePanelHass({
            callWS: vi.fn().mockImplementation(({ type }: { type: string }) => {
              if (type === 'lightener/resolve_handoff') {
                return entry === 'unresolved handoff' && !ready
                  ? Promise.reject({ code: 'unknown_command' })
                  : Promise.resolve({ config_entry_id: 'new-entry' });
              }
              return Promise.resolve({ entities: ready ? groupList.entities : [oldGroup] });
            }),
          });
          const requestType =
            entry === 'unresolved handoff'
              ? 'lightener/resolve_handoff'
              : 'lightener/list_entities';
          const calls = () =>
            hass.callWS.mock.calls.filter(([message]) => message.type === requestType).length;
          const panel = await mountPanel(hass);
          await flushPanel();
          await vi.advanceTimersByTimeAsync(250);
          expect(calls()).toBe(2);

          panel.remove();
          await vi.advanceTimersByTimeAsync(5000);
          expect(calls()).toBe(2);
          document.body.append(panel);
          await flushPanel();
          expect(calls()).toBe(3);
          expect(panel._card).toBeNull();
          panel.hass = { ...hass, states: {} };
          await flushPanel();
          expect(calls()).toBe(3);

          await vi.advanceTimersByTimeAsync(3000);
          expect(calls()).toBe(5);
          expect(panel.shadowRoot!.querySelector('.load-error-state')).not.toBeNull();
          // Returning to a terminal failure must keep Retry and the spent budget.
          panel.remove();
          document.body.append(panel);
          await flushPanel();
          expect(calls()).toBe(5);
          expect(panel._card).toBeNull();

          ready = true;
          panel.shadowRoot!.querySelector<HTMLButtonElement>('.load-error-state button')!.click();
          await flushPanel();
          await flushPanel();
          expect(calls()).toBe(6);
          expect(panel._requestedConfigEntryId).toBe('new-entry');
          expect(panel._card.config).toMatchObject({ entity: 'light.new' });
          panel.remove();
        } finally {
          vi.useRealTimers();
        }
      }
    );

    it.each([
      ['invalid_handoff', 'This setup link is no longer valid.'],
      ['invalid', 'This setup link is no longer valid.'],
      ['expired_handoff', 'This setup link has expired.'],
      ['expired', 'This setup link has expired.'],
      ['forbidden_handoff', 'You cannot open this setup link with this account.'],
      ['forbidden', 'You cannot open this setup link with this account.'],
      ['unauthorized', 'You cannot open this setup link with this account.'],
    ])('maps %s to a recovery notice and opens the group picker', async (code, notice) => {
      setSearch('?handoff=bad-token');
      const hass = rejectedHandoff(code);

      const panel = await mountPanel(hass);
      await flushPanel();

      expect(panel._card.config).toMatchObject({ entity: 'light.old', firstRun: false });
      expect(panel.shadowRoot!.textContent).toContain(notice);
      expect(panel.shadowRoot!.textContent).not.toContain('Handoff expired');
      expect(window.location.search).not.toContain('handoff');
    });

    it('recovers an expired handoff by choosing a group and reopening it', async () => {
      setSearch('?handoff=bad-token');
      const hass = rejectedHandoff('expired_handoff');
      const panel = await mountPanel(hass);
      await flushPanel();
      await selectGroupAndReopen(panel, hass);
    });

    it.each(['invalid_handoff', 'expired_handoff'])(
      'clears a scoped pending target after %s without retrying a missing target',
      async (code) => {
        vi.useFakeTimers();
        try {
          setSearch('?config_entry=missing-entry&handoff=bad-token&keepme=1');
          const hass = rejectedHandoff(code);
          const panel = await mountPanel(hass);
          await flushPanel();
          await flushPanel();

          expect(panel._requestedConfigEntryId).toBeNull();
          expect(panel._card.config).toMatchObject({ entity: 'light.old', firstRun: false });
          expect(panel.shadowRoot!.querySelector('.loading-state')).toBeNull();
          expect(panel.shadowRoot!.textContent).toContain(
            code === 'expired_handoff'
              ? 'This setup link has expired.'
              : 'This setup link is no longer valid.'
          );
          const params = new URLSearchParams(window.location.search);
          expect(params.has('handoff')).toBe(false);
          expect(params.has('config_entry')).toBe(false);
          expect(params.get('keepme')).toBe('1');

          await vi.advanceTimersByTimeAsync(3750);
          await flushPanel();
          expect(panel._card.config).toMatchObject({ entity: 'light.old' });
          expect(panel.shadowRoot!.querySelector('.load-error-state')).toBeNull();
          expect(
            hass.callWS.mock.calls.filter(([message]) => message.type === 'lightener/list_entities')
          ).toHaveLength(1);

          await selectGroupAndReopen(panel, hass);
        } finally {
          vi.useRealTimers();
        }
      }
    );

    it('keeps a terminal handoff notice visible when there are no groups', async () => {
      setSearch('?handoff=empty-bad-token');
      const hass = rejectedHandoff('expired_handoff', []);

      const panel = await mountPanel(hass);
      await flushPanel();

      expect(panel._card).toBeNull();
      expect(panel.shadowRoot!.querySelector('#status-msg')?.textContent).toContain(
        'This setup link has expired.'
      );
      expect(panel.shadowRoot!.querySelector('#status-msg')?.className).toBe('notice');
    });

    it('retains the resolved group through entity retry exhaustion and refresh', async () => {
      vi.useFakeTimers();
      try {
        setSearch('?handoff=slow-entity-token&keepme=1');
        let entityReady = false;
        const hass = makePanelHass({
          callWS: vi.fn().mockImplementation((message: { type: string }) => {
            if (message.type === 'lightener/resolve_handoff') {
              return Promise.resolve({ config_entry_id: 'new-entry', first_run_eligible: false });
            }
            return Promise.resolve({ entities: entityReady ? [oldGroup, newGroup] : [oldGroup] });
          }),
        });

        const waiting = await mountPanel(hass);
        await flushPanel();
        await flushPanel();
        await vi.advanceTimersByTimeAsync(3750);
        await flushPanel();

        // Exhausting retries must not silently open an unrelated editable group.
        expect(waiting._card).toBeNull();
        expect(waiting._requestedConfigEntryId).toBe('new-entry');
        expect(
          waiting.shadowRoot!.querySelector('.load-error-state .empty-state-cta')
        ).not.toBeNull();
        expect(window.location.search).toContain('config_entry=new-entry');
        expect(window.location.search).toContain('keepme=1');
        expect(window.location.search).not.toContain('handoff');

        waiting.remove();
        entityReady = true;
        const refreshed = await mountPanel(hass);
        await flushPanel();
        await flushPanel();
        expect(refreshed._card.config).toMatchObject({ entity: 'light.new' });
        expect(
          hass.callWS.mock.calls.filter(([message]) => message.type === 'lightener/resolve_handoff')
        ).toHaveLength(1);
        expect(hass.callApi).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps a refreshed target recoverable when its entity is still missing', async () => {
      vi.useFakeTimers();
      try {
        setSearch('?config_entry=new-entry');
        window.localStorage.setItem('lightener_editor_entity', 'light.old');
        let entityReady = false;
        const hass = makePanelHass({
          callWS: vi
            .fn()
            .mockImplementation(() =>
              Promise.resolve({ entities: entityReady ? [oldGroup, newGroup] : [oldGroup] })
            ),
        });
        const panel = await mountPanel(hass);
        await flushPanel();
        expect(panel._card).toBeNull();
        expect(panel.shadowRoot!.querySelector('.loading-state')).not.toBeNull();

        await vi.advanceTimersByTimeAsync(3750);
        await flushPanel();
        expect(panel._card).toBeNull();
        const retry = panel.shadowRoot!.querySelector<HTMLButtonElement>(
          '.load-error-state .empty-state-cta'
        );
        expect(retry).not.toBeNull();
        expect(panel.shadowRoot!.textContent).not.toContain('No Lightener Studio groups yet');

        entityReady = true;
        retry!.click();
        await flushPanel();
        await flushPanel();
        expect(panel._card.config).toMatchObject({ entity: 'light.new' });
        expect(
          hass.callWS.mock.calls.every(([message]) => message.type === 'lightener/list_entities')
        ).toBe(true);
        expect(hass.callApi).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it.each([true, false])(
      'offers an accessible escape after a missing target exhausts each scoped retry (admin: %s)',
      async (isAdmin) => {
        vi.useFakeTimers();
        try {
          setSearch('?config_entry=deleted-entry');
          const hass = makePanelHass({
            user: { is_admin: isAdmin },
            callWS: vi.fn().mockResolvedValue(groupList),
          });
          const panel = await mountPanel(hass);
          await flushPanel();
          for (let cycle = 0; cycle < 2; cycle++) {
            await vi.advanceTimersByTimeAsync(3750);
            await flushPanel();
            const error = panel.shadowRoot!.querySelector('.load-error-state')!;
            expect(error.textContent).toContain('This group is unavailable.');
            expect(error.textContent).not.toContain('still starting');
            const escape = error.querySelector<HTMLAnchorElement>('a')!;
            expect(escape.textContent).toBe(isAdmin ? 'Open Integrations' : 'Choose another group');
            expect(escape.getAttribute('href')).toBe(
              isAdmin ? '/config/integrations' : '/lightener-editor'
            );
            expect(escape.rel).toBe(isAdmin ? '' : 'external');
            expect(panel._card).toBeNull();
            expect(panel._requestedConfigEntryId).toBe('deleted-entry');
            expect(window.location.search).toBe('?config_entry=deleted-entry');
            // The switcher still lists every group beside the recovery message.
            expect(groupSwitcher(panel).disabled).toBe(false);
            expect(groupHeadline(panel)).toBe('Group unavailable');
            expect(groupValues(panel)).toEqual(['light.old', 'light.new']);
            expect(selectedGroup(panel)).toBeNull();
            expect(switcherOffersNewGroup(panel)).toBe(false);
            if (cycle === 0) {
              error.querySelector<HTMLButtonElement>('button')!.click();
              await flushPanel();
            }
          }
          expect(hass.callWS).toHaveBeenCalledTimes(10);
          expect(hass.callApi).not.toHaveBeenCalled();
        } finally {
          vi.useRealTimers();
        }
      }
    );

    it.each(['rejection', 'timeout'] as const)(
      'lets a scoped group recover from list %s through Retry',
      async (failure) => {
        vi.useFakeTimers();
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        try {
          setSearch('?config_entry=new-entry');
          const hass = makePanelHass({
            callWS: vi
              .fn()
              .mockImplementationOnce(() =>
                failure === 'rejection'
                  ? Promise.reject(new Error('Socket closed'))
                  : new Promise(() => undefined)
              )
              .mockResolvedValue(groupList),
          });
          const panel = await mountPanel(hass);
          await flushPanel();
          if (failure === 'timeout') await vi.advanceTimersByTimeAsync(10_000);
          await flushPanel();

          expect(panel._card).toBeNull();
          expect(panel.shadowRoot!.querySelector('.loading-state')).toBeNull();
          const retry = panel.shadowRoot!.querySelector<HTMLButtonElement>(
            '.load-error-state .empty-state-cta'
          );
          expect(retry).not.toBeNull();
          retry!.click();
          await flushPanel();
          await flushPanel();
          expect(panel._card.config).toMatchObject({ entity: 'light.new' });
          expect(panel._requestedConfigEntryId).toBe('new-entry');
          expect(hass.callApi).not.toHaveBeenCalled();
        } finally {
          consoleError.mockRestore();
          vi.useRealTimers();
        }
      }
    );
  });
});

it('reattaches retained-card listeners exactly once and discards its source draft before switching', async () => {
  document.body.replaceChildren();
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState({}, '', '/lightener-editor');
  (
    window as unknown as { __LIGHTENER_CURVE_CARD_VERSION__: string }
  ).__LIGHTENER_CURVE_CARD_VERSION__ = (
    window as unknown as { __LIGHTENER_PANEL_CARD_VERSION__: string }
  ).__LIGHTENER_PANEL_CARD_VERSION__;
  const panel = await mountPanel(
    makePanelHass({
      callWS: vi.fn().mockResolvedValue({
        entities: [
          { entity_id: 'light.alpha', name: 'Alpha' },
          { entity_id: 'light.beta', name: 'Beta' },
        ],
      }),
    })
  );
  await flushPanel();
  const instance = panel as unknown as PanelInstance & {
    _cardDirty: boolean;
    _attachCardListeners(card: HTMLElement): void;
    _confirmPendingSwitchDiscard(): void;
    _card: PanelInstance['_card'] & { discardNavigationDraft(): void; draftSurface: string };
  };
  const card = instance._card;
  expect(card.draftSurface).toBe('sidebar');
  panel.remove();
  document.body.append(panel);
  await flushPanel();
  card.emitDirtyState(true);
  expect(instance._cardDirty).toBe(true);
  const registrations = vi.spyOn(card, 'addEventListener');
  instance._attachCardListeners(card);
  instance._attachCardListeners(card);
  expect(registrations).not.toHaveBeenCalled();
  let observed = '';
  card.discardNavigationDraft = () => {
    observed = instance._selectedEntity ?? '';
  };
  instance._pendingEntity = 'light.beta';
  instance._confirmPendingSwitchDiscard();
  expect(observed).toBe('light.alpha');
  expect(instance._selectedEntity).toBe('light.beta');
  instance._pendingEntity = 'light.alpha';
  card.dispatchEvent(
    new CustomEvent('curve-dirty-state', { detail: { dirty: false, entityId: 'light.alpha' } })
  );
  expect(instance._selectedEntity).toBe('light.beta');
  expect(instance._pendingEntity).toBe('light.alpha');
});
