import { getCurrentWindow } from "@tauri-apps/api/window";
import Dashboard from "./Dashboard";
import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import {
  Folder, Globe, Code2, Terminal, Image, Music2, Settings2, Mail, Orbit, Volume2, Sun,
} from "lucide-react";
import "./App.css";

const SIZE = 560;
const CENTER = SIZE / 2;
const INNER_RADIUS = 112;
const OUTER_RADIUS = 260;

const menuItems = [
  { label: "Browser", icon: Globe, angle: -90 },
  { label: "Code", icon: Code2, angle: -45 },
  { label: "Terminal", icon: Terminal, angle: 0 },
  { label: "Files", icon: Folder, angle: 45 },
  { label: "Design", icon: Image, angle: 90 },
  { label: "Music", icon: Music2, angle: 135 },
  { label: "Settings", icon: Settings2, angle: 180 },
  { label: "Mail", icon: Mail, angle: 225 },
];

function polarToCartesian(radius: number, angle: number) {
  const radians = (angle * Math.PI) / 180;
  return { x: CENTER + radius * Math.cos(radians), y: CENTER + radius * Math.sin(radians) };
}

function createSectorPath(angle: number) {
  const startAngle = angle - 22.5;
  const endAngle = angle + 22.5;
  const outerStart = polarToCartesian(OUTER_RADIUS, startAngle);
  const outerEnd = polarToCartesian(OUTER_RADIUS, endAngle);
  const innerStart = polarToCartesian(INNER_RADIUS, startAngle);
  const innerEnd = polarToCartesian(INNER_RADIUS, endAngle);
  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${OUTER_RADIUS} ${OUTER_RADIUS} 0 0 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${INNER_RADIUS} ${INNER_RADIUS} 0 0 0 ${innerStart.x} ${innerStart.y}`,
    "Z",
  ].join(" ");
}

function MainOverlay() {
  const [selected, setSelected] = useState<number | null>(null);
  const [mode, setMode] = useState<"radial" | "volume" | "brightness" | "none">("radial");
  const [volume, setVolume] = useState(50);
  const [accentColor, setAccentColor] = useState("#8b7cff");

  useEffect(() => {
    let cancelled = false;
    invoke<{ preferences?: { accent_color?: string } }>("get_launcher_config")
      .then((config) => {
        if (!cancelled && config.preferences?.accent_color) {
          setAccentColor(config.preferences.accent_color);
        }
      })
      .catch((error) => console.error("ORBIT: Could not load appearance preferences:", error));
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const unlisteners: Array<() => void> = [];

    const setup = async () => {
      const stopDirection = await listen<number>("orbit-direction", ({ payload }) => {
        if (payload === -1) setSelected(null);
        else if (payload >= 0 && payload < menuItems.length) setSelected(payload);
      });
      const stopMode = await listen<string>("orbit-control-mode", ({ payload }) => {
        if (payload === "volume" || payload === "brightness" || payload === "radial" || payload === "none") setMode(payload);
      });
      const stopValue = await listen<number>("orbit-control-value", ({ payload }) => {
        setVolume(Math.max(0, Math.min(100, Math.round(payload))));
      });

      if (cancelled) {
        stopDirection();
        stopMode();
        stopValue();
      } else {
        unlisteners.push(stopDirection, stopMode, stopValue);
      }
    };

    setup().catch((error) => console.error("ORBIT: Listener setup failed:", error));
    return () => {
      cancelled = true;
      unlisteners.forEach((stop) => stop());
    };
  }, []);

  const knobRotation = -135 + (volume / 100) * 270;

  return (
    <main className="orbit-app" style={{ "--orbit-accent": accentColor } as React.CSSProperties}>
      {mode === "volume" || mode === "brightness" ? (
        <section className={`volume-control ${mode === "brightness" ? "brightness-control" : ""}`} aria-label={mode === "brightness" ? "Screen brightness control" : "System volume control"}>
          <div className="volume-panel-gloss" />
          <div className="volume-brand">ORBIT</div>
          <div className="volume-label">
            {mode === "brightness" ? <Sun size={14} strokeWidth={1.8} /> : <Volume2 size={14} strokeWidth={1.8} />}
            <span>{mode === "brightness" ? "Display Brightness" : "System Volume"}</span>
          </div>

          <div className="volume-gauge">
            <svg className="volume-gauge-svg" viewBox="0 0 300 190" aria-hidden="true">
              <path className="volume-gauge-track" d="M 35 158 A 115 115 0 0 1 265 158" />
              <path
                className="volume-gauge-progress"
                d="M 35 158 A 115 115 0 0 1 265 158"
                pathLength="100"
                strokeDasharray={`${volume} 100`}
              />
              <circle
                className="volume-gauge-thumb"
                cx={150 + 115 * Math.cos(Math.PI + (volume / 100) * Math.PI)}
                cy={158 + 115 * Math.sin(Math.PI + (volume / 100) * Math.PI)}
                r="7"
              />
            </svg>
          </div>

          <div className="volume-value">
            <span className="volume-number">{volume}</span>
            <span className="volume-percent">%</span>
          </div>
          <div className="volume-controls-caption">
            <span>MIN</span>
            <span>MAX</span>
          </div>
          <div className="volume-status-row">
            <span>{mode === "brightness" ? <Sun size={14} /> : <Volume2 size={14} />} {volume}% {mode === "brightness" ? "brightness" : "output"}</span>
            <span className="volume-live-dot" /> 
            <span>LIVE</span>
          </div>
          <p className="volume-hint">MOVE LEFT / RIGHT TO ADJUST</p>
        </section>
      ) : (
        <div className="radial-wrapper">
          <div className="radial-glow" />
          <svg className="radial-svg" viewBox={`0 0 ${SIZE} ${SIZE}`} xmlns="http://www.w3.org/2000/svg">
            <defs>
              <radialGradient id="glassBase">
                <stop offset="0%" stopColor="#252b3c" stopOpacity="0.96" />
                <stop offset="100%" stopColor="#121522" stopOpacity="0.91" />
              </radialGradient>
              <linearGradient id="selectedGlass" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={accentColor} stopOpacity="0.82" />
                <stop offset="100%" stopColor={accentColor} stopOpacity="0.38" />
              </linearGradient>
            </defs>
            <circle cx={CENTER} cy={CENTER} r={OUTER_RADIUS} fill="url(#glassBase)" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
            {menuItems.map((item, index) => (
              <path key={item.label} d={createSectorPath(item.angle)}
                className={`sector ${selected === index ? "sector-active" : ""}`}
                fill={selected === index ? "url(#selectedGlass)" : "rgba(255,255,255,0.035)"}
                stroke="rgba(255,255,255,0.15)" strokeWidth="1.5" />
            ))}
            <circle cx={CENTER} cy={CENTER} r={INNER_RADIUS - 3} fill="#171c2b" stroke="rgba(255,255,255,0.24)" strokeWidth="1.5" />
            <circle cx={CENTER} cy={CENTER} r={INNER_RADIUS - 12} fill="none" stroke="rgba(255,255,255,0.10)" />
          </svg>
          {menuItems.map((item, index) => {
            const radians = (item.angle * Math.PI) / 180;
            const Icon = item.icon;
            const x = 50 + (Math.cos(radians) * 183 / SIZE) * 100;
            const y = 50 + (Math.sin(radians) * 183 / SIZE) * 100;
            return (
              <div key={item.label} className={`menu-icon ${selected === index ? "menu-icon-active" : ""}`} style={{ left: `${x}%`, top: `${y}%` }}>
                <Icon size={25} strokeWidth={1.7} /><span>{item.label}</span>
              </div>
            );
          })}
          <div className="center-logo"><Orbit size={37} strokeWidth={1.4} /><span>ORBIT</span></div>
        </div>
      )}
    </main>
  );
}

function App() {
  const isSettingsWindow = getCurrentWindow().label === "settings";
  return isSettingsWindow ? <Dashboard /> : <MainOverlay />;
}

export default App;
