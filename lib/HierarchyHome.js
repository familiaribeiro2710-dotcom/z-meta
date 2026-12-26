"use client";
import usePersistentState, { readPersisted } from "./usePersistentState";
import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Loader2,
  Store,
  Rocket,
  CalendarClock,
  ListTodo,
  Gift,
  Home,
  Wallet,
  Trophy,
  DollarSign,
  Medal,
  TrendingUp,
  Award,
  Target,
  ShieldCheck,
  Plus,
  X,
  Eye,
  ArrowLeftRight,
  Crown,
  Power,
  ChevronUp,
  ChevronDown,
  PhoneCall,
  PartyPopper,
  CalendarDays,
  Coins,
  Edit3,
  ChevronLeft,
  ChevronRight,
  Search,
  Users,
  Phone,
  Globe,
  Kanban,
  FileDown,
  RefreshCw,
} from "lucide-react";
import { supabase } from "./supabaseClient";
import { fetchAllRows } from "./fetchAllRows";
import { CurrencyInput, PhoneInput } from "./MaskedInputs";
import AppShell from "./AppShell";
import ChangePassword from "./ChangePassword";
import EmpresaDashboard, { EMPRESA_TABS, GESTAO_TABS } from "./EmpresaDashboard";
import ColaboradorView from "./ColaboradorView";
import GerenteView from "./GerenteView";
import ConsorcioDashboard, { CONSORCIO_TABS } from "./ConsorcioDashboard";
import { GERENTE_TABS as GERENTE_TABS_CONSORCIO } from "./GerenteViewConsorcio";
import ColaboradorViewConsorcio from "./ColaboradorViewConsorcio";
import GerenteViewConsorcio from "./GerenteViewConsorcio";
import { isCrmCategoria } from "./categoria";
import ProgressBar from "./ProgressBar";
import MonthNav from "./MonthNav";
import SelectField from "./SelectField";
import AutoFitText from "./AutoFitText";
import TierBar from "./TierBar";
import GoalRing from "./GoalRing";
import HeroNoGoals from "./HeroNoGoals";
import NextDaysGoals, { useTierPick, TierPicker } from "./NextDaysGoals";
import SalesRanking from "./SalesRanking";
import Avatar from "./Avatar";
import CountUp from "./CountUp";
import MonthClosingAskModal from "./MonthClosingAskModal";
import MonthClosingButton from "./MonthClosingButton";
import { needsClosingAsk, closingTargetMonth, closingTargetMonthLabel } from "./monthClosing";
import ConfirmModal from "./ConfirmModal";
import PendingActivitiesModal from "./PendingActivitiesModal";
import ReportOptionsModal from "./ReportOptionsModal";
import { buildMonthlyReportData, downloadMonthlyReportPdf } from "./monthlyReport";
import { calcIndividualPct, formatBRL, formatPct, currentGoalTarget } from "./scoring";
import { greeting, todayStr, firstDayOfMonth, nextMonth, remainingDaysInMonth, monthLabel, isTaskDueOn, daysElapsedInMonth } from "./date";
import { useSavedNotice } from "./SavedNotice";
import { useWeekdayWeights, weightedPeriodShare } from "./weekdayWeights";

const ROLE_LABEL = { socio: "Sócio", supervisor: "Supervisor" };

const BASE_TABS = [
  { key: "atividades", label: "Início", Icon: Home },
  { key: "metas", label: "Metas", Icon: Wallet },
  { key: "rankings", label: "Rankings", Icon: Trophy },
  { key: "faturamento", label: "Faturamento", Icon: DollarSign },
];

// colaborador de consórcio tem outro conjunto de abas (sem Metas, com Calendário) — mesmo padrão de
// app/admin/page.js (TABS_CONSORCIO_COLAB), não exportado de app/colaborador/page.js.
// 2026-07-20: "Tarefas" deixou de ser aba própria — o checklist virou card do dashboard de
// Início (ver lib/ColaboradorViewConsorcio.js) — removida daqui também (regra de ouro de UI:
// telas compartilhadas/impersonadas têm que ficar idênticas à tela "de verdade").
// 2026-08-08: "Pipeline" — precisa ficar em TODA lista de abas de colaborador consórcio (essa
// aqui, a de app/colaborador/page.js e a de app/admin/page.js/TABS_CONSORCIO_COLAB), senão some
// especificamente em "ver como colaborador" (bug real: só tinha sido adicionada na lista de
// app/colaborador/page.js, faltando aqui e no admin).
// 2026-08-12: "Leads" entrou aqui também (generalização pra todos os papéis, ver LeadsTab em
// ConsorcioDashboard.js) — mesma régua do Pipeline logo acima: sem ela, a aba some especificamente
// em "ver como colaborador".
const TABS_CONSORCIO_COLAB = [
  { key: "atividades", label: "Início", Icon: Home },
  { key: "pipeline", label: "Pipeline", Icon: Kanban, hideOnMobile: true },
  { key: "leads", label: "Leads", Icon: Users },
  { key: "calendario", label: "Calendário", Icon: CalendarDays },
];

function redirectFor(role) {
  if (role === "master_admin") return "/admin";
  if (role === "gerente") return "/gerente";
  if (role === "socio") return "/socio";
  if (role === "supervisor") return "/supervisor";
  if (role === "administrativo") return "/administrativo";
  return "/colaborador";
}

