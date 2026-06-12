// Content script fallback for sites that use service workers and can serve
// cached pages, bypassing declarativeNetRequest.
// Redirects to the extension's blocked page so it has full API access.
chrome.storage.local.get("status", (data) => {
  if (data.status === "All Sites Blocked") {
    const blockedUrl = chrome.runtime.getURL("blocked.html") +
      "?site=" + encodeURIComponent(location.hostname);
    window.location.replace(blockedUrl);
  }
});
