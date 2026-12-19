import { leadDetailsHtml, leadDetailsText, type LeadDetails } from './lead-details';
import { escapeHtml, requireSenderFooter } from './schedule-digest';
import { type TransactionalMessage } from './transport';

/**
 * Mail to the people who work at an agency, about their own work: "you have
 * been invited", "a lead came in for you".
 *
 * Transactional for the same reason the private-offer notice is — it tells a
 * person something that just happened to them, it advertises nothing — so no
 * unsubscribe header (see `TransactionalMessage`). Sender identity and the
 * postal address are still required in both parts, through the same
 * `requireSenderFooter`.
 *
 * Nothing here is model-written: every line is a template filled from rows.
 */

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";

type Footer = { from: { email: string; name: string }; postalAddress: string; why: string };

/** One card, one button, the footer. Every value is escaped by the caller's escapeHtml. */
function layout(opts: {
  heading: string;
  intro: string;
  /** Already-escaped HTML for the middle of the card. */
  body: string;
  /** Left out for a message that must carry no link (ADR 0108's export code). */
  button?: { label: string; url: string };
  after?: string;
  footer: Footer;
}): string {
  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:0;background:#f7f4ef;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f4ef;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #d9d2c5;border-radius:12px;padding:28px;">
        <tr><td>
          <h1 style="font:600 20px/1.3 ${FONT};color:#1a1a1a;margin:0;">${escapeHtml(opts.heading)}</h1>
          <div style="font:400 14px/1.5 ${FONT};color:#5c5c5c;margin-top:6px;">${escapeHtml(opts.intro)}</div>
          ${opts.body}
          ${
            opts.button
              ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:22px;">
            <tr><td style="background:#0b3d2e;border-radius:6px;">
              <a href="${escapeHtml(opts.button.url)}"
                 style="display:inline-block;padding:12px 22px;font:600 15px/1 ${FONT};color:#f7f4ef;text-decoration:none;">
                ${escapeHtml(opts.button.label)}
              </a>
            </td></tr>
          </table>`
              : ''
          }
          ${
            opts.after
              ? `<div style="font:400 13px/1.5 ${FONT};color:#5c5c5c;margin-top:14px;">${escapeHtml(opts.after)}</div>`
              : ''
          }
        </td></tr>
      </table>

      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;padding:20px 8px 0;">
        <tr><td style="font:400 12px/1.6 ${FONT};color:#8c8577;">
          ${escapeHtml(opts.footer.why)}<br><br>
          ${escapeHtml(opts.footer.from.name)}, ${escapeHtml(opts.footer.postalAddress)}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function textFooter(footer: Footer): string[] {
  return ['---', footer.why, `${footer.from.name}, ${footer.postalAddress}`];
}

// ── Agent invite ────────────────────────────────────────────────────────────

export type AgentInviteEmailInput = {
  to: { email: string; name?: string };
  from: { email: string; name: string };
  postalAddress: string;
  agencyName: string;
  /** Who sent it, when known — "Sara Khan invited you". */
  invitedBy: string | null;
  /** The full claim URL on the agent host, token included. */
  claimUrl: string;
  /** "2 hours" — from formatRemaining, so the email and the console agree. */
  validFor: string;
};

/**
 * "You have been invited to join <agency>." Carries the claim link itself,
 * which is a bearer secret for setting up the account — so it goes only to the
 * address the invite was made for, and the email says how long it lasts.
 */
export function buildAgentInviteEmail(input: AgentInviteEmailInput): TransactionalMessage {
  requireSenderFooter(input.from, input.postalAddress, 'agent invite');

  const who = input.invitedBy ? `${input.invitedBy} has invited you` : 'You have been invited';
  const heading = `Join ${input.agencyName}`;
  const intro = `${who} to join ${input.agencyName} as an agent.`;
  const after = `This link works for ${input.validFor} and only once. If it has run out, ask ${input.agencyName} to send a new one.`;
  const footer: Footer = {
    from: input.from,
    postalAddress: input.postalAddress,
    why: `Sent because ${input.agencyName} invited this address to their team. If you were not expecting it, you can ignore this email.`,
  };

  const html = layout({
    heading,
    intro,
    body: `<p style="font:400 15px/1.6 ${FONT};color:#1a1a1a;margin:18px 0 0;">Set a password to open your agent desk, where you will see your listings and the leads sent to you.</p>`,
    button: { label: 'Accept the invite', url: input.claimUrl },
    after,
    footer,
  });

  const text = [
    heading,
    '',
    intro,
    'Set a password to open your agent desk, where you will see your listings and the leads sent to you.',
    '',
    `Accept the invite: ${input.claimUrl}`,
    '',
    after,
    '',
    ...textFooter(footer),
  ].join('\n');

  return {
    kind: 'transactional',
    to: input.to,
    from: input.from,
    subject: `${input.agencyName} invited you to join their team`,
    html,
    text,
    tags: { kind: 'agent-invite' },
  };
}

// ── Lead notice ─────────────────────────────────────────────────────────────

export type LeadNoticeEmailInput = {
  to: { email: string; name?: string };
  from: { email: string; name: string };
  postalAddress: string;
  /** `new`: arrived on a listing you are named on. `assigned`: somebody gave it to you. */
  reason: 'new' | 'assigned';
  kind: 'enquiry' | 'inspection' | 'appraisal' | 'offer';
  /** The address it is about, or null when the row has none to show. */
  propertyAddress: string | null;
  person: { name: string; email: string; phone: string | null };
  /** What they wrote, or null when the form had nothing to say. */
  message: string | null;
  /** Where the recipient works this lead — their own inbox, on their own host. */
  inboxUrl: string;
  /**
   * The lead's conversation address (ADR 0016). Replying to the notice then
   * answers the buyer through the platform, and the console shows it.
   */
  replyTo?: { email: string; name?: string };
  /**
   * The full picture — offer, property, features, ad, last sale, person,
   * message. When present it replaces the short message-and-contact block.
   */
  details?: LeadDetails;
};

const KIND_WORD: Record<LeadNoticeEmailInput['kind'], string> = {
  enquiry: 'enquiry',
  inspection: 'inspection request',
  appraisal: 'appraisal request',
  offer: 'private offer',
};

/**
 * "A lead is waiting for you."
 *
 * The contact details and the message are in the body because the point is a
 * fast reply — the recipient may answer straight from their phone. Only people
 * who may already read the lead in the console are ever sent one; who that is
 * is decided in leads/lead-notices.ts, through can().
 *
 * With `details`, the whole lead is in it — including an offer's amount. That
 * is safe because of who receives it: lead-notices.ts sends an offer's notice
 * only to people `lead:read_offer` allows, the same people the console shows
 * the amount to. The client asked for the detail so an agent can act from the
 * email alone.
 */
export function buildLeadNoticeEmail(input: LeadNoticeEmailInput): TransactionalMessage {
  requireSenderFooter(input.from, input.postalAddress, 'lead notice');

  const what = KIND_WORD[input.kind];
  const where = input.propertyAddress ? ` about ${input.propertyAddress}` : '';
  const heading =
    input.reason === 'new'
      ? `New ${what}${where}`
      : `${/^[aeiou]/.test(what) ? 'An' : 'A'} ${what} was assigned to you`;
  const intro =
    input.reason === 'new'
      ? 'It came in through a listing you are named on.'
      : `${input.person.name} is now yours to follow up${where}.`;
  const footer: Footer = {
    from: input.from,
    postalAddress: input.postalAddress,
    why:
      input.reason === 'new'
        ? 'Sent because a lead arrived on a listing you are an agent on.'
        : 'Sent because this lead was assigned to you.',
  };

  const p = input.person;
  const phoneLine = p.phone
    ? `<br>Phone: <a href="tel:${escapeHtml(p.phone)}" style="color:#0b3d2e;">${escapeHtml(p.phone)}</a>`
    : '';

  const html = layout({
    heading,
    intro,
    body: input.details
      ? leadDetailsHtml(input.details)
      : `${
      input.message
        ? `
          <p style="font:400 15px/1.6 ${FONT};color:#1a1a1a;margin:18px 0 0;white-space:pre-wrap;">${escapeHtml(input.message)}</p>`
        : ''
    }
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;">
            <tr><td style="padding:16px 0 0;border-top:1px solid #ece7dd;font:400 15px/1.6 ${FONT};color:#1a1a1a;">
              <strong style="font-weight:600;">${escapeHtml(p.name)}</strong><br>
              <a href="mailto:${escapeHtml(p.email)}" style="color:#0b3d2e;">${escapeHtml(p.email)}</a>${phoneLine}
            </td></tr>
          </table>`,
    button: { label: 'Open in your leads', url: input.inboxUrl },
    footer,
  });

  const text = [
    heading,
    intro,
    '',
    ...(input.details
      ? leadDetailsText(input.details)
      : [...(input.message ? [input.message, ''] : []), 'From:', p.name, p.email, p.phone]),
    '',
    `Open in your leads: ${input.inboxUrl}`,
    '',
    ...textFooter(footer),
  ]
    .filter((line) => line !== null)
    .join('\n');

  return {
    kind: 'transactional',
    to: input.to,
    from: input.from,
    subject: heading,
    html,
    text,
    tags: { kind: input.reason === 'new' ? 'lead-new' : 'lead-assigned' },
    ...(input.replyTo ? { replyTo: input.replyTo } : {}),
  };
}

// ── Contact assigned ────────────────────────────────────────────────────────

export type ContactAssignedEmailInput = {
  to: { email: string; name?: string };
  from: { email: string; name: string };
  postalAddress: string;
  contact: {
    name: string;
    email: string | null;
    phone: string | null;
    /** Role words, already labelled — "Buyer", "Seller". */
    roles: string[];
    nextAction: string | null;
  };
  /** Who handed it over, for the intro line. */
  assignedByName: string | null;
  /** The contact's profile, on the recipient's own host. */
  profileUrl: string;
};

/**
 * "A contact was assigned to you" (ADR 0018) — the lead notice's twin.
 *
 * Only who they are and how to reach them, never their enquiries or emails:
 * those still answer to `lead:read` / `mail:read`, and the profile shows each
 * one only to whoever may open it. contacts/contact-notices.ts decides who
 * receives this, through can().
 */
export function buildContactAssignedEmail(input: ContactAssignedEmailInput): TransactionalMessage {
  requireSenderFooter(input.from, input.postalAddress, 'contact notice');
  const c = input.contact;
  const heading = `${c.name} is now your contact`;
  const intro = input.assignedByName
    ? `${input.assignedByName} assigned them to you.`
    : 'They were assigned to you.';
  const footer: Footer = {
    from: input.from,
    postalAddress: input.postalAddress,
    why: 'Sent because a contact was assigned to you.',
  };

  const lines = [
    c.email ? `<a href="mailto:${escapeHtml(c.email)}" style="color:#0b3d2e;">${escapeHtml(c.email)}</a>` : null,
    c.phone ? `Phone: <a href="tel:${escapeHtml(c.phone)}" style="color:#0b3d2e;">${escapeHtml(c.phone)}</a>` : null,
    c.roles.length ? `Roles: ${escapeHtml(c.roles.join(', '))}` : null,
    c.nextAction ? `Next action: ${escapeHtml(c.nextAction)}` : null,
  ].filter(Boolean);

  const html = layout({
    heading,
    intro,
    body: `
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;">
            <tr><td style="padding:16px 0 0;border-top:1px solid #ece7dd;font:400 15px/1.6 ${FONT};color:#1a1a1a;">
              <strong style="font-weight:600;">${escapeHtml(c.name)}</strong>${lines.length ? `<br>${lines.join('<br>')}` : ''}
            </td></tr>
          </table>`,
    button: { label: 'Open their profile', url: input.profileUrl },
    footer,
  });

  const text = [
    heading,
    intro,
    '',
    c.name,
    c.email,
    c.phone ? `Phone: ${c.phone}` : null,
    c.roles.length ? `Roles: ${c.roles.join(', ')}` : null,
    c.nextAction ? `Next action: ${c.nextAction}` : null,
    '',
    `Open their profile: ${input.profileUrl}`,
    '',
    ...textFooter(footer),
  ]
    .filter((line) => line !== null)
    .join('\n');

  return {
    kind: 'transactional',
    to: input.to,
    from: input.from,
    subject: heading,
    html,
    text,
    tags: { kind: 'contact-assigned' },
  };
}

// ── Skill result (to the agent themselves) ─────────────────────────────────

export type SkillResultEmailInput = {
  to: { email: string; name?: string };
  from: { email: string; name: string };
  postalAddress: string;
  skillName: string;
  /** "Monday 6 October", in the agent's zone. */
  today: string;
  summary: string | null;
  /** True when the summary is the assistant's — then it carries a visible label (#7). */
  summaryByAssistant: boolean;
  /** Lines rendered from SQL: times, names, subjects. */
  lines: string[];
  resultUrl: string;
};

/**
 * A skill's result, to the agent who ran it (docs/adr/0021). Transactional:
 * it tells a person what they asked for; it advertises nothing. The
 * assistant's text is labelled; every list line is from SQL; citation
 * markers like [A1] are stripped here — the page has the links.
 */
export function buildSkillResultEmail(input: SkillResultEmailInput): TransactionalMessage {
  requireSenderFooter(input.from, input.postalAddress, 'skill result');
  const heading = `${input.skillName} — ${input.today}`;
  const summary = input.summary?.replace(/\s*\[[A-Z]\d{1,3}\]/g, '').trim() ?? null;
  const footer: Footer = {
    from: input.from,
    postalAddress: input.postalAddress,
    why: 'Sent because you asked for this skill’s result by email. Turn it off on the skill’s page.',
  };
  const label = input.summaryByAssistant ? 'Written by the AI assistant from your records' : 'Summary';
  const html = layout({
    heading,
    intro: label,
    body: `${summary ? `<p style="font:400 15px/1.6 ${FONT};color:#1a1a1a;margin:12px 0 0;">${escapeHtml(summary)}</p>` : ''}
          ${input.lines.length ? `<ul style="font:400 14px/1.6 ${FONT};color:#1a1a1a;padding-left:18px;margin:14px 0 0;">${input.lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>` : ''}`,
    button: { label: 'Open the full result', url: input.resultUrl },
    footer,
  });
  const text = [heading, '', `${label}:`, summary ?? '', '', ...input.lines.map((l) => `- ${l}`), '', `Open the full result: ${input.resultUrl}`, '', ...textFooter(footer)]
    .join('\n');
  return { kind: 'transactional', to: input.to, from: input.from, subject: heading, html, text, tags: { kind: 'skill-result' } };
}

// ── Meeting reminder (to the agent and whoever booked it, ADR 0032 §4) ───────

export type MeetingReminderEmailInput = {
  to: { email: string; name?: string };
  from: { email: string; name: string };
  postalAddress: string;
  title: string;
  /** Who it is with: the contact's name, or a team meeting's colleagues (ADR 0038). */
  withWhom: string;
  /** "Fri 10 Oct 2026, 8:00 pm AEDT – 9:00 pm", in the zone it was booked in. */
  when: string;
  /** "in 15 minutes", "now". */
  startsIn: string;
  location: string | null;
  /** The Zoom (or pasted) join link, if it has one. */
  joinUrl: string | null;
  /** Something wrong with the meeting, said up front — e.g. its Zoom meeting was never created. */
  problem?: string | null;
  /** The console calendar on the person's own surface. */
  calendarUrl: string;
};

export function buildMeetingReminderEmail(input: MeetingReminderEmailInput): TransactionalMessage {
  requireSenderFooter(input.from, input.postalAddress, 'meeting reminder');
  const heading = `${input.title} — ${input.startsIn}`;
  const intro = `Your meeting with ${input.withWhom}.`;
  const footer: Footer = {
    from: input.from,
    postalAddress: input.postalAddress,
    why: 'Sent because this meeting is on your calendar with a reminder.',
  };
  const lines = [
    input.problem ? `<strong style="color:#9a3412;">${escapeHtml(input.problem)}</strong>` : null,
    `When: ${escapeHtml(input.when)}`,
    input.location ? `Where: ${escapeHtml(input.location)}` : null,
    input.joinUrl ? `Join: <a href="${escapeHtml(input.joinUrl)}" style="color:#0b3d2e;">${escapeHtml(input.joinUrl)}</a>` : null,
  ].filter(Boolean);
  const html = layout({
    heading,
    intro,
    body: `
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;">
            <tr><td style="padding:16px 0 0;border-top:1px solid #ece7dd;font:400 15px/1.6 ${FONT};color:#1a1a1a;">
              ${lines.join('<br>')}
            </td></tr>
          </table>`,
    button: input.joinUrl ? { label: 'Join the meeting', url: input.joinUrl } : { label: 'Open your calendar', url: input.calendarUrl },
    footer,
  });
  const text = [
    heading,
    intro,
    ...(input.problem ? ['', input.problem] : []),
    '',
    `When: ${input.when}`,
    input.location ? `Where: ${input.location}` : null,
    input.joinUrl ? `Join: ${input.joinUrl}` : null,
    `Your calendar: ${input.calendarUrl}`,
    '',
    ...textFooter(footer),
  ]
    .filter((line) => line !== null)
    .join('\n');
  return {
    kind: 'transactional',
    to: input.to,
    from: input.from,
    subject: heading,
    html,
    text,
    tags: { kind: 'meeting-reminder' },
  };
}

// ── A Zoom meeting that could not be created (to its host and booker) ────────

export type ZoomFailedEmailInput = {
  to: { email: string; name?: string };
  from: { email: string; name: string };
  postalAddress: string;
  title: string;
  /** Who it is with: the contact's name, or "your colleagues". */
  withWhom: string;
  when: string;
  /** Why, as the sync wrote it on the row ("Zoom needs reconnecting — …"). Never a provider body. */
  reason: string;
  /** The console calendar on the person's own surface. */
  calendarUrl: string;
};

/**
 * "No Zoom link yet." The booking stands, but the Zoom meeting was not made,
 * so nobody has a link and — on a team meeting — nobody was told. Sent once per
 * meeting time to whoever can fix it.
 */
export function buildZoomFailedEmail(input: ZoomFailedEmailInput): TransactionalMessage {
  requireSenderFooter(input.from, input.postalAddress, 'zoom failure notice');
  const heading = `No Zoom link yet: ${input.title}`;
  const intro = `Your meeting with ${input.withWhom} is booked, but its Zoom meeting could not be created, so nobody has a join link.`;
  const fix = 'To fix it: reconnect Zoom in Settings → Integrations, then open the meeting in your calendar and press Retry. Its invitation can be sent once it has a link.';
  const footer: Footer = {
    from: input.from,
    postalAddress: input.postalAddress,
    why: 'Sent because you host or booked this meeting.',
  };
  const html = layout({
    heading,
    intro,
    body: `
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;">
            <tr><td style="padding:16px 0 0;border-top:1px solid #ece7dd;font:400 15px/1.6 ${FONT};color:#1a1a1a;">
              When: ${escapeHtml(input.when)}<br>
              Why: ${escapeHtml(input.reason)}
            </td></tr>
          </table>`,
    button: { label: 'Open your calendar', url: input.calendarUrl },
    after: fix,
    footer,
  });
  const text = [heading, intro, '', `When: ${input.when}`, `Why: ${input.reason}`, '', fix, `Your calendar: ${input.calendarUrl}`, '', ...textFooter(footer)].join('\n');
  return { kind: 'transactional', to: input.to, from: input.from, subject: heading, html, text, tags: { kind: 'zoom-failed' } };
}

// ── Team meeting (ADR 0038 §5) ─────────────────────────────────────────────

export type TeamMeetingEvent = 'booked' | 'moved' | 'cancelled' | 'declined';

export type TeamMeetingEmailInput = {
  to: { email: string; name?: string };
  from: { email: string; name: string };
  postalAddress: string;
  agencyName: string;
  event: TeamMeetingEvent;
  title: string;
  /** "Tue 13 Oct 2026, 3:00 pm AEDT – 3:30 pm", in the zone it was booked in. */
  when: string;
  /** For `moved`: the time it was. */
  was: string | null;
  /** Who made the change — "Sara Khan". For `declined`, who declined. */
  by: string;
  host: string;
  /** Everyone on it besides the host who has not declined, by name. */
  people: string[];
  agenda: string | null;
  location: string | null;
  joinUrl: string | null;
  calendarUrl: string;
  /** The meeting as an .ics file — attached to every event but a decline. */
  ics: string | null;
};

const TEAM_MEETING_HEADINGS: Record<TeamMeetingEvent, (i: TeamMeetingEmailInput) => string> = {
  booked: (i) => `${i.by} invited you: ${i.title}`,
  moved: (i) => `Moved: ${i.title}`,
  cancelled: (i) => `Cancelled: ${i.title}`,
  declined: (i) => `${i.by} can’t make it: ${i.title}`,
};

const TEAM_MEETING_INTROS: Record<TeamMeetingEvent, (i: TeamMeetingEmailInput) => string> = {
  booked: (i) => `A team meeting at ${i.agencyName}.`,
  moved: (i) => `${i.by} moved this team meeting.`,
  cancelled: (i) => `${i.by} cancelled this team meeting.`,
  declined: (i) => `${i.by} declined this team meeting.`,
};

/** A team meeting booked, moved, cancelled or declined — every line a template filled from rows. */
export function buildTeamMeetingEmail(input: TeamMeetingEmailInput): TransactionalMessage {
  requireSenderFooter(input.from, input.postalAddress, 'team meeting');
  const heading = TEAM_MEETING_HEADINGS[input.event](input);
  const intro = TEAM_MEETING_INTROS[input.event](input);
  const live = input.event !== 'cancelled';
  const footer: Footer = {
    from: input.from,
    postalAddress: input.postalAddress,
    why: `Sent because you are on this team meeting at ${input.agencyName}.`,
  };
  const facts: [string, string | null][] = [
    ['When', input.event === 'cancelled' ? `${input.when} (cancelled)` : input.when],
    ['Was', input.event === 'moved' ? input.was : null],
    ['Host', input.host],
    ['With', input.people.length ? input.people.join(', ') : null],
    ['Where', input.location],
    ['Join', live ? input.joinUrl : null],
  ];
  const shown = facts.filter((f): f is [string, string] => Boolean(f[1]));
  const html = layout({
    heading,
    intro,
    body: `
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;">
            <tr><td style="padding:16px 0 0;border-top:1px solid #ece7dd;font:400 15px/1.6 ${FONT};color:#1a1a1a;">
              ${shown
                .map(([k, v]) =>
                  k === 'Join'
                    ? `Join: <a href="${escapeHtml(v)}" style="color:#0b3d2e;">${escapeHtml(v)}</a>`
                    : `${k}: ${escapeHtml(v)}`,
                )
                .join('<br>')}
            </td></tr>
            ${
              input.agenda && live
                ? `<tr><td style="padding:14px 0 0;font:400 14px/1.6 ${FONT};color:#1a1a1a;white-space:pre-wrap;">${escapeHtml(input.agenda)}</td></tr>`
                : ''
            }
          </table>`,
    button: live && input.joinUrl ? { label: 'Join the meeting', url: input.joinUrl } : { label: 'Open your calendar', url: input.calendarUrl },
    ...(input.ics && input.event !== 'declined'
      ? { after: input.event === 'cancelled' ? 'The attached file removes it from your calendar.' : 'Add it to your calendar with the attached file.' }
      : {}),
    footer,
  });
  const text = [
    heading,
    intro,
    '',
    ...shown.map(([k, v]) => `${k}: ${v}`),
    ...(input.agenda && live ? ['', input.agenda] : []),
    '',
    `Your calendar: ${input.calendarUrl}`,
    '',
    ...textFooter(footer),
  ].join('\n');
  return {
    kind: 'transactional',
    to: input.to,
    from: input.from,
    subject: heading,
    html,
    text,
    tags: { kind: `team-meeting-${input.event}` },
    ...(input.ics && input.event !== 'declined'
      ? { attachments: [{ filename: 'meeting.ics', contentType: 'text/calendar; charset=utf-8; method=PUBLISH', contentBase64: Buffer.from(input.ics, 'utf8').toString('base64') }] }
      : {}),
  };
}

// ── Team message (ADR 0035 §3) ─────────────────────────────────────────────

export type TeamMessageEmailInput = {
  to: { email: string; name?: string };
  from: { email: string; name: string };
  /** The signed `m+…` address: answering the email answers the conversation. Null while inbound is off. */
  replyTo: { email: string; name: string } | null;
  postalAddress: string;
  agencyName: string;
  /** Who wrote it — "Sara Khan". */
  writer: string;
  subject: string;
  /** Exactly what they wrote. */
  body: string;
  /** Everyone else on the conversation, by name. */
  others: string[];
  threadUrl: string;
};

/** "Sara Khan wrote to you" — a colleague's message, in full, with the way back to it. */
export function buildTeamMessageEmail(input: TeamMessageEmailInput): TransactionalMessage {
  requireSenderFooter(input.from, input.postalAddress, 'team message');

  const heading = `${input.writer} wrote to you`;
  const intro = input.others.length ? `${input.subject} · also to ${input.others.join(', ')}` : input.subject;
  const after = input.replyTo
    ? 'Reply to this email and your answer is added to the conversation, or open it in the console.'
    : 'Open the conversation in the console to answer.';
  const footer: Footer = {
    from: input.from,
    postalAddress: input.postalAddress,
    why: `Sent because a colleague at ${input.agencyName} wrote to you in the console.`,
  };
  const paragraphs = input.body
    .split(/\n{2,}/)
    .map((block) => `<p style="font:400 15px/1.6 ${FONT};color:#1a1a1a;margin:18px 0 0;">${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
    .join('');

  const html = layout({ heading, intro, body: paragraphs, button: { label: 'Open the conversation', url: input.threadUrl }, after, footer });
  const text = [heading, intro, '', input.body, '', `Open the conversation: ${input.threadUrl}`, after, '', ...textFooter(footer)].join('\n');

  return {
    kind: 'transactional',
    to: input.to,
    from: { email: input.from.email, name: `${input.writer} · ${input.agencyName}` },
    ...(input.replyTo ? { replyTo: input.replyTo } : {}),
    subject: input.subject,
    html,
    text,
    tags: { kind: 'team-message' },
  };
}

// ── A reminder the person set for themselves (ADR 0040) ──────────────────────

export type ReminderEmailInput = {
  to: { email: string; name?: string };
  from: { email: string; name: string };
  postalAddress: string;
  /** The person's own words for the reminder, as they approved it. */
  text: string;
  consoleUrl: string;
};

/**
 * A reminder, to the person who set it — and only when they asked for an
 * email (decided Q3); the bell always has it. Transactional: it tells a
 * person what they asked to be told.
 */
export function buildReminderEmail(input: ReminderEmailInput): TransactionalMessage {
  requireSenderFooter(input.from, input.postalAddress, 'reminder');
  const heading = 'Your reminder';
  const footer: Footer = {
    from: input.from,
    postalAddress: input.postalAddress,
    why: 'Sent because you asked the assistant to remind you by email.',
  };
  const html = layout({
    heading,
    intro: 'You asked to be reminded:',
    body: `<p style="font:400 15px/1.6 ${FONT};color:#1a1a1a;margin:12px 0 0;">${escapeHtml(input.text)}</p>`,
    button: { label: 'Open the console', url: input.consoleUrl },
    footer,
  });
  const text = [heading, '', 'You asked to be reminded:', input.text, '', `Open the console: ${input.consoleUrl}`, '', ...textFooter(footer)].join('\n');
  return { kind: 'transactional', to: input.to, from: input.from, subject: `Reminder: ${input.text.slice(0, 80)}`, html, text, tags: { kind: 'reminder' } };
}

export type SendsPausedEmailInput = {
  to: { email: string; name?: string };
  from: { email: string; name: string };
  postalAddress: string;
  reason: string;
  settingsUrl: string;
};

/**
 * "Sends paused" (PLATFORM-PLAN 3.7): the spike check held this agency's texts, bulk email and AI call-backs.
 * Sent once per pause to its owners and admins. Nothing was lost; it waits for them.
 */
export function buildSendsPausedEmail(input: SendsPausedEmailInput): TransactionalMessage {
  requireSenderFooter(input.from, input.postalAddress, 'sends paused notice');
  const heading = 'Your sends are paused: unusual activity';
  const intro = 'We held your agency\'s texts, bulk email and AI call-backs because the last hour ran far above your usual.';
  const fix = 'If this was expected (a big campaign, for example), resume sends in Settings. If not, check your automations first. Nothing was deleted: everything held is sent once you resume.';
  const footer: Footer = { from: input.from, postalAddress: input.postalAddress, why: 'Sent because you are an owner or admin of this agency.' };
  const html = layout({
    heading,
    intro,
    body: `
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;">
            <tr><td style="padding:16px 0 0;border-top:1px solid #ece7dd;font:400 15px/1.6 ${FONT};color:#1a1a1a;">
              What we saw: ${escapeHtml(input.reason)}
            </td></tr>
          </table>`,
    button: { label: 'Open Settings', url: input.settingsUrl },
    after: fix,
    footer,
  });
  const text = [heading, intro, '', `What we saw: ${input.reason}`, '', fix, `Settings: ${input.settingsUrl}`, '', ...textFooter(footer)].join('\n');
  return { kind: 'transactional', to: input.to, from: input.from, subject: heading, html, text, tags: { kind: 'sends-paused' } };
}

// ── Texts Twilio did not take (PLATFORM-PLAN 3.5) ──────────────────────────

export type TextsFailedEmailInput = {
  to: { email: string; name?: string };
  from: { email: string; name: string };
  postalAddress: string;
  count: number;
  /** As the send recorded it ("Twilio could not be reached"). Never a provider body. */
  reason: string;
  textsUrl: string;
};

/**
 * "Texts from your number were not sent": Twilio refused or could not be reached, so the people they were
 * for did not get them. At most one an hour per agent. Nothing is re-sent on its own.
 */
export function buildTextsFailedEmail(input: TextsFailedEmailInput): TransactionalMessage {
  requireSenderFooter(input.from, input.postalAddress, 'texts failed notice');
  const heading = input.count === 1 ? 'A text from your number was not sent' : `${input.count} texts from your number were not sent`;
  const intro = 'Twilio, which sends your texts, did not take them, so the people they were for have not received them.';
  const fix = 'Nothing is sent again on its own. Open your texts to see who they were for, and reach anyone urgent another way (a call or an email).';
  const footer: Footer = { from: input.from, postalAddress: input.postalAddress, why: 'Sent because these texts were from your number.' };
  const html = layout({
    heading,
    intro,
    body: `
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;">
            <tr><td style="padding:16px 0 0;border-top:1px solid #ece7dd;font:400 15px/1.6 ${FONT};color:#1a1a1a;">
              Why: ${escapeHtml(input.reason)}
            </td></tr>
          </table>`,
    button: { label: 'Open your texts', url: input.textsUrl },
    after: fix,
    footer,
  });
  const text = [heading, intro, '', `Why: ${input.reason}`, '', fix, `Your texts: ${input.textsUrl}`, '', ...textFooter(footer)].join('\n');
  return { kind: 'transactional', to: input.to, from: input.from, subject: heading, html, text, tags: { kind: 'texts-failed' } };
}

// ── AI credits 80% / 100% (PLATFORM-PLAN 2.6) ───────────────────────────────

export type CreditUsageEmailInput = {
  to: { email: string; name?: string };
  from: { email: string; name: string };
  postalAddress: string;
  level: 80 | 100;
  /** This period's credits and what is left, from SQL. */
  credits: number;
  left: number;
  settingsUrl: string;
};

export function buildCreditUsageEmail(input: CreditUsageEmailInput): TransactionalMessage {
  requireSenderFooter(input.from, input.postalAddress, 'credit usage notice');
  const done = input.level === 100;
  const heading = done ? 'Your AI credits are used up' : "You've used 80% of your AI credits";
  const intro = done
    ? 'Your agency has used all of this period’s AI credits, so AI features are paused.'
    : `Your agency has ${input.left} of ${input.credits} AI credits left this period.`;
  const fix = done
    ? 'They start again with your next billing period, or straight away with a top-up in Settings. Texts and emails you send yourself are not affected.'
    : 'When they run out, AI features pause until your next billing period. A top-up in Settings adds more.';
  const footer: Footer = { from: input.from, postalAddress: input.postalAddress, why: 'Sent because you are an owner of this agency.' };
  const html = layout({ heading, intro, body: '', button: { label: 'Open Settings', url: input.settingsUrl }, after: fix, footer });
  const text = [heading, intro, '', fix, `Settings: ${input.settingsUrl}`, '', ...textFooter(footer)].join('\n');
  return { kind: 'transactional', to: input.to, from: input.from, subject: heading, html, text, tags: { kind: `credits-${input.level}` } };
}

// ── A member's full data export is ready (ADR 0104 phase 3) ─────────────────

export type DataExportReadyEmailInput = {
  to: { email: string; name?: string };
  from: { email: string; name: string };
  postalAddress: string;
  /** The page that signs each download; the email never carries a file link. */
  pageUrl: string;
  /** How many hours the files are kept. */
  hours: number;
};

export function buildDataExportReadyEmail(input: DataExportReadyEmailInput): TransactionalMessage {
  requireSenderFooter(input.from, input.postalAddress, 'data export notice');
  const heading = 'Your data export is ready';
  const intro = `The files you asked for are ready to download. They are kept for ${input.hours} hours, then deleted.`;
  const after = 'Only you can download them, and only while signed in. If you did not ask for this, tell your agency owner.';
  const footer: Footer = { from: input.from, postalAddress: input.postalAddress, why: 'Sent because you asked to download your data.' };
  const html = layout({ heading, intro, body: '', button: { label: 'Download your data', url: input.pageUrl }, after, footer });
  const text = [heading, intro, '', `Download: ${input.pageUrl}`, '', after, '', ...textFooter(footer)].join('\n');
  return { kind: 'transactional', to: input.to, from: input.from, subject: heading, html, text, tags: { kind: 'data-export' } };
}

// ── The code before a data export (ADR 0108) ────────────────────────────────

export type ExportCodeEmailInput = {
  to: { email: string; name?: string };
  from: { email: string; name: string };
  postalAddress: string;
  /** Six digits. */
  code: string;
  minutes: number;
};

/** The code and nothing to click: a link in this email would be the thing a phishing copy imitates. */
export function buildExportCodeEmail(input: ExportCodeEmailInput): TransactionalMessage {
  requireSenderFooter(input.from, input.postalAddress, 'export code');
  if (!/^\d{6}$/.test(input.code)) throw new Error('An export code is six digits');
  const heading = 'Your code to download your data';
  const intro = `Enter this code on the Download your data page. It works once, for ${input.minutes} minutes.`;
  const body = `<div style="font:700 32px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:6px;color:#0b3d2e;margin-top:18px;">${escapeHtml(input.code)}</div>`;
  const after = 'We never ask for this code by phone or email. If you did not ask for it, someone may be using your account: change your password and tell your agency owner.';
  const footer: Footer = { from: input.from, postalAddress: input.postalAddress, why: 'Sent because someone asked to download data from your account.' };
  const html = layout({ heading, intro, body, after, footer });
  const text = [heading, intro, '', `Code: ${input.code}`, '', after, '', ...textFooter(footer)].join('\n');
  return { kind: 'transactional', to: input.to, from: input.from, subject: heading, html, text, tags: { kind: 'export-code' } };
}

// ── A new review on this site (ADR 0128) ───────────────────────────────────

export type ReviewNoticeEmailInput = {
  to: { email: string; name?: string };
  from: { email: string; name: string };
  postalAddress: string;
  agencyName: string;
  /** "you" for the agent it is about; the agent's name, or "the agency", for an owner. */
  about: string;
  stars: number;
  comment: string;
  consoleUrl: string;
};

/** "A new 4-star review": what the buyer wrote, word for word, and the way to reply. Transactional. */
export function buildReviewNoticeEmail(input: ReviewNoticeEmailInput): TransactionalMessage {
  requireSenderFooter(input.from, input.postalAddress, 'review notice');
  const heading = `A new ${input.stars}-star review`;
  const intro = `About ${input.about}, on ${input.agencyName}'s page.`;
  const footer: Footer = {
    from: input.from,
    postalAddress: input.postalAddress,
    why: `Sent because a buyer reviewed ${input.about} at ${input.agencyName}. You can reply under it; only the platform can hide a review.`,
  };
  const body = input.comment
    ? `<p style="font:400 15px/1.6 ${FONT};color:#1a1a1a;margin:12px 0 0;">${escapeHtml(input.comment).replace(/\n/g, '<br>')}</p>`
    : `<p style="font:400 15px/1.6 ${FONT};color:#5f6b7d;margin:12px 0 0;">No comment, stars only.</p>`;
  const html = layout({ heading, intro, body, button: { label: 'Read and reply', url: input.consoleUrl }, footer });
  const text = [heading, intro, '', input.comment || 'No comment, stars only.', '', `Read and reply: ${input.consoleUrl}`, '', ...textFooter(footer)].join('\n');
  return { kind: 'transactional', to: input.to, from: input.from, subject: heading, html, text, tags: { kind: 'review-notice' } };
}
