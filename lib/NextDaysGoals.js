"use client";
import { useState } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
import { dailyGoalsAhead } from "./weekdayWeights";
import { formatBRL } from "./scoring";
import AutoFitText from "./AutoFitText";

const FIRST = 7; // no começo do mês seriam ~30 dias — mostra uma semana e deixa abrir o resto

// 2026-12 (pedido do Felipe): "ver a meta dos dias seguintes" no herocard da loja (gerente e
// sócio/supervisor, vestuário). Fechado por padrão — um toque abre a lista do dia de hoje até o
// fim do mês. Mesma conta da meta de hoje (ver dailyGoalsAhead em weekdayWeights.js). Vai DENTRO
// de um .hero-card.
export default function NextDaysGoals({ month, today, resto, weights, tierName }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const list = dailyGoalsAhead(month, today, resto, weights);
  if (list.length < 2) return null;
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
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {(all ? list : list.slice(0, FIRST)).map((d, i) => (
              <div
                key={d.date}
                className={`rounded-xl px-3 py-2.5 border min-w-0 ${i === 0 ? "bg-gold/15 border-gold/50" : "bg-white/[0.06] border-white/10"}`}
              >
                <p className={`text-[11px] font-bold ${i === 0 ? "text-goldlight" : "text-white/60"}`}>
                  {d.dow} {d.date.slice(8, 10)}/{d.date.slice(5, 7)}{i === 0 ? " · hoje" : ""}
                </p>
                <AutoFitText className="text-sm sm:text-base font-extrabold text-white mt-0.5">{formatBRL(d.goal)}</AutoFitText>
              </div>
            ))}
          </div>
          {list.length > FIRST && (
            <button type="button" onClick={() => setAll((a) => !a)} className="text-[11px] font-bold text-goldlight hover:text-white mt-2">
              {all ? "Mostrar só os próximos 7 dias" : `Mostrar até o fim do mês (${list.length} dias)`}
            </button>
          )}
          <p className="text-[11px] text-white/50 mt-2.5">
            {weights ? "Dividido pelo peso de cada dia da semana" : "Dividido igualmente entre os dias"} até bater a {tierName || "meta"}. É uma projeção: o que a loja vender hoje diminui as metas dos dias seguintes.
          </p>
        </div>
      )}
    </div>
  );
}
