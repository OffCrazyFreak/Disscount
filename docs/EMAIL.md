# Weekly email

> **Mental model in one sentence:** the backend keeps who wants the weekly email and on which day, anyone holding the link from an email can turn it off without signing in, and an address that Resend gave up on turns it off by itself.

Neither sending nor the switch in settings is built yet (#942, shoppers hear about a price drop only when they open the app). What stands is everything that lets a person stop it, so that no email ever goes out without a working way to end it. Account mail, such as sign-up links and new passwords, is described in [AUTH.md](AUTH.md).

## 1. The switch

`app.alert_settings` holds it beside push's: `email_on`, empty until the person chooses, and `email_day`, 1 for Monday to 7 for Sunday, 6 unless they pick another. Every change writes a row to `app.notification_choice` with the channel `EMAIL` and where it came from: the link in an email or an address that takes no more mail, and once they are built, the card and settings. A signed-in request cannot name the first two.

`app_user.notifications_email_enabled_at` is an older column that nothing reads for this. V37 emptied it for everyone.

## 2. Turning it off from an email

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
- The web app may not write the backend's tables. It signs a 60 second token with the purpose `email-link`, as account deletion does, and that token opens only this one route.
- The token leaves the address before Sentry and Umami start (`link-token-storage.ts`), the page sends no `Referer` (any address with `token` in `next.config.ts`), and the service worker never stores the page.

## 3. When an address takes no more mail

Resend stops sending to an address after a permanent bounce or a spam report, for every key and domain of the team, sign-in mail included. It reports that as `suppression.added` to `POST /api/webhooks/resend`, which checks the signature on the raw body. When an account uses the address, the weekly email is turned off and Sentry gets one warning with the account's id, never the address, because that person can no longer get a password email either. An answer of 500 makes Resend report again later.

`email.bounced` is not used: Resend's page about it says "permanently rejected" and lists temporary bounces too. No table of blocked addresses is kept, because Resend skips them by itself.

## 4. Automatic vs manual

| What                        | Automatic              | Manual                                                                                                      |
| --------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------- |
| Turning off after a bounce  | on production, at once | on dev nothing reports it, because Resend's free plan has one webhook address; tests sign their own reports |
| The webhook                 |                        | add `https://pingai.eu/api/webhooks/resend` in Resend for `suppression.added` only, and set its secret      |
| Letting mail through again  |                        | remove the address from Resend's suppression list; the person turns the weekly email on again themselves    |
| The secret that signs links |                        | `openssl rand -base64 32`, one per environment                                                              |

## 5. Config

| Var                     | Read by | Notes                                                                               |
| ----------------------- | ------- | ----------------------------------------------------------------------------------- |
| `UNSUBSCRIBE_SECRET`    | web app | blank and the links answer 503; a new value breaks the links in emails already sent |
| `RESEND_WEBHOOK_SECRET` | web app | blank and `/api/webhooks/resend` answers 404                                        |

## 6. Key files

| Path                                                                          | Role                                                     |
| ----------------------------------------------------------------------------- | -------------------------------------------------------- |
| `backend/src/main/java/pingai/push/EmailSwitchService.java`                   | the switch, and the record of each change                |
| `frontend/src/lib/weekly-email/`                                              | the signed links, the call to the backend, stopping mail |
| `frontend/src/app/[locale]/unsubscribe/`                                      | the page                                                 |
| `frontend/src/app/api/weekly-email/`, `frontend/src/app/api/webhooks/resend/` | the routes                                               |

## 7. Gotchas

- **A Sentry warning about "takes no more mail" needs a person.** That account cannot reset its password. Remove the address from Resend's list if the bounce was a mistake, or wait for the person to write from another address.
- **Never put another sign-up behind `POST /api/weekly-email/unsubscribe`.** It has no check for cross-site requests on purpose, because mail apps call it.
