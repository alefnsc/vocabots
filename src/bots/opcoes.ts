import salarios from "../../data/salarios.json";

/** Cargos do dataset sintético, para sugerir no formulário. */
export const CARGOS_SUGERIDOS: string[] = salarios.cargos.map((c) => c.nome);

export const UFS: { sigla: string; nome: string }[] = salarios.ufs.map(({ sigla, nome }) => ({ sigla, nome }));
