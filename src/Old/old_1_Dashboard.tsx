import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Orbit,
  LayoutDashboard,
  CircleDot,
  AppWindow,
  Palette,
  Keyboard,
  Settings,
  Search,
  Plus,
  ExternalLink,
  ChevronRight,
  Minimize2,
  X,
  Globe,
  Code2,
  Terminal,
  Folder,
  Image,
  Music2,
  Mail,
  Monitor,
} from "lucide-react";
import "./Dashboard.css";

type LauncherItem = {
  id: string;
  label: string;
  target: string;
  enabled: boolean;
};

const navigation = [
  { name: "Overview", icon: LayoutDashboard },
  { name: "Radial Menu", icon: CircleDot },
  { name: "Applications", icon: AppWindow },
  { name: "Appearance", icon: Palette },
  { name: "Shortcuts", icon: Keyboard },
  { name: "General", icon: Settings },
];

function Dashboard() {
  const [sections, setSections] = useState<LauncherItem[]>([]);
  const [activePage, setActivePage] = useState("Overview");
  const [search, setSearch] = useState("");

    const appWindow = getCurrentWindow();
    
        
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
    invoke< { items: LauncherItem[] }>("get_launcher_config")
        .then((config) => setSections(config.items))
        .catch((err) => setError(String(err)))
        .finally(() => setLoading(false));
    }, []);

    const updateSection = (
    index: number,
    changes: Partial<LauncherItem>
    ) => {
    setSections((current) =>
        current.map((item, i) =>
        i === index ? { ...item, ...changes } : item
        )
    );
    };

    const browseApplication = async (index: number) => {
    const selected = await open({
        multiple: false,
        filters: [
        {
            name: "Windows Applications",
            extensions: ["exe"],
        },
        ],
    });

    if (typeof selected === "string") {
        updateSection(index, {
        target: selected,
        enabled: true,
        });
    }
    };

    const saveChanges = async () => {
    setSaving(true);
    setError("");

    try {
        await invoke("save_launcher_config", {
        config: { items: sections },
        });
    } catch (err) {
        setError(String(err));
    } finally {
        setSaving(false);
    }
    };






    // Keep Settings alive in the background when the user closes it.
    useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    appWindow.onCloseRequested(async (event) => {
        event.preventDefault();
        await appWindow.hide();
    }).then((stopListening) => {
        if (cancelled) {
        stopListening();
        } else {
        unlisten = stopListening;
        }
    });

    return () => {
        cancelled = true;
        unlisten?.();
    };
    }, [appWindow]);

    const closeWindow = async () => {
    await appWindow.hide();
    };

    const minimizeWindow = async () => {
    await appWindow.minimize();
    };

  const filteredSections = sections.filter((item) =>
  item.label.toLowerCase().includes(search.toLowerCase())
);

  return (
    <main className="dashboard">
      <header className="dashboard-titlebar">
        <div className="dashboard-brand">
          <div className="brand-icon">
            <Orbit size={21} />
          </div>
          <span>ORBIT</span>
          <span className="brand-divider">/</span>
          <span className="brand-subtitle">Settings</span>
        </div>

        <div className="window-controls">
          <button onClick={minimizeWindow} aria-label="Minimize">
            <Minimize2 size={15} />
          </button>
          <button onClick={closeWindow} aria-label="Close">
            <X size={17} />
          </button>
        </div>
      </header>

      <div className="dashboard-layout">
        <aside className="dashboard-sidebar">
          <div className="sidebar-label">WORKSPACE</div>

          <nav>
            {navigation.map((item) => {
              const Icon = item.icon;

              return (
                <button
                  key={item.name}
                  className={`nav-item ${
                    activePage === item.name ? "nav-active" : ""
                  }`}
                  onClick={() => setActivePage(item.name)}
                >
                  <Icon size={18} />
                  <span>{item.name}</span>
                  {activePage === item.name && (
                    <ChevronRight size={15} className="nav-chevron" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="sidebar-bottom">
            <div className="sidebar-status">
              <span className="status-dot" />
              <span>Orbit is ready</span>
            </div>
            <span className="version-label">VERSION 0.1.0</span>
          </div>
        </aside>

        <section className="dashboard-content">
          {activePage === "Overview" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">YOUR WORKSPACE</div>
                  <h1>Welcome to Orbit.</h1>
                  <p>Everything you need, just a gesture away.</p>
                </div>
                <div className="heading-orbit">
                  <Orbit size={43} />
                </div>
              </div>

              <div className="overview-cards">
                <div className="overview-card">
                  <div className="card-icon purple">
                    <CircleDot size={20} />
                  </div>
                  <div className="card-number">08</div>
                  <div className="card-caption">Radial sections</div>
                </div>

                <div className="overview-card">
                  <div className="card-icon blue">
                    <AppWindow size={20} />
                  </div>
                  <div className="card-number">07</div>
                  <div className="card-caption">Configured sections*</div>
                </div>

                <div className="overview-card">
                  <div className="card-icon green">
                    <Keyboard size={20} />
                  </div>
                  <div className="card-number shortcut-number">
                    Alt + N
                  </div>
                  <div className="card-caption">Activation shortcut</div>
                </div>
              </div>

              <div className="content-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Your applications</h2>
                    <p>Applications assigned to your radial menu.</p>
                  </div>
                  <button
                    className="text-button"
                    onClick={() => setActivePage("Applications")}
                  >
                    Manage all <ChevronRight size={15} />
                  </button>
                </div>

                <div className="application-grid">
                    {sections.slice(0, 4).map((item) => {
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

                        const Icon = iconMap[item.id as keyof typeof iconMap] ?? AppWindow;

                        return (
                        <div className="application-card" key={item.id}>
                            <div className="application-icon">
                            <Icon size={21} />
                            </div>

                            <div>
                            <h3>{item.label}</h3>
                            <p>{item.target}</p>
                            </div>

                            {item.enabled && <span className="enabled-indicator" />}
                        </div>
                        );
                    })}
                    </div>
                </div>

              <div className="bottom-panels">
                <div className="info-panel">
                  <div className="panel-icon purple">
                    <Monitor size={19} />
                  </div>
                  <div>
                    <h3>Radial launcher</h3>
                    <p>Hold Alt + N to open Orbit anywhere on your desktop.</p>
                  </div>
                </div>

                <div className="info-panel">
                  <div className="panel-icon blue">
                    <Settings size={19} />
                  </div>
                  <div>
                    <h3>Make it yours</h3>
                    <p>Customize your apps, layout and visual experience.</p>
                  </div>
                </div>
              </div>

              <p className="dashboard-footnote">
                *Initial dashboard preview. Live configuration integration
                comes next.
              </p>
            </>
          )}

          {activePage === "Radial Menu" && (
            <div className="page-heading">
              <div>
                <div className="eyebrow">CUSTOMIZATION</div>
                <h1>Radial Menu</h1>
                <p>Manage the eight sections of your Orbit launcher.</p>
              </div>
            </div>
          )}

          {activePage === "Applications" && (
  <>
    <div className="page-heading">
      <div>
        <div className="eyebrow">YOUR SHORTCUTS</div>
        <h1>Applications</h1>
        <p>Manage the apps assigned to your launcher.</p>
      </div>
    </div>

    <div className="search-box">
      <Search size={17} />
      <input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search applications..."
      />
    </div>

        {loading ? (
        <div className="application-list">
            <p>Loading applications...</p>
        </div>
        ) : (
        <div className="application-list">
            {filteredSections.map((item) => {
            const originalIndex = sections.findIndex(
                (section) => section.id === item.id
            );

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

            const Icon =
                iconMap[item.id as keyof typeof iconMap] ?? AppWindow;

            return (
                <div className="application-row" key={item.id}>
                <div className="application-icon">
                    <Icon size={21} />
                </div>

                <div className="application-details">
                    <input
                    className="app-name-input"
                    value={item.label}
                    onChange={(event) =>
                        updateSection(originalIndex, {
                        label: event.target.value,
                        })
                    }
                    placeholder="Application name"
                    />

                    <input
                    className="app-target-input"
                    value={item.target}
                    onChange={(event) =>
                        updateSection(originalIndex, {
                        target: event.target.value,
                        })
                    }
                    placeholder="Executable path or URL"
                    />

                    <button
                    className="browse-button"
                    onClick={() => browseApplication(originalIndex)}
                    >
                    <Folder size={14} />
                    Browse
                    </button>
                </div>

                <label className="app-toggle">
                    <input
                    type="checkbox"
                    checked={item.enabled}
                    onChange={(event) =>
                        updateSection(originalIndex, {
                        enabled: event.target.checked,
                        })
                    }
                    />
                    <span className="toggle-slider" />
                </label>

                <span
                    className={`app-status ${
                    item.enabled ? "app-enabled" : "app-disabled"
                    }`}
                >
                    {item.enabled ? "Enabled" : "Disabled"}
                </span>
                </div>
            );
            })}

            {filteredSections.length === 0 && (
            <div className="empty-state">
                <Search size={25} />
                <p>No applications found.</p>
            </div>
            )}
        </div>
        )}

        {error && (
        <p className="error-message">
            {error}
        </p>
        )}

        <div className="application-actions">
        <button
            className="primary-button"
            onClick={saveChanges}
            disabled={saving || loading}
        >
            {saving ? "Saving..." : "Save changes"}
        </button>
        </div>
    </>
    )}

          {activePage !== "Overview" &&
            activePage !== "Applications" &&
            activePage !== "Radial Menu" && (
              <div className="page-heading">
                <div>
                  <div className="eyebrow">ORBIT PREFERENCES</div>
                  <h1>{activePage}</h1>
                  <p>This settings section is coming in the next stage.</p>
                </div>
              </div>
            )}
        </section>
      </div>
    </main>
  );
}

export default Dashboard;
