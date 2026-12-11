CREATE TABLE `chamadoAnexos` (
	`id` int AUTO_INCREMENT NOT NULL,
	`chamadoId` int NOT NULL,
	`mensagemId` int,
	`nome` varchar(255) NOT NULL,
	`mimeType` varchar(120) NOT NULL,
	`tamanho` int NOT NULL,
	`sha256` varchar(64) NOT NULL,
	`conteudoBase64` mediumtext NOT NULL,
	`interno` int NOT NULL DEFAULT 0,
	`enviadoPorId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `chamadoAnexos_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `chamadoMensagens` (
	`id` int AUTO_INCREMENT NOT NULL,
	`chamadoId` int NOT NULL,
	`autorId` int,
	`lado` enum('condominio','escritorio','sistema') NOT NULL,
	`interna` int NOT NULL DEFAULT 0,
	`conteudo` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `chamadoMensagens_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `chamados` (
	`id` int AUTO_INCREMENT NOT NULL,
	`protocolo` varchar(20),
	`condominioId` int NOT NULL,
	`area` enum('cobranca','juridico','administrativo') NOT NULL,
	`assunto` varchar(40) NOT NULL,
	`titulo` varchar(200) NOT NULL,
	`descricao` text NOT NULL,
	`unidade` varchar(60),
	`prioridade` enum('normal','urgente') NOT NULL DEFAULT 'normal',
	`status` enum('aberto','em_andamento','aguardando_condominio','resolvido','cancelado') NOT NULL DEFAULT 'aberto',
	`canal` enum('portal','whatsapp','email','telefone','presencial') NOT NULL DEFAULT 'portal',
	`responsavelId` int,
	`abertoPorId` int NOT NULL,
	`prazoResposta` timestamp,
	`primeiraRespostaEm` timestamp,
	`ultimaInteracaoEm` timestamp NOT NULL DEFAULT (now()),
	`ultimaInteracaoLado` enum('condominio','escritorio') NOT NULL DEFAULT 'condominio',
	`resolvidoEm` timestamp,
	`encerradoPorId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `chamados_id` PRIMARY KEY(`id`),
	CONSTRAINT `chamados_protocolo_unique` UNIQUE(`protocolo`)
);
--> statement-breakpoint
CREATE INDEX `chamadoAnexos_chamado_idx` ON `chamadoAnexos` (`chamadoId`);--> statement-breakpoint
CREATE INDEX `chamadoMensagens_chamado_idx` ON `chamadoMensagens` (`chamadoId`);--> statement-breakpoint
CREATE INDEX `chamados_condominio_status_idx` ON `chamados` (`condominioId`,`status`);--> statement-breakpoint
CREATE INDEX `chamados_status_idx` ON `chamados` (`status`);--> statement-breakpoint
CREATE INDEX `chamados_responsavel_idx` ON `chamados` (`responsavelId`);