# 0142: An invite is claimed only with its token

**Status:** accepted 2026-12-27 (the user). Must be live before invites last 72 hours (ADR 0141).

**Context.** `claimAgentInvite` takes the token when one is given, and otherwise ANY unexpired pending invite for the
signed-in email. It runs on every console sign-in (`syncAccountAction`), and sign-up does not confirm the address
(STATUS). So whoever first registers with an invited person's email joins the agency as that person. With a 2-hour
invite the window is small; at 72 hours it is 36 times longer.

- **Rule:** a pending invite is claimed only when the request carries its token, the token matches, it has not expired,
  and the signed-in email equals the invite's. The token is the proof that the person can read that mailbox.
- **Unchanged:** the pre-provisioned path (`invite.userId` set server-side) stays keyed on that user id, and lapsed
  invites are still retired.
- **Signing in without the link** claims nothing. If a live invite exists for that email, the console says to open the
  link in the invite email, and the admin can resend it.
- **Tests:** a tokenless claim of a live invite is refused; a wrong token is refused; the right token on another
  account's email is refused. Break the check and confirm each goes red. The smoke claim passes its token.
