import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { storage, STORAGE_KEYS } from "../utils/storage";
import { updateSettings, deleteAccount, getDraftStats } from "../utils/api";
import {
  Button,
  Spinner,
  Toggle,
  Badge,
  Divider,
  Alert,
} from "../components/UI";
import "../styles/globals.css";

type View = "loading" | "consent" | "login" | "home";

interface User {
  email: string;
  name: string;
  picture_url: string;
  has_openai_key: boolean;
  preferred_model: string;
  auto_send: boolean;
  theme: "dark" | "light";
  default_tone: string;
  default_variants: number;
  default_creativity: string;
  default_length: string;
  style_profile?: any;
}

interface Stats {
  total_generated: number;
  total_sent: number;
  total_discarded: number;
  total_tokens_used: number;
}

function App() {
  const [view, setView] = useState<View>("loading");
  const [user, setUser] = useState<User | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);
  const [error, setError] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [extractMsg, setExtractMsg] = useState("");
  const [stats, setStats] = useState<Stats | null>(null);
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    initApp();
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  async function initApp() {
    const consent = await storage.get<boolean>(STORAGE_KEYS.CONSENT_GIVEN);
    if (!consent) {
      setView("consent");
      return;
    }

    const res = await chrome.runtime.sendMessage({ type: "CHECK_AUTH" });
    if (res?.isLoggedIn && res.user) {
      setUser(res.user);
      setTheme(res.user.theme || "dark");
      loadStats();
      setView("home");
    } else {
      if (res?.reason === "session_expired")
        setError("Session expired. Please sign in again.");
      setView("login");
    }
  }

  async function loadStats() {
    try {
      const s = await getDraftStats();
      setStats(s);
    } catch {}
  }

  async function handleConsent() {
    await storage.set(STORAGE_KEYS.CONSENT_GIVEN, true);
    setView("login");
  }

  async function handleLogin() {
    setLoginLoading(true);
    setError("");
    try {
      const res = await chrome.runtime.sendMessage({ type: "LOGIN" });
      if (res?.error) throw new Error(res.error);
      setUser(res.user);
      setTheme(res.user.theme || "dark");
      loadStats();
      setView("home");
    } catch (e: any) {
      setError(e.message || "Login failed. Try again.");
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleLogout() {
    await chrome.runtime.sendMessage({ type: "LOGOUT" });
    setUser(null);
    setStats(null);
    setView("login");
  }

  async function handleExtractStyle() {
    setExtracting(true);
    setExtractMsg("Queuing style extraction…");
    try {
      const res = await chrome.runtime.sendMessage({ type: "EXTRACT_STYLE" });
      if (res?.success) {
        setExtractMsg(
          "✓ Running in background — takes ~30s. Refresh to see results.",
        );
      } else {
        setExtractMsg("Failed: " + (res?.error || "Unknown error"));
      }
    } finally {
      setExtracting(false);
      setTimeout(() => setExtractMsg(""), 6000);
    }
  }

  async function toggleAutoSend(val: boolean) {
    if (!user) return;
    try {
      const updated = await updateSettings({ auto_send: val });
      setUser(updated);
    } catch {}
  }

  async function toggleTheme() {
    if (!user) return;
    const newTheme = theme === "dark" ? "light" : "dark";
    setTheme(newTheme);
    try {
      await updateSettings({ theme: newTheme });
    } catch {}
  }

  function openSettings() {
    chrome.tabs.create({ url: chrome.runtime.getURL("settings.html") });
  }

  // ── VIEWS ──────────────────────────────────────────────────────────────────

  if (view === "loading") {
    return (
      <div style={styles.center}>
        <Spinner size={24} color="var(--accent)" />
      </div>
    );
  }

  if (view === "consent") {
    return (
      <div style={styles.page}>
        <div style={styles.logo}>
          <DraftlyLogo />
          <span style={styles.logoText}>Draftly</span>
        </div>
        <div style={{ marginTop: "24px" }}>
          <h2 style={styles.heading}>Before you start</h2>
          <p
            style={{
              color: "var(--text-secondary)",
              fontSize: "13px",
              lineHeight: 1.6,
              marginTop: "10px",
            }}
          >
            To generate personalised replies, Draftly will:
          </p>
          <div
            style={{
              marginTop: "14px",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            {[
              ["📬", "Read your Gmail inbox to fetch email threads"],
              ["📤", "Analyse your sent emails to learn your writing style"],
              [
                "🔐",
                "Store your OpenAI key encrypted on our server — never in plain text",
              ],
              ["🚫", "Never store your email content — only style metadata"],
            ].map(([icon, text]) => (
              <div
                key={String(text)}
                style={{
                  display: "flex",
                  gap: "10px",
                  alignItems: "flex-start",
                }}
              >
                <span style={{ fontSize: "16px", flexShrink: 0 }}>{icon}</span>
                <span
                  style={{
                    fontSize: "12px",
                    color: "var(--text-secondary)",
                    lineHeight: 1.5,
                  }}
                >
                  {text}
                </span>
              </div>
            ))}
          </div>
          <Divider />
          <p
            style={{
              fontSize: "11px",
              color: "var(--text-muted)",
              lineHeight: 1.5,
            }}
          >
            Your email content is never stored. Style extraction runs on our
            backend using your own OpenAI API key.
          </p>
          <Button
            style={{ width: "100%", marginTop: "16px" }}
            onClick={handleConsent}
          >
            I understand, continue
          </Button>
        </div>
      </div>
    );
  }

  if (view === "login") {
    return (
      <div style={styles.page}>
        <div style={styles.logo}>
          <DraftlyLogo />
          <span style={styles.logoText}>Draftly</span>
        </div>
        <p
          style={{
            color: "var(--text-secondary)",
            fontSize: "13px",
            marginTop: "8px",
          }}
        >
          AI-powered Gmail replies that sound like you.
        </p>
        <div style={{ marginTop: "32px" }}>
          {error && (
            <>
              <Alert type="error">{error}</Alert>
              <div style={{ height: "12px" }} />
            </>
          )}
          <Button
            style={{ width: "100%", gap: "10px" }}
            onClick={handleLogin}
            loading={loginLoading}
          >
            <GoogleIcon /> Sign in with Google
          </Button>
        </div>
        <p
          style={{
            fontSize: "11px",
            color: "var(--text-muted)",
            marginTop: "16px",
            textAlign: "center",
          }}
        >
          We only request Gmail read & send permissions.
        </p>
      </div>
    );
  }

  if (view === "home" && user) {
    const hasProfile = !!user.style_profile;

    return (
      <div style={styles.page}>
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "16px",
          }}
        >
          <div style={styles.logo}>
            <DraftlyLogo size={20} />
            <span style={{ ...styles.logoText, fontSize: "16px" }}>
              Draftly
            </span>
          </div>
          <div style={{ display: "flex", gap: "6px" }}>
            <IconBtn onClick={toggleTheme} title="Toggle theme">
              {theme === "dark" ? "☀️" : "🌙"}
            </IconBtn>
            <IconBtn onClick={openSettings} title="Settings">
              ⚙️
            </IconBtn>
          </div>
        </div>

        {/* User card */}
        <div style={styles.card}>
          {user.picture_url && (
            <img
              src={user.picture_url}
              alt=""
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "50%",
                border: "2px solid var(--border)",
              }}
            />
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={styles.userName}>{user.name}</div>
            <div style={styles.userEmail}>{user.email}</div>
          </div>
          <Badge color="var(--success)">Connected</Badge>
        </div>

        <Divider />

        {/* API Key warning */}
        {!user.has_openai_key && (
          <>
            <Alert type="error">
              No OpenAI API key.{" "}
              <span
                style={{ textDecoration: "underline", cursor: "pointer" }}
                onClick={openSettings}
              >
                Add it in Settings →
              </span>
            </Alert>
            <div style={{ height: "12px" }} />
          </>
        )}

        {/* Style Profile */}
        <div style={styles.card}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span
              style={{
                fontWeight: 600,
                fontSize: "12px",
                whiteSpace: "nowrap",
              }}
            >
              Style Profile
            </span>
            {hasProfile ? (
              <Badge color="var(--success)">Active</Badge>
            ) : (
              <Badge color="var(--warning)">Not built</Badge>
            )}
          </div>
          {extractMsg && (
            <div
              style={{
                fontSize: "11px",
                color: extractMsg.includes("Failed")
                  ? "var(--error)"
                  : "var(--success)",
                marginTop: "6px",
              }}
            >
              {extractMsg}
            </div>
          )}
          <Button
            variant="secondary"
            size="sm"
            style={{ width: "100%" }}
            onClick={handleExtractStyle}
            loading={extracting}
            disabled={!user.has_openai_key || extracting}
          >
            {hasProfile ? "🔄 Refresh Profile" : "✨ Build Style Profile"}
          </Button>
        </div>
        <div style={{ ...styles.card, marginTop: "6px" }}>
          {hasProfile ? (
            <div
              style={{
                fontSize: "12px",
                color: "var(--text-secondary)",
                display: "flex",
                flexWrap: "wrap",
                gap: "10px",
                whiteSpace: "nowrap",
              }}
            >
              {console.log(user)}
              <span>
                Tone:{" "}
                <strong style={{ color: "var(--text-primary)" }}>
                  {user.style_profile.tone_leaning}
                </strong>
              </span>
              <span>
                Length:{" "}
                <strong style={{ color: "var(--text-primary)" }}>
                  {user.style_profile.avg_length}
                </strong>
              </span>
              <span>
                Based on{" "}
                <strong style={{ color: "var(--text-primary)" }}>
                  {user.style_profile.sent_email_count_at_extraction}
                </strong>{" "}
                sent emails
              </span>
            </div>
          ) : (
            <p
              style={{
                fontSize: "12px",
                color: "var(--text-muted)",
                marginBottom: "4px",
              }}
            >
              Build your profile so drafts sound like you.
            </p>
          )}
        </div>

        <Divider />

        {/* Stats */}
        {stats && (
          <>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "8px",
                marginBottom: "12px",
              }}
            >
              {[
                {
                  label: "Generated",
                  value: stats.total_generated,
                  color: "var(--accent)",
                },
                {
                  label: "Sent",
                  value: stats.total_sent,
                  color: "var(--success)",
                },
                {
                  label: "Discarded",
                  value: stats.total_discarded,
                  color: "var(--text-muted)",
                },
                {
                  label: "Tokens used",
                  value: stats.total_tokens_used.toLocaleString(),
                  color: "var(--warning)",
                },
              ].map(({ label, value, color }) => (
                <div
                  key={label}
                  style={{
                    background: "var(--bg-secondary)",
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius-sm)",
                    padding: "10px 12px",
                  }}
                >
                  <div style={{ fontSize: "18px", fontWeight: 700, color }}>
                    {value}
                  </div>
                  <div
                    style={{
                      fontSize: "10px",
                      color: "var(--text-muted)",
                      marginTop: "2px",
                    }}
                  >
                    {label}
                  </div>
                </div>
              ))}
            </div>
            <Divider />
          </>
        )}

        {/* Auto-send toggle */}
        <Toggle
          checked={user.auto_send}
          onChange={toggleAutoSend}
          label="Auto-send"
          description="Send immediately on clicking Send (skips Gmail confirm)"
        />

        <Divider />

        {/* Open Gmail CTA */}
        <div
          style={{
            background: "var(--accent-muted)",
            border: "1px solid var(--accent)",
            borderRadius: "var(--radius)",
            padding: "12px",
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: "20px", marginBottom: "6px" }}>📬</div>
          <p
            style={{
              fontSize: "12px",
              color: "var(--accent)",
              fontWeight: 500,
            }}
          >
            Open Gmail and click <strong>"Draft with AI"</strong> next to any
            reply button.
          </p>
        </div>

        {/* Logout */}
        <Button
          variant="ghost"
          size="sm"
          style={{
            width: "100%",
            marginTop: "12px",
            color: "var(--text-muted)",
          }}
          onClick={handleLogout}
        >
          Sign out
        </Button>
      </div>
    );
  }

  return null;
}

