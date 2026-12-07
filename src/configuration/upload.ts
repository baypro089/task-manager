import multer from 'multer';
import type { RequestHandler } from 'express';
import { env } from '@/configuration/env.js';
import { BadRequestError } from '@/utils/errors.js';

const ALLOWED_MIME_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'application/pdf',
    'text/plain',
    'text/csv',
    'text/markdown',
    'application/zip',
    'application/x-zip-compressed',
    'application/json',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

const parseSingleFile = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: env.MAX_UPLOAD_SIZE_MB * 1024 * 1024,
        files: 1,
        fields: 0,
        parts: 1,
    },
    fileFilter: (_request, file, callback) => {
        if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
            callback(new BadRequestError('Unsupported attachment file type'));
            return;
        }
        callback(null, true);
    },
}).single('file');

const parseAvatarFile = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: env.MAX_UPLOAD_SIZE_MB * 1024 * 1024,
        files: 1,
        fields: 3,
        parts: 4,
    },
    fileFilter: (_request, file, callback) => {
        if (!['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(file.mimetype)) {
            callback(new BadRequestError('Unsupported avatar image type'));
            return;
        }
        callback(null, true);
    },
}).single('avatar');

export const uploadSingle: RequestHandler = (request, response, next) => {
    parseSingleFile(request, response, (error?: unknown) => {
        if (error instanceof multer.MulterError) {
            const message = error.code === 'LIMIT_FILE_SIZE'
                ? 'Attachment exceeds the configured file size limit'
                : 'Invalid attachment upload';
            next(new BadRequestError(message));
            return;
        }
        next(error);
    });
};

export const uploadAvatarSingle: RequestHandler = (request, response, next) => {
    parseAvatarFile(request, response, (error?: unknown) => {
        if (error instanceof multer.MulterError) {
            const message = error.code === 'LIMIT_FILE_SIZE'
                ? 'Avatar exceeds the configured file size limit'
                : 'Invalid avatar upload';
            next(new BadRequestError(message));
            return;
        }
        next(error);
    });
};
