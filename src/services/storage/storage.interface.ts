import type { Readable } from 'node:stream';

export interface IStorageService {
    upload(key: string, buffer: Buffer): Promise<void>;
    download(key: string): Promise<Readable>;
    delete(key: string): Promise<void>;
}
