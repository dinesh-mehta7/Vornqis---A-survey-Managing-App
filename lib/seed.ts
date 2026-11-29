import type { Project } from "./types";

export const ID_PREFIX = "SH";

/** Sample projects. Loaded only when SEED_DEMO=1 on the very first start (empty data directory). */
export const PROJECTS: Project[] = [
  { id: "SH-101", name: "Enterprise Cloud & AI Adoption (US/UK)", client: "Vanguard Tech Advisory", status: "Live", paymentStatus: "Pending", expectedPaymentDate: "", paymentAmount: 0, target: 400, completes: 312, terminates: 640, overquota: 95, securityTerminates: 28, estIr: 35, bidLoi: 15, capturedLoi: 16.4, surveyUrl: "https://survey.example.com/s/cloud-ai-2026", ridParam: "rid", invited: 150, timeoutMin: 30, approval: "APPROVED" },
  { id: "SH-102", name: "FMCG Beverage Packaging Tracker", client: "Apex Consumer Brands", status: "Live", paymentStatus: "Pending", expectedPaymentDate: "", paymentAmount: 0, target: 600, completes: 485, terminates: 310, overquota: 142, securityTerminates: 19, estIr: 60, bidLoi: 10, capturedLoi: 9.6, surveyUrl: "https://survey.example.com/s/beverage-tracker", ridParam: "rid", invited: 120, timeoutMin: 30, approval: "APPROVED" },
  { id: "SH-103", name: "Oncology HCP Treatment Pathways", client: "MedCore BioInsights", status: "Live", paymentStatus: "Pending", expectedPaymentDate: "", paymentAmount: 0, target: 150, completes: 78, terminates: 295, overquota: 24, securityTerminates: 11, estIr: 22, bidLoi: 20, capturedLoi: 23.8, surveyUrl: "https://survey.example.com/s/oncology-hcp", ridParam: "rid", invited: 80, timeoutMin: 30, approval: "APPROVED" },
  { id: "SH-104", name: "EV Charging Network Satisfaction", client: "VoltGrid Mobility", status: "Paused", paymentStatus: "Pending", expectedPaymentDate: "", paymentAmount: 0, target: 350, completes: 210, terminates: 490, overquota: 68, securityTerminates: 34, estIr: 30, bidLoi: 12, capturedLoi: 11.8, surveyUrl: "https://survey.example.com/s/ev-charging", ridParam: "rid", invited: 0, timeoutMin: 30, approval: "APPROVED" },
  { id: "SH-105", name: "Snack Category Taste Test", client: "Sunrise Foods", status: "Closed", paymentStatus: "Pending", expectedPaymentDate: "", paymentAmount: 0, target: 300, completes: 300, terminates: 420, overquota: 60, securityTerminates: 9, estIr: 40, bidLoi: 8, capturedLoi: 8.4, surveyUrl: "https://survey.example.com/s/snack-taste", ridParam: "rid", invited: 0, timeoutMin: 30, approval: "APPROVED" },
];
