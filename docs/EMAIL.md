# Weekly email

> **Mental model in one sentence:** once a week, on the day a person picked, the price worker hands the news they have not seen to the web app, which finds their address and sends it, and anyone holding the link from an email can end it without signing in.

Account mail, such as sign-up links and new passwords, is described in [AUTH.md](AUTH.md), and push in [PUSH.md](PUSH.md).

## 1. Who gets one and when

- Off until the person turns it on, in settings, in the account's setup, or on the bell's card. The card offers it only where the browser has no push or blocks it, so nobody is asked about two things (owner, 2026-12-24).
- On their day from 9:00 to 21:00 Croatian time, Saturday unless they picked another (owner, 2026-12-23).
- It holds what the bell still shows as new and that became news within 7 days and since the last email: offers that still run on products they still watch, and cards that have not run out. Nothing new, no email.
- An email that did not fit the daily limit goes out on one of the next six days, the longest wait first. A day that had no news is not made up for, or an email would come on any day.
- Turning it on, or changing the day, after this week's day has passed waits for the next one (`email_since`).
- It waits for the day's prices, until noon at the latest, so an offer that ended overnight is not in it.
- News at or after 21:00 on their day waits for the next week, and two emails never come within four days: after a late one or a new day, the next waits until the fourth day.
- News in an email still counts as new in the bell and may still come as a push.

**Deployment and rollback.** Apply V58 before the weekly worker starts. Once a delayed delivery records a cutoff earlier than its claim, use a rollback build that reads `news_until`. The Rollback workflow moves the worker tag too. If an older app build is needed, revert the app change on the current branch and deploy that build with the cutoff-aware worker. A worker from before V58 would skip evening news included in neither email. On a first deployment with no weekly worker to restore, leave weekly delivery off until a compatible build is available.

## 2. How one goes out

```mermaid
flowchart LR
    Job["worker, every 10 minutes"] -->|"1. claims the week"| DB[("app.email_message")]
    Job -->|"2. id and news"| Route["POST /api/internal/weekly-email"]
    Route -->|"3. address, language, photos"| Send["Resend"]
    Route -->|"4. outcome"| Job
```

The worker reads the news and never an address; the web app knows addresses and may not read the news. So the worker sends the news along, one person at a time.

After rendering and reserving capacity, the sender checks the verified address again and asks the backend for the active account's current email choice without caching it. A changed address or withdrawn choice skips the email. A failed check releases the capacity this try reserved and ends the run, so the worker retries later. A watch changed after the claim is not checked again: that window is the few seconds it takes to prepare the email, as is anything changed once the provider has the message.

The week is claimed before anything goes out, so a crash loses an email and never doubles one. When the worker cannot tell whether an email went out, it hands the same one over again after 10 and then 60 seconds. Resend takes one email per person and week for 24 hours ([idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys)), and the sender checks consent again on each try. A person and week hold one send-limit slot however often they are tried, so a retry is not blocked by it or counted twice, and an unclear try stays counted. A retry can land a minute or so after 21:00. Only "sent" or "skipped" settles it; anything else leaves the week taken, so a web app that stays away longer than that costs one person that week's email. What the worker does next depends on the answer:

| Answer                              | Meaning                                                             | The person's week          | The run      |
| ----------------------------------- | ------------------------------------------------------------------- | -------------------------- | ------------ |
| `sent`                              | Resend took it                                                      | done                       | goes on      |
| `skipped`                           | no such account, no confirmed address, or Resend refuses this email | done                       | goes on      |
| `later`                             | this one cannot go now                                              | given back                 | goes on      |
| `full`                              | the day's or the month's limit is reached                           | given back                 | ends         |
| `failed`                            | the web app could not read or make this one                         | given back                 | goes on, red |
| `refused`, 401, 404                 | a setting of ours is wrong, or the last check could not be made     | given back                 | ends, red    |
| nobody answered (deploy)            | nothing was sent                                                    | given back                 | ends         |
| 5xx, a timeout, a broken connection | it may have gone out                                                | done, after two more tries | ends, red    |

They stop once 40 emails of any kind went out in the last 24 hours, which leaves at least 60 of Resend's 100 a day for account mail (owner, 2026-12-23): sign-in links stop at 80, and the last 20 are for security notices.

