"use client";
// Histórico da "Meta de leads do dia" (2026-12-07, pedido do Felipe, mockup aprovado — artboards
// HistLeadsDesktop/HistLeadsMobile). Fica dentro do card LeadsDiaCard (Início → Tarefas do
// consórcio), visível pra gerente/supervisor/sócio/master — mesmo card, mesma tela pra todos.
// Meta × feitos por colaborador e por dia:
// - meta = tasks.contacts_target da tarefa única do dia (task_type 'leads_dia', once_date = dia) —
//   cada dia tem a própria tarefa, então o histórico é fiel ao que foi prometido naquele dia;
// - feitos = leads cadastrados no dia (crm_leads.created_at no fuso de SP), agendados ou não —
//   mesmo critério da barra de progresso;
// - bateu = feitos >= meta OU check manual do gerente (task_completions.completed).
// "Dias sem informar" só conta dias em que alguém da equipe filtrada informou meta (assim
// domingo/folga em que ninguém trabalhou não vira falta).
import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, Download, Loader2, X, Users } from "lucide-react";
import { supabase } from "./supabaseClient";
import { todayStr } from "./date";
import SelectField from "./SelectField";

const STATUS_LABEL = {
  novo: "Novo", agendado: "Agendado", nao_compareceu: "Não compareceu", follow_up: "Follow-up", perdido: "Perdido",
  sem_contato: "Sem contato", em_negociacao: "Em negociação", vendido_pendente: "Aguardando confirmação", vendido: "Vendido", cancelado: "Cancelado",
};

function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}
function daysBetween(from, to) {
  const out = [];
  for (let d = from; d <= to && out.length < 62; d = addDays(d, 1)) out.push(d);
  return out;
}
const WD = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
function dayLabel(d) {
  const [y, m, dd] = d.split("-").map(Number);
  return { wd: WD[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()], dm: `${String(dd).padStart(2, "0")}/${String(m).padStart(2, "0")}` };
}
function spDay(iso) {
  return todayStr(new Date(iso));
}
async function fetchAll(build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error || !data) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

