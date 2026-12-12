CREATE TABLE `chamadoDemandas` (
	`id` int AUTO_INCREMENT NOT NULL,
	`chamadoId` int NOT NULL,
	`demandaId` int NOT NULL,
	`origem` enum('automatica','manual') NOT NULL DEFAULT 'automatica',
	`criadoPorId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `chamadoDemandas_id` PRIMARY KEY(`id`),
	CONSTRAINT `chamadoDemandas_demanda_unique` UNIQUE(`demandaId`)
);
--> statement-breakpoint
CREATE TABLE `tarefasCobranca` (
	`id` int AUTO_INCREMENT NOT NULL,
	`chamadoId` int,
	`condominioId` int NOT NULL,
	`devedorId` int,
	`titulo` varchar(255) NOT NULL,
	`descricao` text,
	`responsavelId` int,
	`status` enum('pendente','em_andamento','concluida','cancelada') NOT NULL DEFAULT 'pendente',
	`prioridade` enum('normal','urgente') NOT NULL DEFAULT 'normal',
	`prazo` timestamp,
	`origem` enum('chamado','manual') NOT NULL DEFAULT 'manual',
	`conclusao` text,
	`concluidaEm` timestamp,
	`concluidaPorId` int,
	`criadoPorId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `tarefasCobranca_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `chamadoDemandas_chamado_idx` ON `chamadoDemandas` (`chamadoId`);--> statement-breakpoint
CREATE INDEX `tarefasCobranca_responsavel_status_idx` ON `tarefasCobranca` (`responsavelId`,`status`);--> statement-breakpoint
CREATE INDEX `tarefasCobranca_condominio_status_idx` ON `tarefasCobranca` (`condominioId`,`status`);--> statement-breakpoint
CREATE INDEX `tarefasCobranca_chamado_idx` ON `tarefasCobranca` (`chamadoId`);