// impersonate/viewerProfile/onExitImpersonation: usado quando o Master Admin quer "ver como" um
// sócio ou supervisor específico (mesmo padrão de ColaboradorView/GerenteView, só que aqui a página
// inteira é o "view as", já que sócio/supervisor não tem uma tela própria separada).
export default function HierarchyHome({ role, impersonate, viewerProfile, onExitImpersonation }) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState(null);
  const [lojas, setLojas] = useState([]); // {loja_id, loja_name, permission}
  // 2026-12-06: aba/sub-aba/loja persistem ao recarregar (lib/usePersistentState.js).
  const navKey = `hh:${role}:${impersonate?.id || "self"}`;
  const [selectedLojaId, setSelectedLojaId] = usePersistentState(`${navKey}:loja`, "");
  // categoria é da EMPRESA, não da loja — todas as lojas de um sócio/supervisor compartilham a
  // mesma, então basta um fetch por sessão (não por loja selecionada).
  const [categoriaSlug, setCategoriaSlug] = useState("vestuario");
  const [tab, setTab] = usePersistentState(`${navKey}:tab`, "atividades");
  // sub-aba ativa dentro de <EmpresaDashboard> (placar/colaboradores/tarefas/advertencias/
  // premiacoes) — precisa estar aqui pra decidir se os cards de apoio (Metas da loja, Ranking de
  // vendas, Ranking de lojas) devem aparecer: eles só fazem sentido junto do Placar, não devem
  // "vazar" pras outras sub-abas (Colaboradores/Tarefas/Advertências/Premiações).
  const [atSub, setAtSub] = usePersistentState(`${navKey}:atSub`, "placar");
  const [selectedMonth, setSelectedMonth] = useState(firstDayOfMonth(todayStr()));
  const [showClosingAsk, setShowClosingAsk] = useState(false);
  const didInit = useRef(false);

  const [viewingEmployee, setViewingEmployee] = useState(null);
  const [viewingGerente, setViewingGerente] = useState(null);

  const [hero, setHero] = useState({
    metaLoja: 0,
    soldLoja: 0,
    pendingToday: 0,
    commissionSoFar: 0,
    prizesSoFar: 0,
    commissionPct: 0,
    commissionTierLabel: "não atingimento",
    barPct: 0,
    leaderName: null,
  });

  const [goalsList, setGoalsList] = useState([]);
  const [activeGoal, setActiveGoal] = useState(null);
  const [storeRanking, setStoreRanking] = useState([]);
  // 2026-08-31, pedido do Felipe: clicar no número de "Atividades pendentes" do herocard abre a
  // lista de verdade (PendingActivitiesModal), com opção de já marcar como feita ali mesmo —
  // escopada à loja selecionada (storeRanking em vestuário, consorcioLojaEmps em consórcio).
  const [pendingModalOpen, setPendingModalOpen] = useState(false);
  // 2026-08-31, pedido do Felipe: botão de baixar o relatório mensal (faturamento/comissão/
  // premiações) em PDF, direto do herocard — mockup aprovado antes de implementar
  // (MOCKUP_RELATORIO_MENSAL_PDF.html). 2026-08-31: antes de gerar, um modal (ReportOptionsModal)
  // deixa escolher quais seções entram no arquivo.
  const [reportLoading, setReportLoading] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);

  // herocard simplificado pra lojas de CONSÓRCIO — só o essencial de "Início" pra não deixar a
  // tela vazia. Rankings/Faturamento cross-loja (loadRankingsConsorcio/loadFaturamentoConsorcio,
  // ver abaixo) já foram portados pra consórcio desde 2026-07-20 — não mostram mais aviso "em breve".
  const [heroConsorcio, setHeroConsorcio] = useState({
    ligacoesHoje: 0, agendamentosHoje: 0, pendingToday: 0, soldLoja: 0, metaLoja: 0, leaderName: null,
    ligacoesMes: 0, agendadosMes: 0, vendidosMesCohort: 0, pctLigacaoAgendamento: 0, pctAgendamentoVenda: 0, pctLigacaoVenda: 0,
    nonMonetaryPrize: null,
  });

  // "Agenda de hoje" da loja de CONSÓRCIO selecionada — mesmo card que o gerente já tem (equipe
  // inteira), aqui agregado pra loja toda (todos os colaboradores/equipes), com filtro por
  // colaborador. Alimentado dentro de loadHeroConsorcio, reaproveitando a mesma query de
  // crm_leads (sem round-trip extra).
  const [todayMeetingsConsorcio, setTodayMeetingsConsorcio] = useState([]);
  const [consorcioLojaEmps, setConsorcioLojaEmps] = useState([]);
  const [agendaFiltroEmpConsorcio, setAgendaFiltroEmpConsorcio] = useState("todos");

  const [rankings, setRankings] = useState({ sellers: [], prizes: [], bars: [], commissions: [] });
  const [rankingsLoading, setRankingsLoading] = useState(false);

  const [faturamento, setFaturamento] = useState({ total: 0, byLoja: [] });
  const [faturamentoLoading, setFaturamentoLoading] = useState(false);

  const greet = greeting();
  const today = todayStr();
  const month = selectedMonth || firstDayOfMonth(today);
  const isCurrentMonth = month === firstDayOfMonth(today);
  // meta da loja pelo peso do dia da semana — só vestuário (ver weekdayWeights.js)
  const weekdayWeights = useWeekdayWeights(isCrmCategoria(categoriaSlug) ? null : selectedLojaId, today);

  const selectedLoja = lojas.find((l) => l.loja_id === selectedLojaId);
  const canManageSelected = selectedLoja?.permission === "gerenciar";
  // só o sócio cadastra/gerencia supervisores — o supervisor não vê essa aba
  // 2026-07-21: essa aba agora também cadastra "administrativo" (exclusivo de consórcio) — o
  // rótulo muda pra não ficar enganoso pra quem tem empresa consórcio, mas a key/rota continua
  // "supervisores" de propósito (menos coisa pra migrar/quebrar em links já existentes).
  // Vendas — 2026-07-23, pedido do Felipe: sócio/supervisor precisam editar uma venda já
  // confirmada em qualquer loja que gerenciam (cross-loja, mesmo padrão de Rankings/Faturamento).
  // Aprovar/recusar continua exclusivo do administrativo. Só existe em consórcio (vestuário não
  // tem crm_leads).
  // Online — 2026-07-27, pedido do Felipe: módulo independente de vendas online, exclusivo de
  // vestuário (consórcio não tem, é conceito de loja física com metas/premiação por venda
  // avulsa). Entra logo depois de Metas, antes de Rankings/Faturamento.
  const tabs = [
    BASE_TABS[0],
    // 2026-10-12 redesign: Tarefas/Equipe como itens do menu (só vestuário — ver GESTAO_TABS)
    ...(!isCrmCategoria(categoriaSlug) ? GESTAO_TABS.filter((t) => t.key === "tarefas" || t.key === "equipe") : []),
    BASE_TABS[1],
    ...(!isCrmCategoria(categoriaSlug) ? [{ key: "online", label: "Online", Icon: Globe }] : []),
    // 2026-08-08 (pedido do Felipe): aba Pipeline, exclusiva de consórcio, escondida em telas
    // pequenas (hideOnMobile, ver AppShell.js) — mesmo componente/escopo (lojaId da loja
    // selecionada) do <ConsorcioDashboard tab="pipeline"> renderizado mais abaixo.
    // 2026-08-12 (pedido do Felipe): "Leads" generalizada pra sócio/supervisor — mesmo esquema
    // (lojaId da loja selecionada), cai no <ConsorcioDashboard tab="leads"> logo abaixo do Pipeline.
    ...(isCrmCategoria(categoriaSlug) ? [{ key: "pipeline", label: "Pipeline", Icon: Kanban, hideOnMobile: true }, { key: "leads", label: "Leads", Icon: Users }, { key: "remarketing", label: "Remarketing", Icon: RefreshCw }] : []),
    ...BASE_TABS.slice(2),
    ...(isCrmCategoria(categoriaSlug) ? [{ key: "vendas", label: "Vendas", Icon: Coins }] : []),
    ...(role === "socio" ? [{ key: "supervisores", label: isCrmCategoria(categoriaSlug) ? "Hierarquia" : "Supervisores", Icon: ShieldCheck }] : []),
  ];

  const loadLojas = useCallback(async (prof) => {
    // sócio enxerga automaticamente TODAS as lojas da própria empresa, com controle total —
    // não depende de loja_access (isso é exclusivo do supervisor, que só vê as lojas atribuídas).
    if (role === "socio") {
      const { data: lojaRows } = await supabase.from("lojas").select("id, name").eq("empresa_id", prof.empresa_id);
      const enriched = (lojaRows || []).map((l) => ({ loja_id: l.id, loja_name: l.name, permission: "gerenciar" }));
      enriched.sort((a, b) => a.loja_name.localeCompare(b.loja_name));
      setLojas(enriched);
      return enriched;
    }

    const { data: access } = await supabase.from("loja_access").select("loja_id, permission").eq("profile_id", prof.id);
    const lojaIds = (access || []).map((a) => a.loja_id);
    if (!lojaIds.length) { setLojas([]); return []; }
    const { data: lojaRows } = await supabase.from("lojas").select("id, name").in("id", lojaIds);
    const enriched = (lojaRows || []).map((l) => ({
      loja_id: l.id,
      loja_name: l.name,
      permission: (access || []).find((a) => a.loja_id === l.id)?.permission || "ver",
    }));
    enriched.sort((a, b) => a.loja_name.localeCompare(b.loja_name));
    setLojas(enriched);
    return enriched;
  }, [role]);

  // herocard do supervisor: agregado da LOJA TODA (todos os gerentes/equipes juntos), não só um time.
  // a barra de progresso aqui é vendido/meta (não média de barra individual).
  const loadHero = useCallback(async (lojaId, monthArg) => {
    if (!lojaId) {
      setHero({ metaLoja: 0, soldLoja: 0, pendingToday: 0, commissionSoFar: 0, prizesSoFar: 0, commissionPct: 0, commissionTierLabel: "não atingimento", barPct: 0 });
      setGoalsList([]);
      setActiveGoal(null);
      setStoreRanking([]);
      return;
    }
    // 2026-09-03: não filtra active=true aqui — soldLoja/ranking do mês não podem sumir com a
    // venda de quem foi desativado depois daquele mês. `pendingToday` (só relevante pra HOJE, não
    // pra mês fechado) usa `activeEmpIds` à parte, esse sim só time atual — não faz sentido contar
    // tarefa pendente hoje de quem já nem trabalha mais aqui.
    const { data: emps } = await supabase.from("profiles").select("id, full_name, avatar_url, active").eq("loja_id", lojaId).eq("role", "colaborador");
    const empIds = (emps || []).map((e) => e.id);
    const activeEmpIds = (emps || []).filter((e) => e.active).map((e) => e.id);

    const nextMonth = new Date(monthArg + "T00:00:00");
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    const nextMonthStr = nextMonth.toISOString().slice(0, 10);

    let pendingToday = 0;
    if (monthArg === firstDayOfMonth(todayStr()) && activeEmpIds.length) {
      const { data: activeTasks } = await supabase.from("tasks").select("id").in("employee_id", activeEmpIds).eq("active", true);
      const taskIds = (activeTasks || []).map((t) => t.id);
      if (taskIds.length) {
        const { data: todayRows } = await supabase.from("task_completions").select("task_id, completed").in("task_id", taskIds).eq("completion_date", todayStr());
        const doneTaskIds = new Set((todayRows || []).filter((r) => r.completed).map((r) => r.task_id));
        pendingToday = taskIds.filter((id) => !doneTaskIds.has(id)).length;
      }
    }

    const { data: goalRows } = await supabase
      .from("sales_goals")
      .select("id, name, store_total, commission_pct_gerente, non_monetary_prize, pacing")
      .eq("loja_id", lojaId)
      .eq("month", monthArg)
      .order("store_total", { ascending: true });

    let entryRows = [];
    if (empIds.length) {
      const { data } = await supabase
        .from("sales_entries")
        .select("employee_id, daily_amount")
        .in("employee_id", empIds)
        .gte("entry_date", monthArg)
        .lt("entry_date", nextMonthStr);
      entryRows = data || [];
    }
    const soldLoja = entryRows.reduce((s, e) => s + Number(e.daily_amount || 0), 0);

    // ranking de vendas de toda a loja (todos os colaboradores, de todas as equipes/gerentes) —
    // mesma agregação usada pro soldLoja acima, só reaproveitada por colaborador.
    const soldByEmp = {};
    entryRows.forEach((e) => { soldByEmp[e.employee_id] = (soldByEmp[e.employee_id] || 0) + Number(e.daily_amount || 0); });
    // ativo hoje OU vendeu algo no mês visualizado — senão todo ex-colaborador da loja (mesmo sem
    // nenhuma venda naquele mês) entraria no ranking com R$0.
    const ranking = (emps || [])
      .filter((emp) => emp.active || (soldByEmp[emp.id] || 0) > 0)
      .map((emp) => ({ id: emp.id, name: emp.full_name, avatar_url: emp.avatar_url, sold: soldByEmp[emp.id] || 0 }))
      .sort((a, b) => b.sold - a.sold);
    setStoreRanking(ranking);

    // metas são níveis (Meta, Super Meta, Hiper Meta…) — não somam. O alvo "em jogo" é sempre o
    // próximo nível ainda não batido; se todos já foram batidos, fica valendo o último deles.
    const metaLoja = currentGoalTarget((goalRows || []).map((g) => g.store_total), soldLoja);
    setGoalsList(goalRows || []);
    setActiveGoal((goalRows || []).find((g) => soldLoja < Number(g.store_total)) || (goalRows && goalRows.length ? goalRows[goalRows.length - 1] : null));

    const { data: commissionRow } = await supabase
      .from("commission_settings")
      .select("*")
      .eq("loja_id", lojaId)
      .eq("month", monthArg)
      .maybeSingle();

    let achievedTier = null;
    (goalRows || []).forEach((g) => {
      if (soldLoja >= Number(g.store_total || 0)) achievedTier = g;
    });
    const commissionPct = achievedTier
      ? Number(achievedTier.commission_pct_gerente) || 0
      : Number(commissionRow?.non_achievement_gerente_pct) || 0;
    const commissionTierLabel = achievedTier ? achievedTier.name : "não atingimento";
    const commissionSoFar = soldLoja * (commissionPct / 100);

    // 2026-08-31: por loja/mês (não por empIds) de propósito — assim inclui também premiações
    // avulsas (employee_id null, ex.: estoquista sem cadastro), que são despesa real da loja mas
    // não pertencem a nenhum colaborador cadastrado pra filtrar por id.
    let prizesSoFar = 0;
    {
      const { data: prizeRows } = await supabase.from("employee_prizes").select("amount").eq("loja_id", lojaId).eq("month", monthArg);
      prizesSoFar = (prizeRows || []).reduce((s, p) => s + Number(p.amount || 0), 0);
    }

    const barPct = metaLoja > 0 ? Math.min(100, (soldLoja / metaLoja) * 100) : 0;

    // líder de vendas da loja selecionada — mesmo dado do topo do "Ranking de vendas" (já
    // ordenado por sold desc), só reaproveitado aqui pro herocard, igual o gerente já tem.
    const leaderName = ranking.length && ranking[0].sold > 0 ? ranking[0].name : null;

    setHero({ metaLoja, soldLoja, pendingToday, commissionSoFar, prizesSoFar, commissionPct, commissionTierLabel, barPct, leaderName });
  }, []);

  // equivalente ao loadHero acima, só que pra loja de CONSÓRCIO — agregado da loja toda (todos os
  // colaboradores/equipes juntos), fonte crm_leads/consorcio_goals em vez de sales_entries/sales_goals.
  const loadHeroConsorcio = useCallback(async (lojaId, monthArg) => {
    if (!lojaId) {
      setHeroConsorcio({
        ligacoesHoje: 0, agendamentosHoje: 0, pendingToday: 0, soldLoja: 0, metaLoja: 0, leaderName: null,
        ligacoesMes: 0, agendadosMes: 0, vendidosMesCohort: 0, pctLigacaoAgendamento: 0, pctAgendamentoVenda: 0, pctLigacaoVenda: 0,
      });
      setTodayMeetingsConsorcio([]);
      setConsorcioLojaEmps([]);
      setAgendaFiltroEmpConsorcio("todos");
      return;
    }
    setAgendaFiltroEmpConsorcio("todos");
    // 2026-09-03: não filtra active=true aqui — soldLoja/conversão do mês não podem sumir com a
    // venda de quem foi desativado depois daquele mês. `pendingToday` usa `activeEmpIds` à parte.
    const { data: emps } = await supabase.from("profiles").select("id, full_name, active").eq("loja_id", lojaId).eq("role", "colaborador");
    const empIds = (emps || []).map((e) => e.id);
    const activeEmpIds = (emps || []).filter((e) => e.active).map((e) => e.id);
    setConsorcioLojaEmps(emps || []);

    let pendingToday = 0;
    if (monthArg === firstDayOfMonth(todayStr()) && activeEmpIds.length) {
      const { data: activeTasks } = await supabase.from("tasks").select("id").in("employee_id", activeEmpIds).eq("active", true);
      const taskIds = (activeTasks || []).map((t) => t.id);
      if (taskIds.length) {
        const { data: todayRows } = await supabase.from("task_completions").select("task_id, completed").in("task_id", taskIds).eq("completion_date", todayStr());
        const doneTaskIds = new Set((todayRows || []).filter((r) => r.completed).map((r) => r.task_id));
        pendingToday = taskIds.filter((id) => !doneTaskIds.has(id)).length;
      }
    }

    let ligacoesHoje = 0, agendamentosHoje = 0, soldLoja = 0, leaderName = null;
    let ligacoesMes = 0, agendadosMes = 0, vendidosMesCohort = 0, pctLigacaoAgendamento = 0, pctAgendamentoVenda = 0, pctLigacaoVenda = 0;
    if (empIds.length) {
      const { data: leadRows } = await fetchAllRows(() => supabase.from("crm_leads").select("id, employee_id, nome_completo, telefone, status, valor, data_ligacao, agendamento_at, vendido_at").in("employee_id", empIds));
      const todayNow = todayStr();
      const rows = leadRows || [];
      ligacoesHoje = rows.filter((l) => l.data_ligacao === todayNow).length;
      agendamentosHoje = rows.filter((l) => l.agendamento_at && l.agendamento_at.slice(0, 10) === todayNow).length;
      setTodayMeetingsConsorcio(rows.filter((l) => l.agendamento_at && l.agendamento_at.slice(0, 10) === todayNow));
      const vendidoRows = rows.filter((l) => l.status === "vendido" && l.vendido_at && l.vendido_at.slice(0, 7) === monthArg.slice(0, 7));
      soldLoja = vendidoRows.reduce((s, l) => s + Number(l.valor || 0), 0);
      const soldByEmp = {};
      vendidoRows.forEach((l) => { soldByEmp[l.employee_id] = (soldByEmp[l.employee_id] || 0) + Number(l.valor || 0); });
      let leaderSold = 0;
      (emps || []).forEach((emp) => {
        const sold = soldByEmp[emp.id] || 0;
        if (sold > leaderSold) { leaderSold = sold; leaderName = emp.full_name; }
      });

      // Conversão do mês — mesmo cohort (por data_ligacao) usado em ConsorcioDashboard.js e
      // GerenteViewConsorcio.js, aqui agregado pra loja inteira.
      const cohortRows = rows.filter((l) => l.data_ligacao && l.data_ligacao.slice(0, 7) === monthArg.slice(0, 7));
      ligacoesMes = cohortRows.length;
      agendadosMes = cohortRows.filter((l) => !!l.agendamento_at).length;
      vendidosMesCohort = cohortRows.filter((l) => l.status === "vendido").length;
      pctLigacaoAgendamento = ligacoesMes > 0 ? (agendadosMes / ligacoesMes) * 100 : 0;
      pctAgendamentoVenda = agendadosMes > 0 ? (vendidosMesCohort / agendadosMes) * 100 : 0;
      pctLigacaoVenda = ligacoesMes > 0 ? (vendidosMesCohort / ligacoesMes) * 100 : 0;
    }

    const { data: goalRows } = await supabase
      .from("consorcio_goals")
      .select("name, store_total, non_monetary_prize")
      .eq("loja_id", lojaId)
      .eq("month", monthArg);
    const metaLoja = currentGoalTarget((goalRows || []).map((g) => g.store_total), soldLoja);
    const activeGoalRow = (goalRows || []).find((g) => soldLoja < Number(g.store_total)) || (goalRows && goalRows.length ? goalRows[goalRows.length - 1] : null);

    setHeroConsorcio({
      ligacoesHoje, agendamentosHoje, pendingToday, soldLoja, metaLoja, leaderName,
      goalTotals: (goalRows || []).map((g) => Number(g.store_total)),
      goalRows: goalRows || [],
      ligacoesMes, agendadosMes, vendidosMesCohort, pctLigacaoAgendamento, pctAgendamentoVenda, pctLigacaoVenda,
      nonMonetaryPrize: activeGoalRow?.non_monetary_prize || null,
    });
  }, []);

  // rankings cruzando todas as lojas que essa pessoa acessa: top vendedor, mais premiado, melhor
  // barra individual (só colaboradores) e mais comissionado até agora.
  const loadRankings = useCallback(async (lojaIds, monthArg) => {
    if (!lojaIds.length) { setRankings({ sellers: [], prizes: [], bars: [], commissions: [] }); return; }
    setRankingsLoading(true);
    const nextMonth = new Date(monthArg + "T00:00:00");
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    const nextMonthStr = nextMonth.toISOString().slice(0, 10);

    // 2026-09-03: NÃO filtra mais por active=true aqui (bug real corrigido — rankings de um mês
    // fechado sumiam depois de uma desativação posterior). Cada lista abaixo (sellers/prizes/bars/
    // commissions) já só entra quem teve valor > 0 naquele mês, então quem está inativo e não tem
    // nada no mês visualizado continua de fora naturalmente, sem precisar do filtro por status atual.
    const { data: emps } = await supabase
      .from("profiles")
      .select("id, full_name, loja_id")
      .in("loja_id", lojaIds)
      .eq("role", "colaborador");
    const empIds = (emps || []).map((e) => e.id);
    const { data: lojaRows } = await supabase.from("lojas").select("id, name").in("id", lojaIds);
    const lojaNameById = {};
    (lojaRows || []).forEach((l) => { lojaNameById[l.id] = l.name; });

    if (!empIds.length) { setRankings({ sellers: [], prizes: [], bars: [], commissions: [] }); setRankingsLoading(false); return; }

    const [{ data: entryRows }, { data: prizeRows }, { data: settingsRows }, { data: taskRows }, { data: warnRows }, { data: goalRows }, { data: allocRows }, { data: commissionRows }] = await Promise.all([
      supabase.from("sales_entries").select("employee_id, daily_amount, loja_id").in("employee_id", empIds).gte("entry_date", monthArg).lt("entry_date", nextMonthStr),
      supabase.from("employee_prizes").select("employee_id, amount").in("employee_id", empIds).eq("month", monthArg),
      supabase.from("app_settings").select("loja_id, warning_penalty_points").in("loja_id", lojaIds),
      // só tarefas ATIVAS entram no cálculo da barra — uma tarefa excluída não pode inflar/desinflar
      // o "esperado" com completions históricas de quando ela existia.
      supabase.from("tasks").select("id, employee_id, recurrence_type, weekday, once_date, start_date").in("employee_id", empIds).eq("active", true),
      supabase.from("warnings").select("employee_id, loja_id").in("employee_id", empIds).gte("warning_date", monthArg).lt("warning_date", nextMonthStr),
      supabase.from("sales_goals").select("id, loja_id, store_total, commission_pct_colaborador").in("loja_id", lojaIds).eq("month", monthArg).order("store_total", { ascending: true }),
      supabase.from("sales_goal_allocations").select("goal_id, employee_id, amount").in("employee_id", empIds),
      supabase.from("commission_settings").select("loja_id, non_achievement_colaborador_pct").in("loja_id", lojaIds).eq("month", monthArg),
    ]);

    const penaltyByLoja = {};
    (settingsRows || []).forEach((s) => { penaltyByLoja[s.loja_id] = s.warning_penalty_points ?? 10; });
    const taskIds = (taskRows || []).map((t) => t.id);
    // "esperado" não vem de contar completions já existentes (semeadura preguiçosa faria um
    // colaborador sem checklist aberto ainda ficar de fora indevidamente) — vem dos dias em que
    // cada tarefa ativa realmente valia (isTaskDueOn), do início do mês até hoje (ou até o fim do
    // mês, se for mês fechado), só então cruzados com as completions que já existem.
    let completionMap = {};
    if (taskIds.length) {
      const { data: compRows } = await supabase
        .from("task_completions")
        .select("task_id, completed, completion_date")
        .in("task_id", taskIds)
        .gte("completion_date", monthArg)
        .lt("completion_date", nextMonthStr);
      (compRows || []).forEach((c) => { completionMap[`${c.task_id}|${c.completion_date}`] = c.completed; });
    }
    const daysRangeRankings = daysElapsedInMonth(monthArg);
    const nonAchByLoja = {};
    (commissionRows || []).forEach((c) => { nonAchByLoja[c.loja_id] = Number(c.non_achievement_colaborador_pct) || 0; });
    const goalsByLoja = {};
    (goalRows || []).forEach((g) => { (goalsByLoja[g.loja_id] ||= []).push(g); });

    const sellers = [];
    const prizesList = [];
    const bars = [];
    const commissions = [];

    (emps || []).forEach((emp) => {
      const sold = (entryRows || []).filter((e) => e.employee_id === emp.id).reduce((s, e) => s + Number(e.daily_amount || 0), 0);
      const prizeTotal = (prizeRows || []).filter((p) => p.employee_id === emp.id).reduce((s, p) => s + Number(p.amount || 0), 0);
      const myTasks = (taskRows || []).filter((t) => t.employee_id === emp.id);
      let expected = 0, completed = 0;
      myTasks.forEach((t) => {
        daysRangeRankings.forEach((ds) => {
          if (!isTaskDueOn(t, ds)) return;
          expected++;
          if (completionMap[`${t.id}|${ds}`]) completed++;
        });
      });
      const wCount = (warnRows || []).filter((w) => w.employee_id === emp.id).length;
      const penalty = penaltyByLoja[emp.loja_id] ?? 10;
      const pct = calcIndividualPct({ completed, expected, warningsCount: wCount, penaltyPerWarning: penalty });

      const myGoals = (goalsByLoja[emp.loja_id] || []);
      const myAllocs = (allocRows || []).filter((a) => a.employee_id === emp.id);
      let achievedTier = null;
      myGoals.forEach((g) => {
        const alloc = myAllocs.find((a) => a.goal_id === g.id);
        if (alloc && sold >= Number(alloc.amount || 0)) achievedTier = g;
      });
      const commPct = achievedTier ? Number(achievedTier.commission_pct_colaborador) || 0 : (nonAchByLoja[emp.loja_id] || 0);
      const commission = sold * (commPct / 100);

      const lojaName = lojaNameById[emp.loja_id] || "—";
      if (sold > 0) sellers.push({ id: emp.id, name: emp.full_name, lojaName, value: sold });
      if (prizeTotal > 0) prizesList.push({ id: emp.id, name: emp.full_name, lojaName, value: prizeTotal });
      if (expected > 0) bars.push({ id: emp.id, name: emp.full_name, lojaName, value: pct });
      if (commission > 0) commissions.push({ id: emp.id, name: emp.full_name, lojaName, value: commission });
    });

    sellers.sort((a, b) => b.value - a.value);
    prizesList.sort((a, b) => b.value - a.value);
    bars.sort((a, b) => b.value - a.value);
    commissions.sort((a, b) => b.value - a.value);

    setRankings({ sellers: sellers.slice(0, 10), prizes: prizesList.slice(0, 10), bars: bars.slice(0, 10), commissions: commissions.slice(0, 10) });
    setRankingsLoading(false);
  }, []);

  const loadFaturamento = useCallback(async (lojaIds, monthArg) => {
    if (!lojaIds.length) { setFaturamento({ total: 0, byLoja: [] }); return; }
    setFaturamentoLoading(true);
    const nextMonth = new Date(monthArg + "T00:00:00");
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    const nextMonthStr = nextMonth.toISOString().slice(0, 10);

    const { data: lojaRows } = await supabase.from("lojas").select("id, name").in("id", lojaIds);
    const { data: entryRows } = await supabase
      .from("sales_entries")
      .select("loja_id, daily_amount")
      .in("loja_id", lojaIds)
      .gte("entry_date", monthArg)
      .lt("entry_date", nextMonthStr);

    const byLoja = (lojaRows || [])
      .map((l) => ({
        loja_id: l.id,
        loja_name: l.name,
        total: (entryRows || []).filter((e) => e.loja_id === l.id).reduce((s, e) => s + Number(e.daily_amount || 0), 0),
      }))
      .sort((a, b) => b.total - a.total);
    const total = byLoja.reduce((s, l) => s + l.total, 0);
    setFaturamento({ total, byLoja });
    setFaturamentoLoading(false);
  }, []);

  // 2026-07-20: Rankings pro segmento CONSÓRCIO — mesma saída de loadRankings (sellers/prizes/
  // bars/commissions), trocando só a fonte de venda pra crm_leads (status='vendido', cohort por
  // vendido_at) e as metas em camada pra consorcio_goals/consorcio_goal_allocations/
  // consorcio_commission_settings. Tarefas/advertências são tabelas agnósticas de categoria —
  // o cálculo da barra (bars) é idêntico ao de vestuário, reaproveitado sem mudança.
  const loadRankingsConsorcio = useCallback(async (lojaIds, monthArg) => {
    if (!lojaIds.length) { setRankings({ sellers: [], prizes: [], bars: [], commissions: [] }); return; }
    setRankingsLoading(true);
    const nextMonth = new Date(monthArg + "T00:00:00");
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    const nextMonthStr = nextMonth.toISOString().slice(0, 10);

    // 2026-09-03: mesmo ajuste de loadRankings acima — não filtra active=true aqui, cada lista já
    // só entra quem teve valor > 0 no mês visualizado.
    const { data: emps } = await supabase
      .from("profiles")
      .select("id, full_name, loja_id")
      .in("loja_id", lojaIds)
      .eq("role", "colaborador");
    const empIds = (emps || []).map((e) => e.id);
    const { data: lojaRows } = await supabase.from("lojas").select("id, name").in("id", lojaIds);
    const lojaNameById = {};
    (lojaRows || []).forEach((l) => { lojaNameById[l.id] = l.name; });

    if (!empIds.length) { setRankings({ sellers: [], prizes: [], bars: [], commissions: [] }); setRankingsLoading(false); return; }

    const [{ data: leadRows }, { data: prizeRows }, { data: settingsRows }, { data: taskRows }, { data: warnRows }, { data: goalRows }, { data: allocRows }, { data: commissionRows }] = await Promise.all([
      fetchAllRows(() => supabase.from("crm_leads").select("employee_id, loja_id, status, valor, vendido_at").in("employee_id", empIds)),
      supabase.from("employee_prizes").select("employee_id, amount").in("employee_id", empIds).eq("month", monthArg),
      supabase.from("app_settings").select("loja_id, warning_penalty_points").in("loja_id", lojaIds),
      supabase.from("tasks").select("id, employee_id, recurrence_type, weekday, once_date, start_date").in("employee_id", empIds).eq("active", true),
      supabase.from("warnings").select("employee_id, loja_id").in("employee_id", empIds).gte("warning_date", monthArg).lt("warning_date", nextMonthStr),
      supabase.from("consorcio_goals").select("id, loja_id, store_total, commission_pct_colaborador").in("loja_id", lojaIds).eq("month", monthArg).order("store_total", { ascending: true }),
      supabase.from("consorcio_goal_allocations").select("goal_id, employee_id, amount").in("employee_id", empIds),
      supabase.from("consorcio_commission_settings").select("loja_id, non_achievement_colaborador_pct").in("loja_id", lojaIds).eq("month", monthArg),
    ]);

    const vendidoRows = (leadRows || []).filter((l) => l.status === "vendido" && l.vendido_at && l.vendido_at.slice(0, 7) === monthArg.slice(0, 7));

    const penaltyByLoja = {};
    (settingsRows || []).forEach((s) => { penaltyByLoja[s.loja_id] = s.warning_penalty_points ?? 10; });
    const taskIds = (taskRows || []).map((t) => t.id);
    let completionMap = {};
    if (taskIds.length) {
      const { data: compRows } = await supabase
        .from("task_completions")
        .select("task_id, completed, completion_date")
        .in("task_id", taskIds)
        .gte("completion_date", monthArg)
        .lt("completion_date", nextMonthStr);
      (compRows || []).forEach((c) => { completionMap[`${c.task_id}|${c.completion_date}`] = c.completed; });
    }
    const daysRangeRankings = daysElapsedInMonth(monthArg);
    const nonAchByLoja = {};
    (commissionRows || []).forEach((c) => { nonAchByLoja[c.loja_id] = Number(c.non_achievement_colaborador_pct) || 0; });
    const goalsByLoja = {};
    (goalRows || []).forEach((g) => { (goalsByLoja[g.loja_id] ||= []).push(g); });

    const sellers = [];
    const prizesList = [];
    const bars = [];
    const commissions = [];

    (emps || []).forEach((emp) => {
      const sold = vendidoRows.filter((l) => l.employee_id === emp.id).reduce((s, l) => s + Number(l.valor || 0), 0);
      const prizeTotal = (prizeRows || []).filter((p) => p.employee_id === emp.id).reduce((s, p) => s + Number(p.amount || 0), 0);
      const myTasks = (taskRows || []).filter((t) => t.employee_id === emp.id);
      let expected = 0, completed = 0;
      myTasks.forEach((t) => {
        daysRangeRankings.forEach((ds) => {
          if (!isTaskDueOn(t, ds)) return;
          expected++;
          if (completionMap[`${t.id}|${ds}`]) completed++;
        });
      });
      const wCount = (warnRows || []).filter((w) => w.employee_id === emp.id).length;
      const penalty = penaltyByLoja[emp.loja_id] ?? 10;
      const pct = calcIndividualPct({ completed, expected, warningsCount: wCount, penaltyPerWarning: penalty });

      const myGoals = (goalsByLoja[emp.loja_id] || []);
      const myAllocs = (allocRows || []).filter((a) => a.employee_id === emp.id);
      let achievedTier = null;
      myGoals.forEach((g) => {
        const alloc = myAllocs.find((a) => a.goal_id === g.id);
        if (alloc && sold >= Number(alloc.amount || 0)) achievedTier = g;
      });
      const commPct = achievedTier ? Number(achievedTier.commission_pct_colaborador) || 0 : (nonAchByLoja[emp.loja_id] || 0);
      const commission = sold * (commPct / 100);

      const lojaName = lojaNameById[emp.loja_id] || "—";
      if (sold > 0) sellers.push({ id: emp.id, name: emp.full_name, lojaName, value: sold });
      if (prizeTotal > 0) prizesList.push({ id: emp.id, name: emp.full_name, lojaName, value: prizeTotal });
      if (expected > 0) bars.push({ id: emp.id, name: emp.full_name, lojaName, value: pct });
      if (commission > 0) commissions.push({ id: emp.id, name: emp.full_name, lojaName, value: commission });
    });

    sellers.sort((a, b) => b.value - a.value);
    prizesList.sort((a, b) => b.value - a.value);
    bars.sort((a, b) => b.value - a.value);
    commissions.sort((a, b) => b.value - a.value);

    setRankings({ sellers: sellers.slice(0, 10), prizes: prizesList.slice(0, 10), bars: bars.slice(0, 10), commissions: commissions.slice(0, 10) });
    setRankingsLoading(false);
  }, []);

  // Faturamento consolidado pra CONSÓRCIO — mesma saída de loadFaturamento (total + byLoja),
  // fonte crm_leads (vendido no mês, status='vendido') em vez de sales_entries.
  const loadFaturamentoConsorcio = useCallback(async (lojaIds, monthArg) => {
    if (!lojaIds.length) { setFaturamento({ total: 0, byLoja: [] }); return; }
    setFaturamentoLoading(true);

    const { data: lojaRows } = await supabase.from("lojas").select("id, name").in("id", lojaIds);
    const { data: leadRows } = await fetchAllRows(() => supabase
      .from("crm_leads")
      .select("loja_id, status, valor, vendido_at")
      .in("loja_id", lojaIds));
    const vendidoRows = (leadRows || []).filter((l) => l.status === "vendido" && l.vendido_at && l.vendido_at.slice(0, 7) === monthArg.slice(0, 7));

    const byLoja = (lojaRows || [])
      .map((l) => ({
        loja_id: l.id,
        loja_name: l.name,
        total: vendidoRows.filter((e) => e.loja_id === l.id).reduce((s, e) => s + Number(e.valor || 0), 0),
      }))
      .sort((a, b) => b.total - a.total);
    const total = byLoja.reduce((s, l) => s + l.total, 0);
    setFaturamento({ total, byLoja });
    setFaturamentoLoading(false);
  }, []);

  // categoria é da EMPRESA — mesmo padrão de app/colaborador/page.js e app/gerente/page.js.
  async function resolveCategoriaSlug(empresaId) {
    if (!empresaId) return "vestuario";
    const { data: empresaRow } = await supabase.from("empresas").select("categoria_id").eq("id", empresaId).single();
    if (!empresaRow?.categoria_id) return "vestuario";
    const { data: categoriaRow } = await supabase.from("categorias_empresa").select("slug").eq("id", empresaRow.categoria_id).single();
    return categoriaRow?.slug || "vestuario";
  }

  useEffect(() => {
    let active = true;
    (async () => {
      // Master Admin "vendo como" esse sócio/supervisor — pula sessão/redirect e usa o perfil já carregado.
      if (impersonate) {
        if (!active) return;
        setProfile(impersonate);
        const slug = await resolveCategoriaSlug(impersonate.empresa_id);
        if (!active) return;
        setCategoriaSlug(slug);
        const enriched = await loadLojas(impersonate);
        const lojaIds = enriched.map((l) => l.loja_id);
        const initialMonth = firstDayOfMonth(todayStr());
        const savedLoja = readPersisted(`${navKey}:loja`, "");
        const initialLoja = enriched.some((l) => l.loja_id === savedLoja) ? savedLoja : enriched[0]?.loja_id || "";
        setSelectedLojaId(initialLoja);
        if (isCrmCategoria(slug)) {
          await Promise.all([
            loadHeroConsorcio(initialLoja, initialMonth),
            loadRankingsConsorcio(lojaIds, initialMonth),
            loadFaturamentoConsorcio(lojaIds, initialMonth),
          ]);
        } else {
          await Promise.all([
            loadHero(initialLoja, initialMonth),
            loadRankings(lojaIds, initialMonth),
            loadFaturamento(lojaIds, initialMonth),
          ]);
        }
        didInit.current = true;
        setLoading(false);
        return;
      }
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { router.replace("/login"); return; }
      const { data: prof } = await supabase.from("profiles").select("*").eq("id", session.user.id).single();
      if (!prof || prof.role !== role) { router.replace(redirectFor(prof?.role)); return; }
      if (!active) return;
      setProfile(prof);
      // Carrega categoria/lojas/hero SEMPRE, independente de must_change_password.
      // Bug real corrigido aqui (2026-07-20): esse efeito de mount só roda uma vez; antes,
      // o carregamento inteiro ficava atrás de `if (!prof.must_change_password)`. No primeiro
      // login (toda conta nova de sócio/supervisor nasce com must_change_password=true), o
      // usuário caía na tela de trocar senha SEM nunca ter chamado loadLojas — e o
      // ChangePassword.onDone só troca a flag em memória (setProfile), não remonta o
      // componente nem reroda este efeito. Resultado: `lojas` ficava `[]` pra sempre, e a
      // pessoa via "Nenhuma loja atribuída" mesmo tendo loja_access de verdade no banco.
      // Mesmo padrão de app/colaborador/page.js e app/gerente/page.js, que sempre carregam a
      // categoria da empresa antes de decidir o que renderizar, independente da senha.
      const slug = await resolveCategoriaSlug(prof.empresa_id);
      if (!active) return;
      setCategoriaSlug(slug);
      const enriched = await loadLojas(prof);
      const lojaIds = enriched.map((l) => l.loja_id);
      const initialMonth = firstDayOfMonth(todayStr());
      const savedLoja = readPersisted(`${navKey}:loja`, "");
      const initialLoja = enriched.some((l) => l.loja_id === savedLoja) ? savedLoja : enriched[0]?.loja_id || "";
      setSelectedLojaId(initialLoja);
      if (isCrmCategoria(slug)) {
        await Promise.all([
          loadHeroConsorcio(initialLoja, initialMonth),
          loadRankingsConsorcio(lojaIds, initialMonth),
          loadFaturamentoConsorcio(lojaIds, initialMonth),
        ]);
      } else {
        await Promise.all([
          loadHero(initialLoja, initialMonth),
          loadRankings(lojaIds, initialMonth),
          loadFaturamento(lojaIds, initialMonth),
        ]);
      }
      didInit.current = true;
      setLoading(false);
    })();
    return () => { active = false; };
  }, [router, role, loadLojas, loadHero, loadHeroConsorcio, loadRankings, loadFaturamento, loadRankingsConsorcio, loadFaturamentoConsorcio, impersonate]);

  // troca de loja ou de mês: recarrega o herocard (rankings/faturamento só dependem do mês)
  useEffect(() => {
    if (!didInit.current) return;
    if (isCrmCategoria(categoriaSlug)) {
      loadHeroConsorcio(selectedLojaId, month);
    } else {
      loadHero(selectedLojaId, month);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLojaId, month, categoriaSlug]);

  useEffect(() => {
    if (!didInit.current) return;
    const lojaIds = lojas.map((l) => l.loja_id);
    if (isCrmCategoria(categoriaSlug)) {
      loadRankingsConsorcio(lojaIds, month);
      loadFaturamentoConsorcio(lojaIds, month);
    } else {
      loadRankings(lojaIds, month);
      loadFaturamento(lojaIds, month);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, categoriaSlug]);

  // Ritual de fechamento de mês — só pro supervisor de verdade, na própria sessão dele (nunca
  // via "ver como" do master admin, onde auth.uid() continua sendo o master e a RPC falharia
  // por não ser supervisor). Reavalia toda vez que a aba Início é reaberta, porque o componente
  // não desmonta ao trocar de aba — mesmo padrão de GerenteView.js.
  useEffect(() => {
    if (tab !== "atividades" || impersonate || role !== "supervisor" || !profile) return;
    let active = true;
    (async () => {
      const needsAsk = await needsClosingAsk(profile.id);
      if (active) setShowClosingAsk(needsAsk);
    })();
    return () => { active = false; };
  }, [tab, profile, impersonate, role]);

  async function refreshLoja() {
    if (isCrmCategoria(categoriaSlug)) {
      await loadHeroConsorcio(selectedLojaId, month);
    } else {
      await loadHero(selectedLojaId, month);
    }
  }

  // 2026-12-26: camada escolhida pra meta diária (ver lib/NextDaysGoals.js) — hook antes dos returns antecipados.
  const tierPick = useTierPick(goalsList.map((g) => ({ name: g.name, total: Number(g.store_total) })), hero?.soldLoja || 0, `${selectedLojaId}|${month}`);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-xs text-muted gap-2">
        <Loader2 size={16} className="animate-spin" /> carregando…
      </div>
    );
  }

  if (profile.must_change_password && !impersonate) {
    return <ChangePassword force onDone={() => setProfile({ ...profile, must_change_password: false })} />;
  }

  const impersonationBanner = impersonate && (
    <div className="flex items-center justify-between flex-wrap gap-3 mb-4 p-3 rounded-xl bg-gold/10 border border-gold/30">
      <p className="text-xs text-navy font-semibold flex items-center gap-1.5">
        <Crown size={13} className="text-gold" /> Visualizando como Master Admin — {ROLE_LABEL[role] || role} {profile.full_name}
      </p>
      <button className="btn-outline !py-1.5 !text-xs whitespace-nowrap" onClick={onExitImpersonation}>
        ← Voltar para Master Admin
      </button>
    </div>
  );

  // "Meu perfil" no cabeçalho (AppShell) precisa SEMPRE representar quem está de fato logado —
  // nunca a pessoa que está sendo visualizada — senão trocar o usuário de login ali acaba mudando
  // as credenciais de quem está impersonando (o Master Admin), não da pessoa exibida na tela.
  const shellName = impersonate ? viewerProfile.full_name : profile.full_name;
  const shellId = impersonate ? viewerProfile.id : profile.id;
  const shellUsername = impersonate ? viewerProfile.username : profile.username;
  const shellAvatarUrl = impersonate ? viewerProfile.avatar_url : profile.avatar_url;
  const shellOnNameChange = impersonate ? undefined : (name) => setProfile((p) => ({ ...p, full_name: name }));
  const shellOnAvatarChange = impersonate ? undefined : (url) => setProfile((p) => ({ ...p, avatar_url: url }));

  const isConsorcio = isCrmCategoria(categoriaSlug);

  if (viewingEmployee) {
    const colabTabs = isConsorcio ? TABS_CONSORCIO_COLAB : EMPRESA_TABS;
    const colabTab = colabTabs.some((t) => t.key === tab) ? tab : "atividades";
    return (
      <AppShell userName={shellName} userId={shellId} userUsername={shellUsername} userAvatarUrl={shellAvatarUrl} onNameChange={shellOnNameChange} onAvatarChange={shellOnAvatarChange} tabs={colabTabs} activeTab={colabTab} onTabChange={setTab}>
        {impersonationBanner}
        {isConsorcio ? (
          <ColaboradorViewConsorcio key={viewingEmployee.id} profile={viewingEmployee} tab={colabTab} viewedByManager onBack={() => setViewingEmployee(null)} />
        ) : (
          <ColaboradorView key={viewingEmployee.id} profile={viewingEmployee} tab={colabTab} viewedByManager onBack={() => setViewingEmployee(null)} />
        )}
      </AppShell>
    );
  }
  if (viewingGerente) {
    const gerTabs = isConsorcio ? GERENTE_TABS_CONSORCIO : GESTAO_TABS;
    const gerTab = gerTabs.some((t) => t.key === tab) ? tab : "atividades";
    return (
      <AppShell userName={shellName} userId={shellId} userUsername={shellUsername} userAvatarUrl={shellAvatarUrl} onNameChange={shellOnNameChange} onAvatarChange={shellOnAvatarChange} tabs={gerTabs} activeTab={gerTab} onTabChange={setTab}>
        {impersonationBanner}
        {isConsorcio ? (
          <GerenteViewConsorcio key={viewingGerente.id} profile={viewingGerente} tab={gerTab} viewedBySupervisor onBack={() => setViewingGerente(null)} />
        ) : (
          <GerenteView key={viewingGerente.id} profile={viewingGerente} tab={gerTab} viewedBySupervisor onBack={() => setViewingGerente(null)} />
        )}
      </AppShell>
    );
  }

  const remaining = isCurrentMonth ? remainingDaysInMonth(today) : 0;
  const restoDaMeta = Math.max(0, hero.metaLoja - hero.soldLoja);
  // 2026-12: o "falta" é sempre pra próxima camada ainda não batida — o rótulo diz qual (antes dizia "meta do mês" mesmo quando era a Super Meta).
  const nextTierName = ([...goalsList].sort((a, b) => Number(a.store_total) - Number(b.store_total)).find((g) => hero.soldLoja < Number(g.store_total)) || {}).name;
  const weightedShare = weekdayWeights.active && isCurrentMonth ? weightedPeriodShare(month, today, "dia", weekdayWeights.weights) : null;
  const restoSel = tierPick.tier ? tierPick.resto : restoDaMeta;
  const dailyGoal = isCurrentMonth && remaining > 0 ? (weightedShare != null ? restoSel * weightedShare : restoSel / remaining) : 0;

  async function handleDownloadReport(options) {
    if (reportLoading || !selectedLojaId) return;
    setReportLoading(true);
    try {
      const { data: empresaRow } = await supabase.from("empresas").select("name").eq("id", profile.empresa_id).single();
      const reportData = await buildMonthlyReportData({
        lojaId: selectedLojaId,
        isConsorcio,
        lojaName: selectedLoja?.loja_name || "",
        empresaName: empresaRow?.name || "",
        month,
      });
      await downloadMonthlyReportPdf(reportData, options);
      setReportModalOpen(false);
    } finally {
      setReportLoading(false);
    }
  }

  return (
    <AppShell
      userName={shellName}
      userId={shellId}
      userUsername={shellUsername}
      userAvatarUrl={shellAvatarUrl}
      onNameChange={shellOnNameChange}
      onAvatarChange={shellOnAvatarChange}
      tabs={tabs}
      activeTab={tab}
      onTabChange={setTab}
    >
      <div className="space-y-6">
        {impersonationBanner}
        {role === "supervisor" && !impersonate && (
          <MonthClosingAskModal
            open={showClosingAsk}
            role="supervisor"
            monthLabel={closingTargetMonthLabel()}
            onConfirm={async () => {
              const fn = isCrmCategoria(categoriaSlug) ? "confirm_month_closing_supervisor_consorcio" : "confirm_month_closing_supervisor";
              const { error } = await supabase.rpc(fn, { p_month: closingTargetMonth() });
              if (error) throw error;
              setShowClosingAsk(false);
            }}
            onDismiss={() => setShowClosingAsk(false)}
          />
        )}

        <PendingActivitiesModal
          open={pendingModalOpen}
          onClose={() => setPendingModalOpen(false)}
          empIds={(isConsorcio ? consorcioLojaEmps : storeRanking).map((e) => e.id)}
          employeeNameById={Object.fromEntries((isConsorcio ? consorcioLojaEmps : storeRanking).map((e) => [e.id, e.full_name || e.name]))}
          onChanged={() => (isConsorcio ? loadHeroConsorcio(selectedLojaId, month) : loadHero(selectedLojaId, month))}
        />

        <ReportOptionsModal
          open={reportModalOpen}
          onClose={() => setReportModalOpen(false)}
          onConfirm={handleDownloadReport}
          loading={reportLoading}
        />

        {lojas.length === 0 ? (
          <div className="card"><p className="text-sm text-muted">Nenhuma loja atribuída a você ainda. Fale com o Master Admin.</p></div>
        ) : (
          <>
            <div className="space-y-3">
              <h1 className="text-lg sm:text-xl font-bold text-navy flex items-center gap-2">
                <greet.Icon size={20} className="text-orange" /> {greet.word}, {profile.full_name.split(" ")[0]}!
              </h1>
              {/* seletor de loja só faz sentido nas abas que mostram dado de UMA loja por vez
                  (Início/Metas/Online/Pipeline) — Rankings e Faturamento agregam todas as lojas de
                  uma vez, e Supervisores nem usa loja ou mês, então nenhum dos dois aparece lá.
                  2026-08-09: Pipeline entrou aqui também (bug real corrigido — a aba ficava com o
                  cabeçalho ativo mas o conteúdo inteiro em branco, porque esse bloco nunca incluía
                  "pipeline" na lista de tabs válidas). Pipeline não usa MonthNav de propósito — o
                  quadro mostra tudo que está aberto agora, sem recorte por mês (pedido do Felipe).
                  2026-08-12: "leads" entrou pelo mesmo motivo do Pipeline (loja selecionada, sem
                  recorte por mês — a listagem é histórica, não mensal). */}
              {(tab === "atividades" || tab === "tarefas" || tab === "equipe" || tab === "metas" || tab === "online" || tab === "rankings" || tab === "faturamento" || tab === "pipeline" || tab === "leads" || tab === "remarketing") && (
                <div className="flex items-center gap-2">
                  {(tab === "atividades" || tab === "tarefas" || tab === "equipe" || tab === "metas" || tab === "online" || tab === "pipeline" || tab === "leads" || tab === "remarketing") && (
                    <SelectField
                      icon={Store}
                      className="flex-1 min-w-0"
                      value={selectedLojaId}
                      onChange={(e) => setSelectedLojaId(e.target.value)}
                    >
                      {lojas.map((l) => <option key={l.loja_id} value={l.loja_id}>{l.loja_name}</option>)}
                    </SelectField>
                  )}
                  {tab !== "pipeline" && tab !== "leads" && tab !== "remarketing" && tab !== "tarefas" && (
                    <MonthNav
                      month={month}
                      onChange={setSelectedMonth}
                      // Metas/Online liberam ver o mês seguinte adiantado (planejar meta antes do
                      // mês virar de verdade, pedido do Felipe) — Início/Rankings/Faturamento
                      // continuam travados no mês corrente.
                      maxMonth={tab === "metas" || tab === "online" ? nextMonth(today) : firstDayOfMonth(today)}
                    />
                  )}
                  {tab === "atividades" && role === "supervisor" && !impersonate && (
                    <MonthClosingButton
                      profileId={profile.id}
                      month={month}
                      rpcName={isCrmCategoria(categoriaSlug) ? "confirm_month_closing_supervisor_consorcio" : "confirm_month_closing_supervisor"}
                      role="supervisor"
                      onClosed={(m) => { if (m === closingTargetMonth()) setShowClosingAsk(false); }}
                    />
                  )}
                  {tab === "atividades" && (
                    <button
                      type="button"
                      onClick={() => setReportModalOpen(true)}
                      disabled={reportLoading || !selectedLojaId}
                      title="Relatório do mês (PDF)"
                      aria-label="Relatório do mês (PDF)"
                      className="btn-outline !py-1.5 !px-2.5 sm:!px-5 !text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
                    >
                      {reportLoading ? <Loader2 size={15} className="animate-spin" /> : <FileDown size={15} />}
                      <span className="hidden sm:inline">Relatório (PDF)</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* 2026-08-09: "pipeline" entrou aqui — sem isso, o <ConsorcioDashboard>/<EmpresaDashboard>
                (que já sabe renderizar tab==="pipeline" por dentro) nunca chegava a montar, e a aba
                ficava com o cabeçalho ativo mas a tela inteira em branco. Os blocos internos (herocard,
                cards de Metas etc.) continuam corretamente restritos às próprias condições
                (tab === "atividades"/tab === "metas"), só o <ConsorcioDashboard> em si precisava
                ficar acessível também com tab === "pipeline". 2026-08-12: "leads" entrou pelo
                mesmo motivo (generalização da aba Leads, ver LeadsTab em ConsorcioDashboard.js). */}
            {(tab === "atividades" || tab === "tarefas" || tab === "equipe" || tab === "metas" || tab === "pipeline" || tab === "leads" || tab === "remarketing") && (
              <>
                {tab === "atividades" && isConsorcio && (() => {
                  return (
                    <div
                      className="hero-card reveal-up"
                    >
                      <div className="flex items-center gap-4">
                      <div className="min-w-0 flex-1">
                      <div className="relative flex items-center gap-2 mb-3">
                        <Store size={16} className="text-goldlight" />
                        <span className="text-xs font-semibold text-white/70">Vendido em {monthLabel(month)} · {selectedLoja?.loja_name || "loja"}</span>
                      </div>
                      <AutoFitText className="relative text-4xl sm:text-5xl font-extrabold text-white leading-tight">{formatBRL(heroConsorcio.soldLoja)}</AutoFitText>
                      {!(heroConsorcio.goalRows || []).length && (
                        <p className="relative text-xs font-semibold text-white/60 mt-1">nenhuma meta cadastrada ainda</p>
                      )}
                      </div>
                      <GoalRing sold={heroConsorcio.soldLoja} tiers={heroConsorcio.goalTotals || []} />
                      </div>
                      <TierBar sold={heroConsorcio.soldLoja} tiers={(heroConsorcio.goalRows || []).map((g) => ({ name: g.name, total: Number(g.store_total) }))} />

                      {/* 2026-12: Ligações/Reuniões hoje saíram daqui — já estão nos cards do Funil logo abaixo. */}
                      <div className="relative grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-4 mt-6 pt-5 border-t border-white/10">
                        <button
                          type="button"
                          className="min-w-0 text-left cursor-pointer hover:opacity-80 transition-opacity"
                          onClick={() => setPendingModalOpen(true)}
                        >
                          <AutoFitText className="text-lg sm:text-xl font-extrabold text-white">{heroConsorcio.pendingToday}</AutoFitText>
                          <p className="text-[11px] font-semibold text-white/60 mt-0.5 flex items-center gap-1"><ListTodo size={11} className="shrink-0" /> Atividades pendentes</p>
                        </button>
                        <div className="min-w-0">
                          <AutoFitText className="text-lg sm:text-xl font-extrabold text-white">{heroConsorcio.leaderName || "—"}</AutoFitText>
                          <p className="text-[11px] font-semibold text-white/60 mt-0.5 flex items-center gap-1"><Trophy size={11} className="shrink-0" /> Líder de vendas</p>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {tab === "atividades" && !isConsorcio && (() => {
                  // 2026-10-12 redesign: herocard igual pra todos os papéis (sem cor de borda por papel)
                  const textMain = "text-white";
                  const textSub = "text-white/60";
                  return (
                    <>
                    <div className="hero-card reveal-up">
                      {goalsList.length === 0 && isCurrentMonth ? (
                        <HeroNoGoals monthName={monthLabel(month).split(" de ")[0]} placeName={selectedLoja?.loja_name} sold={hero.soldLoja} canManage={canManageSelected} />
                      ) : (<>
                      <div className="flex items-center gap-4">
                      <div className="min-w-0 flex-1">
                      <div className="relative flex items-center gap-2 mb-3">
                        <Store size={16} className="text-goldlight" />
                        <span className="text-xs font-semibold text-white/70">{isCurrentMonth ? "Meta de hoje" : `Vendido em ${monthLabel(month)}`} · {selectedLoja?.loja_name || "loja"}</span>
                      </div>
                      <AutoFitText className={`relative text-4xl sm:text-5xl font-extrabold ${textMain} leading-tight`}>{formatBRL(isCurrentMonth ? dailyGoal : hero.soldLoja)}</AutoFitText>
                      <p className={`relative text-xs font-semibold ${textSub} mt-1`}>
                        {isCurrentMonth ? `pra bater a ${tierPick.tier ? tierPick.tier.name : "meta da loja"} nos ${remaining} dia${remaining !== 1 ? "s" : ""} restantes` : "mês fechado"}
                      </p>
                      {goalsList.length === 0 && isCurrentMonth && (
                        <p className={`relative text-xs font-semibold ${textSub} mt-1`}>Vendido até hoje: {formatBRL(hero.soldLoja)}</p>
                      )}
                      {weightedShare != null && (
                        <span className="relative inline-flex items-center mt-2.5 text-[10px] font-bold rounded-full px-2.5 py-1 bg-white/10 border border-white/15 text-goldlight">◆ Ajustado pelo dia da semana</span>
                      )}
                      </div>
                      <GoalRing sold={hero.soldLoja} tiers={goalsList.map((g) => g.store_total)} />
                      </div>
                      {/* seletor de camada em linha cheia (embaixo do anel) — no celular a coluna da esquerda é estreita e quebrava os 3 botões em 2 linhas */}
                      {isCurrentMonth && <TierPicker tp={tierPick} sold={hero.soldLoja} className="mt-4" />}
                      <TierBar sold={hero.soldLoja} tiers={goalsList.map((g) => ({ name: g.name, total: Number(g.store_total) }))} />
                      {isCurrentMonth && (
                        <NextDaysGoals month={month} today={today} resto={restoSel} tierName={tierPick.tier?.name} weights={weightedShare != null ? weekdayWeights.weights : null} />
                      )}
                      </>)}
                    </div>

                    <div className="kpi-row reveal-up">
                        <div className="kpi-tile">
                          <AutoFitText className={`text-lg sm:text-xl font-extrabold text-navy`}>{formatBRL(restoDaMeta)}</AutoFitText>
                          <p className={`text-[11px] font-semibold text-muted mt-0.5 flex items-center gap-1`}><Rocket size={11} className="shrink-0" /> {nextTierName ? `Falta pra ${nextTierName}` : goalsList.length ? "Todas as metas batidas" : "Falta pra meta do mês"}</p>
                        </div>
                        <div className="kpi-tile">
                          <AutoFitText className={`text-lg sm:text-xl font-extrabold text-navy`}>{remaining}</AutoFitText>
                          <p className={`text-[11px] font-semibold text-muted mt-0.5 flex items-center gap-1`}><CalendarClock size={11} className="shrink-0" /> Dias restantes no mês</p>
                        </div>
                        <button
                          type="button"
                          className="kpi-tile text-left cursor-pointer hover:border-gold transition-colors"
                          onClick={() => setPendingModalOpen(true)}
                        >
                          <AutoFitText className={`text-lg sm:text-xl font-extrabold text-navy`}>{hero.pendingToday}</AutoFitText>
                          <p className={`text-[11px] font-semibold text-muted mt-0.5 flex items-center gap-1`}><ListTodo size={11} className="shrink-0" /> Atividades pendentes</p>
                        </button>
                        <div className="kpi-tile">
                          <AutoFitText className={`text-lg sm:text-xl font-extrabold text-navy`}>{hero.leaderName || "—"}</AutoFitText>
                          <p className={`text-[11px] font-semibold text-muted mt-0.5 flex items-center gap-1`}><Trophy size={11} className="shrink-0" /> Líder de vendas</p>
                        </div>
                    </div>
                    </>
                  );
                })()}

                {/* na aba Metas, o resumo rápido continua acima das sub-abas de gestão (Metas do
                    mês/Lançamentos) — só na Início (atividades) que ele desce pra depois das abas
                    Placar/Colaboradores/Tarefas/Advertências/Premiações, que ficam logo abaixo do
                    herocard. */}
                {tab === "metas" && (
                  <>
                    {!canManageSelected && (
                      <div className="card"><p className="text-xs text-muted">Você tem apenas visualização nessa loja — algumas ações de edição não estarão disponíveis.</p></div>
                    )}

                    {/* Metas/ranking de venda diária são conceito de vestuário — pra consórcio, a aba
                        Metas do próprio ConsorcioDashboard (abaixo) já traz os cards de meta em camadas
                        e vendas recentes, fonte crm_leads/consorcio_goals. */}
                    {!isConsorcio && goalsList.length > 0 && (
                      <div className="card animate-pop border-teal/20">
                        <p className="label mb-3 flex items-center gap-1.5"><Target size={14} /> Metas da loja — {monthLabel(month)}</p>
                        <p className="text-[11px] text-muted mb-2">Vale a meta real até ela ser batida, depois passa a valer a próxima, e assim sucessivamente.</p>
                        <ul className="divide-y divide-line">
                          {goalsList.map((g) => {
                            const target = Number(g.store_total);
                            const goalPct = target > 0 ? Math.min(100, (hero.soldLoja / target) * 100) : 0;
                            return (
                              <li key={g.id} className="py-2.5">
                                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                                  <span className="font-medium text-navy flex items-center gap-1.5 min-w-0">
                                    <span className="truncate">{g.name}</span>
                                    {activeGoal?.id === g.id && <span className="badge bg-gold/15 text-gold shrink-0">em jogo</span>}
                                  </span>
                                  <span className="text-muted shrink-0 whitespace-nowrap">{formatBRL(target)}</span>
                                </div>
                                <div className="mt-1.5"><ProgressBar pct={goalPct} height="h-2" /></div>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}

                    {!isConsorcio && storeRanking.length > 0 && (
                      <div className="card-dark animate-pop">
                        <p className="label-dark mb-3 flex items-center gap-1.5"><Trophy size={14} className="text-goldlight" /> Ranking de vendas — {monthLabel(month)}</p>
                        <SalesRanking rows={storeRanking} />
                      </div>
                    )}
                  </>
                )}

                {isConsorcio ? (
                  <ConsorcioDashboard
                    lojaId={selectedLojaId}
                    empresaId={profile.empresa_id}
                    viewerRole={canManageSelected ? role : "leitor"}
                    viewerId={profile.id}
                    tab={tab}
                    month={month}
                    onOpenEmployee={setViewingEmployee}
                    onOpenGerente={setViewingGerente}
                    atSub={atSub === "placar" ? "funil" : atSub}
                    onAtSubChange={setAtSub}
                    heroShowsVendido
                  />
                ) : (
                  <EmpresaDashboard
                    lojaId={selectedLojaId}
                    empresaId={profile.empresa_id}
                    viewerRole={canManageSelected ? role : "leitor"}
                    tab={tab}
                    month={month}
                    onOpenEmployee={setViewingEmployee}
                    onOpenGerente={setViewingGerente}
                    atSub={atSub}
                    onAtSubChange={setAtSub}
                  />
                )}

                {tab === "atividades" && !canManageSelected && (
                  <div className="card"><p className="text-xs text-muted">Você tem apenas visualização nessa loja — algumas ações de edição não estarão disponíveis.</p></div>
                )}

                {tab === "atividades" && !isConsorcio && atSub === "placar" && (
                  <>
                    {goalsList.length > 0 && (
                      <div className="card animate-pop border-teal/20">
                        <p className="label mb-3 flex items-center gap-1.5"><Target size={14} /> Metas da loja — {monthLabel(month)}</p>
                        <p className="text-[11px] text-muted mb-2">Vale a meta real até ela ser batida, depois passa a valer a próxima, e assim sucessivamente.</p>
                        <ul className="divide-y divide-line">
                          {goalsList.map((g) => {
                            const target = Number(g.store_total);
                            const goalPct = target > 0 ? Math.min(100, (hero.soldLoja / target) * 100) : 0;
                            return (
                              <li key={g.id} className="py-2.5">
                                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                                  <span className="font-medium text-navy flex items-center gap-1.5 min-w-0">
                                    <span className="truncate">{g.name}</span>
                                    {activeGoal?.id === g.id && <span className="badge bg-gold/15 text-gold shrink-0">em jogo</span>}
                                  </span>
                                  <span className="text-muted shrink-0 whitespace-nowrap">{formatBRL(target)}</span>
                                </div>
                                <div className="mt-1.5"><ProgressBar pct={goalPct} height="h-2" /></div>
                                {activeGoal?.id === g.id && g.non_monetary_prize && (
                                  <p className="text-[11px] font-bold text-navy mt-1.5 flex items-center gap-1.5">
                                    <PartyPopper size={12} className="shrink-0" /> Prêmio extra: {g.non_monetary_prize}
                                  </p>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}

                    {storeRanking.length > 0 && (
                      <div className="card-dark animate-pop">
                        <p className="label-dark mb-3 flex items-center gap-1.5"><Trophy size={14} className="text-goldlight" /> Ranking de vendas — {monthLabel(month)}</p>
                        <SalesRanking rows={storeRanking} />
                      </div>
                    )}

                    {lojas.length > 1 && <LojaRankingCard byLoja={faturamento.byLoja} month={month} />}
                  </>
                )}

                {/* 2026-07-27: card de Conversão daqui foi removido — era duplicado byte-a-byte
                    do card "Conversão" que <ConsorcioDashboard> já renderiza na própria aba Funil
                    (mesmo escopo: loja selecionada, mesmo cohort por data_ligacao). O
                    `heroConsorcio.pct*`/`ligacoesMes`/`agendadosMes`/`vendidosMesCohort` continuam
                    computados em loadHeroConsorcio (não usados em outro lugar por enquanto, deixados
                    como dado morto inofensivo pra não arriscar quebrar algo mexendo nesse cálculo).
                    2026-07-27 (pedido do Felipe): Agenda de hoje precisa aparecer DENTRO da aba
                    Funil (depois da navegação de sub-abas, junto com o resto do conteúdo do
                    Funil/Placar) — não acima da barra de abas. Primeiro card dessa área. */}
                {tab === "atividades" && isConsorcio && (atSub === "funil" || atSub === "placar") && (
                  <div className="card animate-pop border-blue/20">
                    <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                      <p className="label mb-0 flex items-center gap-1.5"><CalendarDays size={14} /> Agenda de hoje — {selectedLoja?.loja_name || "loja"}</p>
                      {consorcioLojaEmps.length > 1 && (
                        <SelectField icon={Users} className="w-full sm:w-56" value={agendaFiltroEmpConsorcio} onChange={(e) => setAgendaFiltroEmpConsorcio(e.target.value)}>
                          <option value="todos">Todos os colaboradores</option>
                          {consorcioLojaEmps.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
                        </SelectField>
                      )}
                    </div>
                    {(() => {
                      const meetingsFiltradas = agendaFiltroEmpConsorcio === "todos"
                        ? todayMeetingsConsorcio
                        : todayMeetingsConsorcio.filter((l) => l.employee_id === agendaFiltroEmpConsorcio);
                      if (meetingsFiltradas.length === 0) {
                        return <p className="text-sm text-muted">{agendaFiltroEmpConsorcio === "todos" ? "Nenhum agendamento pra hoje nessa loja." : "Nenhum agendamento pra hoje desse colaborador."}</p>;
                      }
                      const empNameByIdConsorcio = {};
                      consorcioLojaEmps.forEach((e) => { empNameByIdConsorcio[e.id] = e.full_name; });
                      return (
                        <ul className="divide-y divide-line">
                          {meetingsFiltradas.map((l) => (
                            <li key={l.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                              <span className="flex items-center gap-2 min-w-0">
                                <span className={`badge !text-[10px] shrink-0 ${VENDAS_HIER_STATUS_CHIP[l.status] || VENDAS_HIER_STATUS_CHIP.novo}`}>
                                  {l.agendamento_at ? new Date(l.agendamento_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—"}
                                </span>
                                <span className="min-w-0">
                                  <span className="block font-medium text-navy truncate">{l.nome_completo}</span>
                                  <span className="block text-[11px] text-muted truncate">{empNameByIdConsorcio[l.employee_id] || "—"}</span>
                                </span>
                              </span>
                              <span className="text-muted shrink-0 flex items-center gap-1 text-xs"><Phone size={11} /> {l.telefone}</span>
                            </li>
                          ))}
                        </ul>
                      );
                    })()}
                  </div>
                )}

                {tab === "atividades" && isConsorcio && (atSub === "funil" || atSub === "placar") && heroConsorcio.metaLoja > 0 && (
                  <div className="card animate-pop border-orange/20">
                    <p className="label flex items-center gap-1.5"><Trophy size={14} /> Barra de vendas — {monthLabel(month)}</p>
                    <ProgressBar pct={Math.min(100, (heroConsorcio.soldLoja / heroConsorcio.metaLoja) * 100)} />
                    <p className="text-xs text-muted mt-2">{formatBRL(heroConsorcio.soldLoja)} vendido de {formatBRL(heroConsorcio.metaLoja)} de meta.</p>
                  </div>
                )}
              </>
            )}

            {/* Online (2026-07-27) — módulo independente, exclusivo de vestuário, escopado à
                loja selecionada (mesmo padrão de Início/Metas). Reaproveita o EmpresaDashboard
                (que já carrega `employees` escopado certo por viewerRole), só passando
                tab="online" explicitamente — não precisa entrar no bloco gigante acima. */}
            {tab === "online" && !isConsorcio && (
              <EmpresaDashboard
                lojaId={selectedLojaId}
                empresaId={profile.empresa_id}
                viewerRole={canManageSelected ? role : "leitor"}
                tab="online"
                month={month}
              />
            )}

            {/* 2026-07-20: Rankings/Faturamento agora funcionam pra consórcio também — mesmos
                componentes RankingsTab/FaturamentoTab de vestuário (já eram agnósticos de
                categoria, só consomem os states `rankings`/`faturamento`), alimentados por
                loadRankingsConsorcio/loadFaturamentoConsorcio quando a empresa é consórcio. */}
            {tab === "rankings" && (
              <RankingsTab rankings={rankings} loading={rankingsLoading || faturamentoLoading} month={month} byLoja={faturamento.byLoja} />
            )}

            {tab === "faturamento" && (
              <FaturamentoTab faturamento={faturamento} loading={faturamentoLoading} month={month} />
            )}

            {tab === "vendas" && isConsorcio && (
              <VendasTabHierarquia lojas={lojas} profile={profile} />
            )}

            {tab === "supervisores" && role === "socio" && (
              <SupervisoresTab empresaId={profile.empresa_id} lojas={lojas} isConsorcio={isConsorcio} />
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}

// Ranking das LOJAS liberadas pra visão do sócio/supervisor (não de colaboradores) — por valor
// vendido no mês, reaproveitando o mesmo dado já calculado pra aba Faturamento (faturamento.byLoja,
// que já vem ordenado desc). Mesmo padrão visual do card "Ranking de vendas" (numerado, 1º em
// destaque), só que o item aqui é a loja inteira em vez de um colaborador.
function rankPosClass(idx) {
  if (idx === 0) return "rank-pos-1";
  if (idx === 1) return "rank-pos-2";
  if (idx === 2) return "rank-pos-3";
  return "rank-pos-plain";
}

function LojaRankingCard({ byLoja, month }) {
  return (
    <div className="card-dark animate-pop">
      <p className="label-dark mb-3 flex items-center gap-1.5"><Store size={14} className="text-goldlight" /> Ranking de lojas — {monthLabel(month)}</p>
      {byLoja.length === 0 ? (
        <p className="text-sm text-white/50">Nenhum lançamento ainda.</p>
      ) : (
        <ul>
          {byLoja.map((l, idx) => (
            <li key={l.loja_id} className="row-card reveal-up" style={{ animationDelay: `${idx * 60}ms` }}>
              <span className={`rank-pos ${rankPosClass(idx)}`}>{idx + 1}</span>
              <span className="avatar-chip"><Store size={15} /></span>
              <span className="font-medium text-white text-xs sm:text-sm truncate flex-1 min-w-0">{l.loja_name}</span>
              <span className="font-bold text-goldlight text-xs sm:text-sm shrink-0 whitespace-nowrap"><CountUp value={l.total} currency /></span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RankingCard({ title, Icon, items, format = "currency", emptyLabel }) {
  return (
    <div className="card-dark">
      <p className="label-dark mb-3 flex items-center gap-1.5"><Icon size={14} className="text-goldlight" /> {title}</p>
      {items.length === 0 ? (
        <p className="text-sm text-white/50">{emptyLabel}</p>
      ) : (
        <ul>
          {items.map((it, idx) => (
            <li key={it.id} className="row-card reveal-up" style={{ animationDelay: `${idx * 60}ms` }}>
              <span className={`rank-pos ${rankPosClass(idx)}`}>{idx + 1}</span>
              <Avatar name={it.name} avatarUrl={it.avatarUrl} size={32} />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-white text-xs sm:text-sm truncate">{it.name}</p>
                <p className="text-[11px] text-white/50 truncate">{it.lojaName}</p>
              </div>
              <p className="font-bold text-goldlight text-xs sm:text-sm shrink-0 whitespace-nowrap">
                {format === "percent" ? <CountUp value={it.value} decimals={1} suffix="%" /> : <CountUp value={it.value} currency />}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RankingsTab({ rankings, loading, month, byLoja }) {
  if (loading) {
    return <p className="text-xs text-muted py-10 text-center flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> carregando…</p>;
  }
  return (
    <div className="space-y-6">
      <p className="text-xs text-muted">Rankings entre todas as suas lojas — {monthLabel(month)}.</p>
      <LojaRankingCard byLoja={byLoja} month={month} />
      <div className="grid sm:grid-cols-2 gap-4">
        <RankingCard title="Top vendedores" Icon={Trophy} items={rankings.sellers} format="currency" emptyLabel="Nenhuma venda lançada ainda." />
        <RankingCard title="Mais premiados" Icon={Gift} items={rankings.prizes} format="currency" emptyLabel="Nenhuma premiação lançada ainda." />
        <RankingCard title="Líder de tarefas concluídas" Icon={Medal} items={rankings.bars} format="percent" emptyLabel="Sem dados de tarefas ainda." />
        <RankingCard title="Mais comissionados" Icon={Award} items={rankings.commissions} format="currency" emptyLabel="Ninguém comissionado ainda." />
      </div>
    </div>
  );
}

function FaturamentoTab({ faturamento, loading, month }) {
  if (loading) {
    return <p className="text-xs text-muted py-10 text-center flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> carregando…</p>;
  }
  return (
    <div className="space-y-6">
      <div
        className="relative overflow-hidden rounded-3xl p-6 sm:p-7"
        style={{ background: "linear-gradient(135deg, #0d9488 0%, #5eead4 100%)", boxShadow: "0 10px 28px rgba(13,148,136,0.35)" }}
      >
        <div className="relative flex items-center gap-2 mb-3">
          <TrendingUp size={18} className="text-navy" />
          <span className="text-xs font-bold uppercase tracking-wider text-navy">Faturamento total · {monthLabel(month)}</span>
        </div>
        <AutoFitText className="relative text-4xl sm:text-5xl font-extrabold text-navy leading-tight">{formatBRL(faturamento.total)}</AutoFitText>
        <p className="relative text-xs font-semibold text-navy/70 mt-1">somando todas as suas lojas</p>
      </div>

      <div className="card overflow-x-auto">
        <p className="label mb-3">Faturamento por loja</p>
        <table className="w-full text-xs sm:text-sm">
          <thead>
            <tr className="text-left text-[10px] sm:text-xs uppercase tracking-wider text-muted border-b border-line">
              <th className="pb-2 pr-3 whitespace-nowrap">Loja</th>
              <th className="pb-2 pr-3 whitespace-nowrap">Vendido no mês</th>
              <th className="pb-2 whitespace-nowrap">% do total</th>
            </tr>
          </thead>
          <tbody>
            {faturamento.byLoja.map((l) => (
              <tr key={l.loja_id} className="border-b border-line last:border-0">
                <td className="py-2.5 pr-3 font-medium text-navy whitespace-nowrap">{l.loja_name}</td>
                <td className="py-2.5 pr-3 text-navy whitespace-nowrap">{formatBRL(l.total)}</td>
                <td className="py-2.5 text-muted whitespace-nowrap">{faturamento.total > 0 ? `${((l.total / faturamento.total) * 100).toFixed(1)}%` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {faturamento.byLoja.length === 0 && <p className="text-sm text-muted py-2">Nenhum lançamento ainda.</p>}
      </div>
    </div>
  );
}

const VENDAS_HIER_STATUS_LABEL = {
  novo: "Novo",
  agendado: "Agendado",
  follow_up: "Follow-up",
  perdido: "Perdido",
  sem_contato: "Sem contato",
  nao_compareceu: "Não compareceu",
  vendido_pendente: "Aguardando confirmação",
  vendido: "Vendido",
  cancelado: "Cancelado",
  em_negociacao: "Em negociação",
};

const VENDAS_HIER_STATUS_CHIP = {
  novo: "bg-line text-muted",
  agendado: "bg-blue/15 text-blue",
  follow_up: "bg-warn/15 text-warn",
  perdido: "bg-danger/15 text-danger",
  vendido_pendente: "bg-orange/15 text-orange",
  vendido: "bg-success/15 text-success",
  cancelado: "bg-line text-muted line-through",
  em_negociacao: "bg-teal/15 text-teal",
  sem_contato: "bg-[rgba(100,116,139,0.14)] text-[#475569]",
  nao_compareceu: "bg-[rgba(224,138,99,0.16)] text-[#b4441b]",
};

const VENDAS_HIER_PAGE_SIZE = 20;

// Aba Vendas de sócio/supervisor no segmento consórcio (2026-07-23) — cross-loja (todas as lojas
// que a pessoa gerencia/vê), mesmo padrão de Rankings/Faturamento. Aprovar/recusar uma venda
// pendente continua exclusivo do administrativo (can_confirm_vendas) — aqui é só leitura da fila
// pendente + edição de vendas já confirmadas ('vendido'), mesma UX de GerenteViewConsorcio.js.
// RLS (crm_leads_update: can_manage_loja(loja_id)) só libera UPDATE nas lojas em que a permission
// é 'gerenciar' — pro sócio isso é sempre todas (loadLojas força "gerenciar" fixo); pro supervisor
// depende de loja_access de verdade, então o botão Editar fica escondido nas lojas onde ele só tem
// 'ver' (senão o clique falharia silenciosamente contra a RLS).
function VendasTabHierarquia({ lojas, profile }) {
  const notifySaved = useSavedNotice();
  const [leads, setLeads] = useState([]);
  const [empNameById, setEmpNameById] = useState({});
  const [produtoCategorias, setProdutoCategorias] = useState([]);
  const [loading, setLoading] = useState(true);

  const [draftBusca, setDraftBusca] = useState("");
  const [draftFiltroLoja, setDraftFiltroLoja] = useState("todas");
  const [draftFiltroStatus, setDraftFiltroStatus] = useState("vendido_pendente");
  const [busca, setBusca] = useState("");
  const [filtroLoja, setFiltroLoja] = useState("todas");
  const [filtroStatus, setFiltroStatus] = useState("vendido_pendente");
  const [page, setPage] = useState(0);

  const [editModal, setEditModal] = useState(null); // lead
  const [eNome, setENome] = useState("");
  const [eTelefone, setETelefone] = useState("");
  const [eEndereco, setEEndereco] = useState("");
  const [eEmail, setEEmail] = useState("");
  const [eDataLigacao, setEDataLigacao] = useState("");
  const [eValor, setEValor] = useState("");
  const [eCategoriaId, setECategoriaId] = useState("");
  const [eObs, setEObs] = useState("");
  const [eSaving, setESaving] = useState(false);

  const lojaIds = lojas.map((l) => l.loja_id);
  const lojaNameById = {};
  const manageableLojaIds = new Set();
  lojas.forEach((l) => {
    lojaNameById[l.loja_id] = l.loja_name;
    if (l.permission === "gerenciar") manageableLojaIds.add(l.loja_id);
  });

  const load = useCallback(async () => {
    if (!lojaIds.length) { setLeads([]); setLoading(false); return; }
    setLoading(true);
    const { data } = await fetchAllRows(() => supabase.from("crm_leads").select("*").in("loja_id", lojaIds).order("created_at", { ascending: false }));
    setLeads(data || []);
    const empIds = [...new Set((data || []).map((l) => l.employee_id))];
    if (empIds.length) {
      const { data: emps } = await supabase.from("profiles").select("id, full_name").in("id", empIds);
      const map = {};
      (emps || []).forEach((e) => { map[e.id] = e.full_name; });
      setEmpNameById(map);
    }
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lojas]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!profile?.empresa_id) return;
    (async () => {
      const { data } = await supabase
        .from("consorcio_produto_categorias")
        .select("*")
        .eq("empresa_id", profile.empresa_id)
        .eq("active", true)
        .order("nome");
      setProdutoCategorias(data || []);
    })();
  }, [profile?.empresa_id]);

  const vendasFiltradas = leads.filter((l) => {
    if (filtroStatus !== "todos" && l.status !== filtroStatus) return false;
    if (filtroLoja !== "todas" && l.loja_id !== filtroLoja) return false;
    if (busca.trim()) {
      const q = busca.trim().toLowerCase();
      if (!l.nome_completo?.toLowerCase().includes(q) && !l.telefone?.includes(q)) return false;
    }
    return true;
  });
  const totalPages = Math.max(1, Math.ceil(vendasFiltradas.length / VENDAS_HIER_PAGE_SIZE));
  const pageClamped = Math.min(page, totalPages - 1);
  const vendasPage = vendasFiltradas.slice(pageClamped * VENDAS_HIER_PAGE_SIZE, pageClamped * VENDAS_HIER_PAGE_SIZE + VENDAS_HIER_PAGE_SIZE);

  const filtrosPendentes = draftFiltroStatus !== filtroStatus || draftFiltroLoja !== filtroLoja || draftBusca !== busca;
  const filtroAtivo = filtroStatus !== "vendido_pendente" || filtroLoja !== "todas" || !!busca.trim();

  function aplicarFiltros(e) {
    if (e) e.preventDefault();
    setFiltroStatus(draftFiltroStatus);
    setFiltroLoja(draftFiltroLoja);
    setBusca(draftBusca);
    setPage(0);
  }

  function limparFiltros() {
    setDraftFiltroStatus("vendido_pendente"); setDraftFiltroLoja("todas"); setDraftBusca("");
    setFiltroStatus("vendido_pendente"); setFiltroLoja("todas"); setBusca("");
    setPage(0);
  }

  function openEdit(lead) {
    setEditModal(lead);
    setENome(lead.nome_completo || "");
    setETelefone(lead.telefone || "");
    setEEndereco(lead.endereco || "");
    setEEmail(lead.email || "");
    setEDataLigacao(lead.data_ligacao || "");
    setEValor(lead.valor != null ? String(lead.valor) : "");
    setECategoriaId(lead.categoria_produto_id || "");
    setEObs(lead.observacoes || "");
  }

  async function saveEdit() {
    if (!editModal) return;
    setESaving(true);
    const { error } = await supabase
      .from("crm_leads")
      .update({
        nome_completo: eNome.trim(),
        telefone: eTelefone.trim(),
        endereco: eEndereco.trim() || null,
        email: eEmail.trim() || null,
        data_ligacao: eDataLigacao || null,
        valor: eValor === "" ? null : Number(eValor),
        categoria_produto_id: eCategoriaId || null,
        observacoes: eObs.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", editModal.id);
    setESaving(false);
    if (!error) {
      setEditModal(null);
      notifySaved("Venda atualizada com sucesso.");
      await load();
    }
  }

  if (loading) {
    return <p className="text-xs text-muted py-10 text-center flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> carregando…</p>;
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-navy flex items-center gap-2">
          <Coins size={22} className="text-orange" /> Vendas
        </h1>
        <p className="text-xs text-muted mt-1">
          Aprovar, recusar ou editar uma venda aguardando confirmação é exclusivo do administrativo — aqui você só visualiza a fila pendente. Vendas já confirmadas podem ser editadas.
        </p>
      </div>

      <div className="card">
        <form onSubmit={aplicarFiltros} className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="label">Buscar</label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input className="input !pl-9" placeholder="nome ou telefone" value={draftBusca} onChange={(e) => setDraftBusca(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="label">Loja</label>
            <SelectField className="w-full" value={draftFiltroLoja} onChange={(e) => setDraftFiltroLoja(e.target.value)}>
              <option value="todas">Todas as lojas</option>
              {lojas.map((l) => <option key={l.loja_id} value={l.loja_id}>{l.loja_name}</option>)}
            </SelectField>
          </div>
          <div>
            <label className="label">Status</label>
            <SelectField className="w-full" value={draftFiltroStatus} onChange={(e) => setDraftFiltroStatus(e.target.value)}>
              <option value="vendido_pendente">Aguardando confirmação</option>
              <option value="vendido">Vendido</option>
              <option value="todos">Todos</option>
              <option value="novo">Novo</option>
              <option value="agendado">Agendado</option>
              <option value="follow_up">Follow-up</option>
              <option value="perdido">Perdido</option>
              <option value="em_negociacao">Em negociação</option>
              <option value="cancelado">Cancelado</option>
            </SelectField>
          </div>
          <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-3">
            <button type="submit" className="btn !py-1.5 !text-xs whitespace-nowrap">Aplicar filtros</button>
            {(filtroAtivo || filtrosPendentes) && (
              <button type="button" onClick={limparFiltros} className="text-[11px] font-bold uppercase tracking-wider text-muted hover:text-orange whitespace-nowrap">
                Limpar
              </button>
            )}
            {filtrosPendentes && <span className="text-[11px] text-warn">alterações pendentes — clique em Aplicar</span>}
          </div>
        </form>
      </div>

      <div className="card overflow-x-auto">
        <p className="label mb-3">{vendasFiltradas.length} venda(s)</p>
        {vendasFiltradas.length === 0 ? (
          <p className="text-sm text-muted py-4">Nenhuma venda encontrada com esse filtro.</p>
        ) : (
          <>
            <ul className="divide-y divide-line">
              {vendasPage.map((l) => (
                <li key={l.id} className="py-3">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-navy flex items-center gap-1.5 flex-wrap">
                        <span className="truncate">{l.nome_completo}</span>
                        <span className={`badge !text-[10px] shrink-0 ${VENDAS_HIER_STATUS_CHIP[l.status] || VENDAS_HIER_STATUS_CHIP.novo}`}>{VENDAS_HIER_STATUS_LABEL[l.status] || l.status}</span>
                      </p>
                      <p className="text-xs text-muted mt-0.5 flex items-center gap-3 flex-wrap">
                        <span>{empNameById[l.employee_id] || "—"}</span>
                        <span>{lojaNameById[l.loja_id] || "—"}</span>
                        <span>{l.telefone}</span>
                      </p>
                      {(l.status === "vendido" || l.status === "vendido_pendente") && (
                        <p className={`text-sm font-bold mt-1 ${l.status === "vendido" ? "text-success" : "text-orange"}`}>{formatBRL(l.valor)}</p>
                      )}
                      {l.status === "em_negociacao" && l.valor != null && <p className="text-sm font-bold mt-1 text-teal">Negociando {formatBRL(l.valor)}</p>}
                      {l.venda_motivo_recusa && <p className="text-[11px] text-danger mt-1">Recusada antes: {l.venda_motivo_recusa}</p>}
                    </div>
                    {l.status === "vendido" && manageableLojaIds.has(l.loja_id) && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button type="button" onClick={() => openEdit(l)} title="Editar venda" aria-label="Editar" className="p-1.5 rounded-lg border border-line text-muted hover:border-blue hover:text-blue transition-colors">
                          <Edit3 size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {totalPages > 1 && (
              <div className="flex items-center justify-between gap-2 mt-4">
                <button type="button" className="btn-outline !py-1.5 !px-3 !text-xs flex items-center gap-1" disabled={pageClamped === 0} onClick={() => setPage(pageClamped - 1)}>
                  <ChevronLeft size={14} /> Anterior
                </button>
                <span className="text-xs text-muted">Página {pageClamped + 1} de {totalPages}</span>
                <button type="button" className="btn-outline !py-1.5 !px-3 !text-xs flex items-center gap-1" disabled={pageClamped >= totalPages - 1} onClick={() => setPage(pageClamped + 1)}>
                  Próxima <ChevronRight size={14} />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {editModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <div className="card max-w-sm w-full max-h-[85vh] overflow-y-auto animate-bounce-in border-blue/30">
            <h2 className="text-lg font-extrabold text-navy flex items-center gap-2"><Edit3 className="text-blue" size={20} /> Editar venda</h2>
            <p className="text-[11px] text-muted mt-1">Venda já confirmada — a edição fica registrada com seu nome e horário.</p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="label">Nome completo</label>
                <input className="input" value={eNome} onChange={(e) => setENome(e.target.value)} maxLength={60} />
              </div>
              <div>
                <label className="label">Telefone</label>
                <PhoneInput value={eTelefone} onChange={setETelefone} />
              </div>
              <div>
                <label className="label">Endereço</label>
                <input className="input" value={eEndereco} onChange={(e) => setEEndereco(e.target.value)} maxLength={120} />
              </div>
              <div>
                <label className="label">E-mail</label>
                <input type="email" className="input" value={eEmail} onChange={(e) => setEEmail(e.target.value)} />
              </div>
              <div>
                <label className="label">Data da ligação</label>
                <input type="date" className="input date-input" value={eDataLigacao} onChange={(e) => setEDataLigacao(e.target.value)} />
              </div>
              <div>
                <label className="label">Valor da venda</label>
                <CurrencyInput value={eValor} onChange={setEValor} />
              </div>
              <div>
                <label className="label">Categoria</label>
                <SelectField className="w-full" value={eCategoriaId} onChange={(e) => setECategoriaId(e.target.value)}>
                  <option value="">— selecione —</option>
                  {produtoCategorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </SelectField>
              </div>
              <div>
                <label className="label">Observações</label>
                <textarea className="input" rows={2} value={eObs} onChange={(e) => setEObs(e.target.value)} />
              </div>
            </div>
            <div className="flex gap-2 mt-5">
              <button className="btn-outline flex-1" onClick={() => setEditModal(null)}>Cancelar</button>
              <button className="btn flex-1" disabled={eSaving} onClick={saveEdit}>{eSaving ? "Salvando…" : "Salvar"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Aba exclusiva do sócio: cadastra supervisores e define quais lojas cada um enxerga (ver/gerenciar).
// Passa tudo por /api/admin/hierarchy-access porque profiles/loja_access de terceiros não são
// visíveis via RLS direta no cliente — só o Master Admin tem esse privilégio de leitura ampla.
function SupervisoresTab({ empresaId, lojas, isConsorcio = false }) {
  const notifySaved = useSavedNotice();
  const [loading, setLoading] = useState(true);
  const [supervisores, setSupervisores] = useState([]);
  const [access, setAccess] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [togglingKey, setTogglingKey] = useState(null);
  const [confirmToggleSup, setConfirmToggleSup] = useState(null);

  const [showForm, setShowForm] = useState(false);
  // 2026-07-21: "administrativo" (exclusivo de consórcio) cadastra pelo mesmo formulário —
  // reaproveita a mesma UI de vínculo a múltiplas lojas do supervisor, só sem o toggle ver/gerenciar
  // (administrativo não gerencia loja, só confirma vendas — permission fica sempre 'ver').
  const [roleType, setRoleType] = useState("supervisor");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [picked, setPicked] = useState({});
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState("");
  const roleLabel = roleType === "administrativo" ? "administrativo" : "supervisor";

  const load = async () => {
    setLoading(true);
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch("/api/admin/hierarchy-access", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ action: "list", empresaId }),
    });
    const json = await res.json();
    if (res.ok) {
      setSupervisores(json.supervisores || []);
      setAccess(json.access || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function togglePicked(lojaId) {
    setPicked((p) => {
      const next = { ...p };
      if (next[lojaId]) delete next[lojaId];
      else next[lojaId] = "ver";
      return next;
    });
  }

  function switchRoleType(next) {
    setRoleType(next);
    // administrativo não tem toggle ver/gerenciar — normaliza qualquer seleção já feita pra 'ver'.
    if (next === "administrativo") {
      setPicked((p) => {
        const flat = {};
        Object.keys(p).forEach((k) => { flat[k] = "ver"; });
        return flat;
      });
    }
  }

  function setPickedPermission(lojaId, permission) {
    setPicked((p) => ({ ...p, [lojaId]: permission }));
  }

  async function createSupervisor(e) {
    e.preventDefault();
    const selected = Object.entries(picked).map(([lojaId, permission]) => ({ lojaId, permission: roleType === "administrativo" ? "ver" : permission }));
    if (!fullName.trim() || selected.length === 0) {
      setMsg("Erro: preencha o nome e selecione ao menos uma loja.");
      return;
    }
    setCreating(true);
    setMsg("");
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch("/api/admin/create-hierarchy", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ role: roleType, empresaId, fullName: fullName.trim(), username: username.trim(), lojaAccess: selected }),
    });
    const json = await res.json();
    setCreating(false);
    if (!res.ok) {
      setMsg("Erro: " + (json.error || "não foi possível criar."));
      return;
    }
    const roleLabel = roleType === "administrativo" ? "Administrativo" : "Supervisor";
    setMsg(
      json.pending
        ? `Cadastro enviado! Usuário: ${json.username}${json.defaultPassword ? ` · senha padrão: ${json.defaultPassword}` : ""}. Aguardando aprovação do Master Admin antes de conseguir acessar.`
        : `${roleLabel} criado! Usuário: ${json.username}${json.defaultPassword ? ` · senha padrão: ${json.defaultPassword}` : ""}`
    );
    setFullName(""); setUsername(""); setPicked({});
    setShowForm(false);
    await load();
  }

  async function setAccessFor(supervisorId, lojaId, permission) {
    const key = `${supervisorId}-${lojaId}`;
    setTogglingKey(key);
    const { data: { session } } = await supabase.auth.getSession();
    await fetch("/api/admin/hierarchy-access", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ action: "setAccess", supervisorId, lojaId, permission, empresaId }),
    });
    setTogglingKey(null);
    await load();
  }

  async function toggleActive(sup) {
    const nextActive = !sup.active;
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch("/api/admin/update-employee", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ employeeId: sup.id, newActive: nextActive }),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      throw new Error(json.error || "não foi possível atualizar.");
    }
    notifySaved(`${sup.full_name} ${nextActive ? "ativado(a)" : "desativado(a)"} com sucesso.`);
    await load();
  }

  if (loading) {
    return <p className="text-xs text-muted py-10 text-center flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> carregando…</p>;
  }

  return (
    <div className="space-y-6">
      <div className="card">
        <button type="button" onClick={() => setShowForm((v) => !v)} className="w-full flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 whitespace-nowrap m-0 text-xs uppercase tracking-wider text-muted font-bold">
            <ShieldCheck size={14} className="shrink-0" /> {isConsorcio ? "Novo supervisor / administrativo" : "Novo supervisor"}
          </p>
          {showForm ? <ChevronUp size={15} className="text-muted" /> : <ChevronDown size={15} className="text-muted" />}
        </button>
        {showForm && (
          lojas.length === 0 ? (
            <p className="text-xs text-muted mt-2">Cadastre uma loja antes de incluir um supervisor.</p>
          ) : (
            <form onSubmit={createSupervisor} className="mt-3 space-y-3">
              {isConsorcio && (
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-muted font-bold mb-1.5">Papel</p>
                  <div className="flex items-center gap-1.5">
                    {[{ key: "supervisor", label: "Supervisor" }, { key: "administrativo", label: "Administrativo" }].map((opt) => (
                      <button
                        type="button"
                        key={opt.key}
                        onClick={() => switchRoleType(opt.key)}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors border ${
                          roleType === opt.key ? "bg-navyfixed text-white border-navyfixed" : "border-line text-muted hover:border-navy"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {roleType === "administrativo" && (
                    <p className="text-[11px] text-muted mt-1.5">Confirma/recusa vendas e vê metas e dados de vendas das lojas atribuídas — não gerencia tarefas, advertências, premiações nem colaboradores.</p>
                  )}
                </div>
              )}
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="label">Nome completo</label>
                  <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
                </div>
                <div>
                  <label className="label">Usuário (id de login)</label>
                  <input className="input" placeholder="gerado automaticamente se vazio" value={username} onChange={(e) => setUsername(e.target.value)} />
                </div>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted font-bold mb-1.5">Lojas com acesso</p>
                <div className="space-y-1.5">
                  {lojas.map((l) => {
                    const perm = picked[l.loja_id];
                    return (
                      <div key={l.loja_id} className="flex items-center justify-between gap-2 text-sm">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input type="checkbox" checked={!!perm} onChange={() => togglePicked(l.loja_id)} />
                          {l.loja_name}
                        </label>
                        {perm && roleType !== "administrativo" && (
                          <div className="flex items-center gap-1">
                            {["ver", "gerenciar"].map((opt) => (
                              <button
                                type="button"
                                key={opt}
                                onClick={() => setPickedPermission(l.loja_id, opt)}
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border transition-colors ${
                                  perm === opt ? "bg-navyfixed text-white border-navyfixed" : "border-line text-muted hover:border-navy"
                                }`}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
              <button className="btn" type="submit" disabled={creating}>{creating ? "Criando…" : `Criar ${roleLabel}`}</button>
              <p className="text-[11px] text-muted">A senha padrão (123456789) é definida automaticamente. Troca no primeiro acesso.</p>
            </form>
          )
        )}
        {msg && (
          <p className="text-xs text-muted mt-2">{msg}</p>
        )}
      </div>

      {[
        { role: "supervisor", label: "Supervisores" },
        ...(isConsorcio ? [{ role: "administrativo", label: "Administrativos" }] : []),
      ].map(({ role: groupRole, label }) => {
        const group = supervisores.filter((s) => (s.role || "supervisor") === groupRole);
        return (
          <div className="card" key={groupRole}>
            <p className="label mb-3 flex items-center gap-1.5"><ShieldCheck size={14} /> {label} ({group.length})</p>
            {group.length === 0 && <p className="text-sm text-muted">Nenhum(a) {groupRole === "administrativo" ? "administrativo" : "supervisor"} cadastrado(a) ainda.</p>}
            <div className="space-y-2">
              {group.map((sup) => {
                const supAccess = access.filter((a) => a.profile_id === sup.id);
                const isOpen = openId === sup.id;
                const isAdministrativo = groupRole === "administrativo";
                return (
                  <div key={sup.id} className="border-b border-line last:border-0 pb-2">
                    <button
                      onClick={() => setOpenId(isOpen ? null : sup.id)}
                      className="w-full text-sm flex items-center justify-between gap-2 py-1.5 hover:text-gold transition-colors"
                    >
                      <span className="flex items-center gap-1.5 flex-wrap">
                        <span className={`font-medium ${sup.active === false ? "text-muted line-through" : "text-navy"}`}>{sup.full_name}</span>
                        <span className="text-muted text-xs">({sup.username})</span>
                        {!sup.active && <span className="badge bg-line text-muted">inativo</span>}
                      </span>
                      <Eye size={13} className="text-muted" />
                    </button>
                    {isOpen && (
                      <div className="mt-2 space-y-3">
                        <div className="flex flex-wrap gap-1.5">
                          {supAccess.length === 0 && <p className="text-[11px] text-muted">sem lojas atribuídas</p>}
                          {supAccess.map((a) => {
                            const loja = lojas.find((l) => l.loja_id === a.loja_id);
                            const isManage = a.permission === "gerenciar";
                            const key = `${sup.id}-${a.loja_id}`;
                            return (
                              <span key={a.loja_id} className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={togglingKey === key || isAdministrativo}
                                  onClick={() => !isAdministrativo && setAccessFor(sup.id, a.loja_id, isManage ? "ver" : "gerenciar")}
                                  title={isAdministrativo ? undefined : "Clique para alternar entre ver e gerenciar"}
                                  className={`badge transition-colors active:scale-95 ${
                                    isManage ? "bg-gold/15 text-gold hover:bg-gold/25" : "bg-teal/10 text-teal hover:bg-teal/20"
                                  } ${isAdministrativo ? "cursor-default" : ""}`}
                                >
                                  <Store size={10} /> {loja?.loja_name || "loja"}{isAdministrativo ? "" : ` · ${isManage ? "gerenciar" : "ver"}`} {!isAdministrativo && <ArrowLeftRight size={10} />}
                                </button>
                                <button
                                  type="button"
                                  disabled={togglingKey === key}
                                  onClick={() => setAccessFor(sup.id, a.loja_id, null)}
                                  title="Remover acesso a essa loja"
                                  className="text-muted hover:text-danger"
                                >
                                  <X size={12} />
                                </button>
                              </span>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {lojas.filter((l) => !supAccess.some((a) => a.loja_id === l.loja_id)).map((l) => (
                            <button
                              key={l.loja_id}
                              type="button"
                              onClick={() => setAccessFor(sup.id, l.loja_id, "ver")}
                              className="badge bg-line text-muted hover:bg-line/70 flex items-center gap-1"
                            >
                              <Plus size={10} /> {l.loja_name}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => setConfirmToggleSup(sup)}
                            title={sup.active ? "Desativar" : "Ativar"}
                            aria-label={sup.active ? "Desativar" : "Ativar"}
                            className={`p-1.5 rounded-lg hover:bg-line/60 transition-colors ${sup.active ? "text-muted hover:text-navy" : "text-danger"}`}
                          >
                            <Power size={14} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      <ConfirmModal
        open={!!confirmToggleSup}
        title={`${confirmToggleSup?.active ? "Desativar" : "Ativar"} ${confirmToggleSup?.full_name || ""}?`}
        message={confirmToggleSup?.active ? "A pessoa perde o acesso até você reativar." : "A pessoa recupera o acesso imediatamente."}
        confirmLabel={confirmToggleSup?.active ? "Desativar" : "Ativar"}
        danger={!!confirmToggleSup?.active}
        onConfirm={async () => { await toggleActive(confirmToggleSup); setConfirmToggleSup(null); }}
        onCancel={() => setConfirmToggleSup(null)}
      />
    </div>
  );
}
