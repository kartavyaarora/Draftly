import React, { useState, useEffect, useCallback } from "react";
import { createRoot } from "react-dom/client";
import "./content.css";

const send = (type, payload) =>
  new Promise((res) => chrome.runtime.sendMessage({ type, payload }, res));

// ─── Main Panel Component ─────────────────────────────────────────────────────

function DraftlyPanel({ threadId, subject, toEmail, onClose }) {
  const [step, setStep] = useState("config"); // config | generating | results
  const [config, setConfig] = useState({
    tone: "Neutral",
    variants: 1,
    creativity: "Medium",
    length: "Medium",
  });
  const [drafts, setDrafts] = useState([]);
  const [activeTab, setActiveTab] = useState(0);
  const [editedDraft, setEditedDraft] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [theme, setTheme] = useState(
    localStorage.getItem("draftly_theme") || "dark"
  );

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  async function generate() {
    setStep("generating");
    setError("");
    const threadRes = await send("GET_THREAD", { threadId });
    if (threadRes?.error) {
      setError(threadRes.error);
      setStep("config");
      return;
    }
    const res = await send("GENERATE_DRAFTS", {
      emailThread: threadRes.thread,
      tone: config.tone,
      variants: config.variants,
      creativity: config.creativity,
      length: config.length,
    });
    if (res?.error) {
      setError(res.error);
      setStep("config");
      return;
    }
    setDrafts(res.drafts);
    setEditedDraft(res.drafts[0] || "");
    setActiveTab(0);
    setStep("results");
  }

  async function handleSend() {
    setSending(true);
    setError("");
    const res = await send("SEND_REPLY", {
      threadId,
      toEmail,
      subject,
      body: editedDraft,
    });
    setSending(false);
    if (res?.error) {
      setError(res.error);
    } else {
      setSent(true);
      setTimeout(onClose, 2000);
    }
  }

  function switchTab(i) {
    setActiveTab(i);
    setEditedDraft(drafts[i]);
  }

  return (
    <div className="dl-panel" data-theme={theme}>
      <div className="dl-panel-header">
        <div className="dl-logo">
          <span className="dl-logo-star">✦</span>
          <span className="dl-logo-name">Draftly</span>
        </div>
        <div className="dl-header-right">
          <button
            className="dl-icon-btn"
            onClick={() =>
              setTheme((t) => {
                const next = t === "dark" ? "light" : "dark";
                localStorage.setItem("draftly_theme", next);
                return next;
              })
            }
          >
            {theme === "dark" ? "☀" : "☽"}
          </button>
          <button className="dl-icon-btn" onClick={onClose}>✕</button>
        </div>
      </div>

      {error && <div className="dl-error">{error}</div>}

      {sent && (
        <div className="dl-success">
          ✓ Reply sent successfully!
        </div>
      )}

      {step === "config" && (
        <div className="dl-config">
          <p className="dl-label-top">Configure your reply</p>

          <div className="dl-field">
            <label>Tone</label>
            <div className="dl-pills">
              {["Formal", "Neutral", "Casual"].map((t) => (
                <button
                  key={t}
                  className={`dl-pill ${config.tone === t ? "active" : ""}`}
                  onClick={() => setConfig((c) => ({ ...c, tone: t }))}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="dl-field">
            <label>Length</label>
            <div className="dl-pills">
              {["Brief", "Medium", "Detailed"].map((l) => (
                <button
                  key={l}
                  className={`dl-pill ${config.length === l ? "active" : ""}`}
                  onClick={() => setConfig((c) => ({ ...c, length: l }))}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <div className="dl-field">
            <label>Creativity</label>
            <div className="dl-pills">
              {["Low", "Medium", "High"].map((cr) => (
                <button
                  key={cr}
                  className={`dl-pill ${config.creativity === cr ? "active" : ""}`}
                  onClick={() => setConfig((c) => ({ ...c, creativity: cr }))}
                >
                  {cr}
                </button>
              ))}
            </div>
          </div>

          <div className="dl-field">
            <label>Variants</label>
            <div className="dl-pills">
              {[1, 2, 3].map((v) => (
                <button
                  key={v}
                  className={`dl-pill ${config.variants === v ? "active" : ""}`}
                  onClick={() => setConfig((c) => ({ ...c, variants: v }))}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          <button className="dl-btn-generate" onClick={generate}>
            Generate Draft{config.variants > 1 ? "s" : ""}
          </button>
        </div>
      )}

      {step === "generating" && (
        <div className="dl-generating">
          <div className="dl-spinner" />
          <p>Crafting your reply...</p>
          <span className="dl-muted">Analysing your style</span>
        </div>
      )}

      {step === "results" && (
        <div className="dl-results">
          {drafts.length > 1 && (
            <div className="dl-tabs">
              {drafts.map((_, i) => (
                <button
                  key={i}
                  className={`dl-tab ${activeTab === i ? "active" : ""}`}
                  onClick={() => switchTab(i)}
                >
                  Variant {i + 1}
                </button>
              ))}
            </div>
          )}

          <textarea
            className="dl-textarea"
            value={editedDraft}
            onChange={(e) => setEditedDraft(e.target.value)}
            rows={8}
            placeholder="Your draft will appear here..."
          />

          <div className="dl-result-actions">
            <button
              className="dl-btn-back"
              onClick={() => setStep("config")}
            >
              ← Regenerate
            </button>
            <button
              className="dl-btn-send"
              onClick={handleSend}
              disabled={sending || sent}
            >
              {sending ? "Sending..." : sent ? "✓ Sent" : "Send Reply"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Gmail Injection ──────────────────────────────────────────────────────────

function injectButton(replyBar, threadId, subject, toEmail) {
  if (replyBar.querySelector(".dl-trigger-btn")) return;

  const btn = document.createElement("button");
  btn.className = "dl-trigger-btn";
  btn.innerHTML = `<span class="dl-trigger-star">✦</span> Draft with AI`;
  replyBar.prepend(btn);

  let panelRoot = null;
  let container = null;

  btn.addEventListener("click", () => {
    if (container) {
      container.remove();
      container = null;
      panelRoot = null;
      return;
    }

    container = document.createElement("div");
    container.className = "dl-panel-container";

    const emailView = replyBar.closest(".nH") || document.body;
    emailView.appendChild(container);

    panelRoot = createRoot(container);
    panelRoot.render(
      <DraftlyPanel
        threadId={threadId}
        subject={subject}
        toEmail={toEmail}
        onClose={() => {
          container?.remove();
          container = null;
          panelRoot = null;
        }}
      />
    );
  });
}

function getThreadInfo(emailEl) {
  const threadId =
    window.location.hash.match(/[#/]([a-f0-9]{16})/)?.[1] ||
    document.querySelector("[data-thread-id]")?.dataset.threadId ||
    "";

  const subjectEl = document.querySelector("h2.hP");
  const subject = subjectEl?.textContent?.trim() || "(No Subject)";

  const senderEl = emailEl?.querySelector(".gD") || emailEl?.querySelector("[email]");
  const toEmail = senderEl?.getAttribute("email") || "";

  return { threadId, subject, toEmail };
}

function scanAndInject() {
  // Find all reply toolbar areas in Gmail
  const replyBars = document.querySelectorAll(".btC, .aDh, .adn");
  replyBars.forEach((bar) => {
    const emailEl = bar.closest(".gs") || bar.closest(".adn");
    const { threadId, subject, toEmail } = getThreadInfo(emailEl);
    if (threadId) {
      injectButton(bar, threadId, subject, toEmail);
    }
  });
}

// Observe DOM changes (Gmail is a SPA)
const observer = new MutationObserver(() => {
  scanAndInject();
});

observer.observe(document.body, { childList: true, subtree: true });

// Initial scan
setTimeout(scanAndInject, 1500);