The route is on the public web app, so it answers 404 without `INTERNAL_API_SECRET` and to everything that came through Cloudflare. Sentry never gets its body, which holds card names.

## 3. The email

Weekly messages set `Reply-To` to the published contact address (`CONTACT_EMAIL`). Replies reach the existing forwarding rule even though the sending subdomain has no inbox. Account emails keep their existing reply behavior.

`weekly-email-copy.ts` turns the news into texts, `emails/components/weekly-email.tsx` draws it.

Every email, account mail included, has the same frame (`email-layout.tsx`): a green header with the logo and the heading, white rounded cards (`email-card.tsx`), a full-width green button (`email-button.tsx`) and a grey footer. The owner chose it from three drawings on 2026-12-24 ("B: app cards", "everything should be consistent"), and lets mail apps recolour it in dark mode. What mail apps cannot do decided the rest: Gmail shows no web font, so the wordmark is a picture (`public/email/logo-white.png`) whose alt text looks like it; Outlook on Windows draws square corners and no shadow, and ignores margins and block links, so space is padding and the button's cell is green too.

- Shops as in the bell, at most 20 rows, then "i još N u aplikaciji": Gmail cuts an email at about 102 KB and would hide the unsubscribe link. Twenty rows take about 43 KB.
- The subject names the product with the biggest saving. Prices say "od" where a chain's stores differ, as in the bell. The usual price is struck through with the saving beside it, and the plain text version says "obično" instead (`isText`).
- Photos are the 256 px files shown at 54 px, only those somebody confirmed, and a grey square otherwise. Outlook on Windows cannot draw WebP, so a comment only it understands hides them there. A photo from Open Food Facts brings a credit line, which its licence asks for.
- The plain text version keeps a product and its price on one line, so it is made here and not by Resend.
- See it with `pnpm email` in `frontend/`.

## 4. Turning it off from an email

```mermaid
flowchart LR
    Link["Link in the email"] --> Page["/unsubscribe"]
    Button["The mail app's own button"] --> Route
    Page -->|"press the button"| Route["POST /api/weekly-email/unsubscribe"]
    Route -->|"token for this one purpose"| Backend["PUT /api/email/link/switch"]
```

- The link holds `v1.<account id>.<signature>`: no address and no end, because people unsubscribe from old emails too. `UNSUBSCRIBE_SECRET` signs it.
- Opening the page changes nothing, because mail scanners open links by themselves. The button does, and so does the mail app's own button ([RFC 8058](https://www.rfc-editor.org/rfc/rfc8058.txt)), which sends no cookie and follows no redirect.
- After turning it off, the page offers to turn it on again (owner, 2026-12-24). That takes a second token, which lasts 30 minutes and is given only when this press changed the switch, so a forwarded email can never turn on a weekly email that was off before.
- The web app may not write the backend's tables. It signs a 60 second token with the purpose `email-link`, as account deletion does, and that token opens only the routes under `/api/email/link/`: the switch and the last check before a send.
- The token leaves the address before Sentry and Umami start (`link-token-storage.ts`), the page sends no `Referer` (any address with `token` in `next.config.ts`), and the service worker never stores the page.

## 5. When an address takes no more mail

Resend stops sending to an address after a permanent bounce or a spam report, for every key and domain of the team, sign-in mail included. It reports that as `suppression.added` to `POST /api/webhooks/resend`, which checks the signature on the raw body. When an account uses the address, the weekly email is turned off and Sentry gets one warning with the account's id, never the address, because that person can no longer get a password email either. An answer of 500 makes Resend report again later.

`email.bounced` is not used: Resend's page about it says "permanently rejected" and lists temporary bounces too. No table of blocked addresses is kept, because Resend skips them by itself.

## 6. Data

