import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { BadRequestError, NotFoundError } from '@/utils/errors.js';
import type { IStorageService } from './storage.interface.js';

export class LocalStorageService implements IStorageService {
    constructor(private readonly baseDirectory: string) { }

    private resolveKey(key: string): string {
        const baseDirectory = path.resolve(this.baseDirectory);
        const fullPath = path.resolve(baseDirectory, key);

        if (!fullPath.startsWith(`${baseDirectory}${path.sep}`)) {
            throw new BadRequestError('Invalid storage key');
        }
        return fullPath;
    }

    async upload(key: string, buffer: Buffer): Promise<void> {
        const fullPath = this.resolveKey(key);
        await fs.mkdir(path.dirname(fullPath), { recursive: true });
        await fs.writeFile(fullPath, buffer, { flag: 'wx' });
    }

    async download(key: string): Promise<Readable> {
        const fullPath = this.resolveKey(key);
        try {
            await fs.access(fullPath);
        } catch (error) {
            if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
                throw new NotFoundError('Attachment file not found');
            }
            throw error;
        }
        return createReadStream(fullPath);
    }

    async delete(key: string): Promise<void> {
        const fullPath = this.resolveKey(key);
        try {
            await fs.unlink(fullPath);
        } catch (error) {
            if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
                return;
            }
            throw error;
        }
    }
}
