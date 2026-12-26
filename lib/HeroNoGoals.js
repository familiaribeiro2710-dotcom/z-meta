"use client";
import { Plus, Target } from "lucide-react";
import { formatBRL } from "./scoring";

// 2026-12 (mockup "Mês sem metas" aprovado): conteúdo do herocard quando o mês ATUAL ainda não
// tem metas cadastradas — antes ficava só um "R$ 0,00" num bloco azul vazio. Gestor (canManage)
// ganha o atalho pra aba Metas (evento "zmeta:goto-tab", ver lib/AppShell.js); colaborador e
// leitor recebem o aviso sem botão. Vai DENTRO de um .hero-card.
export default function HeroNoGoals({ monthName, placeName, sold, canManage, colaborador = false }) {
  if (colaborador) {
    return (
      <div className="relative">
        <p className="text-xs font-semibold text-white/70 flex items-center gap-2"><Target size={16} className="text-goldlight" /> Sua meta de {monthName}</p>
        <p className="text-2xl sm:text-3xl font-extrabold text-white mt-2 leading-tight">Seu gestor ainda não cadastrou as metas do mês</p>
        <p className="text-xs sm:text-sm font-semibold text-white/60 mt-2">Pode lançar suas vendas normalmente — elas contam assim que a meta entrar. Vendido até hoje: <b className="text-white">{formatBRL(sold)}</b></p>
      </div>
    );
  }
  return (
    <div className="relative">
      <p className="text-xs font-semibold text-white/70 flex items-center gap-2"><Target size={16} className="text-goldlight" /> {monthName[0].toUpperCase() + monthName.slice(1)}{placeName ? ` · ${placeName}` : ""}</p>
      <p className="text-2xl sm:text-4xl font-extrabold text-white mt-2 leading-tight">As metas de {monthName} ainda não foram cadastradas</p>
      <p className="text-xs sm:text-sm font-semibold text-white/60 mt-2">Sem metas, o app não calcula a meta de hoje, a comissão nem o ranking por camada.</p>
      <div className="flex items-center gap-3 flex-wrap mt-5">
        {canManage && (
          <button type="button" className="btn" onClick={() => window.dispatchEvent(new CustomEvent("zmeta:goto-tab", { detail: "metas" }))}>
            <Plus size={16} /> Cadastrar metas de {monthName}
          </button>
        )}
        <span className="text-xs font-semibold text-white/60">Vendido até hoje <b className="text-white">{formatBRL(sold)}</b></span>
      </div>
    </div>
  );
}