function Cell({ c, isToday, compact, onClick }) {
  const size = compact ? "w-11 h-11 text-[11px]" : "w-[60px] h-11 text-[13px]";
  if (!c.meta) {
    return (
      <span className={`inline-flex flex-col items-center justify-center rounded-xl bg-line/60 text-muted font-bold leading-tight ${size}`}>
        —{!compact && <small className="text-[9px] font-semibold">{isToday ? "ainda não" : "não informou"}</small>}
      </span>
    );
  }
  const tone = c.bateu ? "bg-success/15 text-success" : isToday ? "bg-gold/15 text-goldtext border-2 border-dashed border-gold" : "bg-danger/10 text-danger";
  const sub = c.bateu ? (c.manual && c.feitos < c.meta ? "check manual" : "bateu") : isToday ? "em andamento" : `faltou ${c.meta - c.feitos}`;
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${c.feitos} de ${c.meta} leads — toque pra ver os leads do dia`}
      className={`inline-flex flex-col items-center justify-center rounded-xl font-extrabold tabular-nums leading-tight hover:ring-2 hover:ring-gold/50 transition ${tone} ${size}`}
    >
      {c.feitos}/{c.meta}
      {!compact && <small className="text-[9px] font-semibold opacity-90">{sub}</small>}
    </button>
  );
}

export default function LeadsDiaHistory({ colabs = [] }) {
  const today = todayStr();
  const [period, setPeriod] = useState("7"); // "7" | "15" | "mes" | "custom"
  const [from, setFrom] = useState(addDays(today, -6));
  const [to, setTo] = useState(today);
  const [empFilter, setEmpFilter] = useState("todos");
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState([]);
  const [leads, setLeads] = useState([]);
  const [completions, setCompletions] = useState({});
  const [detail, setDetail] = useState(null); // { emp, day }
  const [exporting, setExporting] = useState(false);
  const scopeKey = colabs.map((e) => e.id).join(",");

  function choosePeriod(p) {
    setPeriod(p);
    if (p === "7") { setFrom(addDays(today, -6)); setTo(today); }
    if (p === "15") { setFrom(addDays(today, -14)); setTo(today); }
    if (p === "mes") { setFrom(today.slice(0, 8) + "01"); setTo(today); }
  }

  const load = useCallback(async () => {
    const ids = colabs.map((e) => e.id);
    if (!ids.length || !from || !to || from > to) { setTasks([]); setLeads([]); setCompletions({}); setLoading(false); return; }
    setLoading(true);
    const [t, l] = await Promise.all([
      fetchAll(() => supabase.from("tasks").select("id, employee_id, contacts_target, once_date").eq("task_type", "leads_dia").gte("once_date", from).lte("once_date", to).in("employee_id", ids).order("id")),
      fetchAll(() =>
        supabase
          .from("crm_leads")
          .select("id, employee_id, nome_completo, telefone, status, created_at")
          .in("employee_id", ids)
          .gte("created_at", `${from}T00:00:00-03:00`)
          .lte("created_at", `${to}T23:59:59.999-03:00`)
          .order("created_at")
      ),
    ]);
    const comp = {};
    const taskIds = t.map((x) => x.id);
    for (let i = 0; i < taskIds.length; i += 200) {
      const { data } = await supabase.from("task_completions").select("task_id, completion_date, completed").in("task_id", taskIds.slice(i, i + 200));
      (data || []).forEach((r) => { if (r.completed) comp[r.task_id] = true; });
    }
    setTasks(t);
    setLeads(l);
    setCompletions(comp);
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, from, to]);

  useEffect(() => { load(); }, [load]);

  const days = useMemo(() => (from && to && from <= to ? daysBetween(from, to > today ? today : to) : []), [from, to, today]);
  const shown = empFilter === "todos" ? colabs : colabs.filter((e) => e.id === empFilter);

  const grid = useMemo(() => {
    const taskBy = {};
    tasks.forEach((t) => { taskBy[`${t.employee_id}|${t.once_date}`] = t; });
    const leadBy = {};
    leads.forEach((l) => {
      const k = `${l.employee_id}|${spDay(l.created_at)}`;
      (leadBy[k] = leadBy[k] || []).push(l);
    });
    return { taskBy, leadBy };
  }, [tasks, leads]);

  function cellOf(empId, day) {
    const t = grid.taskBy[`${empId}|${day}`];
    const ls = grid.leadBy[`${empId}|${day}`] || [];
    const meta = t ? Number(t.contacts_target) || 0 : 0;
    const manual = t ? !!completions[t.id] : false;
    return { meta, feitos: ls.length, leads: ls, manual, bateu: !!t && (ls.length >= meta || manual) };
  }

  const stats = useMemo(() => {
    const workDays = new Set(days.filter((d) => shown.some((e) => grid.taskBy[`${e.id}|${d}`])));
    const per = shown.map((e) => {
      let F = 0, M = 0, bat = 0, informed = 0, past = 0, missing = 0;
      days.forEach((d) => {
        const c = cellOf(e.id, d);
        if (c.meta) {
          informed++; F += c.feitos; M += c.meta;
          if (d !== today) { past++; if (c.bateu) bat++; }
        } else if (d !== today && workDays.has(d)) missing++;
      });
      return { emp: e, F, M, bat, past, informed, missing, pct: M ? Math.round((F / M) * 100) : null };
    });
    const tot = per.reduce((a, p) => ({ F: a.F + p.F, M: a.M + p.M, bat: a.bat + p.bat, past: a.past + p.past, missing: a.missing + p.missing }), { F: 0, M: 0, bat: 0, past: 0, missing: 0 });
    return { per, tot };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, shown, grid, completions, today]);

  async function exportExcel() {
    setExporting(true);
    try {
      const XLSX = await import("xlsx");
      const linhas = [];
      shown.forEach((e) => days.forEach((d) => {
        const c = cellOf(e.id, d);
        linhas.push({
          Data: d.split("-").reverse().join("/"),
          Colaborador: e.full_name,
          "Meta informada": c.meta || "",
          "Leads cadastrados": c.feitos,
          Resultado: !c.meta ? "Não informou" : c.bateu ? (c.manual && c.feitos < c.meta ? "Bateu (check manual)" : "Bateu") : d === today ? "Em andamento" : `Faltou ${c.meta - c.feitos}`,
        });
      }));
      const resumo = stats.per.map((p) => ({
        Colaborador: p.emp.full_name,
        "Dias com meta informada": p.informed,
        "Dias que bateu (até ontem)": p.bat,
        "Dias avaliados (até ontem)": p.past,
        "Dias sem informar": p.missing,
        "Leads cadastrados (dias com meta)": p.F,
        "Leads prometidos": p.M,
        "% da meta": p.pct == null ? "" : p.pct,
      }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), "Por dia");
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumo), "Resumo");
      XLSX.writeFile(wb, `meta-leads-do-dia-${from}_a_${to}.xlsx`);
    } finally {
      setExporting(false);
    }
  }

  const { tot } = stats;
  const totPct = tot.M ? Math.round((tot.F / tot.M) * 100) : null;

  return (
    <div className="mt-5 border-t border-line pt-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-extrabold text-navy">Histórico por dia</p>
          <p className="text-xs text-muted mt-0.5">Feitos / meta informada. Feitos = leads cadastrados no dia, agendados ou não.</p>
        </div>
        <button type="button" onClick={exportExcel} disabled={exporting || loading} title="Exportar Excel" aria-label="Exportar Excel" className="btn-outline !py-2 !px-2.5 sm:!px-4 !text-xs flex items-center gap-1.5 shrink-0 disabled:opacity-60">
          {exporting ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} <span className="hidden sm:inline">Exportar Excel</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 mt-3">
        <div className="flex gap-1.5 w-full sm:w-auto">
          {[["7", "7 dias"], ["15", "15 dias"], ["mes", "Mês"], ["custom", "Datas"]].map(([k, l]) => (
            <button key={k} type="button" onClick={() => (k === "custom" ? setPeriod("custom") : choosePeriod(k))} className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1 rounded-full px-3 py-2 text-xs font-bold border whitespace-nowrap transition ${period === k ? "bg-navyfixed text-white border-navyfixed" : "bg-surface text-navy border-line hover:border-gold/60"}`}>
              {k === "custom" && <CalendarDays size={13} />}{l}
            </button>
          ))}
        </div>
        {period === "custom" && (
          <div className="grid grid-cols-2 gap-2 w-full sm:w-auto">
            <label className="flex flex-col gap-0.5"><span className="text-[10px] font-bold text-muted uppercase tracking-wide">De</span>
              <input type="date" className="input date-input !py-2 !text-sm" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="flex flex-col gap-0.5"><span className="text-[10px] font-bold text-muted uppercase tracking-wide">Até</span>
              <input type="date" className="input date-input !py-2 !text-sm" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} /></label>
          </div>
        )}
        {colabs.length > 1 && (
          <SelectField icon={Users} className="w-full sm:w-64" value={empFilter} onChange={(e) => setEmpFilter(e.target.value)}>
            <option value="todos">Todos os colaboradores</option>
            {colabs.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </SelectField>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-muted mt-4 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> carregando…</p>
      ) : days.length === 0 ? (
        <p className="text-sm text-muted mt-4">Escolha um período válido.</p>
      ) : (
        <>
          <p className="text-[11px] text-muted font-semibold mt-3 tabular-nums">{days[0].split("-").reverse().slice(0, 2).join("/")} – {days[days.length - 1].split("-").reverse().slice(0, 2).join("/")}</p>
          <div className="sm:hidden mt-2 rounded-2xl bg-navyfixed text-white px-4 py-3 grid grid-cols-3 gap-2">
            <div><p className="text-[10px] font-bold text-white/60 uppercase tracking-wide">Equipe</p><p className="text-lg font-extrabold tabular-nums leading-tight">{tot.F}<span className="text-xs text-white/60">/{tot.M}</span></p>{totPct != null && <p className="text-[10px] font-bold text-goldlight">{totPct}% da meta</p>}</div>
            <div><p className="text-[10px] font-bold text-white/60 uppercase tracking-wide">Bateu</p><p className="text-lg font-extrabold tabular-nums leading-tight">{tot.bat}<span className="text-xs text-white/60">/{tot.past} dias</span></p></div>
            <div><p className="text-[10px] font-bold text-white/60 uppercase tracking-wide">Sem meta</p><p className={`text-lg font-extrabold tabular-nums leading-tight ${tot.missing ? "text-[#f59e9e]" : ""}`}>{tot.missing}<span className="text-xs text-white/60"> dias</span></p></div>
          </div>
          <div className="hidden sm:grid grid-cols-3 gap-3 mt-2">
            <div className="rounded-2xl bg-navyfixed text-white px-3 sm:px-4 py-3">
              <p className="text-[10px] sm:text-[11px] font-bold text-white/70 uppercase tracking-wide">Equipe no período</p>
              <p className="text-lg sm:text-2xl font-extrabold mt-0.5 tabular-nums">{tot.F}<span className="text-xs sm:text-sm text-white/70 font-bold"> / {tot.M}</span></p>
              {totPct != null && <p className="text-[11px] sm:text-xs font-bold text-goldlight">{totPct}% da meta prometida</p>}
            </div>
            <div className="rounded-2xl bg-surface border border-line px-3 sm:px-4 py-3">
              <p className="text-[10px] sm:text-[11px] font-bold text-muted uppercase tracking-wide">Dias com meta batida</p>
              <p className="text-lg sm:text-2xl font-extrabold text-navy mt-0.5 tabular-nums">{tot.bat}<span className="text-xs sm:text-sm text-muted font-bold"> de {tot.past}</span></p>
            </div>
            <div className="rounded-2xl bg-surface border border-line px-3 sm:px-4 py-3">
              <p className="text-[10px] sm:text-[11px] font-bold text-muted uppercase tracking-wide">Dias sem informar</p>
              <p className={`text-lg sm:text-2xl font-extrabold mt-0.5 tabular-nums ${tot.missing ? "text-danger" : "text-navy"}`}>{tot.missing}</p>
            </div>
          </div>

          {/* computador: grade colaborador × dia */}
          <div className="hidden md:block overflow-x-auto mt-4 -mx-1 px-1">
            <table className="border-separate" style={{ borderSpacing: "4px 6px" }}>
              <thead>
                <tr>
                  <th className="sticky left-0 z-[1] bg-surface text-left text-[10px] font-extrabold uppercase tracking-wide text-muted pr-3 min-w-[170px]">Colaborador</th>
                  {days.map((d) => {
                    const { wd, dm } = dayLabel(d);
                    return (
                      <th key={d} className={`text-[10px] font-extrabold uppercase tracking-wide text-center whitespace-nowrap ${d === today ? "text-goldtext" : "text-muted"}`}>
                        {d === today ? "hoje" : <>{wd} <span className="tabular-nums">{dm}</span></>}
                      </th>
                    );
                  })}
                  <th className="text-left text-[10px] font-extrabold uppercase tracking-wide text-muted pl-3 min-w-[170px]">Resumo</th>
                </tr>
              </thead>
              <tbody>
                {stats.per.map((p) => (
                  <tr key={p.emp.id}>
                    <td className="sticky left-0 z-[1] bg-surface pr-3 text-sm font-bold text-navy max-w-[200px] truncate">{p.emp.full_name}</td>
                    {days.map((d) => (
                      <td key={d} className="text-center">
                        <Cell c={cellOf(p.emp.id, d)} isToday={d === today} onClick={() => setDetail({ emp: p.emp, day: d })} />
                      </td>
                    ))}
                    <td className="pl-3 align-middle">
                      <p className="text-[13px] font-extrabold text-navy whitespace-nowrap">{p.bat} de {p.past} dias</p>
                      <p className="text-[11px] text-muted whitespace-nowrap">{p.F} de {p.M} leads{p.pct != null ? ` · ${p.pct}%` : ""}</p>
                      <span className="block h-1.5 rounded-full bg-line overflow-hidden mt-1"><span className={`block h-full rounded-full ${p.pct >= 100 ? "bg-success" : "bg-gold"}`} style={{ width: `${Math.min(100, p.pct || 0)}%` }} /></span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* celular: um cartão por colaborador, dias em fila (desliza pro lado) */}
          <div className="md:hidden space-y-2.5 mt-4">
            {stats.per.map((p) => (
              <div key={p.emp.id} className="rounded-2xl border border-line bg-surface p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-extrabold text-navy truncate">{p.emp.full_name}</p>
                  {p.pct != null && <p className={`text-xs font-extrabold shrink-0 ${p.pct >= 100 ? "text-success" : "text-goldtext"}`}>{p.pct}%</p>}
                </div>
                <p className="text-[11px] text-muted mt-0.5">bateu {p.bat} de {p.past} dias · {p.F} de {p.M} leads</p>
                <div className="flex gap-1.5 overflow-x-auto mt-2.5 pb-1">
                  {[...days].reverse().map((d) => (
                    <div key={d} className="flex flex-col items-center gap-1 shrink-0">
                      <span className={`text-[9px] font-bold ${d === today ? "text-goldtext" : "text-muted"}`}>{d === today ? "hoje" : dayLabel(d).dm}</span>
                      <Cell compact c={cellOf(p.emp.id, d)} isToday={d === today} onClick={() => setDetail({ emp: p.emp, day: d })} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-3 text-[11px] text-muted font-semibold">
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-success/25" /> bateu</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-danger/20" /> não bateu</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded border-2 border-dashed border-gold" /> hoje, em andamento</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-line" /> não informou a meta</span>
            <span className="md:ml-auto">Toque num dia pra ver os leads cadastrados</span>
          </div>
        </>
      )}

      {detail && (() => {
        const c = cellOf(detail.emp.id, detail.day);
        return (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-navyfixed/70 p-4 sm:p-6 pt-[calc(env(safe-area-inset-top)+1rem)]" onClick={(e) => e.target === e.currentTarget && setDetail(null)}>
            <div className="mx-auto max-w-md rounded-3xl bg-surface p-5 shadow-xl animate-bounce-in">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-muted">{detail.day.split("-").reverse().join("/")}{detail.day === today ? " · hoje" : ""}</p>
                  <p className="text-lg font-extrabold text-navy truncate">{detail.emp.full_name}</p>
                  <p className="text-sm text-muted mt-0.5">{c.feitos} lead{c.feitos === 1 ? "" : "s"} cadastrado{c.feitos === 1 ? "" : "s"}{c.meta ? ` · meta ${c.meta}` : " · não informou a meta"}</p>
                </div>
                <button type="button" aria-label="Fechar" onClick={() => setDetail(null)} className="w-9 h-9 rounded-full border border-line grid place-items-center text-muted shrink-0"><X size={16} /></button>
              </div>
              {c.leads.length === 0 ? (
                <p className="text-sm text-muted mt-4">Nenhum lead cadastrado nesse dia.</p>
              ) : (
                <ul className="mt-4 divide-y divide-line">
                  {c.leads.map((l) => (
                    <li key={l.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-navy truncate">{l.nome_completo}</p>
                        <p className="text-[11px] text-muted tabular-nums">{new Date(l.created_at).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })} · {l.telefone}</p>
                      </div>
                      <span className="text-[11px] font-bold rounded-full bg-line/70 text-navy px-2 py-0.5 shrink-0">{STATUS_LABEL[l.status] || l.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
