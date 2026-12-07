import { env } from '@/configuration/env.js';
import { LocalStorageService } from './local-storage.service.js';
import type { IStorageService } from './storage.interface.js';

export const storageService: IStorageService = new LocalStorageService(env.STORAGE_LOCAL_DIR);
