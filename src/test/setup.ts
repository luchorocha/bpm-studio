import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { vi } from 'vitest';

// Mock virtual:pwa-register for unit/component tests
vi.mock('virtual:pwa-register', () => ({
  registerSW: vi.fn(() => async () => {}),
}));
