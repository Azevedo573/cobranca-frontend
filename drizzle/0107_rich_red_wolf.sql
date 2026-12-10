CREATE TABLE `fluxoTarefaEtapas` (
	`id` int AUTO_INCREMENT NOT NULL,
	`fluxoId` int NOT NULL,
	`ordem` int NOT NULL DEFAULT 0,
	`titulo` varchar(255) NOT NULL,
	`descricao` text,
	`diasUteis` int NOT NULL DEFAULT 0,
	`prioridadeEtapaFluxo` enum('baixa','media','alta') NOT NULL DEFAULT 'media',
	`exigeRevisao` int NOT NULL DEFAULT 0,
	CONSTRAINT `fluxoTarefaEtapas_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `fluxosTarefas` (
	`id` int AUTO_INCREMENT NOT NULL,
	`nome` varchar(160) NOT NULL,
	`descricao` text,
	`ativo` int NOT NULL DEFAULT 1,
	`criadoPorId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `fluxosTarefas_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `fluxoTarefaEtapas_fluxo_idx` ON `fluxoTarefaEtapas` (`fluxoId`,`ordem`);