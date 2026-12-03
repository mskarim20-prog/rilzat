# سكريبت واجهة ريلزات — لـ ChatGPT

انسخ كل اللي تحت الخط (من «You are…» حتى آخر الملف) ولصقه في ChatGPT. ما تلصقش معاه مفتاح التصويت ولا أي توكن، وما تشاركش الرابط اللي فيه `?k=`.

---

You are a senior mobile product engineer and UI designer who has shipped consumer short-video apps (TikTok / Reels / Shorts quality). Rebuild the **front-end only** of an existing Arabic PWA called **ريلزات** (“Rilzat”). The backend already works in production and must stay unchanged.

Return a complete, drop-in new UI as **full file contents** (no summaries, no pseudo-code, no “add the rest yourself”). Every file must be production-ready.

---

## 0. Deliverable format

Output these files in full, each in its own fenced code block with the filename in the info line:

1. `public/index.html`
2. `public/app.css`  (index.html must `<link rel="stylesheet" href="/app.css">`)
3. `public/app.js`
4. `public/sw.js`
5. `public/manifest.json`  (index.html must `<link rel="manifest" href="/manifest.json">`)

Do **not** modify `server.js`, `lib/rank.js`, `data/`, or `config/`. Do not invent secret values, API keys, or a vote key. Do not put any token, password, or vote key in the code, comments, or examples.

Current production filenames are `public/style.css` and `public/manifest.webmanifest`. Your new HTML should point at `/app.css` and `/manifest.json` as specified above. Existing icons already live at:

- `/icons/icon-192.png`
- `/icons/icon-512.png`
- `/icons/maskable-512.png`

Reuse those paths. Do not invent new icon files.

Stack constraint: **vanilla HTML + CSS + JS**, no build step, no bundler, no npm, no React/Vue/Svelte unless you also output already-compiled static files that run as-is (no toolchain). Prefer vanilla. The Node server is a static file server for `public/` plus JSON APIs. ES modules are OK (`<script type="module" src="/app.js">`) if everything is self-contained and served as static files.

Target browsers: **Samsung Internet / Chrome on Samsung Galaxy S23 Ultra**, and **Safari / iOS on iPhone** (PWA “Add to Home Screen”). Mobile-first, portrait, RTL. Desktop should still work, but design for a tall phone screen.

---

## 1. Product goal

ريلزات is a **TikTok-like vertical video feed of only useful content**, plus a news tab. It is not a general entertainment app and not a social network.

It shows videos (mostly YouTube, plus optional hand-picked TikTok / Instagram / Facebook embeds) in these **10 domains only**:

| code   | Arabic label shown in the UI   | English sense                          |
|--------|--------------------------------|----------------------------------------|
| `fin`  | الاستثمار                      | personal / financial investing         |
| `re`   | العقارات                       | real estate                            |
| `biz`  | بزنس                           | business / entrepreneurship            |
| `china`| الصين                          | new projects / import from China       |
| `eng`  | الإنجليزية                     | learning English                       |
| `ecom` | التجارة الإلكترونية            | e-commerce                             |
| `ai`   | الذكاء الاصطناعي               | artificial intelligence                |
| `trade`| التداول الحلال                 | trading **education, halal only**      |
| `money`| الأموال                        | money, gold, dinar, banking            |
| `cam`  | الكاميرات                      | CCTV / alarm / surveillance cameras    |

There is also a **أخبار (News)** tab: recent Algeria-relevant headlines in the same 10 domains (last 3 days, no politics). Tapping a news title opens the original source.

The recommendation engine already lives on the server (`lib/rank.js`). Likes / dislikes shape the next feed. The UI must surface the server’s reason line («ليش هذا؟») and keep sending votes exactly as the current API specifies.

Content rules the UI must respect (do not undermine them in copy or chrome):

- Halal only: never promote leverage, futures, options, margin, forex swap, or riba.
- Crypto trading is illegal in Algeria (law 25-10). If an item has a warning label, show it clearly. The official label text from the backend is like: «غير قانوني في الجزائر (قانون 25-10): معلومة وتحذير برك». Do not cheerlead crypto.
- No profit promises, no spying/surveillance-misuse content, no politics in news.
- UI copy should be **Algerian Darija / clear Arabic**, short and direct, like the current app («عجبني», «ماعجبنيش», «ترجمة عربية», «السيرفر قاعد يفيق…»).

