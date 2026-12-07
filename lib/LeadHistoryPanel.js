"use client";
// Painel de histórico/rastreabilidade de um lead — linha do tempo completa (crm_lead_events:
// cadastro, agendamento, mudança de status, transferência, edição, cancelamento, venda) + campo
// pra adicionar observações novas (2026-09-04, pedido do Felipe). Componente COMPARTILHADO entre
// a aba Leads (LeadsTab, ver ConsorcioDashboard.js) e o Pipeline (Kanban, ver Pipeline.js) — um
// painel só, não duas versões divergentes. Top-level/standalone de propósito (não aninhado dentro
// de outro componente): função-componente redefinida a cada render do pai perde a identidade pro
// React e remonta tudo por dentro — mesmo bug já corrigido em DistributionFields/PeriodoFilterField.
import { useState, useEffect } from "react";
import { Phone, X, Loader2, PhoneCall, CalendarPlus, ArrowLeftRight, Trash2, Pencil, CheckCircle2, XCircle, Handshake, Clock, MessageSquare, PhoneOff, MessageCircle, UserX, CalendarClock, MoreHorizontal, Send, User as UserIcon } from "lucide-react";
import { supabase } from "./supabaseClient";
import { formatBRL } from "./scoring";
import { useSavedNotice } from "./SavedNotice";
import SelectField from "./SelectField";
import { CurrencyInput, ClearableDateInput } from "./MaskedInputs";
import { ReuniaoTipoPicker, ReuniaoTipoBadge, REUNIAO_TIPO_LABEL, ActorTag, NaoCompareceuModal } from "./leadShared";

const STATUS_LABEL = { novo: "Novo", agendado: "Agendado", follow_up: "Follow-up", perdido: "Perdido", sem_contato: "Sem contato", vendido: "Vendido", vendido_pendente: "Aguardando confirmação", cancelado: "Cancelado", em_negociacao: "Em negociação", nao_compareceu: "Não compareceu" };

// 2026-09-17 (pedido do Felipe): link de WhatsApp a partir do telefone salvo em `crm_leads.telefone`.
// Convenção do app inteira (PhoneInput/maskPhone em MaskedInputs.js, e também a importação em massa
// da "Lista fria") é gravar SEM o código do país — só DDD+número. Por isso aqui só limpa tudo que
// não é dígito e prefixa "55" (a menos que já venha com ele, caso um dado antigo/importado por fora
// já tivesse o 55 embutido). `wa.me` aceita o número internacional só com dígitos, sem "+".
function whatsappLink(telefone) {
  const digits = String(telefone || "").replace(/\D/g, "");
  if (!digits) return null;
  const withCountry = digits.startsWith("55") && digits.length > 11 ? digits : `55${digits}`;
  return `https://wa.me/${withCountry}`;
}

const STATUS_CHIP = {
  novo: "bg-line text-muted",
  agendado: "bg-blue/15 text-blue",
  follow_up: "bg-warn/15 text-warn",
  perdido: "bg-danger/15 text-danger",
  vendido: "bg-success/15 text-success",
  vendido_pendente: "bg-orange/15 text-orange",
  cancelado: "bg-line text-muted line-through",
  em_negociacao: "bg-teal/15 text-teal",
  sem_contato: "bg-[rgba(100,116,139,0.14)] text-[#475569]",
  nao_compareceu: "bg-[rgba(224,138,99,0.16)] text-[#b4441b]",
};

function fmtAgendamento(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
}

function leadEventIcon(ev) {
  if (ev.event_type === "nota") return MessageSquare;
  if (ev.event_type === "cadastro") return PhoneCall;
  if (ev.event_type === "agendamento") return CalendarPlus;
  if (ev.event_type === "transferencia") return ArrowLeftRight;
  if (ev.event_type === "cancelamento") return Trash2;
  if (ev.event_type === "edicao") return Pencil;
  if (ev.event_type === "nao_comparecimento") return UserX;
  if (ev.event_type === "remarcacao") return CalendarClock;
  if (ev.to_status === "vendido") return CheckCircle2;
  if (ev.from_status === "vendido_pendente" && ev.to_status !== "vendido") return XCircle;
  if (ev.to_status === "em_negociacao") return Handshake;
  if (ev.to_status === "perdido" || ev.to_status === "sem_contato") return XCircle;
  return Clock;
}

