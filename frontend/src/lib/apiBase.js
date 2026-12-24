export function normalizeApiBase(value) {
  return (value?.trim() || 'http://localhost:4000').replace(/\/+$/, '');
}

export const API_BASE = normalizeApiBase(import.meta.env?.VITE_API_URL);
