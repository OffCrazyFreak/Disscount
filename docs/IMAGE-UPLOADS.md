# PingAI: Image Uploads

How every photo a user or admin uploads is shrunk, cleaned and checked, in the browser and again on the server.

## 1. Quick reference

| Question                                   | Answer                                                                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Which uploads exist?                       | The profile avatar, wallet card photos (front, back, icon) and product photos. The scanner's "pick an image" never leaves the device |
| Is every upload compressed in the browser? | Yes, all three go through `utils/browser/image.ts`                                                                                   |
| Is location (GPS) and other EXIF removed?  | Yes, twice: the browser re-encodes from a canvas, and the server rewrites the bytes again                                            |
| Are phone photos upright?                  | Yes, decoding applies the EXIF rotation before the metadata is dropped                                                               |
| Which formats reach the server?            | WebP or JPEG, and the server stores every one as JPEG. Never PNG, SVG or HEIC                                                        |
| Does it need a library?                    | The browser uses `createImageBitmap` and a canvas; the server uses ImageIO for JPEG and `webp-imageio` (libwebp) to decode WebP      |

## 2. The shared browser pipeline

`frontend/src/utils/browser/image.ts` holds the steps every upload shares:

- `decode(file)` calls `createImageBitmap(file, { imageOrientation: "from-image" })`, so a sideways phone photo is turned upright. A file the browser cannot decode throws `ImageProcessingError("cannotOpen")`.
- `scaled(bitmap, longEdge)` fits the long edge, never upscaling. `centerCropped(bitmap, size)` takes the centred square. Both draw with high quality smoothing, which matters when a 4000 px photo becomes 256 px.
- `encodeWebpOrJpeg(canvas, quality)` asks for WebP and falls back to JPEG when the browser hands back anything else (Safari, see [§6](#6-gotchas)). `encodeJpeg(canvas, quality)` paints white behind transparency first, since JPEG has no alpha.
- `firstWithinLimit(attempts, encode, limit)` tries smaller sizes or lower quality in order until a blob fits under the server limit.

Re-encoding from a canvas is what strips metadata: the canvas holds pixels only, so EXIF, GPS, XMP and embedded thumbnails never reach the new file.

Errors carry a code (`cannotOpen`, `cannotProcess`, `cannotSave`, `tooLarge`) and each feature translates it with its own messages.

## 3. Per upload settings

| Upload              | Helper                                       | Size                                      | Format                        | Byte budget                                               |
| ------------------- | -------------------------------------------- | ----------------------------------------- | ----------------------------- | --------------------------------------------------------- |
| Avatar              | `utils/browser/avatar-image.ts`              | Centred 256 px square                     | WebP 0.8, JPEG 0.8 fallback   | None needed (about 15 to 30 KB)                           |
| Card front and back | `features/digital-cards/utils/card-image.ts` | 1280 px long edge plus a 320 px thumbnail | WebP 0.75, JPEG 0.78 fallback | Under 480 KB, stepping down to 0.65, 0.55, then 1024 px   |
| Card icon           | `features/digital-cards/utils/card-image.ts` | Centred 128 px square                     | WebP 0.75, JPEG 0.78 fallback | None needed                                               |
| Product photo       | `utils/browser/product-photo.ts`             | 2048 px long edge                         | JPEG 0.82 always              | Under 480 KB, stepping down to 0.7, then 1600 and 1280 px |

Why they differ:

- The avatar shows at most 96 CSS px in a round frame, so a square crop at 256 px stays sharp on a 2x screen and stores nothing that is never seen.
- Card photos keep 1280 px so the card number and barcode stay readable to a person. The wallet never scans the photo: the barcode on the card face is drawn from the stored number.
- Product photo uploads are always JPEG, the format the server stores the original in, and the admin crops from that original, so it keeps the most pixels. The server would accept a WebP too and store it as JPEG. The public files it renders are WebP ([PRODUCT-IMAGES.md](PRODUCT-IMAGES.md)).

Offline card photos sit in IndexedDB (`lib/offline/card-photos/card-photo-outbox.ts`) as the already prepared blobs, so the queue holds the small, clean copies, never the original file.

## 4. What the server does

The browser steps are a convenience; the server check is the real guard, because a client can skip them.

| Upload        | Endpoint                                           | Server limit                                                                                                                 | What happens to the bytes                                                                                                                                                                                                                    |
| ------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Avatar        | `PUT /api/users/me/avatar` (multipart part `file`) | The multipart limits, then `PhotoValidator` with avatar caps: WebP or JPEG, 256 KB, 512 px a side; 10 uploads per 10 minutes | Sanitised bytes go to `avatars/<user id>/<random>.jpg` on the public photo folder, served by nginx on the image hostname ([section 7](#7-avatars-on-disk))                                                                                   |
| Card photos   | `PUT /api/digital-cards/{id}/photos/{slot}`        | Spring multipart `max-file-size=512KB`, `max-request-size=1100KB`, then `PhotoValidator`                                     | Sanitised bytes go to `cards/` on the server's disk                                                                                                                                                                                          |
| Product photo | `POST /api/products/{ean}/images`                  | The same multipart limits and `PhotoValidator`                                                                               | Sanitised original kept, then `ProductImageRenderer` writes WebP files on white to the public photo folder, at most 1600 px on the long edge plus a square up to 256 px (`.webp` and `-small.webp`) ([PRODUCT-IMAGES.md](PRODUCT-IMAGES.md)) |

`PhotoValidator` (`backend/.../shared/photo/`) decides the format from the first bytes, never from the claimed type or file name. A JPEG with more than 50 scans is refused before decoding, as each scan redraws the image: on 2026-12-23 a 262 KB file with 23,643 empty ones took 35 seconds. JPEG is decoded and re-encoded with ImageIO, which drops metadata; it starts at quality 0.85 and steps down to 0.50 until the result is no bigger than the upload, because a phone JPEG is often already below 0.85 and the first step alone made files bigger (27 to 37% on real dev photos, 45% on a noisy test image). When no step is small enough the smallest is kept, so a JPEG uploaded below quality 0.50 can still grow slightly. The 512 KB limit is checked again on the bytes that get stored. WebP is decoded on the server and stored as a JPEG too (owner decision on the 2026-11-29 audit), so a bitstream that only looked valid never reaches storage or another browser: the RIFF walk reads the frame size from the header and refuses animations, the side cap is checked before libwebp decodes anything, transparency is painted white, and the JPEG takes the first quality from 0.85 down to 0.50 that fits under the upload's own limit, because a JPEG of the same pixels is nearly always larger than the WebP. When even 0.50 is over the limit, as a detailed card photo near the browser's 480 KB budget can be, it is encoded once more at three quarters of its size. That makes a size refusal, which the offline queue would drop for good, less likely without ruling it out: a scaled JPEG still over the limit answers 400 `error.cardPhoto.tooLarge`. A WebP that does not decode answers 400 `error.cardPhoto.invalid`. Files stored as WebP before this keep their name and format. [DIGITAL-CARDS.md §5](DIGITAL-CARDS.md#5-photos) lists every rule.

Every decode, in `PhotoValidator` and in the product photo renderer, takes one of four permits of the shared `PhotoDecodeLimiter`, because a product photo render can hold about 100 MB of heap and the backend exits on `OutOfMemoryError` in its 1536 MB container. A request that gets no permit within two seconds answers 503 `error.cardPhoto.busy`; the offline card photo queue keeps such an upload and sends it again. The Open Food Facts download runs before the permit is taken.

## 5. Key files

| File                                                                  | Role                                                   |
| --------------------------------------------------------------------- | ------------------------------------------------------ |
| `frontend/src/utils/browser/image.ts`                                 | Shared decode, resize, encode and size stepping        |
| `frontend/src/components/custom/settings/components/avatar-field.tsx` | Avatar picker; keeps the blob and a preview of it      |
| `backend/.../shared/photo/PhotoValidator.java`                        | Format sniffing, size and dimension checks, sanitising |
| `backend/.../user/avatar/AvatarService.java`                          | Avatar upload, caps, rate limit, erasure listener      |
| `backend/.../user/avatar/DataUriAvatarMove.java`                      | Moves avatars stored as data URIs before #474 to files |

## 6. Gotchas

- **Safari returns PNG for a WebP request.** `canvas.toBlob(cb, "image/webp")` silently gives PNG on every Safari and iOS browser, and the server rejects PNG. `encodeWebpOrJpeg` checks `blob.type` and falls back to JPEG. Never remove that check. Before this, Safari avatars were stored as PNG.
- **A new upload path must go through `image.ts` and `PhotoValidator`.** Skipping either one lets GPS metadata or an unchecked format through.
- **The avatar 15 MB check in `avatar-field.tsx` only guards decoding.** The stored size comes from the re-encode.
- **A 503 `error.cardPhoto.busy` is load, not a broken photo.** It means four photos were already being decoded for two seconds. The same upload can succeed once a decode permit frees up, and continued load can answer another 503.

## 7. Avatars on disk

Decided by the owner on 2026-11-04 in [#474](https://github.com/OffCrazyFreak/Disscount/issues/474): avatars are public files like product photos, never bytes in Postgres.

- **Where:** the `avatarStore` bean in `PhotoStoreConfig`, the `avatars/` folder of `PUBLIC_PHOTO_DIR`, with URLs on `R2_PUBLIC_URL`. With either one blank the store is off and uploads answer 503 `error.avatar.unavailable`. No new env var.
- **Names:** `avatars/<user id>/<32 hex characters>.jpg` (`.webp` on avatars stored before WebP was re-encoded), 128 random bits from `SecureRandom` per upload, because a public file is protected only by its name being unguessable (OWASP File Upload cheat sheet). The user folder lets erasure delete everything at once.
- **Profile columns:** `app_user.avatar_key` holds the file, and `app_user.image` keeps only the sign-in provider's picture URL. `UserDto.image` is the file's URL when there is one, otherwise `image`, so the frontend contract did not change.
- **Cache:** nginx answers `/avatars/` with `Cache-Control: public, max-age=86400`. Cloudflare honours that header for `.webp` and `.jpg` (https://developers.cloudflare.com/cache/concepts/default-cache-behavior/), so an erased or replaced avatar can stay at the edge for up to a day after its file is deleted, plus the cleanup delay (seconds normally, longer while a delete keeps failing and is retried). A purge token was not added.
- **Deleting files:** `app.avatar_cleanup` is an outbox written in the same transaction as the profile change. A replaced or removed avatar queues its key, an erasure queues the user's folder, and `AvatarJobs` retries every 15 minutes. A key a live profile points at is never deleted.
- **Backups:** the sidecar's `photos` job copies the whole public volume, so avatars are in it and leave it within about 31 days of erasure, like other photos ([BACKUPS.md](BACKUPS.md)).
- **Data move:** `DataUriAvatarMove` runs 5 minutes after start and then hourly, re-encodes every `image` that starts with `data:` (under the card photo caps, so nobody loses an avatar), turns an old PNG avatar into a JPEG first (production held one PNG on 2026-11-12), writes the file, sets `avatar_key` and clears `image`. Each run tries every row once in id order, so rows that keep failing do not hold back the rest. It is idempotent, does nothing while the store is off, and clears an avatar it cannot decode, with a log line. A busy decoder (the 503 above) is not a bad avatar: that row keeps its data URI for the next run, and an old PNG is flattened under its own permit. Old database backups keep the base64 until they rotate out.
- **Sign-in pictures:** the Google picture URL is still copied into `image` at first login and shown until the first upload; removing an upload shows initials. It is not copied to our disk (owner, 2026-11-12, #474: "Leave it").
