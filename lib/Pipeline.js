"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { RefreshCw, CalendarPlus, XCircle, Clock, Handshake, CheckCircle2, RotateCcw, PhoneOff, History, MessageSquarePlus } from "lucide-react";
import { supabase } from "./supabaseClient";
import { fetchAllRows } from "./fetchAllRows";
import Avatar from "./Avatar";
import SelectField from "./SelectField";
import { CurrencyInput, ClearableDateInput } from "./MaskedInputs";
import { formatBRL } from "./scoring";
import { useSavedNotice } from "./SavedNotice";
import LeadHistoryPanel from "./LeadHistoryPanel";
import { useLeadListas, ListaFilterSelect, matchesListaFilter, ListaChip } from "./leadListas";
import { ReuniaoTipoPicker, NaoCompareceuModal, REUNIAO_TIPO_LABEL } from "./leadShared";

// 2026-08-08 — aba Pipeline (pedido do Felipe): visão em quadro (Kanban) do funil de leads,
// arrastar o card entre colunas em vez de clicar em botão. Escondida em telas pequenas
// (hideOnMobile em AppShell.js) — este componente nem monta lá. 2026-08-09: passou a aparecer
// também em tablet (iPad) na horizontal, não só desktop de verdade (ver AppShell.js — regra agora
// é largura≥1024px E orientação paisagem, não só largura).
//
// 2026-08-09 (pedido do Felipe, iPad): o Safari do iPad (iPadOS 15+) só dispara o evento NATIVO de
// arrastar (`draggable`/`dragstart`/`onDrop`) com mouse, trackpad ou Apple Pencil — dedo não
// funciona, limitação do WebKit, não dá pra contornar com o HTML5 DnD puro. Por isso o card
// arrastável também escuta `onTouchStart/onTouchMove/onTouchEnd` e reimplementa o arraste na mão:
// segue o dedo com `transform: translate3d` e usa `document.elementFromPoint` (mirado no atributo
// `data-col-key` de cada coluna) pra descobrir em qual coluna o dedo está solto. As duas vias
// (mouse/trackpad via DnD nativo, dedo via touch simulado) convergem pra mesma função `moveLeadTo`,
// que abre o mesmo modal de confirmação de sempre (data/hora, feedback, valor) — nada muda de
// status sem esse passo. Primeira tentativa tinha um botão "Mover para" (toque abria uma lista de
// destinos) como alternativa ao arraste — removido a pedido do Felipe ("ficou poluído"), ele queria
// arrastar de verdade, não um menu de botões.
//
// Componente 100% autocontido de propósito (mesmo padrão de LeadsTab/VendasTab em
// GerenteViewConsorcio.js e AdministrativoView.js): busca os próprios leads via employeeIds OU
// lojaId, sem depender do estado interno de quem o usa. Isso permite plugar o Pipeline em 5 telas
// diferentes (gerente, supervisor/sócio/master, administrativo, colaborador) só variando o escopo
// da query, sem duplicar a lógica de quadro/drag em cada uma.
//
// Regras de arraste (mesmas guardas que já existem no Funil de ConsorcioDashboard.js/
// ColaboradorViewConsorcio.js — não são reinventadas aqui, só viram destino de "soltar o card" em
// vez de clique de botão):
// - Nunca dá pra arrastar PARA "Vendido" — ninguém faz esse pulo. O card só chega lá sozinho quando
//   o Administrativo aprova em outro lugar (aba Vendas) e o quadro atualiza na atualização automática.
// - Soltar em "Aguardando confirmação" abre o mesmo modal de valor+categoria que o botão "Vendido"
//   já abria — e por baixo continua gravando status 'vendido_pendente', nunca 'vendido' direto.
// - Soltar em "Agendado" abre o mesmo modal de data/hora de sempre.
// - Card em "Aguardando confirmação"/"Vendido"/"Cancelado" não é arrastável (mesma trava de
//   canAgendar/canResolve do ManagerLeadRow).
// - Card em "Perdido" só pode ser arrastado de volta pra "Agendado" (reviver o lead).
//
// 2026-08-10 (pedido do Felipe): novo status "Sem contato", separado de "Perdido" — quando um
// lead ainda em "Novo" (nunca teve nenhuma movimentação) é marcado como perdido, o sistema grava
// 'sem_contato' em vez de 'perdido' automaticamente, sem pedir nada extra pro colaborador (a
// decisão de "de onde ele estava" já basta). Isso acontece dentro de `openResolve` — todo o resto
// do fluxo (botão, modal, drag) continua igual, só o status final gravado muda. Se o lead já tinha
// saído de "Novo" (agendado, follow-up, em negociação) antes de ser marcado perdido, vai pro
// "Perdido" de sempre — a régua olha só o status NO MOMENTO do clique, não o histórico completo.
//
// 2026-09-05 (pedido do Felipe): "Sem contato" também virou destino de arraste manual — mas só
// a partir de "Novo" (mesma régua do botão "Não atendido" em ConsorcioDashboard.js/LeadsTab, que
// só aparece quando `l.status === "novo"`); de agendado/follow-up/em negociação em diante, "sem
// contato" continua não fazendo sentido (já houve contato/movimentação), então nem aparece como
// alvo de soltar o card ali. `openResolve(lead, "sem_contato")` grava o status final direto, sem
// passar pela pergunta "conseguiu contato" do modal de "Perdido" — não precisa perguntar de novo o
// que o próprio ato de soltar em "Sem contato" já responde.
//
// 2026-08-11 (pedido do Felipe): cada coluna rola por dentro dela mesma (`max-h-[65vh]
// overflow-y-auto` no container dos cards) em vez de empurrar a página inteira pra baixo conforme
// os leads acumulam — mesmo padrão de qualquer quadro Kanban (Trello, Jira). O quadro continua
// "de relance" mesmo com uma coluna cheia; só ela ganha barra de rolagem própria.
//
// Atualização automática: por foco de aba + intervalo (não é tempo real via realtime/websocket —
// decisão explícita do Felipe, mais simples de manter). Cobre tanto mudança feita aqui quanto em
// qualquer outro lugar do sistema (funil, tela do colaborador, aprovação do administrativo).
const AUTO_REFRESH_MS = 25000;

