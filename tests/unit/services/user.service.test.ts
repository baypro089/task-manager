import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserService } from '../../../src/services/user.service.js';
import { BadRequestError, NotFoundError } from '../../../src/utils/errors.js';

const mocks = vi.hoisted(() => ({
  userRepository: {
    findAll: vi.fn(),
    findMany: vi.fn(),
    findByEmail: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  cacheService: {
    getOrSet: vi.fn(),
    getVersion: vi.fn(),
    del: vi.fn(),
    bumpVersion: vi.fn(),
  },
  storageService: {
    upload: vi.fn(),
    download: vi.fn(),
    delete: vi.fn(),
  },
  hashPassword: vi.fn(),
}));

vi.mock('@/repositories/index.js', () => ({
  userRepository: mocks.userRepository,
}));
vi.mock('@/services/cache.service.js', () => ({
  cacheService: mocks.cacheService,
}));
vi.mock('@/services/storage/index.js', () => ({
  storageService: mocks.storageService,
}));
vi.mock('@/utils/password.js', () => ({
  hashPassword: mocks.hashPassword,
}));

type TestUser = {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  isActive: boolean;
  passwordHash: string;
  createdAt: Date;
  updatedAt: Date;
};

const makeUser = (overrides: Partial<TestUser> = {}): TestUser => ({
  id: 'user-1',
  email: 'user@example.com',
  displayName: 'Test User',
  avatarUrl: null,
  isActive: true,
  passwordHash: 'stored-hash',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  ...overrides,
});

const makeAvatarFile = (mimetype: string): Express.Multer.File => ({
  fieldname: 'avatar',
  originalname: 'avatar.png',
  encoding: '7bit',
  mimetype,
  size: 4,
  stream: Readable.from([]),
  destination: '',
  filename: '',
  path: '',
  buffer: Buffer.from('image'),
});

describe('UserService avatar workflows', () => {
  let service: UserService;

  beforeEach(() => {
    vi.resetAllMocks();
    service = new UserService(mocks.userRepository);
  });

  it('rejects unsupported avatar types before upload or database mutation', async () => {
    mocks.userRepository.findById.mockResolvedValue(makeUser());

    await expect(service.updateUser(
      'user-1',
      { displayName: 'Updated User' },
      makeAvatarFile('text/plain'),
    )).rejects.toBeInstanceOf(BadRequestError);

    expect(mocks.storageService.upload).not.toHaveBeenCalled();
    expect(mocks.userRepository.update).not.toHaveBeenCalled();
  });

  it('uploads the replacement and deletes only the previous owned avatar after persistence', async () => {
    const existing = makeUser({
      avatarUrl: '/api/v1/users/user-1/avatar/01234567-89ab-cdef-0123-456789abcdef.jpg',
    });
    mocks.userRepository.findById.mockResolvedValue(existing);
    mocks.userRepository.update.mockImplementation(async (
      _id: string,
      data: Partial<Pick<TestUser, 'displayName' | 'avatarUrl' | 'isActive'>>,
    ) => ({ ...existing, ...data }));

    const result = await service.updateUser(
      'user-1',
      { displayName: 'Updated User' },
      makeAvatarFile('image/png'),
    );

    expect(mocks.storageService.upload).toHaveBeenCalledWith(
      expect.stringMatching(/^avatars\/user-1\/[0-9a-f-]+\.png$/),
      expect.any(Buffer),
    );
    expect(mocks.userRepository.update).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        displayName: 'Updated User',
        avatarUrl: expect.stringMatching(/^\/api\/v1\/users\/user-1\/avatar\/[0-9a-f-]+\.png$/),
      }),
    );
    expect(mocks.storageService.delete).toHaveBeenCalledWith(
      'avatars/user-1/01234567-89ab-cdef-0123-456789abcdef.jpg',
    );
    expect(result.avatarUrl).toMatch(/^\/api\/v1\/users\/user-1\/avatar\/[0-9a-f-]+\.png$/);
    expect(mocks.cacheService.del).toHaveBeenCalledWith('user:detail:user-1');
    expect(mocks.cacheService.bumpVersion).toHaveBeenCalledWith('user:list:version');
  });

  it('does not delete an old avatar whose URL is not owned by the user storage path', async () => {
    const existing = makeUser({ avatarUrl: 'https://cdn.example.com/avatar.jpg' });
    mocks.userRepository.findById.mockResolvedValue(existing);
    mocks.userRepository.update.mockImplementation(async (
      _id: string,
      data: Partial<Pick<TestUser, 'displayName' | 'avatarUrl' | 'isActive'>>,
    ) => ({ ...existing, ...data }));

    await service.updateUser('user-1', {}, makeAvatarFile('image/jpeg'));

    expect(mocks.storageService.delete).not.toHaveBeenCalled();
  });

  it('removes a newly uploaded avatar if the database update fails and preserves the original error', async () => {
    const existing = makeUser();
    const databaseError = new Error('database update failed');
    const cleanupError = new Error('storage cleanup failed');
    mocks.userRepository.findById.mockResolvedValue(existing);
    mocks.userRepository.update.mockRejectedValue(databaseError);
    mocks.storageService.delete.mockRejectedValue(cleanupError);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(service.updateUser(
      'user-1',
      {},
      makeAvatarFile('image/gif'),
    )).rejects.toBe(databaseError);

    const [uploadedKey] = mocks.storageService.upload.mock.calls[0] ?? [];
    expect(uploadedKey).toMatch(/^avatars\/user-1\/[0-9a-f-]+\.gif$/);
    expect(mocks.storageService.delete).toHaveBeenCalledWith(uploadedKey);
    expect(console.error).toHaveBeenCalled();
    expect(mocks.cacheService.del).not.toHaveBeenCalled();
  });

  it('does not persist changes when uploading the replacement fails', async () => {
    mocks.userRepository.findById.mockResolvedValue(makeUser());
    mocks.storageService.upload.mockRejectedValue(new Error('storage unavailable'));

    await expect(service.updateUser(
      'user-1',
      {},
      makeAvatarFile('image/webp'),
    )).rejects.toThrow('storage unavailable');

    expect(mocks.userRepository.update).not.toHaveBeenCalled();
    expect(mocks.cacheService.del).not.toHaveBeenCalled();
  });

  it('serves an avatar only when the requested filename matches the stored owned URL', async () => {
    const filename = '01234567-89ab-cdef-0123-456789abcdef.webp';
    const avatarStream = Readable.from(['image']);
    mocks.userRepository.findById.mockResolvedValue(makeUser({
      avatarUrl: `/api/v1/users/user-1/avatar/${filename}`,
    }));
    mocks.storageService.download.mockResolvedValue(avatarStream);

    const result = await service.getAvatar('user-1', filename);

    expect(result).toEqual({ stream: avatarStream, mimeType: 'image/webp' });
    expect(mocks.storageService.download).toHaveBeenCalledWith(`avatars/user-1/${filename}`);
  });

  it('does not download an avatar for a mismatched or invalid filename', async () => {
    mocks.userRepository.findById.mockResolvedValue(makeUser({
      avatarUrl: '/api/v1/users/user-1/avatar/01234567-89ab-cdef-0123-456789abcdef.png',
    }));

    await expect(service.getAvatar('user-1', '../private.png')).rejects.toBeInstanceOf(NotFoundError);

    expect(mocks.storageService.download).not.toHaveBeenCalled();
  });
});