function leadEventTitle(ev, namesById) {
  if (ev.event_type === "nota") return "Observação adicionada";
  if (ev.event_type === "cadastro") return "Cliente cadastrado";
  if (ev.event_type === "agendamento") return `Agendado${ev.agendamento_at ? ` para ${fmtAgendamento(ev.agendamento_at)}` : ""}${ev.reuniao_tipo ? ` · ${REUNIAO_TIPO_LABEL[ev.reuniao_tipo].toLowerCase()}` : ""}${ev.from_status && ev.from_status !== "novo" ? ` (vinha de ${STATUS_LABEL[ev.from_status] || ev.from_status})` : ""}`;
  if (ev.event_type === "remarcacao") return `Reunião remarcada${ev.changed_fields ? `: ${ev.changed_fields}` : ev.agendamento_at ? ` para ${fmtAgendamento(ev.agendamento_at)}` : ""}${ev.reuniao_tipo ? ` · ${REUNIAO_TIPO_LABEL[ev.reuniao_tipo].toLowerCase()}` : ""}`;
  if (ev.event_type === "nao_comparecimento") return "Não compareceu à reunião";
  if (ev.event_type === "transferencia") return `Transferido de ${namesById[ev.from_employee_id] || "—"} para ${namesById[ev.to_employee_id] || "—"}`;
  if (ev.event_type === "cancelamento") return "Lead cancelado";
  if (ev.event_type === "edicao") return "Dados editados";
  if (ev.event_type === "status_change") {
    if (ev.to_status === "vendido") return "Venda confirmada";
    if (ev.from_status === "vendido_pendente" && ev.to_status !== "vendido") return "Venda recusada";
    return `${STATUS_LABEL[ev.from_status] || ev.from_status || "—"} → ${STATUS_LABEL[ev.to_status] || ev.to_status}`;
  }
  return "Atualização";
}

