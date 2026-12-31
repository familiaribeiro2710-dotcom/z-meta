// Desenho do Relatório mensal em PDF (redesign 2026-11-30, mockup aprovado pelo Felipe no canvas
// "Z Meta — Protótipo Redesign", artboards RelatorioNovoP1/P2/P3): cabeçalho azul-marinho com a
// identificação, faturamento com barra de camadas, pódio no ranking, comissão com a camada batida
// de cada um, faixa da comissão do gerente, resumo do pagamento e premiações detalhadas (motivo,
// quem lançou, data, valor) + linhas de assinatura.
//
// Só DESENHA — os dados chegam prontos de `buildMonthlyReportData` (lib/monthlyReport.js). Módulo
// separado e sem supabase de propósito: dá pra gerar o PDF em teste (node) com dados fictícios.
import { formatBRL } from "./scoring";

const NAVY = [20, 43, 77]; // 2026-12: paleta 60-30-10 (Azul Lago Fundo)
const NAVY_LINE = [44, 70, 110];
const NAVY_DECOR = [36, 62, 100];
const GOLD = [255, 106, 19]; // nome mantido; agora é o Laranja Colete
const GOLD_LIGHT = [255, 138, 71];
const GOLD_SOFT = [255, 230, 214];
const GOLD_TEXT = [194, 65, 12];
const PAPER = [240, 241, 243];
const TRACK = [229, 231, 235];
const MUTED = [95, 107, 122];
const LINE = [213, 214, 216];
const SILVER = [227, 230, 236];
const BRONZE = [217, 167, 124];
const SLATE = [138, 150, 176];
const RED = [180, 35, 24];
const RED_BG = [253, 232, 232];
const AVULSO_BG = [221, 235, 252]; // destaque das premiações avulsas (pedido do Felipe, 2026-12-31)
const AVULSO_TEXT = [29, 78, 216];
const WHITE = [255, 255, 255];

const M = 42; // margem lateral (pt)
const TOP_CONT = 80; // onde o conteúdo começa nas páginas 2+ (abaixo do cabeçalho corrido)
const BOTTOM = 60; // reserva do rodapé

function pctBR(n) {
  return `${(Number(n) || 0).toFixed(1).replace(".", ",")}%`;
}

function kBRL(n) {
  const v = Number(n) || 0;
  if (v >= 1000) {
    const k = v / 1000;
    const txt = Number.isInteger(k) ? String(k) : k.toFixed(1).replace(".", ",");
    return `R$ ${txt} mil`;
  }
  return formatBRL(v);
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return ((parts[0][0] || "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function ddmm(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
}

// 2026-12: marca nova (logo A · Alvo, mesmo desenho de lib/Logo.js): ladrilho azul, anéis abertos
// brancos, centro + flecha laranja. `tile` = cor do ladrilho (no cabeçalho azul usa um azul um
// pouco mais claro pra não sumir).
function drawLogo(doc, x, y, size, tile = NAVY) {
  const u = size / 120;
  const P = (gx, gy) => [x + (18 + 0.7 * gx) * u, y + (18 + 0.7 * gy) * u];
  doc.setFillColor(...tile);
  doc.roundedRect(x, y, size, size, size * 0.225, size * 0.225, "F");
  doc.setLineCap("round");
  doc.setLineJoin("round");
  doc.setLineWidth(11 * 0.7 * u);
  const arc = (r) => {
    doc.setDrawColor(...WHITE);
    const steps = 36;
    let prev = null;
    for (let i = 0; i <= steps; i++) {
      const t = ((-90 - (270 * i) / steps) * Math.PI) / 180;
      const pt = P(60 + r * Math.cos(t), 60 + r * Math.sin(t));
      if (prev) doc.line(prev[0], prev[1], pt[0], pt[1]);
      prev = pt;
    }
  };
  arc(44);
  arc(22);
  doc.setDrawColor(...GOLD);
  doc.setFillColor(...GOLD);
  const c = P(60, 60);
  doc.circle(c[0], c[1], 9 * 0.7 * u, "F");
  const a1 = P(76, 44), a2 = P(102, 18), h1 = P(90, 16), h2 = P(104, 16), h3 = P(104, 30);
  doc.line(a1[0], a1[1], a2[0], a2[1]);
  doc.line(h1[0], h1[1], h2[0], h2[1]);
  doc.line(h2[0], h2[1], h3[0], h3[1]);
  doc.setLineCap("butt");
  doc.setLineJoin("miter");
}

function wordmark(doc, x, y, size, color) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(size);
  doc.setTextColor(...color);
  doc.text("zmeta", x, y);
  doc.setTextColor(...GOLD);
  doc.text(".", x + doc.getTextWidth("zmeta"), y);
  return doc.getTextWidth("zmeta.");
}

function drawDesligadoTag(doc, hookData, rows, nameCol) {
  if (hookData.section !== "body" || hookData.column.index !== nameCol) return;
  const row = rows[hookData.row.index];
  if (!row || !row.desligado) return;
  const cell = hookData.cell;
  const st = cell.styles;
  doc.setFont("helvetica", st.fontStyle || "normal");
  doc.setFontSize(st.fontSize);
  const padLeft = typeof st.cellPadding === "object" ? st.cellPadding.left || 0 : st.cellPadding || 0;
  const label = "DESLIGADO";
  const x = cell.x + padLeft + doc.getTextWidth(row.name) + 6;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.5);
  const w = doc.getTextWidth(label) + 8;
  const h = 10;
  const yTop = cell.y + (cell.height - h) / 2;
  doc.setFillColor(...RED_BG);
  doc.setDrawColor(...RED);
  doc.setLineWidth(0.5);
  doc.roundedRect(x, yTop, w, h, 2, 2, "FD");
  doc.setTextColor(...RED);
  doc.text(label, x + 4, yTop + h / 2, { baseline: "middle" });
}

