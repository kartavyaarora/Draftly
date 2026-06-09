import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { storage, STORAGE_KEYS } from '../utils/storage'
import { saveApiKey, updateSettings, deleteAccount } from '../utils/api'
import { Button, Input, Select, Toggle, Divider, Alert, Badge } from '../components/UI'
import '../styles/globals.css'

function SettingsApp() {
  const [user, setUser] = useState<any>(null)
  const [apiKey, setApiKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [model, setModel] = useState('gpt-4o-mini')
  const [autoSend, setAutoSend] = useState(false)
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const [defaultTone, setDefaultTone] = useState('neutral')
  const [defaultVariants, setDefaultVariants] = useState('1')
  const [defaultCreativity, setDefaultCreativity] = useState('medium')
  const [defaultLength, setDefaultLength] = useState('medium')

  const [savingKey, setSavingKey] = useState(false)
  const [savingSettings, setSavingSettings] = useState(false)
  const [keyMsg, setKeyMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [settingsMsg, setSettingsMsg] = useState('')
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => { loadUser() }, [])
  useEffect(() => { document.documentElement.setAttribute('data-theme', theme) }, [theme])

  async function loadUser() {
    const u = await storage.get<any>(STORAGE_KEYS.USER)
    if (!u) return
    setUser(u)
    setModel(u.preferred_model || 'gpt-4o-mini')
    setAutoSend(u.auto_send || false)
    setTheme(u.theme || 'dark')
    setDefaultTone(u.default_tone || 'neutral')
    setDefaultVariants(String(u.default_variants || '1'))
    setDefaultCreativity(u.default_creativity || 'medium')
    setDefaultLength(u.default_length || 'medium')
  }

  async function handleSaveApiKey() {
    if (!apiKey.trim()) return
    setSavingKey(true)
    setKeyMsg(null)
    try {
      await saveApiKey(apiKey.trim(), model)
      setKeyMsg({ ok: true, text: 'API key verified and saved ✓' })
      setApiKey('')
      // Refresh user from storage
      await loadUser()
    } catch (e: any) {
      setKeyMsg({ ok: false, text: e.message || 'Failed to save key' })
    } finally {
      setSavingKey(false)
    }
  }

  async function handleSaveSettings() {
    setSavingSettings(true)
    try {
      const updated = await updateSettings({
        auto_send: autoSend,
        theme,
        preferred_model: model,
        default_tone: defaultTone,
        default_variants: parseInt(defaultVariants),
        default_creativity: defaultCreativity,
        default_length: defaultLength,
      })
      // Sync to local storage
      await storage.set(STORAGE_KEYS.USER, updated)
      setSettingsMsg('Saved ✓')
      setTimeout(() => setSettingsMsg(''), 2500)
    } catch (e: any) {
      setSettingsMsg('Error: ' + e.message)
    } finally {
      setSavingSettings(false)
    }
  }

  async function handleDeleteAccount() {
    setDeleting(true)
    try {
      await deleteAccount()
      await storage.clear()
      window.close()
    } catch (e: any) {
      setDeleting(false)
      setShowDeleteConfirm(false)
    }
  }

  return (
    <div style={{ maxWidth: '560px', margin: '0 auto', padding: '40px 24px' }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '32px' }}>
        <DraftlyLogo />
        <div>
          <h1 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.5px' }}>
            Draftly Settings
          </h1>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            {user ? `Signed in as ${user.email}` : 'Configure your AI email assistant'}
          </p>
        </div>
      </div>

      {/* Appearance */}
      <Section title="Appearance">
        <Toggle
          checked={theme === 'light'}
          onChange={(v) => setTheme(v ? 'light' : 'dark')}
          label="Light mode"
          description="Switch between dark and light interface"
        />
      </Section>

      {/* OpenAI API Key */}
      <Section title="OpenAI Configuration">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
          <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>API Key status:</span>
          {user?.has_openai_key
            ? <Badge color="var(--success)">Key saved ✓</Badge>
            : <Badge color="var(--error)">Not set</Badge>
          }
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end' }}>
          <div style={{ flex: 1 }}>
            <Input
              label={user?.has_openai_key ? 'Replace API Key' : 'Add API Key'}
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-proj-..."
              hint="Encrypted and stored on our server. Never in plain text."
            />
          </div>
          <Button variant="ghost" size="sm" onClick={() => setShowKey(!showKey)} style={{ marginBottom: '18px' }}>
            {showKey ? '🙈' : '👁'}
          </Button>
        </div>

        {keyMsg && <Alert type={keyMsg.ok ? 'success' : 'error'}>{keyMsg.text}</Alert>}

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <Button
            size="sm"
            onClick={handleSaveApiKey}
            loading={savingKey}
            disabled={!apiKey.trim() || savingKey}
          >
            Save & Verify Key
          </Button>
          <a
            href="https://platform.openai.com/api-keys"
            target="_blank"
            rel="noreferrer"
            style={{ fontSize: '12px', color: 'var(--accent)', textDecoration: 'none' }}
          >
            Get API key ↗
          </a>
        </div>

        <Select
          label="Preferred Model"
          value={model}
          onChange={setModel}
          options={[
            { value: 'gpt-4o-mini', label: 'GPT-4o Mini — Fast & cheap (recommended)' },
            { value: 'gpt-4o', label: 'GPT-4o — Higher quality, higher cost' },
            { value: 'gpt-3.5-turbo', label: 'GPT-3.5 Turbo — Fastest, lowest cost' },
          ]}
        />
        <p style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
          High creativity drafts automatically upgrade to GPT-4o.
        </p>
      </Section>

      {/* Draft Defaults */}
      <Section title="Draft Defaults">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <Select label="Default Tone" value={defaultTone} onChange={setDefaultTone}
            options={[
              { value: 'formal', label: 'Formal' },
              { value: 'neutral', label: 'Neutral' },
              { value: 'casual', label: 'Casual' },
            ]}
          />
          <Select label="Default Variants" value={defaultVariants} onChange={setDefaultVariants}
            options={[
              { value: '1', label: '1 variant' },
              { value: '2', label: '2 variants' },
              { value: '3', label: '3 variants' },
            ]}
          />
          <Select label="Default Creativity" value={defaultCreativity} onChange={setDefaultCreativity}
            options={[
              { value: 'low', label: 'Low' },
              { value: 'medium', label: 'Medium' },
              { value: 'high', label: 'High' },
            ]}
          />
          <Select label="Default Length" value={defaultLength} onChange={setDefaultLength}
            options={[
              { value: 'brief', label: 'Brief' },
              { value: 'medium', label: 'Medium' },
              { value: 'detailed', label: 'Detailed' },
            ]}
          />
        </div>
      </Section>

      {/* Behaviour */}
      <Section title="Behaviour">
        <Toggle
          checked={autoSend}
          onChange={setAutoSend}
          label="Auto-send"
          description="When enabled, clicking Send in Draftly sends immediately without Gmail confirm."
        />
      </Section>

      {/* Save settings */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '32px' }}>
        <Button onClick={handleSaveSettings} loading={savingSettings} style={{ flex: 1 }}>
          Save Settings
        </Button>
        {settingsMsg && (
          <Badge color={settingsMsg.startsWith('Error') ? 'var(--error)' : 'var(--success)'}>
            {settingsMsg}
          </Badge>
        )}
      </div>

      {/* Danger zone */}
      <Section title="Danger Zone">
        {!showDeleteConfirm ? (
          <div>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '10px' }}>
              Permanently delete your account and all associated data (API key, style profile, logs). This cannot be undone.
            </p>
            <Button variant="danger" size="sm" onClick={() => setShowDeleteConfirm(true)}>
              Delete Account
            </Button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <Alert type="error">Are you sure? This will delete your account and all data permanently.</Alert>
            <div style={{ display: 'flex', gap: '8px' }}>
              <Button variant="danger" size="sm" onClick={handleDeleteAccount} loading={deleting}>
                Yes, delete everything
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setShowDeleteConfirm(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </Section>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: '28px' }}>
      <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' as const, letterSpacing: '0.08em', marginBottom: '14px' }}>
        {title}
      </div>
      <div style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '16px', display: 'flex', flexDirection: 'column' as const, gap: '14px' }}>
        {children}
      </div>
    </div>
  )
}

function DraftlyLogo() {
  return (
    <svg width="36" height="36" viewBox="0 0 32 32" fill="none">
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <path d="M8 10h16M8 16h10M8 22h13" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="24" cy="22" r="4" fill="white" />
      <path d="M22.5 22l1 1 2-2" stroke="var(--accent)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const root = createRoot(document.getElementById('settings-root')!)
root.render(<SettingsApp />)
