# 0110: The public site opens on the guide; the header is the account's

**Status:** accepted 2026-12-03 (the user: the plain address always opens the chat; Buy, Rent, Sold, New homes and Find agents only on the home page; the header holds the account's places).

- **`/` is the property guide.** `app/page.tsx` re-exports `/chat`'s page. `/chat` stays its address for threads, history and `?ask=`, so nothing inside the guide changed.
  `/` joins the middleware matcher, as `/chat` is in it: the page is `force-dynamic` and spends a second on a model, so the session check is noise there.
- **The portal home moved to `/home`**, unchanged (search hero, explore tiles, latest listings) and still the one statically rendered route (`revalidate = 300`), outside the matcher.
  Buy, Rent, Sold, New homes and Find agents are a row of links under its search (the header held them since ADR 0099). Every "Home" breadcrumb and "back to the home page" link goes to `/home`.
- **Header:** Homes, Automations (`/account/automations`, in place of My alerts), Skills, Saved, Notifications, Ask the guide (`/`), Account.
  Notifications is `/account/meetings` ("Meetings and notifications"); there is no separate notifications inbox yet. My alerts (`/alerts`) is still on the home page's explore row and on the account page.
- **Account everywhere.** A page that cannot read the session (`/home`) draws a neutral Account link; middleware sends a signed-out visitor to `/login?next=/account`.
- **Narrow screens:** below 1024 px the nav takes its own row and scrolls sideways; links are no longer hidden on phones.
- **Smoke:** the static-route checks (cached, no session layer, styled) now name `/home`; the header check looks for Automations and an account control on `/`, `/home`, `/search` and `/chat`.
- **Amended the same day: My alerts is part of Automations.** The user: alerts and automations are one thing; whatever a person sets up shows on Automations with its details, on/off and history.
  `/account/automations` now shows, in order: new listing alerts (the saved searches, each with Pause/Resume, Edit and Delete, the same `ScheduleRow`), Recently sent, the rules (when a home you follow changes), and their log with Undo.
  `/alerts` redirects there (`force-dynamic`: a static redirect broke sign-in's server-action redirect). Sign-in's default destination, the app's own links and the alert actions' `revalidatePath` point at Automations. One more read on the page (`listRunsForUser`); the schedules were already read.