// Selo da camada batida (Hiper/Super/Meta/…/Não atingiu) — a camada mais alta da loja em navy,
// a 2ª mais alta em dourado, as demais em dourado claro, "não atingiu" em cinza.
function tierStyle(tierLabel, goalTiers) {
  if (!tierLabel || tierLabel === "Não atingimento") return { fill: TRACK, text: MUTED, label: "Não atingiu" };
  const names = (goalTiers || []).map((g) => g.name);
  const idx = names.indexOf(tierLabel);
  const fromTop = idx >= 0 ? names.length - 1 - idx : 2;
  const label = tierLabel.replace(/\s*Meta$/i, "") || tierLabel;
  if (fromTop === 0 && names.length > 1) return { fill: NAVY, text: GOLD_LIGHT, label };
  if (fromTop === 1) return { fill: GOLD, text: NAVY, label };
  return { fill: GOLD_SOFT, text: GOLD_TEXT, label };
}

const TABLE_STYLES = {
  theme: "plain",
  styles: { font: "helvetica", fontSize: 9, textColor: NAVY, cellPadding: { top: 7, bottom: 7, left: 6, right: 6 }, lineColor: LINE, lineWidth: { bottom: 0.75 } },
  headStyles: { textColor: MUTED, fontStyle: "bold", fontSize: 7.5, lineWidth: { bottom: 1.2 }, lineColor: NAVY, cellPadding: { top: 4, bottom: 7, left: 6, right: 6 } },
  footStyles: { textColor: NAVY, fontStyle: "bold", fontSize: 9, fillColor: PAPER, lineWidth: 0 },
};