---

## 2. Target user

- Owner and primary user: an Algerian Arabic-speaking businessman (El Oued), practising Muslim.
- Language: Arabic, **`dir="rtl"`**, `lang="ar"`.
- Devices: Samsung S23 Ultra (Chrome / Samsung Internet) and iPhone (Safari + standalone PWA). Respect `viewport-fit=cover`, `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` (Dynamic Island / home indicator / punch-hole).
- Times shown to the user must use timezone **`Africa/Algiers`** (UTC+1, no DST). When you format a timestamp, add a short zone label such as `(الجزائر)`, same as the current app.
- The app is installable as a PWA (standalone, portrait, theme/background `#0f1115` or your refined dark palette).

---

## 3. What the current app does (and what is wrong with it)

The current UI is a **card grid** with a **sticky header (~144px: brand + tabs + domain chips)** and a **modal player**. That is not a Reels/TikTok app. It wastes vertical space, forces a tap to play, and does not auto-advance. Your job is to keep every working behaviour listed below, but rebuild the chrome so it feels like a native short-video app.

### Features you MUST keep (behaviour, not layout)

1. **In-app playback**
   - YouTube: official **YouTube IFrame API** (`https://www.youtube.com/iframe_api`), `playsinline: 1`, `rel: 0`, `modestbranding: 1`, `hl: 'ar'`, `origin: location.origin`, `autoplay: 1`.
   - Host `https://www.youtube.com`. Recycle **one** (or at most two) YT.Player instance(s); do not create a new player per row unbounded.
   - TikTok / Instagram / Facebook: official embeds, same URL rules as today:
     - TikTok: `https://www.tiktok.com/embed/v2/{numericId}` from `/video/(\d+)/`
     - Instagram: `https://www.instagram.com/{p|reel|tv}/{code}/embed/`
     - Facebook: `https://www.facebook.com/plugins/video.php?href={encodeURIComponent(url)}&show_text=false`
   - Social platforms do not expose comments/likes to third-party apps. Show a short note and a link to the original, as today.
2. **Tap the title (or a dedicated “open original” action) opens the original** in a new tab (`target="_blank" rel="noopener"`):
   - YouTube short: `https://www.youtube.com/shorts/{id}`
   - YouTube long: `https://www.youtube.com/watch?v={id}`
   - Other platforms / news: `item.url`
3. **Arabic auto-captions for non-Arabic YouTube videos**
   - Toggle labelled «ترجمة عربية».
   - Default ON when the title has no Arabic letters (`/[\u0600-\u06FF]/`), OFF otherwise.
   - Player vars: `cc_lang_pref: 'ar'`, `cc_load_policy: 1` when on.
   - After ready / api change / playing: `loadModule('captions')`, prefer a real Arabic track, else set `translationLanguage: { languageCode: 'ar', languageName: 'العربية' }` on the best source track (prefer non-ASR). Retry at ~400, 1500, 3500, 7000 ms. If translation does not stick, one reload of the same video from the current time (guard so this happens at most once per video id), as the current app does.
   - Hide the caption toggle for non-YouTube items.
4. **Press-and-hold > 300 ms = 2× speed** (YouTube only), with a «2x ▶▶» badge. On release, back to 1×. Short tap = play/pause. Cancel on pointer leave/cancel. Prevent the callout/context menu on the hold layer. **Must not fight vertical swipe:** if the finger moves vertically enough to scroll, cancel the hold timer and let scroll-snap win. Optional light `navigator.vibrate(15)` on 2× start.
5. **Vote buttons «عجبني» / «ماعجبنيش»** (like / dislike). Tapping the active vote again sends `vote: "clear"`. After a successful dislike, refresh the feed shortly so hidden/similar items disappear. Toast in Darija, same spirit as today: «مليح، نجيبلك كيفه أكثر» / «مفهوم، ما نزيدش نجيبلك كيفه» / «تنحى التصويت».
6. **Reason line «ليش هذا؟»** from `item.reason` (server-generated). Also show curated `item.why` when present («علاش يفيدك: …» for videos, «علاش يهمك: …» for news). Show `item.labels[]` warning chips (`label.text`) when present.
7. **Domain filter chips** built from `/api/meta` domains, with live counts from the loaded feed. Include «الكل». Hide domains with count 0. Remember the selected chip while switching tabs when possible.
8. **PWA**: manifest + service worker registered at `/sw.js`. Offline shell cache for `/`, `/index.html`, `/app.css`, `/app.js`, `/manifest.json`, `/icons/icon-192.png`. Network-first for `/api/*` with cache fallback. Bump the cache name (e.g. `rilzat-v4`) so old shells are dropped. `Cache-Control` for `sw.js` is already `no-cache` on the server. `skipWaiting` + `clients.claim` as today.
9. **Live-ish YouTube stats and comments** when a YouTube item is active:
   - `GET /api/stats?id=` about every 60s, render views / likes / comments and `asOf` in Algiers time.
   - `GET /api/comments?id=` about every 30s. If `available === false`, show `reason` and a link to YouTube. Else list `{author, text, likes, published}`. Do not poll when the item is off-screen or the comments sheet is closed (save battery / quota).
