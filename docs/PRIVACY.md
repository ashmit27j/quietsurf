# Privacy policy

**QuietSurf collects nothing. There is no server. There is no network request.**

## What is stored

Your settings — the master on/off switch, which mode you have selected per
site, which individual toggles you have overridden per site, your schedule
rules, which sites you have switched on, and the three "Every site"
switches. That is the entire list.

They are stored using Chrome's `storage.sync` API, which means Chrome syncs
them between your own signed-in Chrome profiles. That sync is between you and
Google, using a mechanism built into Chrome; the data never reaches the
developer of this extension, who has no server to receive it.

A copy of the resolved on/off flags for each site you've enabled is also
cached in that site's own `localStorage`. This is a performance cache that
lets the extension hide things before the page paints. It contains no
personal data and is overwritten from your settings on every page load.

## What is not collected

- No browsing history. The extension cannot see any site until you
  explicitly enable it (see Permissions below), and it does not record what
  you view on the sites you do enable.
- No analytics, telemetry, crash reporting, or usage statistics.
- No account, email, or identifier of any kind.
- No advertising, and no data sold or shared with anyone, because none is
  collected.

## Permissions and why

QuietSurf installs with **no site access at all**. Each site it supports
(YouTube, Reddit, and any added later) is an *optional* permission you grant
one at a time, the first time you turn it on — in the popup or options page,
picking any mode other than Off for that site asks Chrome's own permission
prompt for that site only. You can revoke access for any site at any time
from `chrome://extensions` without uninstalling the extension.

| Permission | Why |
|---|---|
| `storage` | To save your toggle settings. |
| `scripting` | To start applying your settings on a site immediately after you grant it, without waiting for a browser restart. Only used for sites you have enabled. |
| `activeTab` | To show the popup's per-site view for whichever site you have open. Silent — no install prompt — and only active for the tab you're on while you have the popup open. |
| `*://*.youtube.com/*` (optional) | To run the YouTube pack. Requested only when you enable YouTube. |
| `*://*.reddit.com/*` (optional) | To run the Reddit pack. Requested only when you enable Reddit. |
| `*://*.linkedin.com/*` (optional) | To run the LinkedIn pack. Requested only when you enable LinkedIn. |
| `*://*.x.com/*` (optional) | To run the X pack. Requested only when you enable X. |
| `<all_urls>` (optional) | Only if you turn on one of the popup's **Every site** switches (Sponsored, Ads, Pop-ups). Lets those switches work on any site: hide posts labelled "Sponsored"/"Promoted", hide ad slots, block ad-network requests, and refuse pop-under windows. Pages are inspected in your browser only to find those labels; nothing is recorded or sent. Revoke it any time from `chrome://extensions`. |
| `declarativeNetRequestWithHostAccess` | For the **Ads** switch: blocks requests to a list of ad-serving domains that ships inside the extension (it is never downloaded or updated over the network). No install prompt; it only acts on sites you have granted. |

The extension does not request `tabs`, `notifications` or `webRequest`, and
holds no site access at all by default — every row above marked optional is
asked for only when you turn the matching feature on.

## Verifying this yourself

The source is public and unminified. There is no build step, so what is on the
Chrome Web Store is what is in the repository. To check the no-network claim:

```bash
grep -rnE "fetch\(|XMLHttpRequest|navigator\.sendBeacon|WebSocket" src/
```

That command returns nothing.

## Changes

If this ever changes, it changes in a released version with a changelog entry
saying so, and the store listing's data disclosures are updated in the same
release.

_Last updated: with the opt-in "Every site" switches (D22)._
