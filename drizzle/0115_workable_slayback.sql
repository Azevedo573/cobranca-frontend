ALTER TABLE `acordos` ADD `descontoAssembleiaData` timestamp;--> statement-breakpoint
ALTER TABLE `acordos` ADD `descontoAssembleiaAtaUrl` text;--> statement-breakpoint
ALTER TABLE `cobrancas` ADD `ajuizada` boolean DEFAULT false NOT NULL;