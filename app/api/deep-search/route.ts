import { NextRequest } from "next/server";

function sse(text: any) {
  return `data: ${JSON.stringify(text)}\n\n`;
}

async function step(controller: ReadableStreamDefaultController, message: string, done = false) {
  controller.enqueue(new TextEncoder().encode(sse({ type: "step", message, done })));
}

async function fetchWikipediaExtract(topic: string) {
  const searchUrl = new URL("https://en.wikipedia.org/w/api.php");
  searchUrl.searchParams.set("action", "query");
  searchUrl.searchParams.set("list", "search");
  searchUrl.searchParams.set("srsearch", topic);
  searchUrl.searchParams.set("format", "json");
  searchUrl.searchParams.set("srlimit", "5");
  searchUrl.searchParams.set("origin", "*");

  const searchRes = await fetch(searchUrl.toString(), { next: { revalidate: 300 } });
  const searchJson = await searchRes.json();
  const pages: { title: string; pageid: number }[] = searchJson?.query?.search?.map((s: any) => ({ title: s.title, pageid: s.pageid })) ?? [];

  const extracts: { title: string; content: string; url: string }[] = [];
  for (const p of pages.slice(0, 3)) {
    const detailUrl = new URL("https://en.wikipedia.org/w/api.php");
    detailUrl.searchParams.set("action", "query");
    detailUrl.searchParams.set("prop", "extracts");
    detailUrl.searchParams.set("exintro", "");
    detailUrl.searchParams.set("explaintext", "");
    detailUrl.searchParams.set("pageids", String(p.pageid));
    detailUrl.searchParams.set("format", "json");
    detailUrl.searchParams.set("origin", "*");
    const detailRes = await fetch(detailUrl.toString(), { next: { revalidate: 300 } });
    const detailJson = await detailRes.json();
    const page = detailJson?.query?.pages?.[p.pageid];
    if (page?.extract) {
      extracts.push({ title: p.title, content: page.extract, url: `https://en.wikipedia.org/?curid=${p.pageid}` });
    }
  }
  return extracts;
}

async function fetchCrossref(topic: string) {
  const url = new URL("https://api.crossref.org/works");
  url.searchParams.set("query", topic);
  url.searchParams.set("rows", "5");
  const res = await fetch(url.toString(), { next: { revalidate: 300 }, headers: { "User-Agent": "agentic-3100a138/1.0 (mailto:example@example.com)" } });
  const json = await res.json();
  const items: any[] = json?.message?.items ?? [];
  return items.map((it) => ({
    title: Array.isArray(it.title) ? it.title[0] : it.title,
    url: it.URL || (it.DOI ? `https://doi.org/${it.DOI}` : undefined),
    issued: it.issued?.["date-parts"]?.[0]?.[0],
  }));
}

function summarize(text: string, maxChars: number): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxChars) return cleaned;
  // naive sentence cutoff
  const sentences = cleaned.split(/(?<=[.!?])\s+/);
  const out: string[] = [];
  let total = 0;
  for (const s of sentences) {
    if (total + s.length + 1 > maxChars) break;
    out.push(s);
    total += s.length + 1;
  }
  if (out.length === 0) return cleaned.slice(0, maxChars - 1) + "?";
  return out.join(" ");
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const topic = (searchParams.get("topic") || "").slice(0, 200);
  if (!topic) {
    return new Response("Missing topic", { status: 400 });
  }

  const stream = new ReadableStream({
    start: async (controller) => {
      try {
        await step(controller, `Starting deep search for \"${topic}\"`);

        await step(controller, "Searching Wikipedia...");
        const wiki = await fetchWikipediaExtract(topic);
        await step(controller, `Wikipedia: ${wiki.length} pages found`, true);

        await step(controller, "Querying Crossref for academic references...");
        const cross = await fetchCrossref(topic);
        await step(controller, `Crossref: ${cross.length} references found`, true);

        const sections = [
          ...wiki.map((w) => ({ title: w.title, content: summarize(w.content, 1200), url: w.url })),
        ];

        const references = [
          ...wiki.map((w) => ({ title: w.title + " (Wikipedia)", url: w.url })),
          ...cross.filter((c: any) => c.url && c.title).map((c: any) => ({ title: `${c.title}${c.issued ? ` (${c.issued})` : ""}`, url: c.url })),
        ];

        const result = { topic, sections, references };
        controller.enqueue(new TextEncoder().encode(sse({ type: "complete", data: result })));
        controller.close();
      } catch (e: any) {
        controller.enqueue(new TextEncoder().encode(sse({ type: "error", message: e?.message || "Unexpected error" })));
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
