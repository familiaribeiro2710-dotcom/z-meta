"use client";
import { useEffect, useState, useCallback, useRef } from "react";
import {
  PhoneCall,
  Phone,
  CalendarClock,
  CalendarPlus,
  ListTodo,
  Coins,
  Gift,
  ChevronDown,
  ChevronUp,
  XCircle,
  CheckCircle2,
  Clock,
  X,
  CheckSquare,
  Check,
  CalendarDays,
  PartyPopper,
  Eye,
  ArrowLeft,
  TrendingUp,
  Target,
  Search,
  Filter,
  Edit3,
  Handshake,
  Trophy,
  PhoneOff,
  Users,
  UserX,
} from "lucide-react";
import { supabase } from "./supabaseClient";
import { fetchAllRows } from "./fetchAllRows";
import ProgressBar from "./ProgressBar";
import Avatar from "./Avatar";
import Confetti from "./Confetti";
import MonthClosingCongratsModal from "./MonthClosingCongratsModal";
import { unseenClosingWinners, markClosingWinnerSeen, closingTargetMonthLabel } from "./monthClosing";
import { filterNewlyAchievedGoals, closedMonthStoreGoalCelebrations } from "./goalCelebrations";
import DateNav from "./DateNav";
import MonthNav from "./MonthNav";
import SelectField from "./SelectField";
import AutoFitText from "./AutoFitText";
import GoalRing from "./GoalRing";
import { CurrencyInput, PhoneInput, ClearableDateInput } from "./MaskedInputs";
import { formatBRL, formatPct, currentGoalTarget } from "./scoring";
import { todayStr, firstDayOfMonth, nextMonth, monthLabel, greeting, isTaskDueOn, daysInMonth, remainingPeriodsInMonth, periodLabel, PACING_HERO_LABEL, PACING_UNIT, isPrizePeriodActive, prizeWindowLabel } from "./date";
import { useSavedNotice } from "./SavedNotice";
import Pipeline from "./Pipeline";
import { useLeadListas, ListaPicker } from "./leadListas";
import { LeadsTab } from "./ConsorcioDashboard";
import { ReuniaoTipoPicker, ReuniaoTipoBadge, NaoCompareceuModal } from "./leadShared";

const STATUS_META = {
  novo: { label: "Novo", badgeClass: "bg-line text-muted", chipClass: "bg-line text-muted" },
  agendado: { label: "Agendado", badgeClass: "bg-blue/15 text-blue", chipClass: "bg-blue/15 text-blue" },
  follow_up: { label: "Follow-up", badgeClass: "bg-warn/15 text-warn", chipClass: "bg-warn/15 text-warn" },
  perdido: { label: "Perdido", badgeClass: "bg-danger/15 text-danger", chipClass: "bg-danger/15 text-danger" },
  vendido: { label: "Vendido", badgeClass: "bg-success/15 text-success", chipClass: "bg-success/15 text-success" },
  // 2026-07-21: venda registrada pelo colaborador, aguardando confirmação do Administrativo da
  // loja — ainda não conta pra meta/comissão (só quando vira 'vendido' de verdade).
  vendido_pendente: { label: "Aguardando confirmação", badgeClass: "bg-orange/15 text-orange", chipClass: "bg-orange/15 text-orange" },
  // 2026-07-23: soft-delete — só administrativo cancela (qualquer status, inclusive vendido). Some
  // das filas/rankings/faturamento, mas fica no banco. Ver crm_leads.motivo_cancelamento.
  cancelado: { label: "Cancelado", badgeClass: "bg-line text-muted line-through", chipClass: "bg-line text-muted line-through" },
  // 2026-07-25: etapa entre agendamento/follow-up e a venda de fato — permite registrar (opcional)
  // o valor que está sendo negociado, sem precisar categoria (só obrigatória quando fecha de
  // verdade). Não conta pra meta/comissão, só 'vendido' conta.
  em_negociacao: { label: "Em negociação", badgeClass: "bg-teal/15 text-teal", chipClass: "bg-teal/15 text-teal" },
  // 2026-08-10: lead que estava "Novo" (nenhuma movimentação) e foi marcado como perdido —
  // separado de "Perdido" de verdade (que já teve tentativa/negociação antes de não fechar).
  sem_contato: { label: "Sem contato", badgeClass: "bg-[rgba(100,116,139,0.14)] text-[#475569]", chipClass: "bg-[rgba(100,116,139,0.14)] text-[#475569]" },
  // 2026-12-06: cliente não apareceu na reunião (só a partir de "Agendado").
  nao_compareceu: { label: "Não compareceu", badgeClass: "bg-[rgba(224,138,99,0.16)] text-[#b4441b]", chipClass: "bg-[rgba(224,138,99,0.16)] text-[#b4441b]" },
};

// Paleta de chip por status pensada pra fundo escuro — mesma usada em ConsorcioDashboard.js
// (STATUS_CHIP_DARK), duplicada aqui de propósito porque LeadRowDark vive num arquivo separado
// (mesmo padrão de isolar risco entre árvores de componente já usado no resto do consórcio).
const STATUS_CHIP_DARK = {
  novo: "bg-surface/10 text-white/65",
  agendado: "bg-blue/25 text-bluelight",
  follow_up: "chip-warn",
  perdido: "chip-danger",
  vendido: "chip-ok",
  vendido_pendente: "bg-orange/25 text-orange",
  cancelado: "bg-surface/10 text-white/40 line-through",
  em_negociacao: "bg-teal/25 text-teal",
  sem_contato: "bg-[rgba(148,163,184,0.22)] text-[#cbd5e1]",
  nao_compareceu: "bg-[rgba(224,138,99,0.25)] text-[#f4b393]",
};

// Opções de status pro filtro de "Minhas ligações" — mesmas 6 opções do filtro de Funil usado
// por gerente/sócio/supervisor/master (ConsorcioDashboard.js/GerenteViewConsorcio.js), na mesma
// ordem, pra manter os dois filtros consistentes.
const LEAD_STATUS_OPTIONS = [
  { key: "novo", label: "Novo" },
  { key: "agendado", label: "Agendado" },
  { key: "nao_compareceu", label: "Não compareceu" },
  { key: "follow_up", label: "Follow-up" },
  { key: "perdido", label: "Perdido" },
  { key: "sem_contato", label: "Sem contato" },
  { key: "vendido", label: "Vendido" },
  { key: "vendido_pendente", label: "Aguardando confirmação" },
  { key: "cancelado", label: "Cancelado" },
  { key: "em_negociacao", label: "Em negociação" },
];
function allLeadStatusesOn() {
  const all = {};
  LEAD_STATUS_OPTIONS.forEach((s) => { all[s.key] = true; });
  return all;
}
// 2026-07-25 (pedido do Felipe): "Minhas ligações" só mostra "Em negociação" por padrão — os
// outros status só aparecem se o colaborador marcar explicitamente no filtro.
function defaultLeadStatusesOn() {
  return { em_negociacao: true };
}

function fmtHora(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
}

