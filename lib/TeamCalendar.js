"use client";
// 2026-11-28 (redesign do calendário, mockup "Calendário de reuniões — proposta" no artifact do
// protótipo, aprovado pelo Felipe). Calendário de reuniões da EQUIPE (crm_leads.agendamento_at),
// usado na aba Calendário do gerente de consórcio/comercial (lib/GerenteViewConsorcio.js).
// Só apresentação: recebe os leads já carregados. Diferenças pro anterior:
// - dia da reunião no fuso de São Paulo (antes `agendamento_at.slice(0,10)` = dia em UTC, então
//   reunião das 21h em diante caía no dia seguinte);
// - "Sem desfecho": status `agendado` com horário já passado — selo no dia + destaque na agenda;
// - filtro por colaborador (cor fixa por pessoa), contadores do mês;
// - desktop: mês + agenda do dia fixa ao lado; celular: faixa da semana + agenda embaixo.
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Phone, MessageCircle, CalendarDays } from "lucide-react";
import { formatBRL } from "./scoring";
import { REUNIAO_TIPO_FILTER_OPTIONS, matchesReuniaoTipo, ReuniaoTipoBadge } from "./leadShared";

const TZ = "America/Sao_Paulo";
const EMP_COLORS = ["#2563eb", "#c2410c", "#7c3aed", "#0f766e", "#be185d", "#4d7c0f", "#0369a1", "#a16207"];
const ST = {
  agendado: ["Agendado", "#2563eb", "rgba(37,99,235,0.12)"],
  sem_desfecho: ["Sem desfecho", "#b45309", "rgba(217,119,6,0.15)"],
  em_negociacao: ["Em negociação", "#0f766e", "rgba(13,148,136,0.14)"],
  follow_up: ["Follow-up", "#a16207", "rgba(202,138,4,0.15)"],
  vendido: ["Vendido", "#15803d", "rgba(22,163,74,0.14)"],
  vendido_pendente: ["Aguardando confirmação", "#c2410c", "rgba(249,115,22,0.14)"],
  perdido: ["Perdido", "#b91c1c", "rgba(220,38,38,0.12)"],
  sem_contato: ["Sem contato", "#475569", "rgba(100,116,139,0.14)"],
  nao_compareceu: ["Não compareceu", "#b4441b", "rgba(224,138,99,0.16)"],
  cancelado: ["Cancelado", "#64748b", "rgba(100,116,139,0.12)"],
  novo: ["Novo", "#64748b", "rgba(100,116,139,0.12)"],
};
const LEGEND = ["agendado", "sem_desfecho", "nao_compareceu", "em_negociacao", "vendido", "perdido"];
const WD_SHORT = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
const WD_LETTER = ["D", "S", "T", "Q", "Q", "S", "S"];

