CREATE TABLE `suspensoesPrazo` (
	`id` int AUTO_INCREMENT NOT NULL,
	`inicio` varchar(10) NOT NULL,
	`fim` varchar(10) NOT NULL,
	`descricao` varchar(255) NOT NULL,
	`criadoPorId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `suspensoesPrazo_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `prazosJuridicos` ADD `dataPublicacao` varchar(10);--> statement-breakpoint
ALTER TABLE `prazosJuridicos` ADD `diasPrazo` int;--> statement-breakpoint
ALTER TABLE `prazosJuridicos` ADD `contagemPrazo` enum('uteis','corridos');--> statement-breakpoint
CREATE INDEX `suspensoesPrazo_periodo_idx` ON `suspensoesPrazo` (`inicio`,`fim`);