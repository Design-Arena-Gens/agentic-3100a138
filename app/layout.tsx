export const metadata = {
  title: "Deep Search PDF Generator",
  description: "Generate research PDFs with real-time deep search and citations.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
