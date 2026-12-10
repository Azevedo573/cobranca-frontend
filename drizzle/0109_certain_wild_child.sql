CREATE TABLE `agendaAssinaturas` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`tokenHash` varchar(64) NOT NULL,
	`ultimoAcessoEm` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `agendaAssinaturas_id` PRIMARY KEY(`id`),
	CONSTRAINT `agendaAssinaturas_user_unique` UNIQUE(`userId`),
	CONSTRAINT `agendaAssinaturas_token_unique` UNIQUE(`tokenHash`)
);
