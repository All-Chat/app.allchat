/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useState } from "react";

export default function SyncCampaignPage() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);

  const runSync = async () => {
    setLoading(true);
    setResult(null);

    const res = await fetch("/api/sync-campaign", {
      method: "POST",
    });

    const data = await res.json();
    setResult(data);
    setLoading(false);
  };

  return (
    <div style={{ padding: 40, fontFamily: "Arial" }}>
      <h1>Campaign Stats One-Time Sync</h1>
      <p>Recalculate all campaign stats from reportData.</p>

      <button
        onClick={runSync}
        disabled={loading}
        style={{
          padding: "12px 20px",
          background: "#2563eb",
          color: "#fff",
          border: 0,
          borderRadius: 8,
          cursor: "pointer",
        }}
      >
        {loading ? "Syncing..." : "Run One-Time Sync"}
      </button>

      {result && (
        <pre
          style={{
            marginTop: 20,
            background: "#111",
            color: "#0f0",
            padding: 20,
            borderRadius: 10,
          }}
        >
          {JSON.stringify(result, null, 2)}
        </pre>
      )}
    </div>
  );
}