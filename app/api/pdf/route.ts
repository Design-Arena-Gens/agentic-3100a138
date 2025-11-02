import { NextRequest } from "next/server";
import PDFDocument from "pdfkit";
import { z } from "zod";

const Payload = z.object({
  topic: z.string(),
  sections: z.array(z.object({ title: z.string(), content: z.string(), url: z.string().optional() })),
  references: z.array(z.object({ title: z.string(), url: z.string() })),
});

export async function POST(req: NextRequest) {
  const json = await req.json();
  const parsed = Payload.safeParse(json);
  if (!parsed.success) {
    return new Response("Invalid payload", { status: 400 });
  }
  const { topic, sections, references } = parsed.data;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const doc = new PDFDocument({ size: "A4", margin: 50 });

      doc.on("data", (chunk: Buffer) => controller.enqueue(new Uint8Array(chunk)));
      doc.on("end", () => controller.close());

      doc.info = { Title: `${topic} ? Deep Search Report` } as any;

      doc.fontSize(22).text(topic, { align: "left" });
      doc.moveDown(0.5);
      doc.fontSize(12).fillColor("#6b7280").text(`Generated on ${new Date().toLocaleString()}`);
      doc.fillColor("#000000");
      doc.moveDown();

      doc.fontSize(16).text("Overview");
      doc.moveDown(0.25);
      doc.fontSize(12).text("This report compiles public factual information from open sources and summarizes it with citations.");
      doc.moveDown();

      for (const s of sections) {
        doc.addPage();
        doc.fontSize(16).text(s.title, { underline: false });
        doc.moveDown(0.5);
        const paragraphs = s.content.split(/\n+/).filter(Boolean);
        for (const p of paragraphs) {
          doc.fontSize(12).text(p, { align: "left" });
          doc.moveDown(0.5);
        }
        if (s.url) {
          doc.fontSize(10).fillColor("#1d4ed8").text(s.url, { link: s.url, underline: true });
          doc.fillColor("#000000");
        }
      }

      doc.addPage();
      doc.fontSize(16).text("References");
      doc.moveDown(0.5);
      references.forEach((r, idx) => {
        doc.fontSize(12).text(`${idx + 1}. ${r.title}`);
        doc.fontSize(10).fillColor("#1d4ed8").text(r.url, { link: r.url, underline: true });
        doc.fillColor("#000000");
        doc.moveDown(0.5);
      });

      doc.end();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename=\"${topic.replace(/[^a-z0-9]/gi, "_")}.pdf\"`,
      "Cache-Control": "no-store",
    },
  });
}