10. **Vote-key flow** — implement exactly (see §4). Persistence key in `localStorage` must remain **`voteKey`** so devices that already stored a key keep working.
11. Periodic feed reload every ~10 minutes is fine (current app does this).

---

## 4. Exact API contract (copy from current `server.js`)

Base URL is same-origin. All JSON APIs use `Content-Type: application/json; charset=utf-8` and `Cache-Control: no-store`. Do not add auth headers except where specified. **Never hard-code a vote key.**

Item keys are computed on the server as:

- video: `` `${platform}:${id}` `` (YouTube `id` is the video id)
- social (no numeric id): `` `${platform}:${url}` ``
- news: `` `news:${url}` ``

`platform` is `youtube` | `tiktok` | `instagram` | `facebook`.

### `GET /healthz`

```json
{ "ok": true }
```

Use this for the cold-start “is the server awake?” probe.

### `GET /api/meta`

```json
{
  "domains": [
    ["fin", "الاستثمار"],
    ["re", "العقارات"],
    ["biz", "بزنس"],
    ["china", "الصين"],
    ["eng", "الإنجليزية"],
    ["ecom", "التجارة الإلكترونية"],
    ["ai", "الذكاء الاصطناعي"],
    ["trade", "التداول الحلال"],
    ["money", "الأموال"],
    ["cam", "الكاميرات"]
  ],
  "videosAt": "2026-12-02T22:54:47.488Z",
  "newsAt": "2026-12-02T22:54:47.926Z",
  "liveComments": false,
  "votesNeedKey": true,
  "counts": { "videos": 117, "news": 89 }
}
```

- `videosAt` / `newsAt` may be `null` on a fresh boot before the first refresh.
- `liveComments` is true only when the server has a YouTube Data API key (optional).
- `votesNeedKey` is true when the server requires a vote key. The client must read this flag; never assume.
- `counts.videos` includes YouTube cache + social items.

### `GET /api/feed?tab=videos|news&domain=`

- `tab` defaults to `videos` if omitted.
- `domain` is a domain code, or omit / `all` for everything.
- Response is a **JSON array** of ranked items (not wrapped in `{items:…}`).

**Video item** (typical YouTube; social items add `url` / `account` and may use `url` as `id`):

```json
{
  "platform": "youtube",
  "id": "3MwtyVxbA0Y",
  "domain": "biz",
  "title": "For the love of God, call your leads within 60 seconds.",
  "channel": "Alex Hormozi",
  "channelId": "UCUyDOdBWhC1MCxEjC46d-zw",
  "published": "2026-12-01",
  "duration": 44,
  "short": true,
  "description": "optional; RSS items may include a short description",
  "stats": {
    "views": 36067,
    "likes": 1351,
    "comments": 23,
    "asOf": "2026-12-02T22:54:46.973Z",
    "source": "rss + yt-dlp"
  },
  "why": "طبقها على Vortech: رد على أي طلب عرض سعر في أقل من دقيقة، وقس كم صفقة زادت في شهر.",
  "curated": true,
  "labels": [],
  "kind": "video",
  "key": "youtube:3MwtyVxbA0Y",
  "score": 1.234,
  "reason": "مختار ومراجع، فيه فايدة تطبقها",
  "myVote": null
}
```

Notes:

