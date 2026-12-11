ALTER TABLE `emailsEnviados` ADD `remetente` varchar(255);--> statement-breakpoint
ALTER TABLE `emailsEnviados` ADD `destinatariosExtras` text;--> statement-breakpoint
ALTER TABLE `emailsEnviados` ADD `origem` varchar(20);--> statement-breakpoint
ALTER TABLE `emailsEnviados` ADD `reguaId` int;--> statement-breakpoint
ALTER TABLE `emailsEnviados` ADD `posicaoId` int;--> statement-breakpoint
ALTER TABLE `emailsEnviados` ADD `envioId` varchar(64);--> statement-breakpoint
ALTER TABLE `emailsEnviados` ADD `graphMessageId` varchar(255);--> statement-breakpoint
ALTER TABLE `emailsEnviados` ADD `internetMessageId` varchar(512);--> statement-breakpoint
ALTER TABLE `emailsEnviados` ADD `conteudoHash` varchar(64);--> statement-breakpoint
CREATE INDEX `emailsEnviados_createdAt_idx` ON `emailsEnviados` (`createdAt`);--> statement-breakpoint
CREATE INDEX `emailsEnviados_devedor_idx` ON `emailsEnviados` (`devedorId`);