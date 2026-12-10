CREATE TABLE `tarefaChecklist` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tarefaId` int NOT NULL,
	`texto` varchar(500) NOT NULL,
	`feito` int NOT NULL DEFAULT 0,
	`ordem` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `tarefaChecklist_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `tarefasDemanda` ADD `etiquetas` varchar(500);--> statement-breakpoint
CREATE INDEX `tarefaChecklist_tarefa_idx` ON `tarefaChecklist` (`tarefaId`,`ordem`);