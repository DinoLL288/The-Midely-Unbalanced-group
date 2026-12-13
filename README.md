# The Mildly Unbalanced Group

A little shared website for the group: a calendar, a bucket list, and a
to-do list that everyone can see and edit from any device.

Live at:
- https://the-mildly-unbalanced-group.pages.dev (current address)
- https://the-midely-unbalanced-group.pages.dev (old address, still works for now)

## Pages

| Page | What it does |
| --- | --- |
| `login.html` | Pick your account — Luke, Charlotte, Isabella, Alex, Leo and William. No password, just tap your name. 🎨 chooses a profile picture, ✏️ renames an account. The site remembers you on that device |
| `index.html` | Home — links to the three tools, with a live count on each card |
| `calendar.html` | Shared month calendar. Click a day to add an event (with start and end times), click an event to edit or delete it. Mark your own unavailable days and see everyone else's on the calendar. Upcoming events are listed underneath |
| `bucket.html` | Bucket list — things we want to do together, with a progress bar |
| `suggestions.html` | Suggestions — ideas for the site, for Luke to look over before anything gets built |
| `todo.html` | To-do list — the practical stuff, with a progress bar. Give a task a date/time and it shows on the calendar too |

## How the data works

There is no database. The lists and calendar live as JSON files in this
repo, and the site reads and writes them through Cloudflare Pages
Functions:

- `data/bucket-list.json` ← `functions/api/bucket-list.js` (`/api/bucket-list`)
- `data/todo-list.json` ← `functions/api/todo-list.js` (`/api/todo-list`)
- `data/calendar.json` ← `functions/api/calendar.js` (`/api/calendar`)
- `data/users.json` ← `functions/api/users.js` (`/api/users`) — the 6 accounts
- `data/unavailability.json` ← `functions/api/unavailability.js` (`/api/unavailability`) — each person's unavailable days
- `data/stickers.json` ← `functions/api/stickers.js` (`/api/stickers`) — sticker placements and imported stickers

Profile pictures can be uploaded photos (🎨 on the login page) — they are
resized in the browser and saved to `avatars/` in this repo. The 🎨
button bottom-left on every page opens the sticker palette: tap a sticker
to drop it on the page, drag to move, drag to the bin to remove, and
"Add your own" imports an image sticker (saved to `stickers/`).

When someone adds, ticks, edits or removes something, the function commits
the updated JSON straight back to this repo through the GitHub contents
API. So every change shows up here as a commit, and everyone sees the same
lists on every device.

## Deploying (Cloudflare Pages)

1. In Cloudflare, create a Pages project connected to this GitHub repo.
   Framework preset: **None**. Build command: leave empty. Build output
   directory: `/` (the repo root).
2. In the Pages project, go to **Settings → Environment variables** and add:

   | Variable | Value |
   | --- | --- |
   | `GITHUB_REPO` | `DinoLL288/The-Mildly-Unbalanced-group` |
   | `GITHUB_TOKEN` | A GitHub token with **Contents: read and write** access to this repo |
   | `GITHUB_BRANCH` | `main` |

   Add them to the **Production** environment (and Preview too if you want
   branch previews to save — note previews would then write to the same
   live data).
3. Redeploy. The site is live at the project's `*.pages.dev` address.

Without those variables the pages still load, but the lists and calendar
can't load or save — the API returns "Missing GITHUB_REPO or GITHUB_TOKEN".

## Calendar sync (.ics feed)

Events, dated to-dos and unavailability are also published as a private
iCalendar feed that Google Calendar / Apple Calendar can subscribe to:

```
https://the-mildly-unbalanced-group.pages.dev/api/calendar-feed.ics?token=<FEED_TOKEN>
```

`FEED_TOKEN` is another Cloudflare environment variable (a long random
string). Without it, or with the wrong token, the feed returns 404.
Anyone with the full link can read the calendar, so treat it like a
password. To subscribe: Google Calendar → Settings → Add calendar →
From URL, paste the link. iPhone: Settings → Calendar → Accounts →
Add Account → Other → Add Subscribed Calendar.

## Running it locally

```sh
npx wrangler pages dev .
```

Then open the local address it prints. To test saving locally, put the
three variables above in a `.dev.vars` file in the repo root (it is
gitignored — never commit a token):

```
GITHUB_REPO=DinoLL288/The-Mildly-Unbalanced-group
GITHUB_TOKEN=your-token-here
GITHUB_BRANCH=main
```

Careful: local saves with `GITHUB_BRANCH=main` write to the real lists.

## Project layout

```
login.html          pick your account (no password)
index.html          home page
calendar.html       calendar page (events with start/end times + unavailability)
bucket.html         bucket list page
todo.html           to-do list page
style.css           all the styling
app.js              all the page logic (one file, runs on every page)
dialog.js           the custom popup (same as the Charlotte- site)
stickers.js         stickers everywhere (same as the Charlotte- site)
avatars/            uploaded profile pictures
stickers/           imported sticker images
favicon.svg         site icon
data/               the shared data, as JSON
functions/api/      Cloudflare Pages Functions that read/write the data
wrangler.toml       Cloudflare Pages config for local dev
```
