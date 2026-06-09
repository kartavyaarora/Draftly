import { storage, STORAGE_KEYS } from "../utils/storage";
import {
  getEmailThread,
  extractEmailBody,
  extractHeader,
} from "../utils/gmail";
import { generateDraft, sendDraft, discardDraft } from "../utils/api";

// ── State ─────────────────────────────────────────────────────────────────────
let currentSettings: any = null;
let currentUser: any = null;
let draftPanel: HTMLElement | null = null;
let currentDraftLogId: number | null = null;

// ── Init ──────────────────────────────────────────────────────────────────────
async function init() {
  await loadState();
  observeGmail();
}

async function loadState() {
  currentUser = await storage.get(STORAGE_KEYS.USER);
  currentSettings = await storage.get(STORAGE_KEYS.SETTINGS);
}

// ── Gmail Observer ────────────────────────────────────────────────────────────
function observeGmail() {
  const observer = new MutationObserver(() => injectButtons());
  observer.observe(document.body, { childList: true, subtree: true });
  injectButtons();
}

function injectButtons() {
  // Broader selectors for Gmail's modern DOM: bottom reply btn, top-right reply btn, and general tooltips
  const replyBtns = document.querySelectorAll(
    '.ams.bkH, .hB.ams, [data-tooltip="Reply"], [aria-label="Reply"]',
  );
  replyBtns.forEach((el) => {
    // In modern Gmail, appending directly to the parentElement of the button works best
    const parent = el.closest(".gK") || el.parentElement;
    if (!parent || parent.querySelector(".draftly-btn")) return;
    console.log(el.parentElement);
    const threadId = getThreadId();
    if (!threadId) return;

    parent.appendChild(createDraftlyButton(threadId));
  });
}

function getThreadId(): string | null {
  const threadEl = document.querySelector("[data-thread-perm-id]");
  if (threadEl) {
    console.log("threadEl", threadEl);
    const threadId =
      threadEl.getAttribute("data-legacy-thread-id") ||
      threadEl.getAttribute("data-thread-id");
    if (threadId) return threadId;
  }

  const altThreadEl = document.querySelector("[data-thread-id]");
  if (altThreadEl) {
    console.log("altThreadEl", altThreadEl);
    const threadId = altThreadEl.getAttribute("data-thread-id");
    if (threadId) return threadId;
  }

  const match = window.location.hash.match(
    /#(?:inbox|sent|all|label\/[^/]+)?\/([a-zA-Z0-9_-]+)/,
  );
  console.log("match", match);
  return match ? match[1] : null;
}

function createDraftlyButton(threadId: string): HTMLElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "draftly-btn";
  btn.innerHTML = `
    <svg width="13" height="13" viewBox="0 0 32 32" fill="none" style="vertical-align:middle;margin-right:5px">
      <rect width="32" height="32" rx="6" fill="#4f8ef7"/>
      <path d="M8 10h16M8 16h10M8 22h13" stroke="white" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="24" cy="22" r="4" fill="white"/>
    </svg>Draft with AI`;
  btn.style.cssText = `
    display:inline-flex;align-items:center;background:#4f8ef7;color:white;
    border:none;border-radius:6px;padding:6px 12px;font-size:12px;
    font-family:'DM Sans',sans-serif;font-weight:500;cursor:pointer;
    margin-left:6px;transition:background 0.15s;z-index:1000;position:relative;
  `;
  btn.addEventListener("mouseenter", () => {
    btn.style.background = "#6ba3ff";
  });
  btn.addEventListener("mouseleave", () => {
    btn.style.background = "#4f8ef7";
  });
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    openDraftPanel(threadId);
  });
  return btn;
}

// ── Draft Panel ───────────────────────────────────────────────────────────────
async function openDraftPanel(threadId: string) {
  await loadState();

  if (!currentUser) {
    showToast("Please sign in to Draftly first.", "error");
    return;
  }
  if (!currentSettings?.hasApiKey) {
    showToast("Add your OpenAI API key in Draftly Settings first.", "error");
    return;
  }

  if (draftPanel) draftPanel.remove();
  draftPanel = buildPanel(threadId);
  document.body.appendChild(draftPanel);
}

