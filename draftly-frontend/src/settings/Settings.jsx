import React, { useEffect, useState } from "react";

const send = (type, payload) =>
  new Promise((res) => chrome.runtime.sendMessage({ type, payload }, res));

const MODELS = [
  { value: "gpt-4o-mini", label: "GPT-4o Mini", desc: "Fast & cheap — great for most emails" },
  { value: "gpt-4o", label: "GPT-4o", desc: "Higher quality — best for complex threads" },
  { value: "gpt-3.5-turbo", label: "GPT-3.5 Turbo", desc: "Fastest & most affordable" },
];

export default function Settings() {
  const [settings, setSettings] = useState({
    openaiKey: "",
    model: "gpt-4o-mini",
    autoSend: false,
  });
  const [user, setUser] = useState(null);
  const [styleProfile, setStyleProfile] = useState(null);
  const [saved, setSaved] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshed, setRefreshed] = useState(false);
  const [theme, setTheme] = useState(
    localStorage.getItem("draftly_theme") || "dark"
  );

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    loadState();
  }, []);

  async function loadState() {
    const data = await send("GET_STATE");
    if (data?.settings) setSettings(data.settings);
    if (data?.user) setUser(data.user);
    if (data?.styleProfile) setStyleProfile(data.styleProfile);
  }

  async function handleSave() {
    await send("SAVE_SETTINGS", settings);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  async function handleRefreshProfile() {
    setRefreshing(true);
    await send("REFRESH_PROFILE");
    setRefreshing(false);
    setRefreshed(true);
    await loadState();
    setTimeout(() => setRefreshed(false), 2500);
  }

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    localStorage.setItem("draftly_theme", next);
  };

  return (
    <div className="settings-root">
      <aside className="sidebar">
        <div className="sidebar-logo">
          <span className="logo-star">✦</span>
          <span>Draftly</span>
        </div>
        <nav className="sidebar-nav">
          <a href="#api" className="nav-item active">API & Model</a>
          <a href="#profile" className="nav-item">Style Profile</a>
          <a href="#behaviour" className="nav-item">Behaviour</a>
          <a href="#account" className="nav-item">Account</a>
        </nav>
        <div className="sidebar-footer">
          <button className="theme-toggle" onClick={toggleTheme}>
            {theme === "dark" ? "☀ Light mode" : "☽ Dark mode"}
          </button>
        </div>
      </aside>

      <main className="settings-main">
        <div className="settings-header">
          <h1>Settings</h1>
          {user && (
            <div className="user-pill">
              <img src={user.picture} alt={user.name} referrerPolicy="no-referrer" />
              <span>{user.name}</span>
            </div>
          )}
        </div>

        {/* API Section */}
        <section className="settings-section" id="api">
          <h2>API & Model</h2>
          <p className="section-desc">
            Draftly uses your own OpenAI API key — your emails never touch our servers.
          </p>

          <div className="field-group">
            <label>OpenAI API Key</label>
            <div className="key-input-row">
              <input
                type={showKey ? "text" : "password"}
                className="input"
                placeholder="sk-proj-..."
                value={settings.openaiKey}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, openaiKey: e.target.value }))
                }
              />
              <button
                className="btn-ghost"
                onClick={() => setShowKey((v) => !v)}
              >
                {showKey ? "Hide" : "Show"}
              </button>
            </div>
            <p className="field-hint">
              Get your key from{" "}
              <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">
                platform.openai.com/api-keys
              </a>
            </p>
          </div>

          <div className="field-group">
            <label>Model</label>
            <div className="model-cards">
              {MODELS.map((m) => (
                <button
                  key={m.value}
                  className={`model-card ${settings.model === m.value ? "active" : ""}`}
                  onClick={() => setSettings((s) => ({ ...s, model: m.value }))}
                >
                  <div className="model-name">{m.label}</div>
                  <div className="model-desc">{m.desc}</div>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Style Profile Section */}
        <section className="settings-section" id="profile">
          <h2>Style Profile</h2>
          <p className="section-desc">
            Draftly analyses your sent emails to learn how you write.
          </p>

          {styleProfile ? (
            <div className="profile-display">
              <div className="profile-grid">
                <ProfileRow label="Tone" value={styleProfile.tone} />
                <ProfileRow label="Length" value={styleProfile.avgLength} />
                <ProfileRow label="Vocabulary" value={styleProfile.vocabulary} />
                <ProfileRow label="Greeting" value={styleProfile.greeting || "—"} />
                <ProfileRow label="Sign-off" value={styleProfile.signoff || "—"} />
              </div>
              {styleProfile.characteristics?.length > 0 && (
                <div className="traits">
                  <span className="traits-label">Style traits</span>
                  <div className="trait-chips">
                    {styleProfile.characteristics.map((c) => (
                      <span key={c} className="trait-chip">{c}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="empty-profile">
              No style profile yet. Save your API key and open Gmail to build one.
            </div>
          )}

          <button
            className="btn-secondary"
            onClick={handleRefreshProfile}
            disabled={refreshing || !settings.openaiKey}
          >
            {refreshing ? "Refreshing..." : refreshed ? "✓ Refreshed" : "↻ Refresh Profile"}
          </button>
        </section>

        {/* Behaviour Section */}
        <section className="settings-section" id="behaviour">
          <h2>Behaviour</h2>

          <div className="toggle-row">
            <div>
              <div className="toggle-label">Auto-send</div>
              <div className="toggle-desc">
                When enabled, clicking "Send" in Draftly sends immediately without opening Gmail compose.
              </div>
            </div>
            <button
              className={`toggle ${settings.autoSend ? "on" : ""}`}
              onClick={() =>
                setSettings((s) => ({ ...s, autoSend: !s.autoSend }))
              }
            >
              <span className="toggle-thumb" />
            </button>
          </div>
        </section>

        {/* Account Section */}
        <section className="settings-section" id="account">
          <h2>Account</h2>
          {user ? (
            <div className="account-card">
              <img src={user.picture} alt={user.name} referrerPolicy="no-referrer" className="account-avatar" />
              <div>
                <div className="account-name">{user.name}</div>
                <div className="account-email">{user.email}</div>
              </div>
            </div>
          ) : (
            <p className="muted">Not signed in.</p>
          )}
        </section>

        {/* Save Bar */}
        <div className="save-bar">
          {saved && <span className="save-confirm">✓ Settings saved</span>}
          <button className="btn-primary" onClick={handleSave}>
            Save Settings
          </button>
        </div>
      </main>
    </div>
  );
}

function ProfileRow({ label, value }) {
  return (
    <div className="profile-row">
      <span className="profile-label">{label}</span>
      <span className="profile-value">{value}</span>
    </div>
  );
}
