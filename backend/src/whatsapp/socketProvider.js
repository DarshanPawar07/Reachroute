import makeWASocket, { DEFAULT_CONNECTION_CONFIG } from '@whiskeysockets/baileys';

// Keep network operations separate so lifecycle tests can use real database leases offline.
export const socketProvider = { create: makeWASocket, version: async () => ({ version: DEFAULT_CONNECTION_CONFIG.version }) };
