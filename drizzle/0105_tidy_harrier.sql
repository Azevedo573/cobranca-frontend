ALTER TABLE `tarefasDemanda` ADD `prazoId` int;--> statement-breakpoint
ALTER TABLE `tarefasDemanda` ADD `prazoFatalEm` timestamp;--> statement-breakpoint
ALTER TABLE `tarefasDemanda` ADD `antecedenciaDias` int;--> statement-breakpoint
CREATE INDEX `tarefasDemanda_prazo_idx` ON `tarefasDemanda` (`prazoId`);