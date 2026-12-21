"use client";

import { useState } from "react";
import Sidebar from "../components/Sidebar";

type NotificationKey =
  | "trade_opened"
  | "trade_closed"
  | "risk_alerts"
  | "connection_alerts"
  | "strategy_alerts";

type Notifications = Record<NotificationKey, boolean>;

const DEFAULT_NOTIFICATIONS: Notifications = {
  trade_opened: true,
  trade_closed: true,
  risk_alerts: true,
  connection_alerts: true,
  strategy_alerts: false,
};

const DEFAULT_REFRESH = "5";
const DEFAULT_TIMEZONE = "Africa/Lagos";

const notificationOptions: {
  key: NotificationKey;
  title: string;
  description: string;
}[] = [
  {
    key: "trade_opened",
    title: "Trade opened",
    description: "Get notified whenever the system opens a position.",
  },
  {
    key: "trade_closed",
    title: "Trade closed",
    description: "Get notified when an open position is closed.",
  },
  {
    key: "risk_alerts",
    title: "Risk alerts",
    description: "Receive alerts when account risk limits are approached or reached.",
  },
  {
    key: "connection_alerts",
    title: "Connection alerts",
    description: "Get notified when a trading connection becomes unavailable.",
  },
  {
    key: "strategy_alerts",
    title: "Strategy alerts",
    description: "Receive notifications about strategy signals and analysis.",
  },
];