function buildPanel(threadId: string): HTMLElement {
  const isDark = (currentSettings?.theme || "dark") === "dark";
  const bg = isDark ? "#1a1d27" : "#ffffff";
  const border = isDark ? "#2e3348" : "#dde0f0";
  const text = isDark ? "#e8eaf6" : "#1a1d2e";
  const muted = isDark ? "#8b92b8" : "#4a5080";
  const tertiary = isDark ? "#22263a" : "#eef0f8";

  const panel = document.createElement("div");
  panel.id = "draftly-panel";
  panel.style.cssText = `
    position:fixed;bottom:24px;right:24px;width:390px;max-height:88vh;
    background:${bg};border:1px solid ${border};border-radius:12px;
    box-shadow:0 8px 40px rgba(0,0,0,0.45);z-index:99999;
    overflow:hidden;font-family:'DM Sans','Google Sans',sans-serif;
    display:flex;flex-direction:column;color:${text};
    animation:draftlySlideIn 0.2s ease;
  `;

  // Header
  const header = document.createElement("div");
  header.style.cssText = `display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid ${border};background:${tertiary};flex-shrink:0;`;
  header.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;">
      <svg width="20" height="20" viewBox="0 0 32 32" fill="none">
        <rect width="32" height="32" rx="7" fill="#4f8ef7"/>
        <path d="M8 10h16M8 16h10M8 22h13" stroke="white" stroke-width="2.2" stroke-linecap="round"/>
        <circle cx="24" cy="22" r="4" fill="white"/>
        <path d="M22.5 22l1 1 2-2" stroke="#4f8ef7" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      <span style="font-weight:700;font-size:15px;color:${text}">Draft with AI</span>
      <span style="font-size:10px;background:#4f8ef722;color:#4f8ef7;padding:2px 8px;border-radius:20px;font-weight:600;">BETA</span>
    </div>
    <button id="draftly-close" style="background:none;border:none;color:${muted};font-size:18px;cursor:pointer;padding:2px 8px;border-radius:4px;line-height:1;">✕</button>
  `;

  // Body
  const body = document.createElement("div");
  body.style.cssText = `padding:16px;overflow-y:auto;flex:1;`;
  body.id = "draftly-body";

  const d = currentSettings || {};
  body.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">
      ${sel(
        "draftly-tone",
        "Tone",
        [
          ["formal", "Formal"],
          ["neutral", "Neutral"],
          ["casual", "Casual"],
        ],
        d.defaultTone || "neutral",
        border,
        tertiary,
        text,
        muted,
      )}
      ${sel(
        "draftly-variants",
        "Variants",
        [
          ["1", "1 variant"],
          ["2", "2 variants"],
          ["3", "3 variants"],
        ],
        String(d.defaultVariants || "1"),
        border,
        tertiary,
        text,
        muted,
      )}
      ${sel(
        "draftly-creativity",
        "Creativity",
        [
          ["low", "Low"],
          ["medium", "Medium"],
          ["high", "High"],
        ],
        d.defaultCreativity || "medium",
        border,
        tertiary,
        text,
        muted,
      )}
      ${sel(
        "draftly-length",
        "Length",
        [
          ["brief", "Brief"],
          ["medium", "Medium"],
          ["detailed", "Detailed"],
        ],
        d.defaultLength || "medium",
        border,
        tertiary,
        text,
        muted,
      )}
    </div>
    <button id="draftly-generate" style="width:100%;background:#4f8ef7;color:white;border:none;border-radius:8px;padding:10px;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit;transition:background 0.15s;">
      ✨ Generate Draft
    </button>
    <div id="draftly-output" style="margin-top:14px;"></div>
  `;

  panel.appendChild(header);
  panel.appendChild(body);

  setTimeout(() => {
    panel.querySelector("#draftly-close")?.addEventListener("click", () => {
      panel.remove();
      draftPanel = null;
    });
    const genBtn = panel.querySelector(
      "#draftly-generate",
    ) as HTMLButtonElement;
    genBtn?.addEventListener("click", () => handleGenerate(threadId, panel));
    genBtn?.addEventListener("mouseenter", () => {
      genBtn.style.background = "#6ba3ff";
    });
    genBtn?.addEventListener("mouseleave", () => {
      genBtn.style.background = "#4f8ef7";
    });
  }, 0);

  return panel;
}