export function renderMonthlyReportPdf(jsPDF, autoTable, data, options = {}) {
  const opt = {
    faturamentoLoja: true,
    ranking: true,
    colaboradores: true,
    premiacoes: true,
    comissaoGerente: true,
    avulsos: true,
    resumo: true,
    ...options,
  };
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const CW = W - M * 2;
  let y = 0;

  const font = (style, size, color) => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(...color);
  };
  const newPage = () => {
    doc.addPage();
    y = TOP_CONT;
  };
  const ensure = (h) => {
    if (y + h > H - BOTTOM) newPage();
  };
  const sectionTitle = (text, minFollow = 60) => {
    ensure(22 + minFollow);
    font("bold", 8.5, NAVY);
    doc.setCharSpace(0.9);
    const t = text.toUpperCase();
    doc.text(t, M, y);
    const tw = doc.getTextWidth(t) + t.length * 0.9;
    doc.setCharSpace(0);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.75);
    doc.line(M + tw + 8, y - 3, W - M, y - 3);
    y += 14;
  };
  const label = (text, x, yy, color = MUTED, align = "left") => {
    font("bold", 7.5, color);
    doc.setCharSpace(0.5);
    doc.text(text.toUpperCase(), x, yy, { align });
    doc.setCharSpace(0);
  };

  const isCurrentMonth = (() => {
    const now = new Date();
    const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
    return data.month === cur;
  })();
  const employees = data.employees || [];
  const gerentes = data.gerentes || [];
  const goalTiers = data.goalTiers || [];
  const premiacoesIncluidas = (opt.premiacoes ? data.totals.premiacoes : 0) + (opt.avulsos ? data.totals.premiacoesAvulsas : 0);
  // 2026-11-30 (bug real apontado pelo Felipe): total a pagar e resumo só somam as seções MARCADAS
  // no modal — desmarcar "Comissão do gerente" (ou de colaboradores) tira o valor dos totais também.
  const comissaoColabIncluida = opt.colaboradores ? data.totals.comissaoColaboradores : 0;
  const comissaoGerenteIncluida = opt.comissaoGerente ? data.totals.comissaoGerente : 0;
  const totalGeral = comissaoColabIncluida + comissaoGerenteIncluida + premiacoesIncluidas;

  // ---------------- Cabeçalho (sempre) ----------------
  const bandH = 150;
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, W, bandH, "F");
  doc.setDrawColor(...NAVY_DECOR);
  doc.setLineWidth(1.1);
  doc.circle(W - 45, 30, 111, "S");
  doc.circle(W - 45, 30, 78, "S");
  // repinta a faixa abaixo da banda (círculos não podem vazar pro corpo)
  doc.setFillColor(...WHITE);
  doc.rect(0, bandH, W, 60, "F");
  doc.setFillColor(...GOLD);
  doc.rect(0, bandH, W, 3, "F");

  drawLogo(doc, M, 28, 28, [32, 60, 102]);
  wordmark(doc, M + 37, 42, 15, WHITE);
  font("normal", 9, [185, 192, 207]);
  doc.text("Relatório mensal de resultados", M + 35, 54);

  label("Período", W - M, 36, GOLD, "right");
  font("bold", 19.5, WHITE);
  doc.text(data.monthLabelText || "", W - M, 56, { align: "right" });

  doc.setDrawColor(...NAVY_LINE);
  doc.setLineWidth(0.75);
  doc.line(M, 84, W - M, 84);
  const gerenteNames = gerentes.map((g) => g.name).filter(Boolean).join(", ") || "—";
  const idCols = [
    { l: "Empresa", v: data.empresaName || "—", w: 1 },
    { l: "Loja", v: data.lojaName || "—", w: 1.3 },
    { l: gerentes.length > 1 ? "Gerentes" : "Gerente", v: gerenteNames, w: 1.1 },
    { l: "Gerado em", v: new Date().toLocaleDateString("pt-BR"), w: 0.8 },
  ];
  const wSum = idCols.reduce((s, c) => s + c.w, 0);
  let cx = M;
  idCols.forEach((c, i) => {
    const cw = (CW * c.w) / wSum;
    if (i > 0) {
      doc.setDrawColor(...NAVY_LINE);
      doc.line(cx, 96, cx, 128);
    }
    const tx = i > 0 ? cx + 13 : cx;
    label(c.l, tx, 105, GOLD);
    font("bold", 10.5, WHITE);
    const val = doc.splitTextToSize(String(c.v), cw - 18)[0];
    doc.text(val, tx, 120);
    cx += cw;
  });
  y = bandH + 3 + 30;

  // ---------------- Faturamento da loja ----------------
  if (opt.faturamentoLoja) {
    sectionTitle("Faturamento da loja", 200);
    const cardH = goalTiers.length ? 150 : 92;
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.75);
    doc.roundedRect(M, y, CW, cardH, 12, 12, "S");
    const ix = M + 18;
    label("Vendido no mês", ix, y + 24);
    font("bold", 28, NAVY);
    doc.text(formatBRL(data.soldLoja), ix, y + 54);

    // selo da camada batida
    const hit = data.tierLabel && data.tierLabel !== "Não atingimento";
    const badge = hit ? `Loja bateu a ${data.tierLabel}` : "Loja não bateu a meta";
    font("bold", 9.5, hit ? GOLD_TEXT : [74, 71, 64]);
    const bw = doc.getTextWidth(badge) + 22;
    doc.setFillColor(...(hit ? GOLD_SOFT : TRACK));
    doc.roundedRect(W - M - 18 - bw, y + 16, bw, 22, 11, 11, "F");
    doc.text(badge, W - M - 18 - bw / 2, y + 30.5, { align: "center" });

    if (goalTiers.length) {
      const maxT = Number(goalTiers[goalTiers.length - 1].total) || 1;
      const bx = ix;
      const bwid = CW - 36;
      const by = y + 76;
      doc.setFillColor(...TRACK);
      doc.roundedRect(bx, by, bwid, 9, 4.5, 4.5, "F");
      const fillW = Math.max(0, Math.min(1, data.soldLoja / maxT)) * bwid;
      if (fillW > 1) {
        doc.setFillColor(...GOLD);
        doc.roundedRect(bx, by, Math.max(fillW, 9), 9, 4.5, 4.5, "F");
      }
      goalTiers.forEach((g) => {
        const px = bx + (Number(g.total) / maxT) * bwid;
        doc.setFillColor(...NAVY);
        doc.rect(Math.min(px, bx + bwid - 0.75) - 0.75, by - 3, 1.5, 15, "F");
      });
      // legenda das camadas (os marcadores ficam perto demais pra rotular embaixo de cada um)
      let lx = bx;
      const ly = by + 30;
      goalTiers.forEach((g) => {
        const done = data.soldLoja >= Number(g.total);
        doc.setLineWidth(1);
        doc.setDrawColor(...(done ? GOLD : NAVY));
        doc.setFillColor(...GOLD);
        doc.circle(lx + 3.5, ly - 3, 3.5, done ? "FD" : "S");
        font("bold", 9, NAVY);
        doc.text(g.name, lx + 11, ly);
        const nw = doc.getTextWidth(g.name);
        font("normal", 9, MUTED);
        doc.text(kBRL(g.total), lx + 11 + nw + 4, ly);
        lx += 11 + nw + 4 + doc.getTextWidth(kBRL(g.total)) + 18;
      });
      const next = goalTiers.find((g) => data.soldLoja < Number(g.total));
      font("normal", 9.5, MUTED);
      const msg = next
        ? `${isCurrentMonth ? "Faltam" : "Faltaram"} ${formatBRL(Number(next.total) - data.soldLoja)} para a ${next.name}.`
        : "Todas as camadas da loja foram batidas.";
      doc.text(msg, ix, y + cardH - 14);
    }
    y += cardH + 10;

    // 3 indicadores
    // 2026-12-31: rótulos explícitos (antes "Atingimento da meta" era contra a próxima camada e
    // "Vendedores na meta" contava a meta INDIVIDUAL — parecia contradizer o selo da loja).
    // "Total a pagar" só aparece se o Resumo estiver marcado no modal.
    const topTier = goalTiers.length ? goalTiers[goalTiers.length - 1] : null;
    const kpis = [
      topTier
        ? { l: `% da ${topTier.name} da loja`, v: pctBR(Number(topTier.total) ? (data.soldLoja / Number(topTier.total)) * 100 : 0) }
        : { l: "Atingimento da meta", v: pctBR(data.atingimentoPct) },
      opt.resumo && { l: "Total a pagar", v: formatBRL(totalGeral) },
      { l: "Bateram a própria meta", v: `${employees.filter((e) => e.tierLabel && e.tierLabel !== "Não atingimento").length} de ${employees.length}` },
    ].filter(Boolean);
    const kw = (CW - 9 * (kpis.length - 1)) / kpis.length;
    kpis.forEach((k, i) => {
      const kx = M + i * (kw + 9);
      doc.setFillColor(...PAPER);
      doc.roundedRect(kx, y, kw, 50, 10, 10, "F");
      label(k.l, kx + 12, y + 18);
      font("bold", 16, NAVY);
      doc.text(k.v, kx + 12, y + 38);
    });
    y += 50 + 26;
  }

  // ---------------- Ranking ----------------
  if (opt.ranking) {
    const sellers = employees.filter((e) => e.sold > 0);
    sectionTitle("Ranking de vendedores", sellers.length >= 3 ? 190 : 40);
    if (!sellers.length) {
      font("normal", 9.5, MUTED);
      doc.text("Nenhuma venda registrada no mês.", M, y + 4);
      y += 30;
    } else {
      const top = sellers[0].sold || 1;
      let rest = sellers;
      if (sellers.length >= 3) {
        const podium = [
          { e: sellers[1], pos: 2, h: 64, fill: SILVER, av: [238, 240, 244], avText: NAVY },
          { e: sellers[0], pos: 1, h: 88, fill: GOLD, av: GOLD_SOFT, avText: GOLD_TEXT },
          { e: sellers[2], pos: 3, h: 48, fill: BRONZE, av: [247, 235, 224], avText: [122, 74, 36] },
        ];
        const colW = 150;
        const gap = 10;
        const startX = (W - (colW * 3 + gap * 2)) / 2;
        const baseY = y + 4 + 40 + 30 + 88 + 8; // avatar + nome/valor + bloco mais alto
        podium.forEach((p, i) => {
          const px = startX + i * (colW + gap);
          const mid = px + colW / 2;
          const blockTop = baseY - p.h;
          const r = p.pos === 1 ? 19 : 16;
          const avY = blockTop - 8 - 26 - r * 2 - 8;
          // foto do colaborador (já recortada em círculo, ver loadAvatarPng); sem foto ou se ela não
          // carregar, cai nas iniciais como antes.
          const photo = options.avatars?.[p.e.id];
          if (photo) {
            doc.addImage(photo, "PNG", mid - r, avY, r * 2, r * 2);
            if (p.pos === 1) {
              doc.setDrawColor(...GOLD);
              doc.setLineWidth(1.5);
              doc.circle(mid, avY + r, r, "S");
            }
          } else {
            doc.setFillColor(...p.av);
            if (p.pos === 1) {
              doc.setDrawColor(...GOLD);
              doc.setLineWidth(1.5);
              doc.circle(mid, avY + r, r, "FD");
            } else {
              doc.circle(mid, avY + r, r, "F");
            }
            font("bold", p.pos === 1 ? 12 : 11, p.avText);
            doc.text(initials(p.e.name), mid, avY + r + 4, { align: "center" });
          }
          font("bold", p.pos === 1 ? 11 : 10.5, NAVY);
          doc.text(doc.splitTextToSize(p.e.name, colW - 6)[0], mid, blockTop - 22, { align: "center" });
          font("normal", 9.5, MUTED);
          doc.text(formatBRL(p.e.sold), mid, blockTop - 10, { align: "center" });
          doc.setFillColor(...p.fill);
          doc.roundedRect(px, blockTop, colW, p.h + 6, 9, 9, "F");
          doc.rect(px, baseY - 6, colW, 6, "F");
          font("bold", p.pos === 1 ? 22 : 19, NAVY);
          doc.text(`${p.pos}º`, mid, blockTop + p.h / 2 + 7, { align: "center" });
        });
        doc.setFillColor(...NAVY);
        doc.rect(M, baseY, CW, 1.5, "F");
        y = baseY + 6;
        rest = sellers.slice(3);
      }
      // demais posições: barra relativa ao 1º + participação no faturamento
      rest.forEach((e) => {
        ensure(28);
        const pos = sellers.indexOf(e) + 1;
        const rowMid = y + 13;
        font("bold", 10, MUTED);
        doc.text(`${pos}º`, M + 14, rowMid + 3.5, { align: "center" });
        font("bold", 10, NAVY);
        doc.text(doc.splitTextToSize(e.name, 136)[0], M + 36, rowMid + 3.5);
        const barX = M + 180;
        const barW = CW - 180 - 150;
        doc.setFillColor(...TRACK);
        doc.roundedRect(barX, rowMid - 3, barW, 6, 3, 3, "F");
        doc.setFillColor(...NAVY);
        doc.roundedRect(barX, rowMid - 3, Math.max(6, (e.sold / top) * barW), 6, 3, 3, "F");
        font("bold", 10, NAVY);
        doc.text(formatBRL(e.sold), W - M - 50, rowMid + 3.5, { align: "right" });
        font("normal", 9, MUTED);
        doc.text(pctBR(data.soldLoja ? (e.sold / data.soldLoja) * 100 : 0), W - M, rowMid + 3.5, { align: "right" });
        doc.setDrawColor(...LINE);
        doc.setLineWidth(0.75);
        doc.line(M, y + 26, W - M, y + 26);
        y += 26;
      });
      y += 8;
      if (sellers.length >= 3) {
        font("normal", 8.5, MUTED);
        const shares = sellers
          .slice(0, 6)
          .map((e) => `${String(e.name).split(/\s+/)[0]} ${pctBR(data.soldLoja ? (e.sold / data.soldLoja) * 100 : 0)}`)
          .join(" · ");
        if (rest.length === 0) {
          doc.text(`Participação no faturamento: ${shares}${sellers.length > 6 ? " · …" : ""}`, M, y + 6, { maxWidth: CW });
          y += 14;
        } else {
          doc.text("Percentual = participação de cada vendedor no faturamento da loja.", M, y + 6);
          y += 14;
        }
      }
      y += 20;
    }
  }

  // ---------------- Comissão por colaborador ----------------
  if (opt.colaboradores) {
    sectionTitle("Comissão por colaborador", 80);
    const showPrizes = !!opt.premiacoes;
    const head = ["Colaborador", "Vendido", "Meta própria", "%", "Comissão", ...(showPrizes ? ["Prêmios"] : []), "Adv."];
    const advCol = head.length - 1;
    autoTable(doc, {
      ...TABLE_STYLES,
      startY: y,
      margin: { left: M, right: M, top: TOP_CONT, bottom: BOTTOM },
      head: [head],
      body: employees.map((e) => [
        e.name,
        formatBRL(e.sold),
        "",
        pctBR(e.commissionPct),
        formatBRL(e.commission),
        ...(showPrizes ? [e.prizes > 0 ? formatBRL(e.prizes) : "—"] : []),
        String(e.warningsCount),
      ]),
      foot: [[
        "Total",
        formatBRL(data.soldLoja),
        "",
        "",
        formatBRL(data.totals.comissaoColaboradores),
        ...(showPrizes ? [formatBRL(data.totals.premiacoes)] : []),
        String(data.totals.advertencias),
      ]],
      columnStyles: {
        0: { fontStyle: "bold" },
        1: { halign: "right" },
        2: { cellWidth: 82 },
        3: { halign: "right" },
        4: { halign: "right", fontStyle: "bold" },
        ...(showPrizes ? { 5: { halign: "right" } } : {}),
        [advCol]: { halign: "right", cellWidth: 36 },
      },
      didParseCell: (h) => {
        if (h.section === "head" && [1, 3, 4, advCol, ...(showPrizes ? [5] : [])].includes(h.column.index)) h.cell.styles.halign = "right";
        if (h.section === "foot" && h.column.index !== 0 && h.column.index !== 2 && h.column.index !== 3) h.cell.styles.halign = "right";
        if (h.section === "body" && h.column.index === advCol && Number(h.cell.raw) > 0) {
          h.cell.styles.textColor = RED;
          h.cell.styles.fontStyle = "bold";
        }
      },
      didDrawCell: (h) => {
        drawDesligadoTag(doc, h, employees, 0);
        if (h.section === "body" && h.column.index === 2) {
          const e = employees[h.row.index];
          if (!e) return;
          const ts = tierStyle(e.tierLabel, goalTiers);
          doc.setFont("helvetica", "bold");
          doc.setFontSize(8);
          const pw = doc.getTextWidth(ts.label) + 14;
          const ph = 14;
          const px = h.cell.x + 6;
          const py = h.cell.y + (h.cell.height - ph) / 2;
          doc.setFillColor(...ts.fill);
          doc.roundedRect(px, py, pw, ph, 7, 7, "F");
          doc.setTextColor(...ts.text);
          doc.text(ts.label, px + pw / 2, py + ph / 2, { align: "center", baseline: "middle" });
        }
      },
    });
    y = doc.lastAutoTable.finalY + 10;
    ensure(24);
    font("normal", 8.5, MUTED);
    const cotas = goalTiers.length && employees.length && data.cotaLabels ? ` (${data.cotaLabels})` : "";
    doc.text(
      `"Meta própria" = maior camada que o vendedor bateu na cota dele${cotas}. Por isso pode ser diferente da camada que a loja bateu no total. O % de comissão vem dessa camada.`,
      M,
      y + 4,
      { maxWidth: CW }
    );
    y += 42;
  }

  // ---------------- Comissão do gerente ----------------
  if (opt.comissaoGerente && gerentes.length) {
    sectionTitle(gerentes.length > 1 ? "Comissão dos gerentes" : "Comissão do gerente", 70);
    gerentes.forEach((g) => {
      ensure(66);
      doc.setDrawColor(...LINE);
      doc.setLineWidth(0.75);
      doc.roundedRect(M, y, CW, 58, 12, 12, "S");
      font("bold", 11, NAVY);
      doc.text(g.name || "—", M + 16, y + 24);
      font("normal", 9, MUTED);
      const tierTxt = g.tierLabel && g.tierLabel !== "Não atingimento" ? g.tierLabel : "meta não batida";
      doc.text(`${pctBR(g.pct)} sobre ${formatBRL(g.sold)} · venda da equipe · ${tierTxt}`, M + 16, y + 40);
      font("bold", 17, NAVY);
      doc.text(formatBRL(g.amount), W - M - 16, y + 35, { align: "right" });
      y += 66;
    });
    if (gerentes.length > 1) {
      font("bold", 9.5, NAVY);
      doc.text(`Total dos gerentes: ${formatBRL(data.totals.comissaoGerente)}`, W - M, y + 4, { align: "right" });
      y += 14;
    }
    y += 20;
  }

  // ---------------- Premiações do mês (detalhe) ----------------
  const prizeItems = (data.prizeItems || []).filter((p) => (p.kind === "avulso" ? opt.avulsos : opt.premiacoes));
  if (prizeItems.length) {
    sectionTitle("Premiações do mês", 80);
    // total por pessoa: linha "Total <nome>" depois do último lançamento de quem tem mais de um
    // (a lista já vem agrupada por pessoa). Avulso conta por nome.
    const prizeRowsWithTotals = [];
    prizeItems.forEach((p, i) => {
      const prev = prizeItems[i - 1];
      prizeRowsWithTotals.push(prev && prev.name === p.name && prev.kind === p.kind ? { ...p, repeat: true } : p);
      const next = prizeItems[i + 1];
      if (next && next.name === p.name && next.kind === p.kind) return;
      const group = prizeItems.filter((q) => q.name === p.name && q.kind === p.kind);
      if (group.length > 1) prizeRowsWithTotals.push({ subtotal: true, name: p.name, desligado: p.desligado, amount: group.reduce((t, q) => t + q.amount, 0) });
    });
    autoTable(doc, {
      ...TABLE_STYLES,
      startY: y,
      margin: { left: M, right: M, top: TOP_CONT, bottom: BOTTOM },
      head: [["Premiado", "Motivo / descrição", "Data", "Valor"]],
      body: prizeRowsWithTotals.map((p) => (p.subtotal
        ? [`Total ${p.name}`, "", "", formatBRL(p.amount)]
        : [
          // nome só na 1ª linha de cada pessoa (as seguintes ficam em branco — lista mais limpa)
          p.repeat ? "" : p.kind === "avulso" ? `${p.name} · ${p.role || "sem cadastro"}` : p.name,
          p.description || "—",
          ddmm(p.createdAt) || "—",
          formatBRL(p.amount),
        ])),
      foot: [[`${prizeItems.length} ${prizeItems.length === 1 ? "premiação" : "premiações"}`, "", "", formatBRL(prizeItems.reduce((s, p) => s + p.amount, 0))]],
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 150 },
        2: { cellWidth: 60, textColor: MUTED },
        3: { halign: "right", fontStyle: "bold", cellWidth: 78 },
      },
      didParseCell: (h) => {
        if ((h.section === "head" || h.section === "foot") && h.column.index === 3) h.cell.styles.halign = "right";
        if (h.section === "body" && prizeRowsWithTotals[h.row.index]?.subtotal) {
          h.cell.styles.fillColor = GOLD_SOFT;
          h.cell.styles.fontStyle = "bold";
          h.cell.styles.textColor = NAVY;
        }
        if (h.section === "body" && prizeRowsWithTotals[h.row.index]?.kind === "avulso" && !prizeRowsWithTotals[h.row.index]?.subtotal) {
          h.cell.styles.fillColor = AVULSO_BG;
          if (h.column.index === 0 || h.column.index === 3) h.cell.styles.textColor = AVULSO_TEXT;
        }
      },
      didDrawCell: (h) => { const r = prizeRowsWithTotals[h.row.index]; if (r && !r.subtotal && !r.repeat) drawDesligadoTag(doc, h, prizeRowsWithTotals, 0); },
    });
    y = doc.lastAutoTable.finalY + 10;
    const pending = opt.premiacoes ? (data.pendingPrizes || []) : [];
    if (pending.length) {
      ensure(22);
      const txt = `Fora do total — aguardando validação do prêmio do mês: ${pending.map((p) => `${p.name} (${formatBRL(p.amount)})`).join(", ")}. Total com elas: ${formatBRL(prizeItems.reduce((t, p) => t + p.amount, 0) + pending.reduce((t, p) => t + p.amount, 0))}.`;
      font("bold", 8.5, GOLD_TEXT);
      const lines = doc.splitTextToSize(txt, CW);
      doc.text(lines, M, y + 4);
      y += 12 * lines.length + 6;
    }
    if (prizeItems.some((p) => p.kind === "avulso") || opt.premiacoes) {
      ensure(20);
      font("normal", 8.5, MUTED);
      doc.text(
        "Premiação de colaborador só entra no relatório depois de validada pelo gestor. Em azul: avulsa (pessoa sem cadastro no Z Meta, ex.: estoquista).",
        M,
        y + 4,
        { maxWidth: CW }
      );
      y += 24;
    }
    y += 24;
  }

  // ---------------- Resumo do pagamento ----------------
  if (opt.resumo) {
    sectionTitle("Resumo do pagamento", 140);
    const cardH = 132;
    doc.setFillColor(...NAVY);
    doc.roundedRect(M, y, CW, cardH, 14, 14, "F");
    label("Total geral a pagar", M + 20, y + 26, GOLD);
    font("bold", 27, WHITE);
    doc.text(formatBRL(totalGeral), M + 20, y + 56);
    const segs = [
      opt.colaboradores && { l: "Comissão colaboradores", v: comissaoColabIncluida, c: GOLD },
      opt.comissaoGerente && { l: gerentes.length > 1 ? "Comissão gerentes" : "Comissão gerente", v: comissaoGerenteIncluida, c: GOLD_LIGHT },
      (opt.premiacoes || opt.avulsos) && { l: "Premiações", v: premiacoesIncluidas, c: SLATE },
    ].filter(Boolean);
    const hasCom = opt.colaboradores || opt.comissaoGerente;
    const hasPrem = opt.premiacoes || opt.avulsos;
    font("normal", 9.5, [185, 192, 207]);
    doc.text(hasCom && hasPrem ? "comissões + premiações" : hasCom ? "comissões" : hasPrem ? "premiações" : "", W - M - 20, y + 42, { align: "right" });
    doc.text(`${pctBR(data.soldLoja ? (totalGeral / data.soldLoja) * 100 : 0)} do faturamento`, W - M - 20, y + 55, { align: "right" });

    const barY = y + 72;
    const barW = CW - 40;
    const positive = segs.filter((s) => s.v > 0);
    if (totalGeral > 0 && positive.length) {
      const gapW = 2.5;
      const avail = barW - gapW * (positive.length - 1);
      let bx = M + 20;
      positive.forEach((s, i) => {
        const w = Math.max(2, (s.v / totalGeral) * avail);
        doc.setFillColor(...s.c);
        if (positive.length === 1) doc.roundedRect(bx, barY, w, 10, 5, 5, "F");
        else if (i === 0) {
          doc.roundedRect(bx, barY, w, 10, 5, 5, "F");
          doc.rect(bx + w - 5, barY, 5, 10, "F");
        } else if (i === positive.length - 1) {
          doc.roundedRect(bx, barY, w, 10, 5, 5, "F");
          doc.rect(bx, barY, 5, 10, "F");
        } else doc.rect(bx, barY, w, 10, "F");
        bx += w + gapW;
      });
    } else {
      doc.setFillColor(...NAVY_LINE);
      doc.roundedRect(M + 20, barY, barW, 10, 5, 5, "F");
    }
    const lw = barW / Math.max(3, segs.length);
    segs.forEach((s, i) => {
      const lx = M + 20 + i * lw;
      doc.setFillColor(...s.c);
      doc.roundedRect(lx, barY + 24, 7.5, 7.5, 2, 2, "F");
      font("normal", 8.5, [213, 217, 226]);
      doc.text(s.l, lx + 13, barY + 30.5);
      font("bold", 12.5, WHITE);
      doc.text(formatBRL(s.v), lx, barY + 48);
    });
    y += cardH + 16;

    // 2026-12-31, pedido do Felipe: quanto cada pessoa recebe no total (comissão + premiações),
    // respeitando as seções marcadas no modal.
    const showCom = opt.colaboradores;
    const showPrem = opt.premiacoes;
    const payRows = [];
    employees.forEach((e) => {
      const com = showCom ? e.commission || 0 : 0;
      const pr = showPrem ? e.prizes || 0 : 0;
      if (com + pr > 0) payRows.push({ name: e.name, desligado: e.desligado, role: "Vendedor", com, pr });
    });
    if (opt.comissaoGerente) gerentes.forEach((g) => { if ((g.amount || 0) > 0) payRows.push({ name: g.name, role: "Gerente", com: g.amount || 0, pr: 0 }); });
    if (opt.avulsos) {
      const byName = {};
      (data.prizeItems || []).filter((p) => p.kind === "avulso").forEach((p) => {
        const k = `${p.name}|${p.role || ""}`;
        byName[k] = byName[k] || { name: p.name, role: p.role || "Sem cadastro", avulso: true, com: 0, pr: 0 };
        byName[k].pr += p.amount;
      });
      Object.values(byName).forEach((r) => payRows.push(r));
    }
    if (payRows.length) {
      const anyCom = payRows.some((r) => r.com > 0);
      const anyPr = payRows.some((r) => r.pr > 0);
      const head = ["A pagar por pessoa", "Função", ...(anyCom ? ["Comissão"] : []), ...(anyPr ? ["Premiações"] : []), "Total"];
      const totCol = head.length - 1;
      autoTable(doc, {
        ...TABLE_STYLES,
        startY: y,
        margin: { left: M, right: M, top: TOP_CONT, bottom: BOTTOM },
        head: [head],
        body: payRows.map((r) => [r.name, r.role, ...(anyCom ? [r.com ? formatBRL(r.com) : "—"] : []), ...(anyPr ? [r.pr ? formatBRL(r.pr) : "—"] : []), formatBRL(r.com + r.pr)]),
        foot: [["Total", "", ...(anyCom ? [formatBRL(payRows.reduce((t, r) => t + r.com, 0))] : []), ...(anyPr ? [formatBRL(payRows.reduce((t, r) => t + r.pr, 0))] : []), formatBRL(payRows.reduce((t, r) => t + r.com + r.pr, 0))]],
        columnStyles: { 0: { fontStyle: "bold" }, 1: { textColor: MUTED, cellWidth: 80 }, [totCol]: { halign: "right", fontStyle: "bold", cellWidth: 90 }, ...(anyCom ? { 2: { halign: "right", cellWidth: 90 } } : {}), ...(anyPr ? { [anyCom ? 3 : 2]: { halign: "right", cellWidth: 90 } } : {}) },
        didParseCell: (h) => {
          if ((h.section === "head" || h.section === "foot") && h.column.index >= 2) h.cell.styles.halign = "right";
          if (h.section === "body" && payRows[h.row.index]?.avulso) {
            h.cell.styles.fillColor = AVULSO_BG;
            if (h.column.index === 0) h.cell.styles.textColor = AVULSO_TEXT;
          }
        },
        didDrawCell: (h) => drawDesligadoTag(doc, h, payRows, 0),
      });
      y = doc.lastAutoTable.finalY + 20;
    } else {
      y += 10;
    }
  }

  // ---------------- Assinaturas (com o resumo do pagamento) ----------------
  if (opt.resumo) {
    ensure(70);
    y += 30;
    const sw = (CW - 30) / 2;
    [["Conferido por", "Gerente · data"], ["Aprovado por", "Sócio / financeiro · data"]].forEach(([t, s], i) => {
      const sx = M + i * (sw + 30);
      doc.setDrawColor(...NAVY);
      doc.setLineWidth(0.75);
      doc.line(sx, y, sx + sw, y);
      font("bold", 9.5, NAVY);
      doc.text(t, sx, y + 14);
      font("normal", 8.5, MUTED);
      doc.text(s, sx, y + 26);
    });
    y += 30;
  }

  // ---------------- Cabeçalho corrido (pág. 2+) e rodapé ----------------
  const pageCount = doc.internal.getNumberOfPages();
  const footerLeft = `Z Meta · ${data.lojaName || "Loja"} · ${data.monthLabelText || ""}`;
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    if (i > 1) {
      drawLogo(doc, M, 32, 17);
      const ww = wordmark(doc, M + 24, 44.5, 11, NAVY);
      font("normal", 10, MUTED);
      doc.text(" · Relatório mensal", M + 24 + ww, 44.5);
      font("bold", 9.5, NAVY);
      doc.text(`${data.lojaName || ""} · ${data.monthLabelText || ""}`, W - M, 44.5, { align: "right" });
      doc.setFillColor(...GOLD);
      doc.rect(M, 56, CW, 1.5, "F");
    }
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.75);
    doc.line(M, H - 40, W - M, H - 40);
    font("normal", 8.5, MUTED);
    doc.text(footerLeft, M, H - 26);
    doc.text(`Página ${i} de ${pageCount}`, W - M, H - 26, { align: "right" });
  }

  return doc;
}