const STATUS_LABEL = {
  novo: "Novo",
  agendado: "Agendado",
  follow_up: "Follow-up",
  perdido: "Perdido",
  sem_contato: "Sem contato",
  vendido_pendente: "Aguardando confirmação",
  vendido: "Vendido",
  em_negociacao: "Em negociação",
  nao_compareceu: "Não compareceu",
};

// 2026-08-08 (pedido do Felipe, aprovado por mockup): cor de destaque por etapa — mesma paleta que
// já existe hoje nos chips de status do Funil (STATUS_CHIP_DARK em ConsorcioDashboard.js/
// GerenteViewConsorcio.js/AdministrativoView.js), só reaplicada aqui como acento de coluna em vez
// de chip de linha. "Novo" fica neutro de propósito (não é bom nem ruim, só ainda não trabalhado).
const COLUMN_COLOR = {
  novo: "#5F6B7A",
  agendado: "#2563eb",
  follow_up: "#d97706",
  em_negociacao: "#0d9488",
  vendido_pendente: "#f97316",
  vendido: "#16a34a",
  perdido: "#dc2626",
  sem_contato: "#64748b",
  nao_compareceu: "#e08a63",
};

function baseColumns() {
  // 2026-08-12 (pedido do Felipe): "Sem contato" e "Perdido" deixaram de ficar atrás do toggle
  // "Mostrar perdidos" (removido) — agora são colunas fixas, sempre visíveis (são desfechos
  // terminais negativos, não etapas de progresso do funil).
  // 2026-09-05 (pedido do Felipe): "Sem contato" passou por 2 posições no mesmo dia. Primeiro foi
  // pra logo depois de "Follow-up" (perto de onde ela de fato acontece no fluxo — só é alcançável
  // a partir de "Novo", ver `validDropTargets`). Ao revisar com o Felipe (ele perguntou "a ordem
  // está certa?"), ficou claro que isso quebrava a leitura de esquerda→direita = progresso: "Sem
  // contato" é um desfecho terminal negativo igual "Perdido" (nenhum dos dois avança pra mais
  // nada além de voltar pra "Agendado"), mas ficava emparedado no meio da sequência ativa
  // (Follow-up → Em negociação → Vendido). Mostrei 3 opções num mockup e o Felipe escolheu
  // agrupar os dois desfechos negativos no fim — sequência ativa contígua (Novo → Agendado →
  // Follow-up → Em negociação → Aguardando confirmação → Vendido), com os 2 terminais negativos
  // (Sem contato, Perdido) juntos por último.
  return [
    { key: "novo", label: "Novo" },
    { key: "agendado", label: "Agendado" },
    // 2026-12-06 (pedido do Felipe): cliente não apareceu na reunião. Só chega aqui vindo de
    // "Agendado" (motivo opcional) e pode voltar pra "Agendado" (remarcar).
    { key: "nao_compareceu", label: "Não compareceu" },
    { key: "follow_up", label: "Follow-up" },
    { key: "em_negociacao", label: "Em negociação" },
    { key: "vendido_pendente", label: "Aguardando confirmação" },
    { key: "vendido", label: "Vendido" },
    { key: "sem_contato", label: "Sem contato" },
    { key: "perdido", label: "Perdido" },
  ];
}

