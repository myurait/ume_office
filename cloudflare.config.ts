import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "umesato-legal",
		compatibilityDate: "2026-12-01",
		entrypoint: "worker/index.js",
		workersDev: true,
		domains: ["umesato-legal.com"],
		assets: {
			runWorkerFirst: [
				"/api/*",
			],
		},
		env: {
			CONTACT_TO: bindings.text("7569ume0806@gmail.com"),
			CONTACT_FROM: bindings.text("contact@umesato-legal.com"),
			CONTACT_MAIL: bindings.sendEmail({
				destinationAddress: "7569ume0806@gmail.com",
				allowedSenderAddresses: [
					"contact@umesato-legal.com",
				],
			}),
			ASSETS: bindings.assets(),
		},
	},
});
