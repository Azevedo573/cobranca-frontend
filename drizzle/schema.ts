import { boolean, decimal, index, int, json, mediumtext, mysqlEnum, mysqlTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  passwordHash: varchar("passwordHash", { length: 255 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["admin", "sindico", "cobrador", "colaborador", "advogado"]).default("cobrador").notNull(),
  condominioId: int("condominioId"),
  // NULL preserva o contrato legado; todos só é permitido para advogado/colaborador.
  escopoCondominios: mysqlEnum("escopoCondominios", ["selecionados", "todos"]),
  isPrimaryAdmin: int("isPrimaryAdmin").default(0).notNull(), // 1 = administrador principal do condomínio
  isActive: int("isActive").default(1).notNull(),
  isDeleted: int("isDeleted").default(0).notNull(),
  profileId: int("profileId"), // FK para profiles.id (nullable = sem perfil personalizado)
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

// Projeções históricas podem omitir o campo; a autorização consulta o banco fresco.
export type User = Omit<typeof users.$inferSelect, "escopoCondominios"> & {
  escopoCondominios?: "selecionados" | "todos" | null;
};
export type InsertUser = typeof users.$inferInsert;

/**
 * Vínculos ativos de um usuário com os condomínios que pode operar.
 * `users.condominioId` permanece como condomínio principal para compatibilidade
 * com fluxos históricos; esta tabela representa os acessos adicionais e permite
 * aplicar isolamento no servidor sem conceder visão global a roles locais.
 */
export const userCondominios = mysqlTable("userCondominios", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  condominioId: int("condominioId").notNull(),
  isActive: int("isActive").default(1).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => [
  uniqueIndex("userCondominios_user_condominio_unique").on(table.userId, table.condominioId),
  index("userCondominios_user_active_idx").on(table.userId, table.isActive),
  index("userCondominios_condominio_active_idx").on(table.condominioId, table.isActive),
]);

export type UserCondominio = typeof userCondominios.$inferSelect;
export type InsertUserCondominio = typeof userCondominios.$inferInsert;

export const condominios = mysqlTable("condominios", {
  id: int("id").autoincrement().primaryKey(),
  tipo: mysqlEnum("tipo", ["condominio", "empresa"]).default("condominio").notNull(),
  statusCadastro: varchar("statusCadastro", { length: 20 }).default("ativo").notNull(),
  dataRescisao: varchar("dataRescisao", { length: 10 }),
  motivoSaida: text("motivoSaida"),
  situacaoJuridica: varchar("situacaoJuridica", { length: 30 }),
  observacoesSaida: text("observacoesSaida"),
  name: varchar("name", { length: 255 }).notNull(),
  cnpj: varchar("cnpj", { length: 18 }),
  address: varchar("address", { length: 255 }),       // Logradouro
  addressNumber: varchar("addressNumber", { length: 20 }), // Número
  addressComplement: varchar("addressComplement", { length: 100 }), // Complemento
  neighborhood: varchar("neighborhood", { length: 100 }), // Bairro
  city: varchar("city", { length: 100 }),
  state: varchar("state", { length: 2 }),
  zipCode: varchar("zipCode", { length: 10 }),
  phone: varchar("phone", { length: 20 }),
  email: varchar("email", { length: 320 }),
  managerName: varchar("managerName", { length: 255 }),
  managerEmail: varchar("managerEmail", { length: 320 }),
  username: varchar("username", { length: 100 }),
  password: varchar("password", { length: 255 }),
  taxaJurosMensal: decimal("taxaJurosMensal", { precision: 5, scale: 2 }).default("1.00"),
  taxaMulta: decimal("taxaMulta", { precision: 5, scale: 2 }).default("2.00"),
  taxaHonorarios: decimal("taxaHonorarios", { precision: 5, scale: 2 }).default("10.00"),
  descontoMaximo: decimal("descontoMaximo", { precision: 5, scale: 2 }).default("0.00"),
  correcaoMonetaria: decimal("correcaoMonetaria", { precision: 5, scale: 2 }).default("0.00"),
  indiceCorrecao: mysqlEnum("indiceCorrecao", ["NENHUM", "IPCA", "IGP-M", "INPC", "IGP-DI"]).default("IPCA"),
  aplicarCorrecaoAuto: int("aplicarCorrecaoAuto").default(1).notNull(),
  // Emissor de Cobrança: define quem emite os boletos deste condomínio
  billingIssuer: mysqlEnum("billingIssuer", ["emissao_propria", "administradora", "outro"]).default("administradora").notNull(),
  customBillingIssuer: varchar("customBillingIssuer", { length: 255 }), // preenchido quando billingIssuer = 'outro'
  // Módulos ativos: JSON array com os módulos habilitados para este condomínio
  // Exemplo: '["cobranca","juridico"]'
  modulosAtivos: varchar("modulosAtivos", { length: 500 }).default('["cobranca"]').notNull(),
  maxParcelas: int("maxParcelas").default(12).notNull(),
  // Cancelamento automático de acordos com primeira parcela não paga
  cancelamentoAutoAtivo: int("cancelamentoAutoAtivo").default(0).notNull(),
  cancelamentoPrazoDias: int("cancelamentoPrazoDias").default(20).notNull(),
  // Régua de alertas progressivos de inadimplência de parcelas de acordo
  alertaParcela1Ativo: int("alertaParcela1Ativo").default(1).notNull(),   // Alerta 1: X dias após vencimento
  alertaParcela1Dias: int("alertaParcela1Dias").default(5).notNull(),
  alertaParcela2Ativo: int("alertaParcela2Ativo").default(1).notNull(),   // Alerta 2: X dias após vencimento
  alertaParcela2Dias: int("alertaParcela2Dias").default(10).notNull(),
  alertaParcela3Ativo: int("alertaParcela3Ativo").default(1).notNull(),   // Alerta crítico: X dias após vencimento
  alertaParcela3Dias: int("alertaParcela3Dias").default(30).notNull(),
  // Modo de emissão de boleto: cnab240 (padrão) ou api_btg (integração BTG em fase de testes)
  modoBoleto: mysqlEnum("modoBoleto", ["cnab240", "api_btg"]).default("cnab240").notNull(),
  // ─── Dados Jurídicos do Condomínio ───────────────────────────────────────
  juridicoAdvogadoResponsavel: varchar("juridicoAdvogadoResponsavel", { length: 255 }),  // Advogado responsável pelo condomínio
  juridicoAdvogadoOAB: varchar("juridicoAdvogadoOAB", { length: 30 }),                  // OAB do advogado responsável
  juridicoVaraCompetente: varchar("juridicoVaraCompetente", { length: 255 }),            // Vara competente para ações do condomínio
  juridicoForoComarca: varchar("juridicoForoComarca", { length: 255 }),                  // Foro/Comarca
  juridicoTribunalEstado: varchar("juridicoTribunalEstado", { length: 100 }),            // Tribunal estadual (ex: TJRJ, TJSP)
  juridicoConvencaoUrl: varchar("juridicoConvencaoUrl", { length: 500 }),               // URL da convenção condominial (S3)
  juridicoRegimentoUrl: varchar("juridicoRegimentoUrl", { length: 500 }),               // URL do regimento interno (S3)
  juridicoObservacoes: text("juridicoObservacoes"),                                     // Observações jurídicas gerais
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const devedores = mysqlTable("devedores", {
  id: int("id").autoincrement().primaryKey(),
  condominioId: int("condominioId").notNull(),
  name: varchar("name", { length: 255 }), // Opcional: pode usar Bloco + Unidade como identificador
  cpfCnpj: varchar("cpfCnpj", { length: 18 }),
  unitNumber: varchar("unitNumber", { length: 50 }).notNull(),
  bloco: varchar("bloco", { length: 50 }),
  email: varchar("email", { length: 320 }),
  email2: varchar("email2", { length: 320 }),
  phone: varchar("phone", { length: 20 }),
  phone2: varchar("phone2", { length: 20 }),
  // Endereço (necessário para emissão de boleto BTG)
  address: varchar("address", { length: 255 }),           // Logradouro
  addressNumber: varchar("addressNumber", { length: 20 }), // Número
  addressComplement: varchar("addressComplement", { length: 100 }), // Complemento
  neighborhood: varchar("neighborhood", { length: 100 }), // Bairro
  city: varchar("city", { length: 100 }),                 // Cidade
  state: varchar("state", { length: 2 }),                 // UF
  zipCode: varchar("zipCode", { length: 10 }),            // CEP
  totalDue: int("totalDue").default(0).notNull(),
  status: mysqlEnum("status", ["ativo", "pago", "acordo"]).default("ativo").notNull(),
  prioridade: mysqlEnum("prioridade", ["alta", "media", "baixa"]).default("media"),
  score: int("score").default(0),
  ultimaAtualizacaoScore: timestamp("ultimaAtualizacaoScore"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const cobrancas = mysqlTable("cobrancas", {
  id: int("id").autoincrement().primaryKey(),
  devedorId: int("devedorId").notNull(),
  condominioId: int("condominioId").notNull(),
  tipoCobranca: mysqlEnum("tipoCobranca", ["condominio", "salao_jogos", "churrasqueira", "cota_extra", "multa", "outros"]).default("condominio").notNull(),
  description: text("description"),
  amount: int("amount").notNull(),
  custasJudiciais: int("custasJudiciais").default(0).notNull(),
  dueDate: timestamp("dueDate"),
  monthReference: varchar("monthReference", { length: 20 }),
  status: mysqlEnum("status", ["pendente", "em_cobranca", "pago", "acordo", "em_acordo", "acordo_atrasado", "em_negociacao", "suspenso", "judicial", "cancelado"]).default("pendente").notNull(),
  // Etiqueta "Judicial": a dívida foi ajuizada. Continua marcada quando entra em acordo
  // (status em_acordo) e faz a quebra devolvê-la a "judicial", não a "em_cobranca".
  ajuizada: boolean("ajuizada").default(false).notNull(),
  paidAt: timestamp("paidAt"),
  paidAmount: int("paidAmount"),
  nossoNumero: varchar("nossoNumero", { length: 30 }), // Número do boleto/título para CNAB
  pixCopiaCola: text("pixCopiaCola"),                   // Pix copia e cola (EMV) retornado pelo banco no retorno D+1 (Bolepix)
  statusRemessa: mysqlEnum("statusRemessa", ["nao_enviado", "remessa_gerada", "enviado", "retorno_recebido"]).default("nao_enviado"),
  remessaId: int("remessaId"), // ID da remessa CNAB que gerou este boleto
  // Campos de integração BTG API
  btgCollectionId: varchar("btgCollectionId", { length: 100 }), // ID da cobrança no BTG
  btgBankSlipUrl: text("btgBankSlipUrl"),                        // URL do boleto PDF no BTG
  btgPixQrCode: text("btgPixQrCode"),                            // QR Code PIX (base64 ou URL)
  btgPixCopiaECola: text("btgPixCopiaECola"),                    // PIX copia e cola BTG
  btgStatus: varchar("btgStatus", { length: 30 }),               // Status no BTG: CREATED, PAID, CANCELED, EXPIRED...
  btgEmitidoEm: timestamp("btgEmitidoEm"),                       // Quando o boleto foi emitido via BTG
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const tentativasCobranca = mysqlTable("tentativasCobranca", {
  id: int("id").autoincrement().primaryKey(),
  cobrancaId: int("cobrancaId"),
  devedorId: int("devedorId").notNull(),
  condominioId: int("condominioId").notNull(),
  userId: int("userId").notNull(),
  contactType: mysqlEnum("contactType", ["telefone", "email", "pessoal", "whatsapp"]).notNull(),
  notes: text("notes"),
  result: mysqlEnum("result", ["sem_resposta", "promessa_pagamento", "deseja_acordo", "recusa", "outro"]),
  attemptDate: timestamp("attemptDate").defaultNow().notNull(),
  nextAttemptDate: timestamp("nextAttemptDate"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const acordos = mysqlTable("acordos", {
  id: int("id").autoincrement().primaryKey(),
  devedorId: int("devedorId").notNull(),
  condominioId: int("condominioId").notNull(),
  acordoOrigemId: int("acordoOrigemId").notNull().default(0), // ID do acordo anterior que foi consolidado (0 = não é consolidação)
  valorPago: int("valorPago").default(0).notNull(),
  totalAmount: int("totalAmount").notNull(),
  agreedAmount: int("agreedAmount").notNull(),
  installments: int("installments").notNull(),
  firstPaymentDate: timestamp("firstPaymentDate").notNull(),
  paymentFrequency: mysqlEnum("paymentFrequency", ["mensal", "semanal", "quinzenal"]).default("mensal").notNull(),
  status: mysqlEnum("status", ["ativo", "pago", "cancelado", "inadimplente"]).default("ativo").notNull(),
  motivoQuebra: text("motivoQuebra"), // Motivo da quebra do acordo
  dataQuebra: timestamp("dataQuebra"),  // Data em que o acordo foi quebrado
  valorPagoAcordo: int("valorPagoAcordo").default(0), // Total efetivamente pago nas parcelas do acordo
  // Composição registrada na formalização (centavos). null = acordo criado antes do registro.
  // total antes do parcelamento = base dos títulos − desconto + custas avulsas + outras despesas + taxa de cobrança
  descontoValor: int("descontoValor"),
  descontoPercentual: decimal("descontoPercentual", { precision: 7, scale: 4 }),
  custasAvulsasValor: int("custasAvulsasValor"),
  outrasDespesasValor: int("outrasDespesasValor"),
  taxaCobrancaValor: int("taxaCobrancaValor"),
  // Crédito de acordo quebrado das mesmas dívidas (valor já pago) e a parte
  // de honorários contida nele; abatidos do total e dos honorários deste acordo.
  creditoAnteriorValor: int("creditoAnteriorValor"),
  creditoAnteriorHonorarios: int("creditoAnteriorHonorarios"),
  // Desconto sobre o valor original só com aprovação da assembleia: data e ata (PDF).
  descontoAssembleiaData: timestamp("descontoAssembleiaData"),
  descontoAssembleiaAtaUrl: text("descontoAssembleiaAtaUrl"),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const acordoCobrancas = mysqlTable("acordoCobrancas", {
  id: int("id").autoincrement().primaryKey(),
  acordoId: int("acordoId").notNull(),
  cobrancaId: int("cobrancaId").notNull(),
  valorOriginal: int("valorOriginal").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const parcelasAcordo = mysqlTable("parcelasAcordo", {
  id: int("id").autoincrement().primaryKey(),
  acordoId: int("acordoId").notNull(),
  installmentNumber: int("installmentNumber").notNull(),
  amount: int("amount").notNull(),
  dueDate: timestamp("dueDate").notNull(),
  paymentDate: timestamp("paymentDate"),
  status: mysqlEnum("status", ["pendente", "pago", "atrasado", "cancelado"]).default("pendente").notNull(),
  // Snapshot de breakdown no momento do acordo (valores em centavos)
  snapshotPrincipal: int("snapshotPrincipal"),       // Valor principal da cobrança original
  snapshotJuros: int("snapshotJuros"),               // Juros acumulados na data do acordo
  snapshotMulta: int("snapshotMulta"),               // Multa na data do acordo
  snapshotCorrecao: int("snapshotCorrecao"),         // Correção monetária na data do acordo
  snapshotHonorarios: int("snapshotHonorarios"),     // Honorários na data do acordo
  snapshotValorAtualizado: int("snapshotValorAtualizado"), // Valor total atualizado na data do acordo
  snapshotDescricao: text("snapshotDescricao"),      // Descrição/referência da cobrança original
  // Campos de boleto CNAB 240
  nossoNumero: varchar("nossoNumero", { length: 30 }), // Nosso número BTG atribuído ao criar o acordo
  nossoNumeroOrigem: mysqlEnum("nossoNumeroOrigem", ["reserva_local", "legado"]), // null: origem histórica não comprovada
  canalBancario: mysqlEnum("canalBancario", ["api_btg_v2", "cnab240", "legado"]), // reserva/uso efetivo, não preferência visual
  pixCopiaCola: text("pixCopiaCola"),                   // Pix copia e cola (EMV) retornado pelo banco no retorno D+1 (Bolepix)
  statusRemessa: mysqlEnum("statusRemessa", ["nao_enviado", "remessa_gerada", "enviado", "retorno_recebido"]).default("nao_enviado"),
  remessaId: int("remessaId"), // ID da remessa CNAB que incluiu esta parcela
  // Campos de integração BTG API
  btgCollectionId: varchar("btgCollectionId", { length: 100 }),
  btgBankSlipUrl: text("btgBankSlipUrl"),
  btgPixQrCode: text("btgPixQrCode"),
  btgPixCopiaECola: text("btgPixCopiaECola"),
  btgStatus: varchar("btgStatus", { length: 30 }),
  btgEmitidoEm: timestamp("btgEmitidoEm"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Condominio = typeof condominios.$inferSelect;
export type InsertCondominio = typeof condominios.$inferInsert;
export type Devedor = typeof devedores.$inferSelect;
export type InsertDevedor = typeof devedores.$inferInsert;
export type Cobranca = typeof cobrancas.$inferSelect;
export type InsertCobranca = typeof cobrancas.$inferInsert;
export type TentativaCobranca = typeof tentativasCobranca.$inferSelect;
export type InsertTentativaCobranca = typeof tentativasCobranca.$inferInsert;
export type Acordo = typeof acordos.$inferSelect;
export type InsertAcordo = typeof acordos.$inferInsert;
export type AcordoCobranca = typeof acordoCobrancas.$inferSelect;
export type InsertAcordoCobranca = typeof acordoCobrancas.$inferInsert;
export type ParcelaAcordo = typeof parcelasAcordo.$inferSelect;
export type InsertParcelaAcordo = typeof parcelasAcordo.$inferInsert;

// ─── Configuração BTG Pactual API ─────────────────────────────────────────────
// Credenciais de integração com a API BTG Empresas por condomínio
export const btgConfig = mysqlTable("btgConfig", {
  id: int("id").autoincrement().primaryKey(),
  condominioId: int("condominioId").notNull().unique(), // 1 config por condomínio
  clientId: varchar("clientId", { length: 255 }).notNull(),
  clientSecret: text("clientSecret").notNull(), // armazenado criptografado
  companyId: varchar("companyId", { length: 50 }).notNull(), // CNPJ sem pontuação
  webhookSecret: varchar("webhookSecret", { length: 255 }), // Secret para validar webhooks
  // Token de acesso em cache
  accessToken: text("accessToken"),
  tokenExpiresAt: timestamp("tokenExpiresAt"),
  // Configurações de emissão
  diasVencimentoPadrao: int("diasVencimentoPadrao").default(30).notNull(), // dias até vencimento
  diasLimitePagamento: int("diasLimitePagamento").default(60).notNull(),   // dias após vencimento
  instrucoes: text("instrucoes"), // Instruções do boleto (texto livre)
  ativo: int("ativo").default(1).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type BtgConfig = typeof btgConfig.$inferSelect;
export type InsertBtgConfig = typeof btgConfig.$inferInsert;

// ─── OAuth BTG Pactual — integração global do escritório ───────────────────────
// Tokens são persistidos exclusivamente em formato cifrado pelo módulo btg-oauth.
// As tabelas não substituem nem alteram registros financeiros ou a configuração
// histórica de emissão; elas existem apenas para o fluxo Authorization Code.
export const btgOauthEstados = mysqlTable("btgOauthEstados", {
  id: int("id").autoincrement().primaryKey(),
  stateHash: varchar("stateHash", { length: 64 }).notNull(),
  adminUserId: int("adminUserId").notNull(),
  ambiente: mysqlEnum("ambiente", ["sandbox", "producao"]).notNull(),
  redirectUri: varchar("redirectUri", { length: 500 }).notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  usedAt: timestamp("usedAt"),
  errorCode: varchar("errorCode", { length: 80 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("btgOauthEstados_stateHash_unique").on(table.stateHash),
  index("btgOauthEstados_expiresAt_idx").on(table.expiresAt),
]);
export type BtgOauthEstado = typeof btgOauthEstados.$inferSelect;
export type InsertBtgOauthEstado = typeof btgOauthEstados.$inferInsert;

export const btgOauthTokens = mysqlTable("btgOauthTokens", {
  id: int("id").autoincrement().primaryKey(),
  ambiente: mysqlEnum("ambiente", ["sandbox", "producao"]).notNull(),
  accessTokenCifrado: text("accessTokenCifrado").notNull(),
  refreshTokenCifrado: text("refreshTokenCifrado").notNull(),
  tokenExpiresAt: timestamp("tokenExpiresAt").notNull(),
  scopes: varchar("scopes", { length: 1000 }),
  companyId: varchar("companyId", { length: 50 }).notNull(),
  status: mysqlEnum("status", ["conectado", "requer_reconexao"]).default("conectado").notNull(),
  lastErrorCode: varchar("lastErrorCode", { length: 80 }),
  connectedAt: timestamp("connectedAt").defaultNow().notNull(),
  refreshedAt: timestamp("refreshedAt").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => [
  uniqueIndex("btgOauthTokens_ambiente_unique").on(table.ambiente),
]);
export type BtgOauthToken = typeof btgOauthTokens.$inferSelect;
export type InsertBtgOauthToken = typeof btgOauthTokens.$inferInsert;

// ─── BTG v2 — configuração First-Party e contas recebedoras ──────────────────
// Camada aditiva: não reutiliza campos BTG legados das cobranças nem dados CNAB.
// A emissão v2 só será permitida quando houver integração e conta vinculadas.
export const btgIntegracoes = mysqlTable("btgIntegracoes", {
  id: int("id").autoincrement().primaryKey(),
  ambiente: mysqlEnum("ambiente", ["sandbox", "producao"]).notNull(),
  companyId: varchar("companyId", { length: 50 }).notNull(),
  ativo: int("ativo").default(0).notNull(),
  emissaoHabilitada: int("emissaoHabilitada").default(0).notNull(),
  diasLimitePagamento: int("diasLimitePagamento").default(60).notNull(),
  instrucoes: text("instrucoes"),
  ultimaConsultaContasEm: timestamp("ultimaConsultaContasEm"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => [
  uniqueIndex("btgIntegracoes_ambiente_unique").on(table.ambiente),
]);
export type BtgIntegracao = typeof btgIntegracoes.$inferSelect;
export type InsertBtgIntegracao = typeof btgIntegracoes.$inferInsert;

export const btgContasRecebedoras = mysqlTable("btgContasRecebedoras", {
  id: int("id").autoincrement().primaryKey(),
  btgIntegracaoId: int("btgIntegracaoId").notNull(),
  accountId: varchar("accountId", { length: 150 }).notNull(),
  origemCadastro: mysqlEnum("origemCadastro", ["api", "manual_sandbox", "manual_producao"]).default("api").notNull(),
  confirmadoPorId: int("confirmadoPorId"),
  confirmadoEm: timestamp("confirmadoEm"),
  agencia: varchar("agencia", { length: 30 }).notNull(),
  numero: varchar("numero", { length: 50 }).notNull(),
  documentoBeneficiario: varchar("documentoBeneficiario", { length: 20 }),
  nomeBeneficiario: varchar("nomeBeneficiario", { length: 255 }),
  rotulo: varchar("rotulo", { length: 255 }),
  ativo: int("ativo").default(1).notNull(),
  ultimaSincronizacaoEm: timestamp("ultimaSincronizacaoEm").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => [
  uniqueIndex("btgContasRecebedoras_integracao_account_unique").on(table.btgIntegracaoId, table.accountId),
  index("btgContasRecebedoras_integracao_ativo_idx").on(table.btgIntegracaoId, table.ativo),
]);
export type BtgContaRecebedora = typeof btgContasRecebedoras.$inferSelect;
export type InsertBtgContaRecebedora = typeof btgContasRecebedoras.$inferInsert;

export const btgContaRecebedoraCondominios = mysqlTable("btgContaRecebedoraCondominios", {
  id: int("id").autoincrement().primaryKey(),
  btgIntegracaoId: int("btgIntegracaoId").notNull(),
  condominioId: int("condominioId").notNull(),
  btgContaRecebedoraId: int("btgContaRecebedoraId").notNull(),
  ativo: int("ativo").default(1).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => [
  uniqueIndex("btgContaRecebedoraCondominios_integracao_condominio_unique").on(table.btgIntegracaoId, table.condominioId),
  index("btgContaRecebedoraCondominios_conta_idx").on(table.btgContaRecebedoraId),
]);
export type BtgContaRecebedoraCondominio = typeof btgContaRecebedoraCondominios.$inferSelect;
export type InsertBtgContaRecebedoraCondominio = typeof btgContaRecebedoraCondominios.$inferInsert;

// Lote operacional de emissões BolePix. Uma remessa representa um único
// condomínio/beneficiário e permanece no histórico mesmo quando houver falha parcial.
export const btgRemessas = mysqlTable("btgRemessas", {
  id: int("id").autoincrement().primaryKey(),
  btgIntegracaoId: int("btgIntegracaoId").notNull(),
  btgContaRecebedoraId: int("btgContaRecebedoraId").notNull(),
  condominioId: int("condominioId").notNull(),
  status: mysqlEnum("status", ["rascunho", "enviando", "processada", "processada_parcialmente", "falha", "cancelada"])
    .default("rascunho")
    .notNull(),
  totalSelecionado: int("totalSelecionado").default(0).notNull(),
  totalEmitido: int("totalEmitido").default(0).notNull(),
  totalFalha: int("totalFalha").default(0).notNull(),
  valorTotalCentavos: int("valorTotalCentavos").default(0).notNull(),
  usuarioCriadorId: int("usuarioCriadorId").notNull(),
  // Identificador técnico do comando de criação. Permite recuperar o lote
  // correto mesmo quando o driver MySQL não expõe insertId no formato esperado.
  correlationId: varchar("correlationId", { length: 64 }),
  observacao: varchar("observacao", { length: 500 }),
  erroResumo: varchar("erroResumo", { length: 500 }),
  criadaEm: timestamp("criadaEm").defaultNow().notNull(),
  iniciadaEm: timestamp("iniciadaEm"),
  finalizadaEm: timestamp("finalizadaEm"),
  canceladaEm: timestamp("canceladaEm"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => [
  index("btgRemessas_integracao_condominio_status_idx").on(table.btgIntegracaoId, table.condominioId, table.status, table.criadaEm),
  uniqueIndex("btgRemessas_correlationId_unique").on(table.correlationId),
]);
export type BtgRemessa = typeof btgRemessas.$inferSelect;
export type InsertBtgRemessa = typeof btgRemessas.$inferInsert;

// Registro canônico e separado de cada emissão v2. Os campos btg* antigos em
// cobrancas/parcelasAcordo continuam apenas como histórico do fluxo legado.
export const btgCobrancasEmitidas = mysqlTable("btgCobrancasEmitidas", {
  id: int("id").autoincrement().primaryKey(),
  btgIntegracaoId: int("btgIntegracaoId").notNull(),
  btgContaRecebedoraId: int("btgContaRecebedoraId").notNull(),
  btgRemessaId: int("btgRemessaId"),
  condominioId: int("condominioId").notNull(),
  origemTipo: mysqlEnum("origemTipo", ["cobranca", "parcela_acordo"]).notNull(),
  origemId: int("origemId").notNull(),
  revisao: int("revisao").default(1).notNull(),
  instrumento: mysqlEnum("instrumento", ["bolepix"]).default("bolepix").notNull(),
  externalId: varchar("externalId", { length: 180 }).notNull(),
  idempotencyKey: varchar("idempotencyKey", { length: 128 }).notNull(),
  btgCollectionId: varchar("btgCollectionId", { length: 150 }),
  status: mysqlEnum("status", ["reservada", "enviando", "emitida", "incerta", "paga", "cancelada", "expirada", "falha"])
    .default("reservada")
    .notNull(),
  amount: int("amount").notNull(),
  dueDate: timestamp("dueDate").notNull(),
  agenciaRecebedora: varchar("agenciaRecebedora", { length: 30 }).notNull(),
  contaRecebedora: varchar("contaRecebedora", { length: 50 }).notNull(),
  documentoBeneficiario: varchar("documentoBeneficiario", { length: 20 }),
  nomeBeneficiario: varchar("nomeBeneficiario", { length: 255 }),
  bankSlipUrl: text("bankSlipUrl"),
  pixQrCode: text("pixQrCode"),
  pixCopiaECola: text("pixCopiaECola"),
  codigoBarras: varchar("codigoBarras", { length: 300 }),
  linhaDigitavel: varchar("linhaDigitavel", { length: 300 }),
  nossoNumero: varchar("nossoNumero", { length: 100 }),
  erroCodigo: varchar("erroCodigo", { length: 80 }),
  emitidaEm: timestamp("emitidaEm"),
  // Somente falha nova comprovada antes do POST; null em todos os legados.
  falhaAntesEnvioEm: timestamp("falhaAntesEnvioEm"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => [
  uniqueIndex("btgCobrancasEmitidas_integracao_origem_revisao_unique")
    .on(table.btgIntegracaoId, table.origemTipo, table.origemId, table.revisao),
  uniqueIndex("btgCobrancasEmitidas_integracao_externalId_unique")
    .on(table.btgIntegracaoId, table.externalId),
  uniqueIndex("btgCobrancasEmitidas_integracao_idempotencyKey_unique")
    .on(table.btgIntegracaoId, table.idempotencyKey),
  // O Sandbox pode reutilizar collectionId estático entre respostas. A
  // idempotência é garantida por origem/externalId/idempotencyKey; aqui o ID
  // do provedor serve apenas para consulta e conciliação.
  index("btgCobrancasEmitidas_integracao_collection_idx")
    .on(table.btgIntegracaoId, table.btgCollectionId),
  index("btgCobrancasEmitidas_integracao_status_idx").on(table.btgIntegracaoId, table.status, table.dueDate),
  index("btgCobrancasEmitidas_remessa_idx").on(table.btgRemessaId),
]);
export type BtgCobrancaEmitida = typeof btgCobrancasEmitidas.$inferSelect;
export type InsertBtgCobrancaEmitida = typeof btgCobrancasEmitidas.$inferInsert;

export const btgRemessaItens = mysqlTable("btgRemessaItens", {
  id: int("id").autoincrement().primaryKey(),
  btgRemessaId: int("btgRemessaId").notNull(),
  parcelaAcordoId: int("parcelaAcordoId").notNull(),
  btgCobrancaEmitidaId: int("btgCobrancaEmitidaId"),
  installmentNumber: int("installmentNumber").notNull(),
  valorCentavos: int("valorCentavos").notNull(),
  resultado: mysqlEnum("resultado", ["pendente", "emitida", "ja_existia", "falha"])
    .default("pendente")
    .notNull(),
  mensagem: varchar("mensagem", { length: 500 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => [
  uniqueIndex("btgRemessaItens_remessa_parcela_unique").on(table.btgRemessaId, table.parcelaAcordoId),
  index("btgRemessaItens_emissao_idx").on(table.btgCobrancaEmitidaId),
]);
export type BtgRemessaItem = typeof btgRemessaItens.$inferSelect;
export type InsertBtgRemessaItem = typeof btgRemessaItens.$inferInsert;

// Evidência técnica de uma tentativa HTTP. Corpos exclusivamente cifrados;
// expurgo manual preserva metadados e não altera o livro financeiro.
export const btgHttpDiagnosticos = mysqlTable("btgHttpDiagnosticos", {
  id: int("id").autoincrement().primaryKey(),
  chaveCaptura: varchar("chaveCaptura", { length: 36 }).notNull(),
  ambiente: mysqlEnum("ambiente", ["sandbox", "producao"]).notNull(),
  btgIntegracaoId: int("btgIntegracaoId").notNull(),
  btgCobrancaEmitidaId: int("btgCobrancaEmitidaId").notNull(),
  btgRemessaId: int("btgRemessaId"),
  parcelaAcordoId: int("parcelaAcordoId").notNull(),
  condominioId: int("condominioId").notNull(),
  usuarioId: int("usuarioId").notNull(),
  operacao: mysqlEnum("operacao", ["emissao"]).default("emissao").notNull(),
  estadoCaptura: mysqlEnum("estadoCaptura", ["preparado", "enviando", "resposta_recebida", "resposta_incompleta", "sem_resposta"])
    .default("preparado").notNull(),
  httpStatus: int("httpStatus"),
  correlationId: varchar("correlationId", { length: 20 }).notNull(),
  payloadCifrado: mediumtext("payloadCifrado"),
  respostaCifrada: mediumtext("respostaCifrada"),
  payloadSha256: varchar("payloadSha256", { length: 64 }).notNull(),
  respostaSha256: varchar("respostaSha256", { length: 64 }),
  payloadBytes: int("payloadBytes").notNull(),
  respostaBytes: int("respostaBytes"),
  respostaCompleta: int("respostaCompleta").default(0).notNull(),
  versaoCriptografia: varchar("versaoCriptografia", { length: 20 }).default("v1").notNull(),
  capturaCriadaEm: timestamp("capturaCriadaEm").defaultNow().notNull(),
  respostaRecebidaEm: timestamp("respostaRecebidaEm"),
  conteudoExpurgadoEm: timestamp("conteudoExpurgadoEm"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => [
  uniqueIndex("btgHttpDiagnosticos_chave_unique").on(table.chaveCaptura),
  uniqueIndex("btgHttpDiagnosticos_emissao_unique").on(table.btgCobrancaEmitidaId),
  index("btgHttpDiagnosticos_remessa_idx").on(table.btgRemessaId, table.id),
  index("btgHttpDiagnosticos_condominio_idx").on(table.condominioId, table.capturaCriadaEm),
]);
export type BtgHttpDiagnostico = typeof btgHttpDiagnosticos.$inferSelect;

// Prévia curta e decisão de recuperação, sem reset do histórico bancário.
export const btgRecuperacoes = mysqlTable("btgRecuperacoes", {
  id: int("id").autoincrement().primaryKey(),
  chaveAnalise: varchar("chaveAnalise", { length: 36 }).notNull(),
  btgIntegracaoId: int("btgIntegracaoId").notNull(),
  emissaoAnteriorId: int("emissaoAnteriorId").notNull(),
  novaEmissaoId: int("novaEmissaoId"),
  parcelaAcordoId: int("parcelaAcordoId").notNull(),
  btgRemessaId: int("btgRemessaId"),
  condominioId: int("condominioId").notNull(),
  usuarioId: int("usuarioId").notNull(),
  diagnosticoId: int("diagnosticoId"),
  acao: mysqlEnum("acao", ["bloqueada", "reenviar", "recuperar_vinculo"]).notNull(),
  codigo: varchar("codigo", { length: 80 }).notNull(),
  estado: mysqlEnum("estado", ["analisada", "consumida"]).default("analisada").notNull(),
  contextoHash: varchar("contextoHash", { length: 64 }).notNull(),
  provaHash: varchar("provaHash", { length: 64 }).notNull(),
  consultaHash: varchar("consultaHash", { length: 64 }).notNull(),
  consultaCompleta: int("consultaCompleta").default(0).notNull(),
  consultaCifrada: mediumtext("consultaCifrada").notNull(),
  criadaEm: timestamp("criadaEm").notNull(),
  expiraEm: timestamp("expiraEm").notNull(),
  consumidaEm: timestamp("consumidaEm"),
}, (table) => [
  uniqueIndex("btgRecuperacoes_chave_unique").on(table.chaveAnalise),
  uniqueIndex("btgRecuperacoes_nova_emissao_unique").on(table.novaEmissaoId),
  index("btgRecuperacoes_anterior_idx").on(table.emissaoAnteriorId, table.estado),
  index("btgRecuperacoes_parcela_idx").on(table.parcelaAcordoId, table.id),
]);
export type BtgRecuperacao = typeof btgRecuperacoes.$inferSelect;

// Snapshot mínimo do documento bancário. Sem PDF/binário nem dados pessoais abertos.
export const btgBoletoSnapshots = mysqlTable("btgBoletoSnapshots", {
  id: int("id").autoincrement().primaryKey(),
  btgCobrancaEmitidaId: int("btgCobrancaEmitidaId").notNull(),
  btgIntegracaoId: int("btgIntegracaoId").notNull(),
  parcelaAcordoId: int("parcelaAcordoId").notNull(),
  condominioId: int("condominioId").notNull(),
  revisao: int("revisao").notNull(),
  diagnosticoId: int("diagnosticoId"),
  usuarioId: int("usuarioId").notNull(),
  estado: mysqlEnum("estado", ["completo", "incompleto"]).notNull(),
  dadosCifrados: mediumtext("dadosCifrados"),
  dadosSha256: varchar("dadosSha256", { length: 64 }),
  payloadSha256: varchar("payloadSha256", { length: 64 }).notNull(),
  criadoEm: timestamp("criadoEm").notNull(),
}, (table) => [
  uniqueIndex("btgBoletoSnapshots_emissao_unique").on(table.btgCobrancaEmitidaId),
  index("btgBoletoSnapshots_parcela_idx").on(table.parcelaAcordoId, table.revisao),
]);
export type BtgBoletoSnapshot = typeof btgBoletoSnapshots.$inferSelect;

// Comando de cancelamento separado do status financeiro da origem.
export const btgCancelamentos = mysqlTable("btgCancelamentos", {
  id: int("id").autoincrement().primaryKey(),
  chaveOperacao: varchar("chaveOperacao", { length: 36 }).notNull(),
  btgCobrancaEmitidaId: int("btgCobrancaEmitidaId").notNull(),
  parcelaAcordoId: int("parcelaAcordoId").notNull(),
  btgIntegracaoId: int("btgIntegracaoId").notNull(),
  condominioId: int("condominioId").notNull(),
  usuarioId: int("usuarioId").notNull(),
  estado: mysqlEnum("estado", ["preparada", "solicitada", "em_confirmacao", "recusada", "cancelada", "conflito_pagamento"]).notNull(),
  contextoHash: varchar("contextoHash", { length: 64 }).notNull(),
  consultaCifrada: mediumtext("consultaCifrada"),
  motivoCifrado: text("motivoCifrado"),
  criadaEm: timestamp("criadaEm").notNull(),
  expiraEm: timestamp("expiraEm").notNull(),
  solicitadaEm: timestamp("solicitadaEm"),
  confirmadaEm: timestamp("confirmadaEm"),
  httpStatus: int("httpStatus"),
  codigo: varchar("codigo", { length: 80 }),
  updatedAt: timestamp("updatedAt").notNull(),
}, (table) => [
  uniqueIndex("btgCancelamentos_chave_unique").on(table.chaveOperacao),
  index("btgCancelamentos_emissao_idx").on(table.btgCobrancaEmitidaId, table.id),
]);
export type BtgCancelamento = typeof btgCancelamentos.$inferSelect;

// Livro imutável de entregas do webhook. Armazena hash e metadados mínimos;
// CPF/CNPJ e conteúdo integral do evento não são persistidos nesta tabela.
export const btgWebhookEntregas = mysqlTable("btgWebhookEntregas", {
  id: int("id").autoincrement().primaryKey(),
  btgIntegracaoId: int("btgIntegracaoId").notNull(),
  providerEventId: varchar("providerEventId", { length: 150 }),
  payloadHash: varchar("payloadHash", { length: 64 }).notNull(),
  evento: varchar("evento", { length: 100 }).notNull(),
  btgCollectionId: varchar("btgCollectionId", { length: 150 }),
  assinaturaValida: int("assinaturaValida").notNull().default(0),
  statusProcessamento: mysqlEnum("statusProcessamento", ["recebido", "processado", "ignorado", "falha"])
    .default("recebido")
    .notNull(),
  erroCodigo: varchar("erroCodigo", { length: 100 }),
  recebidoEm: timestamp("recebidoEm").defaultNow().notNull(),
  processadoEm: timestamp("processadoEm"),
}, (table) => [
  uniqueIndex("btgWebhookEntregas_integracao_payloadHash_unique").on(table.btgIntegracaoId, table.payloadHash),
  index("btgWebhookEntregas_integracao_collection_idx").on(table.btgIntegracaoId, table.btgCollectionId),
  index("btgWebhookEntregas_recebidoEm_idx").on(table.recebidoEm),
]);
export type BtgWebhookEntrega = typeof btgWebhookEntregas.$inferSelect;
export type InsertBtgWebhookEntrega = typeof btgWebhookEntregas.$inferInsert;

// Tabela para armazenar índices de correção monetária do Banco Central
// Usa nome indicesBCB (com B maiúsculo) para manter compatibilidade com tabela existente
export const indicesbcb = mysqlTable("indicesBCB", {
  id: int("id").autoincrement().primaryKey(),
  indice: mysqlEnum("indice", ["IPCA", "IGP-M", "INPC", "IGP-DI"]).notNull(),
  mesReferencia: varchar("mesReferencia", { length: 10 }).notNull(), // Formato: YYYY-MM-01
  valor: decimal("valor", { precision: 10, scale: 4 }).notNull(), // Valor percentual do índice
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type IndiceBCB = typeof indicesbcb.$inferSelect;
export type InsertIndiceBCB = typeof indicesbcb.$inferInsert;

// ===== RÉGUA DE COBRANÇA =====

// Tabela principal: define uma régua de cobrança para um condomínio
export const reguasCobranca = mysqlTable("reguasCobranca", {
  id: int("id").autoincrement().primaryKey(),
  condominioId: int("condominioId"), // null = régua global (aplica a todos os condomínios)
  nome: varchar("nome", { length: 255 }).notNull(),
  descricao: text("descricao"),
  tipoCobranca: mysqlEnum("tipoCobranca", ["todos", "condominio", "salao_jogos", "churrasqueira", "cota_extra", "multa", "outros"]).default("todos").notNull(),
  ativa: int("ativa").default(1).notNull(), // 1 = ativa, 0 = inativa
  ultimaExecucao: timestamp("ultimaExecucao"),
  // Abrangência
  abrangenciaCondominio: mysqlEnum("abrangenciaCondominio", ["todos", "selecionados"]).default("todos").notNull(),
  condominiosSelecionados: text("condominiosSelecionados"), // JSON: [1,2,3]
  abrangenciaCategoria: mysqlEnum("abrangenciaCategoria", ["todos", "padrao", "ajuizada"]).default("todos").notNull(),
  // Finalidades (JSON array de strings)
  finalidades: text("finalidades"), // JSON: ["debitos_abertos","acordo_ativo",...]
  // Critérios de elegibilidade (JSON)
  criterios: text("criterios"), // JSON com os filtros avançados
  // Regras de bloqueio (JSON)
  regrasBloqueio: text("regrasBloqueio"), // JSON com as regras de bloqueio
  // Prioridade entre réguas
  prioridade: int("prioridade").default(0).notNull(), // maior = mais prioritário
  // Intervalo mínimo entre contatos (dias)
  intervaloMinimoContatos: int("intervaloMinimoContatos").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

// Posições da régua: cada posição define uma ação em X dias de inadimplência
export const reguaPosicoes = mysqlTable("reguaPosicoes", {
  id: int("id").autoincrement().primaryKey(),
  reguaId: int("reguaId").notNull(),
  diasInadimplencia: int("diasInadimplencia").notNull(), // Ex: -3, 0, 5, 15, 30, 60
  tipoAcao: mysqlEnum("tipoAcao", ["whatsapp", "email", "sms", "carta", "ligacao", "notificacao_interna"]).notNull(),
  titulo: varchar("titulo", { length: 255 }).notNull(), // Ex: "Aviso de Vencimento"
  template: text("template"), // Texto da mensagem com variáveis: {{nome}}, {{valor}}, {{vencimento}}
  ordem: int("ordem").default(0).notNull(), // Ordem de exibição na linha do tempo
  ativa: int("ativa").default(1).notNull(),
  // Looping: repetir a partir de uma etapa específica
  loopAtivo: int("loopAtivo").default(0).notNull(), // 0=sem loop, 1=com loop
  loopAlvoPosicaoId: int("loopAlvoPosicaoId"), // ID da posição alvo do loop (null = repetir esta mesma)
  loopIntervaloDias: int("loopIntervaloDias").default(7), // Dias entre cada repetição do loop
  loopMaxRepeticoes: int("loopMaxRepeticoes").default(3), // Máximo de repetições (0 = ilimitado)
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

// Histórico de disparos: registra cada vez que uma posição foi disparada para uma cobrança
export const reguaDisparos = mysqlTable("reguaDisparos", {
  id: int("id").autoincrement().primaryKey(),
  reguaId: int("reguaId").notNull(),
  posicaoId: int("posicaoId").notNull(),
  cobrancaId: int("cobrancaId").notNull(),
  devedorId: int("devedorId").notNull(),
  condominioId: int("condominioId").notNull(),
  diasInadimplencia: int("diasInadimplencia").notNull(), // Dias reais no momento do disparo
  tipoAcao: varchar("tipoAcao", { length: 50 }).notNull(),
  mensagemGerada: text("mensagemGerada"), // Mensagem com variáveis substituídas
  status: mysqlEnum("status", ["pendente", "enviado", "erro", "ignorado"]).default("pendente").notNull(),
  tentativaId: int("tentativaId"), // ID da tentativa criada automaticamente (se aplicável)
  dataDisparo: timestamp("dataDisparo").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ReguaCobranca = typeof reguasCobranca.$inferSelect;
export type InsertReguaCobranca = typeof reguasCobranca.$inferInsert;
export type ReguaPosicao = typeof reguaPosicoes.$inferSelect;
export type InsertReguaPosicao = typeof reguaPosicoes.$inferInsert;
export type ReguaDisparo = typeof reguaDisparos.$inferSelect;
export type InsertReguaDisparo = typeof reguaDisparos.$inferInsert;
// ============================================================
// Sprint 6 — Arquivos e Integração Bancária
// ============================================================

// Histórico de todas as importações realizadas no sistema
export const historicoImportacoes = mysqlTable("historicoImportacoes", {
  id: int("id").autoincrement().primaryKey(),
  condominioId: int("condominioId"),
  usuarioId: int("usuarioId").notNull(),
  tipo: mysqlEnum("tipo", ["devedores", "dividas", "baixa_lote", "cnab_remessa", "cnab_retorno"]).notNull(),
  nomeArquivo: varchar("nomeArquivo", { length: 255 }).notNull(),
  urlArquivo: text("urlArquivo"), // URL no S3 para download posterior
  totalRegistros: int("totalRegistros").default(0).notNull(),
  registrosSucesso: int("registrosSucesso").default(0).notNull(),
  registrosErro: int("registrosErro").default(0).notNull(),
  detalhesErros: text("detalhesErros"), // JSON com lista de erros por linha
  status: mysqlEnum("status", ["processando", "concluido", "erro"]).default("processando").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// Remessas CNAB 240 geradas para envio ao banco
export const remessasCNAB = mysqlTable("remessasCNAB", {
  id: int("id").autoincrement().primaryKey(),
  condominioId: int("condominioId").notNull(),
  usuarioId: int("usuarioId").notNull(),
  banco: varchar("banco", { length: 50 }).default("BTG").notNull(),
  nomeArquivo: varchar("nomeArquivo", { length: 255 }).notNull(),
  urlArquivo: text("urlArquivo"), // URL no S3
  totalTitulos: int("totalTitulos").default(0).notNull(),
  valorTotal: int("valorTotal").default(0).notNull(), // em centavos
  nossoNumeroInicio: varchar("nossoNumeroInicio", { length: 20 }),
  nossoNumeroFim: varchar("nossoNumeroFim", { length: 20 }),
  status: mysqlEnum("status", ["gerado", "enviado", "processado"]).default("gerado").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// Retornos CNAB 240 processados
export const retornosCNAB = mysqlTable("retornosCNAB", {
  id: int("id").autoincrement().primaryKey(),
  condominioId: int("condominioId").notNull(),
  usuarioId: int("usuarioId").notNull(),
  remessaId: int("remessaId"), // Referência à remessa original (opcional)
  banco: varchar("banco", { length: 50 }).default("BTG").notNull(),
  nomeArquivo: varchar("nomeArquivo", { length: 255 }).notNull(),
  urlArquivo: text("urlArquivo"),
  totalTitulos: int("totalTitulos").default(0).notNull(),
  titulosPagos: int("titulosPagos").default(0).notNull(),
  titulosRejeitados: int("titulosRejeitados").default(0).notNull(),
  valorTotalPago: int("valorTotalPago").default(0).notNull(), // em centavos
  detalhes: text("detalhes"), // JSON com detalhes de cada título processado
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// Boletos PDF enviados pelos usuários para disponibilização no sistema
export const boletosUpload = mysqlTable("boletosUpload", {
  id: int("id").autoincrement().primaryKey(),
  cobrancaId: int("cobrancaId").notNull(),
  condominioId: int("condominioId").notNull(),
  nomeArquivo: varchar("nomeArquivo", { length: 255 }).notNull(),
  urlS3: text("urlS3").notNull(),
  fileKey: varchar("fileKey", { length: 500 }).notNull(),
  tamanhoBytes: int("tamanhoBytes").default(0),
  mimeType: varchar("mimeType", { length: 100 }).default("application/pdf"),
  uploadedBy: int("uploadedBy").notNull(), // userId
  uploadedByName: varchar("uploadedByName", { length: 100 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// ─── Configuração Global CNAB 240 ─────────────────────────────────────────────
// Dados bancários do portador (empresa/escritório) — um único registro para toda a instalação.
// Os dados do beneficiário (nome, CNPJ) continuam por condomínio em configuracaoBoleto.
export const cnabConfigGlobal = mysqlTable("cnabConfigGlobal", {
  id: int("id").autoincrement().primaryKey(), // Sempre id=1 (registro único)
  // === Portador (Dados Bancários) ===
  banco: varchar("banco", { length: 10 }).default("208").notNull(),
  nomeBanco: varchar("nomeBanco", { length: 50 }).default("BTG PACTUAL").notNull(),
  agencia: varchar("agencia", { length: 10 }).default("0001").notNull(),
  digitoAgencia: varchar("digitoAgencia", { length: 2 }).default("0").notNull(),
  conta: varchar("conta", { length: 20 }).default("").notNull(),
  digitoConta: varchar("digitoConta", { length: 2 }).default("0").notNull(),
  convenio: varchar("convenio", { length: 30 }).default("").notNull(),
  ativo: int("ativo").default(1).notNull(),
  // === Configuração de Remessa ===
  minimosDiasAntesVencimento: int("minimosDiasAntesVencimento").default(0).notNull(),
  usarMinimoDias: int("usarMinimoDias").default(0).notNull(),
  enviarParcelasApenasPrimeiraPaga: int("enviarParcelasApenasPrimeiraPaga").default(0).notNull(),
  enviarParcelasApenasAnteriorPaga: int("enviarParcelasApenasAnteriorPaga").default(1).notNull(),
  // === Dados do Boleto ===
  carteira: varchar("carteira", { length: 5 }).default("1").notNull(),
  especieDocumento: varchar("especieDocumento", { length: 5 }).default("DD").notNull(),
  aceite: varchar("aceite", { length: 1 }).default("N").notNull(),
  localPagamento: varchar("localPagamento", { length: 500 }).default("PAGAVEL EM QUALQUER BANCO ATE O VENCIMENTO").notNull(),
  instrucoesCaixa: varchar("instrucoesCaixa", { length: 500 }).default("APOS VENCIMENTO COBRAR MULTA DE #MULTA# e MORA DIARIA DE #JUROS#").notNull(),
  taxaJurosDia: varchar("taxaJurosDia", { length: 10 }).default("0.03330").notNull(),
  taxaMulta: varchar("taxaMulta", { length: 10 }).default("2.00").notNull(),
  // === Configuração do Arquivo CNAB ===
  numeroSequencialArquivo: int("numeroSequencialArquivo").default(1).notNull(),
  padraoNomeArquivo: varchar("padraoNomeArquivo", { length: 100 }).default("REMESSA_ddmmyyyy.rem").notNull(),
  layoutArquivo: varchar("layoutArquivo", { length: 20 }).default("CNAB240").notNull(),
  enviarInstrucoesProtesto: int("enviarInstrucoesProtesto").default(0).notNull(),
  // === Forma de Pagamento ===
  habilitarBoleto: int("habilitarBoleto").default(1).notNull(),
  habilitarPix: int("habilitarPix").default(1).notNull(),
  // === Nosso Número (sequencial global) ===
  nossoNumeroAtual: int("nossoNumeroAtual").default(1000000001).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type CnabConfigGlobal = typeof cnabConfigGlobal.$inferSelect;
export type InsertCnabConfigGlobal = typeof cnabConfigGlobal.$inferInsert;

// Configuração de Boleto/CNAB por condomínio (portador bancário + dados do boleto + config arquivo)
export const configuracaoBoleto = mysqlTable("configuracaoBoleto", {
  id: int("id").autoincrement().primaryKey(),
  condominioId: int("condominioId").notNull().unique(), // 1 config por condomínio
  // === Portador (Dados Bancários) ===
  banco: varchar("banco", { length: 10 }).default("208").notNull(),     // 208 = BTG Pactual
  nomeBanco: varchar("nomeBanco", { length: 50 }).default("BTG PACTUAL").notNull(),
  agencia: varchar("agencia", { length: 10 }).default("0001").notNull(),
  digitoAgencia: varchar("digitoAgencia", { length: 2 }).default("0").notNull(),
  conta: varchar("conta", { length: 20 }).notNull(),
  digitoConta: varchar("digitoConta", { length: 2 }).default("0").notNull(),
  convenio: varchar("convenio", { length: 30 }).default("").notNull(),   // Código do convênio/cedente no banco
  ativo: int("ativo").default(1).notNull(),
  contaRepasse: int("contaRepasse").default(0).notNull(),
  // === Configuração de Remessa ===
  minimosDiasAntesVencimento: int("minimosDiasAntesVencimento").default(0).notNull(),
  usarMinimoDias: int("usarMinimoDias").default(0).notNull(),
  enviarParcelasApenasPrimeiraPaga: int("enviarParcelasApenasPrimeiraPaga").default(0).notNull(),
  enviarParcelasApenasAnteriorPaga: int("enviarParcelasApenasAnteriorPaga").default(1).notNull(),
  // === Dados do Boleto ===
  carteira: varchar("carteira", { length: 5 }).default("1").notNull(),   // 1 = Cobrança Simples
  especieDocumento: varchar("especieDocumento", { length: 5 }).default("DD").notNull(), // DD, DM, etc.
  aceite: varchar("aceite", { length: 1 }).default("N").notNull(),       // N ou S
  nomeBeneficiario: varchar("nomeBeneficiario", { length: 100 }),        // Pode diferir do nome do condomínio
  cnpjBeneficiario: varchar("cnpjBeneficiario", { length: 18 }),
  enderecoBeneficiario: varchar("enderecoBeneficiario", { length: 200 }),
  localPagamento: varchar("localPagamento", { length: 500 }).default("PAGAVEL EM QUALQUER BANCO ATE O VENCIMENTO").notNull(),
  instrucoesCaixa: varchar("instrucoesCaixa", { length: 500 }).default("APOS VENCIMENTO COBRAR MULTA DE #MULTA# e MORA DIARIA DE #JUROS#").notNull(),
  taxaJurosDia: varchar("taxaJurosDia", { length: 10 }).default("0.03330").notNull(), // % ao dia
  taxaMulta: varchar("taxaMulta", { length: 10 }).default("2.00").notNull(),           // % multa
  // === Configuração do Arquivo CNAB ===
  numeroSequencialArquivo: int("numeroSequencialArquivo").default(1).notNull(), // Incrementado a cada remessa
  padraoNomeArquivo: varchar("padraoNomeArquivo", { length: 100 }).default("BTG_ddmmyyyy.txt").notNull(),
  layoutArquivo: varchar("layoutArquivo", { length: 20 }).default("CNAB240").notNull(),
  enviarInstrucoesProtesto: int("enviarInstrucoesProtesto").default(0).notNull(),
  // === Forma de Pagamento ===
  habilitarBoleto: int("habilitarBoleto").default(1).notNull(),
  habilitarPix: int("habilitarPix").default(1).notNull(),
  taxaCobrancaValor: varchar("taxaCobrancaValor", { length: 15 }).default("3.50").notNull(), // Taxa cobrada do devedor por parcela
  taxaCobrancaPercentual: varchar("taxaCobrancaPercentual", { length: 10 }).default("0.00").notNull(),
  despesaValor: varchar("despesaValor", { length: 15 }).default("0.00").notNull(),
  despesaPercentual: varchar("despesaPercentual", { length: 10 }).default("0.00").notNull(),
  // === Pix ===
  chavePix: varchar("chavePix", { length: 100 }).default(""),           // Chave Pix do beneficiário
  tipoChavePix: mysqlEnum("tipoChavePix", ["CPF", "CNPJ", "EMAIL", "TELEFONE", "ALEATORIA"]).default("CNPJ"),
  // === Nosso Número ===
  nossoNumeroAtual: int("nossoNumeroAtual").default(1000000001).notNull(), // Sequencial por condomínio
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ConfiguracaoBoleto = typeof configuracaoBoleto.$inferSelect;
export type InsertConfiguracaoBoleto = typeof configuracaoBoleto.$inferInsert;

export type BoletoUpload = typeof boletosUpload.$inferSelect;
export type InsertBoletoUpload = typeof boletosUpload.$inferInsert;
export type HistoricoImportacao = typeof historicoImportacoes.$inferSelect;
export type InsertHistoricoImportacao = typeof historicoImportacoes.$inferInsert;
export type RemessaCNAB = typeof remessasCNAB.$inferSelect;
export type InsertRemessaCNAB = typeof remessasCNAB.$inferInsert;
export type RetornoCNAB = typeof retornosCNAB.$inferSelect;
export type InsertRetornoCNAB = typeof retornosCNAB.$inferInsert;

// Itens individuais do arquivo de retorno CNAB 240
export const retornoItens = mysqlTable("retornoItens", {
  id: int("id").autoincrement().primaryKey(),
  retornoId: int("retornoId").notNull(),           // FK para retornosCNAB
  cobrancaId: int("cobrancaId"),                    // FK para cobrancas (pode ser null se não encontrado)
  nossoNumero: varchar("nossoNumero", { length: 30 }).notNull(),
  codMovimento: varchar("codMovimento", { length: 5 }).notNull(),
  descMovimento: varchar("descMovimento", { length: 100 }).notNull(),
  codOcorrencia: varchar("codOcorrencia", { length: 5 }),
  descOcorrencia: varchar("descOcorrencia", { length: 100 }),
  dataVencimento: timestamp("dataVencimento"),
  valorTitulo: int("valorTitulo").default(0).notNull(),  // em centavos
  valorPago: int("valorPago").default(0).notNull(),      // em centavos
  valorLiquido: int("valorLiquido").default(0),          // em centavos
  jurosMora: int("jurosMora").default(0),                // em centavos
  desconto: int("desconto").default(0),                  // em centavos
  abatimento: int("abatimento").default(0),              // em centavos
  iof: int("iof").default(0),                            // em centavos
  dataOcorrencia: timestamp("dataOcorrencia"),
  dataCredito: timestamp("dataCredito"),
  cpfCnpjPagador: varchar("cpfCnpjPagador", { length: 20 }),
  nomePagador: varchar("nomePagador", { length: 100 }),
  statusProcessamento: mysqlEnum("statusProcessamento", ["processado", "nao_encontrado", "erro"]).default("processado").notNull(),
  statusAnterior: varchar("statusAnterior", { length: 30 }),  // status da cobrança antes do processamento
  statusNovo: varchar("statusNovo", { length: 30 }),          // status da cobrança após o processamento
  observacao: text("observacao"),
  // Dados do Bolepix (Segmento Y-04) — preenchidos apenas quando o BTG retorna dados Pix
  pixTipoChave: varchar("pixTipoChave", { length: 20 }),      // CPF, CNPJ, Telefone, E-mail, Chave Aleatória
  pixChave: varchar("pixChave", { length: 100 }),             // Chave Pix ou URL do QRCode
  pixTxid: varchar("pixTxid", { length: 35 }),               // TXID do QRCode
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type RetornoItem = typeof retornoItens.$inferSelect;
export type InsertRetornoItem = typeof retornoItens.$inferInsert;

// Decisões manuais de revisão para exceções de retorno. Não realiza baixa ou conciliação.
export const retornoExcecaoRevisoes = mysqlTable("retornoExcecaoRevisoes", {
  id: int("id").autoincrement().primaryKey(),
  retornoItemId: int("retornoItemId").notNull(),
  acao: mysqlEnum("acaoRevisaoRetorno", ["em_revisao", "ignorada", "demanda_criada"]).notNull(),
  justificativa: text("justificativa").notNull(),
  demandaId: int("demandaId"),
  decididoPorId: int("decididoPorId").notNull(),
  decididoPorNome: varchar("decididoPorNome", { length: 255 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type RetornoExcecaoRevisao = typeof retornoExcecaoRevisoes.$inferSelect;
export type InsertRetornoExcecaoRevisao = typeof retornoExcecaoRevisoes.$inferInsert;

// ─── Recuperação de Senha ──────────────────────────────────────────────────
// Tokens temporários para fluxo "Esqueci minha senha"
// tokenHash = SHA-256 do token enviado por e-mail (nunca armazenar o token bruto)
export const passwordResetTokens = mysqlTable("passwordResetTokens", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  tokenHash: varchar("tokenHash", { length: 64 }).notNull().unique(), // SHA-256 hex
  expiresAt: timestamp("expiresAt").notNull(),
  usedAt: timestamp("usedAt"),
  ipAddress: varchar("ipAddress", { length: 45 }), // IPv4 ou IPv6
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;
export type InsertPasswordResetToken = typeof passwordResetTokens.$inferInsert;

export const loginRateLimits = mysqlTable("loginRateLimits", {
  id: int("id").autoincrement().primaryKey(),
  keyHash: varchar("keyHash", { length: 64 }).notNull().unique(),
  attempts: int("attempts").notNull().default(0),
  windowStartedAt: timestamp("windowStartedAt").defaultNow().notNull(),
  blockedUntil: timestamp("blockedUntil"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type LoginRateLimit = typeof loginRateLimits.$inferSelect;

// ─── Módulo de Auditoria ──────────────────────────────────────────────────────
// Registra TODAS as ações relevantes do sistema para rastreabilidade e compliance.
// Imutável por design: nunca atualizar ou deletar registros de auditoria.
// Severidade: info | warning | critical
// Ação: login_success | login_failed | logout | create | update | delete |
//        export | generate_boleto | generate_remessa | process_retorno |
//        password_reset_request | password_reset_success | role_change |
//        bulk_action | access_denied
export const auditLogs = mysqlTable("auditLogs", {
  id: int("id").autoincrement().primaryKey(),
  // Quem fez a ação
  userId: int("userId"),                                        // null = ação anônima (ex: login falho)
  userName: varchar("userName", { length: 255 }),               // snapshot do nome no momento
  userRole: varchar("userRole", { length: 50 }),                // admin | user | colaborador | sindico
  userEmail: varchar("userEmail", { length: 255 }),             // snapshot do email
  // O que foi feito
  action: varchar("action", { length: 100 }).notNull(),         // ex: "create", "login_success"
  entity: varchar("entity", { length: 100 }),                   // ex: "devedor", "cobranca", "acordo"
  entityId: varchar("entityId", { length: 100 }),               // ID do registro afetado
  entityLabel: varchar("entityLabel", { length: 255 }),         // ex: "João Silva - Apto 101"
  // Contexto
  condominioId: int("condominioId"),                            // condomínio afetado
  condominioNome: varchar("condominioNome", { length: 255 }),   // snapshot do nome
  // Dados de auditoria
  beforeData: text("beforeData"),                               // JSON do estado anterior
  afterData: text("afterData"),                                 // JSON do estado posterior
  metadata: text("metadata"),                                   // JSON com dados extras
  // Segurança
  ipAddress: varchar("ipAddress", { length: 45 }).notNull().default("unknown"),
  userAgent: varchar("userAgent", { length: 500 }),
  sessionId: varchar("sessionId", { length: 100 }),
  // Classificação
  severity: mysqlEnum("severity", ["info", "warning", "critical"]).notNull().default("info"),
  success: int("success").notNull().default(1),                 // 1=sucesso, 0=falha
  errorMessage: varchar("errorMessage", { length: 500 }),       // mensagem de erro se falhou
  // Timestamp imutável
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type AuditLog = typeof auditLogs.$inferSelect;
export type InsertAuditLog = typeof auditLogs.$inferInsert;

// ─── Saúde Operacional ─────────────────────────────────────────────────────────
// Histórico imutável de execuções de jobs e integrações. Mantém o resultado
// operacional sem expor segredos, payloads completos ou dados sensíveis.
export const execucoesOperacionais = mysqlTable("execucoesOperacionais", {
  id: int("id").autoincrement().primaryKey(),
  chave: varchar("chave", { length: 100 }).notNull(),
  nome: varchar("nome", { length: 255 }).notNull(),
  origem: mysqlEnum("origemExecucao", ["manual", "agendada", "sistema", "webhook"]).notNull().default("sistema"),
  status: mysqlEnum("statusExecucao", ["em_andamento", "sucesso", "alerta", "falha"]).notNull().default("em_andamento"),
  iniciadoEm: timestamp("iniciadoEm").defaultNow().notNull(),
  finalizadoEm: timestamp("finalizadoEm"),
  duracaoMs: int("duracaoMs"),
  registrosProcessados: int("registrosProcessados").notNull().default(0),
  registrosCriados: int("registrosCriados").notNull().default(0),
  registrosAtualizados: int("registrosAtualizados").notNull().default(0),
  registrosIgnorados: int("registrosIgnorados").notNull().default(0),
  erros: int("erros").notNull().default(0),
  escopoJson: text("escopoJson"),
  resultadoJson: text("resultadoJson"),
  mensagemErro: text("mensagemErro"),
  iniciadoPorId: int("iniciadoPorId"),
  iniciadoPorNome: varchar("iniciadoPorNome", { length: 255 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type ExecucaoOperacional = typeof execucoesOperacionais.$inferSelect;
export type InsertExecucaoOperacional = typeof execucoesOperacionais.$inferInsert;

// ─── Modelos de Documentos ───────────────────────────────────────────────────
export const modelosDocumento = mysqlTable("modelosDocumento", {
  id: int("id").autoincrement().primaryKey(),
  condominioId: int("condominioId"), // null = modelo global (todos os condomínios)
  nome: varchar("nome", { length: 255 }).notNull(),
  tipo: mysqlEnum("tipo", [
    "proposta_acordo",
    "termo_acordo",
    "notificacao_debito",
    "carta_cobranca",
    "recibo_pagamento",
    "contrato_parcelamento",
    // Tipos jurídicos
    "procuracao",
    "carta_preposto",
    "ata_audiencia",
    "notificacao_juridica",
    "outro",
  ]).notNull().default("outro"),
  // Conteúdo HTML do editor TipTap (inclui variáveis {{nomeDevedor}} etc.)
  conteudoHtml: text("conteudoHtml").notNull(),
  // Configurações visuais — Logo
  logoUrl: text("logoUrl"),           // URL S3 da logo do escritório
  logoAlinhamento: mysqlEnum("logoAlinhamento", ["esquerda", "centro", "direita"]).default("esquerda"),
  logoPosicaoVertical: mysqlEnum("logoPosicaoVertical", ["topo", "rodape"]).default("topo"),
  logoLargura: int("logoLargura").default(120), // largura em px (max 300)
  // Configurações visuais — Marca d'água
  marcaDaguaUrl: text("marcaDaguaUrl"), // URL S3 da imagem de marca d'água
  marcaDaguaOpacidade: int("marcaDaguaOpacidade").default(8), // 1-50 (%)
  marcaDaguaPosicao: mysqlEnum("marcaDaguaPosicao", ["diagonal", "centro", "topo", "rodape"]).default("diagonal"),
  // Editor visual (Canva-like) — JSON com array de CanvasElement
  canvasElements: text("canvasElements"), // JSON serializado
  // Configurações de página
  margemSuperior: int("margemSuperior").default(40),
  margemInferior: int("margemInferior").default(40),
  margemEsquerda: int("margemEsquerda").default(50),
  margemDireita: int("margemDireita").default(50),
  // Metadados
  ativo: int("ativo").default(1).notNull(),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ModeloDocumento = typeof modelosDocumento.$inferSelect;
export type InsertModeloDocumento = typeof modelosDocumento.$inferInsert;

// Anexos de imagens vinculados a um modelo de documento
export const modeloAnexos = mysqlTable("modeloAnexos", {
  id: int("id").autoincrement().primaryKey(),
  modeloId: int("modeloId").notNull(),
  url: text("url").notNull(),           // URL S3 do arquivo
  nomeOriginal: varchar("nomeOriginal", { length: 255 }).notNull(),
  mimeType: varchar("mimeType", { length: 100 }).notNull(),
  tamanhoBytes: int("tamanhoBytes").default(0),
  ordem: int("ordem").default(0),       // ordem de exibição no documento
  legenda: varchar("legenda", { length: 255 }),
  largura: int("largura").default(400), // largura em px no PDF
  alinhamento: mysqlEnum("alinhamento", ["esquerda", "centro", "direita"]).default("centro"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ModeloAnexo = typeof modeloAnexos.$inferSelect;
export type InsertModeloAnexo = typeof modeloAnexos.$inferInsert;

// ─── Módulo Jurídico ─────────────────────────────────────────────────────────

export const juridicoTickets = mysqlTable("juridico_tickets", {
  id: int("id").autoincrement().primaryKey(),
  condominioId: int("condominioId").notNull(),
  titulo: varchar("titulo", { length: 255 }).notNull(),
  descricao: text("descricao").notNull(),
  categoria: mysqlEnum("categoria", [
    "consultoria",
    "notificacao",
    "acao_judicial",
    "cobranca_judicial",
    "assembleia",
    "contrato",
    "outro",
  ]).notNull().default("outro"),
  prioridade: mysqlEnum("prioridade", ["baixa", "media", "alta", "urgente"]).notNull().default("media"),
  status: mysqlEnum("status", [
    "aberto",
    "em_andamento",
    "aguardando_cliente",
    "resolvido",
    "cancelado",
  ]).notNull().default("aberto"),
  responsavelId: int("responsavelId"), // admin/cobrador responsável
  criadoPorId: int("criadoPorId").notNull(), // usuário que abriu
  resolvidoEm: timestamp("resolvidoEm"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type JuridicoTicket = typeof juridicoTickets.$inferSelect;
export type InsertJuridicoTicket = typeof juridicoTickets.$inferInsert;

export const juridicoMensagens = mysqlTable("juridico_mensagens", {
  id: int("id").autoincrement().primaryKey(),
  ticketId: int("ticketId").notNull(),
  autorId: int("autorId").notNull(),
  conteudo: text("conteudo").notNull(),
  tipoAutor: mysqlEnum("tipoAutor", ["cliente", "escritorio", "sistema"]).notNull(),
  // Anexos armazenados como JSON array de { nome, url, tipo }
  anexos: text("anexos"), // JSON
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type JuridicoMensagem = typeof juridicoMensagens.$inferSelect;
export type InsertJuridicoMensagem = typeof juridicoMensagens.$inferInsert;

// ─── Módulo de Perfis e Permissões (RBAC) ────────────────────────────────────

/**
 * Perfis de acesso (ex: Supervisor, Operador, Financeiro, Jurídico)
 * Cada perfil agrupa um conjunto de permissões por módulo.
 */
export const profiles = mysqlTable("profiles", {
  id: int("id").autoincrement().primaryKey(),
  nome: varchar("nome", { length: 100 }).notNull(),
  descricao: text("descricao"),
  cor: varchar("cor", { length: 20 }).default("#6366f1"), // cor do badge
  isSystem: int("isSystem").default(0).notNull(), // 1 = perfil do sistema, não pode ser excluído
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Profile = typeof profiles.$inferSelect;
export type InsertProfile = typeof profiles.$inferInsert;

/**
 * Permissões por módulo/recurso para cada perfil.
 * Cada linha representa: perfil X pode fazer ação Y no módulo Z.
 *
 * Módulos disponíveis: dashboard, condominios, devedores, cobrancas, acordos,
 *   tentativas, relatorios, importacoes, automacao, juridico, banco, configuracoes,
 *   usuarios, perfis, auditoria
 *
 * Ações disponíveis: visualizar, criar, editar, excluir, exportar, aprovar
 */
export const profilePermissions = mysqlTable("profile_permissions", {
  id: int("id").autoincrement().primaryKey(),
  profileId: int("profileId").notNull(),
  modulo: varchar("modulo", { length: 60 }).notNull(),
  acao: varchar("acao", { length: 30 }).notNull(), // visualizar | criar | editar | excluir | exportar | aprovar
  permitido: int("permitido").default(1).notNull(), // 1 = permitido, 0 = negado
});
export type ProfilePermission = typeof profilePermissions.$inferSelect;
export type InsertProfilePermission = typeof profilePermissions.$inferInsert;

/**
 * Vínculo entre usuário e perfil.
 * Um usuário pode ter exatamente um perfil ativo.
 * O campo profileId é armazenado diretamente na tabela users (via coluna separada abaixo).
 * Esta tabela armazena o histórico de atribuições para auditoria.
 */
export const userProfileHistory = mysqlTable("user_profile_history", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  profileId: int("profileId").notNull(),
  atribuidoPorId: int("atribuidoPorId").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type UserProfileHistory = typeof userProfileHistory.$inferSelect;

// ─── Configuração de E-mail Microsoft 365 ────────────────────────────────────
export const emailConfig = mysqlTable("emailConfig", {
  id: int("id").autoincrement().primaryKey(),
  // Credenciais Azure AD (Microsoft Graph)
  tenantId: varchar("tenantId", { length: 255 }).notNull(),
  clientId: varchar("clientId", { length: 255 }).notNull(),
  clientSecret: text("clientSecret").notNull(), // armazenado criptografado
  emailRemetente: varchar("emailRemetente", { length: 255 }).notNull(), // ex: cobranca@escritorio.com.br
  nomeRemetente: varchar("nomeRemetente", { length: 255 }).notNull().default("Sistema de Cobranças"),
  ativo: int("ativo").default(1).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type EmailConfig = typeof emailConfig.$inferSelect;
export type InsertEmailConfig = typeof emailConfig.$inferInsert;

// ─── Histórico de E-mails Enviados ───────────────────────────────────────────
export const emailsEnviados = mysqlTable("emailsEnviados", {
  id: int("id").autoincrement().primaryKey(),
  devedorId: int("devedorId").notNull(),
  condominioId: int("condominioId"),
  enviadoPorId: int("enviadoPorId"), // userId do operador
  destinatario: varchar("destinatario", { length: 255 }).notNull(), // e-mail do devedor
  assunto: varchar("assunto", { length: 500 }).notNull(),
  corpo: text("corpo").notNull(), // HTML do e-mail enviado
  modeloId: int("modeloId"), // modelo de documento usado (opcional)
  status: mysqlEnum("status", ["enviado", "erro", "pendente"]).default("pendente").notNull(),
  erro: text("erro"), // mensagem de erro se falhou
  enviadoEm: timestamp("enviadoEm"),
  // ── Comprovante de envio ──
  remetente: varchar("remetente", { length: 255 }), // caixa do Microsoft 365 usada no envio
  destinatariosExtras: text("destinatariosExtras"), // JSON: demais destinatários (ex.: e-mail 2)
  origem: varchar("origem", { length: 20 }), // manual | regua | teste | reenvio
  reguaId: int("reguaId"),
  posicaoId: int("posicaoId"),
  envioId: varchar("envioId", { length: 64 }), // UUID gravado no cabeçalho X-Luminus-Envio-Id
  graphMessageId: varchar("graphMessageId", { length: 255 }), // id da mensagem no Microsoft 365 (quando disponível)
  internetMessageId: varchar("internetMessageId", { length: 512 }), // Message-ID (rastreável no Exchange)
  conteudoHash: varchar("conteudoHash", { length: 64 }), // SHA-256 de remetente+destinatários+assunto+corpo+envioId
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => [
  index("emailsEnviados_createdAt_idx").on(table.createdAt),
  index("emailsEnviados_devedor_idx").on(table.devedorId),
]);
export type EmailEnviado = typeof emailsEnviados.$inferSelect;
export type InsertEmailEnviado = typeof emailsEnviados.$inferInsert;

// ─── WhatsApp Z-API ───────────────────────────────────────────────────────────
export const whatsappInstancias = mysqlTable("whatsappInstancias", {
  id: int("id").autoincrement().primaryKey(),
  nome: varchar("nome", { length: 100 }).notNull(), // ex: "Cobrança", "Jurídico"
  setor: mysqlEnum("setor", ["cobranca", "juridico", "geral"]).default("geral").notNull(),
  instanceId: varchar("instanceId", { length: 255 }).notNull(),
  token: varchar("token", { length: 500 }).notNull(),
  clientToken: varchar("clientToken", { length: 500 }).notNull(),
  webhookUrl: varchar("webhookUrl", { length: 500 }),
  ativo: int("ativo").default(1).notNull(),
  // Horário de atendimento (bot recebe mensagens)
  horarioAtendimentoInicio: varchar("horarioAtendimentoInicio", { length: 5 }).default("08:00").notNull(),
  horarioAtendimentoFim: varchar("horarioAtendimentoFim", { length: 5 }).default("20:00").notNull(),
  diasAtendimento: varchar("diasAtendimento", { length: 20 }).default("1,2,3,4,5").notNull(), // 0=dom,1=seg,...,6=sab
  mensagemForaHorario: text("mensagemForaHorario"), // mensagem enviada fora do horário
  // Horário de envio da fila proativa (régua de cobranças)
  horarioInicioEnvio: varchar("horarioInicioEnvio", { length: 5 }).default("08:00").notNull(),
  horarioFimEnvio: varchar("horarioFimEnvio", { length: 5 }).default("20:00").notNull(),
  diasSemana: varchar("diasSemana", { length: 20 }).default("1,2,3,4,5").notNull(),
  delayMinSegundos: int("delayMinSegundos").default(8).notNull(),
  delayMaxSegundos: int("delayMaxSegundos").default(25).notNull(),
  limiteHora: int("limiteHora").default(20).notNull(),
  limiteDia: int("limiteDia").default(150).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type WhatsappInstancia = typeof whatsappInstancias.$inferSelect;
export type InsertWhatsappInstancia = typeof whatsappInstancias.$inferInsert;

export const whatsappConversas = mysqlTable("whatsappConversas", {
  id: int("id").autoincrement().primaryKey(),
  instanciaId: int("instanciaId").notNull(),
  telefone: varchar("telefone", { length: 30 }).notNull(), // ex: 5521999999999
  nomeContato: varchar("nomeContato", { length: 255 }),
  devedorId: int("devedorId"), // vínculo opcional com devedor
  ultimaMensagem: text("ultimaMensagem"),
  ultimaMensagemEm: timestamp("ultimaMensagemEm"),
  naoLidas: int("naoLidas").default(0).notNull(),
  isGroup: int("isGroup").default(0).notNull(), // 1 = conversa de grupo WhatsApp
  nomeGrupo: varchar("nomeGrupo", { length: 255 }), // nome do grupo (para grupos)
  status: mysqlEnum("status", ["aberta", "fechada", "aguardando"]).default("aberta").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type WhatsappConversa = typeof whatsappConversas.$inferSelect;
export type InsertWhatsappConversa = typeof whatsappConversas.$inferInsert;

export const whatsappMensagens = mysqlTable("whatsappMensagens", {
  id: int("id").autoincrement().primaryKey(),
  conversaId: int("conversaId").notNull(),
  instanciaId: int("instanciaId").notNull(),
  direction: mysqlEnum("direction", ["in", "out"]).notNull(),
  tipo: mysqlEnum("tipo", ["text", "image", "document", "audio", "video", "sticker"]).default("text").notNull(),
  conteudo: text("conteudo"),
  mediaUrl: varchar("mediaUrl", { length: 1000 }),
  nomeArquivo: varchar("nomeArquivo", { length: 255 }),
  status: mysqlEnum("status", ["enviada", "entregue", "lida", "erro"]).default("enviada").notNull(),
  zApiMessageId: varchar("zApiMessageId", { length: 255 }),
  enviadoPorId: int("enviadoPorId"), // userId do operador (para mensagens out)
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type WhatsappMensagem = typeof whatsappMensagens.$inferSelect;
export type InsertWhatsappMensagem = typeof whatsappMensagens.$inferInsert;

// ═══════════════════════════════════════════════════════════════════════════
// MÓDULO DE MULTIATENDIMENTO
// ═══════════════════════════════════════════════════════════════════════════

// Departamentos de atendimento (ex: Cobrança, Jurídico, Suporte)
export const atendimentoDepartamentos = mysqlTable("atendimentoDepartamentos", {
  id: int("id").autoincrement().primaryKey(),
  nome: varchar("nome", { length: 100 }).notNull(),
  descricao: text("descricao"),
  cor: varchar("cor", { length: 20 }).default("#6366f1").notNull(), // cor para UI
  instanciaId: int("instanciaId"), // instância WhatsApp vinculada (opcional)
  slaMinutos: int("slaMinutos").default(60).notNull(), // SLA padrão em minutos
  limiteChatsSimultaneos: int("limiteChatsSimultaneos").default(5).notNull(),
  distribuicaoAutomatica: int("distribuicaoAutomatica").default(1).notNull(), // 0=manual, 1=auto
  ativo: int("ativo").default(1).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type AtendimentoDepartamento = typeof atendimentoDepartamentos.$inferSelect;
export type InsertAtendimentoDepartamento = typeof atendimentoDepartamentos.$inferInsert;

// Vínculo operador ↔ departamento
export const atendimentoOperadores = mysqlTable("atendimentoOperadores", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  departamentoId: int("departamentoId").notNull(),
  status: mysqlEnum("status", ["online", "offline", "ausente", "ocupado"]).default("offline").notNull(),
  limiteChats: int("limiteChats").default(5).notNull(),
  chatsAtivos: int("chatsAtivos").default(0).notNull(),
  ultimaAtividade: timestamp("ultimaAtividade"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type AtendimentoOperador = typeof atendimentoOperadores.$inferSelect;
export type InsertAtendimentoOperador = typeof atendimentoOperadores.$inferInsert;

// Etiquetas para categorizar conversas
export const atendimentoEtiquetas = mysqlTable("atendimentoEtiquetas", {
  id: int("id").autoincrement().primaryKey(),
  nome: varchar("nome", { length: 80 }).notNull(),
  cor: varchar("cor", { length: 20 }).default("#22c55e").notNull(),
  descricao: text("descricao"),
  ativo: int("ativo").default(1).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type AtendimentoEtiqueta = typeof atendimentoEtiquetas.$inferSelect;
export type InsertAtendimentoEtiqueta = typeof atendimentoEtiquetas.$inferInsert;

// Mensagens rápidas (respostas pré-definidas)
export const atendimentoMensagensRapidas = mysqlTable("atendimentoMensagensRapidas", {
  id: int("id").autoincrement().primaryKey(),
  titulo: varchar("titulo", { length: 100 }).notNull(), // nome de exibição
  atalho: varchar("atalho", { length: 50 }).notNull(), // ex: "/boleto"
  conteudo: text("conteudo").notNull(),
  departamentoId: int("departamentoId"), // null = global
  criadoPorId: int("criadoPorId").notNull(),
  ativo: int("ativo").default(1).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type AtendimentoMensagemRapida = typeof atendimentoMensagensRapidas.$inferSelect;
export type InsertAtendimentoMensagemRapida = typeof atendimentoMensagensRapidas.$inferInsert;

// Atendimentos (cada conversa aberta vira um atendimento)
export const atendimentos = mysqlTable("atendimentos", {
  id: int("id").autoincrement().primaryKey(),
  conversaId: int("conversaId").notNull(), // FK → whatsappConversas
  departamentoId: int("departamentoId"),
  operadorId: int("operadorId"), // userId do operador atual (null = na fila)
  devedorId: int("devedorId"), // vínculo com devedor
  cobrancaId: int("cobrancaId"), // vínculo com cobrança específica
  protocolo: varchar("protocolo", { length: 30 }).notNull(), // número único ex: "ATD-2024-00001"
  status: mysqlEnum("status", [
    "automatico",   // sendo atendido pelo bot (fluxo automático)
    "aguardando",   // na fila, sem operador
    "em_atendimento", // com operador
    "transferido",  // aguardando novo operador após transferência
    "resolvido",    // finalizado com sucesso
    "abandonado",   // cliente saiu sem ser atendido
  ]).default("aguardando").notNull(),
  prioridade: mysqlEnum("prioridade", ["baixa", "normal", "alta", "urgente"]).default("normal").notNull(),
  slaLimite: timestamp("slaLimite"), // deadline do SLA
  slaViolado: int("slaViolado").default(0).notNull(), // 0=ok, 1=violado
  tempoEspera: int("tempoEspera"), // segundos na fila até ser atendido
  tempoAtendimento: int("tempoAtendimento"), // segundos totais do atendimento
  iniciadoEm: timestamp("iniciadoEm").defaultNow().notNull(),
  atendidoEm: timestamp("atendidoEm"), // quando operador assumiu
  resolvidoEm: timestamp("resolvidoEm"),
  motivoFechamento: text("motivoFechamento"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Atendimento = typeof atendimentos.$inferSelect;
export type InsertAtendimento = typeof atendimentos.$inferInsert;

// Histórico de transferências
export const atendimentoTransferencias = mysqlTable("atendimentoTransferencias", {
  id: int("id").autoincrement().primaryKey(),
  atendimentoId: int("atendimentoId").notNull(),
  deOperadorId: int("deOperadorId"), // null = sistema/fila
  paraOperadorId: int("paraOperadorId"), // null = fila
  paraDepartamentoId: int("paraDepartamentoId"),
  motivo: text("motivo"),
  transferidoPorId: int("transferidoPorId").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type AtendimentoTransferencia = typeof atendimentoTransferencias.$inferSelect;

// Etiquetas aplicadas a atendimentos (N:N)
export const atendimentoEtiquetasAplicadas = mysqlTable("atendimentoEtiquetasAplicadas", {
  id: int("id").autoincrement().primaryKey(),
  atendimentoId: int("atendimentoId").notNull(),
  etiquetaId: int("etiquetaId").notNull(),
  aplicadoPorId: int("aplicadoPorId").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// Notas internas (visíveis apenas para operadores, não para o cliente)
export const atendimentoNotas = mysqlTable("atendimentoNotas", {
  id: int("id").autoincrement().primaryKey(),
  atendimentoId: int("atendimentoId").notNull(),
  autorId: int("autorId").notNull(),
  conteudo: text("conteudo").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type AtendimentoNota = typeof atendimentoNotas.$inferSelect;
export type InsertAtendimentoNota = typeof atendimentoNotas.$inferInsert;

// Avaliações de atendimento (CSAT)
export const atendimentoAvaliacoes = mysqlTable("atendimentoAvaliacoes", {
  id: int("id").autoincrement().primaryKey(),
  atendimentoId: int("atendimentoId").notNull(),
  nota: int("nota").notNull(), // 1-5
  comentario: text("comentario"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type AtendimentoAvaliacao = typeof atendimentoAvaliacoes.$inferSelect;

// Atualizações de status do operador (para supervisão em tempo real)
export const atendimentoStatusLog = mysqlTable("atendimentoStatusLog", {
  id: int("id").autoincrement().primaryKey(),
  operadorId: int("operadorId").notNull(), // userId
  statusAnterior: varchar("statusAnterior", { length: 20 }),
  statusNovo: varchar("statusNovo", { length: 20 }).notNull(),
  motivo: varchar("motivo", { length: 255 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// ─── Fluxos de Atendimento (Chatbot) ─────────────────────────────────────────

// Fluxo principal: conjunto de nós que formam o bot
export const botFluxos = mysqlTable("botFluxos", {
  id: int("id").autoincrement().primaryKey(),
  nome: varchar("nome", { length: 100 }).notNull(),
  descricao: text("descricao"),
  ativo: boolean("ativo").default(true).notNull(), // true=ativo, false=inativo
  instanciaId: int("instanciaId"), // null = todos as instâncias
  gatilho: varchar("gatilho", { length: 20 }).default("primeira_mensagem").notNull(), // primeira_mensagem | palavra_chave
  palavraChave: varchar("palavraChave", { length: 100 }), // usado quando gatilho=palavra_chave
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type BotFluxo = typeof botFluxos.$inferSelect;
export type InsertBotFluxo = typeof botFluxos.$inferInsert;

// Nós do fluxo: cada passo do bot
// tipo: inicio | mensagem | botoes | transferir | encerrar
export const botNos = mysqlTable("botNos", {
  id: int("id").autoincrement().primaryKey(),
  fluxoId: int("fluxoId").notNull(),
  tipo: varchar("tipo", { length: 30 }).notNull(), // inicio | mensagem | botoes | transferir | encerrar
  titulo: varchar("titulo", { length: 100 }).notNull(), // nome interno do nó
  // conteudo JSON: { texto, botoes: [{label, proximoNoId}], departamentoId, mensagemEncerramento }
  conteudo: json("conteudo").notNull(),
  ordem: int("ordem").default(0).notNull(), // ordem de exibição no editor
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type BotNo = typeof botNos.$inferSelect;
export type InsertBotNo = typeof botNos.$inferInsert;

// Sessões ativas do bot por conversa
export const botSessoes = mysqlTable("botSessoes", {
  id: int("id").autoincrement().primaryKey(),
  conversaId: int("conversaId").notNull(),
  fluxoId: int("fluxoId").notNull(),
  noAtualId: int("noAtualId"), // null = fluxo encerrado
  status: varchar("status", { length: 20 }).default("ativa").notNull(), // ativa | encerrada | transferida
  dados: json("dados"), // dados coletados durante o fluxo
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type BotSessao = typeof botSessoes.$inferSelect;
export type InsertBotSessao = typeof botSessoes.$inferInsert;

// ─── Custas Judiciais ──────────────────────────────────────────────────────────
// Lançamentos de custas judiciais por devedor (distribuição, citação, perícia, etc.)
export const custasJudiciais = mysqlTable("custasJudiciais", {
  id: int("id").autoincrement().primaryKey(),
  devedorId: int("devedorId").notNull(),
  condominioId: int("condominioId").notNull(),
  descricao: varchar("descricao", { length: 255 }).notNull(),
  valor: int("valor").notNull(), // em centavos
  data: timestamp("data").notNull(),
  tipo: mysqlEnum("tipoCusta", [
    "distribuicao",
    "citacao",
    "pericia",
    "honorarios_periciais",
    "diligencia",
    "outros",
  ]).default("outros").notNull(),
  observacoes: text("observacoes"),
  createdBy: int("createdBy"), // userId do operador que lançou
  // Controle de inclusão em acordo: null = livre para novo acordo, >0 = já incluída no acordo informado
  acordoId: int("acordoId"), // FK para acordos.id (nullable = custa livre)
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type CustaJudicial = typeof custasJudiciais.$inferSelect;
export type InsertCustaJudicial = typeof custasJudiciais.$inferInsert;

// ─── Módulo Jurídico — Central de Demandas ────────────────────────────────────

// Colunas do quadro Kanban de demandas (customizáveis pelo admin)
export const colunasDemanda = mysqlTable("colunasDemanda", {
  id: int("id").autoincrement().primaryKey(),
  nome: varchar("nome", { length: 100 }).notNull(),
  icone: varchar("icone", { length: 10 }).default("📋").notNull(),
  cor: varchar("cor", { length: 30 }).default("slate").notNull(), // tailwind color name
  ordem: int("ordem").default(0).notNull(),
  padrao: int("padrao").default(0).notNull(), // 1 = coluna padrão do sistema (não pode ser excluída)
  tipo: mysqlEnum("tipoColuna", ["entrada", "intermediaria", "saida"]).default("intermediaria").notNull(), // entrada=Demandas Recebidas, saida=Demandas Resolvidas
  userId: int("userId"), // null = coluna global (fixas); preenchido = coluna pessoal do usuário
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type ColunaDemanda = typeof colunasDemanda.$inferSelect;
export type InsertColunaDemanda = typeof colunasDemanda.$inferInsert;

// Demandas jurídicas
export const demandas = mysqlTable("demandas", {
  id: int("id").autoincrement().primaryKey(),
  numero: varchar("numero", { length: 20 }).notNull().unique(), // ex: #1258
  condominioId: int("condominioId"),
  equipeId: int("equipeId"), // Vínculo explícito; NULL preserva a carteira legada.
  colunaId: int("colunaId").notNull(), // FK para colunasDemanda.id
  // Solicitante
  solicitante: varchar("solicitante", { length: 255 }),
  solicitanteTipo: varchar("solicitanteTipo", { length: 50 }), // Síndico, Morador, Administradora, etc.
  // Canal de origem
  canal: mysqlEnum("canalDemanda", [
    "whatsapp",
    "email",
    "portal",
    "telefone",
    "presencial",
    "assembleia",
    "processo_interno",
    "manual",
  ]).default("manual").notNull(),
  // Classificação
  assunto: varchar("assunto", { length: 255 }).notNull(),
  descricao: text("descricao"),
  tipo: mysqlEnum("tipoDemanda", [
    // Jurídico Consultivo
    "parecer",
    "convencao",
    "assembleia",
    "multa",
    "notificacao",
    "contratos",
    // Jurídico Contencioso
    "cobranca_judicial",
    "processo",
    "audiencia",
    "execucao",
    "acompanhamento",
    // Administrativo
    "documentacao",
    "relatorio",
    "cadastro",
    "outro",
  ]).default("outro").notNull(),
  // Prioridade e SLA
  prioridade: mysqlEnum("prioridadeDemanda", ["baixa", "media", "alta", "urgente"]).default("media").notNull(),
  prazo: timestamp("prazo"), // data limite (SLA)
  // Responsável
  responsavelId: int("responsavelId"), // FK para users.id
  responsavelNome: varchar("responsavelNome", { length: 255 }), // nome livre (caso não seja usuário do sistema)
  // Vinculação com devedor/cobrança (opcional)
  devedorId: int("devedorId"),
  cobrancaId: int("cobrancaId"),
  // Dados do devedor no momento da escalada (snapshot)
  valorDivida: int("valorDivida"), // em centavos
  nomeDevedor: varchar("nomeDevedor", { length: 255 }),
  cpfDevedor: varchar("cpfDevedor", { length: 20 }),
  unidadeDevedor: varchar("unidadeDevedor", { length: 50 }),
  qtdCobrancas: int("qtdCobrancas"),
  // Status da demanda (controlado pelo Kanban)
  status: mysqlEnum("statusDemanda", ["aberta", "em_andamento", "concluida", "cancelada"]).default("aberta").notNull(),
  resolvidoEm: timestamp("resolvidoEm"), // data de conclusão
  ordemColuna: int("ordemColuna").default(0).notNull(), // posição dentro da coluna (para reordenamento estilo Trello)
  // Controle
  criadoPorId: int("criadoPorId"), // userId
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Demanda = typeof demandas.$inferSelect;
export type InsertDemanda = typeof demandas.$inferInsert;

// Timeline de eventos de cada demanda
export const timelineDemanda = mysqlTable("timelineDemanda", {
  id: int("id").autoincrement().primaryKey(),
  demandaId: int("demandaId").notNull(),
  tipo: mysqlEnum("tipoEventoDemanda", [
    "criacao",
    "atribuicao",
    "movimentacao",
    "comentario",
    "anexo",
    "email",
    "whatsapp",
    "conclusao",
    "cancelamento",
    "outro",
  ]).default("outro").notNull(),
  descricao: text("descricao").notNull(),
  usuarioId: int("usuarioId"),
  usuarioNome: varchar("usuarioNome", { length: 255 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type TimelineEventoDemanda = typeof timelineDemanda.$inferSelect;
export type InsertTimelineEventoDemanda = typeof timelineDemanda.$inferInsert;

// Anexos de demandas
export const anexosDemanda = mysqlTable("anexosDemanda", {
  id: int("id").autoincrement().primaryKey(),
  demandaId: int("demandaId").notNull(),
  nome: varchar("nome", { length: 255 }).notNull(),
  url: text("url").notNull(),
  fileKey: varchar("fileKey", { length: 500 }),
  tamanho: int("tamanho"), // bytes
  mimeType: varchar("mimeType", { length: 100 }),
  uploadadoPorId: int("uploadadoPorId"),
  uploadadoPorNome: varchar("uploadadoPorNome", { length: 255 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type AnexoDemanda = typeof anexosDemanda.$inferSelect;
export type InsertAnexoDemanda = typeof anexosDemanda.$inferInsert;

// Assembleias
export const assembleias = mysqlTable("assembleias", {
  id: int("id").autoincrement().primaryKey(),
  condominioId: int("condominioId"),
  tipo: mysqlEnum("tipoAssembleia", [
    "ordinaria",
    "extraordinaria",
    "prestacao_contas",
    "eleicao",
    "outro",
  ]).default("ordinaria").notNull(),
  data: timestamp("data").notNull(),
  hora: varchar("hora", { length: 5 }).notNull(), // "HH:MM"
  endereco: varchar("endereco", { length: 500 }),
  advogadoResponsavelId: int("advogadoResponsavelId"), // FK para users.id
  advogadoNome: varchar("advogadoNome", { length: 255 }),
  status: mysqlEnum("statusAssembleia", ["agendada", "realizada", "cancelada"]).default("agendada").notNull(),
  pauta: text("pauta"),
  ata: text("ata"),
  horasGastas: decimal("horasGastas", { precision: 5, scale: 2 }),
  observacoes: text("observacoes"),
  criadoPorId: int("criadoPorId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Assembleia = typeof assembleias.$inferSelect;
export type InsertAssembleia = typeof assembleias.$inferInsert;

// ─── Processos Judiciais ──────────────────────────────────────────────────────
export const processosJudiciais = mysqlTable("processosJudiciais", {
  id: int("id").autoincrement().primaryKey(),
  numeroCNJ: varchar("numeroCNJ", { length: 30 }).notNull(),
  tribunal: varchar("tribunal", { length: 20 }).notNull(),
  tribunalAlias: varchar("tribunalAlias", { length: 50 }),
  comarca: varchar("comarca", { length: 255 }),
  vara: varchar("vara", { length: 255 }),
  classe: varchar("classe", { length: 255 }),
  assunto: varchar("assunto", { length: 500 }),
  tipo: mysqlEnum("tipoProcesso", [
    "civel", "trabalhista", "previdenciario", "criminal", "tributario", "administrativo", "outro",
  ]).default("civel").notNull(),
  faseProcessual: mysqlEnum("faseProcessual", [
    "distribuicao", "citacao", "contestacao", "instrucao", "audiencia",
    "sentenca", "recurso", "transito_julgado", "execucao", "arquivado", "outro",
  ]).default("distribuicao").notNull(),
  status: mysqlEnum("statusProcesso", ["ativo", "suspenso", "arquivado", "encerrado"]).default("ativo").notNull(),
  dataAjuizamento: timestamp("dataAjuizamento"),
  dataUltimaMovimentacao: timestamp("dataUltimaMovimentacao"),
  condominioId: int("condominioId"),
  condominioNome: varchar("condominioNome", { length: 255 }),
  demandaId: int("demandaId"),
  advogadoId: int("advogadoId"),
  advogadoNome: varchar("advogadoNome", { length: 255 }),
  valorCausa: int("valorCausa"),
  valorCondenacao: int("valorCondenacao"),
  datajudId: varchar("datajudId", { length: 200 }),
  datajudSincronizadoEm: timestamp("datajudSincronizadoEm"),
  observacoes: text("observacoes"),
  criadoPorId: int("criadoPorId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type ProcessoJudicial = typeof processosJudiciais.$inferSelect;
export type InsertProcessoJudicial = typeof processosJudiciais.$inferInsert;

export const partesProcesso = mysqlTable("partesProcesso", {
  id: int("id").autoincrement().primaryKey(),
  processoId: int("processoId").notNull(),
  tipo: mysqlEnum("tipoParteProcesso", ["autor", "reu", "terceiro", "outro"]).default("autor").notNull(),
  nome: varchar("nome", { length: 255 }).notNull(),
  cpfCnpj: varchar("cpfCnpj", { length: 20 }),
  representante: varchar("representante", { length: 255 }),
  observacoes: varchar("observacoes", { length: 500 }),
  // Advogados estruturados (JSON array: [{nome, oab}])
  advogadosJson: text("advogadosJson"), // JSON serializado
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type ParteProcesso = typeof partesProcesso.$inferSelect;
export type InsertParteProcesso = typeof partesProcesso.$inferInsert;

export const movimentacoesProcesso = mysqlTable("movimentacoesProcesso", {
  id: int("id").autoincrement().primaryKey(),
  processoId: int("processoId").notNull(),
  data: timestamp("data").notNull(),
  descricao: text("descricao").notNull(),
  tipo: mysqlEnum("tipoMovimentacao", [
    "distribuicao", "citacao", "contestacao", "audiencia", "sentenca",
    "recurso", "despacho", "decisao", "peticao", "transito_julgado", "execucao", "outro",
  ]).default("outro").notNull(),
  origem: mysqlEnum("origemMovimentacao", ["manual", "datajud", "tjrj"]).default("manual").notNull(),
  codigoDatajud: int("codigoDatajud"),
  // Identificador único do TJRJ para evitar duplicatas na sincronização
  tjrjOrdem: int("tjrjOrdem"),
  // Complementos do DataJud (inteiro teor, publicação, etc.) — JSON array
  complementosJson: text("complementosJson"), // JSON serializado [{nome, valor}]
  // Dados de publicação
  nomeOrgao: varchar("nomeOrgao", { length: 255 }),
  tipoComunicacao: varchar("tipoComunicacao", { length: 100 }),
  meioPublicacao: varchar("meioPublicacao", { length: 100 }),
  usuarioId: int("usuarioId"),
  usuarioNome: varchar("usuarioNome", { length: 255 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type MovimentacaoProcesso = typeof movimentacoesProcesso.$inferSelect;
export type InsertMovimentacaoProcesso = typeof movimentacoesProcesso.$inferInsert;

export const financeirosProcesso = mysqlTable("financeirosProcesso", {
  id: int("id").autoincrement().primaryKey(),
  processoId: int("processoId").notNull(),
  tipo: mysqlEnum("tipoFinanceiroProcesso", [
    "custas", "honorarios", "despesas", "deposito", "condenacao", "reembolso", "outro",
  ]).default("custas").notNull(),
  descricao: varchar("descricao", { length: 500 }).notNull(),
  valor: int("valor").notNull(),
  data: timestamp("data").notNull(),
  pago: boolean("pago").default(false).notNull(),
  dataPagamento: timestamp("dataPagamento"),
  criadoPorId: int("criadoPorId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type FinanceiroProcesso = typeof financeirosProcesso.$inferSelect;
export type InsertFinanceiroProcesso = typeof financeirosProcesso.$inferInsert;

// ─── Prazos Jurídicos ─────────────────────────────────────────────────────────
export const prazosJuridicos = mysqlTable("prazosJuridicos", {
  id: int("id").autoincrement().primaryKey(),
  titulo: varchar("titulo", { length: 255 }).notNull(),
  tipo: mysqlEnum("tipoPrazo", [
    "processual", "contratual", "administrativo", "audiencia", "recurso", "interno", "outro",
  ]).default("processual").notNull(),
  processoId: int("processoId"),
  demandaId: int("demandaId"),
  condominioId: int("condominioId"),
  condominioNome: varchar("condominioNome", { length: 255 }),
  responsavelId: int("responsavelId"),
  responsavelNome: varchar("responsavelNome", { length: 255 }),
  dataLimite: timestamp("dataLimite").notNull(),
  // Memória do cálculo (quando o prazo foi contado a partir da publicação)
  dataPublicacao: varchar("dataPublicacao", { length: 10 }),
  diasPrazo: int("diasPrazo"),
  contagemPrazo: mysqlEnum("contagemPrazo", ["uteis", "corridos"]),
  alertas: text("alertas"),
  status: mysqlEnum("statusPrazo", ["pendente", "concluido", "cancelado", "atrasado"]).default("pendente").notNull(),
  concluidoEm: timestamp("concluidoEm"),
  observacoes: text("observacoes"),
  criadoPorId: int("criadoPorId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type PrazoJuridico = typeof prazosJuridicos.$inferSelect;

// Dias sem contagem de prazo cadastrados pelo escritório (suspensões do tribunal, pontos facultativos)
export const suspensoesPrazo = mysqlTable("suspensoesPrazo", {
  id: int("id").autoincrement().primaryKey(),
  inicio: varchar("inicio", { length: 10 }).notNull(), // YYYY-MM-DD
  fim: varchar("fim", { length: 10 }).notNull(),
  descricao: varchar("descricao", { length: 255 }).notNull(),
  criadoPorId: int("criadoPorId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => [index("suspensoesPrazo_periodo_idx").on(table.inicio, table.fim)]);
export type SuspensaoPrazo = typeof suspensoesPrazo.$inferSelect;
export type InsertPrazoJuridico = typeof prazosJuridicos.$inferInsert;

// ─── MNI TJRJ — Credenciais ───────────────────────────────────────────────────
export const mniCredenciais = mysqlTable("mniCredenciais", {
  id: int("id").autoincrement().primaryKey(),
  tribunal: varchar("tribunal", { length: 50 }).notNull().default("TJRJ"),
  idConsultante: varchar("idConsultante", { length: 255 }).notNull(),
  senhaConsultante: varchar("senhaConsultante", { length: 500 }).notNull(),
  ambiente: mysqlEnum("ambienteMNI", ["homologacao", "producao"]).default("homologacao").notNull(),
  urlWsdl: varchar("urlWsdl", { length: 500 }),
  ativo: boolean("ativo").default(false).notNull(),
  ultimoTesteEm: timestamp("ultimoTesteEm"),
  ultimoTesteStatus: varchar("ultimoTesteStatus", { length: 50 }),
  criadoPorId: int("criadoPorId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type MniCredencial = typeof mniCredenciais.$inferSelect;
export type InsertMniCredencial = typeof mniCredenciais.$inferInsert;

// ─── MNI TJRJ — Intimações / Avisos ──────────────────────────────────────────
export const intimacoesMNI = mysqlTable("intimacoesMNI", {
  id: int("id").autoincrement().primaryKey(),
  idAviso: varchar("idAviso", { length: 255 }).unique(),
  processoId: int("processoId"),
  numeroCNJ: varchar("numeroCNJ", { length: 30 }),
  tipoAviso: varchar("tipoAviso", { length: 100 }),
  tipoComunicacao: varchar("tipoComunicacao", { length: 100 }),
  dataDisponibilizacao: timestamp("dataDisponibilizacao"),
  dataPublicacao: timestamp("dataPublicacao"),
  orgao: varchar("orgao", { length: 255 }),
  vara: varchar("vara", { length: 255 }),
  comarca: varchar("comarca", { length: 255 }),
  teor: text("teor"),
  parametrosJson: text("parametrosJson"),
  partesJson: text("partesJson"),
  status: mysqlEnum("statusIntimacao", [
    "pendente", "visualizado", "tratado", "descartado",
  ]).default("pendente").notNull(),
  tratadoPorId: int("tratadoPorId"),
  tratadoPorNome: varchar("tratadoPorNome", { length: 255 }),
  tratadoEm: timestamp("tratadoEm"),
  observacoes: text("observacoes"),
  prazoGeradoId: int("prazoGeradoId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type IntimacaoMNI = typeof intimacoesMNI.$inferSelect;
export type InsertIntimacaoMNI = typeof intimacoesMNI.$inferInsert;

// ─── MNI TJRJ — Log de Sincronizações ────────────────────────────────────────
export const sincronizacoesMNI = mysqlTable("sincronizacoesMNI", {
  id: int("id").autoincrement().primaryKey(),
  processoId: int("processoId"),
  numeroCNJ: varchar("numeroCNJ", { length: 30 }),
  tipo: mysqlEnum("tipoSincMNI", ["processo", "avisos", "teor"]).default("processo").notNull(),
  status: mysqlEnum("statusSincMNI", ["sucesso", "erro", "parcial"]).default("sucesso").notNull(),
  movimentacoesImportadas: int("movimentacoesImportadas").default(0),
  avisosImportados: int("avisosImportados").default(0),
  erroMsg: text("erroMsg"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type SincronizacaoMNI = typeof sincronizacoesMNI.$inferSelect;
export type InsertSincronizacaoMNI = typeof sincronizacoesMNI.$inferInsert;

// ─── Publicações Jurídicas — Monitoramentos ───────────────────────────────────
export const monitoramentosPublicacoes = mysqlTable("monitoramentosPublicacoes", {
  id: int("id").autoincrement().primaryKey(),
  advogadoNome: varchar("advogadoNome", { length: 255 }).notNull(), // Nome do advogado a monitorar
  oab: varchar("oab", { length: 30 }),          // Ex: OAB/RJ 123456
  uf: varchar("uf", { length: 2 }),             // Ex: RJ, SP, MG
  palavrasChave: text("palavrasChave"),          // Palavras adicionais separadas por vírgula
  ativo: int("ativo").default(1).notNull(),      // 1 = ativo, 0 = pausado
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type MonitoramentoPublicacao = typeof monitoramentosPublicacoes.$inferSelect;
export type InsertMonitoramentoPublicacao = typeof monitoramentosPublicacoes.$inferInsert;

// ─── Publicações Jurídicas — Publicações Capturadas ──────────────────────────
export const publicacoes = mysqlTable("publicacoes", {
  id: int("id").autoincrement().primaryKey(),
  monitoramentoId: int("monitoramentoId"),       // FK para monitoramentosPublicacoes.id (nullable = entrada manual)
  // Dados do diário
  tribunal: varchar("tribunal", { length: 100 }),  // Ex: TJRJ, TJSP, STJ
  comarca: varchar("comarca", { length: 100 }),
  vara: varchar("vara", { length: 150 }),
  dataPublicacao: timestamp("dataPublicacao"),
  tipo: mysqlEnum("tipoPublicacao", [
    "intimacao", "sentenca", "despacho", "audiencia", "decisao", "outro"
  ]).default("outro").notNull(),
  // Conteúdo
  textoCompleto: text("textoCompleto").notNull(),
  numeroCNJ: varchar("numeroCNJ", { length: 30 }), // Número do processo CNJ quando identificado
  encontradoPor: varchar("encontradoPor", { length: 50 }), // "nome" | "oab" | "palavra_chave" | "manual"
  // Fluxo de trabalho
  status: mysqlEnum("statusPublicacao", [
    "nova", "analisando", "aguardando_providencia", "providenciada", "arquivada"
  ]).default("nova").notNull(),
  lida: int("lida").default(0).notNull(),         // 0 = não lida, 1 = lida
  // Metadados
  observacoes: text("observacoes"),
  responsavelNome: varchar("responsavelNome", { length: 255 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Publicacao = typeof publicacoes.$inferSelect;
export type InsertPublicacao = typeof publicacoes.$inferInsert;

// ─── Alertas de Inadimplência de Acordos ──────────────────────────────────────
// Registra alertas progressivos gerados pelo job de monitoramento de parcelas em atraso.
// Cada alerta é único por (parcelaId + nivel) para evitar duplicidade.
export const alertasInadimplenciaAcordo = mysqlTable("alertasInadimplenciaAcordo", {
  id: int("id").autoincrement().primaryKey(),
  acordoId: int("acordoId").notNull(),
  parcelaId: int("parcelaId").notNull(),
  condominioId: int("condominioId").notNull(),
  devedorId: int("devedorId").notNull(),
  // Nível do alerta: 1 = primeiro aviso (5d), 2 = segundo aviso (10d), 3 = crítico (30d), 0 = primeira parcela não paga
  nivel: int("nivel").notNull(),
  diasAtraso: int("diasAtraso").notNull(),
  valorParcela: int("valorParcela").notNull(),         // em centavos
  dataVencimento: timestamp("dataVencimento").notNull(),
  installmentNumber: int("installmentNumber").notNull(), // número da parcela
  totalParcelas: int("totalParcelas").notNull(),
  // Status do boleto vinculado à parcela
  statusBoleto: varchar("statusBoleto", { length: 50 }),  // pendente, enviado, liquidado, etc.
  temBoletoAtualizado: int("temBoletoAtualizado").default(0).notNull(), // 1 = sim
  // Tratativa da equipe
  status: mysqlEnum("status", ["pendente", "em_tratativa", "resolvido", "ignorado"]).default("pendente").notNull(),
  resolvidoPor: int("resolvidoPor"),    // userId de quem resolveu
  resolvidoEm: timestamp("resolvidoEm"),
  observacao: text("observacao"),       // nota da equipe ao resolver
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type AlertaInadimplenciaAcordo = typeof alertasInadimplenciaAcordo.$inferSelect;
export type InsertAlertaInadimplenciaAcordo = typeof alertasInadimplenciaAcordo.$inferInsert;

// ─── Fila de Envio WhatsApp (cadência anti-ban) ───────────────────────────────
export const whatsappFilaEnvio = mysqlTable("whatsappFilaEnvio", {
  id: int("id").autoincrement().primaryKey(),
  instanciaId: int("instanciaId").notNull(),       // FK → whatsappInstancias
  telefone: varchar("telefone", { length: 30 }).notNull(),
  mensagem: text("mensagem").notNull(),
  // Contexto do disparo
  reguaId: int("reguaId"),                         // FK → reguasCobranca (se veio da régua)
  posicaoId: int("posicaoId"),                     // FK → reguaPosicoes
  cobrancaId: int("cobrancaId"),                   // FK → cobrancas
  devedorId: int("devedorId"),                     // FK → devedores
  condominioId: int("condominioId"),
  // Controle de envio
  status: mysqlEnum("status", ["aguardando", "enviando", "enviado", "erro", "cancelado"]).default("aguardando").notNull(),
  tentativas: int("tentativas").default(0).notNull(),
  proximaTentativa: timestamp("proximaTentativa"),  // quando pode ser enviado
  enviadoEm: timestamp("enviadoEm"),
  erro: text("erro"),
  messageId: varchar("messageId", { length: 255 }), // ID retornado pela Z-API
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type WhatsappFilaEnvio = typeof whatsappFilaEnvio.$inferSelect;
export type InsertWhatsappFilaEnvio = typeof whatsappFilaEnvio.$inferInsert;

// ─── Tarefas Internas de Demandas (Kanban) ────────────────────────────────────
export const tarefasDemanda = mysqlTable("tarefasDemanda", {
  id: int("id").autoincrement().primaryKey(),
  demandaId: int("demandaId").notNull(),
  titulo: varchar("titulo", { length: 255 }).notNull(),
  descricao: text("descricao"),
  responsavelId: int("responsavelId"),
  responsavelNome: varchar("responsavelNome", { length: 255 }),
  status: mysqlEnum("statusTarefa", ["pendente", "em_andamento", "concluida", "em_revisao", "cancelada"]).default("pendente").notNull(),
  prioridade: mysqlEnum("prioridadeTarefa", ["baixa", "media", "alta"]).default("media").notNull(),
  prazo: timestamp("prazo"),
  exigeRevisao: int("exigeRevisao").default(0).notNull(),
  // Tarefa de preparo de um prazo jurídico: acompanha o prazo fatal quando ele muda ou é cancelado.
  prazoId: int("prazoId"),
  prazoFatalEm: timestamp("prazoFatalEm"),
  antecedenciaDias: int("antecedenciaDias"),
  etiquetas: varchar("etiquetas", { length: 500 }), // separadas por vírgula, minúsculas
  bloqueada: int("bloqueada").default(0).notNull(),
  motivoBloqueio: text("motivoBloqueio"),
  entrega: text("entrega"),
  iniciadaEm: timestamp("iniciadaEm"),
  entregueEm: timestamp("entregueEm"),
  concluidaEm: timestamp("concluidaEm"),
  aprovadaEm: timestamp("aprovadaEm"),
  aprovadoPorId: int("aprovadoPorId"),
  versao: int("versao").default(1).notNull(),
  criadoPorId: int("criadoPorId"),
  criadoPorNome: varchar("criadoPorNome", { length: 255 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => [
  index("tarefasDemanda_responsavel_status_idx").on(table.responsavelId, table.status),
  index("tarefasDemanda_demanda_idx").on(table.demandaId),
  index("tarefasDemanda_prazo_idx").on(table.prazoId),
]);
export type TarefaDemanda = typeof tarefasDemanda.$inferSelect;
export type InsertTarefaDemanda = typeof tarefasDemanda.$inferInsert;

// Link secreto de assinatura da agenda jurídica (Outlook / Microsoft 365, Google Agenda).
// Guarda só o hash SHA-256 do token; o link completo é mostrado uma vez ao usuário.
export const agendaAssinaturas = mysqlTable("agendaAssinaturas", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  tokenHash: varchar("tokenHash", { length: 64 }).notNull(),
  ultimoAcessoEm: timestamp("ultimoAcessoEm"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("agendaAssinaturas_user_unique").on(table.userId),
  uniqueIndex("agendaAssinaturas_token_unique").on(table.tokenHash),
]);

// Checklist (subitens) de cada tarefa
export const tarefaChecklist = mysqlTable("tarefaChecklist", {
  id: int("id").autoincrement().primaryKey(),
  tarefaId: int("tarefaId").notNull(),
  texto: varchar("texto", { length: 500 }).notNull(),
  feito: int("feito").default(0).notNull(),
  ordem: int("ordem").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => [index("tarefaChecklist_tarefa_idx").on(table.tarefaId, table.ordem)]);
export type TarefaChecklistItem = typeof tarefaChecklist.$inferSelect;

// Comentários/Observações de cada tarefa interna
export const tarefaComentarios = mysqlTable("tarefaComentarios", {
  id: int("id").autoincrement().primaryKey(),
  tarefaId: int("tarefaId").notNull(),
  texto: text("texto").notNull(),
  autorId: int("autorId"),
  autorNome: varchar("autorNome", { length: 255 }),
  oculto: int("oculto").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type TarefaComentario = typeof tarefaComentarios.$inferSelect;
export type InsertTarefaComentario = typeof tarefaComentarios.$inferInsert;

// Fluxos de tarefas: sequência padrão de tarefas aplicada de uma vez a uma demanda ou processo
export const fluxosTarefas = mysqlTable("fluxosTarefas", {
  id: int("id").autoincrement().primaryKey(),
  nome: varchar("nome", { length: 160 }).notNull(),
  descricao: text("descricao"),
  ativo: int("ativo").default(1).notNull(),
  criadoPorId: int("criadoPorId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type FluxoTarefas = typeof fluxosTarefas.$inferSelect;

export const fluxoTarefaEtapas = mysqlTable("fluxoTarefaEtapas", {
  id: int("id").autoincrement().primaryKey(),
  fluxoId: int("fluxoId").notNull(),
  ordem: int("ordem").default(0).notNull(),
  titulo: varchar("titulo", { length: 255 }).notNull(),
  descricao: text("descricao"),
  diasUteis: int("diasUteis").default(0).notNull(), // dias úteis após a data de início do fluxo
  prioridade: mysqlEnum("prioridadeEtapaFluxo", ["baixa", "media", "alta"]).default("media").notNull(),
  exigeRevisao: int("exigeRevisao").default(0).notNull(),
}, (table) => [index("fluxoTarefaEtapas_fluxo_idx").on(table.fluxoId, table.ordem)]);
export type FluxoTarefaEtapa = typeof fluxoTarefaEtapas.$inferSelect;

export const juridicoEquipes = mysqlTable("juridicoEquipes", {
  id: int("id").autoincrement().primaryKey(),
  nome: varchar("nome", { length: 120 }).notNull(),
  isActive: int("isActive").default(1).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const juridicoEquipeMembros = mysqlTable("juridicoEquipeMembros", {
  id: int("id").autoincrement().primaryKey(),
  equipeId: int("equipeId").notNull(),
  userId: int("userId").notNull(),
  gestor: int("gestor").default(0).notNull(),
  isActive: int("isActive").default(1).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => [
  uniqueIndex("juridicoEquipeMembros_equipe_user_unique").on(table.equipeId, table.userId),
  index("juridicoEquipeMembros_user_active_idx").on(table.userId, table.isActive),
]);

export const tarefaEventos = mysqlTable("tarefaEventos", {
  id: int("id").autoincrement().primaryKey(),
  tarefaId: int("tarefaId").notNull(),
  tipo: varchar("tipo", { length: 60 }).notNull(),
  descricao: text("descricao").notNull(),
  antesJson: text("antesJson"),
  depoisJson: text("depoisJson"),
  usuarioId: int("usuarioId").notNull(),
  usuarioNome: varchar("usuarioNome", { length: 255 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => [index("tarefaEventos_tarefa_data_idx").on(table.tarefaId, table.createdAt)]);

export const tarefaNotificacoes = mysqlTable("tarefaNotificacoes", {
  id: int("id").autoincrement().primaryKey(),
  tarefaId: int("tarefaId").notNull(),
  userId: int("userId").notNull(),
  tipo: varchar("tipo", { length: 60 }).notNull(),
  lida: int("lida").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => [index("tarefaNotificacoes_user_lida_idx").on(table.userId, table.lida)]);

// ─── Monitoramento DOERJ ──────────────────────────────────────────────────────
// Publicações encontradas no Diário Oficial do Estado do RJ por nome do advogado
export const doerjPublicacoes = mysqlTable("doerj_publicacoes", {
  id: int("id").autoincrement().primaryKey(),
  materiaId: varchar("materia_id", { length: 20 }).notNull(),
  dataPublicacao: varchar("data_publicacao", { length: 10 }).notNull(),
  jornal: varchar("jornal", { length: 100 }),
  tipo: varchar("tipo", { length: 100 }),
  trecho: text("trecho"),
  url: varchar("url", { length: 500 }),
  termoBusca: varchar("termo_busca", { length: 100 }).default("Higor"),
  lida: int("lida").default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export type DoerjPublicacao = typeof doerjPublicacoes.$inferSelect;
export type InsertDoerjPublicacao = typeof doerjPublicacoes.$inferInsert;

// ─── Termos de Monitoramento DOERJ ────────────────────────────────────────────
// Cadastro de nomes/termos que serão pesquisados automaticamente no DOERJ
export const doerjMonitoramentos = mysqlTable("doerj_monitoramentos", {
  id: int("id").autoincrement().primaryKey(),
  nome: varchar("nome", { length: 255 }).notNull(),
  oab: varchar("oab", { length: 50 }),
  descricao: varchar("descricao", { length: 500 }),
  ativo: int("ativo").default(1).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type DoerjMonitoramento = typeof doerjMonitoramentos.$inferSelect;
export type InsertDoerjMonitoramento = typeof doerjMonitoramentos.$inferInsert;

// ─── Publicações PJe (API comunicaapi.pje.jus.br) ────────────────────────────
// Publicações judiciais buscadas automaticamente via API PJe
export const pjePublicacoes = mysqlTable("pje_publicacoes", {
  id: int("id").autoincrement().primaryKey(),
  pjeId: int("pje_id").notNull().unique(), // id da publicação na API PJe (bigint no banco, int no JS)
  dataDisponibilizacao: varchar("data_disponibilizacao", { length: 10 }).notNull(), // YYYY-MM-DD
  siglaTribunal: varchar("sigla_tribunal", { length: 20 }).notNull(),
  tipoComunicacao: varchar("tipo_comunicacao", { length: 100 }),
  nomeOrgao: varchar("nome_orgao", { length: 255 }),
  numeroProcesso: varchar("numero_processo", { length: 50 }),
  numeroProcessoMascara: varchar("numero_processo_mascara", { length: 60 }),
  tipoDocumento: varchar("tipo_documento", { length: 100 }),
  nomeClasse: varchar("nome_classe", { length: 100 }),
  texto: text("texto"),
  link: text("link"),
  meio: varchar("meio", { length: 5 }),
  meioCompleto: varchar("meio_completo", { length: 100 }),
  destinatariosJson: text("destinatarios_json"), // JSON com partes e advogados
  monitoramentoId: int("monitoramento_id"), // FK para doerj_monitoramentos
  lida: int("lida").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export type PjePublicacao = typeof pjePublicacoes.$inferSelect;
export type InsertPjePublicacao = typeof pjePublicacoes.$inferInsert;

// ─── Central de Chamados (síndico/condomínio ↔ escritório) ──────────────────

export const chamados = mysqlTable("chamados", {
  id: int("id").autoincrement().primaryKey(),
  protocolo: varchar("protocolo", { length: 20 }),
  condominioId: int("condominioId").notNull(),
  area: mysqlEnum("area", ["cobranca", "juridico", "administrativo"]).notNull(),
  assunto: varchar("assunto", { length: 40 }).notNull(),
  titulo: varchar("titulo", { length: 200 }).notNull(),
  descricao: text("descricao").notNull(),
  unidade: varchar("unidade", { length: 60 }),
  prioridade: mysqlEnum("prioridade", ["normal", "urgente"]).default("normal").notNull(),
  status: mysqlEnum("status", ["aberto", "em_andamento", "aguardando_condominio", "resolvido", "cancelado"]).default("aberto").notNull(),
  canal: mysqlEnum("canal", ["portal", "whatsapp", "email", "telefone", "presencial"]).default("portal").notNull(),
  responsavelId: int("responsavelId"),
  abertoPorId: int("abertoPorId").notNull(),
  prazoResposta: timestamp("prazoResposta"),
  primeiraRespostaEm: timestamp("primeiraRespostaEm"),
  ultimaInteracaoEm: timestamp("ultimaInteracaoEm").defaultNow().notNull(),
  ultimaInteracaoLado: mysqlEnum("ultimaInteracaoLado", ["condominio", "escritorio"]).default("condominio").notNull(),
  resolvidoEm: timestamp("resolvidoEm"),
  encerradoPorId: int("encerradoPorId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => [
  uniqueIndex("chamados_protocolo_unique").on(table.protocolo),
  index("chamados_condominio_status_idx").on(table.condominioId, table.status),
  index("chamados_status_idx").on(table.status),
  index("chamados_responsavel_idx").on(table.responsavelId),
]);
export type Chamado = typeof chamados.$inferSelect;
export type InsertChamado = typeof chamados.$inferInsert;

// Tarefas da equipe de cobrança (geradas por chamados ou criadas manualmente).
export const tarefasCobranca = mysqlTable("tarefasCobranca", {
  id: int("id").autoincrement().primaryKey(),
  chamadoId: int("chamadoId"),
  condominioId: int("condominioId").notNull(),
  devedorId: int("devedorId"),
  titulo: varchar("titulo", { length: 255 }).notNull(),
  descricao: text("descricao"),
  responsavelId: int("responsavelId"),
  status: mysqlEnum("status", ["pendente", "em_andamento", "concluida", "cancelada"]).default("pendente").notNull(),
  prioridade: mysqlEnum("prioridade", ["normal", "urgente"]).default("normal").notNull(),
  prazo: timestamp("prazo"),
  origem: mysqlEnum("origem", ["chamado", "manual"]).default("manual").notNull(),
  conclusao: text("conclusao"),
  concluidaEm: timestamp("concluidaEm"),
  concluidaPorId: int("concluidaPorId"),
  criadoPorId: int("criadoPorId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => [
  index("tarefasCobranca_responsavel_status_idx").on(table.responsavelId, table.status),
  index("tarefasCobranca_condominio_status_idx").on(table.condominioId, table.status),
  index("tarefasCobranca_chamado_idx").on(table.chamadoId),
]);
export type TarefaCobranca = typeof tarefasCobranca.$inferSelect;

// Demandas jurídicas geradas a partir de chamados.
export const chamadoDemandas = mysqlTable("chamadoDemandas", {
  id: int("id").autoincrement().primaryKey(),
  chamadoId: int("chamadoId").notNull(),
  demandaId: int("demandaId").notNull(),
  origem: mysqlEnum("origem", ["automatica", "manual"]).default("automatica").notNull(),
  criadoPorId: int("criadoPorId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("chamadoDemandas_demanda_unique").on(table.demandaId),
  index("chamadoDemandas_chamado_idx").on(table.chamadoId),
]);

export const chamadoMensagens = mysqlTable("chamadoMensagens", {
  id: int("id").autoincrement().primaryKey(),
  chamadoId: int("chamadoId").notNull(),
  autorId: int("autorId"),
  lado: mysqlEnum("lado", ["condominio", "escritorio", "sistema"]).notNull(),
  // 1 = nota interna do escritório (nunca exibida ao condomínio)
  interna: int("interna").default(0).notNull(),
  conteudo: text("conteudo").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => [
  index("chamadoMensagens_chamado_idx").on(table.chamadoId),
]);
export type ChamadoMensagem = typeof chamadoMensagens.$inferSelect;

/** Anexos guardados no próprio banco (entram no backup diário junto com o chamado). */
export const chamadoAnexos = mysqlTable("chamadoAnexos", {
  id: int("id").autoincrement().primaryKey(),
  chamadoId: int("chamadoId").notNull(),
  mensagemId: int("mensagemId"),
  nome: varchar("nome", { length: 255 }).notNull(),
  mimeType: varchar("mimeType", { length: 120 }).notNull(),
  tamanho: int("tamanho").notNull(),
  sha256: varchar("sha256", { length: 64 }).notNull(),
  conteudoBase64: mediumtext("conteudoBase64").notNull(),
  interno: int("interno").default(0).notNull(),
  enviadoPorId: int("enviadoPorId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => [
  index("chamadoAnexos_chamado_idx").on(table.chamadoId),
]);
export type ChamadoAnexo = typeof chamadoAnexos.$inferSelect;
