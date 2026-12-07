"use client";
// Peças compartilhadas do CRM de consórcio (2026-12-06, pedido do Felipe):
// - tipo da reunião (presencial/online) — obrigatório em todo agendamento novo; reuniões antigas
//   ficam sem tipo ("Não informado");
// - etapa "Não compareceu" — só a partir de "Agendado", motivo opcional;
// - etiqueta de papel de quem fez cada movimentação na linha do tempo.
// Um lugar só pra não divergir entre Pipeline, LeadHistoryPanel, funil, tela do colaborador,
// calendário e Remarketing.
import { useState } from "react";
import { MapPin, Video, UserX } from "lucide-react";
import { supabase } from "./supabaseClient";

export const REUNIAO_TIPO_LABEL = { presencial: "Presencial", online: "Online" };

// filtro de tipo: "" = todas, "presencial", "online", "nao_informado"
export const REUNIAO_TIPO_FILTER_OPTIONS = [
  { key: "", label: "Todas" },
  { key: "presencial", label: "Presencial" },
  { key: "online", label: "Online" },
  { key: "nao_informado", label: "Não informado" },
];

export function matchesReuniaoTipo(lead, filtro) {
  if (!filtro) return true;
  if (filtro === "nao_informado") return !lead.reuniao_tipo;
  return lead.reuniao_tipo === filtro;
}

export function ReuniaoTipoBadge({ tipo, showUnknown = false, className = "" }) {
  if (!tipo) {
    if (!showUnknown) return null;
    return <span className={`badge !text-[10px] bg-line text-muted ${className}`}>Não informado</span>;
  }
  const Icon = tipo === "online" ? Video : MapPin;
  const cls = tipo === "online" ? "bg-blue/15 text-blue" : "bg-gold/15 text-goldtext";
  return (
    <span className={`badge !text-[10px] inline-flex items-center gap-1 ${cls} ${className}`}>
      <Icon size={11} /> {REUNIAO_TIPO_LABEL[tipo]}
    </span>
  );
}

// Escolha obrigatória Presencial/Online nos modais de agendar.
export function ReuniaoTipoPicker({ value, onChange }) {
  const opts = [
    { key: "presencial", label: "Presencial", hint: "na loja", Icon: MapPin },
    { key: "online", label: "Online", hint: "vídeo / ligação", Icon: Video },
  ];
  return (
    <div>
      <p className="label">Tipo da reunião</p>
      <div role="radiogroup" aria-label="Tipo da reunião" className="grid grid-cols-2 gap-2">
        {opts.map(({ key, label, hint, Icon }) => {
          const on = value === key;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(key)}
              className={`flex flex-col items-center gap-1 rounded-2xl px-3 py-3 text-sm font-extrabold transition-all ${on ? "border-2 border-gold bg-gold/10 text-navy" : "border border-line bg-surface text-muted hover:border-gold/50"}`}
            >
              <Icon size={20} className={on ? "text-goldtext" : ""} />
              {label}
              <span className="text-[10px] font-semibold text-muted">{hint}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Papel de quem fez a movimentação (linha do tempo).
export const ROLE_LABEL = {
  colaborador: "Colaborador",
  gerente: "Gerente",
  supervisor: "Supervisor",
  socio: "Sócio",
  administrativo: "Administrativo",
  master_admin: "Master",
};

export function ActorTag({ profile }) {
  if (!profile) {
    // ação gravada sem autor (ex.: cadastros antigos feitos sem o id de quem cadastrou)
    return <span className="badge !text-[10px] bg-line text-muted">Não registrado</span>;
  }
  const role = profile.role;
  const cls =
    role === "colaborador" ? "bg-blue/10 text-blue" :
    role === "gerente" ? "bg-gold/15 text-goldtext" :
    role === "administrativo" ? "bg-teal/15 text-teal" :
    "bg-navy/10 text-navy";
  return (
    <span className={`badge !text-[10px] inline-flex items-center gap-1 ${cls}`}>
      {profile.full_name}{ROLE_LABEL[role] ? ` · ${ROLE_LABEL[role]}` : ""}
    </span>
  );
}

// Modal "Não compareceu": só a partir de "Agendado"; motivo opcional. Grava a etapa e o motivo
// (o trigger de crm_lead_events registra quem fez e quando).
export function NaoCompareceuModal({ lead, onClose, onDone }) {
  const [motivo, setMotivo] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  if (!lead) return null;

  async function confirm() {
    setSaving(true);
    setError("");
    const patch = {
      status: "nao_compareceu",
      motivo_nao_comparecimento: motivo.trim() || null,
      valor: null,
      updated_at: new Date().toISOString(),
    };
    const { error: err } = await supabase.from("crm_leads").update(patch).eq("id", lead.id);
    setSaving(false);
    if (err) {
      setError("Não foi possível salvar. Tente novamente em alguns instantes.");
      return;
    }
    onDone && onDone(patch);
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-navyfixed/70 p-6">
      <div className="card max-w-sm w-full animate-bounce-in border-orange/30">
        <h2 className="text-lg font-extrabold text-navy flex items-center gap-2"><UserX className="text-orange" size={20} /> Não compareceu</h2>
        <p className="text-xs text-muted mt-1">{lead.nome_completo}</p>
        <div className="mt-4">
          <label className="label">Motivo (opcional)</label>
          <textarea className="input" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex: não apareceu e não atende; avisou que teve imprevisto…" />
        </div>
        <p className="text-[11px] text-muted mt-2">Dá pra remarcar depois — é só agendar de novo.</p>
        {error && <p className="text-xs font-bold text-danger mt-3">{error}</p>}
        <div className="flex gap-2 mt-5">
          <button type="button" className="btn-outline flex-1" onClick={onClose} disabled={saving}>Cancelar</button>
          <button type="button" className="btn flex-1" onClick={confirm} disabled={saving}>{saving ? "Salvando…" : "Confirmar"}</button>
        </div>
      </div>
    </div>
  );
}