// ── Sub-components ────────────────────────────────────────────────────────────
function IconBtn({
  onClick,
  title,
  children,
}: {
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      style={{
        background: "var(--bg-tertiary)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius-sm)",
        padding: "5px 8px",
        color: "var(--text-secondary)",
        fontSize: "14px",
        cursor: "pointer",
      }}
    >
      {children}
    </button>
  );
}

function DraftlyLogo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <path
        d="M8 10h16M8 16h10M8 22h13"
        stroke="white"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="24" cy="22" r="4" fill="white" />
      <path
        d="M22.5 22l1 1 2-2"
        stroke="var(--accent)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
const styles = {
  page: {
    padding: "20px",
    minHeight: "480px",
    display: "flex" as const,
    flexDirection: "column" as const,
  },
  center: {
    display: "flex" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    height: "480px",
  },
  logo: { display: "flex" as const, alignItems: "center" as const, gap: "8px" },
  logoText: {
    fontSize: "20px",
    fontWeight: 700,
    color: "var(--text-primary)",
    letterSpacing: "-0.5px",
  },
  heading: { fontSize: "16px", fontWeight: 700, color: "var(--text-primary)" },
  card: {
    background: "var(--bg-secondary)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius)",
    padding: "12px",
    display: "flex" as const,
    alignItems: "center" as const,
    gap: "10px",
  },
  userName: {
    fontWeight: 600,
    fontSize: "13px",
    color: "var(--text-primary)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
  },
  userEmail: {
    fontSize: "11px",
    color: "var(--text-muted)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
  },
};

const root = createRoot(document.getElementById("popup-root")!);
root.render(<App />);