| Table                     | Key             | Holds                                                                                                                                                       |
| ------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app.alert_settings`      | person          | `email_on` (empty until they choose), `email_day` (1 for Monday to 7 for Sunday), `email_since`, beside push's switch and hour                              |
| `app.email_message`       | person and week | week, claim time and exclusive news cutoff (earlier of claim or 21:00 Zagreb on the scheduled day). Older rows use claim time. Deleted after 90 days        |
| `app.notification_choice` | change          | every change with the channel `EMAIL`: when, which text was on screen, and from where; a signed-in request cannot name the link or the bounce as its source |

`app_user.notifications_email_enabled_at` is an older column that nothing reads for this. V37 emptied it for everyone.

## 7. Automatic vs manual

| What                       | Automatic                                                                  | Manual                                                                                                      |
| -------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Sending                    | every 10 minutes from 9:08 to 20:58 (`worker/crontab`), under its own lock |                                                                                                             |
| Turning it on for a server |                                                                            | set the variables of section 8, then run `db/database-roles.sql` once after the migration                   |
| Noticing a failure         | healthchecks.io check `pingai-weekly-email`                                | the first ping makes it with a period of one day; give it the schedule of the crontab, Zagreb time          |
| Turning off after a bounce | on production, at once                                                     | on dev nothing reports it, because Resend's free plan has one webhook address; tests sign their own reports |
| The webhook                |                                                                            | add `https://pingai.eu/api/webhooks/resend` in Resend for `suppression.added` only, and set its secret      |
| Letting mail through again |                                                                            | remove the address from Resend's suppression list; the person turns the weekly email on again themselves    |

## 8. Config

| Var                     | Read by         | Notes                                                                                           |
| ----------------------- | --------------- | ----------------------------------------------------------------------------------------------- |
| `INTERNAL_API_SECRET`   | web app, worker | the same on both; blank and nothing is sent. `openssl rand -base64 32`                          |
| `RESEND_NEWS_API_KEY`   | web app         | a key that may only send, and only from the domain below                                        |
| `NEWS_EMAIL_FROM`       | web app         | the sender, apart from account mail's, so complaints about one never hurt the other             |
| `UNSUBSCRIBE_SECRET`    | web app         | signs the links; blank and they answer 503. A new value breaks the links in emails already sent |
| `RESEND_WEBHOOK_SECRET` | web app         | optional; blank and `/api/webhooks/resend` answers 404                                          |

## 9. Key files

| Path                                                                                                                    | Role                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `worker/src/weekly-email/`                                                                                              | who is due, the claim, the call to the web app                                             |
| `contracts/weekly-email.json`                                                                                           | an example of the call that tests on both sides check                                      |
| `frontend/src/lib/weekly-email/`                                                                                        | the signed links and the switch in the browser; `sending/` holds the texts and the sending |
| `frontend/src/emails/components/email-{layout,card,button}.tsx`                                                         | the frame of every email, account mail included                                            |
| `frontend/src/emails/components/weekly-email.tsx`                                                                       | the template                                                                               |
| `frontend/src/app/api/internal/weekly-email/`                                                                           | the worker's route                                                                         |
| `frontend/src/app/[locale]/unsubscribe/`, `frontend/src/app/api/weekly-email/`, `frontend/src/app/api/webhooks/resend/` | ending it                                                                                  |
| `backend/src/main/java/pingai/push/email/`                                                                              | the switch, the day and the record of each change                                          |

## 10. Gotchas

- **Production sends none until the price worker runs there**, because the worker finds the news and starts the emails.
- **The switch in settings shows where push is offered** (`VAPID_PUBLIC_KEY` on the backend), because the same worker sends both. Set the variables of section 8 together with push's.
- **A Sentry warning about "takes no more mail" needs a person.** That account cannot reset its password. Remove the address from Resend's list if the bounce was a mistake, or wait for the person to write from another address.
- **Never put another sign-up behind `POST /api/weekly-email/unsubscribe`.** It has no check for cross-site requests on purpose, because mail apps call it.
- **At more than about 280 weekly emails a week** the free plan is too small, and the next one costs 20 dollars a month.

## 11. Future improvements & TODOs

- See real opens of the design in Gmail and Outlook on a phone in dark mode, and whether the signature covers the unsubscribe headers ("Show original" in Gmail), on the first real email (#942, shoppers hear about a price drop only when they open the app).
- Drop `app_user.notifications_email_enabled_at` (#942, shoppers hear about a price drop only when they open the app).