- `labels` is an array of `{ "cat": "crypto", "text": "غير قانوني في الجزائر (قانون 25-10): معلومة وتحذير برك" }` (may be empty).
- `myVote` is `"like"`, `"dislike"`, or `null`.
- `reason` is always set by the ranker. Example strings you will see: «عجبك هذا», «لأنك عجبك فيديو من نفس الحساب», «قريب من حاجة عجبتك: «…»», «لأنك تحب مجال بزنس», «مختار ومراجع، فيه فايدة تطبقها», «جديد من حساب تتبعو», «من الحسابات لي تتبعهم», «تجربة: حاجة جديدة باش نعرفو ذوقك».
- `duration` may be missing (RSS-only items). `stats.comments` may be `null`. `published` may be a date-only string or a full ISO timestamp.
- `short: true` means vertical 9:16 treatment; long videos are 16:9 — letterbox them inside the full-screen slide, don’t squish.
- Social items (when present) look like: `{ "platform":"tiktok", "url":"https://www.tiktok.com/@user/video/123", "domain":"re", "title":"…", "account":"@user", "published":"2026-12-01", "why":"…", "kind":"video", "id":"<url>", "key":"tiktok:<url>", "labels":[], "score":…, "reason":"…", "myVote":null }`.

**News item:**

```json
{
  "domain": "fin",
  "title": "أفريكسيم بنك: مصر تستحوذ على حصة كبيرة من استثمارات أفريقيا",
  "source": "جريدة البورصة",
  "sourceUrl": "https://alborsaanews.com",
  "url": "https://news.google.com/rss/articles/…",
  "published": "2026-11-30T15:36:58.000Z",
  "lang": "ar",
  "curated": false,
  "via": "Google News",
  "why": null,
  "labels": [],
  "kind": "news",
  "key": "news:https://news.google.com/rss/articles/…",
  "score": 0.8,
  "reason": "من الحسابات لي تتبعهم",
  "myVote": null
}
```

Curated news may omit `via` / `lang` / `sourceUrl` and include a `why` string. Always open `url` (the original / Google News article link), not a fabricated URL.

You may request a domain-filtered feed (`/api/feed?tab=videos&domain=cam`) or filter client-side from `tab=videos` / `tab=news`. Either is fine. Do not invent other query params.

### `GET /api/stats?id={youtubeVideoId}`

Success: a stats object, or `{}` if unknown.

```json
{
  "views": 36067,
  "likes": 1351,
  "comments": 23,
  "duration": 44,
  "asOf": "2026-12-02T22:54:46.973Z",
  "source": "youtube-api"
}
```

`duration` is only present when the server used the YouTube API. `source` may be `"rss"`, `"rss + yt-dlp"`, or `"youtube-api"`.

### `GET /api/comments?id={youtubeVideoId}`

If the server has no YouTube API key:

```json
{
  "available": false,
  "reason": "التعليقات المباشرة تحتاج مفتاح YOUTUBE_API_KEY في السيرفر."
}
```

If it does:

```json
{
  "available": true,
  "asOf": "2026-12-02T22:54:46.973Z",
  "comments": [
    {
      "author": "Display Name",
      "text": "plain text comment",
      "likes": 3,
      "published": "2026-12-02T20:00:00Z"
    }
  ]
}
```

Maximum ~20 newest top-level comments. Never send or log a YouTube API key from the client — the server attaches it.

### `POST /api/feedback`

Creates / updates / clears a like or dislike. **This is how the ranker learns.**

**Auth (only when `meta.votesNeedKey === true`):** the request is accepted if **either**:

- query string `?k=` equals the server vote key, **or**
- request header `x-vote-key` equals the server vote key.

The JSON body is **not** used for authentication. Do **not** put the vote key in the body. The current client sends the header `x-vote-key` (value from `localStorage.voteKey`) and a body of `{ key, vote }` only. Keep that.

**Body:**

```json
{ "key": "youtube:3MwtyVxbA0Y", "vote": "like" }
```

`vote` must be one of `"like" | "dislike" | "clear"`. `key` is the item key. Missing/invalid → `400 { "error": "bad" }`.

**Success:** `200 { "ok": true, "votes": 12 }` (`votes` is the total stored vote count).

