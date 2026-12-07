"use client";
// 2026-12-06 (pedido do Felipe): "ao atualizar a página, precisa ficar na mesma página que estava".
// Estado de navegação (aba, sub-aba, loja selecionada, "ver como" do Master) guardado no
// sessionStorage da aba do navegador — sobrevive ao recarregar, some ao fechar a aba e é limpo
// no "Sair" (clearPersistedNav, chamado em AppShell). Lê depois de montar (não no useState
// inicial) pra não quebrar a hidratação do Next.
import { useEffect, useRef, useState } from "react";

const PREFIX = "zm:nav:";

export function readPersisted(key, fallback) {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.sessionStorage.getItem(PREFIX + key);
    return raw != null ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function clearPersistedNav() {
  if (typeof window === "undefined") return;
  try {
    Object.keys(window.sessionStorage)
      .filter((k) => k.startsWith(PREFIX))
      .forEach((k) => window.sessionStorage.removeItem(k));
  } catch {
    /* sessionStorage indisponível (modo privado antigo etc.) — nada a limpar */
  }
}

export default function usePersistentState(key, initial) {
  const [value, setValue] = useState(initial);
  const ready = useRef(false);

  useEffect(() => {
    ready.current = false;
    const stored = readPersisted(key, undefined);
    if (stored !== undefined) setValue(stored);
    ready.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (!ready.current || typeof window === "undefined") return;
    try {
      if (value === undefined || value === null) window.sessionStorage.removeItem(PREFIX + key);
      else window.sessionStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      /* quota/modo privado — segue sem persistir */
    }
  }, [key, value]);

  return [value, setValue];
}
