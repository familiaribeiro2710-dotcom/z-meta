"use client";
import { useState } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
import { dailyGoalsAhead } from "./weekdayWeights";
import { formatBRL } from "./scoring";

const FIRST = 7; // no começo do mês seriam ~30 dias — mostra uma semana e deixa abrir o resto

// 2026-12 (pedido do Felipe): "ver a meta dos dias seguintes" no herocard da loja (gerente e
// sócio/supervisor, vestuário). Fechado por padrão — um toque abre a lista do dia de hoje até o
// fim do mês. Mesma conta da meta de hoje (ver dailyGoalsAhead em weekdayWeights.js). Vai DENTRO
// de um .hero-card.
// 2026-12-26 (pedido do Felipe): dá pra escolher pra QUAL camada ver a meta diária (Meta, Super,
// Hiper...). Começa na camada em jogo; camadas já batidas aparecem marcadas e desabilitadas.
// A escolha vale só pra esta lista — o número grande do herocard continua sendo a camada em jogo.
export default function NextDaysGoals({ month, today, sold, tiers, weights }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const sorted = [...(tiers || [])].filter((t) => Number(t.total) > 0).sort((a, b) => Number(a.total) - Number(b.total));
  const firstOpen = sorted.findIndex((t) => Number(sold) < Number(t.total));
  const [pick, setPick] = useState(null);
  const idx = pick != null && sorted[pick] && Number(sold) < Number(sorted[pick].total) ? pick : firstOpen;
  const tier = sorted[idx];
  const resto = tier ? Math.max(0, Number(tier.total) - Number(sold)) : 0;
  const list = dailyGoalsAhead(month, today, resto, weights);
  if (!tier || list.length < 2) return null;
  return (
    <div className="relative mt-4 pt-4 border-t border-white/10">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex items-center gap-1.5 text-xs font-bold text-goldlight hover:text-white transition-colors"
      >
        <CalendarDays size={14} /> {open ? "Esconder" : "Ver"} meta dos próximos dias
        <ChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-3 animate-pop">
          {sorted.length > 1 && (
            <div className="flex flex-wrap gap-2 mb-3" role="radiogroup" aria-label="Camada da meta">
              {sorted.map((t, i) => {
                const hit = Number(sold) >= Number(t.total);
                const on = i === idx;
                return (
                  <button
                    key={t.name + i}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={hit}
                    onClick={() => setPick(i)}
                    className={`h-8 px-3 rounded-full text-xs font-bold border transition-colors ${on ? "bg-gold border-gold text-white" : hit ? "border-white/10 text-white/35 line-through cursor-not-allowed" : "border-white/20 text-white/80 hover:border-white/50"}`}
                  >
                    {t.name}{hit ? " ✓" : ""}
                  </button>
                );
              })}
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {(all ? list : list.slice(0, FIRST)).map((d, i) => (
              <div
                key={d.date}
                className={`rounded-xl px-3 py-2.5 border min-w-0 ${i === 0 ? "bg-gold/15 border-gold/50" : "bg-white/[0.06] border-white/10"}`}
              >
                <p className={`text-[11px] font-bold ${i === 0 ? "text-goldlight" : "text-white/60"}`}>
                  {d.dow} {d.date.slice(8, 10)}/{d.date.slice(5, 7)}{i === 0 ? " · hoje" : ""}
                </p>
                <p className="text-sm sm:text-[15px] font-extrabold text-white mt-0.5 whitespace-nowrap tabular-nums">{formatBRL(d.goal)}</p>
              </div>
            ))}
          </div>
          {list.length > FIRST && (
            <button type="button" onClick={() => setAll((a) => !a)} className="text-[11px] font-bold text-goldlight hover:text-white mt-2">
              {all ? "Mostrar só os próximos 7 dias" : `Mostrar até o fim do mês (${list.length} dias)`}
            </button>
          )}
          <p className="text-[11px] text-white/50 mt-2.5">
            {weights ? "Dividido pelo peso de cada dia da semana" : "Dividido igualmente entre os dias"} até bater a {tier.name} (faltam {formatBRL(resto)}). É uma projeção: o que a loja vender hoje diminui as metas dos dias seguintes.
          </p>
        </div>
      )}
    </div>
  );
}