**Forbidden:** `403 { "error": "vote key" }` — wrong or missing key. The client must `localStorage.removeItem('voteKey')` and tell the user «مفتاح التصويت غالط», then prompt again on the next vote.

### Vote-key UX (must match production)

1. On boot, if the URL has `?k=…`, store that value in `localStorage` under **`voteKey`**, then **strip `k` from the URL** with `history.replaceState` (keep other query params and the hash). Never leave the key in the address bar, history, share URLs, or analytics.
2. `function voteKey()`: if `!meta.votesNeedKey`, return `undefined` / empty and do not prompt. Otherwise read `localStorage.voteKey`. If missing, `prompt('دخّل مفتاح التصويت (مرة وحدة برك):')` once, trim, and store if non-empty.
3. Send it only as header `x-vote-key` (and optionally `?k=` on that one request). Never render it in the DOM, never log it, never write it into comments or share text.
4. If `votesNeedKey` is false, votes work without a key.

### `GET /api/votes`

No auth. Returns a flat map of current votes:

```json
{ "youtube:3MwtyVxbA0Y": "like", "news:https://example.com/a": "dislike" }
```

Useful to reconcile UI state. Values are `"like"` or `"dislike"` only (cleared keys are absent).

### `POST /api/refresh`

Forces a server refresh of YouTube RSS + Google News (normally already every 30 minutes).

**Auth:** header `x-vote-key` must match when a vote key is configured. **Query `?k=` is NOT accepted on this route** (unlike `/api/feedback`). Wrong/missing → `403 { "error": "key" }`. Success → `200 { "ok": true }`. Expose this only as a discreet “حدّث” control, not in the main rail.

### Error shape

Unhandled server errors: `500 { "error": "<message>" }`. Treat non-OK HTTP as failure. The current helper throws `new Error(status)` (so `403` is the message). Keep 403 special-casing for votes.

---

## 5. MUST FIX vs the current app

These are the product gaps a short-video reviewer called out. The new UI **must** fix all of them. This section overrides the current layout.

### (1) Full-screen vertical feed

- One item = one viewport-tall slide (`100dvh`, account for safe areas).
- CSS **`scroll-snap-type: y mandatory`** (or `proximity` if mandatory fights iOS; prefer a solid snap). Each slide is `scroll-snap-align: start; scroll-snap-stop: always`.
- **Only the fully (or mostly) visible slide plays.** Pause / stop all others. Use `IntersectionObserver` (threshold ~0.65–0.75) or snap + scrollend.
- On YouTube IFrame **`onStateChange` → `ENDED` (0)**, autoplay the **next** snap item (scroll it into view and play). Loop to the start only if you must; prefer stopping with a gentle “وصلت للآخر” state if it is the last item.
- **Preload the next item:** at least prefetch the next YouTube thumbnail (`https://i.ytimg.com/vi/{id}/hqdefault.jpg` or `maxresdefault.jpg` with fallback) and, if memory allows, keep a single secondary/hidden YT player **cued** (`cueVideoById`) for the next id. Do not spawn a player per row. Respect mobile memory; two players max.
- iOS autoplay: first start may need a user gesture; after the first unmute/play, keep going. `playsinline` is required. Avoid muted-only playback if you can start with sound after the first gesture; if the browser blocks sound, show a clear «فعّل الصوت» control rather than failing silently.
- Vertical swipe is the primary navigation (no “next/prev” dependency). Keep optional next/prev or keyboard (`Escape` not required if there is no modal; arrow keys / j-k on desktop are a plus).
- News tab: also a full-screen vertical snap list of typographic / card slides (headline, source, time, why/reason, votes, tap title to open). Do not dump a dense CSS grid.

### (2) Right-side vertical action rail + overlays

Over each **video** slide, like TikTok:

- A **vertical action rail on the physical right edge** of the screen (do **not** flip it to the left just because the page is RTL — thumbs expect it on the right, as in TikTok). Large, thumb-friendly hit targets (min ~48×48px), with labels under icons, in Arabic:
  - عجبني (like) — highlighted when `myVote === 'like'`
  - ماعجبنيش (dislike) — highlighted when `myVote === 'dislike'`
  - حفظ (save / unsave — client-side list, see (5))
  - مشاركة (share: `navigator.share` with title + original URL; fallback copy-to-clipboard + toast)
  - الأصل (open original URL)
  - Optional extra: تعليقات (opens a bottom sheet of `/api/comments`), and ترجمة عربية as a compact toggle for YouTube.