function Section({
  title,
  description,
  children,
  className = "",
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-xl border border-white/[0.07] bg-[#101827] p-5 lg:p-6 ${className}`}
    >
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-gray-400">{description}</p>
      {children}
    </section>
  );
}

function StatusItem({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-white/[0.06] bg-[#080d18] p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-2 text-sm font-medium text-gray-200">{value}</p>
    </div>
  );
}

export default function SettingsPage() {
  const [notifications, setNotifications] =
    useState<Notifications>({ ...DEFAULT_NOTIFICATIONS });
  const [savedNotifications, setSavedNotifications] =
    useState<Notifications>({ ...DEFAULT_NOTIFICATIONS });

  const [refreshInterval, setRefreshInterval] = useState(DEFAULT_REFRESH);
  const [savedRefreshInterval, setSavedRefreshInterval] =
    useState(DEFAULT_REFRESH);

  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE);
  const [savedTimezone, setSavedTimezone] = useState(DEFAULT_TIMEZONE);

  const [confirmLive, setConfirmLive] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [lastSaved, setLastSaved] = useState<string | null>(null);

  const hasUnsavedChanges =
    JSON.stringify(notifications) !== JSON.stringify(savedNotifications) ||
    refreshInterval !== savedRefreshInterval ||
    timezone !== savedTimezone;

  function toggleNotification(key: NotificationKey) {
    setNotifications((current) => ({
      ...current,
      [key]: !current[key],
    }));
    setSaveMessage("");
  }

  function savePreferences() {
    setSavedNotifications({ ...notifications });
    setSavedRefreshInterval(refreshInterval);
    setSavedTimezone(timezone);
    setLastSaved(new Date().toLocaleString());
    setSaveMessage("Preferences saved in this preview.");
  }

  function restoreDefaults() {
    setNotifications({ ...DEFAULT_NOTIFICATIONS });
    setSavedNotifications({ ...DEFAULT_NOTIFICATIONS });
    setRefreshInterval(DEFAULT_REFRESH);
    setSavedRefreshInterval(DEFAULT_REFRESH);
    setTimezone(DEFAULT_TIMEZONE);
    setSavedTimezone(DEFAULT_TIMEZONE);
    setLastSaved(null);
    setSaveMessage("Default preferences restored.");
  }

  return (
    <div className="min-h-screen bg-[#080d18] text-white">
      <Sidebar />
      <main className="min-h-screen lg:ml-[250px]">
      <header className="border-b border-white/[0.07] px-6 py-5 lg:px-8">
        <div>
          <h1 className="text-2xl font-semibold">Settings</h1>
          <p className="mt-1 text-sm text-gray-400">
            Manage your trading connection, account and platform preferences.
          </p>
        </div>
      </header>

      <div className="space-y-6 p-6 lg:p-8">
        {/* MT5 CONNECTION */}
        <Section
          title="MetaTrader 5 Connection"
          description="Connection information for the trading platform."
        >
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">Connection preview</p>
              <p className="mt-1 text-xs text-gray-500">
                Sample status only. No terminal is connected to this page.
              </p>
            </div>
            <span className="rounded-full bg-gray-500/10 px-3 py-1.5 text-xs text-gray-300">
              Preview only
            </span>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <StatusItem label="MT5 terminal" value="Not connected" />
            <StatusItem label="Trading engine" value="Not connected" />
            <StatusItem label="Account server" value="Sample data" />
            <StatusItem label="Last heartbeat" value="Not available" />
          </div>

          <p className="mt-4 text-xs leading-5 text-gray-500">
            Live connection monitoring is not part of this frontend preview.
            These values do not represent an actual terminal or trading engine.
          </p>
        </Section>

        {/* TRADING ACCOUNT */}
        <Section
          title="Trading Account"
          description="Account information displayed as sample data."
        >
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatusItem label="Account environment" value="DEMO (Sample)" />
            <StatusItem label="Server" value="Deriv-Demo (Sample)" />
            <StatusItem label="Company" value="Deriv.com Limited (Sample)" />
            <StatusItem label="Currency" value="USD (Sample)" />
            <StatusItem label="Account connection status" value="Not connected" />
          </div>

          <div className="mt-5 rounded-lg border border-amber-500/20 bg-amber-500/[0.04] p-4">
            <p className="text-sm font-medium text-amber-400">
              Read-only account display
            </p>
            <p className="mt-1 text-xs leading-5 text-gray-500">
              Account switching is not available in this frontend preview.
              No account credentials or trading account details are accessed.
            </p>
          </div>
        </Section>

        {/* LIVE TRADING SAFETY */}
        <Section
          title="Live Trading Safety"
          description="Real-money trading must require deliberate activation."
          className="border-red-500/20 bg-red-500/[0.03]"
        >
          <div className="mt-5 space-y-3">
            <div className="flex items-start gap-3">
              <span className="text-green-400">✓</span>
              <p className="text-sm text-gray-300">
                Live mode must be explicitly enabled by the user.
              </p>
            </div>
            <div className="flex items-start gap-3">
              <span className="text-green-400">✓</span>
              <p className="text-sm text-gray-300">
                Live mode must remain disabled after an application restart.
              </p>
            </div>
            <div className="flex items-start gap-3">
              <span className="text-green-400">✓</span>
              <p className="text-sm text-gray-300">
                Risk limits and account type must be verified before execution.
              </p>
            </div>
          </div>

          <div className="mt-5 border-t border-red-500/10 pt-5">
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={confirmLive}
                onChange={(event) => setConfirmLive(event.target.checked)}
                className="mt-1 h-4 w-4 accent-red-500"
              />
              <span className="text-xs leading-5 text-gray-400">
                I understand that enabling live trading can result in financial
                losses and must require explicit confirmation.
              </span>
            </label>

            <button
              type="button"
              disabled
              title="Live trading activation is not implemented"
              className="mt-4 cursor-not-allowed rounded-lg bg-red-600/30 px-5 py-3 text-sm font-medium text-white/50"
            >
              Live Trading Activation — Not Available
            </button>

            <p className="mt-2 text-xs text-gray-600">
              This control is intentionally disabled during development.
            </p>
          </div>
        </Section>

        {/* NOTIFICATIONS */}
        <Section
          title="Notifications"
          description="Choose which trading events should generate notifications."
        >
          <div className="mt-5 space-y-4">
            {notificationOptions.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-4 border-b border-white/[0.05] pb-4 last:border-0 last:pb-0"
              >
                <div>
                  <p className="text-sm font-medium">{item.title}</p>
                  <p className="mt-1 text-xs leading-5 text-gray-500">
                    {item.description}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-label={item.title}
                  aria-checked={notifications[item.key]}
                  onClick={() => toggleNotification(item.key)}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                    notifications[item.key] ? "bg-blue-500" : "bg-gray-700"
                  }`}
                >
                  <span
                    className={`absolute top-1 h-4 w-4 rounded-full bg-white transition ${
                      notifications[item.key] ? "left-6" : "left-1"
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>

          <p className="mt-4 text-xs text-amber-400/90">
            These switches update local preview preferences only. No email,
            push notification, or messaging service is connected.
          </p>
        </Section>

        {/* SYSTEM PREFERENCES */}
        <Section
          title="System Preferences"
          description="Configure how the dashboard displays and refreshes information."
        >
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <div>
              <label
                htmlFor="refresh-interval"
                className="mb-2 block text-sm font-medium"
              >
                Dashboard refresh interval
              </label>
              <select
                id="refresh-interval"
                value={refreshInterval}
                onChange={(event) => {
                  setRefreshInterval(event.target.value);
                  setSaveMessage("");
                }}
                className="w-full rounded-lg border border-white/10 bg-[#080d18] px-3 py-3 text-sm outline-none focus:border-blue-500"
              >
                <option value="2">2 seconds</option>
                <option value="5">5 seconds</option>
                <option value="10">10 seconds</option>
                <option value="15">15 seconds</option>
                <option value="30">30 seconds</option>
              </select>
              <p className="mt-2 text-xs text-gray-500">
                Preferred dashboard data refresh interval.
              </p>
            </div>

            <div>
              <label
                htmlFor="timezone"
                className="mb-2 block text-sm font-medium"
              >
                Timezone
              </label>
              <select
                id="timezone"
                value={timezone}
                onChange={(event) => {
                  setTimezone(event.target.value);
                  setSaveMessage("");
                }}
                className="w-full rounded-lg border border-white/10 bg-[#080d18] px-3 py-3 text-sm outline-none focus:border-blue-500"
              >
                <option value="Africa/Lagos">Africa/Lagos (WAT)</option>
                <option value="Europe/London">Europe/London</option>
                <option value="UTC">UTC</option>
                <option value="America/New_York">America/New York</option>
              </select>
              <p className="mt-2 text-xs text-gray-500">
                Preferred timezone for displaying trading activity and history.
              </p>
            </div>
          </div>

          {saveMessage && (
            <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
              {saveMessage}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-5">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={!hasUnsavedChanges}
                onClick={savePreferences}
                className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-blue-600/40 disabled:text-white/60"
              >
                Save Preferences
              </button>

              <button
                type="button"
                onClick={restoreDefaults}
                className="rounded-lg border border-white/10 bg-[#080d18] px-4 py-3 text-sm font-medium text-gray-300 transition hover:bg-white/5"
              >
                Restore Defaults
              </button>
            </div>

            <p className="text-xs text-gray-500">
              {lastSaved ? `Last saved: ${lastSaved}` : "Using preview defaults"}
            </p>
          </div>
        </Section>

        <p className="text-xs leading-5 text-gray-600">
          Settings are stored in local page state for this preview. Account
          switching, live connection monitoring, notification delivery, and
          live trading activation are not connected.
        </p>
      </div>
      </main>
    </div>
  );
}
