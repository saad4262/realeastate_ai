import { describe, expect, it } from 'vitest';
import { contactCode, followUp, initials, percentChange, shortAgo } from './crm';

describe('the CRM workspace words', () => {
  it('initials take the first and last word', () => {
    expect(initials('James Michael Anderson')).toBe('JA');
    expect(initials('  cher ')).toBe('C');
    expect(initials('')).toBe('?');
  });

  it('a contact code is the id’s last six characters', () => {
    expect(contactCode('0193f1c2-aaaa-7bbb-8ccc-00000008a421')).toBe('CT-08A421');
  });

  it('says how long ago in the design’s short form', () => {
    const now = new Date('2026-12-23T10:00:00Z');
    expect(shortAgo(new Date('2026-12-23T09:59:40Z'), now)).toBe('Just now');
    expect(shortAgo(new Date('2026-12-23T08:00:00Z'), now)).toBe('2h ago');
    expect(shortAgo(new Date('2026-12-20T10:00:00Z'), now)).toBe('3d ago');
    expect(shortAgo(new Date('2026-12-09T10:00:00Z'), now)).toBe('2w ago');
    expect(shortAgo(new Date('2026-10-01T10:00:00Z'), now)).toBe('1 Oct');
  });

  it('places a follow-up on Sydney’s calendar', () => {
    // 10:00 UTC is 21:00 in Sydney (AEDT): "today" ends three hours later.
    const now = new Date('2026-12-23T10:00:00Z');
    expect(followUp(new Date('2026-12-23T11:00:00Z'), now)).toEqual({ day: 'Today', time: '10pm', tone: 'soon' });
    expect(followUp(new Date('2026-12-23T14:00:00Z'), now).day).toBe('Tomorrow');
    expect(followUp(new Date('2026-12-23T09:00:00Z'), now).tone).toBe('overdue');
    expect(followUp(new Date('2026-12-28T01:00:00Z'), now)).toEqual({ day: '28 Dec', time: null, tone: 'later' });
  });

  it('a change on last month needs a last month', () => {
    expect(percentChange(146, 130)).toBe(12.3);
    expect(percentChange(5, 0)).toBeNull();
  });
});
