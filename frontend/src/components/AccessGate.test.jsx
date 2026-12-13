import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import AccessGate, { accessState, homeForRole } from './AccessGate';

function renderGate(props) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/admin']}>
      <AccessGate {...props}><p>Private page content</p></AccessGate>
    </MemoryRouter>,
  );
}

describe('protected route access', () => {
  it('waits for session restoration before deciding access', () => {
    expect(accessState({ ready: false, user: null, roles: ['farmer'] })).toBe('loading');
    expect(renderGate({ ready: false, user: null, roles: ['farmer'], fallback: <p>Loading session</p> })).toContain('Loading session');
  });

  it('keeps private page content hidden for signed-out users', () => {
    expect(accessState({ ready: true, user: null, roles: ['farmer'] })).toBe('login');
    expect(renderGate({ ready: true, user: null, roles: ['farmer'] })).not.toContain('Private page content');
  });

  it('allows signed-in users only for permitted roles', () => {
    expect(accessState({ ready: true, user: { role: 'farmer' }, roles: ['farmer'] })).toBe('allowed');
    expect(renderGate({ ready: true, user: { role: 'farmer' }, roles: ['farmer'] })).toContain('Private page content');
    expect(accessState({ ready: true, user: { role: 'farmer' }, roles: ['admin'] })).toBe('forbidden');
    expect(renderGate({ ready: true, user: { role: 'farmer' }, roles: ['admin'] })).not.toContain('Private page content');
  });

  it('routes authenticated roles to their own workspace', () => {
    expect(homeForRole('farmer')).toBe('/app');
    expect(homeForRole('expert')).toBe('/expert');
    expect(homeForRole('admin')).toBe('/admin');
  });
});