export default function LeadHistoryPanel({ lead, onClose, canManage = false, produtoCategorias = [], onChanged }) {
  const notifySaved = useSavedNotice();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [names, setNames] = useState({});
  const [actors, setActors] = useState({});
  const [noteText, setNoteText] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState("");

  // Mudar etapa direto do painel (2026-09, pedido do Felipe: "ao clicar no ícone de histórico,
  // também precisa dar pra mudar a etapa do lead"). Mesma lógica/regras de sempre (agendar pede
  // data/hora, vendido pede valor+categoria, perdido a partir de "novo" pergunta se teve contato)
  // — copiada de Pipeline.js de propósito, mesmo padrão de duplicação já usado no resto do app pra
  // não arriscar acoplar componentes que precisam continuar funcionando isolados. `currentLead`
  // existe pra badge/botões refletirem a mudança na hora (patch otimista), sem esperar o pai
  // recarregar a lista.
  //
  // BUG REAL (2026-09-04): sincronizar `currentLead` a partir da prop `lead` só dentro de um
  // `setState` chamado durante o render (sem useEffect) evita o efeito rodar tarde demais, mas
  // NÃO resolve sozinho — o `setState` só agenda um re-render novo; o restante desta MESMA
  // execução da função continua lendo a variável `currentLead` antiga (que pode ser `null`, se o
  // painel acabou de montar), e `currentLead.status` mais abaixo explode ("Cannot read properties
  // of null") antes do React conseguir descartar esse render e repetir com o valor novo. Por isso
  // todo lugar abaixo lê `safeLead` (calculado agora, na hora, sempre coerente com a prop `lead`
  // atual) em vez de `currentLead` direto — `currentLead` continua existindo só como state pra
  // guardar o patch otimista depois de agendar/resolver.
  const [currentLead, setCurrentLead] = useState(lead);
  if (lead && (!currentLead || currentLead.id !== lead.id)) {
    setCurrentLead(lead);
  }
  const safeLead = lead && (!currentLead || currentLead.id !== lead.id) ? lead : currentLead;

  const [agendarOpen, setAgendarOpen] = useState(false);
  const [agendarData, setAgendarData] = useState("");
  const [agendarHora, setAgendarHora] = useState("");
  const [agendarSaving, setAgendarSaving] = useState(false);
  const [agendarError, setAgendarError] = useState("");
  const [agendarTipo, setAgendarTipo] = useState("");
  const [naoCompOpen, setNaoCompOpen] = useState(false);
  const [showMoreSteps, setShowMoreSteps] = useState(false);

  const [resolveType, setResolveType] = useState(null); // "em_negociacao" | "follow_up" | "vendido" | "perdido"
  const [resolveFeedback, setResolveFeedback] = useState("");
  const [resolveValor, setResolveValor] = useState("");
  const [resolveCategoriaId, setResolveCategoriaId] = useState("");
  const [resolveObs, setResolveObs] = useState("");
  const [resolveSaving, setResolveSaving] = useState(false);
  const [resolveError, setResolveError] = useState("");
  const [resolveContatoFeito, setResolveContatoFeito] = useState(false);

  function openAgendar() {
    setAgendarOpen(true);
    setAgendarData("");
    setAgendarHora("");
    setAgendarError("");
    setAgendarTipo(safeLead?.reuniao_tipo || "");
  }

  async function confirmAgendar() {
    if (!agendarData || !agendarHora || !agendarTipo) return;
    setAgendarSaving(true);
    setAgendarError("");
    const agendamentoAt = new Date(`${agendarData}T${agendarHora}:00`).toISOString();
    const { error } = await supabase
      .from("crm_leads")
      .update({ agendamento_at: agendamentoAt, reuniao_tipo: agendarTipo, status: "agendado", valor: null, updated_at: new Date().toISOString() })
      .eq("id", safeLead.id);
    setAgendarSaving(false);
    if (!error) {
      setAgendarOpen(false);
      setCurrentLead((c) => ({ ...c, status: "agendado", agendamento_at: agendamentoAt, reuniao_tipo: agendarTipo, valor: null }));
      notifySaved("Agendamento salvo com sucesso.");
      onChanged && onChanged();
      load();
    } else {
      setAgendarError("Não foi possível salvar. Tente novamente em alguns instantes.");
    }
  }

  function openResolve(type) {
    setResolveType(type);
    setResolveFeedback(safeLead.feedback || "");
    setResolveValor(type === "vendido" || type === "em_negociacao" ? (safeLead.valor != null ? String(safeLead.valor) : "") : "");
    setResolveCategoriaId("");
    setResolveObs(safeLead.observacoes || "");
    setResolveError("");
    setResolveContatoFeito(false);
  }

  async function confirmResolve() {
    if (!resolveType) return;
    setResolveSaving(true);
    setResolveError("");
    let patch;
    if (resolveType === "vendido") {
      if (resolveValor === "" || Number(resolveValor) <= 0 || !resolveCategoriaId) {
        setResolveSaving(false);
        return;
      }
      patch = {
        status: "vendido_pendente",
        valor: Number(resolveValor),
        categoria_produto_id: resolveCategoriaId,
        observacoes: resolveObs.trim() || null,
        venda_revisada_por: null,
        venda_revisada_em: null,
        venda_motivo_recusa: null,
        updated_at: new Date().toISOString(),
      };
    } else if (resolveType === "em_negociacao") {
      patch = {
        status: "em_negociacao",
        valor: resolveValor === "" ? null : Number(resolveValor),
        feedback: resolveFeedback.trim() || null,
        updated_at: new Date().toISOString(),
      };
    } else {
      const finalStatus = resolveType === "perdido" && safeLead.status === "novo" ? (resolveContatoFeito ? "perdido" : "sem_contato") : resolveType;
      patch = { status: finalStatus, valor: null, feedback: resolveFeedback.trim() || null, updated_at: new Date().toISOString() };
    }
    const { error } = await supabase.from("crm_leads").update(patch).eq("id", safeLead.id);
    setResolveSaving(false);
    if (!error) {
      setResolveType(null);
      setCurrentLead((c) => ({ ...c, ...patch }));
      notifySaved("Lead atualizado com sucesso.");
      onChanged && onChanged();
      load();
    } else {
      setResolveError("Não foi possível salvar. Tente novamente em alguns instantes.");
    }
  }

  async function load() {
    if (!lead) return;
    setLoading(true);
    setNoteError("");
    const { data: rows } = await supabase
      .from("crm_lead_events")
      .select("*")
      .eq("lead_id", lead.id)
      .order("created_at", { ascending: false });
    const list = rows || [];
    const ids = new Set();
    if (lead.employee_id) ids.add(lead.employee_id);
    list.forEach((e) => {
      if (e.actor_id) ids.add(e.actor_id);
      if (e.from_employee_id) ids.add(e.from_employee_id);
      if (e.to_employee_id) ids.add(e.to_employee_id);
    });
    let namesMap = {};
    if (ids.size) {
      const { data: profs } = await supabase.from("profiles").select("id, full_name, role").in("id", Array.from(ids));
      (profs || []).forEach((p) => { namesMap[p.id] = p.full_name; });
      setActors(Object.fromEntries((profs || []).map((p) => [p.id, p])));
    }
    setNames(namesMap);
    setEvents(list);
    setLoading(false);
  }

  useEffect(() => {
    setNoteText("");
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead?.id]);

  async function addNote(e) {
    e.preventDefault();
    if (!noteText.trim() || !lead) return;
    setSavingNote(true);
    setNoteError("");
    // Identidade sempre resolvida pela sessão real (auth.uid()), nunca por um id vindo de prop —
    // mesmo padrão de app/api/account/update-username/route.js. Necessário porque a RLS de INSERT
    // exige actor_id = auth.uid(): num "ver como" (Master Admin visualizando como outra pessoa),
    // um viewerId vindo de props seria o ID de quem está sendo visto, não de quem está de fato
    // logado — a gravação seria rejeitada (bug real reportado pelo Felipe, print do Pipeline).
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      setSavingNote(false);
      setNoteError("Sessão expirada — recarregue a página e tente de novo.");
      return;
    }
    const { error } = await supabase.from("crm_lead_events").insert({
      lead_id: lead.id,
      empresa_id: lead.empresa_id,
      loja_id: lead.loja_id,
      event_type: "nota",
      observacoes: noteText.trim(),
      actor_id: session.user.id,
    });
    setSavingNote(false);
    if (error) {
      setNoteError("Não foi possível salvar: " + error.message);
      return;
    }
    setNoteText("");
    notifySaved("Observação adicionada.");
    load();
  }

  if (!lead) return null;

  // Mesma trava de sempre (ManagerLeadRow/Pipeline.js): vendido/vendido_pendente/cancelado não
  // aceitam nova ação; perdido/sem contato só podem ser revividos via "Agendar".
  const st = safeLead.status;
  const canAgendarLead = st !== "vendido" && st !== "vendido_pendente" && st !== "cancelado";
  const canResolveLead = canAgendarLead && st !== "perdido" && st !== "sem_contato";

  // 2026-12-06 (redesign aprovado — artboards LeadPanelDesktop/Mobile): "Próximo passo" mostra
  // primeiro as ações que fazem sentido pra etapa atual; as demais ficam em "Outras etapas"
  // (no celular recolhidas; no desktop sempre visíveis).
  const ACTIONS = {
    agendar: { label: st === "agendado" || st === "nao_compareceu" ? "Remarcar" : "Agendar", Icon: CalendarPlus, cls: "text-blue border-blue/30 hover:bg-blue/10", run: openAgendar },
    nao_compareceu: { label: "Não compareceu", Icon: UserX, cls: "text-orange border-orange/30 hover:bg-orange/10", run: () => setNaoCompOpen(true) },
    em_negociacao: { label: st === "agendado" ? "Compareceu · negociar" : "Em negociação", Icon: Handshake, cls: "text-teal border-teal/30 hover:bg-teal/10", run: () => openResolve("em_negociacao") },
    follow_up: { label: "Follow-up", Icon: Clock, cls: "text-warn border-warn/30 hover:bg-warn/10", run: () => openResolve("follow_up") },
    vendido: { label: "Vendido", Icon: CheckCircle2, cls: "text-success border-success/30 hover:bg-success/10", run: () => openResolve("vendido") },
    perdido: { label: "Perdido", Icon: XCircle, cls: "text-danger border-danger/30 hover:bg-danger/10", run: () => openResolve("perdido") },
  };
  const PLAN = {
    novo: [["agendar", "em_negociacao", "perdido"], ["follow_up", "vendido"]],
    agendado: [["em_negociacao", "nao_compareceu", "agendar"], ["follow_up", "vendido", "perdido"]],
    nao_compareceu: [["agendar", "follow_up", "perdido"], ["em_negociacao", "vendido"]],
    follow_up: [["agendar", "em_negociacao", "perdido"], ["vendido"]],
    em_negociacao: [["vendido", "follow_up", "perdido"], ["agendar"]],
    perdido: [["agendar"], []],
    sem_contato: [["agendar"], []],
  };
  const [primaryKeys, secondaryKeys] = canAgendarLead ? PLAN[st] || [["agendar"], []] : [[], []];

  const STAGES = ["Novo", "Agendado", "Em negociação", "Vendido"];
  const stageIdx = { novo: 0, agendado: 1, nao_compareceu: 1, follow_up: 1, em_negociacao: 2, vendido_pendente: 3, vendido: 3 }[st];
  const offFunnel = stageIdx === undefined; // perdido / sem contato / cancelado

  const meetingPast = safeLead.agendamento_at && new Date(safeLead.agendamento_at) < new Date();
  const fmtMeeting = (iso) => {
    const d = new Date(iso);
    const wd = d.toLocaleDateString("pt-BR", { weekday: "short", timeZone: "America/Sao_Paulo" }).replace(".", "");
    return `${wd.charAt(0).toUpperCase() + wd.slice(1)}, ${fmtAgendamento(iso).replace(",", " ·")}`;
  };
  const initials = (safeLead.nome_completo || "?").trim().split(/\s+/).map((w) => w[0]).filter(Boolean);
  const ini = ((initials[0] || "") + (initials.length > 1 ? initials[initials.length - 1] : "")).toUpperCase();
  const responsavel = names[safeLead.employee_id];

  // linha do tempo agrupada por dia (fuso SP)
  const spDay = (iso) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const todayKey = spDay(new Date().toISOString());
  const yest = new Date(); yest.setDate(yest.getDate() - 1);
  const yestKey = spDay(yest.toISOString());
  const dayLabel = (k) => (k === todayKey ? "Hoje" : k === yestKey ? "Ontem" : new Date(k + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", ""));
  const evColor = (ev) => {
    if (ev.event_type === "nota") return "text-muted bg-line/60";
    if (ev.event_type === "cadastro") return "text-success bg-success/15";
    if (ev.event_type === "agendamento" || ev.event_type === "remarcacao") return "text-blue bg-blue/15";
    if (ev.event_type === "transferencia") return "text-purple bg-purple/15";
    if (ev.event_type === "nao_comparecimento") return "text-orange bg-orange/15";
    if (ev.event_type === "cancelamento") return "text-muted bg-line/60";
    if (ev.event_type === "edicao") return "text-muted bg-line/60";
    if (ev.to_status === "vendido" || ev.to_status === "vendido_pendente") return "text-success bg-success/15";
    if (ev.to_status === "perdido" || ev.to_status === "sem_contato") return "text-danger bg-danger/15";
    if (ev.to_status === "em_negociacao") return "text-teal bg-teal/15";
    if (ev.to_status === "follow_up") return "text-warn bg-warn/15";
    return "text-navy bg-line/60";
  };
  const hourOf = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

  const actionBtn = (k, extra = "") => {
    const a = ACTIONS[k];
    if (!a) return null;
    return (
      <button key={k} type="button" onClick={a.run} className={`flex items-center gap-2 h-10 px-3 rounded-xl border bg-surface text-[13px] font-bold transition-colors ${a.cls} ${extra}`}>
        <a.Icon size={15} className="shrink-0" /> <span className="truncate">{a.label}</span>
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end bg-navyfixed/60" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        role="dialog"
        aria-label={`Lead ${lead.nome_completo}`}
        className="drawer-panel w-full md:w-[520px] max-h-[92vh] md:max-h-none md:h-full bg-surface border-line md:border-l rounded-t-3xl md:rounded-none shadow-2xl flex flex-col"
      >
        {/* cabeçalho */}
        <div className="px-5 md:px-6 pt-4 md:pt-6 pb-4 border-b border-line">
          <div className="md:hidden w-11 h-1.5 rounded-full bg-line mx-auto mb-3" />
          <div className="flex items-start gap-3">
            <div className="w-12 h-12 rounded-2xl grid place-items-center font-extrabold text-[17px] text-navyfixed shrink-0" style={{ background: "linear-gradient(135deg, #e4c789, #c9a15a)" }}>{ini || "?"}</div>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg md:text-xl font-extrabold text-navy truncate">{lead.nome_completo}</h2>
              <p className="text-xs text-muted flex items-center gap-1.5 mt-0.5"><Phone size={12} /> {lead.telefone}</p>
            </div>
            {whatsappLink(lead.telefone) && (
              <a href={whatsappLink(lead.telefone)} target="_blank" rel="noopener noreferrer" title="Abrir conversa no WhatsApp" aria-label="Abrir conversa no WhatsApp" className="w-9 h-9 rounded-xl grid place-items-center border border-[#25D366]/40 text-[#25D366] hover:bg-[#25D366]/10 shrink-0">
                <MessageCircle size={17} />
              </a>
            )}
            <button type="button" onClick={onClose} aria-label="Fechar" className="w-9 h-9 rounded-xl grid place-items-center border border-line text-muted hover:text-navy shrink-0">
              <X size={17} />
            </button>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap mt-3">
            <span className={`badge !text-[11px] ${STATUS_CHIP[st] || STATUS_CHIP.novo}`}>{STATUS_LABEL[st] || st}</span>
            {safeLead.agendamento_at && <ReuniaoTipoBadge tipo={safeLead.reuniao_tipo} showUnknown />}
            {responsavel && <span className="badge !text-[11px] bg-line/60 text-navy inline-flex items-center gap-1"><UserIcon size={11} /> {responsavel}</span>}
          </div>
          {safeLead.agendamento_at && (st === "agendado" || st === "nao_compareceu") && (
            <div className="mt-3 rounded-2xl border border-line bg-paper/60 px-3.5 py-3 flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl grid place-items-center bg-blue/15 text-blue shrink-0"><CalendarClock size={16} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted">Reunião</p>
                <p className="text-sm font-extrabold text-navy truncate">{fmtMeeting(safeLead.agendamento_at)}{safeLead.reuniao_tipo ? ` · ${REUNIAO_TIPO_LABEL[safeLead.reuniao_tipo].toLowerCase()}` : ""}</p>
              </div>
              {st === "agendado" && meetingPast && <span className="badge !text-[10px] bg-warn/15 text-warn shrink-0">sem desfecho</span>}
              {st === "nao_compareceu" && <span className="badge !text-[10px] bg-orange/15 text-orange shrink-0">não compareceu</span>}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {/* etapa + próximo passo */}
          <div className="px-5 md:px-6 py-4 border-b border-line">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted">Etapa</p>
            <div className="flex gap-1.5 mt-2.5" aria-hidden={offFunnel}>
              {STAGES.map((name, i) => {
                const reached = !offFunnel && i <= stageIdx;
                const current = !offFunnel && i === stageIdx;
                return (
                  <div key={name} className="flex-1 min-w-0">
                    <div className={`h-1 rounded-full ${reached ? "bg-gold" : "bg-line"}`} />
                    <p className={`text-[11px] mt-1.5 truncate ${current ? "font-extrabold text-goldtext" : "font-semibold text-muted"}`}>{name}</p>
                  </div>
                );
              })}
            </div>
            {offFunnel && <p className="text-[11px] text-muted mt-1">Fora do funil: {STATUS_LABEL[st] || st}{st === "perdido" || st === "sem_contato" ? " — dá pra reviver agendando de novo." : ""}</p>}

            {canManage && primaryKeys.length > 0 && (
              <>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted mt-4">Próximo passo</p>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2 mt-2.5">
                  {primaryKeys.map((k) => actionBtn(k))}
                  {secondaryKeys.map((k) => actionBtn(k, showMoreSteps ? "" : "hidden md:flex"))}
                  {secondaryKeys.length > 0 && !showMoreSteps && (
                    <button type="button" onClick={() => setShowMoreSteps(true)} className="md:hidden flex items-center gap-2 h-10 px-3 rounded-xl border border-line bg-surface text-[13px] font-bold text-navy">
                      <MoreHorizontal size={15} /> Outras etapas
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {/* linha do tempo */}
          <div className="px-5 md:px-6 py-4">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted">Linha do tempo</p>
              {events.length > 0 && <span className="text-xs text-muted">{events.length} movimentaç{events.length === 1 ? "ão" : "ões"}</span>}
            </div>
            {loading ? (
              <p className="text-xs text-muted py-6 text-center flex items-center justify-center gap-2"><Loader2 size={14} className="animate-spin" /> carregando…</p>
            ) : events.length === 0 ? (
              <p className="text-xs text-muted py-4">Sem movimentações registradas ainda.</p>
            ) : (
              <div className="mt-3">
                {events.map((ev, i) => {
                  const Icon = leadEventIcon(ev);
                  const k = spDay(ev.created_at);
                  const newDay = i === 0 || spDay(events[i - 1].created_at) !== k;
                  const nextSameDay = i < events.length - 1 && spDay(events[i + 1].created_at) === k;
                  const sub = ev.event_type === "nota" ? ev.observacoes
                    : ev.event_type === "edicao" ? ev.changed_fields
                    : ev.feedback || ev.observacoes;
                  return (
                    <div key={ev.id}>
                      {newDay && <p className={`text-[11px] font-extrabold uppercase tracking-wider text-muted mb-3 ${i === 0 ? "" : "mt-2"}`}>{dayLabel(k)}</p>}
                      <div className="flex gap-3 relative pb-4">
                        {nextSameDay && <span className="absolute left-[14px] top-8 bottom-0 w-0.5 bg-line" />}
                        <span className={`w-[30px] h-[30px] rounded-full grid place-items-center shrink-0 relative z-[1] ${evColor(ev)}`}><Icon size={14} /></span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-bold text-navy">{leadEventTitle(ev, names)}</p>
                            <span className="text-xs text-muted shrink-0">{hourOf(ev.created_at)}</span>
                          </div>
                          {sub && <p className={`text-[13px] mt-0.5 break-words ${ev.event_type === "nota" ? "text-navy" : "text-muted"}`}>{ev.event_type === "nota" || ev.event_type === "edicao" ? sub : <>&ldquo;{sub}&rdquo;</>}</p>}
                          {ev.motivo && <p className="text-[13px] text-danger mt-0.5">Motivo: {ev.motivo}</p>}
                          {ev.valor != null && <p className="text-[13px] font-bold text-goldtext mt-0.5">{formatBRL(ev.valor)}</p>}
                          <div className="mt-1.5"><ActorTag profile={ev.actor_id ? actors[ev.actor_id] || { full_name: names[ev.actor_id] || "—" } : null} /></div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* observação (fixa no rodapé) */}
        <form onSubmit={addNote} className="px-4 md:px-6 py-3 border-t border-line bg-surface flex items-center gap-2 rounded-b-none">
          <MessageSquare size={17} className="text-muted shrink-0" />
          <input
            className="input flex-1 !h-11"
            aria-label="Adicionar observação"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Escrever observação…"
          />
          <button type="submit" aria-label="Salvar observação" disabled={savingNote || !noteText.trim()} className="w-11 h-11 rounded-xl grid place-items-center text-navyfixed shrink-0 disabled:opacity-40" style={{ background: "linear-gradient(135deg, #e4c789, #c9a15a)" }}>
            {savingNote ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </button>
        </form>
        {noteError && <p className="px-6 pb-3 text-xs font-bold text-danger">{noteError}</p>}
      </div>

      {naoCompOpen && (
        <NaoCompareceuModal
          lead={safeLead}
          onClose={() => setNaoCompOpen(false)}
          onDone={(patch) => {
            setNaoCompOpen(false);
            setCurrentLead((c) => ({ ...c, ...patch }));
            notifySaved("Lead marcado como não compareceu.");
            onChanged && onChanged();
            load();
          }}
        />
      )}

      {agendarOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-navyfixed/70 p-6">
          <div className="card max-w-sm w-full animate-bounce-in border-blue/30">
            <h2 className="text-lg font-extrabold text-navy flex items-center gap-2"><CalendarPlus className="text-blue" size={20} /> Agendar</h2>
            <p className="text-xs text-muted mt-1">{safeLead.nome_completo}</p>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="label">Data</label>
                <ClearableDateInput value={agendarData} onChange={(v) => { setAgendarData(v); if (!v) setAgendarHora(""); }} />
              </div>
              <div>
                <label className="label">Hora</label>
                <input type="time" className="input date-input" value={agendarHora} onChange={(e) => setAgendarHora(e.target.value)} />
              </div>
            </div>
            <div className="mt-3"><ReuniaoTipoPicker value={agendarTipo} onChange={setAgendarTipo} /></div>
            {agendarError && <p className="text-xs font-bold text-danger mt-3">{agendarError}</p>}
            <div className="flex gap-2 mt-5">
              <button className="btn-outline flex-1" onClick={() => setAgendarOpen(false)}>Cancelar</button>
              <button className="btn flex-1" disabled={agendarSaving || !agendarData || !agendarHora || !agendarTipo} onClick={confirmAgendar}>{agendarSaving ? "Salvando…" : "Confirmar"}</button>
            </div>
          </div>
        </div>
      )}

      {resolveType && resolveType !== "vendido" && resolveType !== "em_negociacao" && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-navyfixed/70 p-6">
          <div className="card max-w-sm w-full animate-bounce-in border-gold/30">
            <h2 className="text-lg font-extrabold text-navy flex items-center gap-2">
              {resolveType === "perdido" ? <XCircle className="text-danger" size={20} /> : <Clock className="text-warn" size={20} />}
              Marcar como {STATUS_LABEL[resolveType].toLowerCase()}
            </h2>
            <p className="text-xs text-muted mt-1">{safeLead.nome_completo}</p>
            {resolveType === "perdido" && safeLead.status === "novo" && (
              <div className="mt-4 rounded-xl bg-paper border border-line p-3">
                <p className="text-xs font-bold text-navy mb-2">Conseguiu falar com o cliente?</p>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-xs text-navy cursor-pointer">
                    <input type="radio" name="historyContatoFeito" checked={!resolveContatoFeito} onChange={() => setResolveContatoFeito(false)} />
                    Não, nunca consegui contato
                  </label>
                  <label className="flex items-center gap-2 text-xs text-navy cursor-pointer">
                    <input type="radio" name="historyContatoFeito" checked={resolveContatoFeito} onChange={() => setResolveContatoFeito(true)} />
                    Sim, falei mas não teve interesse
                  </label>
                </div>
              </div>
            )}
            <div className="mt-4">
              <label className="label">Feedback</label>
              <textarea className="input" rows={3} value={resolveFeedback} onChange={(e) => setResolveFeedback(e.target.value)} placeholder="O que aconteceu?" />
            </div>
            {resolveError && <p className="text-xs font-bold text-danger mt-3">{resolveError}</p>}
            <div className="flex gap-2 mt-5">
              <button className="btn-outline flex-1" onClick={() => setResolveType(null)}>Cancelar</button>
              <button className="btn flex-1" disabled={resolveSaving} onClick={confirmResolve}>{resolveSaving ? "Salvando…" : "Confirmar"}</button>
            </div>
          </div>
        </div>
      )}

      {resolveType === "em_negociacao" && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-navyfixed/70 p-6">
          <div className="card max-w-sm w-full animate-bounce-in border-teal/30">
            <h2 className="text-lg font-extrabold text-navy flex items-center gap-2"><Handshake className="text-teal" size={20} /> Marcar como em negociação</h2>
            <p className="text-xs text-muted mt-1">{safeLead.nome_completo}</p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="label">Valor sendo negociado (opcional)</label>
                <CurrencyInput value={resolveValor} onChange={setResolveValor} />
              </div>
              <div>
                <label className="label">Feedback</label>
                <textarea className="input" rows={2} value={resolveFeedback} onChange={(e) => setResolveFeedback(e.target.value)} placeholder="Como está andando a negociação?" />
              </div>
            </div>
            {resolveError && <p className="text-xs font-bold text-danger mt-3">{resolveError}</p>}
            <div className="flex gap-2 mt-5">
              <button className="btn-outline flex-1" onClick={() => setResolveType(null)}>Cancelar</button>
              <button className="btn flex-1" disabled={resolveSaving} onClick={confirmResolve}>{resolveSaving ? "Salvando…" : "Confirmar"}</button>
            </div>
          </div>
        </div>
      )}

      {resolveType === "vendido" && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-navyfixed/70 p-6">
          <div className="card max-w-sm w-full max-h-[85vh] overflow-y-auto animate-bounce-in border-success/30">
            <h2 className="text-lg font-extrabold text-navy flex items-center gap-2"><CheckCircle2 className="text-success" size={20} /> Marcar como vendido</h2>
            <p className="text-xs text-muted mt-1">{safeLead.nome_completo}</p>
            <p className="text-[11px] text-muted mt-1">Fica aguardando o Administrativo aprovar — não vira venda de verdade ainda.</p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="label">Valor da venda</label>
                <CurrencyInput value={resolveValor} onChange={setResolveValor} />
              </div>
              <div>
                <label className="label">Categoria</label>
                <SelectField className="w-full" value={resolveCategoriaId} onChange={(e) => setResolveCategoriaId(e.target.value)}>
                  <option value="">— selecione —</option>
                  {produtoCategorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </SelectField>
                {produtoCategorias.length === 0 && <p className="text-[11px] text-warn mt-1">Nenhuma categoria cadastrada ainda — peça pro sócio cadastrar.</p>}
              </div>
              <div>
                <label className="label">Observações</label>
                <textarea className="input" rows={3} value={resolveObs} onChange={(e) => setResolveObs(e.target.value)} placeholder="Detalhes da venda (opcional)" />
              </div>
            </div>
            {resolveError && <p className="text-xs font-bold text-danger mt-3">{resolveError}</p>}
            <div className="flex gap-2 mt-5">
              <button className="btn-outline flex-1" onClick={() => setResolveType(null)}>Cancelar</button>
              <button className="btn flex-1" disabled={resolveSaving} onClick={confirmResolve}>{resolveSaving ? "Salvando…" : "Confirmar"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
