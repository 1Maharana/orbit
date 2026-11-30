import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Orbit, LayoutDashboard, CircleDot, AppWindow, Palette, Keyboard, Settings,
  Search, ChevronRight, Minimize2, X, Globe, Code2, Terminal, Folder,
  Image, Music2, Mail, Monitor, Volume2, Sun, Check, RotateCcw, SlidersHorizontal,
} from "lucide-react";
import "./Dashboard.css";

type LauncherItem = {
  id: string;
  label: string;
  target: string;
  enabled: boolean;
};

type OrbitPreferences = {
  volume_sensitivity: number;
  brightness_sensitivity: number;
  accent_color: string;
  animations: boolean;
};

type LauncherConfig = {
  items: LauncherItem[];
  preferences: OrbitPreferences;
};

const DEFAULT_PREFERENCES: OrbitPreferences = {
  volume_sensitivity: 4,
  brightness_sensitivity: 4,
  accent_color: "#8b7cff",
  animations: true,
};

const navigation = [
  { name: "Overview", icon: LayoutDashboard },
  { name: "Radial Menu", icon: CircleDot },
  { name: "Applications", icon: AppWindow },
  { name: "Controls", icon: SlidersHorizontal },
  { name: "Appearance", icon: Palette },
  { name: "Shortcuts", icon: Keyboard },
  { name: "General", icon: Settings },
];

const iconMap = {
  browser: Globe,
  code: Code2,
  terminal: Terminal,
  files: Folder,
  design: Image,
  music: Music2,
  settings: Settings,
  mail: Mail,
};

