"use client";

import { useEffect, useRef, useState } from "react";
import "./globals.css";

type Section = { title: string; content: string; url?: string };

type DeepSearchResult = {
  topic: string;
  sections: Section[];
  references: { title: string; url: string }[];
};

export default function Page() {
  const [topic, setTopic] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [progress, setProgress] = useState<{ label: string; done: boolean }[]>([]);
  const [result, setResult] = useState<DeepSearchResult | null>(null);
  const sourceRef = useRef<EventSource | null>(null);

  useEffect(() => () => { sourceRef.current?.close(); }, []);

  const start = async () => {
    setIsBusy(true);
    setResult(null);
    setProgress([]);

    const url = `/api/deep-search?topic=${encodeURIComponent(topic)}`;
    const es = new EventSource(url);
    sourceRef.current = es;

    es.onmessage = (evt) => {
      try {
        const payload = JSON.parse(evt.data);
        if (payload.type === "step") {
          setProgress((p) => [...p, { label: payload.message, done: payload.done ?? false }]);
        } else if (payload.type === "complete") {
          setProgress((p) => [...p, { label: "Assembling results", done: true }]);
          setResult(payload.data as DeepSearchResult);
          es.close();
          sourceRef.current = null;
        }
      } catch {}
    };

    es.onerror = () => {
      es.close();
      sourceRef.current = null;
      setIsBusy(false);
    };
  };

  const downloadPdf = async () => {
    if (!result) return;
    const res = await fetch("/api/pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(result),
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${result.topic.replace(/[^a-z0-9]/gi, "_")}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="container">
      <div className="card" style={{ marginTop: 24 }}>
        <h1 style={{ margin: 0 }}>Deep Search PDF Generator</h1>
        <p style={{ marginTop: 8 }}>
          Enter a topic or niche. The app performs a multi-source deep search,
          assembles factual content with citations, and generates a PDF.
        </p>
        <div className="row" style={{ marginTop: 16 }}>
          <input
            className="input"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="e.g. Sustainable urban agriculture in arid climates"
            disabled={isBusy}
          />
          <button className="button" onClick={start} disabled={!topic || isBusy}>
            {isBusy ? "Searching..." : "Deep Search"}
          </button>
        </div>
        <div className="progress">
          {progress.map((p, i) => (
            <div key={i} className={`progress-item ${p.done ? "done" : ""}`}>
              <div className="dot" />
              <div>{p.label}</div>
            </div>
          ))}
        </div>
        {result && (
          <div style={{ marginTop: 16 }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <div>
                <span className="badge">Ready</span>{" "}
                <strong>Result for:</strong> {result.topic}
              </div>
              <button className="button" onClick={downloadPdf}>Download PDF</button>
            </div>
            <div style={{ marginTop: 12 }}>
              {result.sections.map((s, idx) => (
                <div key={idx} style={{ marginBottom: 16 }}>
                  <h3 style={{ margin: 0 }}>{s.title}</h3>
                  <p style={{ marginTop: 6 }}>{s.content}</p>
                  {s.url && (
                    <a className="link" href={s.url} target="_blank" rel="noreferrer">
                      Source
                    </a>
                  )}
                </div>
              ))}
              <h3>References</h3>
              <ol>
                {result.references.map((r, i) => (
                  <li key={i}>
                    <a className="link" href={r.url} target="_blank" rel="noreferrer">{r.title}</a>
                  </li>
                ))}
              </ol>
              <div className="footer">
                Content is auto-generated from public sources and summarized with citations.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
