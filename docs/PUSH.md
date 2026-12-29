# PingAI: Push notifications

A push notification is the message a phone or computer shows while the app is closed. PingAI sends each person at most one a day, with the price drops on their watchlist and the cards about to expire. The bell in the app holds the same news ([WATCHLIST.md](WATCHLIST.md#7-alerts-found-on-the-server)); push only carries it outside. The design and the owner's decisions are in [#942 (shoppers hear about a price drop only when they open the app)](https://github.com/OffCrazyFreak/Disscount/issues/942).

## 1. How it works

A browser that allows notifications gets an address from its maker (Google, Mozilla, Apple or Microsoft). Whoever knows that address and holds our private key can hand the maker a message, and the maker wakes the device. The message is encrypted with a key only that browser has, so the maker passes on text it cannot read.

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Spring backend
    participant DB as Postgres (app)
    participant W as Price worker
    participant P as Push service (Google, Mozilla, Apple, Microsoft)
    B->>S: PUT /api/push/me/device (address, keys, language)
    S->>DB: push_subscription, tied to the session
    W->>DB: every 10 minutes: whose hour has come, and what is new?
    W->>DB: mark the day as sent
    W->>P: encrypted message
    P->>B: wakes the service worker
    B->>B: show the message; a tap opens the bell
```

1. **Who is due.** The worker looks for people with news who have not had a push today, whose hour has come, and who have at least one saved device. News is a `notification` row that has not ended, belongs to a product still on the watchlist or to a card, was not seen in the bell, was not pushed before, and became news today or yesterday. People are taken in random order, so a few whose devices refuse never hold up the others. Yesterday counts because a drop found in the evening can come after the person's hour. A card that has already expired does not count.
2. **The hour** is 12 unless the person picked another from 8 to 21, always Croatian time. Someone whose first news comes later that day gets it on the next run, until 21:54. An offer whose watch rule or pinned chains changed since it was worked out waits until it is worked out again ([WATCHLIST.md](WATCHLIST.md), "Before delivery"). At 12 the run waits for the prices the chains publish around 11, and stops waiting at 14.
3. **The day is claimed first.** The row in `push_message` and `pushed_on` on the news are written before anything goes out, 50 people at a time. A crash can therefore lose up to 50 people's message for a day, and never sends one twice. Only a try after an outage can (step 6). Each device is read again right before its own send, so turning push off counts at once.
4. **The text** is written in each device's language (`worker/src/push/compose-message.ts`). One product: its name as the title, then the shop, the price and the usual price. Several: the best product "and 3 more", then how many each shop has, at most four shops. Up to three cards add a line each, or a card is the whole message when no price dropped. Prices of an earlier day say which day.
5. **Sending** is encrypted and signed by `web-push` and sent with `fetch`, 20 at a time and 10 seconds each. A phone that stays off for 6 hours gets nothing, and one that was off for a while gets only the newest message.
6. **The answer** decides what happens to the device (section 2). When no device of a person got the message and the push service was only down, busy or too slow, the news is given back and the next run an hour later tries again, until 21:54. After that, news that began that day and is still unseen goes out the next day. A send that timed out may have arrived after all, so in rare cases somebody gets a message twice.
7. **The health check** `pingai-push` goes red when a push service failed and nobody has got a message that day, and stays red until somebody does or the day ends. One phone that cannot be reached is therefore no alarm, and an outage that begins after somebody was reached shows the next day, if it lasts. Push services accept a message for a phone that is off, so that is never the reason.

The message is the JSON format iPhones and Firefox can show without our code ([declarative push](https://webkit.org/blog/16535/meet-declarative-web-push/)). Chrome and the others run the service worker, which shows the same fields. A message that cannot be read still shows "PingAI", because browsers withdraw the permission from a site whose pushes show nothing.

A tap brings an open page forward and tells it to open the bell (`push-opened`), or opens the app at `/?bell=push`. The bell does both itself (`use-open-bell-from-push.ts`), because it mounts only once the person is known; anything earlier would ask a bell that is not there yet. The service worker opens only addresses of its own site.

## 2. Devices, and when they go

Push is one switch per account: on anywhere is on for the account, off anywhere is off everywhere (owner, 2026-12-24). Each browser still has to be allowed once by the person, so devices are saved one by one, at most 10 per person; an eleventh replaces the oldest.

A device belongs to the session that saved it. The backend knows the session from the `sid` claim in its token ([AUTH.md](AUTH.md)).

| What happened                                                                       | What happens to the device                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Push turned off in the app                                                          | Every device of the person is deleted at once                                                                                                                                                                                                                                                                                                         |
| Signed out, or the session was revoked                                              | Deleted by `PushDeviceCleanup` within 5 minutes; `DELETE /api/push/me/device` does it at once                                                                                                                                                                                                                                                         |
| "Sign out other devices"                                                            | Every other device is deleted at once, also those whose session had expired                                                                                                                                                                                                                                                                           |
| New password                                                                        | Deleted by `PushDeviceCleanup` within 5 minutes, also devices whose session had expired                                                                                                                                                                                                                                                               |
| Session expired because the person did not visit                                    | Kept until 90 days after the last visit, because push is what brings them back (owner, 2026-12-24)                                                                                                                                                                                                                                                    |
| Someone else signs in on the same browser                                           | The app ends the browser's sign-up at once, so the push service refuses the next send and the row goes; when the new person has push on, saving their browser tries to take the old messages off the screen and deletes the row right away. This also clears your own unread messages when the server has forgotten this browser; the bell keeps them |
| Push service answers 404 or 410                                                     | Deleted; the browser gave the address up                                                                                                                                                                                                                                                                                                              |
| Push service unreachable, answers 500 and up, or the device's key is not a real key | Counted once a day, and tried again every hour when no other device of the person got it; deleted after 5 such days in a row                                                                                                                                                                                                                          |
| Push service answers 429                                                            | Tried again an hour later when no other device of the person got it; it wants fewer messages to that device                                                                                                                                                                                                                                           |
| Any other answer                                                                    | Counted the same way once anyone got a message that day. Before that, a refusal is our mistake, such as a wrong key: no device is blamed, nobody loses their day, sending stops and the health check goes red until it works                                                                                                                          |
| Account deleted                                                                     | Devices, sent days, the switch and the choices are all deleted (`PushErasure`)                                                                                                                                                                                                                                                                        |

## 3. Turning it on

Two questions stand between a person and a push. Ours comes first, because the browser's own can be asked only a few times and a "no" there can be undone only in the browser's settings.

| Where                               | When it shows                                                                                                                                                                                                                                                                             |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The card above the menu             | Once per device, after the first watched product, or on the next visit of someone who already watches one. "Ne sada" is remembered on the device, and the card never comes back. Where the browser has no push or blocks it, the same card offers the weekly email ([EMAIL.md](EMAIL.md)) |
| "Obavijesti aplikacije" in settings | Always, except on a site without keys, and in onboarding, which saves at the end and comes before the first watched product                                                                                                                                                               |
| The same switch in the watch window | While push is off for the account                                                                                                                                                                                                                                                         |

- **The switch is the account's.** On a device that is not allowed yet it shows "on" with a line and a button to allow it there. It applies at once, because a browser asks only right after a tap.
- **The order in `turnOn` matters** (`use-push.ts`): the browser's question first, before anything is awaited, or Safari refuses. Then the sign-up, the save, and one message shown by the app itself, so the person sees that it works.
- **Four answers:** allowed, blocked (says where to undo it, by kind of device), closed without an answer (the card stays), and a failed sign-up (try again).
- **On an iPhone** push works only for an app on the home screen, so in a browser tab the card shows how to add it, and asks again inside the app.
- **Every start and every new session** saves the browser again without a `choice` (`push-sync.tsx`), while the account is on and this browser is allowed. When the account is off, or nobody is signed in, it ends the browser's own sign-up, so nothing an earlier person left can arrive.
- **Signing out** ends the sign-up in the browser itself, which also works offline, and takes away messages still on the screen (`stop-push-here.ts`).
- **A browser the server does not know** signs up anew instead of offering the address it still holds, because the push service may have given that one up, and then push would look on and never arrive.
- **An app kept open since before push** still runs an old service worker that would show nothing. The sign-up asks the worker whether it can show a push and fails when it does not answer, until the person reloads to the new version.
- **Counted in Umami** by kind of device only, with the page left out because its address can name a product (`lib/analytics/count-event.ts`): `push-asked`, `push-turned-on`, `push-turned-off`, `push-opened`. The bell counts the same way: `bell-opened`, `bell-shop-tapped`, and `bell-list-made` for a shopping list made after a shop was tapped.

When a text the person agrees to changes, change `PUSH_TEXT_VERSION` in `use-push.ts`; the record of choices keeps it.

## 4. Tables and API

Migrations `V44__push_notifications.sql`, `V45__push_choice_in_the_watch_window.sql` and `V49__push_tried_again.sql`, schema `app`.

| Table                 | One row per          | Holds                                                                                                                                                                                   |
| --------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `push_subscription`   | browser              | the address, its two keys, the session, the language, last visit, failures                                                                                                              |
| `push_message`        | person and day       | when the day was claimed, how many tries reached a device and how many did not, which devices failed, and whether it waits for another try; deleted after 90 days                       |
| `alert_settings`      | person               | `push_on` (empty until they choose) and `push_hour`; the weekly email's are in [EMAIL.md](EMAIL.md)                                                                                     |
| `notification_choice` | change of the switch | when, on or off, which text was on screen, in which language, from the card, settings or the watch window; the backend cannot edit it; it also holds the choices about the weekly email |

All endpoints are under `/api/push/me` and act on the signed-in person.

| Endpoint                | What it does                                                                                                                       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `GET`                   | the public key, whether push is on, whether this browser is saved, the hour, the day of the last message                           |
| `PUT /device`           | saves this browser; with a `choice` it also turns push on, without one it does nothing while push is off, so it cannot undo an off |
| `DELETE /device`        | forgets this browser; the switch stays                                                                                             |
| `DELETE /other-devices` | forgets every other browser                                                                                                        |
| `POST /off`             | turns push off and forgets every browser                                                                                           |
| `PUT /hour`             | sets the hour, 8 to 21                                                                                                             |

## 5. Automatic vs manual

| What                       | Automatic                                                                                                     | Manual                                                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Sending                    | every 10 minutes from 8:04 to 21:54 (`worker/crontab`), four minutes after the alerts job, under its own lock |                                                                                                                             |
| Removing dead devices      | the worker after each send, the backend every 5 minutes                                                       |                                                                                                                             |
| Turning it on for a server |                                                                                                               | make a key pair, set the three variables, run `db/database-roles.sql` once after the migration                              |
| Noticing a failure         | healthchecks.io check `pingai-push`                                                                           | the first ping makes it with a period of one day; give it the schedule of the crontab, Zagreb time, so silence shows sooner |

The check fails when push services refused messages before anyone got one that day, or when sending failed and nobody got one since. A phone that is off or gave its address up is no alarm.

## 6. Key files

| Path                                                             | Role                                                                                                                                |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/main/java/pingai/push/`                             | devices, the switch, the hour, the choices and the cleanup                                                                          |
| `backend/src/main/java/pingai/push/PushServiceAddress.java`      | the push services an address may belong to                                                                                          |
| `worker/src/push/`                                               | who is due, the text, the sending and the outcomes                                                                                  |
| `worker/src/push/push-texts.ts`                                  | the five languages; the worker has no message catalog of its own                                                                    |
| `frontend/src/lib/push/`, `frontend/src/components/custom/push/` | the sign-up, the card, the switch, showing a message and opening the bell; `frontend/src/app/sw.ts` holds the service worker's side |
| `frontend/public/brand/icons/badge-96.png`                       | the white cart in Android's status bar ([BRAND.md](BRAND.md))                                                                       |

## 7. Config

| Var                 | Read by         | Notes                                                                                        |
| ------------------- | --------------- | -------------------------------------------------------------------------------------------- |
| `VAPID_PUBLIC_KEY`  | backend, worker | the browser signs up with it; blank on the backend and the app offers no push                |
| `VAPID_PRIVATE_KEY` | worker          | signs every message                                                                          |
| `VAPID_SUBJECT`     | worker          | the site's `https` address; push services see it as the sender, and a tap opens this address |

VAPID is the standard by which a server proves to a push service who it is. Make a pair with `pnpm exec web-push generate-vapid-keys` in `worker/`, a different one for each environment. All three blank turns sending off; some but not all, or two that are not a pair, fails every run before anyone's day is claimed.

## 8. Libraries

- `web-push` (worker): encrypts the message and signs the request. The request itself goes out with `fetch`, because the library has no limit on the total time of one send.

## 9. Gotchas

- **Never replace the key pair.** Every saved device is tied to the public key it signed up with, so a new pair silently ends push for everyone until each person's browser signs up again. Keep the private key where the other production secrets are.
- **The address is a request our server makes to a place a browser named.** `PushServiceAddress` lets through only the known push services, without a port or login, and the worker follows no redirect, so nobody can point the sender at another server. A new browser with its own push service has to be added there.
- **The start-up check carries two duties** (`push-sync.tsx`): a new password or a confirmed one replaces the session, so the browser has to be saved again, and a browser whose person has push off must lose the sign-up an earlier person left.
- **`docker-compose.prod.yml` has no push settings**, because it has no price worker to send anything.
- **Run `db/database-roles.sql` right after the migration.** Until then the cleanup and the sender may not read their tables, and the backend can still edit `notification_choice`.
- **A `choice` belongs only to a tap.** The app may save a browser again by itself, for example after a new password; it must leave `choice` out, or it would record a yes nobody gave.
- **`push_subscription.session_id` has no foreign key.** Flyway makes this table and drizzle the sessions, and neither may need the other to run first. The cleanup compares the two instead.
- **An expired session and a signed-out one both leave no row.** Better Auth deletes an expired session as soon as its browser comes back, and `SessionRetentionJob` deletes the rest. The cleanup therefore copies each session's end into `session_expires_at` while the session runs, and a session that has been missing for over 10 minutes after that time counts as expired. Within those minutes it counts as signed out, because nobody can tell the two apart.
- **The dev server has no service worker** ([PWA.md](PWA.md)), so receiving can be tried only on a production build.

The tests run the sender against a real Postgres with a fake push service, and the device endpoints and cleanup against the real migrations. No test reaches a real push service or shows a message on a phone.

## 10. Future improvements & TODOs

- [ ] [#942](https://github.com/OffCrazyFreak/Disscount/issues/942) (shoppers hear about a price drop only when they open the app): the weekly email.
- [ ] [#133](https://github.com/OffCrazyFreak/Disscount/issues/133) (app icon badge): a count on the app's icon.
- iPhones and iPads deliver push only to the app on the home screen. A tap there can bring an app that is still in memory forward without telling it ([WebKit bug 268797](https://bugs.webkit.org/show_bug.cgi?id=268797), open on 2026-12-09), so `use-open-bell-after-lost-tap.ts` works it out: the app came forward, the day's message (`lastSentOn`, also its tag) is gone from the phone's list, and the bell has something new. It opens once per message, and a message found gone with nothing new counts as read. The app cannot tell a tap from a swipe, and it knows only that some browser of the person got the message, so the bell also opens after a swipe, or on an iPhone that never got that message (owner, 2026-12-24: open it by itself). Remove the file when the bug is fixed.
