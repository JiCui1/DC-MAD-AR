# Reflect AR progress

This file tracks the current application status and feature backlog. Add new
planned work here and check items off when they are implemented and verified.

## Current status

The core authoring and sharing flow is implemented: accounts, projects, `.glb`
uploads, marker placement and transform editing, publishing, and the browser AR
viewer. The built-in marker catalog is fixed to Hiro and five Reflect AR
patterns (A–E). Persistence currently uses SQLite and local disk storage.

Known limitations:

- Pattern-marker detection has not been manually verified across real phones
  and browsers.
- The viewer loads pinned AR libraries from a CDN.
- The rate limiter is in-memory and intended for a single server instance.
- Password-reset email is sent synchronously.

## Backlog

### 1. User-created custom markers

- [ ] Let a user create and manage their own printable markers.
- [ ] Generate the AR.js `.patt` pattern and printable marker from a user-provided
  image in the browser.
- [ ] Make custom markers selectable and printable in the editor and Markers
  page.
- [ ] Persist custom marker data and associate it with the owning user or
  project.
- [ ] Verify a generated marker can be recognized by the AR viewer.

### 2. Improve the multi-marker editor workflow

The project and viewer already support multiple anchors, each with a different
model on a distinct marker. The follow-up is to make the full authoring flow
clear and robust for projects with several models and markers.

- [ ] Review the editor flow for adding, selecting, editing, and removing
  multiple model-to-marker placements.
- [ ] Make each model-to-marker pairing clear in the editor and ensure the
  available markers are easy to manage.
- [ ] Verify a published project can show the correct model on each marker,
  including when multiple markers are visible to the camera.

### 3. Display video on a marker

- [ ] Allow users to upload a video and assign it to a marker.
- [ ] Render the video as content attached to its marker in the AR viewer.
- [ ] Define playback behavior and controls that work within mobile browser
  camera and autoplay restrictions.

### 4. Improve account sign-in and email services

- [ ] Add Google sign-in / sign-up using a secure OAuth or OpenID Connect flow.
- [ ] Support linking Google sign-in to an existing account with the same
  verified email, without allowing account takeover.
- [ ] Improve account email flows, including verification, resend, and
  password-reset delivery and user feedback.
- [ ] Add a transactional email service integration (for example, Resend,
  Postmark, or SendGrid) alongside the current SMTP/log mailers.
- [ ] Handle delivery failures and retries reliably; consider sending emails
  asynchronously rather than during the request.

### Later

- [ ] Support MySQL in addition to SQLite.
- [ ] Add image tracking.
- [ ] Add GPS/location-based anchors.
- [ ] Support image planes as an additional asset type.
- [ ] Add object storage (for example, S3).
- [ ] Consider teams and billing.
