import type { Metadata } from 'next';
import { WebShell } from '../../../../components/web-shell';
import { LEGAL } from '../legal';
import styles from '../legal.module.css';

export const metadata: Metadata = {
  title: `Privacy policy — ${LEGAL.siteName}`,
  description: `How ${LEGAL.siteName} collects, uses, stores and deletes personal information.`,
};

/**
 * The privacy policy (ADR 0037). Linked from the Zoom Marketplace listing and
 * required for its review. What it says about integrations must stay true to
 * the code: the scopes in packages/core/src/integrations/providers.ts, tokens
 * encrypted at rest, and Zoom access deleted on deauthorization.
 */
export default function PrivacyPolicyPage() {
  return (
    <WebShell bare>
      <article className={styles.page}>
        <h1 className={styles.title}>Privacy policy</h1>
        <p className={styles.meta}>Effective {LEGAL.effective}</p>

        <p>
          {LEGAL.siteName} is operated by {LEGAL.company} (“we”, “us”). We help people search
          Australian property listings, and we give real estate agencies and their agents
          software to manage listings, contacts, enquiries, emails and appointments. This policy
          explains how we handle personal information under the <em>Privacy Act 1988</em> (Cth)
          and the Australian Privacy Principles.
        </p>

        <h2>Information we collect</h2>
        <h3>If you use the public website</h3>
        <ul>
          <li>Account details: your name, email address and password (passwords are handled by our sign-in provider and never stored by us in readable form).</li>
          <li>What you send us: enquiries and offers about a property, messages to an agency, saved searches and email alert preferences.</li>
          <li>Conversations with the AI property guide, so you can return to them, whether or not you are signed in (see “If you are not signed in” below).</li>
          <li>
            What you search for (including your search filters) and which listings you open, to understand what
            people look for and to improve the service. If you are signed in, we keep this with your account.
          </li>
          <li>Basic technical information, such as your IP address, used to keep the service secure and to limit abuse.</li>
        </ul>
        <h3>If you are not signed in</h3>
        <p>
          The first time you use the website, we store a cookie on your browser that holds a random visitor number.
          It does not contain your name, email address or anything else about you. Against that number we keep
          your searches (with their filters), the listings you open, your conversations with the AI property guide,
          and when you were last on the site. That is how your searches and conversations are still there when
          you come back on the same browser. The same number counts your questions to the guide: after five, we ask
          you to create a free account or sign in.
        </p>
        <ul>
          <li>We do not store your IP address for this. We keep only a one-way scrambled form of it, to tell whether several visitors share a connection.</li>
          <li>The number belongs to one browser. Your phone and your laptop are two visitors, and a private window, or clearing your cookies, starts a new one.</li>
          <li>If you sign in or create an account on that browser, what it recorded, including your conversations with the guide, is joined to your account.</li>
          <li>Signing out removes the cookie, so the next person to use that browser does not see your conversations.</li>
          <li>Our staff can see a visitor’s searches and the listings they opened, and how many conversations they had, but not what was said in a conversation until it is joined to an account.</li>
        </ul>
        <h3 id="agencies">What an agency sees when you contact it</h3>
        <p>
          When you send an agency an enquiry or an offer, it receives what you wrote and your contact details. It can
          also see which of <em>its own</em> listings you opened on this website, how long you looked at them, and your
          searches in suburbs where it has a home for sale — including what you did on the same browser before you
          enquired. If the agency has recorded you as the owner of a property, it can see that you looked up that
          address or recent sales in its suburb, so that it can offer to help. An agency never sees what you did on
          other agencies’ listings, your conversations with the guide, or anything from before you were its contact
          on any other device.
        </p>
        <ul>
          <li>We do this only for people who are already in that agency’s records, and the agency must handle it under the Australian Privacy Principles like any other information about you.</li>
          <li>Ads: if you arrived from an ad, we keep which campaign it was (its name, never an advertising identifier), to know which ads bring people here.</li>
          <li>To stop it, ask us or the agency; we will remove the link between your browsing and that agency’s record of you.</li>
          <li>Ad audiences: only if you agree to it, an agency can match you with its own Facebook, Instagram or Google ads. Your email and phone leave as one-way hashes (SHA-256), never in readable form and never with your name or messages, to Meta or Google, which may process them outside Australia. Withdraw any time through the agency; what Meta or Google already received is then theirs to delete under their own policies.</li>
        </ul>
        <h3 id="social">If you message an agency’s Facebook Page or Instagram account</h3>
        <p>
          An agency can connect its own Facebook Page and Instagram account. Then the messages and comments you send
          that Page or account reach the agency here too, with the name Facebook or Instagram shows, and our AI labels
          each one as about selling, buying, renting or something else, so the right person sees it. We never read
          your own profile, your posts or anything you did not send the agency. To have these messages removed, ask
          the agency or write to us; an agency that disconnects its Page removes them from our service.
        </p>
        <h3>If you work for an agency that uses our software</h3>
        <ul>
          <li>Your name, email address, role and the agency you belong to.</li>
          <li>The records you and your agency keep in it: listings, contacts, notes, enquiries, emails, appointments and dashboards.</li>
          <li>Accounts you choose to connect, such as Google Calendar, Gmail or Zoom (see “Connected accounts” below).</li>
        </ul>
        <h3>Information about people in an agency’s records</h3>
        <p>
          Agencies store details of their clients and enquirers (for example a name, email address,
          phone number and the history of their dealings with the agency). For that information the
          agency decides why it is collected and how it is used, and we process it on the agency’s
          behalf. If you are in an agency’s records, you can also contact that agency directly.
        </p>

        <h2>How we use it</h2>
        <ul>
          <li>To provide the service: show listings, pass your enquiry to the agency it is about, send the emails and alerts you asked for, and run the agency tools.</li>
          <li>To keep it secure: authenticate you, prevent fraud and abuse, and investigate problems.</li>
          <li>To contact you about your account or the service.</li>
          <li>Marketing emails are sent only with consent and always include a working unsubscribe link, as the <em>Spam Act 2003</em> requires.</li>
        </ul>
        <p>We do not sell personal information.</p>

        <h2>Artificial intelligence</h2>
        <p>
          Some features use AI models provided by Anthropic: the property guide on the website, and an
          assistant and writing tools inside the agency software. The text you type into those features,
          and the records needed to answer it, are sent to the model provider to produce a response.
          Prices, medians and other figures we show come from our database, not from the model.
          AI-written listing copy is always a draft that a person at the agency must review before it is
          published. Our model provider does not use this data to train its models under the commercial
          terms we use.
        </p>

        {/*
          TODO: Lawyer Review Required before Production.
          Draft for APP 1.7–1.9 (Privacy Act, automated decisions, in force 10 December 2026), written 2026-12-08 from
          what the code does: GUIDE_FREE_QUESTIONS (core/activity/site-visitor.ts), checkAiBudget, search-listings,
          discovery/match.ts, profile/derive.ts, automation/, schedules/, contacts/signals.ts (ADR 0083 §8),
          leads/understand.ts (ADR 0078).
          For the lawyer: (1) which of these, if any, "significantly affect the rights or interests" of a person;
          (2) ADR 0083's open item, not covered here: Listing activity shows agencies signed-in viewers by name and email.
          Keep this list true to the code: a new automatic decision about a person belongs here.
        */}
        <h2>Automated decisions</h2>
        <p>
          Some things on our service are decided by our software on its own, without a person checking each
          one. This section says which they are, and what personal information they use.
        </p>
        <h3>Decided by our software alone</h3>
        <ul>
          <li>
            <strong>How many questions you can ask the property guide without an account.</strong> After five
            questions on a browser, we ask you to create a free account or sign in. This uses the visitor number in
            your browser’s cookie and the number of questions it has asked.
          </li>
          <li>
            <strong>Limits that keep the service working.</strong> The property guide and other AI features can be
            paused for a while when too many requests come from one connection, account or agency, or when a daily
            spending limit is reached. This uses your account or visitor number, a one-way scrambled form of your IP
            address, and how much you have used.
          </li>
          <li>
            <strong>Which homes you are shown, and in what order.</strong> Search results, the homes the property
            guide lists and the homes suggested to you are chosen and ordered by fixed rules. This uses the filters
            and words you give, and for suggestions, the suburbs, budget, bedrooms and kinds of home taken from your
            saved searches, your conversations with the guide, your shortlist and the homes you follow. You can see and
            change what was taken in your account.
          </li>
          <li>
            <strong>Alerts and automations you set up.</strong> Which new listings are emailed to you, and when, are
            decided by matching listings against the saved search you created. An automation you created can tell you
            when a home you follow changes, and add it to or remove it from your own shortlist; each action is listed
            with Undo. This uses your saved searches, your rules, your shortlist and your email address.
          </li>
        </ul>
        <h3>Where our software helps an agency</h3>
        <ul>
          <li>
            If you are in an agency’s records, its software marks you as hot, warm or quiet and suggests what the
            agent could do next, by fixed rules over your enquiries and messages to that agency and the views and saves
            of its listings. The reason is always shown to the agent, who decides what to do.
          </li>
          <li>
            If an agency turns it on, an AI model reads each enquiry you send it and notes what kind of enquiry it is,
            how urgent it seems, a short summary and what you are looking for, in your own words. A person at the
            agency reads it, and it changes your details in the agency’s records only if they approve.
          </li>
        </ul>
        <h3>What our software does not decide</h3>
        <p>
          It does not decide whether an agency answers your enquiry or accepts your offer or application, and it
          does not assess your finances, credit or eligibility to buy or rent. People at the agency, or you, make
          those decisions. The property guide gives information, not advice.
        </p>
        <p>To ask about an automated decision, or to have a person look at one, email {LEGAL.privacyEmail}.</p>

        <h2>Connected accounts (Google and Zoom)</h2>
        <p>
          An agent or agency can choose to connect a Google or Zoom account. We ask only for the
          permissions a feature needs, and we show why on the screen where you connect:
        </p>
        <ul>
          <li><strong>Zoom</strong>: to create, update and delete Zoom meetings for appointments booked in our software, and to read your Zoom user id and email address so we can show which account is connected.</li>
          <li><strong>Google Calendar</strong>: to add, move and remove the events for those appointments on calendars you own.</li>
          <li><strong>Gmail</strong> (send only): to send emails you write in our software from your own address. We do not read your inbox.</li>
        </ul>
        <p>
          Access and refresh tokens for these accounts are encrypted before they are stored, are never
          shown in the browser, and are used only by our servers to perform the action you asked for.
          You can disconnect an account at any time in Settings → Integrations, which deletes the
          stored tokens. If you remove our app from inside your Zoom account, Zoom notifies us and we
          delete the stored Zoom access for that Zoom user straight away. Meeting links already saved
          on appointments stay part of those appointment records, which belong to your agency.
        </p>
        <p>
          Our use of information received from Google APIs adheres to the Google API Services User Data
          Policy, including the Limited Use requirements.
        </p>

        <h2 id="social-posting">Connected social media accounts (Facebook, Instagram, LinkedIn, TikTok)</h2>
        <p>
          An agency can connect its own Facebook Pages, Instagram professional account, LinkedIn Company Pages and
          TikTok account, and an agent can connect their own Facebook Pages, Instagram professional account, LinkedIn
          profile and TikTok account, so that posts they write in our software can be published there. We ask only for
          these permissions:
        </p>
        <ul>
          <li><strong>Facebook</strong>: to list the Pages you manage so you choose which to use, to publish the posts you approve to them, and, for an agency’s own Pages only, to receive the messages and comments people send them (<code>pages_show_list</code>, <code>pages_manage_metadata</code>, <code>pages_read_engagement</code>, <code>pages_messaging</code>, <code>pages_manage_posts</code>).</li>
          <li><strong>Instagram</strong> (signed in with Instagram, no Facebook Page needed): your Instagram username and account id, permission to publish the posts you approve, and, for an agency’s own account only, to receive its direct messages and comments (<code>instagram_business_basic</code>, <code>instagram_business_content_publish</code>, <code>instagram_business_manage_messages</code>, <code>instagram_business_manage_comments</code>).</li>
          <li><strong>LinkedIn Company Pages</strong> (agencies): the Company Pages you are an admin of, so you choose which to use, and permission to publish the posts you approve as that Page (<code>rw_organization_admin</code>, <code>w_organization_social</code>).</li>
          <li><strong>LinkedIn</strong>: your name and LinkedIn member id, to show which account is connected and to post as you; and permission to publish the posts you approve to your own profile (<code>openid</code>, <code>profile</code>, <code>w_member_social</code>).</li>
          <li><strong>TikTok</strong>: your TikTok display name and account id, and permission to publish the videos you approve (<code>user.info.basic</code>, <code>video.publish</code>). Before each TikTok post we ask TikTok which privacy settings your account allows and show your TikTok name.</li>
        </ul>
        <p>
          Nothing is posted automatically. The AI may suggest a caption, but a post is only published when a person
          presses Publish or Schedule, and we keep a record of who did. The photos and videos you upload for a post
          are kept in private storage; Facebook and Instagram fetch them from a link that expires after a day, and we
          send them directly to LinkedIn and TikTok. We do not read your feed, your followers or your private
          messages on any of these services, other than messages people send to an agency’s own Page or Instagram account.
        </p>
        <p>
          Access tokens are encrypted before they are stored, are never shown in the browser, and are used only by
          our servers to publish what you approved. Disconnect an account at any time in Connectors (a single Page under
          Social posts or Social inbox), which deletes the stored tokens. If you remove our app from your Facebook or
          Instagram account, Meta tells us and we delete that connection and the Page access it gave straight away. How to
          ask for deletion is on our <a href="/data-deletion">data deletion page</a>.
        </p>

        <h2>Who we share it with</h2>
        <p>We use these service providers to run the service. Each processes data only to provide its service to us:</p>
        <ul>
          <li>Supabase: database, sign-in and file storage.</li>
          <li>Vercel: website and application hosting.</li>
          <li>Resend: sending and receiving email.</li>
          <li>Anthropic: AI models (see above). If search over notes and emails is turned on for an agency, Voyage AI creates search indexes from that text.</li>
          <li>Google: maps, address lookup and agency reviews, and the Google accounts you connect.</li>
          <li>Zoom: the Zoom account you connect.</li>
          <li>Meta (Facebook, Instagram), LinkedIn and TikTok: the posts you approve, and the accounts you connect.</li>
        </ul>
        <p>
          When you send an enquiry, offer or message, the agency it is addressed to receives it. We may
          also disclose information where the law requires it.
        </p>

        <h2>Where it is stored, and overseas disclosure</h2>
        <p>
          Our main database is hosted in [Sydney, Australia]. Some providers above, including Anthropic,
          Resend, Vercel, Google and Zoom, may process information in the United States and other
          countries. We take reasonable steps, including through our contracts with them, to make sure
          they handle it consistently with the Australian Privacy Principles.
        </p>

        <h2>How long we keep it, and deletion</h2>
        <ul>
          <li>Account information is kept while your account is open. You can ask us to delete your account at any time. Deleting it also deletes the visitor records of the browsers you signed in on.</li>
          <li>Conversations with the AI property guide are deleted 90 days after their last message, signed in or not.</li>
          <li>Searches and listing views are deleted after 13 months. A visitor record that never became an account is deleted 13 months after its last visit.</li>
          <li>Files uploaded for a listing import are deleted 30 days after the import.</li>
          <li>Connected-account tokens are deleted when you disconnect, or when you remove our app from your Zoom or Facebook account.</li>
          <li>Photos and videos uploaded for a social post are deleted when the post is deleted here. A post already published stays on the platform until you delete it there.</li>
          <li>Agency records are kept for as long as the agency uses the service and then deleted or returned as agreed with the agency, unless the law requires us to keep them longer.</li>
        </ul>

        <h2>Downloading agency data</h2>
        <p>
          An agency can download a copy of its own records as spreadsheets, with photos, documents and an
          offline viewer. Who can download what:
        </p>
        <ul>
          <li>The agency’s owner and admins can download the whole agency’s records, including the work of every agent in the agency.</li>
          <li>An agent can download only their own records: their own customers, the listings they are an agent on, and their own work.</li>
        </ul>
        <p>
          Every download first asks for a one-time code sent to the member’s own email address, and is
          recorded in the agency’s activity log. Prepared files are kept on our servers for 24 hours and
          then deleted. A downloaded copy is in the agency’s hands, and the agency is responsible for
          keeping it secure.
        </p>

        <h2>Security</h2>
        <p>
          Information is encrypted in transit. Browsers cannot read our database directly: every request
          goes through our servers, which check who is asking and what they may see. Each agency’s data is
          kept separate from every other agency’s. No system is perfectly secure; if a data breach is
          likely to cause serious harm, we will notify you and the Office of the Australian Information
          Commissioner as the law requires.
        </p>

        <h2>Access, correction and complaints</h2>
        <p>
          You can ask for a copy of the personal information we hold about you, ask us to correct it, or
          ask us to delete it, by emailing {LEGAL.privacyEmail}. We will reply within 30 days. If you are
          not satisfied with our response, you can complain to the Office of the Australian Information
          Commissioner at oaic.gov.au.
        </p>

        <h2>Changes</h2>
        <p>
          We will post any change to this policy on this page with a new effective date, and tell account
          holders by email about significant changes.
        </p>

        <h2>Contact</h2>
        <p>
          {LEGAL.company}
          <br />
          {LEGAL.address}
          <br />
          {LEGAL.privacyEmail}
        </p>
      </article>
    </WebShell>
  );
}