function fmtLongDate(dateStr) {
  const d = new Date(dateStr + "T00:00:00");
  const s = d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function buildCalendarGrid(monthStr) {
  const totalDays = daysInMonth(monthStr);
  const firstWeekday = new Date(monthStr + "T00:00:00").getDay();
  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= totalDays; d++) cells.push(`${monthStr.slice(0, 7)}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// Linha reaproveitada em "Agenda do dia", "Minhas ligações" e no detalhe de dia do Calendário —
// mostra nome/telefone/status/hora e, se o lead ainda não foi resolvido, os botões de ação
// (agendar/reagendar +, quando showResolve, os 3 de resolver: perdido/follow-up/vendido).
// showResolve=false em "Minhas ligações" (pedido do Felipe) — resolver só faz sentido a partir da
// Agenda do dia/Calendário; a lista "Minhas ligações" é só consulta/histórico, mas ainda permite
// agendar/reagendar.
function LeadRow({ lead, onAgendar, onResolve, onEdit, onNaoCompareceu, showResolve = true }) {
  const meta = STATUS_META[lead.status] || STATUS_META.novo;
  // Editar dados do lead (nome/telefone/endereço/email/ligação/observações) fica disponível pro
  // colaborador em qualquer status, MENOS quando já virou venda confirmada ('vendido') ou foi
  // cancelado pelo administrativo — a partir daí só administrativo/sócio/supervisor/gerente podem
  // editar (pedido do Felipe 2026-07-23). Reforçado no banco por trigger
  // (prevent_colaborador_edit_vendida_lead), isso aqui é só UX.
  const editable = lead.status !== "vendido" && lead.status !== "cancelado";
  // 2026-07-23: lead "perdido" deixou de ser terminal pro botão de agendar — o colaborador pode
  // reagendar uma nova reunião e reviver o lead (volta pra status 'agendado'). Só vendido/
  // vendido_pendente/cancelado é que realmente travam o agendamento.
  const canAgendar = lead.status !== "vendido" && lead.status !== "vendido_pendente" && lead.status !== "cancelado";
  // Botões de resolver (perdido/follow-up/vendido) continuam escondidos quando já perdido —
  // resolve de novo só depois de reagendar (aí o status volta a "agendado", não terminal).
  const canResolve = canAgendar && lead.status !== "perdido";
  const hora = fmtHora(lead.agendamento_at);
  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <p className="text-sm font-bold text-navy flex items-center gap-1.5 flex-wrap">
            <span className="truncate">{lead.nome_completo}</span>
            <span className={`badge !text-[10px] shrink-0 ${meta.badgeClass}`}>{meta.label}</span>
          </p>
          <p className="text-xs text-muted mt-0.5 flex items-center gap-3 flex-wrap">
            <span className="flex items-center gap-1"><Phone size={11} className="shrink-0" /> {lead.telefone}</span>
            {hora && <span className="flex items-center gap-1"><CalendarClock size={11} className="shrink-0" /> {hora}</span>}
            {hora && <ReuniaoTipoBadge tipo={lead.reuniao_tipo} />}
          </p>
          {lead.feedback && <p className="text-[11px] text-muted mt-1 italic truncate">&ldquo;{lead.feedback}&rdquo;</p>}
          {(lead.status === "vendido" || lead.status === "vendido_pendente") && <p className={`text-xs font-bold mt-1 ${lead.status === "vendido" ? "text-success" : "text-orange"}`}>{formatBRL(lead.valor)}</p>}
          {lead.status === "em_negociacao" && lead.valor != null && <p className="text-xs font-bold mt-1 text-teal">Negociando {formatBRL(lead.valor)}</p>}
          {/* motivo de recusa fica visível até o colaborador reenviar a venda (limpo no resubmit) */}
          {lead.venda_motivo_recusa && <p className="text-[11px] text-danger mt-1">Venda recusada: {lead.venda_motivo_recusa}</p>}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {editable && onEdit && (
            <button type="button" onClick={() => onEdit(lead)} title="Editar cadastro" aria-label="Editar" className="p-1.5 rounded-lg border border-line text-muted hover:border-gold hover:text-gold transition-colors">
              <Edit3 size={14} />
            </button>
          )}
          {canAgendar && (
            <button type="button" onClick={() => onAgendar(lead)} title="Agendar / reagendar" aria-label="Agendar" className="p-1.5 rounded-lg border border-line text-muted hover:border-blue hover:text-blue transition-colors">
              <CalendarPlus size={14} />
            </button>
          )}
          {lead.status === "agendado" && onNaoCompareceu && (
            <button type="button" onClick={() => onNaoCompareceu(lead)} title="Não compareceu" aria-label="Não compareceu" className="p-1.5 rounded-lg border border-orange/30 text-orange hover:bg-orange/10 transition-colors">
              <UserX size={14} />
            </button>
          )}
          {canResolve && showResolve && (
            <>
              <button type="button" onClick={() => onResolve(lead, "em_negociacao")} title="Em negociação" aria-label="Em negociação" className="p-1.5 rounded-lg border border-teal/30 text-teal hover:bg-teal/10 transition-colors">
                <Handshake size={14} />
              </button>
              <button type="button" onClick={() => onResolve(lead, "perdido")} title="Perdido" aria-label="Perdido" className="p-1.5 rounded-lg border border-danger/30 text-danger hover:bg-danger/10 transition-colors">
                <XCircle size={14} />
              </button>
              <button type="button" onClick={() => onResolve(lead, "follow_up")} title="Follow-up" aria-label="Follow-up" className="p-1.5 rounded-lg border border-warn/30 text-warn hover:bg-warn/10 transition-colors">
                <Clock size={14} />
              </button>
              <button type="button" onClick={() => onResolve(lead, "vendido")} title="Vendido" aria-label="Vendido" className="p-1.5 rounded-lg border border-success/30 text-success hover:bg-success/10 transition-colors">
                <CheckCircle2 size={14} />
              </button>
            </>
          )}
        </div>
      </div>
    </li>
  );
}

// Versão em tema escuro de LeadRow — usada só em "Minhas ligações" (pedido do Felipe: mesmo
// tratamento visual já aplicado em Funil/Colaboradores/Rankings — .card-dark + .row-card). Agenda
// do dia e Calendário continuam com LeadRow (tema claro) de propósito, não foi pedido mexer neles;
// componente separado em vez de um prop condicional no LeadRow original pra não arriscar essas
// outras duas seções por causa de uma mudança visual de terceira.
function LeadRowDark({ lead, onAgendar, onEdit }) {
  const meta = STATUS_META[lead.status] || STATUS_META.novo;
  // Mesma regra de LeadRow (2026-07-23): "perdido" pode reagendar, só vendido/vendido_pendente/
  // cancelado travam o botão de agendar de verdade.
  const canAgendar = lead.status !== "vendido" && lead.status !== "vendido_pendente" && lead.status !== "cancelado";
  const editable = lead.status !== "vendido" && lead.status !== "cancelado";
  const hora = fmtHora(lead.agendamento_at);
  const chipClass = STATUS_CHIP_DARK[lead.status] || STATUS_CHIP_DARK.novo;
  return (
    <li className="row-card items-start flex-wrap gap-y-2">
      <Avatar name={lead.nome_completo} size={32} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="font-medium text-white text-xs sm:text-sm truncate">{lead.nome_completo}</p>
          <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full shrink-0 ${chipClass}`}>{meta.label}</span>
        </div>
        <p className="text-[11px] text-white/50 mt-1 flex items-center gap-3 flex-wrap">
          <span className="flex items-center gap-1"><Phone size={11} className="shrink-0" /> {lead.telefone}</span>
          {hora && <span className="flex items-center gap-1"><CalendarClock size={11} className="shrink-0" /> {hora}</span>}
        </p>
        {lead.feedback && <p className="text-[11px] text-white/50 mt-1 italic truncate">&ldquo;{lead.feedback}&rdquo;</p>}
        {(lead.status === "vendido" || lead.status === "vendido_pendente") && <p className="text-xs font-bold text-goldlight mt-1">{formatBRL(lead.valor)}</p>}
        {lead.status === "em_negociacao" && lead.valor != null && <p className="text-xs font-bold text-teal mt-1">Negociando {formatBRL(lead.valor)}</p>}
        {lead.venda_motivo_recusa && <p className="text-[11px] text-danger mt-1">Venda recusada: {lead.venda_motivo_recusa}</p>}
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {editable && onEdit && (
          <button
            type="button"
            onClick={() => onEdit(lead)}
            title="Editar cadastro"
            aria-label="Editar"
            className="p-1.5 rounded-lg text-white/60 hover:text-goldlight hover:bg-surface/10 transition-colors"
          >
            <Edit3 size={14} />
          </button>
        )}
        {canAgendar && (
          <button
            type="button"
            onClick={() => onAgendar(lead)}
            title="Agendar / reagendar"
            aria-label="Agendar"
            className="p-1.5 rounded-lg text-white/60 hover:text-bluelight hover:bg-surface/10 transition-colors"
          >
            <CalendarPlus size={14} />
          </button>
        )}
      </div>
    </li>
  );
}

