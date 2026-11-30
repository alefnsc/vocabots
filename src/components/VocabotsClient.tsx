"use client";

import { CARGOS_SUGERIDOS } from "@/bots/opcoes";
import { useRun } from "@/lib/use-run";
import { VocabotsApp } from "./VocabotsApp";

export function VocabotsClient() {
  const controller = useRun();
  return <VocabotsApp controller={controller} cargos={CARGOS_SUGERIDOS} />;
}