function sel(
  id: string,
  label: string,
  opts: [string, string][],
  def: string,
  border: string,
  bg: string,
  text: string,
  muted: string,
) {
  const options = opts
    .map(
      ([v, l]) =>
        `<option value="${v}"${v === def ? " selected" : ""}>${l}</option>`,
    )
    .join("");
  return `
    <div>
      <label style="display:block;font-size:10px;font-weight:600;color:${muted};text-transform:uppercase;letter-spacing:0.05em;margin-bottom:5px;">${label}</label>
      <select id="${id}" style="width:100%;background:${bg};color:${text};border:1px solid ${border};border-radius:6px;padding:7px 8px;font-size:12px;font-family:inherit;cursor:pointer;appearance:none;">${options}</select>
    </div>`;
}

// ── Generate ──────────────────────────────────────────────────────────────────
async function handleGenerate(threadId: string, panel: HTMLElement) {
  const output = panel.querySelector("#draftly-output") as HTMLElement;
  const genBtn = panel.querySelector("#draftly-generate") as HTMLButtonElement;

  const tone =
    (panel.querySelector("#draftly-tone") as HTMLSelectElement)?.value ||
    "neutral";
  const variants = parseInt(
    (panel.querySelector("#draftly-variants") as HTMLSelectElement)?.value ||
      "1",
  );
  const creativity =
    (panel.querySelector("#draftly-creativity") as HTMLSelectElement)?.value ||
    "medium";
  const length =
    (panel.querySelector("#draftly-length") as HTMLSelectElement)?.value ||
    "medium";

  const isDark = (currentSettings?.theme || "dark") === "dark";
  const border = isDark ? "#2e3348" : "#dde0f0";
  const tertiary = isDark ? "#22263a" : "#eef0f8";
  const text = isDark ? "#e8eaf6" : "#1a1d2e";

  genBtn.disabled = true;
  genBtn.textContent = "Generating…";
  output.innerHTML = `
    <div style="text-align:center;padding:24px;color:#8b92b8;font-size:13px;">
      <div style="margin-bottom:8px;font-size:22px;">⏳</div>
      <div style="font-weight:500;">Generating your draft…</div>
      <div style="font-size:11px;margin-top:4px;opacity:0.7;">Analysing thread + your style profile</div>
    </div>`;

  try {
    // Get Google token for thread fetch
    const googleToken = await chrome.runtime.sendMessage({
      type: "GET_AUTH_TOKEN",
    });
    if (!googleToken || googleToken.error)
      throw new Error("Not authenticated with Google");

    // Fetch thread
    const threadData = await getEmailThread(googleToken, threadId);
    console.log("threadData", threadData);
    const messages = threadData.messages || [];
    const emailThread = messages
      .map((msg: any) => {
        const from = extractHeader(msg, "From");
        const date = extractHeader(msg, "Date");
        const body = msg.snippet;
        return `From: ${from}\nDate: ${date}\n\n${body}`;
      })
      .join("\n\n---\n\n");

    // Call backend — backend handles OpenAI + style profile
    const result = await generateDraft({
      email_thread: emailThread,
      tone,
      variants,
      creativity,
      length,
      thread_id: threadId,
    });

    currentDraftLogId = result.draft_log_id;
    renderDrafts(
      result.variants,
      result.model_used,
      output,
      threadData,
      googleToken,
      border,
      tertiary,
      text,
      isDark,
    );
  } catch (err: any) {
    const isSessionExpired = err.message === "SESSION_EXPIRED";
    output.innerHTML = `
      <div style="background:rgba(245,101,101,0.1);border:1px solid rgba(245,101,101,0.4);border-radius:8px;padding:12px;color:#f56565;font-size:12px;">
        ⚠️ ${isSessionExpired ? "Session expired — please sign in again via the Draftly popup." : err.message || "Failed to generate draft"}
      </div>`;
  } finally {
    genBtn.disabled = false;
    genBtn.textContent = "✨ Generate Draft";
  }
}

