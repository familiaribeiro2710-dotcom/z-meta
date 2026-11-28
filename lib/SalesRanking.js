"use client";
// redesign v2 (2026-11-28, protótipo "Z Meta — Protótipo Redesign"): lista do card "Ranking de
// vendas" com pódio pros 3 primeiros. Componente ÚNICO usado por ColaboradorView, GerenteView e
// HierarchyHome (2x) — regra de ouro: o mesmo dashboard tem que ser idêntico entre papéis. Só
// apresentação: recebe as linhas já ordenadas (maior venda primeiro) exatamente como antes.
// Pódio só aparece com 3+ pessoas com venda > R$0 — com menos que isso, fica só a lista (um
// pódio com R$0 no 3º lugar não significa nada).
import Avatar from "./Avatar";
import CountUp from "./CountUp";

function rankPosClass(idx) {
  if (idx === 0) return "rank-pos-1";
  if (idx === 1) return "rank-pos-2";
  if (idx === 2) return "rank-pos-3";
  return "rank-pos-plain";
}

// ordem visual do pódio: 2º, 1º, 3º
const PODIUM = [
  { idx: 1, h: "h-16 sm:h-20", av: 44, block: "podium-2", delay: 120 },
  { idx: 0, h: "h-24 sm:h-28", av: 56, block: "podium-1", delay: 0 },
  { idx: 2, h: "h-12 sm:h-14", av: 40, block: "podium-3", delay: 220 },
];

export default function SalesRanking({ rows, meId }) {
  const list = rows || [];
  const withSales = list.filter((r) => Number(r.sold || 0) > 0).length;
  const showPodium = withSales >= 3;
  const rest = showPodium ? list.slice(3) : list;
  const offset = showPodium ? 3 : 0;

  return (
    <>
      {showPodium && (
        <div className="flex items-end justify-center gap-2 sm:gap-3 pt-2 pb-4 max-w-md mx-auto">
          {PODIUM.map(({ idx, h, av, block, delay }) => {
            const r = list[idx];
            const isMe = meId && r.id === meId;
            return (
              <div key={r.id} className="flex-1 min-w-0 flex flex-col items-center gap-1.5">
                <div className="podium-avatar rounded-full" style={{ animationDelay: `${delay + 150}ms` }}>
                  <Avatar name={r.name} avatarUrl={r.avatar_url} size={av} className={idx === 0 ? "ring-2 ring-gold ring-offset-2 ring-offset-surface" : ""} />
                </div>
                <span className={`text-xs sm:text-sm font-bold truncate max-w-full ${isMe ? "text-goldtext" : "text-navy"}`}>
                  {r.name.split(" ")[0]}{isMe ? " (você)" : ""}
                </span>
                <span className="text-[11px] sm:text-xs font-semibold text-muted whitespace-nowrap"><CountUp value={r.sold} currency /></span>
                <div className={`podium-block ${block} ${h} w-full rounded-t-2xl flex justify-center pt-2 text-lg sm:text-xl font-extrabold`} style={{ animationDelay: `${delay}ms` }}>
                  {idx + 1}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {rest.length > 0 && (
        <ul className={showPodium ? "border-t border-line" : ""}>
          {rest.map((r, i) => {
            const idx = i + offset;
            const isMe = meId && r.id === meId;
            return (
              <li key={r.id} className={`row-card reveal-up ${isMe ? "bg-goldlight/10 -mx-2 px-2 rounded-xl" : ""}`} style={{ animationDelay: `${i * 60}ms` }}>
                <span className={`rank-pos ${rankPosClass(idx)}`}>{idx + 1}</span>
                <Avatar name={r.name} avatarUrl={r.avatar_url} size={32} />
                <span className={`font-medium text-xs sm:text-sm truncate flex-1 min-w-0 ${isMe ? "text-goldlight" : "text-white"}`}>
                  {r.name}
                  {isMe ? " (você)" : ""}
                </span>
                <span className={`font-bold text-xs sm:text-sm shrink-0 whitespace-nowrap text-goldlight`}><CountUp value={r.sold} currency /></span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
