const ALWAYS_BLOCKED_SITES = [
  "reddit.com"
];

const SCHEDULED_BLOCKED_SITES = [
  "youtube.com",
  "linkedin.com",
  "strava.com",
  "instagram.com",
  "facebook.com",
  "gsmarena.com"
];

/**
 * Generates declarativeNetRequest rules for a list of sites.
 * @param {string[]} sites 
 * @param {number} startId 
 */
function generateRules(sites, startId) {
  return sites.map((site, index) => ({
    id: startId + index,
    priority: 1,
    action: {
      type: "redirect",
      redirect: {
        extensionPath: `/blocked.html?site=${encodeURIComponent(site)}`
      }
    },
    condition: {
      urlFilter: `||${site}/`,
      resourceTypes: ["main_frame"]
    }
  }));
}

const ALWAYS_BLOCKED_RULES = generateRules(ALWAYS_BLOCKED_SITES, 1);
const SCHEDULED_BLOCKED_RULES = generateRules(SCHEDULED_BLOCKED_SITES, 200);

/**
 * Checks if the current time is between 7:00 and 17:00 on Monday to Friday.
 */
function isWorkTime() {
  const now = new Date();
  const day = now.getDay(); // 0 (Sun) to 6 (Sat)
  const hour = now.getHours();

  const isWeekday = day >= 1 && day <= 5;
  const isCorrectHour = hour >= 7 && hour < 17;

  return isWeekday && isCorrectHour;
}

/**
 * Enables or disables blocking rules based on current time.
 */
async function updateBlockingStatus() {
  const isCurrentlyWorkTime = isWorkTime();
  const existingRules = await chrome.declarativeNetRequest.getDynamicRules();
  const existingRuleIds = existingRules.map(rule => rule.id);

  // Always include ALWAYS_BLOCKED_RULES. 
  // Include SCHEDULED_BLOCKED_RULES only during work time.
  const activeRules = isCurrentlyWorkTime 
    ? [...ALWAYS_BLOCKED_RULES, ...SCHEDULED_BLOCKED_RULES]
    : ALWAYS_BLOCKED_RULES;

  console.log(`Updating rules. Work time: ${isCurrentlyWorkTime}. Total rules: ${activeRules.length}`);
  
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existingRuleIds,
    addRules: activeRules
  });

  const statusMsg = isCurrentlyWorkTime 
    ? "All Sites Blocked" 
    : "Reddit Blocked (Others Unblocked)";
  
  await chrome.storage.local.set({ status: statusMsg });
}

// Set up alarms for state transitions
chrome.runtime.onInstalled.addListener(() => {
  console.log("Extension installed. Setting up alarms.");
  updateBlockingStatus();
  chrome.alarms.create("checkStatus", { periodInMinutes: 1 });
});

chrome.runtime.onStartup.addListener(() => {
  console.log("Browser startup. Checking status.");
  updateBlockingStatus();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "checkStatus") {
    updateBlockingStatus();
  }
});
