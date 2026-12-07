/** No database here: the browser's bell imports this file. */
/** The words on a notification's link: only a link to the calendar says so; a message or an opportunity just opens. */
export function notificationLinkLabel(href: string): string {
  const path = href.split(/[?#]/)[0];
  return path === '/calendar' || path === '/my-calendar' ? 'Open calendar' : 'Open';
}
