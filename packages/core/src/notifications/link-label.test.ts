import { describe, expect, it } from 'vitest';
import { notificationLinkLabel } from './link-label';

describe('the words on a notification’s link', () => {
  it('says calendar only for the calendar', () => {
    expect(notificationLinkLabel('/calendar')).toBe('Open calendar');
    expect(notificationLinkLabel('/my-calendar?day=2026-12-07')).toBe('Open calendar');
  });
  it('says Open for a message, an opportunity or a missed call', () => {
    for (const h of ['/messages?t=1', '/assistant#opportunities', '/overview#opportunities', '/my-missed-calls', '/calendar-export']) expect(notificationLinkLabel(h), h).toBe('Open');
  });
});