function spDay(iso) {
  return new Date(iso).toLocaleDateString("sv-SE", { timeZone: TZ }); // YYYY-MM-DD
}
function spHour(iso) {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
}
function addDays(dateStr, n) {
  const d = new Date(dateStr + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
function effStatus(l, nowIso) {
  if (l.status === "agendado" && l.agendamento_at && l.agendamento_at < nowIso) return "sem_desfecho";
  return l.status;
}
function waLink(tel) {
  const d = String(tel || "").replace(/\D/g, "");
  if (!d) return null;
  return `https://wa.me/${d.length <= 11 ? "55" + d : d}`;
}
function monthTitle(month) {
  const s = new Date(month + "T12:00:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export default function TeamCalendar({ leads, emps, month, onMonthChange, today, selectedDay, onSelectDay, subtitle }) {
  const [filter, setFilter] = useState(null);
  // 2026-12-06 (pedido do Felipe): filtro por tipo da reunião — "" todas | presencial | online | nao_informado
  const [tipoFilter, setTipoFilter] = useState("");
  const nowIso = new Date().toISOString();

  const empIndex = useMemo(() => {
    const m = {};
    (emps || []).forEach((e, i) => { m[e.id] = { name: e.full_name || "—", color: EMP_COLORS[i % EMP_COLORS.length] }; });
    return m;
  }, [emps]);
  const empOf = (id) => empIndex[id] || { name: "—", color: "#64748b" };

  const byDay = useMemo(() => {
    const m = {};
    (leads || []).forEach((l) => {
      if (!l.agendamento_at) return;
      if (filter && l.employee_id !== filter) return;
      if (!matchesReuniaoTipo(l, tipoFilter)) return;
      const d = spDay(l.agendamento_at);
      (m[d] = m[d] || []).push({ ...l, _st: effStatus(l, nowIso), _h: spHour(l.agendamento_at) });
    });
    Object.values(m).forEach((arr) => arr.sort((a, b) => (a.agendamento_at < b.agendamento_at ? -1 : 1)));
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leads, filter, tipoFilter]);

  const monthPrefix = month.slice(0, 7);
  const monthLeads = Object.entries(byDay).filter(([d]) => d.startsWith(monthPrefix)).flatMap(([, a]) => a);
  const kpi = {
    tot: monthLeads.length,
    sd: monthLeads.filter((l) => l._st === "sem_desfecho").length,
    vd: monthLeads.filter((l) => l._st === "vendido" || l._st === "vendido_pendente").length,
    pres: monthLeads.filter((l) => l.reuniao_tipo === "presencial").length,
    onl: monthLeads.filter((l) => l.reuniao_tipo === "online").length,
    nc: monthLeads.filter((l) => l._st === "nao_compareceu").length,
  };

  // grade do mês (desktop)
  const totalDays = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const firstWd = new Date(month + "T12:00:00").getDay();
  const cells = [];
  for (let i = 0; i < firstWd; i++) cells.push(null);
  for (let d = 1; d <= totalDays; d++) cells.push(`${monthPrefix}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);

  // faixa da semana (celular) — semana do dia selecionado
  const sel = selectedDay && selectedDay.startsWith(monthPrefix) ? selectedDay : (today.startsWith(monthPrefix) ? today : month);
  const weekStart = addDays(sel, -new Date(sel + "T12:00:00").getDay());
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const dayList = byDay[sel] || [];
  const dayDate = new Date(sel + "T12:00:00");
  const dayTitleRaw = dayDate.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  const dayTitle = dayTitleRaw.charAt(0).toUpperCase() + dayTitleRaw.slice(1); // "Sábado, 28 de novembro" (o `capitalize` do CSS deixava "De Novembro")
  const daySd = dayList.filter((l) => l._st === "sem_desfecho").length;

  function goWeek(n) {
    const next = addDays(sel, n * 7);
    if (next.slice(0, 7) !== monthPrefix) onMonthChange(next.slice(0, 7) + "-01");
    onSelectDay(next);
  }

  const filterChips = (emps || []).length > 1 && (
    <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1">
      {[{ id: null, name: "Toda a equipe", color: "#c9a15a", ini: "∗" }, ...(emps || []).map((e) => ({ id: e.id, name: (e.full_name || "—").split(" ")[0], color: empOf(e.id).color, ini: (e.full_name || "?")[0] }))].map((c) => {
        const on = filter === c.id;
        return (
          <button
            key={c.id || "all"}
            type="button"
            onClick={() => setFilter(c.id)}
            className={`shrink-0 inline-flex items-center gap-1.5 h-9 pl-1.5 pr-3 rounded-full border text-xs font-bold transition-colors ${on ? "bg-navyfixed text-white border-navyfixed" : "bg-surface border-line text-navy hover:border-gold"}`}
          >
            <span className="w-5 h-5 rounded-full grid place-items-center text-[10px] font-extrabold text-white" style={{ background: c.color }}>{c.ini}</span>
            {c.name}
          </button>
        );
      })}
    </div>
  );

  const agenda = (
    <div className="card lg:sticky lg:top-24 flex flex-col">
      <p className="text-xs font-bold text-muted">Agenda do dia</p>
      <h2 className="text-lg font-extrabold text-navy mt-0.5">{dayTitle}</h2>
      {dayList.length > 0 && (
        <p className="text-xs text-muted mt-0.5">
          {dayList.length} reuni{dayList.length > 1 ? "ões" : "ão"}
          {daySd > 0 && <span className="text-warn font-bold"> · {daySd} sem desfecho</span>}
        </p>
      )}
      <ul className="mt-2 lg:max-h-[60vh] lg:overflow-y-auto">
        {dayList.length === 0 && <li className="py-8 text-center text-sm text-muted">Nada agendado nesse dia.</li>}
        {dayList.map((l, i) => {
          const s = ST[l._st] || ST.novo;
          const e = empOf(l.employee_id);
          const wa = waLink(l.telefone);
          return (
            <li key={l.id} className="flex gap-3 py-3 border-b border-line last:border-0 reveal-up" style={{ animationDelay: `${i * 40}ms` }}>
              <span className="w-11 shrink-0 text-right text-[13px] font-extrabold text-navy pt-0.5">{l._h}</span>
              <span className="w-[3px] shrink-0 rounded-full" style={{ background: e.color }} />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-bold text-navy truncate">{l.nome_completo}</span>
                  <span className="shrink-0 text-[10.5px] font-bold rounded-full px-2 py-0.5" style={{ color: s[1], background: s[2] }}>{s[0]}</span>
                </div>
                <div className="flex items-center gap-3 flex-wrap mt-1 text-xs text-muted">
                  <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded-full grid place-items-center text-[8.5px] font-extrabold text-white" style={{ background: e.color }}>{e.name[0]}</span>{e.name.split(" ")[0]}</span>
                  {l.telefone && <span className="flex items-center gap-1"><Phone size={11} className="shrink-0" /> {l.telefone}</span>}
                  <ReuniaoTipoBadge tipo={l.reuniao_tipo} showUnknown />
                </div>
                {l.status === "nao_compareceu" && l.motivo_nao_comparecimento && <p className="text-[11.5px] text-[#b4441b] mt-1">Motivo: {l.motivo_nao_comparecimento}</p>}
                {(l.status === "vendido" || l.status === "vendido_pendente") && l.valor != null && (
                  <p className="text-xs font-extrabold mt-1" style={{ color: s[1] }}>{formatBRL(Number(l.valor))}</p>
                )}
                {l.status === "em_negociacao" && l.valor != null && <p className="text-xs font-extrabold mt-1 text-teal">Negociando {formatBRL(Number(l.valor))}</p>}
                {l.feedback && <p className="text-[11.5px] text-muted italic mt-1 line-clamp-2">&ldquo;{l.feedback}&rdquo;</p>}
                {l._st === "sem_desfecho" && wa && (
                  <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 mt-2 h-8 px-3 rounded-full border border-line text-xs font-bold text-navy hover:border-gold transition-colors">
                    <MessageCircle size={13} /> Cobrar pelo WhatsApp
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          {subtitle && <p className="text-xs text-muted font-semibold">{subtitle}</p>}
          <h1 className="text-xl sm:text-2xl font-extrabold text-navy flex items-center gap-2 mt-0.5">
            <CalendarDays size={22} className="text-gold" /> {monthTitle(month)}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn-outline !py-1.5 !text-xs whitespace-nowrap"
            onClick={() => { onMonthChange(today.slice(0, 7) + "-01"); onSelectDay(today); }}
          >
            Hoje
          </button>
          <button type="button" aria-label="Mês anterior" className="w-9 h-9 rounded-xl border border-line bg-surface grid place-items-center text-navy hover:border-gold" onClick={() => { const d = new Date(month + "T12:00:00"); d.setMonth(d.getMonth() - 1); const m = d.toISOString().slice(0, 7) + "-01"; onMonthChange(m); onSelectDay(m); }}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" aria-label="Próximo mês" className="w-9 h-9 rounded-xl border border-line bg-surface grid place-items-center text-navy hover:border-gold" onClick={() => { const d = new Date(month + "T12:00:00"); d.setMonth(d.getMonth() + 1); const m = d.toISOString().slice(0, 7) + "-01"; onMonthChange(m); onSelectDay(m); }}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          {filterChips}
          <div className="flex gap-1.5 overflow-x-auto scrollbar-hide pb-1" role="group" aria-label="Tipo da reunião">
            {REUNIAO_TIPO_FILTER_OPTIONS.map((o) => {
              const on = tipoFilter === o.key;
              return (
                <button
                  key={o.key || "todas"}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setTipoFilter(o.key)}
                  className={`shrink-0 h-9 px-3 rounded-full border text-xs font-bold transition-colors ${on ? "bg-navyfixed text-white border-navyfixed" : "bg-surface border-line text-navy hover:border-gold"}`}
                >
                  {o.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex gap-3 text-xs font-semibold text-muted flex-wrap">
          <span><b className="text-navy">{kpi.tot}</b> reuniões</span>
          <span><b className="text-goldtext">{kpi.pres}</b> presenciais</span>
          <span><b className="text-blue">{kpi.onl}</b> online</span>
          <span className="text-warn"><b>{kpi.sd}</b> sem desfecho</span>
          <span className="text-[#b4441b]"><b>{kpi.nc}</b> não compareceram</span>
          <span className="text-success"><b>{kpi.vd}</b> vendas</span>
        </div>
      </div>

      {/* celular: faixa da semana */}
      <div className="md:hidden card !p-2">
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Semana anterior" className="w-8 h-8 shrink-0 grid place-items-center text-muted" onClick={() => goWeek(-1)}><ChevronLeft size={16} /></button>
          <div className="flex-1 grid grid-cols-7 gap-0.5">
            {week.map((d, i) => {
              const inMonth = d.startsWith(monthPrefix);
              const list = byDay[d] || [];
              const on = d === sel;
              const isToday = d === today;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => { if (!inMonth) onMonthChange(d.slice(0, 7) + "-01"); onSelectDay(d); }}
                  aria-label={`${Number(d.slice(8))}, ${list.length} reuniões`}
                  className={`rounded-xl py-1.5 flex flex-col items-center gap-0.5 transition-colors ${on ? "bg-navyfixed text-white" : isToday ? "bg-goldsoft text-navy" : inMonth ? "text-navy" : "text-muted"}`}
                >
                  <span className="text-[10px] font-bold opacity-75">{WD_LETTER[i]}</span>
                  <span className="text-[15px] font-extrabold">{Number(d.slice(8))}</span>
                  <span className="flex gap-0.5 h-1.5">
                    {list.slice(0, 3).map((l) => <span key={l.id} className="w-1.5 h-1.5 rounded-full" style={{ background: empOf(l.employee_id).color }} />)}
                  </span>
                </button>
              );
            })}
          </div>
          <button type="button" aria-label="Próxima semana" className="w-8 h-8 shrink-0 grid place-items-center text-muted" onClick={() => goWeek(1)}><ChevronRight size={16} /></button>
        </div>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-4 items-start">
        {/* md+: grade do mês */}
        <div className="hidden md:block card !p-3">
          <div className="grid grid-cols-7 gap-1 mb-1">
            {WD_SHORT.map((d) => <div key={d} className="px-2 py-1 text-[11px] font-extrabold text-muted tracking-wide">{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((d, idx) => {
              if (!d) return <div key={idx} />;
              const list = byDay[d] || [];
              const sd = list.filter((l) => l._st === "sem_desfecho").length;
              const on = d === sel;
              const isToday = d === today;
              const past = d < today;
              const sunday = new Date(d + "T12:00:00").getDay() === 0;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => onSelectDay(d)}
                  aria-label={`${Number(d.slice(8))}, ${list.length} reuniões`}
                  className={`min-h-[104px] rounded-xl p-1.5 text-left flex flex-col gap-1 transition-all ${on ? "bg-surface ring-2 ring-gold shadow-popgold" : sunday ? "bg-paper/60 hover:bg-paper" : "hover:bg-paper"}`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`w-6 h-6 rounded-full grid place-items-center text-xs font-extrabold ${isToday ? "bg-navyfixed text-goldlight" : past ? "text-muted" : "text-navy"}`}>{Number(d.slice(8))}</span>
                    {sd > 0 && <span className="text-[9.5px] font-bold rounded-full px-1.5 py-0.5 text-warn bg-warn/15 whitespace-nowrap">{sd} s/ desfecho</span>}
                  </div>
                  {list.slice(0, 2).map((l) => {
                    const e = empOf(l.employee_id);
                    return (
                      <div key={l.id} className="flex items-center gap-1 text-[11px] font-semibold text-navy min-w-0">
                        <span className="w-[15px] h-[15px] shrink-0 rounded-full grid place-items-center text-[8px] font-extrabold text-white" style={{ background: e.color }}>{e.name[0]}</span>
                        <span className="text-muted font-bold shrink-0">{l._h}</span>
                        <span className="truncate flex-1 min-w-0">{(l.nome_completo || "").split(" ")[0]}</span>
                        <span className="w-1.5 h-1.5 shrink-0 rounded-full" style={{ background: (ST[l._st] || ST.novo)[1] }} />
                      </div>
                    );
                  })}
                  {list.length > 2 && <span className="text-[10.5px] font-bold text-goldtext px-1">+ {list.length - 2} {list.length - 2 === 1 ? "reunião" : "reuniões"}</span>}
                </button>
              );
            })}
          </div>
          <div className="flex gap-x-4 gap-y-1 flex-wrap px-1 pt-3 text-[11px] font-semibold text-muted">
            {LEGEND.map((k) => (
              <span key={k} className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full" style={{ background: ST[k][1] }} />{ST[k][0]}</span>
            ))}
            <span className="ml-auto">bolinha = colaborador · pontinho = resultado</span>
          </div>
        </div>
        {agenda}
      </div>
    </div>
  );
}