- **Account + title overlay** on the lower part of the video (not covered by the rail or the home indicator): channel / account name, title (2–3 lines max), domain chip, duration if known, «ليش هذا؟» (`reason`), `why` if present, warning `labels`, and a compact stats line. Title remains tappable and opens the original.
- Gradient scrim behind the text so white/light typography stays readable.
- Do not put primary actions in a far-away footer under the fold.

### (3) Implicit signals (client-side)

Collect, per video, at least:

- **watch time** (accumulated milliseconds actually playing in this session)
- **quick skip**: user left the slide after **< 3 seconds** of playback
- **completion**: YouTube `ENDED`, or `watchMs` ≥ ~95% of known duration

**There is no implicit-signal endpoint in the current `server.js`.** Do not pretend one exists.

- If you later detect a working `POST /api/signal` (e.g. 200), use it.
- Otherwise implement the client fully, persist a small local queue, and attempt the following **proposed** contract. **Mark it clearly in code comments as NEW / NOT IMPLEMENTED on the server.** Fail soft (catch 404/405/501/network). Never block UI or voting. Do not invent any other new backend routes.

Proposed **new** endpoint (for a future server change — do not require it):

```
POST /api/signal
Content-Type: application/json
Header x-vote-key: <same rules as /api/feedback, only if meta.votesNeedKey>
```

```json
{
  "events": [
    {
      "key": "youtube:3MwtyVxbA0Y",
      "type": "watch",
      "watchMs": 12500,
      "durationSec": 44,
      "ts": 1733184000000
    },
    {
      "key": "youtube:AbCdEfGhIjK",
      "type": "skip",
      "watchMs": 1800,
      "durationSec": 58,
      "ts": 1733184012000
    },
    {
      "key": "youtube:3MwtyVxbA0Y",
      "type": "complete",
      "watchMs": 44000,
      "durationSec": 44,
      "ts": 1733184044000
    }
  ]
}
```

Suggested success: `{ "ok": true }`. Queue cap ~200 events in `localStorage`. Flush on slide change, on `visibilitychange` / `pagehide`, and on a timer. `type` is `"watch" | "skip" | "complete"` as defined above.

### (4) Slim, auto-hiding header

The current sticky header is ~**144px** (logo + two tabs + chip row) and steals the first part of every video. Replace it with a **slim overlay** (logo wordmark «ريلزات», tab switcher فيديوهات / أخبار, maybe a tiny “updated … ago” / «جديد» count).

- Auto-hide after a short idle or on downward swipe; show again on upward swipe, first tap, or when the video is paused.
- Domain chips live in a second slim row, a horizontal scroll, or a filter sheet — not a permanently tall stack. They must remain easy to use with a thumb.
- Nothing in the header should cover the action rail or the title block when hidden.
- Safe-area padding on the top inset when the header is visible.

### (5) Saved list, “new since last visit”, cold-start screen

- **Saved list:** client-side (`localStorage`, e.g. `rilzat:saved`). Store enough to re-render a list without the item vanishing from the live feed (key, title, platform, id, url, domain, channel/account, published, savedAt). A «محفوظ» entry point (tab or sheet) shows saved items; tapping one jumps to / plays it if still in the feed, otherwise opens the original. Saving must work offline once the item was seen.
- **«جديد» since last visit:** persist `rilzat:lastVisit` (ISO). On load, badge items whose `published` is after the previous visit (and maybe a count on the فيديوهات / أخبار tabs). Update the stored timestamp only after badges have been computed for this session (so the user actually sees what is new).
- **Cold-start loading screen:** production runs on **Render free**. The service **sleeps after ~15 minutes idle**; the next open takes **~30–60 seconds** to wake. Show a branded full-screen splash (icon + «ريلزات» + honest copy: «السيرفر قاعد يفيق، ديه 30 حتى 60 ثانية…») with a spinner, elapsed time, and a «عاود» retry button. Probe `GET /healthz` and/or `/api/meta` with backoff until success, then load the feed. After wake, skeleton loaders for the first slide(s) if data is still arriving. If fetch fails after wake, a clear Darija error, not a blank screen.

