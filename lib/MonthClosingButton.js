"use client";
import { useEffect, useState } from "react";
import { CalendarCheck, CheckCircle2 } from "lucide-react";
import { supabase } from "./supabaseClient";
import MonthClosingAskModal from "./MonthClosingAskModal";
import { isMonthClosed } from "./monthClosing";
import { firstDayOfMonth, monthLabel, previousMonth, todayStr } from "./date";
import { useSavedNotice } from "./SavedNotice";

// Botão "Fechar <mês>" (2026-11-30, pedido do Felipe, mockup aprovado no canvas — artboards
// FecharMesA/B/C/Mobile). Fica ao lado do "Relatório do mês (PDF)" no Início do gerente
// (vestuário e consórcio) e do supervisor. Fecha o mês SELECIONADO no MonthNav sem depender do
// modal automático do dia 1º — que, uma vez fechado por aqui, deixa de aparecer (needsClosingAsk
// já olha monthly_closing_confirmations).
//
// Só o mês corrente ou o anterior podem ser fechados por aqui (meses mais antigos revelariam um
// ranking velho). Mês já fechado vira o selo "<Mês> fechado". A confirmação reaproveita o
// MonthClosingAskModal, e a RPC é a mesma do modal automático (confirm_month_closing_*), que
// já aceita qualquer p_month. Nunca renderiza no "ver como" (auth.uid() não é o dono — o
// componente pai decide e simplesmente não monta este botão).
export default function MonthClosingButton({ profileId, month, rpcName, role, onClosed, compact = false }) {
  const notifySaved = useSavedNotice();
  const [closed, setClosed] = useState(null); // null = carregando
  const [askOpen, setAskOpen] = useState(false);

  const today = todayStr();
  const current = firstDayOfMonth(today);
  const eligible = month === current || month === previousMonth(today);

  useEffect(() => {
    if (!profileId || !eligible) return;
    let active = true;
    setClosed(null);
    isMonthClosed(profileId, month).then((v) => { if (active) setClosed(v); });
    return () => { active = false; };
  }, [profileId, month, eligible]);

  if (!eligible || closed === null) return null;

  const label = monthLabel(month); // "novembro de 2026"
  const name = label.split(" ")[0];
  const Name = name.charAt(0).toUpperCase() + name.slice(1);

  if (closed) {
    return (
      <span
        role="status"
        title={`${Name} fechado`}
        aria-label={`${Name} fechado`}
        className="inline-flex items-center justify-center gap-1.5 rounded-full border border-success/30 bg-success/10 text-success w-9 h-9 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 text-xs font-bold whitespace-nowrap shrink-0"
      >
        <CheckCircle2 size={15} className="sm:w-[13px] sm:h-[13px]" /> <span className="hidden sm:inline">{Name} fechado</span>
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setAskOpen(true)}
        title={`Fechar ${name}`}
        aria-label={`Fechar ${name}`}
        className={`inline-flex items-center justify-center gap-1.5 rounded-full bg-navyfixed text-white w-9 h-9 sm:w-auto sm:h-auto sm:px-4 sm:py-1.5 text-xs font-bold whitespace-nowrap shadow-sm hover:-translate-y-px active:scale-95 transition-all shrink-0 ${compact ? "flex-1" : ""}`}
      >
        <CalendarCheck size={15} className="text-goldlight sm:w-[13px] sm:h-[13px]" /> <span className="hidden sm:inline">Fechar {name}</span>
      </button>
      <MonthClosingAskModal
        open={askOpen}
        role={role}
        monthLabel={label}
        onConfirm={async () => {
          const { error } = await supabase.rpc(rpcName, { p_month: month });
          if (error) throw error;
          setAskOpen(false);
          setClosed(true);
          notifySaved(`${Name} fechado.`);
          if (onClosed) onClosed(month);
        }}
        onDismiss={() => setAskOpen(false)}
      />
    </>
  );
}