// Baixa a foto e devolve um PNG quadrado já recortado em círculo (fundo transparente), pronto pro
// jsPDF. Qualquer falha (sem foto, CORS, timeout) devolve null e o PDF usa as iniciais.
async function loadAvatarPng(url, px = 192) {
  if (!url || typeof document === "undefined") return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const blob = await res.blob();
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = URL.createObjectURL(blob);
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (!side) return null;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = px;
    const ctx = canvas.getContext("2d");
    ctx.beginPath();
    ctx.arc(px / 2, px / 2, px / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, px, px);
    URL.revokeObjectURL(img.src);
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

export async function downloadMonthlyReportPdf(data, options = {}) {
  const podium = (data.employees || []).filter((e) => e.sold > 0).sort((a, b) => b.sold - a.sold).slice(0, 3);
  const [[{ jsPDF }, autoTableModule], photos] = await Promise.all([
    Promise.all([import("jspdf"), import("jspdf-autotable")]),
    Promise.all(podium.map((e) => loadAvatarPng(e.avatarUrl))),
  ]);
  const avatars = {};
  podium.forEach((e, i) => { if (photos[i]) avatars[e.id] = photos[i]; });
  const doc = renderMonthlyReportPdf(jsPDF, autoTableModule.default, data, { ...options, avatars });
  const safeLoja = (data.lojaName || "loja").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase();
  doc.save(`relatorio-mensal-${safeLoja}-${data.month}.pdf`);
}