function isDraggable(lead) {
  return lead.status !== "vendido" && lead.status !== "vendido_pendente" && lead.status !== "cancelado";
}

function validDropTargets(lead) {
  if (!lead) return [];
  if (lead.status === "perdido" || lead.status === "sem_contato") return ["agendado"];
  const targets = ["novo", "agendado", "follow_up", "em_negociacao", "vendido_pendente", "perdido"];
  if (lead.status === "agendado") targets.push("nao_compareceu");
  // "Sem contato" só faz sentido vindo de "Novo" — mesma régua do botão "Não atendido" em
  // ConsorcioDashboard.js/LeadsTab, que só aparece quando `l.status === "novo"`.
  if (lead.status === "novo") targets.push("sem_contato");
  return targets;
}

function fmtAgendamento(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
}

export default function Pipeline({ employeeIds, lojaId, employees = [], empresaId, canManage = false, showResponsavel = true }) {
  const notifySaved = useSavedNotice();
  const [leads, setLeads] = useState([]);
  const [produtoCategorias, setProdutoCategorias] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterEmployeeId, setFilterEmployeeId] = useState("");
  // 2026-09-24 (pedido do Felipe): filtro por lista de origem do lead (ver lib/leadListas.js).
  const [filterListaId, setFilterListaId] = useState("");
  const { listas } = useLeadListas(empresaId);
  const listaNameById = {};
  listas.forEach((l) => { listaNameById[l.id] = l.nome; });
  const [refreshing, setRefreshing] = useState(false);
  const [justRefreshed, setJustRefreshed] = useState(false);
  const refreshFlashRef = useRef(null);
  const empScopeKey = (employeeIds || []).join(",");
  // 2026-09-04 (pedido do Felipe): ícone de histórico/observações em cada card — mesmo painel
  // compartilhado da aba Leads (ver LeadHistoryPanel.js).
  const [historyLead, setHistoryLead] = useState(null);

  const employeeNameById = {};
  employees.forEach((e) => { employeeNameById[e.id] = e.full_name; });

  const loadLeads = useCallback(async () => {
    if (!(employeeIds && employeeIds.length) && !lojaId) { setLeads([]); setLoading(false); return; }
    const { data } = await fetchAllRows(() => {
      const q = supabase.from("crm_leads").select("*").order("created_at", { ascending: false });
      return employeeIds && employeeIds.length ? q.in("employee_id", employeeIds) : q.eq("loja_id", lojaId);
    });
    setLeads(data || []);
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empScopeKey, lojaId]);

  useEffect(() => {
    if (!empresaId) return;
    (async () => {
      const { data } = await supabase.from("consorcio_produto_categorias").select("*").eq("empresa_id", empresaId).eq("active", true).order("nome");
      setProdutoCategorias(data || []);
    })();
  }, [empresaId]);

  // Atualização automática (não realtime): recarrega ao montar, a cada AUTO_REFRESH_MS, e toda vez
  // que a aba do navegador ganha foco de novo — cobre "mudou em qualquer outro lugar do sistema".
  useEffect(() => {
    setLoading(true);
    loadLeads();
    const interval = setInterval(loadLeads, AUTO_REFRESH_MS);
    function onFocus() { loadLeads(); }
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(interval); window.removeEventListener("focus", onFocus); };
  }, [loadLeads]);

  // 2026-08-09 (pedido do Felipe): botão de atualizar manual, além do automático acima — mesma
  // função `loadLeads`, com spin no ícone durante a busca e, ao terminar, um check verde piscando
  // por 1,2s (`justRefreshed`) como confirmação visual de que atualizou.
  async function handleManualRefresh() {
    setRefreshing(true);
    await loadLeads();
    setRefreshing(false);
    setJustRefreshed(true);
    if (refreshFlashRef.current) clearTimeout(refreshFlashRef.current);
    refreshFlashRef.current = setTimeout(() => setJustRefreshed(false), 1200);
  }

  useEffect(() => {
    return () => { if (refreshFlashRef.current) clearTimeout(refreshFlashRef.current); };
  }, []);

  // ---- agendar / resolver (mesma lógica/modais do Funil em ConsorcioDashboard.js, copiada de
  // propósito em vez de importada — Pipeline precisa ficar isolado, mesmo padrão de duplicação já
  // usado entre ColaboradorViewConsorcio.js/GerenteViewConsorcio.js/ConsorcioDashboard.js pra não
  // arriscar quebrar o Funil, que já funciona, ao mexer aqui) ----
  const [agendarModal, setAgendarModal] = useState(null);
  const [agendarData, setAgendarData] = useState("");
  const [agendarHora, setAgendarHora] = useState("");
  const [agendarSaving, setAgendarSaving] = useState(false);
  const [agendarTipo, setAgendarTipo] = useState("");
  const [naoCompLead, setNaoCompLead] = useState(null);

  const [resolveModal, setResolveModal] = useState(null); // { lead, type }
  const [resolveFeedback, setResolveFeedback] = useState("");
  const [resolveValor, setResolveValor] = useState("");
  const [resolveCategoriaId, setResolveCategoriaId] = useState("");
  const [resolveObs, setResolveObs] = useState("");
  const [resolveSaving, setResolveSaving] = useState(false);
  const [agendarError, setAgendarError] = useState("");
  const [resolveError, setResolveError] = useState("");
  // 2026-08-12 (pedido do Felipe): a conversão automática "novo -> perdido vira sem_contato" tinha
  // um furo — um colaborador pode ligar, CONSEGUIR contato, o cliente não demonstrar interesse, e o
  // lead nunca ter saído de "novo" (não existe etapa intermediária pra "contato feito, ainda
  // decidindo"). Isso cairia errado em "sem contato" mesmo tendo havido contato de verdade. Fix:
  // só perguntar quando é realmente ambíguo (lead ainda em "novo" no momento de marcar perdido) —
  // se já tinha saído de "novo" (agendado/negociação/follow-up), contato já é certeza, continua 100%
  // automático sem perguntar nada. `resolveContatoFeito` default false = "não consegui contato"
  // (mesmo comportamento de antes se o colaborador não mexer no campo).
  const [resolveContatoFeito, setResolveContatoFeito] = useState(false);

  // 2026-09-05 (pedido do Felipe): observação em massa por etapa — em vez de abrir lead por lead
  // no histórico (LeadHistoryPanel.js) pra escrever a mesma coisa em cada um, um ícone no
  // cabeçalho da coluna deixa escrever uma vez só e aplicar em todos os leads QUE ESTÃO VISÍVEIS
  // naquela coluna no momento (respeita o filtro de colaborador já existente no topo do quadro —
  // decisão explícita: se o filtro está escondendo leads de outro colaborador, a observação não
  // deve vazar pra eles). `bulkNoteLeads` guarda a lista (id/empresa_id/loja_id) capturada na hora
  // de ABRIR o modal — se o quadro recarregar sozinho (auto-refresh) enquanto o modal ainda está
  // aberto, a observação continua valendo pro grupo que o usuário efetivamente viu e confirmou,
  // não por um grupo diferente que possa ter mudado por baixo. Grava em `crm_lead_events` com
  // `event_type: 'nota'` — mesma tabela/evento do "Adicionar observação" de um lead só
  // (LeadHistoryPanel.js), só que um insert em lote em vez de um por vez.
  const [bulkNoteCol, setBulkNoteCol] = useState(null); // { key, label }
  const [bulkNoteLeads, setBulkNoteLeads] = useState([]);
  const [bulkNoteText, setBulkNoteText] = useState("");
  const [bulkNoteSaving, setBulkNoteSaving] = useState(false);
  const [bulkNoteError, setBulkNoteError] = useState("");

  function openBulkNote(col, colLeads) {
    setBulkNoteCol(col);
    setBulkNoteLeads(colLeads);
    setBulkNoteText("");
    setBulkNoteError("");
  }

  async function confirmBulkNote() {
    if (!bulkNoteCol || !bulkNoteText.trim() || !bulkNoteLeads.length) return;
    setBulkNoteSaving(true);
    setBulkNoteError("");
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      setBulkNoteSaving(false);
      setBulkNoteError("Sessão expirada — recarregue a página e tente de novo.");
      return;
    }
    const rows = bulkNoteLeads.map((lead) => ({
      lead_id: lead.id,
      empresa_id: lead.empresa_id,
      loja_id: lead.loja_id,
      event_type: "nota",
      observacoes: bulkNoteText.trim(),
      actor_id: session.user.id,
    }));
    const { error } = await supabase.from("crm_lead_events").insert(rows);
    setBulkNoteSaving(false);
    if (!error) {
      notifySaved(`Observação adicionada em ${rows.length} lead(s).`);
      setBulkNoteCol(null);
      setBulkNoteLeads([]);
      setBulkNoteText("");
    } else {
      setBulkNoteError("Não foi possível salvar. Tente novamente em alguns instantes.");
    }
  }

  function openAgendar(lead) {
    setAgendarModal(lead);
    setAgendarData("");
    setAgendarHora("");
    setAgendarError("");
    setAgendarTipo(lead?.reuniao_tipo || "");
  }

  async function confirmAgendar() {
    if (!agendarModal || !agendarData || !agendarHora || !agendarTipo) return;
    setAgendarSaving(true);
    setAgendarError("");
    // `valor` só pode ficar preenchido em em_negociacao/vendido/vendido_pendente (CHECK
    // crm_leads_vendido_shape_chk) — reagendar a partir de "em negociação" tem que limpar, senão
    // o banco recusa o update (foi exatamente o bug do Fernando Santos de Souza/Canaã: o mesmo
    // problema acontecia ao marcar como perdido a partir de em_negociacao, ver confirmResolve).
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
      await loadLeads();
    } else {
      setAgendarError("Não foi possível salvar. Tente novamente em alguns instantes.");
    }
  }

  function openResolve(lead, type) {
    setResolveModal({ lead, type });
    setResolveFeedback(lead.feedback || "");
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
      // Nenhuma venda fecha direto daqui — vira 'vendido_pendente' até o Administrativo confirmar
      // na aba Vendas. É esse mesmo evento (aprovar lá) que faz o card "pular" pra Vendido aqui.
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
      // (foi exatamente o bug do Fernando Santos de Souza/Canaã: marcar como perdido a partir de
      // em_negociacao violava a constraint e o "Salvando…" nunca terminava certo).
      // "novo" -> "perdido" só vira "sem_contato" se o colaborador confirmar que NUNCA conseguiu
      // contato (resolveContatoFeito=false, default) — se ele diz que conseguiu falar mas não teve
      // interesse, fica "perdido" mesmo (ver pergunta no modal abaixo).
      const finalStatus = type === "perdido" && lead.status === "novo" ? (resolveContatoFeito ? "perdido" : "sem_contato") : type;
      ({ error } = await supabase
        .from("crm_leads")
        .update({ status: finalStatus, valor: null, feedback: resolveFeedback.trim() || null, updated_at: new Date().toISOString() })
        .eq("id", lead.id));
    }
    setResolveSaving(false);
    if (!error) {
      setResolveModal(null);
      notifySaved("Lead atualizado com sucesso.");
      await loadLeads();
    } else {
      setResolveError("Não foi possível salvar. Tente novamente em alguns instantes.");
    }
  }

  // ---- arraste: DnD nativo (mouse/trackpad/Pencil) + touch simulado (dedo — ver comentário no
  // topo do arquivo). `draggingId`/`dragOverCol` são compartilhados pelas duas vias. ----
  const [draggingId, setDraggingId] = useState(null);
  const [dragOverCol, setDragOverCol] = useState(null);
  const [touchDelta, setTouchDelta] = useState({ x: 0, y: 0 });
  const touchStartRef = useRef(null);
  const draggingLead = leads.find((l) => l.id === draggingId) || null;
  // 2026-09-04 (pedido do Felipe): no iPad, tocar num card já armava o arrasto na hora (touchstart),
  // e o card ficava com touch-action:none o tempo todo enquanto arrastável — isso capturava
  // qualquer deslizar de dedo sobre um card como tentativa de arrastar, travando a rolagem normal
  // da coluna. Fix: press-and-hold — só arma o arrasto depois de ~1s parado no mesmo lugar; se a
  // pessoa soltar ou mover o dedo antes disso, cancela e deixa o navegador rolar normalmente (a
  // classe touch-none só entra DEPOIS que o arrasto arma de verdade, ver isBeingDragged no card).
  const LONG_PRESS_MS = 1000;
  const LONG_PRESS_MOVE_CANCEL_PX = 10;
  const longPressTimerRef = useRef(null);
  const longPressStartRef = useRef(null);

  function clearLongPress() {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  }

  function moveLeadTo(lead, colKey) {
    if (!lead || !validDropTargets(lead).includes(colKey) || colKey === lead.status) return;
    if (colKey === "agendado") openAgendar(lead);
    else if (colKey === "nao_compareceu") setNaoCompLead(lead);
    else if (colKey === "vendido_pendente") openResolve(lead, "vendido");
    else openResolve(lead, colKey);
  }

  function handleDrop(colKey) {
    const lead = draggingLead;
    setDraggingId(null);
    setDragOverCol(null);
    moveLeadTo(lead, colKey);
  }

  function handleTouchStart(e, lead, draggable) {
    if (!draggable) return;
    const t = e.touches[0];
    longPressStartRef.current = { x: t.clientX, y: t.clientY };
    clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      touchStartRef.current = { x: t.clientX, y: t.clientY };
      setTouchDelta({ x: 0, y: 0 });
      setDraggingId(lead.id);
    }, LONG_PRESS_MS);
  }

  function handleTouchMove(e) {
    // Ainda dentro do 1s de espera: se moveu o dedo além do limiar, é rolagem — cancela o
    // arrasto pendente e não mexe em mais nada (sem preventDefault em nenhum momento, o
    // navegador continua livre pra rolar a coluna normalmente).
    if (longPressTimerRef.current) {
      const t = e.touches[0];
      const dx = t.clientX - longPressStartRef.current.x;
      const dy = t.clientY - longPressStartRef.current.y;
      if (Math.hypot(dx, dy) > LONG_PRESS_MOVE_CANCEL_PX) clearLongPress();
      return;
    }
    if (!draggingId || !touchStartRef.current) return;
    const t = e.touches[0];
    setTouchDelta({ x: t.clientX - touchStartRef.current.x, y: t.clientY - touchStartRef.current.y });
    const el = document.elementFromPoint(t.clientX, t.clientY);
    const colEl = el && el.closest("[data-col-key]");
    setDragOverCol(colEl ? colEl.getAttribute("data-col-key") : null);
  }

  function handleTouchEnd() {
    clearLongPress();
    if (!draggingId) return;
    const lead = draggingLead;
    const colKey = dragOverCol;
    setDraggingId(null);
    setDragOverCol(null);
    setTouchDelta({ x: 0, y: 0 });
    touchStartRef.current = null;
    if (colKey) moveLeadTo(lead, colKey);
  }

  if (loading) {
    return <p className="text-xs text-muted py-10 text-center">carregando…</p>;
  }

  const columns = baseColumns();

  const visibleLeads = leads.filter((l) => (!filterEmployeeId || l.employee_id === filterEmployeeId) && matchesListaFilter(l, filterListaId));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          {showResponsavel && employees.length > 1 && (
            <SelectField value={filterEmployeeId} onChange={(e) => setFilterEmployeeId(e.target.value)} selectClassName="!text-[11px]">
              <option value="">Todos os colaboradores</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.full_name}</option>
              ))}
            </SelectField>
          )}
          <ListaFilterSelect listas={listas} value={filterListaId} onChange={setFilterListaId} selectClassName="!text-[11px]" />
        </div>
        <button
          type="button"
          onClick={handleManualRefresh}
          disabled={refreshing}
          title="Atualizar"
          aria-label="Atualizar"
          className={`inline-flex items-center justify-center w-7 h-7 rounded-full border transition-all duration-200 disabled:opacity-70 shrink-0 hover:scale-110 active:scale-90 ${
            justRefreshed ? "border-success/40 bg-success/10 text-success" : "border-line bg-surface text-muted hover:text-navy hover:border-gold/50 hover:bg-paper"
          }`}
        >
          {justRefreshed ? <CheckCircle2 size={13} /> : <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />}
        </button>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1">
        {columns.map((col) => {
          const cards = visibleLeads.filter((l) => l.status === col.key);
          const isValidTarget = draggingLead && validDropTargets(draggingLead).includes(col.key) && col.key !== draggingLead.status;
          const isHover = dragOverCol === col.key && isValidTarget;
          const color = COLUMN_COLOR[col.key] || "#5F6B7A";
          return (
            <div key={col.key} className="min-w-[220px] flex-1">
              <div className="flex items-center gap-2 mb-2 px-2 py-1.5 rounded-lg" style={{ background: `${color}1f` }}>
                <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: color }} />
                <span className="text-[11px] font-extrabold text-navy uppercase tracking-wide truncate">{col.label}</span>
                <button
                  type="button"
                  title={cards.length ? `Adicionar observação em todos os ${cards.length} lead(s) de "${col.label}"` : "Nenhum lead nessa etapa"}
                  aria-label="Adicionar observação em massa nessa etapa"
                  disabled={!cards.length}
                  onClick={() => openBulkNote(col, cards)}
                  className="shrink-0 p-1 -m-1 rounded-lg text-muted hover:text-navy hover:bg-surface/60 transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                >
                  <MessageSquarePlus size={13} />
                </button>
                <span className="ml-auto text-[10px] font-bold shrink-0" style={{ color }}>{cards.length}</span>
              </div>
              <div
                data-col-key={col.key}
                onDragOver={(e) => { if (isValidTarget) { e.preventDefault(); setDragOverCol(col.key); } }}
                onDragLeave={() => setDragOverCol((c) => (c === col.key ? null : c))}
                onDrop={(e) => { e.preventDefault(); handleDrop(col.key); }}
                className={`rounded-2xl p-2 min-h-[80px] max-h-[65vh] overflow-y-auto space-y-2 transition-colors ${isHover ? "bg-gold/15 border-2 border-dashed border-gold" : "bg-paper border-2 border-dashed border-transparent"}`}
              >
                {cards.length === 0 && <p className="text-[11px] text-muted text-center py-4">Nenhum lead aqui</p>}
                {cards.map((lead) => {
                  const draggable = canManage && isDraggable(lead);
                  const isBeingDragged = draggingId === lead.id;
                  return (
                    <div
                      key={lead.id}
                      draggable={draggable}
                      onDragStart={() => setDraggingId(lead.id)}
                      onDragEnd={() => { setDraggingId(null); setDragOverCol(null); }}
                      onTouchStart={(e) => handleTouchStart(e, lead, draggable)}
                      onTouchMove={handleTouchMove}
                      onTouchEnd={handleTouchEnd}
                      onTouchCancel={handleTouchEnd}
                      className={`card-dark !p-2.5 !rounded-xl transition-shadow ${draggable ? "cursor-grab active:cursor-grabbing" : ""} ${isBeingDragged ? "touch-none opacity-90 shadow-xl scale-[1.03]" : ""}`}
                      style={{
                        borderLeft: `3px solid ${color}`,
                        ...(isBeingDragged
                          ? { transform: `translate3d(${touchDelta.x}px, ${touchDelta.y}px, 0)`, position: "relative", zIndex: 50 }
                          : {}),
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <Avatar name={lead.nome_completo} size={24} />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-white truncate">{lead.nome_completo}</p>
                          {showResponsavel && <p className="text-[10px] text-goldlight truncate">{employeeNameById[lead.employee_id] || "—"}</p>}
                          {lead.lista_id && <ListaChip nome={listaNameById[lead.lista_id]} />}
                        </div>
                        <button
                          type="button"
                          title="Histórico e observações"
                          aria-label="Histórico e observações"
                          onClick={(e) => { e.stopPropagation(); setHistoryLead(lead); }}
                          onTouchStart={(e) => e.stopPropagation()}
                          onMouseDown={(e) => e.stopPropagation()}
                          className="shrink-0 p-1 -m-1 rounded-lg text-white/50 hover:text-white hover:bg-surface/10 transition-colors"
                        >
                          <History size={14} />
                        </button>
                      </div>
                      {(col.key === "agendado" || col.key === "nao_compareceu") && lead.agendamento_at && (
                        <p className="text-[10px] text-bluelight mt-1.5">{fmtAgendamento(lead.agendamento_at)}{lead.reuniao_tipo ? ` · ${REUNIAO_TIPO_LABEL[lead.reuniao_tipo].toLowerCase()}` : ""}</p>
                      )}
                      {(col.key === "em_negociacao" || col.key === "vendido_pendente" || col.key === "vendido") && lead.valor != null && (
                        <p className="text-[10px] font-bold text-goldlight mt-1.5">{formatBRL(lead.valor)}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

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

      {resolveModal && resolveModal.type !== "vendido" && resolveModal.type !== "em_negociacao" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <div className="card max-w-sm w-full animate-bounce-in border-gold/30">
            <h2 className="text-lg font-extrabold text-navy flex items-center gap-2">
              {resolveModal.type === "perdido" ? <XCircle className="text-danger" size={20} />
                : resolveModal.type === "sem_contato" ? <PhoneOff className="text-muted" size={20} />
                : resolveModal.type === "novo" ? <RotateCcw className="text-muted" size={20} />
                : <Clock className="text-warn" size={20} />}
              Marcar como {STATUS_LABEL[resolveModal.type].toLowerCase()}
            </h2>
            <p className="text-xs text-muted mt-1">{resolveModal.lead.nome_completo}</p>
            {resolveModal.type === "perdido" && resolveModal.lead.status === "novo" && (
              <div className="mt-4 rounded-xl bg-paper border border-line p-3">
                <p className="text-xs font-bold text-navy mb-2">Conseguiu falar com o cliente?</p>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-xs text-navy cursor-pointer">
                    <input type="radio" name="pipelineContatoFeito" checked={!resolveContatoFeito} onChange={() => setResolveContatoFeito(false)} />
                    Não, nunca consegui contato
                  </label>
                  <label className="flex items-center gap-2 text-xs text-navy cursor-pointer">
                    <input type="radio" name="pipelineContatoFeito" checked={resolveContatoFeito} onChange={() => setResolveContatoFeito(true)} />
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
              <button className="btn-outline flex-1" onClick={() => setResolveModal(null)}>Cancelar</button>
              <button className="btn flex-1" disabled={resolveSaving} onClick={confirmResolve}>{resolveSaving ? "Salvando…" : "Confirmar"}</button>
            </div>
          </div>
        </div>
      )}

      {bulkNoteCol && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navyfixed/70 p-6">
          <div className="card max-w-sm w-full animate-bounce-in">
            <h2 className="text-lg font-extrabold text-navy flex items-center gap-2">
              <MessageSquarePlus className="text-blue" size={20} /> Observação em massa
            </h2>
            <p className="text-xs text-muted mt-1">
              Vai ser adicionada no histórico de {bulkNoteLeads.length} lead(s) da etapa &ldquo;{bulkNoteCol.label}&rdquo;{filterEmployeeId || filterListaId ? " (respeitando os filtros atuais)" : ""}.
            </p>
            <div className="mt-4">
              <label className="label">Observação</label>
              <textarea
                className="input"
                rows={3}
                value={bulkNoteText}
                onChange={(e) => setBulkNoteText(e.target.value)}
                placeholder="Ex: todos aguardando retorno da campanha de outubro…"
                autoFocus
              />
            </div>
            {bulkNoteError && <p className="text-xs font-bold text-danger mt-3">{bulkNoteError}</p>}
            <div className="flex gap-2 mt-5">
              <button className="btn-outline flex-1" onClick={() => setBulkNoteCol(null)} disabled={bulkNoteSaving}>Cancelar</button>
              <button className="btn flex-1" disabled={bulkNoteSaving || !bulkNoteText.trim()} onClick={confirmBulkNote}>
                {bulkNoteSaving ? "Salvando…" : `Adicionar em ${bulkNoteLeads.length}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {naoCompLead && (
        <NaoCompareceuModal
          lead={naoCompLead}
          onClose={() => setNaoCompLead(null)}
          onDone={async () => { setNaoCompLead(null); notifySaved("Lead marcado como não compareceu."); await loadLeads(); }}
        />
      )}

      <LeadHistoryPanel lead={historyLead} onClose={() => setHistoryLead(null)} canManage={canManage} produtoCategorias={produtoCategorias} onChanged={loadLeads} />
    </div>
  );
}
