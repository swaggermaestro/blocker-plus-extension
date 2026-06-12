// ── IndexedDB helpers ─────────────────────────────────────────────────────────
// FileSystemFileHandle objects can't go into chrome.storage, so we use
// IndexedDB which supports structured-cloneable objects like file handles.

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("productivity-blocker", 1);
    req.onupgradeneeded = (e) => {
      e.target.result.createObjectStore("handles", { keyPath: "name" });
    };
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror  = (e) => reject(e.target.error);
  });
}

async function getStoredHandle() {
  const db  = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction("handles", "readonly")
                  .objectStore("handles")
                  .get("todoFile");
    req.onsuccess = (e) => resolve(e.target.result?.handle ?? null);
    req.onerror   = (e) => reject(e.target.error);
  });
}

// ── File helpers ──────────────────────────────────────────────────────────────

async function readFile(handle) {
  const file = await handle.getFile();
  return file.text();
}

async function writeFile(handle, content) {
  const writable = await handle.createWritable();
  await writable.write(content);
  await writable.close();
}

// ── Markdown task parsing ─────────────────────────────────────────────────────
// Matches lines like:  - [ ] task text   or   - [x] task text
const TASK_RE = /^(\s*- \[)([x ])(\] .+)$/i;

function parseLines(markdown) {
  return markdown.split("\n");
}

// Returns only the task lines with metadata, preserving original line indices.
function parseTasks(lines) {
  return lines.reduce((acc, line, index) => {
    const m = line.match(TASK_RE);
    if (m) acc.push({ index, done: m[2].toLowerCase() === "x", text: m[3].slice(2) });
    return acc;
  }, []);
}

function setTaskDone(lines, lineIndex, done) {
  lines[lineIndex] = lines[lineIndex].replace(TASK_RE, (_, pre, _x, rest) => {
    return pre + (done ? "x" : " ") + rest;
  });
}

function todayISO() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

// Matches the Obsidian Tasks plugin created-date stamp: ➕ YYYY-MM-DD
const CREATED_RE = /\s*➕\s*(\d{4}-\d{2}-\d{2})/;

function appendTask(lines, text) {
  // Add after the last task line, or at end of file if none found.
  let lastTask = -1;
  lines.forEach((line, i) => { if (TASK_RE.test(line)) lastTask = i; });
  const newLine = `- [ ] ${text} ➕ ${todayISO()}`;
  if (lastTask === -1) {
    lines.push(newLine);
  } else {
    lines.splice(lastTask + 1, 0, newLine);
  }
}

// ── UI rendering ──────────────────────────────────────────────────────────────

let fileHandle = null;
let fileLines  = [];

function renderTasks() {
  const tasks    = parseTasks(fileLines);
  const list     = document.getElementById("task-list");
  const emptyMsg = document.getElementById("empty-msg");

  list.innerHTML = "";
  const openTasks = tasks.filter(t => !t.done);

  if (openTasks.length === 0) {
    emptyMsg.classList.remove("hidden");
  } else {
    emptyMsg.classList.add("hidden");
    openTasks.forEach(task => {
      const li       = document.createElement("li");
      const checkbox = document.createElement("input");
      checkbox.type    = "checkbox";
      checkbox.checked = false;

      checkbox.addEventListener("change", async () => {
        setTaskDone(fileLines, task.index, true);
        await writeFile(fileHandle, fileLines.join("\n"));
        renderTasks();
      });

      const span = document.createElement("span");
      span.className = "task-text";

      const dateMatch = task.text.match(CREATED_RE);
      const displayText = task.text.replace(CREATED_RE, "").trim();
      span.textContent = displayText;

      if (dateMatch) {
        const dateLabel = document.createElement("span");
        dateLabel.className = "task-date";
        dateLabel.textContent = `Added ${dateMatch[1]}`;
        span.appendChild(dateLabel);
      }

      li.appendChild(checkbox);
      li.appendChild(span);
      list.appendChild(li);
    });
  }
}

async function loadTasks(handle) {
  fileHandle = handle;
  const content = await readFile(handle);
  fileLines = parseLines(content);
  show("task-ui");
  renderTasks();
}

// ── Permission flow ───────────────────────────────────────────────────────────

async function tryAutoLoad(handle) {
  // Check existing permission — may already be granted within this session.
  const perm = await handle.queryPermission({ mode: "readwrite" });
  if (perm === "granted") {
    await loadTasks(handle);
    return;
  }
  // If not granted, we need a user gesture to request it.
  show("permission-section");
  document.getElementById("grant-btn").addEventListener("click", async () => {
    const result = await handle.requestPermission({ mode: "readwrite" });
    if (result === "granted") {
      hide("permission-section");
      await loadTasks(handle);
    }
  });
}

// ── Wikipedia featured article ────────────────────────────────────────────────

async function loadWikipediaArticle() {
  try {
    const now   = new Date();
    const yyyy  = now.getFullYear();
    const mm    = String(now.getMonth() + 1).padStart(2, "0");
    const dd    = String(now.getDate()).padStart(2, "0");

    const res  = await fetch(
      `https://en.wikipedia.org/api/rest_v1/feed/featured/${yyyy}/${mm}/${dd}`,
      { headers: { "accept": "application/json" } }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    const article = data.tfa; // Today's Featured Article
    if (!article) throw new Error("No featured article today");

    document.getElementById("wiki-loading").classList.add("hidden");

    const titleEl   = document.getElementById("wiki-title");
    const extractEl = document.getElementById("wiki-extract");
    const thumbEl   = document.getElementById("wiki-thumb");

    titleEl.textContent = article.title;
    titleEl.href        = article.content_urls?.desktop?.page ?? "#";
    extractEl.textContent = article.extract ?? "";

    const thumb = article.thumbnail ?? article.originalimage;
    if (thumb?.source) {
      thumbEl.src = thumb.source;
      thumbEl.alt = article.title;
    } else {
      thumbEl.style.display = "none";
    }

    show("wiki-article");
  } catch (err) {
    document.getElementById("wiki-loading").textContent =
      "Could not load today's featured article.";
    console.error("Wikipedia fetch failed:", err);
  }
}

// ── Utility ───────────────────────────────────────────────────────────────────

function show(id) { document.getElementById(id).classList.remove("hidden"); }
function hide(id) { document.getElementById(id).classList.add("hidden"); }

// ── Init ──────────────────────────────────────────────────────────────────────

(async () => {
  // Show which site was blocked
  const params   = new URLSearchParams(location.search);
  const siteName = params.get("site") || "This site";
  document.getElementById("site-name").textContent = siteName;

  const handle = await getStoredHandle();
  if (!handle) {
    show("no-file-msg");
    return;
  }

  await tryAutoLoad(handle);
})();

loadWikipediaArticle();

// Add task on button click or Enter key
document.getElementById("add-btn").addEventListener("click", addTask);
document.getElementById("new-task-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") addTask();
});

async function addTask() {
  const input = document.getElementById("new-task-input");
  const text  = input.value.trim();
  if (!text || !fileHandle) return;
  appendTask(fileLines, text);
  await writeFile(fileHandle, fileLines.join("\n"));
  input.value = "";
  renderTasks();
}