// Experiência completa do colaborador no segmento CONSÓRCIO — equivalente a ColaboradorView.js,
// só que o "trabalho do dia" é o funil de ligações (cadastrar → agendar → resolver) em vez de meta
// de venda diária + checklist como único eixo. Tarefas/checklist continuam existindo (decisão do
// Felipe: consórcio mantém tasks/advertências/premiações, só o mecanismo de meta de venda muda —
// motor de metas de consórcio ainda não foi construído, isso é Fase 4).
export default function ColaboradorViewConsorcio({ profile, tab, viewedByManager = false, hideViewBanner = false, onBack }) {
  const notifySaved = useSavedNotice();
  const todayStrVal = todayStr();
  const greet = greeting();
  const didInit = useRef(false);

  // ---- funil (crm_leads) ----
  const [leads, setLeads] = useState([]);
  const [produtoCategorias, setProdutoCategorias] = useState([]);
  // meta individual do mês (consorcio_goals + própria alocação) — só pra alimentar o número grande
  // do herocard ("falta pra bater a meta"), não existe aba Metas própria pro colaborador de consórcio.
  const [goals, setGoals] = useState([]);
  const [storeSoldLoja, setStoreSoldLoja] = useState(0);
  const [commissionSettings, setCommissionSettings] = useState({ non_achievement_colaborador_pct: 0 });
  const [prizes, setPrizes] = useState([]);
  const [closingWinners, setClosingWinners] = useState([]); // ritual de fechamento de mês — 1º/2º lugar da equipe
  const [viewDate, setViewDate] = useState(todayStrVal);
  // Filtro de "Minhas ligações" (2026-07-21, pedido do Felipe: colaborador do consórcio precisa
  // das mesmas opções de filtro que o Funil do gerente/sócio/supervisor tem — data, categoria do
  // produto, status e busca — a única diferença é que aqui a lista já vem só com os leads dele
  // mesmo, `leads` já é `eq("employee_id", uid)` lá no load). Rascunho (draft*) só passa a valer
  // quando clica em "Aplicar filtros", mesmo padrão do resto do app.
  const [filtrosLeadOpen, setFiltrosLeadOpen] = useState(false);
  const [draftBuscaLead, setDraftBuscaLead] = useState("");
  const [draftDataIniLead, setDraftDataIniLead] = useState("");
  const [draftDataFimLead, setDraftDataFimLead] = useState("");
  const [draftCategoriaLead, setDraftCategoriaLead] = useState("");
  const [draftStatusesLead, setDraftStatusesLead] = useState(defaultLeadStatusesOn);

  const [buscaLead, setBuscaLead] = useState("");
  const [filtroDataIniLead, setFiltroDataIniLead] = useState("");
  const [filtroDataFimLead, setFiltroDataFimLead] = useState("");
  const [filtroCategoriaLead, setFiltroCategoriaLead] = useState("");
  const [filtroStatusesLead, setFiltroStatusesLead] = useState(defaultLeadStatusesOn);

  const [formOpen, setFormOpen] = useState(false);
  const [fNome, setFNome] = useState("");
  const [fTelefone, setFTelefone] = useState("");
  const [fEndereco, setFEndereco] = useState("");
  const [fEmail, setFEmail] = useState("");
  const [fDataLigacao, setFDataLigacao] = useState(todayStrVal);
  const [fAgendaData, setFAgendaData] = useState("");
  const [fAgendaHora, setFAgendaHora] = useState("");
  const [fAgendaTipo, setFAgendaTipo] = useState("");
  const [fFeedback, setFFeedback] = useState("");
  // 2026-09-24: lista de origem do lead (ver lib/leadListas.js) — colaborador só escolhe entre as
  // listas ativas, não cria (criar é de gestor, RLS de crm_lead_listas).
  const [fListaId, setFListaId] = useState("");
  const { listas } = useLeadListas(profile?.empresa_id);
  const [saving, setSaving] = useState(false);
  const [formMsg, setFormMsg] = useState("");

  const [resolveModal, setResolveModal] = useState(null); // { lead, type: 'perdido'|'follow_up'|'vendido' }
  const [resolveFeedback, setResolveFeedback] = useState("");
  const [resolveValor, setResolveValor] = useState("");
  const [resolveCategoriaId, setResolveCategoriaId] = useState("");
  const [resolveObs, setResolveObs] = useState("");
  const [resolveSaving, setResolveSaving] = useState(false);
  const [resolveError, setResolveError] = useState("");
  // 2026-08-12 (pedido do Felipe): a conversão automática "novo -> perdido vira sem_contato" tinha
  // um furo — o colaborador pode ligar, CONSEGUIR contato, o cliente não demonstrar interesse, e o
  // lead nunca sair de "novo" (não existe etapa intermediária pra "contato feito, ainda decidindo").
  // Fix: só perguntar quando é ambíguo (lead ainda em "novo"); se já saiu de "novo", contato já é
  // certeza, continua automático. Default false = "não consegui contato" (mesmo comportamento de
  // antes se o colaborador não mexer no campo).
  const [resolveContatoFeito, setResolveContatoFeito] = useState(false);

  const [agendarModal, setAgendarModal] = useState(null); // lead
  const [agendarData, setAgendarData] = useState("");
  const [agendarHora, setAgendarHora] = useState("");
  const [agendarSaving, setAgendarSaving] = useState(false);
  const [agendarTipo, setAgendarTipo] = useState("");
  const [naoCompLead, setNaoCompLead] = useState(null);
  // 2026-12-06 (pedido do Felipe): meta de leads do dia — o gerente liga por loja
  // (lead_daily_goal_settings); o colaborador informa quantos leads novos vai cadastrar hoje e isso
  // vira a tarefa única do dia (task_type 'leads_dia', RPC declare_lead_daily_goal) com barra de
  // progresso. O check é automático no banco ao bater a meta (sync_leads_dia_completion); o
  // gerente/superiores podem dar check manual ("ver como").
  const [leadsDiaAtivo, setLeadsDiaAtivo] = useState(false);
  const [leadsDiaInput, setLeadsDiaInput] = useState("");
  const [leadsDiaSaving, setLeadsDiaSaving] = useState(false);
  const [leadsDiaError, setLeadsDiaError] = useState("");
  // 2026-12-06 (bug Canaã): a chave era lida só ao abrir a tela — quem já estava com o app aberto
  // quando o gerente ligou não via o card. Agora re-checa ao voltar pro app e a cada 60s.
  useEffect(() => {
    if (!profile.loja_id) return;
    let alive = true;
    const check = async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const { data } = await supabase.from("lead_daily_goal_settings").select("active").eq("loja_id", profile.loja_id).maybeSingle();
      if (alive) setLeadsDiaAtivo(!!data?.active);
    };
    const id = setInterval(check, 60000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => { alive = false; clearInterval(id); document.removeEventListener("visibilitychange", check); window.removeEventListener("focus", check); };
  }, [profile.loja_id]);
  const [agendarError, setAgendarError] = useState("");

  // Editar cadastro do lead (nome/telefone/endereço/email/data da ligação/observações) — pra
  // corrigir erro de digitação. Só disponível enquanto o lead não virou venda confirmada
  // ('vendido'); a partir daí é exclusivo de administrativo/sócio/supervisor/gerente (2026-07-23).
  const [editModal, setEditModal] = useState(null); // lead
  const [editNome, setEditNome] = useState("");
  const [editTelefone, setEditTelefone] = useState("");
  const [editEndereco, setEditEndereco] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editDataLigacao, setEditDataLigacao] = useState("");
  const [editObs, setEditObs] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [editMsg, setEditMsg] = useState("");

  // ---- calendário ----
  const [calMonth, setCalMonth] = useState(firstDayOfMonth(todayStrVal));
  const [calSelectedDay, setCalSelectedDay] = useState(todayStrVal);

  // ---- tarefas (checklist — mesma lógica de ColaboradorView.js) ----
  const [tasks, setTasks] = useState([]);
  const [todayTaskCompletions, setTodayTaskCompletions] = useState({});
  const [taskViewDate, setTaskViewDate] = useState(todayStrVal);
  const [taskDayCompletions, setTaskDayCompletions] = useState({});
  const [showCongrats, setShowCongrats] = useState(false);
  const [storeGoalCelebrations, setStoreGoalCelebrations] = useState([]); // "a loja bateu a meta" — fila de níveis, mesmo padrão de GerenteViewConsorcio.js
  const [prizeCelebrations, setPrizeCelebrations] = useState([]); // premiação em dinheiro lançada pelo gestor (employee_prizes), mesmo padrão de ColaboradorView.js

  // Premiação em dinheiro: modal "você ganhou uma premiação de R$X" pra qualquer linha ainda não
  // vista (seen_at is null), de qualquer mês. Nunca roda em "ver como".
  useEffect(() => {
    if (viewedByManager) return;
    let active = true;
    (async () => {
      const { data } = await supabase
        .from("employee_prizes")
        .select("*")
        .eq("employee_id", profile.id)
        .is("seen_at", null)
        .order("created_at", { ascending: true });
      if (active) setPrizeCelebrations(data || []);
    })();
    return () => { active = false; };
  }, [profile.id, viewedByManager]);

  async function dismissPrizeCelebration(prizeId) {
    setPrizeCelebrations((q) => q.slice(1));
    await supabase.from("employee_prizes").update({ seen_at: new Date().toISOString() }).eq("id", prizeId);
  }

  const loadCrm = useCallback(async (uid, empresaId, lojaId) => {
    const { data: leadRows } = await fetchAllRows(() => supabase.from("crm_leads").select("*").eq("employee_id", uid).order("created_at", { ascending: false }));
    setLeads(leadRows || []);
    const { data: catRows } = await supabase
      .from("consorcio_produto_categorias")
      .select("*")
      .eq("empresa_id", empresaId)
      .eq("active", true)
      .order("nome");
    setProdutoCategorias(catRows || []);

    // meta individual — mesmo padrão de ColaboradorView.js (vestuário): goal + a própria alocação,
    // só entra na lista se houver alocação (sem distribuição definida, não há meta "em jogo").
    const monthArg = firstDayOfMonth(todayStr());
    const { data: goalRows } = await supabase.from("consorcio_goals").select("*").eq("loja_id", lojaId).eq("month", monthArg).order("store_total");
    const { data: allocRows } = await supabase.from("consorcio_goal_allocations").select("*").eq("employee_id", uid);
    const combined = (goalRows || [])
      .map((g) => ({ goal: g, allocation: (allocRows || []).find((a) => a.goal_id === g.id) }))
      .filter((x) => x.allocation);
    setGoals(combined);

    // comissão até agora e premiações do mês — mesmo padrão de ColaboradorView.js (vestuário),
    // faltava aqui e o herocard ficava sem os dois cards (bug reportado pelo Felipe 2026-07-21).
    // employee_prizes é tabela compartilhada entre vestuário/consórcio (não tem versão consorcio_*).
    const { data: commissionRow } = await supabase
      .from("consorcio_commission_settings")
      .select("*")
      .eq("loja_id", lojaId)
      .eq("month", monthArg)
      .maybeSingle();
    setCommissionSettings(commissionRow || { non_achievement_colaborador_pct: 0 });

    const { data: prizeRows } = await supabase.from("employee_prizes").select("*").eq("employee_id", uid).eq("month", monthArg);
    setPrizes(prizeRows || []);

    // Meta geral da loja (todos os colaboradores, não só eu) — pedido do Felipe: mostrar tanto a
    // barra individual quanto a geral na página principal, igual já é no vestuário.
    const nextMonthStr2 = (() => {
      const d = new Date(monthArg + "T00:00:00");
      d.setMonth(d.getMonth() + 1);
      return d.toISOString().slice(0, 10);
    })();
    const { data: lojaVendidoRows } = await supabase
      .from("crm_leads")
      .select("valor")
      .eq("loja_id", lojaId)
      .eq("status", "vendido")
      .gte("vendido_at", monthArg)
      .lt("vendido_at", nextMonthStr2);
    setStoreSoldLoja((lojaVendidoRows || []).reduce((s, l) => s + Number(l.valor || 0), 0));
  }, []);

  const loadTasks = useCallback(async (uid) => {
    if (profile.loja_id) {
      const { data: setRow } = await supabase.from("lead_daily_goal_settings").select("active").eq("loja_id", profile.loja_id).maybeSingle();
      setLeadsDiaAtivo(!!setRow?.active);
    }
    const { data: myTasks } = await supabase.from("tasks").select("*").eq("employee_id", uid).eq("active", true).order("created_at");
    setTasks(myTasks || []);
    const todayTasks = (myTasks || []).filter((t) => isTaskDueOn(t, todayStrVal));
    if (todayTasks.length) {
      const rows = todayTasks.map((t) => ({ task_id: t.id, completion_date: todayStrVal }));
      await supabase.from("task_completions").upsert(rows, { onConflict: "task_id,completion_date", ignoreDuplicates: true });
      const { data: todayRows } = await supabase
        .from("task_completions")
        .select("*")
        .in("task_id", todayTasks.map((t) => t.id))
        .eq("completion_date", todayStrVal);
      const map = {};
      (todayRows || []).forEach((r) => (map[r.task_id] = r));
      setTodayTaskCompletions(map);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayStrVal]);

  useEffect(() => {
    let active = true;
    (async () => {
      await Promise.all([loadCrm(profile.id, profile.empresa_id, profile.loja_id), loadTasks(profile.id)]);
      if (!active) return;
      didInit.current = true;
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  // Ritual de fechamento de mês — parabéns pro 1º/2º lugar da equipe quando o gerente confirma o
  // fechamento (RPC confirm_month_closing_gerente_consorcio). Só na sessão real do colaborador
  // (nunca em "ver como"). Reavalia toda vez que a aba Início é reaberta, mesmo padrão de
  // ColaboradorView.js (vestuário).
  useEffect(() => {
    if (tab !== "atividades" || viewedByManager) return;
    let active = true;
    (async () => {
      const winners = await unseenClosingWinners(profile.id, "colaborador");
      if (active) setClosingWinners(winners);
    })();
    return () => { active = false; };
  }, [tab, profile.id, viewedByManager]);

  useEffect(() => {
    if (!didInit.current) return;
    if (taskViewDate === todayStrVal) { setTaskDayCompletions(todayTaskCompletions); return; }
    const dueThatDay = tasks.filter((t) => isTaskDueOn(t, taskViewDate));
    if (!dueThatDay.length) { setTaskDayCompletions({}); return; }
    let active = true;
    (async () => {
      const { data } = await supabase.from("task_completions").select("*").in("task_id", dueThatDay.map((t) => t.id)).eq("completion_date", taskViewDate);
      if (!active) return;
      const map = {};
      (data || []).forEach((r) => (map[r.task_id] = r));
      setTaskDayCompletions(map);
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskViewDate, tasks, todayTaskCompletions]);

  async function toggleTask(taskId) {
    // Tarefa "contatos" nunca é marcada manualmente — o próprio banco (trigger em crm_leads)
    // calcula completed comparando a contagem real de ligações do dia com a meta configurada.
    const task = tasks.find((t) => t.id === taskId);
    if (task?.task_type === "contatos") return;
    // leads do dia: check automático; manual só pelo gerente/superiores ("ver como").
    if (task?.task_type === "leads_dia" && !viewedByManager) return;
    const current = todayTaskCompletions[taskId];
    const newVal = !current?.completed;
    await supabase
      .from("task_completions")
      .update({ completed: newVal, completed_at: newVal ? new Date().toISOString() : null })
      .eq("task_id", taskId)
      .eq("completion_date", todayStrVal);
    await loadTasks(profile.id);

    if (newVal && !viewedByManager) {
      const dueToday = tasks.filter((t) => isTaskDueOn(t, todayStrVal));
      const willAllBeDone = dueToday.length > 0 && dueToday.every((t) => (t.id === taskId ? true : todayTaskCompletions[t.id]?.completed));
      if (willAllBeDone) {
        const flagKey = `zmeta_congrats_consorcio_${profile.id}_${todayStrVal}`;
        if (typeof window !== "undefined" && !window.localStorage.getItem(flagKey)) {
          window.localStorage.setItem(flagKey, "1");
          setShowCongrats(true);
          // avisa gerente/supervisor/sócio (respeitando hierarquia e preferência de cada um) —
          // RPC tem guarda própria no banco (só reporta a própria conclusão) e é idempotente
          // por dia, então é seguro chamar aqui mesmo sem esperar a resposta.
          supabase.rpc("notify_tarefas_completas", { p_employee_id: profile.id }).then(() => {});
        }
      }
    }
  }

  function resetForm() {
    setFNome(""); setFTelefone(""); setFEndereco(""); setFEmail("");
    setFDataLigacao(todayStrVal); setFAgendaData(""); setFAgendaHora(""); setFAgendaTipo(""); setFFeedback(""); setFListaId("");
  }

  async function submitLead(e) {
    e.preventDefault();
    setFormMsg("");
    if (!fNome.trim() || !fTelefone.trim()) { setFormMsg("Nome completo e telefone são obrigatórios."); return; }
    if ((fAgendaData && !fAgendaHora) || (!fAgendaData && fAgendaHora)) {
      setFormMsg("Preencha data e hora do agendamento, ou deixe os dois em branco.");
      return;
    }
    if (fAgendaData && fAgendaHora && !fAgendaTipo) {
      setFormMsg("Escolha se a reunião é presencial ou online.");
      return;
    }
    setSaving(true);
    const hasAgenda = !!(fAgendaData && fAgendaHora);
    const payload = {
      empresa_id: profile.empresa_id,
      loja_id: profile.loja_id,
      employee_id: profile.id,
      nome_completo: fNome.trim(),
      telefone: fTelefone.trim(),
      endereco: fEndereco.trim() || null,
      email: fEmail.trim() || null,
      data_ligacao: fDataLigacao || todayStrVal,
      agendamento_at: hasAgenda ? new Date(`${fAgendaData}T${fAgendaHora}:00`).toISOString() : null,
      reuniao_tipo: hasAgenda ? fAgendaTipo : null,
      status: hasAgenda ? "agendado" : "novo",
      feedback: fFeedback.trim() || null,
      lista_id: fListaId || null,
      created_by: profile.id,
    };
    const { error } = await supabase.from("crm_leads").insert(payload);
    setSaving(false);
    if (error) {
      setFormMsg("Erro ao salvar: " + error.message);
      return;
    }
    resetForm();
    setFormOpen(false);
    notifySaved("Ligação cadastrada com sucesso.");
    await loadCrm(profile.id, profile.empresa_id, profile.loja_id);
    await loadTasks(profile.id);
  }

  async function declararLeadsDia(e) {
    e.preventDefault();
    const n = parseInt(leadsDiaInput, 10);
    if (!n || n < 1) { setLeadsDiaError("Informe um número a partir de 1."); return; }
    setLeadsDiaSaving(true);
    setLeadsDiaError("");
    const { error } = await supabase.rpc("declare_lead_daily_goal", { p_target: n });
    setLeadsDiaSaving(false);
    if (error) { setLeadsDiaError(error.message || "Não foi possível salvar."); return; }
    setLeadsDiaInput("");
    notifySaved(`Meta de hoje: ${n} leads novos.`);
    await loadTasks(profile.id);
  }

  function openResolve(lead, type) {
    setResolveModal({ lead, type });
    setResolveFeedback(lead.feedback || "");
    // 2026-07-25: se o lead já estava "em negociação" com um valor registrado, prefila esse valor
    // ao marcar como vendido — evita redigitar o que já foi negociado.
    setResolveValor(type === "vendido" || type === "em_negociacao" ? (lead.valor != null ? String(lead.valor) : "") : "");
    setResolveCategoriaId("");
    setResolveObs(lead.observacoes || "");
    setResolveError("");
    setResolveContatoFeito(false);
  }

  async function confirmResolve() {
    if (!resolveModal) return;
    const { lead, type } = resolveModal;
    setResolveSaving(true);
    setResolveError("");
    let error;
    if (type === "vendido") {
      if (resolveValor === "" || Number(resolveValor) <= 0 || !resolveCategoriaId) {
        setResolveSaving(false);
        return;
      }
      // 2026-07-21: a venda não fecha direto — fica pendente até o Administrativo da loja
      // confirmar (só aí vira 'vendido' de verdade e conta pra meta/comissão). Se esse lead já
      // tinha sido recusado antes, limpa o motivo/revisão anterior — é uma submissão nova.
      ({ error } = await supabase
        .from("crm_leads")
        .update({
          status: "vendido_pendente",
          valor: Number(resolveValor),
          categoria_produto_id: resolveCategoriaId,
          observacoes: resolveObs.trim() || null,
          venda_revisada_por: null,
          venda_revisada_em: null,
          venda_motivo_recusa: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", lead.id));
    } else if (type === "em_negociacao") {
      // 2026-07-25: valor é opcional aqui — só registra se o colaborador já tiver um número em
      // mente, sem obrigar categoria (isso só é exigido quando a venda fecha de verdade).
      ({ error } = await supabase
        .from("crm_leads")
        .update({
          status: "em_negociacao",
          valor: resolveValor === "" ? null : Number(resolveValor),
          feedback: resolveFeedback.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", lead.id));
    } else {
      // status novo/follow_up/perdido: `valor` tem que ir null junto (CHECK crm_leads_vendido_shape_chk
      // só permite valor preenchido em vendido/vendido_pendente/em_negociacao/cancelado) — sem isso o
      // update quebra silenciosamente sempre que o lead vem de "em negociação" com um valor digitado
      // (bug real: Fernando Santos de Souza/Canaã, marcar como perdido a partir de em_negociacao).
      // "novo" -> "perdido" só vira "sem_contato" se resolveContatoFeito=false (default) — se o
      // colaborador confirma que houve contato, fica "perdido" mesmo (ver pergunta no modal).
      const finalStatus = type === "perdido" && lead.status === "novo" ? (resolveContatoFeito ? "perdido" : "sem_contato") : type;
      ({ error } = await supabase
        .from("crm_leads")
        .update({ status: finalStatus, valor: null, feedback: resolveFeedback.trim() || null, updated_at: new Date().toISOString() })
        .eq("id", lead.id));
    }
    setResolveSaving(false);
    if (!error) {
      setResolveModal(null);
      notifySaved(type === "vendido" ? "Venda enviada para confirmação do Administrativo." : "Lead atualizado com sucesso.");
      await loadCrm(profile.id, profile.empresa_id, profile.loja_id);
    } else {
      setResolveError("Não foi possível salvar. Tente novamente em alguns instantes.");
    }
  }

  function openAgendar(lead) {
    setAgendarModal(lead);
    setAgendarError("");
    setAgendarTipo(lead.reuniao_tipo || "");
    if (lead.agendamento_at) {
      const d = new Date(lead.agendamento_at);
      setAgendarData(todayStr(d));
      setAgendarHora(d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }));
    } else {
      setAgendarData(""); setAgendarHora("");
    }
  }

  async function confirmAgendar() {
    if (!agendarModal || !agendarData || !agendarHora || !agendarTipo) return;
    setAgendarSaving(true);
    setAgendarError("");
    // `valor` só pode ficar preenchido em em_negociacao/vendido/vendido_pendente (CHECK
    // crm_leads_vendido_shape_chk) — reagendar a partir de "em negociação" tem que limpar.
    const { error } = await supabase
      .from("crm_leads")
      .update({
        agendamento_at: new Date(`${agendarData}T${agendarHora}:00`).toISOString(),
        reuniao_tipo: agendarTipo,
        status: "agendado",
        valor: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", agendarModal.id);
    setAgendarSaving(false);
    if (!error) {
      setAgendarModal(null);
      notifySaved("Agendamento salvo com sucesso.");
      await loadCrm(profile.id, profile.empresa_id, profile.loja_id);
    } else {
      setAgendarError("Não foi possível salvar. Tente novamente em alguns instantes.");
    }
  }

  function openEdit(lead) {
    setEditModal(lead);
    setEditNome(lead.nome_completo || "");
    setEditTelefone(lead.telefone || "");
    setEditEndereco(lead.endereco || "");
    setEditEmail(lead.email || "");
    setEditDataLigacao(lead.data_ligacao || todayStrVal);
    setEditObs(lead.observacoes || "");
    setEditMsg("");
  }

  async function saveEdit() {
    if (!editModal) return;
    if (!editNome.trim() || !editTelefone.trim()) {
      setEditMsg("Nome completo e telefone são obrigatórios.");
      return;
    }
    setEditSaving(true);
    const { error } = await supabase
      .from("crm_leads")
      .update({
        nome_completo: editNome.trim(),
        telefone: editTelefone.trim(),
        endereco: editEndereco.trim() || null,
        email: editEmail.trim() || null,
        data_ligacao: editDataLigacao,
        observacoes: editObs.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", editModal.id);
    setEditSaving(false);
    if (error) {
      setEditMsg("Erro ao salvar: " + error.message);
      return;
    }
    setEditModal(null);
    notifySaved("Cadastro atualizado com sucesso.");
    await loadCrm(profile.id, profile.empresa_id, profile.loja_id);
  }

  // ---- derivados do funil ----
  const leadsToday = leads.filter((l) => l.data_ligacao === todayStrVal);
  const agendamentosHojeCount = leads.filter((l) => l.agendamento_at && l.agendamento_at.slice(0, 10) === todayStrVal).length;
  const abertosCount = leads.filter((l) => l.status !== "vendido" && l.status !== "perdido" && l.status !== "vendido_pendente" && l.status !== "cancelado").length;
  const vendasMes = leads
    .filter((l) => l.status === "vendido" && l.vendido_at && l.vendido_at.slice(0, 7) === todayStrVal.slice(0, 7))
    .reduce((s, l) => s + Number(l.valor || 0), 0);

  // Meta individual do mês — igual ColaboradorView.js (vestuário), mas diferente do vestuário
  // (que mostra a meta DIÁRIA, dividindo o resto pelos dias restantes do mês), aqui o número grande
  // do herocard é direto "quanto falta pra bater a meta" — consórcio não é venda diária, não faz
  // sentido fatiar por dia (pedido explícito do Felipe). 2026-08-05: ritmo (semana/quinzena/
  // estágio) passou a ser opcional por meta — quando a meta ativa tem uma dessas réguas, o número
  // grande do herocard passa a ser a fatia do período em vez do total; "dia" continua mostrando o
  // total puro, sem fatiar, mesmo padrão de sempre.
  const metaAtual = currentGoalTarget(goals.map(({ allocation }) => allocation.amount), vendasMes);
  const restoDaMeta = Math.max(0, metaAtual - vendasMes);
  const activeGoalItem = goals.find(({ allocation }) => vendasMes < Number(allocation.amount)) || (goals.length ? goals[goals.length - 1] : null);
  const activePacing = activeGoalItem?.goal?.pacing || "dia";
  const heroMonth = firstDayOfMonth(todayStrVal);
  const periodsLeft = activePacing !== "dia" ? remainingPeriodsInMonth(heroMonth, todayStrVal, activePacing) : 0;
  const heroTarget = activePacing !== "dia" && periodsLeft > 0 ? restoDaMeta / periodsLeft : restoDaMeta;
  // Meta geral da loja (todos os colaboradores) — pra mostrar a barra "geral" ao lado da individual.
  const metaLojaGeral = currentGoalTarget(goals.map(({ goal }) => goal.store_total), storeSoldLoja);
  // Meta geral em jogo (o item, não só o número) — o prêmio não-monetário é da loja inteira, então
  // tem que vir da camada da meta GERAL (metaLojaGeral), não da individual (achado do Felipe: as
  // duas podem divergir e o texto mostraria a camada errada).
  const activeGoalGeralItem = goals.find(({ goal }) => storeSoldLoja < Number(goal.store_total)) || (goals.length ? goals[goals.length - 1] : null);
  // Prêmio extra: fixo o mês inteiro assim que QUALQUER meta da loja tiver premiação extra
  // cadastrada, não só a que está "em jogo" (mesmo ajuste de ColaboradorView.js). Com 2+ metas
  // premiadas: mostra a de menor valor ainda não batida; se TODAS já foram batidas, cai pra de
  // MAIOR valor entre elas (a conquista mais recente/relevante), não a primeira da lista.
  const prizeGoalsAll = goals.filter(({ goal }) => goal.non_monetary_prize && isPrizePeriodActive(goal)).map(({ goal }) => goal);
  const extraPrizeGoal = prizeGoalsAll.find((g) => storeSoldLoja < Number(g.store_total)) || prizeGoalsAll[prizeGoalsAll.length - 1] || null;

  // Modal de "a loja bateu a meta" — mesmo padrão de GerenteViewConsorcio.js, agora pro
  // colaborador também (pedido do Felipe: todo mundo da loja vê, não só o gerente). Flag em
  // goal_celebration_seen (banco) por colaborador/mês/meta, pra não repetir em nenhum aparelho.
  // 2026-09-30: só depois que o mês fecha, 1x por colaborador/mês/nível, fetch próprio (ver
  // closedMonthStoreGoalCelebrations). Vendido = mesma regra do storeSoldLoja (leads vendidos da loja).
  useEffect(() => {
    if (viewedByManager) return;
    let active = true;
    (async () => {
      const newly = await closedMonthStoreGoalCelebrations({
        profileId: profile.id,
        loadGoals: async (m) => {
          const { data } = await supabase.from("consorcio_goals").select("id, name, store_total, non_monetary_prize").eq("loja_id", profile.loja_id).eq("month", m).order("store_total", { ascending: true });
          return data || [];
        },
        loadSold: async (m) => {
          const { data } = await supabase.from("crm_leads").select("valor").eq("loja_id", profile.loja_id).eq("status", "vendido").gte("vendido_at", m).lt("vendido_at", nextMonth(m));
          return (data || []).reduce((s, l) => s + Number(l.valor || 0), 0);
        },
      });
      if (active && newly.length) setStoreGoalCelebrations((q) => [...q, ...newly]);
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id, viewedByManager]);

  // Comissão até agora e premiações do mês — mesmo cálculo de ColaboradorView.js (vestuário):
  // maior camada efetivamente atingida (não a "em jogo") decide o % de comissão aplicado.
  let achievedTier = null;
  for (const g of goals) {
    if (vendasMes >= Number(g.allocation.amount || 0)) achievedTier = g;
  }
  const activeCommissionPct = achievedTier
    ? Number(achievedTier.goal.commission_pct_colaborador) || 0
    : Number(commissionSettings.non_achievement_colaborador_pct) || 0;
  const activeTierLabel = achievedTier ? achievedTier.goal.name : "não atingimento";
  const commissionSoFar = vendasMes * (activeCommissionPct / 100);
  const prizesSoFar = prizes.reduce((s, p) => s + Number(p.amount || 0), 0);

  // Conversão do mês — mesmo cohort de ConsorcioDashboard.js/GerenteViewConsorcio.js: agrupa por
  // data_ligacao, agendados em aberto contam no denominador de agendamento→venda.
  const cohortMesLeads = leads.filter((l) => l.data_ligacao && l.data_ligacao.slice(0, 7) === todayStrVal.slice(0, 7));
  const ligacoesMesCount = cohortMesLeads.length;
  const agendadosMesCount = cohortMesLeads.filter((l) => !!l.agendamento_at).length;
  const vendidosMesCount = cohortMesLeads.filter((l) => l.status === "vendido").length;
  const pctLigacaoAgendamento = ligacoesMesCount > 0 ? (agendadosMesCount / ligacoesMesCount) * 100 : 0;
  const pctAgendamentoVenda = agendadosMesCount > 0 ? (vendidosMesCount / agendadosMesCount) * 100 : 0;
  const pctLigacaoVenda = ligacoesMesCount > 0 ? (vendidosMesCount / ligacoesMesCount) * 100 : 0;

  const agendaDoDia = leads
    .filter((l) => l.agendamento_at && l.agendamento_at.slice(0, 10) === viewDate)
    .sort((a, b) => (a.agendamento_at < b.agendamento_at ? -1 : 1));

  const listaFiltrada = leads.filter((l) => {
    if (filtroDataIniLead && (!l.data_ligacao || l.data_ligacao < filtroDataIniLead)) return false;
    if (filtroDataFimLead && (!l.data_ligacao || l.data_ligacao > filtroDataFimLead)) return false;
    if (!filtroStatusesLead[l.status]) return false;
    if (filtroCategoriaLead && l.categoria_produto_id !== filtroCategoriaLead) return false;
    if (buscaLead.trim()) {
      const q = buscaLead.trim().toLowerCase();
      if (!(l.nome_completo || "").toLowerCase().includes(q) && !(l.telefone || "").includes(q)) return false;
    }
    return true;
  });

  const filtroLeadAtivo = !!(filtroDataIniLead || filtroDataFimLead || filtroCategoriaLead || buscaLead.trim() || LEAD_STATUS_OPTIONS.some((s) => !!filtroStatusesLead[s.key] !== !!defaultLeadStatusesOn()[s.key]));
  const filtroLeadPendente =
    draftDataIniLead !== filtroDataIniLead ||
    draftDataFimLead !== filtroDataFimLead ||
    draftCategoriaLead !== filtroCategoriaLead ||
    draftBuscaLead !== buscaLead ||
    LEAD_STATUS_OPTIONS.some((s) => !!draftStatusesLead[s.key] !== !!filtroStatusesLead[s.key]);

  function toggleDraftStatusLead(key) {
    setDraftStatusesLead((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function aplicarFiltroLeads(e) {
    if (e) e.preventDefault();
    setFiltroDataIniLead(draftDataIniLead);
    setFiltroDataFimLead(draftDataFimLead);
    setFiltroCategoriaLead(draftCategoriaLead);
    setFiltroStatusesLead(draftStatusesLead);
    setBuscaLead(draftBuscaLead);
  }

  function limparFiltroLeads() {
    const def = defaultLeadStatusesOn();
    setDraftDataIniLead(""); setDraftDataFimLead(""); setDraftCategoriaLead(""); setDraftBuscaLead(""); setDraftStatusesLead(def);
    setFiltroDataIniLead(""); setFiltroDataFimLead(""); setFiltroCategoriaLead(""); setBuscaLead(""); setFiltroStatusesLead(def);
  }

  const leadsByDay = {};
  leads.forEach((l) => {
    if (!l.agendamento_at) return;
    const day = l.agendamento_at.slice(0, 10);
    if (!day.startsWith(calMonth.slice(0, 7))) return;
    (leadsByDay[day] = leadsByDay[day] || []).push(l);
  });
  const calWeeks = buildCalendarGrid(calMonth);

  // ---- derivados de tarefas ----
  const todayTasksList = tasks.filter((t) => isTaskDueOn(t, todayStrVal));
  const viewTasksList = tasks.filter((t) => isTaskDueOn(t, taskViewDate || todayStrVal));
  // leads cadastrados no dia (fuso SP) — mesma régua do banco (sync_leads_dia_completion).
  const leadsCriadosNoDia = (d) => leads.filter((l) => l.created_at && todayStr(new Date(l.created_at)) === d).length;
  const leadsDiaTaskHoje = tasks.find((t) => t.task_type === "leads_dia" && t.once_date === todayStrVal) || null;
  // contagem real de ligações do dia visualizado — usada só pra mostrar o progresso das tarefas
  // tipo 'contatos' (X/meta); o `completed` de verdade já vem calculado pelo banco em
  // taskDayCompletions, esse número aqui é só informativo.
  const contactsCountForViewDate = leads.filter((l) => l.data_ligacao === (taskViewDate || todayStrVal)).length;

  return (
    <div className="space-y-6">
      {/* 2026-12: faixa única de "ver como", na paleta (antes verde-água/dourada). Some quando o
          Master já mostra a faixa dele por cima (hideViewBanner) — não empilha duas faixas. */}
      {viewedByManager && !hideViewBanner && (
        <div className="flex items-center justify-between gap-3 flex-wrap p-3 rounded-xl bg-gold/10 border border-gold/30">
          <span className="text-xs font-semibold text-navy flex items-center gap-1.5">
            <Eye size={14} className="text-goldtext" /> Visualizando como {profile.full_name} — mesma tela que ele(a) vê ao entrar
          </span>
          {onBack && (
            <button onClick={onBack} className="btn-outline !py-1.5 !text-xs whitespace-nowrap flex items-center gap-1">
              <ArrowLeft size={13} /> Voltar
            </button>
          )}
        </div>
      )}

      {prizeCelebrations.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <Confetti />
          <div className="card max-w-sm w-full text-center animate-bounce-in border-purple/30">
            <div className="flex justify-center mb-3 animate-wiggle">
              <Gift size={56} className="text-pink" />
            </div>
            <h2 className="text-xl font-extrabold gradient-text">Parabéns, {profile.full_name.split(" ")[0]}!</h2>
            <p className="text-sm text-muted mt-2 flex items-center justify-center gap-1.5 flex-wrap">
              Você ganhou uma premiação de <span className="font-bold text-navy">{formatBRL(Number(prizeCelebrations[0].amount))}</span>!
              {prizeCelebrations[0].description && <> {prizeCelebrations[0].description}</>}
              <PartyPopper size={15} className="text-orange" />
            </p>
            <button className="btn-hype mt-5 w-full" onClick={() => dismissPrizeCelebration(prizeCelebrations[0].id)}>
              {prizeCelebrations.length > 1 ? "Bora pra próxima!" : "Show de bola!"}
            </button>
          </div>
        </div>
      )}

      {prizeCelebrations.length === 0 && showCongrats && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <Confetti />
          <div className="card max-w-sm w-full text-center animate-bounce-in border-purple/30">
            <div className="flex justify-center mb-3 animate-wiggle">
              <PartyPopper size={56} className="text-pink" />
            </div>
            <h2 className="text-xl font-extrabold gradient-text">Parabéns, {profile.full_name.split(" ")[0]}!</h2>
            <p className="text-sm text-muted mt-2">Você concluiu 100% das suas tarefas de hoje.</p>
            <button className="btn-hype mt-5 w-full" onClick={() => setShowCongrats(false)}>Show de bola!</button>
          </div>
        </div>
      )}

      {prizeCelebrations.length === 0 && !showCongrats && storeGoalCelebrations.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <Confetti />
          <div className="card max-w-sm w-full text-center animate-bounce-in border-purple/30">
            <div className="flex justify-center mb-3 animate-wiggle">
              <Trophy size={56} className="text-pink" />
            </div>
            <h2 className="text-xl font-extrabold gradient-text">Parabéns, {profile.full_name.split(" ")[0]}!</h2>
            <p className="text-sm text-muted mt-2 flex items-center justify-center gap-1.5 flex-wrap">
              A loja bateu a <span className="font-bold text-navy">{storeGoalCelebrations[0].name}</span> de {monthLabel(storeGoalCelebrations[0].month)}! <PartyPopper size={15} className="text-orange" />
            </p>
            {storeGoalCelebrations[0].non_monetary_prize && (
              <p className="text-xs font-bold text-navy bg-pink/10 rounded-lg py-2 px-3 mt-3 flex items-center justify-center gap-1.5">
                <PartyPopper size={13} /> Prêmio extra: {storeGoalCelebrations[0].non_monetary_prize}
              </p>
            )}
            <button className="btn-hype mt-5 w-full" onClick={() => setStoreGoalCelebrations((q) => q.slice(1))}>
              {storeGoalCelebrations.length > 1 ? "Bora pra próxima!" : "Show de bola!"}
            </button>
          </div>
        </div>
      )}

      {prizeCelebrations.length === 0 && !showCongrats && storeGoalCelebrations.length === 0 && closingWinners.length > 0 && (
        <MonthClosingCongratsModal
          winner={closingWinners[0]}
          role="colaborador"
          firstName={profile.full_name.split(" ")[0]}
          monthLabelText={closingTargetMonthLabel()}
          onClose={async () => {
            await markClosingWinnerSeen(closingWinners[0].id);
            setClosingWinners((q) => q.slice(1));
          }}
        />
      )}

      {resolveModal && resolveModal.type !== "vendido" && resolveModal.type !== "em_negociacao" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <div className="card max-w-sm w-full animate-bounce-in border-gold/30">
            <h2 className="text-lg font-extrabold text-navy flex items-center gap-2">
              {resolveModal.type === "perdido" ? <XCircle className="text-danger" size={20} />
                : resolveModal.type === "sem_contato" ? <PhoneOff className="text-muted" size={20} />
                : <Clock className="text-warn" size={20} />}
              Marcar como {STATUS_META[resolveModal.type].label.toLowerCase()}
            </h2>
            <p className="text-xs text-muted mt-1">{resolveModal.lead.nome_completo}</p>
            {resolveModal.type === "perdido" && resolveModal.lead.status === "novo" && (
              <div className="mt-4 rounded-xl bg-paper border border-line p-3">
                <p className="text-xs font-bold text-navy mb-2">Conseguiu falar com o cliente?</p>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-xs text-navy cursor-pointer">
                    <input type="radio" name="colabContatoFeito" checked={!resolveContatoFeito} onChange={() => setResolveContatoFeito(false)} />
                    Não, nunca consegui contato
                  </label>
                  <label className="flex items-center gap-2 text-xs text-navy cursor-pointer">
                    <input type="radio" name="colabContatoFeito" checked={resolveContatoFeito} onChange={() => setResolveContatoFeito(true)} />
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
              <button className="btn-outline flex-1" onClick={() => setResolveModal(null)}>Cancelar</button>
              <button className="btn flex-1" disabled={resolveSaving} onClick={confirmResolve}>{resolveSaving ? "Salvando…" : "Confirmar"}</button>
            </div>
          </div>
        </div>
      )}

      {resolveModal && resolveModal.type === "em_negociacao" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <div className="card max-w-sm w-full animate-bounce-in border-teal/30">
            <h2 className="text-lg font-extrabold text-navy flex items-center gap-2"><Handshake className="text-teal" size={20} /> Marcar como em negociação</h2>
            <p className="text-xs text-muted mt-1">{resolveModal.lead.nome_completo}</p>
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
              <button className="btn-outline flex-1" onClick={() => setResolveModal(null)}>Cancelar</button>
              <button className="btn flex-1" disabled={resolveSaving} onClick={confirmResolve}>{resolveSaving ? "Salvando…" : "Confirmar"}</button>
            </div>
          </div>
        </div>
      )}

      {resolveModal && resolveModal.type === "vendido" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <div className="card max-w-sm w-full max-h-[85vh] overflow-y-auto animate-bounce-in border-success/30">
            <h2 className="text-lg font-extrabold text-navy flex items-center gap-2"><CheckCircle2 className="text-success" size={20} /> Marcar como vendido</h2>
            <p className="text-xs text-muted mt-1">{resolveModal.lead.nome_completo}</p>
            <p className="text-[11px] text-orange mt-2">A venda fica aguardando confirmação do Administrativo da loja antes de contar pra sua meta e comissão.</p>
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
                <textarea className="input" rows={2} value={resolveObs} onChange={(e) => setResolveObs(e.target.value)} />
              </div>
            </div>
            {resolveError && <p className="text-xs font-bold text-danger mt-3">{resolveError}</p>}
            <div className="flex gap-2 mt-5">
              <button className="btn-outline flex-1" onClick={() => setResolveModal(null)}>Cancelar</button>
              <button className="btn flex-1" disabled={resolveSaving} onClick={confirmResolve}>{resolveSaving ? "Enviando…" : "Enviar pra confirmação"}</button>
            </div>
          </div>
        </div>
      )}

      {naoCompLead && (
        <NaoCompareceuModal
          lead={naoCompLead}
          onClose={() => setNaoCompLead(null)}
          onDone={async () => {
            setNaoCompLead(null);
            notifySaved("Lead marcado como não compareceu.");
            await loadCrm(profile.id, profile.empresa_id, profile.loja_id);
          }}
        />
      )}

      {agendarModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <div className="card max-w-sm w-full animate-bounce-in border-blue/30">
            <h2 className="text-lg font-extrabold text-navy flex items-center gap-2"><CalendarPlus className="text-blue" size={20} /> Agendar</h2>
            <p className="text-xs text-muted mt-1">{agendarModal.nome_completo}</p>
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
              <button className="btn-outline flex-1" onClick={() => setAgendarModal(null)}>Cancelar</button>
              <button className="btn flex-1" disabled={agendarSaving || !agendarData || !agendarHora || !agendarTipo} onClick={confirmAgendar}>{agendarSaving ? "Salvando…" : "Confirmar"}</button>
            </div>
          </div>
        </div>
      )}

      {editModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <div className="card max-w-sm w-full max-h-[85vh] overflow-y-auto animate-bounce-in border-gold/30">
            <h2 className="text-lg font-extrabold text-navy flex items-center gap-2"><Edit3 className="text-gold" size={20} /> Editar cadastro</h2>
            <div className="mt-4 space-y-3">
              <div>
                <label className="label">Nome completo</label>
                <input className="input" value={editNome} onChange={(e) => setEditNome(e.target.value)} maxLength={60} />
              </div>
              <div>
                <label className="label">Telefone</label>
                <PhoneInput value={editTelefone} onChange={setEditTelefone} />
              </div>
              <div>
                <label className="label">Endereço</label>
                <input className="input" value={editEndereco} onChange={(e) => setEditEndereco(e.target.value)} maxLength={120} />
              </div>
              <div>
                <label className="label">E-mail</label>
                <input type="email" className="input" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
              </div>
              <div>
                <label className="label">Data da ligação</label>
                <input type="date" className="input date-input" value={editDataLigacao} max={todayStrVal} onChange={(e) => setEditDataLigacao(e.target.value)} />
              </div>
              <div>
                <label className="label">Observações</label>
                <textarea className="input" rows={2} value={editObs} onChange={(e) => setEditObs(e.target.value)} />
              </div>
            </div>
            {editMsg && <p className="text-xs text-danger mt-2">{editMsg}</p>}
            <div className="flex gap-2 mt-5">
              <button className="btn-outline flex-1" onClick={() => setEditModal(null)}>Cancelar</button>
              <button className="btn flex-1" disabled={editSaving} onClick={saveEdit}>{editSaving ? "Salvando…" : "Salvar"}</button>
            </div>
          </div>
        </div>
      )}

      {tab === "atividades" && (
        <div className="space-y-6">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-navy flex items-center gap-2">
              <greet.Icon size={22} className="text-orange" /> {greet.word}, {profile.full_name.split(" ")[0]}!
            </h1>
          </div>

          <div
            className="hero-card reveal-up"
          >
            <div className="flex items-center gap-4">
            <div className="min-w-0 flex-1">
            <div className="relative flex items-center gap-2 mb-3">
              <Target size={16} className="text-goldlight" />
              <span className="text-xs font-semibold text-white/70">{activePacing === "dia" ? "Falta pra bater a meta" : PACING_HERO_LABEL[activePacing]}</span>
            </div>
            <AutoFitText className="relative text-4xl sm:text-5xl font-extrabold text-white leading-tight">{formatBRL(heroTarget)}</AutoFitText>
            <p className="relative text-xs font-semibold text-white/60 mt-1">
              {goals.length === 0
                ? "nenhuma meta cadastrada ainda"
                : activePacing === "dia"
                ? "meta do mês em jogo"
                : `meta do mês em jogo · restam ${periodsLeft} ${PACING_UNIT[activePacing]}${periodsLeft !== 1 ? "s" : ""}`}
            </p>
            {/* 2026-09-04 (pedido do Felipe): "vendido no mês" ganhou mais destaque — continua
                secundário ao número principal (falta pra bater a meta, mantido de propósito pelo
                efeito de urgência), mas deixou de ser texto minúsculo cinza. */}
            <div className="relative flex items-baseline gap-1.5 mt-2">
              <AutoFitText className="text-lg sm:text-xl font-extrabold text-goldlight">{formatBRL(vendasMes)}</AutoFitText>
              <span className="text-[11px] font-semibold text-white/60">vendido no mês</span>
            </div>
            </div>
            <GoalRing sold={vendasMes} tiers={goals.map(({ allocation }) => allocation.amount)} />
            </div>

            <div className="relative grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-3 gap-y-5 mt-6 pt-5 border-t border-white/10">
              <div className="min-w-0">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-white">{leadsToday.length}</AutoFitText>
                <p className="text-[11px] font-semibold text-white/60 mt-0.5 flex items-center gap-1"><Phone size={11} className="shrink-0" /> Ligações hoje</p>
              </div>
              <div className="min-w-0">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-white">{agendamentosHojeCount}</AutoFitText>
                <p className="text-[11px] font-semibold text-white/60 mt-0.5 flex items-center gap-1"><CalendarClock size={11} className="shrink-0" /> Reuniões hoje</p>
              </div>
              <div className="min-w-0">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-white">{abertosCount}</AutoFitText>
                <p className="text-[11px] font-semibold text-white/60 mt-0.5 flex items-center gap-1"><ListTodo size={11} className="shrink-0" /> Em aberto</p>
              </div>
              <div className="min-w-0">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-white">{formatBRL(vendasMes)}</AutoFitText>
                <p className="text-[11px] font-semibold text-white/60 mt-0.5 flex items-center gap-1"><Coins size={11} className="shrink-0" /> Vendido no mês</p>
              </div>
              <div className="min-w-0">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-white">{formatBRL(commissionSoFar)}</AutoFitText>
                <p className="text-[11px] font-semibold text-white/60 mt-0.5 flex items-center gap-1"><Coins size={11} className="shrink-0" /> Comissão até agora</p>
                {goals.length > 0 && (
                  <p className="text-[10px] text-white/45 mt-0.5">{activeCommissionPct}% · {activeTierLabel}</p>
                )}
              </div>
              <div className="min-w-0">
                <AutoFitText className="text-lg sm:text-xl font-extrabold text-white">{formatBRL(prizesSoFar)}</AutoFitText>
                <p className="text-[11px] font-semibold text-white/60 mt-0.5 flex items-center gap-1"><Gift size={11} className="shrink-0" /> Premiações</p>
              </div>
            </div>
          </div>

          {extraPrizeGoal && (
            <div className="rounded-xl py-2.5 px-4 bg-pink/10 flex items-center gap-2 reveal-up">
              <PartyPopper size={16} className="text-pink shrink-0" />
              <p className="text-xs font-bold text-navy">Prêmio extra ativo {prizeWindowLabel(extraPrizeGoal.prize_period_type)}: {extraPrizeGoal.non_monetary_prize} — vale se a loja bater a {extraPrizeGoal.name}</p>
            </div>
          )}

          {/* 2026-12-06 (pedido do Felipe): meta de leads do dia — só aparece com a meta ligada na
              loja (gerente) e enquanto o colaborador ainda não informou a de hoje. */}
          {leadsDiaAtivo && !leadsDiaTaskHoje && !viewedByManager && (
            <form onSubmit={declararLeadsDia} className="rounded-3xl border-2 border-gold/60 bg-navyfixed text-white p-4 reveal-up">
              <p className="text-sm font-extrabold flex items-center gap-2"><Target size={18} className="text-goldlight" /> Quantos leads novos você tem pra hoje?</p>
              <p className="text-xs text-white/70 mt-1">Vira uma tarefa de hoje com barra de progresso — conta todo lead que você cadastrar, agendado ou não.</p>
              <div className="flex gap-2 mt-3">
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={1000}
                  aria-label="Quantidade de leads novos pra hoje"
                  className="input !w-24 text-center font-extrabold !text-navy"
                  value={leadsDiaInput}
                  onChange={(e) => setLeadsDiaInput(e.target.value)}
                  placeholder="20"
                  required
                />
                <button type="submit" className="btn flex-1" disabled={leadsDiaSaving || !leadsDiaInput}>{leadsDiaSaving ? "Salvando…" : "Definir meta de hoje"}</button>
              </div>
              {leadsDiaError && <p className="text-xs font-bold text-danger mt-2">{leadsDiaError}</p>}
            </form>
          )}
          {/* no "ver como" o gestor não responde pelo colaborador — só vê que está pendente */}
          {leadsDiaAtivo && !leadsDiaTaskHoje && viewedByManager && (
            <div className="rounded-2xl border border-gold/40 bg-goldsoft px-4 py-3 flex items-center gap-2 reveal-up">
              <Target size={16} className="text-goldtext shrink-0" />
              <p className="text-xs font-bold text-navy">Meta de leads do dia ligada — aguardando o colaborador informar quantos leads novos tem pra hoje.</p>
            </div>
          )}

          {/* Tarefas — 2026-12-06 (pedido do Felipe): subiu pra logo abaixo do herocard.
              2026-07-20: virou parte do dashboard de Início (antes era uma aba
              separada "Tarefas"). Mesmo padrão visual/posição de lib/ColaboradorView.js
              (vestuário), que também mostra o checklist como último card do Início, sem aba
              própria. */}
          <div className="card">
            <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
              <p className="label mb-0 flex items-center gap-1.5"><CheckSquare size={14} /> Tarefas {taskViewDate === todayStrVal ? "de hoje" : ""}</p>
              <div className="flex items-center gap-3">
                <DateNav date={taskViewDate || todayStrVal} onChange={setTaskViewDate} maxDate={todayStrVal} />
                {viewTasksList.length > 0 && (
                  <span className="text-xs text-muted">{viewTasksList.filter((t) => taskDayCompletions[t.id]?.completed).length}/{viewTasksList.length}</span>
                )}
              </div>
            </div>
            {viewTasksList.length === 0 && <p className="text-sm text-muted">Nenhuma tarefa valendo nesse dia.</p>}
            {taskViewDate !== todayStrVal && <p className="text-[11px] text-muted mb-2">Visualização de um dia anterior — só é possível marcar tarefas no dia de hoje.</p>}
            <ul className="divide-y divide-line">
              {viewTasksList.map((t) => {
                const done = !!taskDayCompletions[t.id]?.completed;
                const editable = taskViewDate === todayStrVal;
                const isContatos = t.task_type === "contatos";
                if (t.task_type === "leads_dia") {
                  const feitos = leadsCriadosNoDia(taskViewDate || todayStrVal);
                  const meta = Number(t.contacts_target) || 0;
                  const pct = meta > 0 ? Math.min(100, (feitos / meta) * 100) : 0;
                  const podeMarcar = editable && viewedByManager;
                  return (
                    <li className="py-3" key={t.id}>
                      <div className={`rounded-2xl border p-3 ${done ? "border-success/30 bg-success/5" : "border-gold/30 bg-gold/5"}`}>
                        <div className="flex items-center gap-3">
                          {podeMarcar ? (
                            <button
                              type="button"
                              onClick={() => toggleTask(t.id)}
                              title={done ? "Desmarcar" : "Dar check manual"}
                              aria-label={done ? "Desmarcar tarefa" : "Dar check manual"}
                              className={`w-7 h-7 rounded-xl border-2 flex items-center justify-center shrink-0 transition-all font-bold text-white ${done ? "border-transparent animate-bounce-in" : "border-line bg-surface hover:border-gold"}`}
                              style={done ? { background: "linear-gradient(135deg, #84cc16, #0d9488)" } : undefined}
                            >
                              {done && <Check size={16} strokeWidth={3} />}
                            </button>
                          ) : (
                            <span
                              title="Marcado automaticamente ao bater a meta"
                              className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 font-bold text-white ${done ? "animate-bounce-in" : "bg-gold/15 text-goldtext"}`}
                              style={done ? { background: "linear-gradient(135deg, #84cc16, #0d9488)" } : undefined}
                            >
                              {done ? <Check size={16} strokeWidth={3} /> : <Target size={14} />}
                            </span>
                          )}
                          <span className="flex-1 min-w-0 text-sm font-bold text-navy">{t.title}</span>
                          <span className="text-sm font-extrabold text-navy tabular-nums">{feitos}<span className="text-muted font-semibold">/{meta}</span></span>
                        </div>
                        <div className="mt-2 h-2 rounded-full bg-line overflow-hidden">
                          <div className={`h-full rounded-full transition-all ${done ? "bg-success" : "bg-gold"}`} style={{ width: `${pct}%` }} />
                        </div>
                        <p className="text-[11px] text-muted mt-1.5">
                          {feitos >= meta ? "Meta do dia batida" : `Faltam ${meta - feitos} lead${meta - feitos === 1 ? "" : "s"}`}
                          {done && feitos < meta ? " · check manual do gestor" : ""}
                          {feitos > meta && <span className="text-success font-bold"> · {feitos - meta} além da meta</span>}
                          {" · conta todo lead cadastrado no dia"}
                        </p>
                      </div>
                    </li>
                  );
                }
                return (
                  <li className="flex items-center gap-3 py-3" key={t.id}>
                    {isContatos ? (
                      <span
                        title="Marcado automaticamente pelo sistema"
                        className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 font-bold text-white ${done ? "animate-bounce-in" : "bg-blue/15 text-blue"}`}
                        style={done ? { background: "linear-gradient(135deg, #84cc16, #0d9488)" } : undefined}
                      >
                        {done ? <Check size={16} strokeWidth={3} /> : <PhoneCall size={14} />}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => editable && toggleTask(t.id)}
                        disabled={!editable}
                        className={`w-7 h-7 rounded-xl border-2 flex items-center justify-center shrink-0 transition-all font-bold text-white ${
                          done ? "border-transparent animate-bounce-in" : "border-line bg-surface hover:border-gold"
                        } ${!editable ? "pointer-events-none opacity-80" : ""}`}
                        style={done ? { background: "linear-gradient(135deg, #84cc16, #0d9488)" } : undefined}
                      >
                        {done && <Check size={16} strokeWidth={3} />}
                      </button>
                    )}
                    <span className={`text-sm font-medium ${done ? "line-through text-muted" : "text-navy"}`}>
                      {t.title}
                      {isContatos && (
                        <span className="text-[11px] text-muted font-normal"> · {contactsCountForViewDate}/{t.contacts_target} contatos</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="card animate-pop border-teal/20">
              <p className="label flex items-center gap-1.5"><Target size={14} /> Minha meta de vendas</p>
              <p className="text-xs font-semibold text-navy mt-1">Meta: {formatBRL(metaAtual)}</p>
              <ProgressBar pct={metaAtual > 0 ? Math.min(100, (vendasMes / metaAtual) * 100) : 0} />
              <p className="text-xs text-muted mt-2">Vendido: {formatBRL(vendasMes)}</p>
            </div>
            <div className="card animate-pop border-orange/20">
              <p className="label flex items-center gap-1.5"><Trophy size={14} /> Meta geral da loja</p>
              <p className="text-xs font-semibold text-navy mt-1">Meta: {formatBRL(metaLojaGeral)}</p>
              <ProgressBar pct={metaLojaGeral > 0 ? Math.min(100, (storeSoldLoja / metaLojaGeral) * 100) : 0} />
              <p className="text-xs text-muted mt-2">Vendido: {formatBRL(storeSoldLoja)}</p>
            </div>
          </div>

          {/* 2026-07-27 (pedido do Felipe): Agenda precisa ser o primeiro dashboard da tela —
              antes de "Minha conversão" e do formulário de cadastrar ligação. */}
          <div className="card">
            <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
              <p className="label mb-0 flex items-center gap-1.5"><CalendarClock size={14} /> Agenda {viewDate === todayStrVal ? "de hoje" : ""}</p>
              <DateNav date={viewDate} onChange={setViewDate} />
            </div>
            {agendaDoDia.length === 0 ? (
              <p className="text-sm text-muted">Nenhum agendamento nesse dia.</p>
            ) : (
              <ul className="divide-y divide-line">
                {agendaDoDia.map((l) => <LeadRow key={l.id} lead={l} onAgendar={openAgendar} onResolve={openResolve} onEdit={openEdit} onNaoCompareceu={setNaoCompLead} />)}
              </ul>
            )}
          </div>

          <div className="card animate-pop border-gold/20">
            <p className="label mb-3 flex items-center gap-1.5"><TrendingUp size={14} /> Minha conversão — {todayStrVal.slice(0, 7)}</p>
            {ligacoesMesCount === 0 ? (
              <p className="text-sm text-muted">Nenhuma ligação registrada nesse mês ainda.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl bg-paper border border-line p-3 min-w-0">
                  <AutoFitText className="text-2xl font-extrabold text-navy">{formatPct(pctLigacaoAgendamento)}</AutoFitText>
                  <p className="text-[11px] text-muted mt-0.5">Ligação → Agendamento</p>
                  <p className="text-[10px] text-muted/80 mt-0.5">{agendadosMesCount} de {ligacoesMesCount} ligações</p>
                </div>
                <div className="rounded-2xl bg-paper border border-line p-3 min-w-0">
                  <AutoFitText className="text-2xl font-extrabold text-navy">{formatPct(pctAgendamentoVenda)}</AutoFitText>
                  <p className="text-[11px] text-muted mt-0.5">Agendamento → Venda</p>
                  <p className="text-[10px] text-muted/80 mt-0.5">{vendidosMesCount} de {agendadosMesCount} agendados</p>
                </div>
                <div className="rounded-2xl bg-gold/5 border border-gold/20 p-3 min-w-0">
                  <AutoFitText className="text-2xl font-extrabold text-gold">{formatPct(pctLigacaoVenda)}</AutoFitText>
                  <p className="text-[11px] text-muted mt-0.5">Funil completo</p>
                  <p className="text-[10px] text-muted/80 mt-0.5">{vendidosMesCount} de {ligacoesMesCount} ligações</p>
                </div>
              </div>
            )}
          </div>

          <div className="card">
            <button type="button" onClick={() => setFormOpen((v) => !v)} className="w-full flex items-center justify-between gap-2">
              <p className="label mb-0 flex items-center gap-1.5"><PhoneCall size={14} /> Cadastrar lead</p>
              {formOpen ? <ChevronUp size={15} className="text-muted" /> : <ChevronDown size={15} className="text-muted" />}
            </button>
            {formOpen && (
              <form onSubmit={submitLead} className="grid sm:grid-cols-2 gap-3 mt-3">
                <div>
                  <label className="label">Nome completo</label>
                  <input className="input" value={fNome} onChange={(e) => setFNome(e.target.value)} maxLength={60} required />
                </div>
                <div>
                  <label className="label">Telefone</label>
                  <PhoneInput value={fTelefone} onChange={setFTelefone} required />
                </div>
                <div>
                  <label className="label">Endereço</label>
                  <input className="input" value={fEndereco} onChange={(e) => setFEndereco(e.target.value)} maxLength={120} />
                </div>
                <div>
                  <label className="label">E-mail</label>
                  <input type="email" className="input" value={fEmail} onChange={(e) => setFEmail(e.target.value)} />
                </div>
                <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="label">Data da ligação</label>
                    <input type="date" className="input date-input" value={fDataLigacao} max={todayStrVal} onChange={(e) => setFDataLigacao(e.target.value)} required />
                  </div>
                  <div>
                    <label className="label">Agendar — data</label>
                    <ClearableDateInput value={fAgendaData} onChange={(v) => { setFAgendaData(v); if (!v) setFAgendaHora(""); }} />
                  </div>
                  <div>
                    <label className="label">Hora</label>
                    <input type="time" className="input date-input" value={fAgendaHora} onChange={(e) => setFAgendaHora(e.target.value)} />
                  </div>
                </div>
                {fAgendaData && (
                  <div className="sm:col-span-2"><ReuniaoTipoPicker value={fAgendaTipo} onChange={setFAgendaTipo} /></div>
                )}
                {listas.some((x) => x.active) && (
                  <div>
                    <label className="label">Lista</label>
                    <ListaPicker empresaId={profile.empresa_id} listas={listas} value={fListaId} onChange={setFListaId} />
                  </div>
                )}
                <div className="sm:col-span-2">
                  <label className="label">Feedback (opcional)</label>
                  <textarea className="input" rows={2} value={fFeedback} onChange={(e) => setFFeedback(e.target.value)} />
                </div>
                <div className="sm:col-span-2">
                  <button className="btn" type="submit" disabled={saving}>{saving ? "Salvando…" : "Registrar lead"}</button>
                </div>
                {formMsg && <p className="sm:col-span-2 text-xs text-muted">{formMsg}</p>}
              </form>
            )}
          </div>

          <div className="card">
            <button type="button" onClick={() => setFiltrosLeadOpen((v) => !v)} className="w-full flex items-center justify-between gap-2">
              <p className="label mb-0 flex items-center gap-1.5">
                <Filter size={14} /> Filtros{filtroLeadAtivo && <span className="badge bg-gold/15 text-gold !text-[10px]">ativo</span>}
              </p>
              {filtrosLeadOpen ? <ChevronUp size={15} className="text-muted" /> : <ChevronDown size={15} className="text-muted" />}
            </button>
            {filtrosLeadOpen && (
              <form onSubmit={aplicarFiltroLeads} className="mt-3 space-y-3">
                <div>
                  <label className="label">Buscar por nome ou telefone</label>
                  <div className="relative">
                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                    <input className="input !pl-10" placeholder="ex: Carlos, (11) 9…" value={draftBuscaLead} onChange={(e) => setDraftBuscaLead(e.target.value)} />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="label">De</label>
                    <input type="date" className="input date-input" value={draftDataIniLead} onChange={(e) => setDraftDataIniLead(e.target.value)} max={draftDataFimLead || undefined} />
                  </div>
                  <div>
                    <label className="label">Até</label>
                    <input type="date" className="input date-input" value={draftDataFimLead} onChange={(e) => setDraftDataFimLead(e.target.value)} min={draftDataIniLead || undefined} />
                  </div>
                </div>
                <p className="text-[11px] text-muted">Filtro por data da ligação. Deixe em branco pra não filtrar por período.</p>

                <div>
                  <label className="label">Categoria do produto</label>
                  <SelectField className="w-full" value={draftCategoriaLead} onChange={(e) => setDraftCategoriaLead(e.target.value)}>
                    <option value="">Todas</option>
                    {produtoCategorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </SelectField>
                  <p className="text-[11px] text-muted mt-1">Só leads vendidos têm categoria — filtrar por categoria deixa de fora quem ainda não fechou venda.</p>
                </div>

                <div>
                  <p className="label mb-2">Status</p>
                  <div className="grid grid-cols-2 gap-2">
                    {LEAD_STATUS_OPTIONS.map((s) => (
                      <label key={s.key} className="flex items-center gap-2 text-sm cursor-pointer">
                        <input type="checkbox" checked={!!draftStatusesLead[s.key]} onChange={() => toggleDraftStatusLead(s.key)} />
                        {s.label}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-1 flex-wrap">
                  <button type="submit" className="btn !py-1.5 !text-xs whitespace-nowrap">Aplicar filtros</button>
                  {(filtroLeadAtivo || filtroLeadPendente) && (
                    <button type="button" onClick={limparFiltroLeads} className="text-[11px] font-bold uppercase tracking-wider text-muted hover:text-gold">
                      Limpar filtros
                    </button>
                  )}
                  {filtroLeadPendente && <span className="text-[11px] text-warn">alterações pendentes — clique em Aplicar</span>}
                </div>
              </form>
            )}
          </div>

          <div className="card-dark">
            <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
              <p className="label-dark mb-0 flex items-center gap-1.5"><ListTodo size={14} className="text-goldlight" /> Minhas ligações{filtroLeadAtivo ? " (filtrado)" : ""}</p>
              <p className="text-[11px] text-white/40">{listaFiltrada.length} lead(s)</p>
            </div>
            {listaFiltrada.length === 0 ? (
              <p className="text-sm text-white/50">Nenhuma ligação encontrada com esse filtro.</p>
            ) : (
              <ul>
                {listaFiltrada.map((l) => <LeadRowDark key={l.id} lead={l} onAgendar={openAgendar} onEdit={openEdit} />)}
              </ul>
            )}
          </div>

        </div>
      )}

      {/* 2026-08-08 (pedido do Felipe): aba Pipeline, só desktop (hideOnMobile em
          app/colaborador/page.js/AppShell.js) — mesmo quadro dos gestores, só que só com os
          próprios leads (employeeIds=[profile.id]), sem coluna "Responsável" (já é sempre ele). */}
      {tab === "pipeline" && (
        <div className="space-y-4">
          <h1 className="text-xl sm:text-2xl font-extrabold text-navy flex items-center gap-2">
            <PhoneCall size={22} className="text-blue" /> Pipeline
          </h1>
          <Pipeline
            employeeIds={[profile.id]}
            employees={[{ id: profile.id, full_name: profile.full_name, active: profile.active }]}
            empresaId={profile.empresa_id}
            canManage
            showResponsavel={false}
          />
        </div>
      )}

      {/* 2026-08-12 (pedido do Felipe): "Leads" generalizada pra todos os papéis — aqui reaproveita
          o MESMO LeadsTab de ConsorcioDashboard.js (import nomeado, não duplicado), passando
          employees=[o próprio perfil]. Com só 1 colaborador no escopo, todo o UI de seleção/
          transferência em lote fica escondido sozinho (gate `multiEmp` dentro do componente) — sobra
          só a listagem dos próprios leads + o cadastro rápido de cliente novo (sempre entra em
          'novo'), que aqui é adicional ao "Cadastrar ligação" já existente na aba Início (não foi
          removido nem alterado — os dois convivem, pedido foi só "todos os usuários com a aba"). */}
      {tab === "leads" && (
        <div className="space-y-4">
          <h1 className="text-xl sm:text-2xl font-extrabold text-navy flex items-center gap-2">
            <Users size={22} className="text-blue" /> Leads
          </h1>
          <LeadsTab
            employees={[{ id: profile.id, full_name: profile.full_name, active: profile.active }]}
            lojaId={profile.loja_id}
            empresaId={profile.empresa_id}
            viewerId={profile.id}
            canManage
          />
        </div>
      )}

      {tab === "calendario" && (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-extrabold text-navy capitalize flex items-center gap-2">
              <CalendarDays size={22} className="text-blue" /> {capitalize(monthLabel(calMonth))}
            </h1>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn-outline !py-1.5 !text-xs whitespace-nowrap"
                onClick={() => { setCalMonth(firstDayOfMonth(todayStrVal)); setCalSelectedDay(todayStrVal); }}
              >
                Hoje
              </button>
              <MonthNav month={calMonth} onChange={setCalMonth} />
            </div>
          </div>

          <div className="card">
            <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center mb-1">
              {["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => (
                <div key={i} className="text-[10px] sm:text-xs font-bold text-muted uppercase py-1">{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {calWeeks.flat().map((dateStr, idx) => {
                if (!dateStr) return <div key={idx} />;
                const dayLeads = leadsByDay[dateStr] || [];
                const isToday = dateStr === todayStrVal;
                const isSelected = dateStr === calSelectedDay;
                const dayNum = Number(dateStr.slice(-2));
                const visible = dayLeads.slice(0, 2);
                const extra = dayLeads.length - visible.length;
                return (
                  <button
                    type="button"
                    key={dateStr}
                    onClick={() => setCalSelectedDay(dateStr)}
                    className={`min-h-[64px] sm:min-h-[80px] rounded-xl p-1 sm:p-1.5 text-left border-2 transition-all overflow-hidden ${
                      isSelected ? "border-gold bg-gold/5" : "border-transparent hover:border-line"
                    }`}
                  >
                    <span
                      className={`inline-flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded-full text-[11px] sm:text-xs font-bold ${
                        isToday ? "bg-pink text-white" : "text-navy"
                      }`}
                    >
                      {dayNum}
                    </span>
                    <div className="mt-1 space-y-0.5">
                      {visible.map((l) => (
                        <div key={l.id} className={`text-[9px] sm:text-[10px] font-semibold truncate px-1 py-0.5 rounded ${STATUS_META[l.status]?.chipClass || ""}`}>
                          {l.nome_completo}
                        </div>
                      ))}
                      {extra > 0 && <div className="text-[9px] sm:text-[10px] text-muted px-1">+{extra}</div>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {calSelectedDay && (
            <div className="card">
              <div className="flex items-center justify-between mb-3">
                <p className="label mb-0">{fmtLongDate(calSelectedDay)}</p>
                <button type="button" onClick={() => setCalSelectedDay(null)} className="text-muted hover:text-navy" aria-label="Fechar">
                  <X size={16} />
                </button>
              </div>
              {(leadsByDay[calSelectedDay] || []).length === 0 ? (
                <p className="text-sm text-muted">Nada agendado nesse dia.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {(leadsByDay[calSelectedDay] || []).map((l) => <LeadRow key={l.id} lead={l} onAgendar={openAgendar} onResolve={openResolve} onEdit={openEdit} onNaoCompareceu={setNaoCompLead} />)}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

    </div>
  );
}
