import { getCurrentWindow } from "@tauri-apps/api/window";
import Dashboard from "./Dashboard";
import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  Folder,
  Globe,
  Code2,
  Terminal,
  Image,
  Music2,
  Settings2,
  Mail,
  Orbit,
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

  return {
    x: CENTER + radius * Math.cos(radians),
    y: CENTER + radius * Math.sin(radians),
  };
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

function App() {
  const [selected, setSelected] = useState<number | null>(null);

  if (getCurrentWindow().label === "settings") {
  return <Dashboard />;
  }

  // Receive the selected direction from the Rust mouse tracker.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    listen<number>("orbit-direction", (event) => {
      const index = event.payload;

      if (index === -1) {
        setSelected(null);
        return;
      }

      if (index >= 0 && index < menuItems.length) {
        setSelected(index);
      }
    }).then((stopListening) => {
      if (cancelled) {
        stopListening();
      } else {
        unlisten = stopListening;
      }
    }).catch((error) => {
      console.error("ORBIT: Failed to listen for direction:", error);
    });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  return (
    <main className="orbit-app">
      <div className="radial-wrapper">
        <div className="radial-glow" />

        <svg
          className="radial-svg"
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <radialGradient id="glassBase">
              <stop offset="0%" stopColor="#252b3c" stopOpacity="0.96" />
              <stop offset="100%" stopColor="#121522" stopOpacity="0.91" />
            </radialGradient>

            <linearGradient
              id="selectedGlass"
              x1="0"
              y1="0"
              x2="1"
              y2="1"
            >
              <stop offset="0%" stopColor="#9a8cff" stopOpacity="0.75" />
              <stop offset="100%" stopColor="#4ba9ff" stopOpacity="0.4" />
            </linearGradient>
          </defs>

          {/* Main circular glass background */}
          <circle
            cx={CENTER}
            cy={CENTER}
            r={OUTER_RADIUS}
            fill="url(#glassBase)"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.5"
          />

          {/* Eight radial sections */}
          {menuItems.map((item, index) => (
            <path
              key={item.label}
              d={createSectorPath(item.angle)}
              className={`sector ${
                selected === index ? "sector-active" : ""
              }`}
              fill={
                selected === index
                  ? "url(#selectedGlass)"
                  : "rgba(255,255,255,0.035)"
              }
              stroke="rgba(255,255,255,0.15)"
              strokeWidth="1.5"
            />
          ))}

          {/* Inner circular border */}
          <circle
            cx={CENTER}
            cy={CENTER}
            r={INNER_RADIUS - 3}
            fill="#171c2b"
            stroke="rgba(255,255,255,0.24)"
            strokeWidth="1.5"
          />

          <circle
            cx={CENTER}
            cy={CENTER}
            r={INNER_RADIUS - 12}
            fill="none"
            stroke="rgba(255,255,255,0.10)"
          />
        </svg>

        {/* Icons and labels */}
        {menuItems.map((item, index) => {
          const radians = (item.angle * Math.PI) / 180;
          const Icon = item.icon;

          const x =
            50 + (Math.cos(radians) * 183 / SIZE) * 100;

          const y =
            50 + (Math.sin(radians) * 183 / SIZE) * 100;

          return (
            <div
              key={item.label}
              className={`menu-icon ${
                selected === index ? "menu-icon-active" : ""
              }`}
              style={{
                left: `${x}%`,
                top: `${y}%`,
              }}
            >
              <Icon size={25} strokeWidth={1.7} />
              <span>{item.label}</span>
            </div>
          );
        })}

        {/* Centre logo */}
        <div className="center-logo">
          <Orbit size={37} strokeWidth={1.4} />
          <span>ORBIT</span>
        </div>
      </div>
    </main>
  );
}

export default App;
