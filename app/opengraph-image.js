import { ImageResponse } from "next/og";
import fs from "node:fs/promises";
import path from "node:path";

export const alt = "Z Meta — gestão de equipes de varejo";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" rx="27" fill="#142B4D"/><g transform="translate(18 18) scale(0.7)" fill="none" stroke-linecap="round"><path d="M60 16a44 44 0 1 0 44 44" stroke="#fff" stroke-width="11"/><path d="M60 38a22 22 0 1 0 22 22" stroke="#fff" stroke-width="11"/><circle cx="60" cy="60" r="9" fill="#FF6A13"/><path d="M76 44L102 18" stroke="#FF6A13" stroke-width="11"/><path d="M90 16h14v14" stroke="#FF6A13" stroke-width="11" stroke-linejoin="round"/></g></svg>`;

export default async function Image() {
  const fontsDir = path.join(process.cwd(), "node_modules/@fontsource/inter/files");
  const [bold, extrabold] = await Promise.all([
    fs.readFile(path.join(fontsDir, "inter-latin-700-normal.woff")),
    fs.readFile(path.join(fontsDir, "inter-latin-800-normal.woff")),
  ]);

  // 2026-12: marca nova (logo A, paleta 60-30-10) — mesmo SVG de lib/Logo.js.
  const mark = "data:image/svg+xml;utf8," + encodeURIComponent(MARK_SVG);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", backgroundColor: "#142B4D" }}>
        <img src={mark} width={150} height={150} style={{ marginBottom: 34, borderRadius: 34, border: "2px solid rgba(255,255,255,0.12)" }} />
        <div style={{ display: "flex", fontSize: 88, fontWeight: 800, color: "#fff", letterSpacing: -4, fontFamily: "Inter" }}>
          zmeta<span style={{ color: "#FF6A13" }}>.</span>
        </div>
        <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: "rgba(255,255,255,0.7)", marginTop: 20, fontFamily: "Inter", textAlign: "center", maxWidth: 820 }}>
          Sua rede de lojas rodando no controle, não na planilha
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Inter", data: bold, weight: 700, style: "normal" },
        { name: "Inter", data: extrabold, weight: 800, style: "normal" },
      ],
    }
  );
}