// ── Render Drafts ─────────────────────────────────────────────────────────────
function renderDrafts(
  drafts: string[],
  modelUsed: string,
  output: HTMLElement,
  threadData: any,
  googleToken: string,
  border: string,
  tertiary: string,
  text: string,
  isDark: boolean,
) {
  output.innerHTML = "";

  // Model badge
  const modelBadge = document.createElement("div");
  modelBadge.style.cssText = `font-size:10px;color:#8b92b8;margin-bottom:8px;text-align:right;`;
  modelBadge.textContent = `Model: ${modelUsed}`;
  output.appendChild(modelBadge);

  // Variant tabs
  if (drafts.length > 1) {
    const tabs = document.createElement("div");
    tabs.style.cssText = `display:flex;gap:6px;margin-bottom:10px;`;
    drafts.forEach((_, i) => {
      const tab = document.createElement("button");
      tab.textContent = `Variant ${i + 1}`;
      tab.style.cssText = `flex:1;padding:6px;border-radius:6px;font-size:12px;font-family:inherit;cursor:pointer;font-weight:500;transition:all 0.15s;border:1px solid ${i === 0 ? "#4f8ef7" : border};background:${i === 0 ? "#4f8ef7" : tertiary};color:${i === 0 ? "white" : "#8b92b8"};`;
      tab.addEventListener("click", () => {
        tabs.querySelectorAll("button").forEach((b: any, bi) => {
          b.style.background = bi === i ? "#4f8ef7" : tertiary;
          b.style.color = bi === i ? "white" : "#8b92b8";
          b.style.borderColor = bi === i ? "#4f8ef7" : border;
        });
        (output.querySelector("textarea") as HTMLTextAreaElement).value =
          drafts[i];
      });
      tabs.appendChild(tab);
    });
    output.appendChild(tabs);
  }

  // Editable textarea
  const ta = document.createElement("textarea");
  ta.value = drafts[0];
  ta.style.cssText = `width:100%;min-height:150px;resize:vertical;background:${tertiary};color:${text};border:1px solid ${border};border-radius:8px;padding:10px;font-size:13px;font-family:inherit;line-height:1.6;outline:none;`;
  ta.addEventListener("focus", () => {
    ta.style.borderColor = "#4f8ef7";
  });
  ta.addEventListener("blur", () => {
    ta.style.borderColor = border;
  });
  output.appendChild(ta);

  // Action buttons
  const actions = document.createElement("div");
  actions.style.cssText = `display:flex;gap:8px;margin-top:10px;`;

  const sendBtn = document.createElement("button");
  sendBtn.textContent = currentSettings?.autoSend
    ? "📨 Send Now"
    : "📨 Insert & Send";
  sendBtn.style.cssText = `flex:1;background:#3ecf8e;color:white;border:none;border-radius:8px;padding:10px;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit;transition:background 0.15s;`;
  sendBtn.addEventListener("mouseenter", () => {
    sendBtn.style.background = "#2db87a";
  });
  sendBtn.addEventListener("mouseleave", () => {
    sendBtn.style.background = "#3ecf8e";
  });
  sendBtn.addEventListener("click", () =>
    handleSend(ta.value, threadData, googleToken, sendBtn),
  );

  const discardBtn = document.createElement("button");
  discardBtn.textContent = "Discard";
  discardBtn.style.cssText = `padding:10px 14px;background:${tertiary};color:#8b92b8;border:1px solid ${border};border-radius:8px;font-size:13px;cursor:pointer;font-family:inherit;transition:opacity 0.15s;`;
  discardBtn.addEventListener("click", async () => {
    if (currentDraftLogId)
      await discardDraft(currentDraftLogId).catch(() => {});
    output.innerHTML = "";
    currentDraftLogId = null;
  });

  actions.appendChild(sendBtn);
  actions.appendChild(discardBtn);
  output.appendChild(actions);

  // Auto-send notice
  if (currentSettings?.autoSend) {
    const notice = document.createElement("div");
    notice.style.cssText = `font-size:10px;color:#8b92b8;margin-top:6px;text-align:center;`;
    notice.textContent = "⚡ Auto-send is ON — email will send immediately";
    output.appendChild(notice);
  }
}

