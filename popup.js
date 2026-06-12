// ── IndexedDB helpers (shared with blocked.js) ────────────────────────────────

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("productivity-blocker", 1);
    req.onupgradeneeded = (e) => {
      e.target.result.createObjectStore("handles", { keyPath: "name" });
    };
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror   = (e) => reject(e.target.error);
  });
}

async function saveHandle(handle) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("handles", "readwrite");
    tx.objectStore("handles").put({ name: "todoFile", handle });
    tx.oncomplete = resolve;
    tx.onerror    = (e) => reject(e.target.error);
  });
}

async function getStoredHandle() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction("handles", "readonly")
                  .objectStore("handles")
                  .get("todoFile");
    req.onsuccess = (e) => resolve(e.target.result?.handle ?? null);
    req.onerror   = (e) => reject(e.target.error);
  });
}

// ── Blocking status UI ────────────────────────────────────────────────────────

function updateStatusUI() {
  chrome.storage.local.get("status", (data) => {
    const statusDiv = document.getElementById("status");
    if (data.status) {
      statusDiv.textContent = data.status;
      statusDiv.className = data.status === "All Sites Blocked" ? "active" : "inactive";
    } else {
      statusDiv.textContent = "Status unknown";
      statusDiv.className = "";
    }
  });
}

// ── Todo file UI ──────────────────────────────────────────────────────────────

async function updateFileUI() {
  const handle   = await getStoredHandle();
  const fileNameEl = document.getElementById("file-name");
  fileNameEl.textContent = handle ? `✅ ${handle.name}` : "No file set";
}

document.getElementById("set-file-btn").addEventListener("click", async () => {
  try {
    const [handle] = await window.showOpenFilePicker({
      types: [{ description: "Markdown files", accept: { "text/markdown": [".md", ".markdown"] } }],
      multiple: false
    });
    await saveHandle(handle);
    await updateFileUI();
  } catch (err) {
    // User cancelled the picker — do nothing.
    if (err.name !== "AbortError") console.error(err);
  }
});

// ── Init ──────────────────────────────────────────────────────────────────────

updateStatusUI();
setInterval(updateStatusUI, 1000);
updateFileUI();