function Dashboard() {
  const appWindow = getCurrentWindow();
  const [sections, setSections] = useState<LauncherItem[]>([]);
  const [preferences, setPreferences] = useState<OrbitPreferences>(DEFAULT_PREFERENCES);
  const [activePage, setActivePage] = useState("Overview");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    invoke<Partial<LauncherConfig>>("get_launcher_config")
      .then((config) => {
        if (cancelled) return;
        setSections(config.items ?? []);
        setPreferences({ ...DEFAULT_PREFERENCES, ...(config.preferences ?? {}) });
      })
      .catch((err) => setError(String(err)))
      .finally(() => setLoading(false));
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    appWindow.onCloseRequested(async (event) => {
      event.preventDefault();
      await appWindow.hide();
    }).then((stop) => {
      if (cancelled) stop();
      else unlisten = stop;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [appWindow]);

  const updateSection = (index: number, changes: Partial<LauncherItem>) => {
    setSections((current) => current.map((item, i) => i === index ? { ...item, ...changes } : item));
    setNotice("");
  };

  const updatePreference = <K extends keyof OrbitPreferences,>(key: K, value: OrbitPreferences[K]) => {
    setPreferences((current) => ({ ...current, [key]: value }));
    setNotice("");
  };

  const browseApplication = async (index: number) => {
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: "Windows Applications", extensions: ["exe"] }],
      });
      if (typeof selected === "string") updateSection(index, { target: selected, enabled: true });
    } catch (err) {
      setError(String(err));
    }
  };

  const saveChanges = async () => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await invoke("save_launcher_config", {
        config: { items: sections, preferences },
      });
      setNotice("Your Orbit settings have been saved.");
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  const closeWindow = async () => appWindow.hide();
  const minimizeWindow = async () => appWindow.minimize();
  const filteredSections = useMemo(
    () => sections.filter((item) => item.label.toLowerCase().includes(search.toLowerCase())),
    [sections, search],
  );
  const enabledCount = sections.filter((item) => item.enabled && item.target.trim()).length;

  return (
    <main className="dashboard">
      <header className="dashboard-titlebar">
        <div className="dashboard-brand">
          <div className="brand-icon"><Orbit size={21} /></div>
          <span>ORBIT</span><span className="brand-divider">/</span>
          <span className="brand-subtitle">Control Centre</span>
        </div>
        <div className="window-controls">
          <button onClick={minimizeWindow} aria-label="Minimize"><Minimize2 size={15} /></button>
          <button onClick={closeWindow} aria-label="Close"><X size={17} /></button>
        </div>
      </header>

      <div className="dashboard-layout">
        <aside className="dashboard-sidebar">
          <div className="sidebar-label">WORKSPACE</div>
          <nav>
            {navigation.map((item) => {
              const Icon = item.icon;
              return (
                <button key={item.name} className={`nav-item ${activePage === item.name ? "nav-active" : ""}`} onClick={() => setActivePage(item.name)}>
                  <Icon size={18} /><span>{item.name}</span>
                  {activePage === item.name && <ChevronRight size={15} className="nav-chevron" />}
                </button>
              );
            })}
          </nav>
          <div className="sidebar-bottom">
            <div className="sidebar-status"><span className="status-dot" /><span>Orbit is ready</span></div>
            <span className="version-label">VERSION 0.2.0 · LOCAL CONFIG</span>
          </div>
        </aside>

        <section className="dashboard-content">
          {activePage === "Overview" && (
            <>
              <div className="page-heading">
                <div><div className="eyebrow">YOUR WORKSPACE</div><h1>Welcome to Orbit.</h1><p>Your shortcuts, controls and experience in one place.</p></div>
                <div className="heading-orbit"><Orbit size={43} /></div>
              </div>
              <div className="overview-cards">
                <div className="overview-card"><div className="card-icon purple"><CircleDot size={20} /></div><div className="card-number">08</div><div className="card-caption">Radial sections</div></div>
                <div className="overview-card"><div className="card-icon blue"><AppWindow size={20} /></div><div className="card-number">{loading ? "—" : String(enabledCount).padStart(2, "0")}</div><div className="card-caption">Active app targets</div></div>
                <div className="overview-card"><div className="card-icon green"><Keyboard size={20} /></div><div className="card-number shortcut-number">Alt + N</div><div className="card-caption">Radial activation</div></div>
              </div>
              <div className="content-panel">
                <div className="panel-heading"><div><h2>Control shortcuts</h2><p>Quick access to Orbit's desktop controls.</p></div></div>
                <div className="shortcut-grid">
                  <div className="shortcut-tile"><CircleDot /><div><strong>Radial launcher</strong><span>Hold Alt + N</span></div></div>
                  <div className="shortcut-tile"><Volume2 /><div><strong>System volume</strong><span>Hold Alt + V</span></div></div>
                  <div className="shortcut-tile"><Sun /><div><strong>Display brightness</strong><span>Hold Alt + B</span></div></div>
                  <div className="shortcut-tile"><Settings /><div><strong>Settings</strong><span>Alt + Shift + N</span></div></div>
                </div>
              </div>
              <p className="dashboard-footnote">Changes made in the dashboard are stored in Orbit's local configuration.</p>
            </>
          )}

          {activePage === "Radial Menu" && (
            <>
              <PageHeading eyebrow="CUSTOMIZATION" title="Radial Menu" description="Manage the eight sections of your Orbit launcher." />
              <div className="content-panel settings-panel">
                <div className="panel-heading"><div><h2>Launcher behaviour</h2><p>The radial launcher currently uses eight fixed positions.</p></div></div>
                <div className="setting-row"><div><strong>Number of sections</strong><span>Eight sections are supported by the current launcher.</span></div><span className="setting-value">08</span></div>
                <div className="setting-row"><div><strong>Activation gesture</strong><span>Hold the shortcut to display the radial menu.</span></div><kbd>Alt + N</kbd></div>
                <div className="setting-row"><div><strong>Selection method</strong><span>Move the pointer in the direction of a section, then release.</span></div><span className="setting-value">Directional</span></div>
              </div>
              <div className="content-panel settings-panel">
                <div className="panel-heading"><div><h2>Section status</h2><p>Enable or disable individual positions under Applications.</p></div></div>
                <div className="mini-section-grid">{sections.map((item) => <div className="mini-section" key={item.id}><span className={item.enabled ? "mini-dot on" : "mini-dot"} />{item.label}<small>{item.enabled ? "Enabled" : "Disabled"}</small></div>)}</div>
              </div>
            </>
          )}

          {activePage === "Applications" && (
            <>
              <PageHeading eyebrow="YOUR SHORTCUTS" title="Applications" description="Edit the apps assigned to your radial launcher." />
              <div className="search-box"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search applications..." /></div>
              {loading ? <div className="application-list"><p>Loading applications...</p></div> : (
                <div className="application-list">
                  {filteredSections.map((item) => {
                    const originalIndex = sections.findIndex((section) => section.id === item.id);
                    const Icon = iconMap[item.id as keyof typeof iconMap] ?? AppWindow;
                    return (
                      <div className="application-row" key={item.id}>
                        <div className="application-icon"><Icon size={21} /></div>
                        <div className="application-details">
                          <input className="app-name-input" value={item.label} onChange={(event) => updateSection(originalIndex, { label: event.target.value })} placeholder="Application name" />
                          <input className="app-target-input" value={item.target} onChange={(event) => updateSection(originalIndex, { target: event.target.value })} placeholder="Executable path or URL" />
                          <button className="browse-button" onClick={() => browseApplication(originalIndex)}><Folder size={14} />Browse</button>
                        </div>
                        <label className="app-toggle"><input type="checkbox" checked={item.enabled} onChange={(event) => updateSection(originalIndex, { enabled: event.target.checked })} /><span className="toggle-slider" /></label>
                        <span className={`app-status ${item.enabled ? "app-enabled" : "app-disabled"}`}>{item.enabled ? "Enabled" : "Disabled"}</span>
                      </div>
                    );
                  })}
                  {filteredSections.length === 0 && <div className="empty-state"><Search size={25} /><p>No applications found.</p></div>}
                </div>
              )}
            </>
          )}

          {activePage === "Controls" && (
            <>
              <PageHeading eyebrow="INTERACTION" title="Control sensitivity" description="Choose how far you move the pointer to change a control by one percentage point." />
              <div className="content-panel settings-panel">
                <div className="panel-heading"><div><h2>Volume adjustment</h2><p>Controls the horizontal movement sensitivity for Alt + V.</p></div><Volume2 className="panel-heading-icon" /></div>
                <div className="range-setting"><div className="range-label"><strong>Volume sensitivity</strong><b>{preferences.volume_sensitivity} px / %</b></div><input type="range" min="1" max="12" step="1" value={preferences.volume_sensitivity} onChange={(event) => updatePreference("volume_sensitivity", Number(event.target.value))} /><div className="range-ends"><span>More sensitive</span><span>Less sensitive</span></div></div>
              </div>
              <div className="content-panel settings-panel">
                <div className="panel-heading"><div><h2>Brightness adjustment</h2><p>Controls the horizontal movement sensitivity for Alt + B.</p></div><Sun className="panel-heading-icon warm" /></div>
                <div className="range-setting"><div className="range-label"><strong>Brightness sensitivity</strong><b>{preferences.brightness_sensitivity} px / %</b></div><input type="range" min="1" max="12" step="1" value={preferences.brightness_sensitivity} onChange={(event) => updatePreference("brightness_sensitivity", Number(event.target.value))} /><div className="range-ends"><span>More sensitive</span><span>Less sensitive</span></div></div>
              </div>
              <p className="dashboard-footnote">Sensitivity preferences are saved locally. Connecting these values to the live pointer tracker is the next backend step.</p>
            </>
          )}

          {activePage === "Appearance" && (
            <>
              <PageHeading eyebrow="PERSONALIZATION" title="Appearance" description="Set the visual identity used across Orbit's overlays." />
              <div className="content-panel settings-panel">
                <div className="panel-heading"><div><h2>Accent colour</h2><p>Choose the primary highlight colour for Orbit.</p></div><Palette className="panel-heading-icon" /></div>
                <div className="color-options">
                  {["#8b7cff", "#55b8ff", "#ff9b45", "#5ed6a1", "#f06cae"].map((color) => (
                    <button key={color} aria-label={`Select ${color}`} className={`color-swatch ${preferences.accent_color === color ? "selected" : ""}`} style={{ background: color }} onClick={() => updatePreference("accent_color", color)}>{preferences.accent_color === color && <Check size={17} />}</button>
                  ))}
                </div>
                <div className="setting-row"><div><strong>Overlay animations</strong><span>Enable smooth transitions in Orbit's control HUDs.</span></div><label className="app-toggle"><input type="checkbox" checked={preferences.animations} onChange={(event) => updatePreference("animations", event.target.checked)} /><span className="toggle-slider" /></label></div>
              </div>
              <div className="appearance-preview"><div className="preview-ring" style={{ borderColor: preferences.accent_color, boxShadow: `0 0 24px ${preferences.accent_color}55` }}><Orbit size={35} /></div><div><strong>Orbit accent preview</strong><span>Your selected highlight colour</span></div></div>
            </>
          )}

          {activePage === "Shortcuts" && (
            <>
              <PageHeading eyebrow="KEYBOARD" title="Global shortcuts" description="The currently registered Orbit keyboard shortcuts." />
              <div className="content-panel settings-panel">
                {[
                  { icon: CircleDot, name: "Radial launcher", detail: "Hold to select and launch an app", keys: "Alt + N" },
                  { icon: Volume2, name: "Volume control", detail: "Hold and move horizontally to adjust", keys: "Alt + V" },
                  { icon: Sun, name: "Brightness control", detail: "Hold and move horizontally to adjust", keys: "Alt + B" },
                  { icon: Settings, name: "Settings dashboard", detail: "Open the Orbit control centre", keys: "Alt + Shift + N" },
                ].map((item) => {
                  const Icon = item.icon;
                  return <div className="shortcut-row" key={item.name}><div className="shortcut-row-icon"><Icon size={18} /></div><div className="shortcut-row-copy"><strong>{item.name}</strong><span>{item.detail}</span></div><kbd>{item.keys}</kbd></div>;
                })}
              </div>
              <p className="dashboard-footnote">Shortcut editing is not enabled yet. These are the active defaults in the current Rust backend.</p>
            </>
          )}

          {activePage === "General" && (
            <>
              <PageHeading eyebrow="SYSTEM" title="General settings" description="Orbit's local application and startup preferences." />
              <div className="content-panel settings-panel">
                <div className="setting-row"><div><strong>Configuration storage</strong><span>Settings are stored in your Windows app configuration folder.</span></div><span className="setting-value">Local JSON</span></div>
                <div className="setting-row"><div><strong>Run at Windows startup</strong><span>Startup registration is not configured yet.</span></div><span className="coming-soon">Coming next</span></div>
                <div className="setting-row"><div><strong>Background operation</strong><span>Closing the dashboard hides it while Orbit stays running.</span></div><span className="setting-value">Enabled</span></div>
              </div>
            </>
          )}

          {error && <p className="error-message">{error}</p>}
          {notice && <p className="success-message"><Check size={15} />{notice}</p>}
          <div className="dashboard-savebar">
            <span>Remember to save your changes.</span>
            <button className="primary-button" onClick={saveChanges} disabled={saving || loading}>{saving ? "Saving..." : "Save all settings"}</button>
          </div>
        </section>
      </div>
    </main>
  );
}

function PageHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div></div>;
}

export default Dashboard;
