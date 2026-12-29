# PingAI: Settings and account (Postavke)

A reference for the settings modal ("Postavke"): its four tabs, how one form saves to three backends, what each tab stores, and the account actions on Sigurnost (sessions, deleting the account). Written for someone still learning the codebase.

> **Mental model in one sentence:** Postavke is a URL modal (`?modal=settings/<tab>`) backed by one react-hook-form instance that stays mounted for the whole signed-in session; Profil, Obavijesti and Preference share that form and save in up to three parallel requests, while Sigurnost runs its own immediate actions through better-auth.

Most of the security machinery already has a home in [AUTH.md](AUTH.md): re-authentication, active sign-ins and security emails in [section 8.4](AUTH.md#84-re-authentication-active-sign-ins-and-security-emails), mandatory onboarding in [section 8.2](AUTH.md#82-mandatory-onboarding-after-sign-in), and the account deletion flow in [section 13](AUTH.md#13-gotchas-and-lessons). This doc covers the settings surface and links there for the details.

---

## 1. Quick reference

| Thing            | Value                                                                                                                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| URL              | `?modal=settings/profil\|obavijesti\|preference\|sigurnost` (tab ids are Croatian in every locale; a missing or unknown tab opens `profil`)                                                                 |
| Opened from      | The user menu (`openModalUrl({ name: "settings", tab })`), a long press on a bottom nav item (Preference, see [MOBILE-NAV.md](MOBILE-NAV.md)), and the "notify me" button on coming-soon pages (Obavijesti) |
| Host             | `SettingsModalHost`, mounted for signed-in users, also hosts the onboarding wizard                                                                                                                          |
| Profile API      | `GET` and `PATCH /api/users/me` (Spring)                                                                                                                                                                    |
| Preferences API  | `GET /api/pinned-stores/me`, `PUT /api/pinned-stores/bulk`, `GET /api/pinned-places/me`, `PUT /api/pinned-places/bulk`                                                                                      |
| Language         | better-auth `updateUser({ locale })`, not Spring                                                                                                                                                            |
| Sessions API     | `GET /api/account/sessions`, `DELETE /api/account/sessions/[id]` (Next.js routes)                                                                                                                           |
| Account deletion | better-auth `POST /api/auth/delete-user`, which calls Spring `DELETE /api/users/me` from the server                                                                                                         |
| Draft            | Unsaved edits survive a reload as the `settings` form draft ([STATE-PERSISTENCE.md](STATE-PERSISTENCE.md))                                                                                                  |
| Copy             | `frontend/src/i18n/messages/<locale>/settings.json`                                                                                                                                                         |

---

## 2. How the modal works

```mermaid
flowchart TD
  H[SettingsModalHost: one useForm] --> M[SettingsModal]
  H --> O[OnboardingWizard]
  M --> P[Profil]
  M --> N[Obavijesti]
  M --> R[Preference]
  M --> S[Sigurnost: own credentials form]
  P & N & R -->|one form, id settings-form| SV[useSettingsSave]
  SV -->|PATCH /api/users/me| U[(app_user)]
  SV -->|PUT /api/pinned-stores/bulk| PS[(pinned_store)]
  SV -->|PUT /api/pinned-places/bulk| PP[(pinned_place)]
  S -->|better-auth and /api/account/*| BA[(better-auth tables)]
```

- **The form outlives the dialog.** `SettingsModalHost` (`components/custom/settings/settings-modal-host.tsx`) owns the form and stays mounted while the user is signed in. Closing the dialog does not lose state, so a save can close the modal immediately and still report a failure by reopening it with the errors in place.
- **Defaults come from the user context.** `useSettingsDefaults` builds the baseline from the loaded profile; pinned stores and places come from the user context, falling back to their own queries. The form resets to that baseline once, when it is first ready.
- **What did not load says so.** Until both pin lists are here the form is locked, and when they fail the modal and the setup guide show one line with a retry; the guide cannot be finished before, because finishing saves both whole lists. The pin pickers, the weekly email, the sign-in methods and the active sign-ins each have their own line. When the sign-in methods fail, the credentials form stays hidden, since it would claim that the account has no password. "Sign out everywhere else" stays available without the list ([PWA.md](PWA.md)).
- **Tabs are URL state.** Changing tab swaps the URL (`swapModalUrl`), so back and forward and a shared link work. A horizontal swipe steps one tab, clamped at both ends. `useLastSettingsTarget` remembers the last tab while the dialog animates closed.
- **One footer, two forms.** The Save and Reset buttons drive `settings-form` on the first three tabs and the Sigurnost credentials form on the fourth, through each form's `id`.
- **Dirty markers.** `dirtySections` compares the values with the baseline per section (`SECTION_FIELDS` in `settings-schema.ts`), and each dirty tab gets a small dot with an accessible "unsaved changes" name.
- **Replay the guide.** The modal caption reopens the onboarding wizard in replay mode (`?modal=onboarding&mode=replay`), which shares this form ([AUTH.md](AUTH.md#82-mandatory-onboarding-after-sign-in)).

---

## 3. Profil

| Field                 | Stored where                                                      | Rules                                                                                                                                               |
| --------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Avatar                | A file on the public photo folder, named by `app_user.avatar_key` | Resized in the browser, checked and re-encoded on the server; 256 KB and 512 px at most. See [IMAGE-UPLOADS.md](IMAGE-UPLOADS.md#7-avatars-on-disk) |
| Username              | `app_user.username`, unique                                       | 2 to 40 characters on both sides. A taken name answers 409 `error.user.usernameTaken` with a field error                                            |
| "How did you find us" | `app_user.acquisition_channel`                                    | One `AcquisitionChannel` value; optional                                                                                                            |

The avatar is user-owned after the profile is created: `ensureActiveProfile` never copies the sign-in provider's picture again, so a cleared avatar stays cleared. `PUT /api/users/me/avatar` uploads one, `DELETE /api/users/me/avatar` clears it, and both clear the provider picture too. `PATCH /api/users/me` no longer takes `image`.

---

## 4. Obavijesti

**Obavijesti aplikacije** stands first, in a part of its own that applies at once: the push switch and, while it is on, the hour ([PUSH.md](PUSH.md#3-turning-it-on)). It is hidden in onboarding, which uses this tab too.

The weekly email's switch and day stand beside push and apply at once too, also in the account's setup, which leaves push out ([EMAIL.md](EMAIL.md)). Below them are two switches that wait for "Spremi", each stored on `app_user` as a timestamp of when it was turned on (`newsletter_enabled_at`, `feedback_contact_enabled_at`). The PATCH sends booleans; `UserService.applyToggle` keeps the original time when a switch that is already on is sent as on again, and clears it when sent as off.

| Switch           | State in the UI          | New profile default |
| ---------------- | ------------------------ | ------------------- |
| Newsletter       | Disabled, "USKORO" badge | Off                 |
| Feedback contact | Usable                   | On                  |

Nothing reads the newsletter value yet, because no newsletter exists. `notifications_push_enabled_at` and `notifications_email_enabled_at` are left from an older design, and no screen sets them any more. Sign-up used to turn push and email on for everyone. Because a switch turned on for someone is not consent (GDPR Recital 32), new accounts start with all three off, and migration V37 cleared them for every existing account, the newsletter included (owner, 2026-12-23, #942 price alerts plan).

---

## 5. Preference: pinned stores, places, prices without signal and language

- **Pinned stores** (`components/pinned-stores-grid.tsx`): the chains the user shops at. They are stored as chain codes (`storeApiId`) in `pinned_store` through `PUT /api/pinned-stores/bulk`, which replaces the whole list and keeps its order. Pinned stores scope the watchlist's discount maths ([WATCHLIST.md](WATCHLIST.md#5-when-a-rule-fires)), the product page's default chains ([PRODUCTS.md](PRODUCTS.md)) and the shopping list's store grouping ([SHOPPING-LISTS.md](SHOPPING-LISTS.md)).
- **Pinned places** (`components/pinned-places-select.tsx`): towns the user cares about, stored in `pinned_place` through `PUT /api/pinned-places/bulk`. `placeApiId` is a `name|county` key so towns with the same name stay apart, and `placeName` is the part before the `|` (`utils/geo/place-options.ts`). The list keeps the order the towns were picked in, and the first one sets where distances start when location is off ([MAP.md](MAP.md)).
- **Order.** Each saved row stores its index in the request list in `sort_order` (migration V11, #743), and `GET /me` reads `ORDER BY sort_order`, then the key, so the profile shows the list in the order it was saved. The column is not on the wire, since the list order already carries it. Rows from before V11 were numbered by their order on disk, the only trace of the pick order.
- **Limits.** Each pinned store and place field is at most 255 characters, the size of its column; a longer value is a form error. At most 50 stores and 50 places can be pinned (owner decision of 2026-11-11 in #703, limits for long text and pins): `@Size(max = 50)` on both bulk requests, and the same limit in `settingsFormSchema`, which shows its message under the places field. The store grid has no message spot, as there are fewer chains than 50.
- **Prices without signal** (`components/offline-prices-settings.tsx`): shown in the modal only, like the language. The switch and the radius (2, 5 or 10 km) are saved in this device's `pingai_app` storage at once, not with the form, because each phone keeps its own files. Switching off deletes them ([PWA.md](PWA.md#5d-prices-without-signal)).
- **Language** (`components/language-select.tsx`): shown in the modal only (`showLanguage`), not in onboarding. It applies at once, not on Save: `useChangeLocale` replaces the route under the new locale and saves the account language through better-auth's `updateUser({ locale })`, queued in `components/custom/locale/account-locale-save.ts` so saves land in order and never on an account that signed in after the save was queued. The account language picks the language of emails. Details in [I18N.md](I18N.md).

Favourite stores (`/api/favorite-stores`) are a different thing, set on the map, and are not part of this tab ([MAP.md](MAP.md)).

---

## 6. Saving

`useSettingsSave` (`hooks/use-settings-save.ts`) turns one Save press into separate jobs, built in `settings-save-jobs.ts`:

| Job      | Runs when                            | Request                                            |
| -------- | ------------------------------------ | -------------------------------------------------- |
| `user`   | A Profil or Obavijesti field changed | `PATCH /api/users/me` with only the changed fields |
| `avatar` | The avatar was picked or removed     | `PUT` or `DELETE /api/users/me/avatar`             |
| `stores` | Pinned stores changed                | `PUT /api/pinned-stores/bulk`                      |
| `places` | Pinned places changed                | `PUT /api/pinned-places/bulk`                      |

1. The modal closes at once (optimistic close). With nothing dirty, that is the whole save.
2. Without a connection, or when the request gets no answer, the `user`, `stores` and `places` jobs go into the offline queue instead (`sending/save-or-queue.ts`, [PWA.md](PWA.md#6-offline-writes-queue-and-replay)) and count as saved (a session nobody has checked, as when the app opens with no network, is never sent to directly, and its security tab and avatar wait); the notification hour and weekly email day rows do the same. Online they are sent directly, so a refusal such as a taken username still shows on the form, unless an earlier settings change is still waiting, which this one then queues behind. A queued change the server refuses is told once ([PWA.md](PWA.md#6-offline-writes-queue-and-replay)); for a taken username the message's "Popravi" button opens this tab with the typed name. The avatar is never queued: offline its job fails with its own message and the modal reopens.
3. The jobs run in parallel with `Promise.allSettled`, so one failure does not undo the others.
4. **All succeed:** the draft is cleared, the form takes the saved values as its new baseline, and a toast confirms.
5. **Some fail:** `settings-save-recovery.ts` re-baselines only the sections that saved, reopens the modal on the first failed tab, and puts the server's problem response on the form (field errors where it has them, otherwise a per-job message).
6. The profile response carries no pinned stores or places, so `saveUser` merges it into the user context instead of replacing it; otherwise it would wipe the pins the parallel jobs just saved.

Onboarding uses the same jobs, with one difference: it always runs the `user` job, to stamp `onboardingOutcome: "completed"` in the same PATCH as the profile fields, so a second PATCH can never land after the pins and undo them.

---

## 7. Sigurnost

The fourth tab (`tabs/security-tab.tsx`) is not part of the settings form. Its state lives in `useSecuritySettings`, loaded only while that tab is open, and is shared through `SecurityProvider`.

| Section           | Component                                   | What it does                                                                                                                                                              |
| ----------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Credentials       | `security/components/credentials-form.tsx`  | Change the email, change the password, or set a first password on a social-only account. The email is locked for social-only accounts and for accounts without a password |
| Linked accounts   | `security/components/linked-accounts.tsx`   | Link or unlink Google (and Facebook when enabled); unlinking asks for a fresh proof                                                                                       |
| Password recovery | `security/components/password-recovery.tsx` | The "check your inbox" notice after a reset email was requested from this tab (`use-password-recovery.ts`, better-auth `requestPasswordReset`)                            |
| Active sign-ins   | `security/sessions/active-sessions.tsx`     | Lists devices by country and browser, signs one out, or signs out all others                                                                                              |
| Delete account    | `security/components/account-actions.tsx`   | See [Section 8](#8-deleting-the-account)                                                                                                                                  |

Sensitive actions ask for a fresh proof (current password or an emailed code) through `ReauthDialog` and `useReauth`. The rules for which action needs what, the session list's data and its limits are in [AUTH.md section 8.4](AUTH.md#84-re-authentication-active-sign-ins-and-security-emails); hourly session cleanup is in [section 8.5](AUTH.md#85-session-retention-and-the-stored-address).

---

## 8. Deleting the account

```mermaid
sequenceDiagram
  participant U as User
  participant B as Browser (account-actions.tsx)
  participant A as better-auth (Next.js)
  participant S as Spring
  U->>B: Delete account
  B->>U: ReauthDialog (password or emailed code)
  B->>A: POST /api/auth/delete-user with the proof
  A->>A: Check the proof, run beforeDelete
  A->>S: DELETE /api/users/me (60 second erasure JWT)
  S->>S: Anonymise profile, erase cards, stores, links and contact names, write tombstone
  S-->>A: 2xx
  A->>A: Delete the identity and every session
  A-->>B: OK
  B->>B: logout(), go to /, toast
```

- The button stays disabled until the sign-in methods have loaded, because they decide whether the proof is a password or a code.
- The dialog always asks for a proof, even inside the 15 minute fresh window, because the proof travels inside the delete request.
- If Spring refuses or times out, better-auth aborts and the identity stays whole, so the user can retry.
- The last live admin cannot delete their account. The dialog says so and asks them to give someone else admin rights first; this refusal is not reported to Sentry. Any other refusal shows the generic error and is reported.

**What is erased and what stays** (`UserService.deleteAccount`), as the owner decided on 2026-11-11 in #202 and #641: lists, watchlist rules, pins, contact message text and the hidden profile row stay, share links go off and contact names and emails go. The delete dialog, the data deletion page and the privacy policy say the same. It anonymises the profile, then publishes `AccountErased`; each feature that holds personal data has a listener that erases its own rows inside the same transaction, in a fixed `@Order`. A listener that throws rolls the whole erasure back (`AccountErasureRollbackTest`), so the user can retry. A new feature with personal data adds its own listener.

| Data                                                           | What happens                                                                                                                                                                                                                                 |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| better-auth identity, sessions, linked accounts                | Deleted by better-auth after Spring commits                                                                                                                                                                                                  |
| `app_user` username and avatar                                 | Nulled, avatar files queued for deletion; the row is soft deleted                                                                                                                                                                            |
| Digital cards and their photos                                 | Hard deleted, photos queued for deletion ([DIGITAL-CARDS.md](DIGITAL-CARDS.md))                                                                                                                                                              |
| Favourite stores                                               | Deleted                                                                                                                                                                                                                                      |
| Product photos (`ProductImageErasure`)                         | Unconfirmed ones and ones an admin hid deleted with their files; confirmed ones kept without `contributor_id` or their private original; the user's confirmations and reports unlinked ([PRODUCT-IMAGES.md](PRODUCT-IMAGES.md))              |
| Custom store names typed on cards                              | Their usage rows are deleted and the shared counts drop (`StoreNameService.forgetUser`)                                                                                                                                                      |
| `erasure_ledger`                                               | A tombstone with the user id, time and scope `account`; the backup sidecar turns it into a marker, so a restore erases the account again ([BACKUPS.md](BACKUPS.md#erasure-replay))                                                           |
| `admin_audit`                                                  | When an admin deleted, promoted or demoted the account: the ids, action and time are kept, so the record of what an admin did survives ([ADMIN.md](ADMIN.md#8-tables-the-dashboard-touches))                                                 |
| Shopping lists                                                 | Kept, attached to the anonymised row, with every share link switched off (`link_access` null, deleted lists too), so a link visitor gets the 404 of an unknown list. Items the user edited in other people's lists keep `updated_by_user_id` |
| Notifications and watch states (`notification`, `watch_state`) | Deleted ([WATCHLIST.md](WATCHLIST.md#7-alerts-found-on-the-server))                                                                                                                                                                          |
| Push devices, sent days, the push switch, hour and choices     | Deleted (`PushErasure`, [PUSH.md](PUSH.md))                                                                                                                                                                                                  |
| Watchlist rules, pinned stores and places                      | Kept, attached to the anonymised row                                                                                                                                                                                                         |
| Notification switch timestamps, acquisition channel            | Kept on the anonymised row                                                                                                                                                                                                                   |
| Contact messages                                               | Text kept; `email` and `full_name` nulled on messages sent signed in and on messages sent signed out from the login address (case-insensitive), deleted ones too. The address is read from better-auth before Next.js deletes the login      |

The failure modes (Spring committed but the identity delete failed, the 410 `account_erased` answer, finishing a half-done deletion) are in [AUTH.md section 13](AUTH.md#13-gotchas-and-lessons). An admin deleting someone runs the same `deleteAccount` ([ADMIN.md](ADMIN.md#4-users-tab)).

---

## 9. What is automatic vs manual

| Task                                          | Automatic or manual | Notes                                                   |
| --------------------------------------------- | ------------------- | ------------------------------------------------------- |
| Keeping unsaved edits across a reload         | Automatic           | Form draft, cleared on a successful save                |
| Retrying a failed section                     | Manual, by the user | The modal reopens on the failed tab with the error      |
| Seeding the account language on first sign-in | Automatic           | Same queue as a manual switch                           |
| Cleaning up expired sessions                  | Automatic           | `SessionRetentionJob`, hourly                           |
| Restoring a deleted account                   | Not possible        | The identity is gone; the anonymised row cannot sign in |
| Exporting a user's data                       | Not built           | No export endpoint or button exists                     |

---

## 10. Key files

| Path                                                                                                                        | Role                                                                             |
| --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `frontend/src/components/custom/settings/settings-modal-host.tsx`                                                           | The long-lived form, avatar state, draft, onboarding host                        |
| `frontend/src/components/custom/settings/settings-save-jobs.ts`, `settings-save-recovery.ts`, `hooks/use-settings-save*.ts` | Building, running and recovering saves                                           |
| `frontend/src/components/custom/settings/onboarding/`                                                                       | The onboarding wizard ([AUTH.md](AUTH.md#82-mandatory-onboarding-after-sign-in)) |
| `frontend/src/lib/modal/modal-registry.ts`                                                                                  | The settings tab ids                                                             |
| `frontend/src/lib/auth/erasure/erase-backend-account.ts`, `finish-erased-account.ts`                                        | Server side of deletion and its recovery                                         |

---

## 11. Config, env vars and libraries

No settings-specific environment variables. The auth variables the security tab depends on are listed in [AUTH.md section 9](AUTH.md#9-config-env-vars-and-feature-flags).

| Library                      | Version                 | Used for                                         |
| ---------------------------- | ----------------------- | ------------------------------------------------ |
| `react-hook-form`            | `^7.90.0` (lock 7.93.0) | The settings and credentials forms               |
| `zod`, `@hookform/resolvers` | `^4.1.13`, `^7.0.12`    | Form validation                                  |
| `better-auth`                | `1.7.30` (exact pin)    | Credentials, linked accounts, sessions, deletion |
| `bowser`                     | `2.15.1`                | Device names in the sign-ins list                |
| `@tanstack/react-query`      | `^5.108.4`              | Profile and preference queries and mutations     |

---

## 12. Tests

`settings-save-jobs.test.ts` covers building the save jobs. The recovery (`settings-save-recovery.ts`) has no test of its own.

---

## 13. Gotchas and lessons learned

| Gotcha                                                  | Why it bites                                                                         | What to do                                                       |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| **Read form state with `useWatch` and `useFormState`**  | The React Compiler caches reads off the stable `form` object                         | Keep using them; the modal already does                          |
| **Merge, never replace, the user after a profile save** | The PATCH response has no pins, and the pin jobs run in parallel                     | Keep `mergeUser` in `use-settings-save-runners.ts`               |
| **Onboarding must PATCH once**                          | A second user PATCH could land after the pin jobs and undo them                      | Keep the outcome in the same patch                               |
| **The server refuses to un-finish onboarding**          | A late `skipped:<step>` ping could otherwise lock a user back into the required flow | `UserService.updateProfile` ignores a downgrade from `completed` |
| **Tab ids are Croatian everywhere**                     | `?modal=settings/security` opens Profil, not Sigurnost                               | Use `profil`, `obavijesti`, `preference`, `sigurnost`            |
| **Pinned stores are chain codes**                       | Loading names and saving codes once made every save look dirty                       | `useSettingsDefaults` maps to `storeApiId`                       |

---

## 14. Future improvements and TODOs

- [ ] #942 (price alerts reach shoppers while the app is closed): a weekly email the person turns on (#216, email consent and alerts). Until then the email and newsletter switches stay disabled. Drop the unused `notifications_push_enabled_at` with it.
- [ ] #218: a self-service personal data export in settings.