// ── Send ──────────────────────────────────────────────────────────────────────
async function handleSend(
  draftText: string,
  threadData: any,
  googleToken: string,
  sendBtn: HTMLButtonElement,
) {
  const messages = threadData.messages || [];
  const lastMsg = messages[messages.length - 1];
  if (!lastMsg) return;

  const fromHeader = extractHeader(lastMsg, "From");
  const subject = extractHeader(lastMsg, "Subject");
  const messageId = extractHeader(lastMsg, "Message-ID");
  const references = extractHeader(lastMsg, "References");
  const toMatch = fromHeader.match(/<(.+?)>/);
  const to = toMatch ? toMatch[1] : fromHeader;

  sendBtn.disabled = true;
  sendBtn.textContent = "Sending…";

  try {
    if (currentSettings?.autoSend) {
      // Backend sends directly via Gmail API
      await sendDraft({
        draft_log_id: currentDraftLogId!,
        access_token: googleToken,
        to,
        subject,
        body: draftText,
        thread_id: threadData.id,
        in_reply_to: messageId,
        references,
      });
      showToast("Reply sent! ✓", "success");
      if (draftPanel) {
        draftPanel.remove();
        draftPanel = null;
      }
    } else {
      // Insert into Gmail compose for user to confirm
      await insertIntoGmailCompose(draftText);
      console.log("Draft inserted into Gmail compose");
      showToast("Draft inserted — press Send in Gmail to confirm.", "info");
    }
    sendBtn.disabled = false;
    sendBtn.textContent = "✨ Generate Again";
    sendBtn.addEventListener("click", () =>
      handleGenerate(threadData.id, draftPanel!)
    );
    currentDraftLogId = null;
  } catch (err: any) {
    showToast("Send failed: " + (err.message || "Unknown error"), "error");
    sendBtn.disabled = false;
    sendBtn.textContent = "📨 Insert & Send";
  }
}

async function insertIntoGmailCompose(text: string) {
  const replyBtn = document.querySelector(
    '[data-tooltip="Reply"]',
  ) as HTMLElement;
  if (replyBtn) replyBtn.click();
  else{
    console.log("No reply button found with tooltip selector, trying aria-label selector");
    const altReplyBtn = document.querySelector(
      '[aria-label="Reply"]',
    ) as HTMLElement;
    if (altReplyBtn) altReplyBtn.click();
  }
  await new Promise((r) => setTimeout(r, 800));
  const compose = document.querySelector(
    '[contenteditable="true"][aria-label*="Message Body"], [contenteditable="true"][aria-label*="Message Body"], .Am.Al.editable',
  ) as HTMLElement;
  if (compose) {
    compose.focus();
    compose.innerText = text;
    compose.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

// ── Toast ─────────────────────────────────────────────────────────────────────
function showToast(msg: string, type: "success" | "error" | "info" = "info") {
  document.querySelector("#draftly-toast")?.remove();
  const colors = { success: "#3ecf8e", error: "#f56565", info: "#4f8ef7" };
  const toast = document.createElement("div");
  toast.id = "draftly-toast";
  toast.textContent = msg;
  toast.style.cssText = `position:fixed;bottom:80px;right:24px;background:${colors[type]};color:white;padding:10px 16px;border-radius:8px;font-family:'DM Sans',sans-serif;font-size:13px;font-weight:500;z-index:999999;box-shadow:0 4px 16px rgba(0,0,0,0.3);`;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

init();