Also: skeleton loaders for feed slides; don’t flash empty unstyled boxes.

---

## 6. Design requirements

- Dark mode by default (near-black canvas, high contrast typography, one accent, green for like, red for dislike). Refine freely; keep it premium, not a Bootstrap clone of the current cards.
- Arabic fonts: **Cairo** and/or **Tajawal** from Google Fonts (or a self-hosted fallback stack if you also need offline-first; the SW may cache the font CSS/files you reference). Fallback: `system-ui, "Noto Sans Arabic", Tahoma, sans-serif`.
- Smooth **60fps** scrolling: `transform` / opacity for UI chrome, avoid layout thrash, lazy-render off-screen slides (keep a window of nearby slides in the DOM if the list is long — feeds can be 100+ videos and ~80 news items).
- Big thumb-friendly controls, high contrast, no 10px text.
- Full-bleed video, object-fit cover for shorts; contain / letterbox for 16:9 horizontals in the same full-screen slide (side or top/bottom bars, never stretched faces).
- Motion: short, restrained (snap, fade, rail highlight). Respect `prefers-reduced-motion`.
- Accessible enough: buttons have Arabic `aria-label`s, `:focus-visible`, don’t lock pinch zoom unless necessary for the player layer.
- Toasts for vote / share / errors, non-blocking, above the home indicator.

---

## 7. Constraints and non-goals

- **Do not change the backend.** Only `public/` front-end files. The proposed `POST /api/signal` is opt-in and must fail soft.
- **No build step** (see §0).
- **No tokens, API keys, or vote keys** in source, comments, or sample URLs. Do not write `?k=realkey` examples. You may document the flow with `?k=YOUR_KEY`.
- Do not add analytics SDKs, trackers, ads, or external trackers.
- Do not promote crypto, leverage, or riba in empty-states or onboarding copy.
- Do not fetch YouTube / Google News yourself from the browser; use only the listed same-origin APIs plus the YouTube IFrame API and official social embed hosts.
- Escape all untrusted text (`title`, `reason`, `why`, comments, authors) before injecting HTML.
- Keep the app usable if comments are unavailable, if stats are stale, if social embeds refuse to autoplay, or if captions cannot be forced (some videos have no caption track — fail quietly and leave the toggle on).

---

## 8. Implementation hints that already work in production

You may rewrite structure freely, but these behaviours are proven:

```js
// Vote key capture (keep storage key name "voteKey")
(() => {
  try {
    const u = new URL(location.href);
    const k = u.searchParams.get('k');
    if (k) {
      localStorage.setItem('voteKey', k);
      u.searchParams.delete('k');
      history.replaceState(null, '', u.pathname + u.search + u.hash);
    }
  } catch {}
})();

// Feedback request shape
fetch('/api/feedback', {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    'x-vote-key': localStorage.getItem('voteKey') || ''
  },
  body: JSON.stringify({ key, vote }) // vote: "like" | "dislike" | "clear"
});

// Original URL
function origUrl(it) {
  if (it.platform === 'youtube') {
    return it.short
      ? `https://www.youtube.com/shorts/${it.id}`
      : `https://www.youtube.com/watch?v=${it.id}`;
  }
  return it.url;
}
```

YouTube thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`.

Algiers time example from the current app:

```js
new Date(iso).toLocaleString('ar-DZ', {
  timeZone: 'Africa/Algiers',
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
}) + ' (الجزائر)'
```

Relative time in Darija is welcome («قبل 5 دقايق», «قبل 3 ساعات», «البارح», «قبل 4 أيام»).

---

## 9. What to send back

1. A 10–15 line “how to drop in” note: replace the listed files under `public/`, no server restart required beyond a refresh (mention the new `/app.css` and `/manifest.json` paths, and bumping the SW cache name).
2. The **full** contents of:
   - `public/index.html`
   - `public/app.css`
   - `public/app.js`
   - `public/sw.js`
   - `public/manifest.json`
3. A short QA checklist the user can run on an S23 Ultra and an iPhone: snap scroll, autoplay / pause / auto-advance, 2× hold vs swipe, captions, votes + 403 handling, `?k=` strip, share, save, new badge, cold-start copy, PWA install, news tab, RTL, safe areas.

Start coding now. Do not ask me to paste the old files; this brief is complete.
