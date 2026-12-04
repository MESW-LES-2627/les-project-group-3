# ADR 0030: Photos and PDFs in the conversation

| | |
| :-- | :-- |
| **Status** | Proposed |
| **Date** | 2026-11-30 |
| **Scope** | US-22 (#114); AT-25 (#131) |
| **Related** | [0005-fetch-animal-data](0005-fetch-animal-data.md), [0017-adoption-base](0017-adoption-base.md), [0020-seeing-and-withdrawing-my-requests](0020-seeing-and-withdrawing-my-requests.md), [0027-email-delivery](0027-email-delivery.md), [0029-chat](0029-chat.md) |

## Context

In the conversation of an accepted request (ADR 0029), the owner and the applicant
need to share photos (the home, the garden, other pets) and documents (a vaccination
certificate, a copy of an ID). These are personal: only the two sides may open them,
never through a link someone passes on, and a phone photo must not reveal where it
was taken (EXIF GPS). Personal documents should not stay with someone the animal was
never given to.

The frontend runs on Vercel, where one request or response carries at most 4.5 MB;
the browser never calls FastAPI directly (ADR 0005). Animal photos already live in a
Cloudflare R2 bucket that is public (its development URL serves any key).

## Decisions

1. **A message is text or one file.** `messages` gets a `kind` (`text`, `photo`,
   `document`) and the file's key, name, size and content type (migration `0015`);
   a CHECK keeps text without a file and a file without text. `Message.share` builds
   a file message; `Message.kind` is derived from its `Attachment`. No caption: a
   caption is a text message after the file.
2. **The server decides what a file is and cleans it (`ChatFile`).** The type comes
   from the bytes, never from the name or a header: a PDF starts with `%PDF-` and is
   kept as it is; anything else must open in Pillow as JPEG, PNG or WebP. Every photo
   is redrawn as a new JPEG (turned upright from its EXIF orientation first, at most
   2048 px, quality 85, transparency on white): the new file has no EXIF at all. An
   image of more than 24 million pixels is refused before its pixels are loaded
   (decompression bomb), and the rest is turned and shrunk in place first, so one
   redraw holds a single full-size copy. Broken or crafted images are a 422, never
   a server error. Storage calls give up after 5 s to connect and 15 s to answer,
   with one retry, since a file is kept while the request's rows are locked. Files are at most 4 MB. File names lose folders and control
   characters and end in the stored extension.
3. **The request's State decides when files are sent and opened.** Only
   `AcceptedState` lets a file be sent (409 `conversation_closed` otherwise), like a
   text message. `files_open` is true for `ACCEPTED` and `ADOPTED` only: when a
   request ends without an adoption (declined, withdrawn, closed), its files no longer
   open for either side (410 `files_closed`), while the text stays readable. After an
   adoption the new owner keeps the vaccination record and the rest. Each file in the
   conversation carries `available`, so the page never repeats the rule. Closed files
   are blocked, not deleted.
4. **The file passes through the backend in one request.** The browser shrinks a
   photo (canvas, 2048 px, JPEG) only so it fits Vercel's limit; the privacy step is
   the server's. `POST /applications/{id}/files` carries the raw bytes (no
   multipart, so no new dependency for it) and the name in a percent-encoded
   `X-File-Name` header, never in the address, which access logs keep. The file is stored after the State allows
   it and before the commit: a storage failure is a 503 and leaves no message. The
   Server Action body limit is 5 MB.
5. **Files stay in the existing public bucket, under keys that never leave the
   server.** The key is `conversations/<request id>/<random uuid>.<jpg|pdf>`. No
   response, Ably notice, link or log line carries it: files are read from R2 by the
   backend and streamed through `GET /applications/{id}/files/{message id}` and the
   Route Handler `/api/attachments/<request>/<message>`, which check the session and
   rule 3 (404 for anyone else). Responses are `private, no-store` and `nosniff`, with
   the name in a safe `Content-Disposition`. `FileStore` is the seam: `R2FileStore`
   (boto3 in a thread), an unconfigured one (503) and an in-memory one in tests.
6. **A local S3 stand-in.** `docker-compose.yml` starts `s3mock` (like Mailpit in ADR
   0027) and points the `AWS_*` defaults at it, so files work locally without R2
   keys; your own keys in `.env` still win. MinIO was not used: its images can no
   longer be pulled.
7. **The chat** shows a photo as a thumbnail and a PDF as a card (name, size), both
   opening in a new tab through our link; a closed file reads "File no longer
   available". The live notice gains `kind`, so the toast says "sent a photo" or
   "sent a document"; it still carries no content.

## Alternatives considered

* **A second, private bucket.** Strongest: even a leaked key opens nothing. It needs a
  new bucket and R2 token per environment; the team chose to reuse the public bucket
  for the MVP. Moving later is a change of `AWS_STORAGE_BUCKET_NAME` only.
* **Presigned GET links (short-lived R2 URLs).** No bytes through Patas, but the URL
  contains the key, and in a public bucket the key alone opens the file forever.
* **Upload straight from the browser to R2 (presigned PUT), cleaned afterwards.** No
  size limit, but two steps (ask for a slot, then confirm), orphan uploads to clean,
  and the uncleaned original reachable in between.
* **Removing EXIF only in the browser.** A modified client could skip it, and AT-25
  requires the location to be gone.
* **A separate `attachments` table.** More joins for a one-to-one relation; the CHECK
  on `messages` already keeps text and files apart.

## Pending team agreement

`AGENTS.md` section 6 asks for business rules to be agreed with the team before they
are implemented. The code already follows these proposals:

* Rule 3: files close for both sides when a request ends without an adoption, and
  stay after an adoption.
* The limits (4 MB, JPEG/PNG/WebP/PDF, 2048 px) are placeholders.
* Closed files are blocked, not deleted; deleting them, or deleting everything some
  time after the request ends (AdoptionPipeline D6), would be kinder to GDPR.

## Consequences

* (+) Who may send and open a file lives in the State, next to the message rule; the
  database repeats the shape of a message.
* (+) A photo never reaches anyone with its location, whatever the browser sent.
* (+) Any teammate can try it locally with `docker compose up`.
* (−) The privacy of a file in R2 rests on its key staying secret: a key that leaks
  (a log, a debugging session) makes that file public. Known MVP limitation.
* (−) Files pass through Render and Vercel, which costs bandwidth and keeps them under
  4 MB.
* (−) Real R2 is only exercised on staging; tests use an in-memory store, local
  runs use s3mock.
