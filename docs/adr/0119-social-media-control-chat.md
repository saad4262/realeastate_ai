# ADR 0119 — Social Media Control: a skill chat that asks, then schedules a post on one approval

**Status:** ACCEPTED, 2026-12-16 (the user: a skill "Social Media Control", a separate agent that asks which listing,
which photos or video, which platforms and when — "kal subah 7 am" — and does it all; Overview may hand over to it).
Builds on ADR 0088 (one chat per skill), ADR 0117/0118 (posts, accounts). Migration 0121.

## Decision
1. **A platform skill `social_media`** ("Social Media Control", Communication, needs approval) and **a chat scope
   `social`** ("Social Media Control" assistant). Overview's AI Assistant hands a posting request over with `open_chat`,
   as it does for every skill chat; it gets no posting tool itself (ADR 0088 §4: an action tool lives in one chat).
2. **Two tools, only in that chat.** `social_post_options` (read): the accounts this person may post to — from
   `listPostingAccounts`, so an agent sees only their own and an owner/admin the agency's and their own — and, for a
   listing, its photos by number. `schedule_social_post` (a card): caption, listing, listing photos by number, files
   uploaded in the chat, accounts, and a date/time on the person's clock (none = now).
3. **One approval publishes or schedules** (CLAUDE.md #7: a person approves what the AI wrote). Approve runs
   `saveSocialDraft` then `publishSocialPost` as that person: every permission, account and platform rule is asked
   again, `approved_by/at` is set, and the minute tick posts it. It can be cancelled on Social posts until it starts.
4. **Media is fixed when the card is made** (network before any transaction): listing photos are copied into the
   private `social-media` bucket (JPEG only — Instagram takes nothing else), uploads are checked (HEAD + sniff), and
   the card carries the result.
5. **A paperclip in this chat only** uploads photos (sent as JPEG) or a video to the same bucket as the composer and
   types `[photo: <key>]` into the message; the tool accepts only this agency's keys.

## Not built
TikTok from the chat (its rules want its own choices on its own screen: the composer does it); photo previews on the
card; deleting copies of a card never approved (`shortcut:` in code); the Overview assistant posting by itself.
